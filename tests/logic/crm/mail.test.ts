import { toText } from '../../../server/providers/crm/schema.js';
import { describe, expect, it, vi } from 'vitest';
import { type Row } from '@nocobase/db';
import { lastExchanges } from '../../../server/providers/crm/exchanges.js';
import {
  actor,
  database,
  mailbox,
  request,
  service,
  timeline,
  startCrmServer,
} from '../../helpers/crm-server.js';

startCrmServer();

describe('CRM API security and domain rules', () => {
  it('folds the mail from before a record existed into one entry at the end of its timeline', async () => {
    const lead = await service.save(actor('rep'), 'leads', {
      name: 'Mail history lead',
    });
    const id = toText(lead.id);
    const born = Date.parse(toText(lead.createdAt));
    const mail = (key: string, offsetMs: number): Record<string, unknown> => {
      const at = new Date(born + offsetMs).toISOString();
      return {
        id: `mail-${key}`,
        entity: 'leads',
        recordId: id,
        actorId: 'rep',
        action: 'mail',
        source: 'mail',
        changes: JSON.stringify({ subject: key, count: 1 }),
        sourceKey: `box:${key}`,
        occurredAt: at,
        createdAt: at,
      };
    };
    await database
      .query()
      .insertInto('crmHistory')
      .values([
        mail('older', -7 * 86_400_000),
        mail('old', -3_600_000),
        mail('after', 60_000),
      ])
      .execute();
    const { data, total } = await service.historyOf(actor('rep'), 'leads', id);
    // The mail after the record reads as its own entry; the two before it
    // are one entry, last, newest first inside.
    expect(data.map((entry) => entry.action)).toEqual([
      'mail',
      'created',
      'mailBefore',
    ]);
    expect(total).toBe(3);
    // It says how many, the Mail tab listing them; its time is the latest's.
    expect(data[2].changes).toEqual({ count: 2 });
    expect(data[2].createdAt).toBe(
      new Date(Date.parse(toText(lead.createdAt)) - 3_600_000).toISOString(),
    );
    // Paged, it comes on the page where the list ends, and only there.
    const first = await service.historyOf(actor('rep'), 'leads', id, {
      pageSize: 2,
    });
    expect(first.data.map((entry) => entry.action)).toEqual([
      'mail',
      'created',
    ]);
    const second = await service.historyOf(actor('rep'), 'leads', id, {
      page: 2,
      pageSize: 2,
    });
    expect(second.data.map((entry) => entry.action)).toEqual(['mailBefore']);
    // The comments alone carry none of it.
    expect(
      (
        await service.historyOf(actor('rep'), 'leads', id, {
          action: 'comment',
        })
      ).data,
    ).toEqual([]);
    // Its mail goes, so the mail timeline's tests read only their own.
    await database
      .query()
      .deleteFrom('crmHistory')
      .where('id', 'in', ['mail-older', 'mail-old', 'mail-after'])
      .execute();
  });
});

describe('mail in the timeline', () => {
  // A record's mail entries: those its timeline shows, and those from
  // before it existed, which the timeline only counts (`mailBefore`), as
  // stored.
  const mailIn = async (
    entries: readonly Row[],
    recordId: unknown,
  ): Promise<Row[]> => {
    const shown = entries.filter((entry) => entry.action === 'mail');
    if (!entries.some((entry) => entry.action === 'mailBefore')) return shown;
    const stored = await database
      .query()
      .selectFrom('crmHistory')
      .selectAll()
      .where('recordId', '=', toText(recordId))
      .where('action', '=', 'mail')
      .execute();
    return [
      ...shown,
      ...stored
        .filter((row) => !shown.some((entry) => entry.id === row.id))
        .map((row) => ({
          ...row,
          changes: JSON.parse(toText(row.changes)) as Row,
        })),
    ];
  };
  it("reads back a mailbox's history once its first synchronization completes, after a pass that saw none of it", async () => {
    const now = new Date();
    const lead = await service.save(actor('rep'), 'leads', {
      name: '补读线索',
      email: 'late@history-mail.test',
      source: 'website',
    });
    mailbox.accounts = { other: 'other@example.test' };
    mailbox.messages = [];
    mailbox.synced = { other: [] };
    try {
      // A pass while the mailbox's first synchronization runs: nothing yet.
      expect(await timeline.syncUser('other', now)).toBe(0);
      // It completes, with a conversation from two weeks before.
      mailbox.messages = [
        {
          id: 'h1',
          accountId: 'mailbox-other',
          conversationId: 'history-thread',
          from: { address: 'late@history-mail.test' },
          to: [{ address: 'other@example.test' }],
          subject: '两周前的邮件',
          receivedAt: new Date(now.getTime() - 14 * 86_400_000).toISOString(),
        },
      ];
      mailbox.synced = { other: ['mailbox-other'] };
      const later = new Date(now.getTime() + 60_000);
      expect(await timeline.syncUser('other', later)).toBe(1);
      expect(
        (
          await mailIn(
            (await service.historyOf(actor('other'), 'leads', lead.id)).data,
            lead.id,
          )
        ).length,
      ).toBeGreaterThan(0);
      // And only once: the next pass reads from where this one stopped.
      expect(
        await timeline.syncUser('other', new Date(later.getTime() + 60_000)),
      ).toBe(0);
    } finally {
      mailbox.accounts = {};
      mailbox.messages = [];
      mailbox.synced = undefined;
      await database
        .query()
        .deleteFrom('crmHistory')
        .where('recordId', '=', lead.id)
        .where('action', '=', 'mail')
        .execute();
    }
  });

  it('brings each mail conversation into the timeline of the records whose people are in it', async () => {
    const now = new Date();
    const ago = (minutes: number) =>
      new Date(now.getTime() - minutes * 60_000).toISOString();
    const lead = await service.save(actor('rep'), 'leads', {
      name: '邮件线索',
      company: '邮件线索科技',
      email: 'buyer@lead-mail.test',
      source: 'website',
    });
    const company = await service.save(actor('rep'), 'companies', {
      name: '邮件客户',
      website: 'https://www.acme-mail.test',
    });
    const contact = await service.save(actor('rep'), 'contacts', {
      name: '采购',
      email: 'cto@acme-mail.test',
      companyId: company.id,
    });
    const deal = await service.save(actor('rep'), 'opportunities', {
      name: '邮件商机',
      companyId: company.id,
      contacts: [{ contactId: contact.id, role: 'other' }],
    });
    mailbox.accounts = { rep: 'rep@example.test' };
    mailbox.messages = [
      // The lead wrote, the rep answered.
      {
        id: 'l1',
        accountId: 'mailbox-rep',
        conversationId: 'lead-thread',
        from: { address: 'buyer@lead-mail.test', name: 'Buyer' },
        to: [{ address: 'rep@example.test' }],
        subject: '询价',
        receivedAt: ago(30),
      },
      // The contact's colleague at the company's domain: the company.
      {
        id: 'a1',
        accountId: 'mailbox-rep',
        conversationId: 'deal-thread',
        from: { address: 'rep@example.test' },
        to: [{ address: 'cto@acme-mail.test' }],
        cc: [{ address: 'it@acme-mail.test' }],
        subject: '方案',
        receivedAt: ago(20),
      },
      // A colleague's mail, and a draft: neither is the customer's.
      {
        id: 'x1',
        accountId: 'mailbox-rep',
        conversationId: 'internal',
        from: { address: 'other@example.test' },
        to: [{ address: 'rep@example.test' }],
        subject: '内部',
        receivedAt: ago(10),
      },
      {
        id: 'd1',
        accountId: 'mailbox-rep',
        conversationId: 'draft',
        from: { address: 'rep@example.test' },
        to: [{ address: 'buyer@lead-mail.test' }],
        subject: '草稿',
        receivedAt: ago(5),
        draft: true,
      },
    ];
    const transactions = vi.spyOn(database, 'transaction');
    const replied = vi.fn(
      (_user: string, _target: unknown) =>
        transactions.mock.settledResults.at(-1)?.type,
    );
    timeline.customerReplied = replied;
    try {
      // The lead; the contact, its company and its deal.
      expect(await timeline.syncUser('rep', now)).toBe(4);
      const entries = await database
        .query()
        .selectFrom('crmHistory')
        .select(['entity', 'recordId', 'actorId', 'sourceKey', 'changes'])
        .where('action', '=', 'mail')
        .execute();
      expect(entries.map((e) => `${e.entity}:${e.sourceKey}`).sort()).toEqual([
        'companies:mailbox-rep:deal-thread',
        'contacts:mailbox-rep:deal-thread',
        'leads:mailbox-rep:lead-thread',
        'opportunities:mailbox-rep:deal-thread',
      ]);
      const leadEntry = entries.find((e) => e.entity === 'leads')!;
      expect(leadEntry.recordId).toBe(lead.id);
      expect(leadEntry.actorId).toBe('rep');
      expect(JSON.parse(toText(leadEntry.changes))).toMatchObject({
        subject: '询价',
        count: 1,
        fromCustomer: true,
        lastFrom: 'buyer@lead-mail.test',
        participants: ['buyer@lead-mail.test'],
        ownerId: 'rep',
      });
      expect(
        JSON.parse(
          toText(entries.find((e) => e.entity === 'companies')!.changes),
        ).participants.sort(),
      ).toEqual(['cto@acme-mail.test', 'it@acme-mail.test']);
      // Mail with the customer is contact: the new lead is being worked.
      expect((await service.get(actor('rep'), 'leads', lead.id)).status).toBe(
        'working',
      );
      // The customer wrote on the lead; on the deal only the rep did.
      expect(replied).toHaveReturnedWith('fulfilled');
      expect(replied.mock.calls.map(([, target]) => target)).toEqual([
        { entity: 'leads', id: lead.id },
      ]);
      // A colleague who may read the lead sees the conversation on its
      // timeline, as a summary.
      const feed = await service.historyOf(actor('manager'), 'leads', lead.id);
      expect((await mailIn(feed.data, lead.id))[0]).toMatchObject({
        sourceKey: 'mailbox-rep:lead-thread',
        changes: { subject: '询价', count: 1 },
      });
      // The deal's last contact is that mail.
      expect(
        (await lastExchanges(database, 'opportunities')).get(deal.id),
      ).toBe(Date.parse(ago(20)));
      // The next message of the conversation updates its entry, not a new one.
      mailbox.messages.push({
        id: 'a2',
        accountId: 'mailbox-rep',
        conversationId: 'deal-thread',
        from: { address: 'cto@acme-mail.test', name: 'CTO' },
        to: [{ address: 'rep@example.test' }],
        subject: 'Re: 方案',
        receivedAt: ago(1),
      });
      replied.mockClear();
      expect(await timeline.syncUser('rep', new Date())).toBe(3);
      const deals = await database
        .query()
        .selectFrom('crmHistory')
        .select(['changes'])
        .where('action', '=', 'mail')
        .where('entity', '=', 'opportunities')
        .where('recordId', '=', deal.id)
        .execute();
      expect(deals).toHaveLength(1);
      expect(JSON.parse(toText(deals[0].changes))).toMatchObject({
        subject: 'Re: 方案',
        count: 2,
        fromCustomer: true,
        lastFromName: 'CTO',
      });
      expect(replied.mock.calls.map(([, target]) => target)).toEqual([
        { entity: 'opportunities', id: deal.id },
      ]);
      // Nothing new, nothing written.
      expect(await timeline.syncUser('rep', new Date())).toBe(0);
      // A user without a mailbox has nothing to read.
      expect(await timeline.syncUser('other', new Date())).toBe(0);
    } finally {
      transactions.mockRestore();
      timeline.customerReplied = undefined;
      mailbox.accounts = {};
      mailbox.messages = [];
    }
  });

  it('reads the signed-in user’s mailbox on request, and only when signed in', async () => {
    expect(
      (await request('/mailTimeline/sync', undefined, 'POST', {})).status,
    ).toBe(401);
    const response = await request('/mailTimeline/sync', 'rep', 'POST', {});
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ data: { written: 0 } });
  });
});
