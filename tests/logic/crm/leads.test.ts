import { randomUUID } from 'node:crypto';
import { statistics } from '../../../server/providers/crm/statistics.js';
import {
  toText,
  type CrmRecord,
} from '../../../server/providers/crm/schema.js';
import { describe, expect, it, vi } from 'vitest';
import { ServiceContainer } from '@nocobase/service-provider';
import { convertLead } from '../../../server/providers/crm/conversion.js';
import {
  claimLead,
  recallStalledLeads,
  releaseLead,
} from '../../../server/providers/crm/lead-pool.js';
import { RecordSchemas } from '../../../server/routes/schemas/records.js';
import { type PlanOutcome } from '../../../server/providers/crm/plans/engine.js';
import {
  findDuplicates,
  matchReasons,
  mergeProposal,
} from '../../../server/providers/crm/lead-merge.js';
import { LeadEvaluator } from '../../../server/providers/crm/lead-evaluation.js';
import { fakeModel } from '../../setup/model-fake.js';
import {
  actor,
  database,
  request,
  router,
  sentAbout,
  service,
  startCrmServer,
} from '../../helpers/crm-server.js';

startCrmServer();

describe('duplicate leads and their merge', () => {
  it('matches the same email, phone or person whatever their formatting', () => {
    expect(
      matchReasons(
        {
          email: 'Li@Example.test',
          phone: '138 0143 3591',
          name: '李雷',
          company: '远航物流',
        },
        {
          email: 'li@example.test',
          phone: '+86 13801433591',
          name: '李 雷',
          company: '远航物流有限公司',
        },
      ),
    ).toEqual(['email', 'phone', 'person']);
    expect(
      matchReasons(
        { name: '李雷', company: '远航物流', phone: '3591' },
        { name: '李雷', company: '远洋物流', phone: '+86 3591' },
      ),
    ).toEqual([]);
    // The same LinkedIn profile, written with or without the scheme, on a
    // country's subdomain or with a query.
    expect(
      matchReasons(
        { linkedin: 'https://www.linkedin.com/in/Li-Lei/?trk=x' },
        { linkedin: 'cn.linkedin.com/in/li-lei' },
      ),
    ).toEqual(['linkedin']);
    expect(
      matchReasons(
        { linkedin: 'linkedin.com/in/li-lei' },
        { linkedin: 'linkedin.com/company/li-lei' },
      ),
    ).toEqual([]);
  });
  it('finds a contact with the same LinkedIn profile as a lead not yet created', async () => {
    const company = await service.save(actor('rep'), 'companies', {
      name: 'LinkedIn Match Works',
    });
    const contact = await service.save(actor('rep'), 'contacts', {
      name: 'Ada Park',
      companyId: company.id,
      linkedin: 'https://www.linkedin.com/in/ada-park-match/',
    });
    const found = await findDuplicates(service, actor('rep'), {
      name: 'A. Park',
      linkedin: 'linkedin.com/in/Ada-Park-Match',
    });
    expect(found).toContainEqual(
      expect.objectContaining({
        entity: 'contacts',
        id: contact.id,
        matched: ['linkedin'],
      }),
    );
  });
  it('lists an open lead that repeats this one, and only to those who may read it', async () => {
    const first = await service.save(actor('rep'), 'leads', {
      name: '韩梅',
      company: '合并测试甲',
      email: 'han.mei@merge-a.test',
      source: 'website',
    });
    const second = await service.save(actor('rep'), 'leads', {
      name: '韩梅梅',
      company: '合并测试甲公司',
      email: 'HAN.MEI@merge-a.test',
      source: 'exhibition',
    });
    expect((await request(`/leads/${first.id}/duplicates`)).status).toBe(401);
    expect(
      (await request(`/leads/${first.id}/duplicates`, 'outsider')).status,
    ).toBe(403);
    const response = await request(`/leads/${first.id}/duplicates`, 'rep');
    expect(response.status).toBe(200);
    expect(((await response.json()) as { data: unknown[] }).data).toEqual([
      expect.objectContaining({
        id: second.id,
        matched: ['email'],
        mergeable: true,
      }),
    ]);
    // Without the assistant the proposal keeps the lead with more history.
    await service.save(actor('rep'), 'tasks', {
      name: '首次电话',
      status: 'open',
      dueAt: '2026-10-20T02:00:00Z',
      leadId: second.id,
    });
    const proposal = await mergeProposal(
      service,
      new ServiceContainer(),
      actor('rep'),
      first.id,
      { with: second.id },
    );
    expect(proposal).toMatchObject({ keepId: second.id, ai: false });
    expect(proposal.keepable.sort()).toEqual([first.id, second.id].sort());
  });
  it('merges one lead into another: picked values, tasks and comments moved, the merge on the timeline', async () => {
    const kept = await service.save(actor('rep'), 'leads', {
      name: '林涛',
      company: '合并测试乙',
      phone: '139 0000 1234',
      source: 'website',
      message: '想看演示',
    });
    const merged = await service.save(actor('rep'), 'leads', {
      name: '林涛',
      company: '合并测试乙有限公司',
      phone: '+86 13900001234',
      jobTitle: '技术总监',
      status: 'working',
      source: 'exhibition',
      message: '询问私有化报价',
    });
    const task = await service.save(actor('rep'), 'tasks', {
      name: '报价沟通',
      status: 'open',
      dueAt: '2026-10-21T02:00:00Z',
      leadId: merged.id,
    });
    await service.addComment(actor('rep'), 'leads', merged.id, '预算已批');
    const response = await request(`/leads/${kept.id}/merge`, 'rep', 'POST', {
      from: merged.id,
      picks: { company: merged.id, message: 'both', status: kept.id },
      followUp: false,
    });
    expect(response.status).toBe(200);
    const lead = await service.get(actor('rep'), 'leads', kept.id);
    expect(lead).toMatchObject({
      name: '林涛',
      company: '合并测试乙有限公司',
      status: 'new',
      // Empty on the kept lead, so the other's value, unasked.
      jobTitle: null,
      source: 'website',
      message: '想看演示\n\n---\n\n询问私有化报价',
    });
    await expect(
      service.get(actor('rep'), 'leads', merged.id),
    ).rejects.toMatchObject({ code: 'notFound' });
    expect(await service.get(actor('rep'), 'tasks', task.id)).toMatchObject({
      leadId: kept.id,
    });
    const history = (await service.historyOf(actor('rep'), 'leads', kept.id))
      .data;
    expect(history.find((e) => e.action === 'comment')).toMatchObject({
      changes: { text: '预算已批' },
    });
    expect(history.find((e) => e.action === 'merged')).toMatchObject({
      changes: {
        lead: { id: merged.id, company: '合并测试乙有限公司' },
        tasks: 1,
        comments: 1,
      },
    });
  });
  it("saves the other lead's status when accepting an AI merge proposal", async () => {
    const details = {
      name: 'Ada Park',
      company: 'Merge Works',
      email: 'ada@merge-status.test',
      source: 'website',
    };
    const rep = actor('rep');
    const kept = await service.save(rep, 'leads', {
      ...details,
      status: 'new',
    });
    const other = await service.save(rep, 'leads', {
      ...details,
      status: 'working',
    });
    const container = new ServiceContainer();
    fakeModel(container, {
      keep: 'A',
      reason: 'Keep the original lead.',
      fields: [{ field: 'status', pick: 'B', why: null }],
    });
    const enabled = vi
      .spyOn(service, 'assistantEnabled')
      .mockResolvedValue(true);
    try {
      const proposal = await mergeProposal(service, container, rep, kept.id, {
        with: other.id,
      });
      expect(proposal).toMatchObject({
        ai: true,
        keepId: kept.id,
        picks: { status: other.id },
      });
      const response = await request(
        `/leads/${proposal.keepId}/merge`,
        'rep',
        'POST',
        {
          from: other.id,
          picks: proposal.picks,
          followUp: false,
        },
      );
      expect(response.status).toBe(200);
      expect(await service.get(rep, 'leads', kept.id)).toMatchObject({
        status: 'working',
      });
    } finally {
      enabled.mockRestore();
    }
  });
  it('finds what a lead not yet created repeats, however it is written', async () => {
    const lead = await service.save(actor('rep'), 'leads', {
      name: '郑朗',
      company: '丰润食品集团',
      phone: '138 0245 3665',
      source: 'website',
    });
    const colleague = await service.save(actor('other'), 'leads', {
      name: '王五',
      company: '丰润食品',
      source: 'website',
    });
    const found = await findDuplicates(service, actor('rep'), {
      name: '郑朗',
      company: '丰润食品集团有限公司',
      phone: '+86 138-0245-3665',
    });
    expect(found.slice(0, 2)).toEqual([
      expect.objectContaining({
        entity: 'leads',
        id: lead.id,
        matched: ['phone', 'person'],
        mergeable: true,
      }),
      // The same company, another person: worth knowing, not to merge.
      expect.objectContaining({
        entity: 'leads',
        id: colleague.id,
        matched: ['company'],
        mergeable: false,
      }),
    ]);
  });
  it('merges a lead not yet saved into the one the CRM holds, creating nothing', async () => {
    const held = await service.save(actor('rep'), 'leads', {
      name: '罗雨萱',
      company: '合并测试丁',
      email: 'luo@merge-d.test',
      source: 'marketing',
      message: '下载了白皮书',
    });
    const input = {
      name: '罗雨轩',
      company: '合并测试丁',
      email: 'LUO@merge-d.test',
      jobTitle: '运营主管',
      source: 'exhibition',
      message: '想做巡店应用',
    };
    const proposal = await mergeProposal(
      service,
      new ServiceContainer(),
      actor('rep'),
      held.id,
      { input },
    );
    // The lead the CRM holds is kept; an email only in another case is
    // no choice to make.
    expect(proposal).toMatchObject({ keepId: held.id, keepable: [held.id] });
    expect(proposal.groups).not.toContain('email');
    expect(proposal.groups).toEqual(
      expect.arrayContaining(['name', 'jobTitle', 'source', 'message']),
    );
    const before = (await service.list(actor('rep'), 'leads', { pageSize: 1 }))
      .total;
    const response = await request(`/leads/${held.id}/merge`, 'rep', 'POST', {
      input,
      picks: { jobTitle: 'new', message: 'both' },
      followUp: false,
    });
    expect(response.status).toBe(200);
    expect(
      (await service.list(actor('rep'), 'leads', { pageSize: 1 })).total,
    ).toBe(before);
    expect(await service.get(actor('rep'), 'leads', held.id)).toMatchObject({
      name: '罗雨萱',
      jobTitle: '运营主管',
      source: 'marketing',
      message: '下载了白皮书\n\n---\n\n想做巡店应用',
    });
    const history = (await service.historyOf(actor('rep'), 'leads', held.id))
      .data;
    expect(history.find((e) => e.action === 'merged')).toMatchObject({
      source: 'capture',
      changes: { captured: true, lead: { name: '罗雨轩' } },
    });
    // A status is never taken from a lead that does not exist.
    expect(
      (
        await request(`/leads/${held.id}/merge`, 'rep', 'POST', {
          input,
          picks: { status: 'new' },
          followUp: false,
        })
      ).status,
    ).toBe(400);
  });
  it('refuses a merge the person may not make, or of leads that do not repeat each other', async () => {
    const mine = await service.save(actor('rep'), 'leads', {
      name: '周岚',
      company: '合并测试丙',
      email: 'zhou.lan@merge-c.test',
      source: 'website',
    });
    const theirs = await service.save(actor('other'), 'leads', {
      name: '周岚',
      company: '合并测试丙',
      email: 'zhou.lan@merge-c.test',
      source: 'website',
    });
    const unrelated = await service.save(actor('rep'), 'leads', {
      name: '吴迪',
      company: '无关公司',
      source: 'website',
    });
    expect(
      (
        await request(`/leads/${mine.id}/merge`, 'rep', 'POST', {
          from: theirs.id,
          followUp: false,
        })
      ).status,
    ).toBe(404);
    expect(
      (
        await request(`/leads/${mine.id}/merge`, 'rep', 'POST', {
          from: unrelated.id,
          followUp: false,
        })
      ).status,
    ).toBe(400);
    expect(await service.get(actor('other'), 'leads', theirs.id)).toBeTruthy();
  });
});
describe('the lead pool', () => {
  const pooledLead = async (name: string) => {
    const lead = await service.save(actor('rep'), 'leads', {
      name,
      source: 'website',
      status: 'working',
    });
    await releaseLead(service, actor('rep'), lead.id, 'Not my region');
    return lead;
  };
  const historyOf = (recordId: string, action: string) =>
    database
      .query()
      .selectFrom('crmHistory')
      .selectAll()
      .where('recordId', '=', recordId)
      .where('action', '=', action)
      .execute();

  it('lets only someone who may assign records create a lead without an owner', async () => {
    await expect(
      service.save(actor('rep'), 'leads', {
        name: 'Ownerless by a rep',
        source: 'website',
        ownerId: null,
      }),
    ).rejects.toMatchObject({ code: 'forbidden' });
    const lead = await service.save(actor('manager'), 'leads', {
      name: 'Ownerless by a manager',
      source: 'website',
      ownerId: null,
    });
    expect(lead.ownerId).toBeFalsy();
    expect(lead.pooledAt).toBeTruthy();
    // Only an open lead: an invalid one always has an owner.
    await expect(
      service.save(
        actor('manager'),
        'leads',
        { status: 'invalid', invalidReason: 'spam' },
        lead.id,
      ),
    ).rejects.toMatchObject({ code: 'required' });
  });

  it('releases with a reason, and tells the owner when someone else released it', async () => {
    const lead = await service.save(actor('rep'), 'leads', {
      name: 'Released lead',
      source: 'website',
    });
    await expect(
      releaseLead(service, actor('rep'), lead.id, '  '),
    ).rejects.toMatchObject({ code: 'required' });
    // Someone else's lead, without the assign capability.
    await expect(
      releaseLead(service, actor('other'), lead.id, 'Mine now'),
    ).rejects.toMatchObject({ code: 'forbidden' });
    const released = await releaseLead(
      service,
      actor('manager'),
      lead.id,
      'Rep is on leave',
    );
    expect(released.ownerId).toBeFalsy();
    expect(released.pooledAt).toBeTruthy();
    const [line] = await historyOf(lead.id, 'released');
    expect(line?.actorId).toBe('manager');
    expect(JSON.parse(toText(line?.changes))).toEqual({
      reason: 'Rep is on leave',
      ownerId: 'rep',
    });
    // The timeline reads the reason too, though it is no field of the lead.
    const { data: timeline } = await service.historyOf(
      actor('manager'),
      'leads',
      lead.id,
    );
    expect(
      timeline.find((entry) => entry.action === 'released')?.changes,
    ).toMatchObject({ reason: 'Rep is on leave', ownerId: 'rep' });
    await vi.waitFor(() =>
      expect(
        sentAbout(lead.id).filter(([event]) => event === 'pooled'),
      ).toEqual([
        [
          'pooled',
          'rep',
          `lead-pool:${lead.id}:pooled:rep:${toText(released.pooledAt)}`,
        ],
      ]),
    );
    await expect(
      releaseLead(service, actor('manager'), lead.id, 'Again'),
    ).rejects.toMatchObject({ code: 'inPool' });
  });

  it('withdraws the AI cards waiting on the owner when the lead is released', async () => {
    const lead = await service.save(actor('rep'), 'leads', {
      name: 'Carded lead',
      source: 'website',
    });
    const cardId = randomUUID();
    await database
      .query()
      .insertInto('crmHistory')
      .values({
        id: cardId,
        entity: 'leads',
        recordId: lead.id,
        actorId: 'rep',
        action: 'ai',
        aiStatus: 'pending',
        ai: JSON.stringify({ kind: 'evaluation' }),
        createdAt: new Date().toISOString(),
      } as never)
      .execute();
    await releaseLead(service, actor('rep'), lead.id, 'Wrong market');
    const card = await database
      .query()
      .selectFrom('crmHistory')
      .select(['aiStatus', 'ai'])
      .where('id', '=', cardId)
      .executeTakeFirstOrThrow();
    expect(card.aiStatus).toBe('superseded');
    expect(JSON.parse(toText(card.ai))).toEqual({
      kind: 'evaluation',
      pooled: true,
    });
  });

  it('lets one of two people claiming at once have the lead', async () => {
    const lead = await pooledLead('Contested lead');
    const results = await Promise.allSettled([
      claimLead(service, actor('rep'), lead.id),
      claimLead(service, actor('other'), lead.id),
    ]);
    const won = results.filter((r) => r.status === 'fulfilled');
    const lost = results.filter((r) => r.status === 'rejected');
    expect(won).toHaveLength(1);
    expect(lost).toHaveLength(1);
    expect((lost[0] as PromiseRejectedResult).reason).toMatchObject({
      code: 'alreadyClaimed',
    });
    const claimed = await service.get(actor('admin'), 'leads', lead.id);
    expect(['rep', 'other']).toContain(claimed.ownerId);
    expect(claimed.pooledAt).toBeFalsy();
    expect(await historyOf(lead.id, 'claimed')).toHaveLength(1);
  });

  it('claims and releases through the routes', async () => {
    const lead = await pooledLead('Routed lead');
    const claim = `/leads/${lead.id}/claim`;
    expect((await request(claim, undefined, 'POST', {})).status).toBe(401);
    expect((await request(claim, 'outsider', 'POST', {})).status).toBe(403);
    // Someone who may read leads but does not sell.
    expect((await request(claim, 'admin', 'POST', {})).status).toBe(403);
    const ok = await request(claim, 'other', 'POST', {});
    expect(ok.status).toBe(200);
    expect((await ok.json()).data.ownerId).toBe('other');
    const taken = await request(claim, 'rep', 'POST', {});
    expect(taken.status).toBe(409);
    expect((await taken.json()).error.reason).toBe('ALREADY_CLAIMED');
    const release = `/leads/${lead.id}/release`;
    expect(
      (await request(release, undefined, 'POST', { reason: 'x' })).status,
    ).toBe(401);
    expect((await request(release, 'other', 'POST', {})).status).toBe(400);
    expect(
      (await request(release, 'rep', 'POST', { reason: 'Not mine' })).status,
    ).toBe(403);
    expect(
      (await request(release, 'other', 'POST', { reason: 'Too far' })).status,
    ).toBe(200);
    // The pool's list: open leads with no owner.
    const pool = await (
      await request('/leads?pool=true&pageSize=100&orderBy=-pooledAt', 'rep')
    ).json();
    expect((pool.data as CrmRecord[]).map((r) => r.id)).toContain(lead.id);
    expect(
      RecordSchemas.leads
        .pick({ ownerId: true })
        .parse(pool.data.find((row: CrmRecord) => row.id === lead.id)),
    ).toMatchObject({ ownerId: null });
    expect((pool.data as CrmRecord[]).every((r) => !r.ownerId)).toBe(true);
  });

  it('counts pooled leads as the pool, not as stalled or uncontacted', async () => {
    const lead = await service.save(actor('manager'), 'leads', {
      name: 'Counted pooled lead',
      source: 'website',
      ownerId: null,
    });
    const stats = await statistics(service, actor('manager'), 'leads', {});
    const members = stats.members as Record<string, string[]>;
    expect(members.pool).toContain(lead.id);
    expect(members.uncontacted).not.toContain(lead.id);
    expect(members.stale).not.toContain(lead.id);
  });

  it('refuses the AI a follow-up on a pooled lead', async () => {
    const enabled = vi
      .spyOn(service, 'assistantEnabled')
      .mockResolvedValue(true);
    try {
      const container = new ServiceContainer();
      fakeModel(container, { recommendation: 'follow' });
      const evaluator = new LeadEvaluator(service, container);
      const lead = await pooledLead('Unfollowed lead');
      await expect(
        evaluator.request(actor('manager'), lead.id),
      ).rejects.toMatchObject({ code: 'leadPooled' });
    } finally {
      enabled.mockRestore();
    }
  });

  it('gives a pooled lead to whoever converts it', async () => {
    const lead = await service.save(actor('rep'), 'leads', {
      name: 'Converted pooled lead',
      company: 'Pooled Works',
      source: 'website',
      status: 'working',
    });
    await releaseLead(service, actor('rep'), lead.id, 'Handing over');
    // A rep edits only their own leads: they claim it first.
    await expect(
      convertLead(service, actor('other'), lead.id, {}),
    ).rejects.toMatchObject({ code: 'notFound' });
    const converted = await convertLead(service, actor('manager'), lead.id, {});
    expect(converted.ownerId).toBe('manager');
    expect(converted.status).toBe('converted');
  });

  it('recalls stalled leads while the setting is on, warning the owner the day before', async () => {
    const stale = await service.save(actor('rep'), 'leads', {
      name: 'Long quiet lead',
      source: 'website',
      status: 'working',
    });
    const soon = await service.save(actor('rep'), 'leads', {
      name: 'Nearly quiet lead',
      source: 'website',
      status: 'working',
    });
    const now = new Date();
    const days = (await service.settings()).leadStaleDays;
    const ago = (ms: number) => new Date(now.getTime() - ms).toISOString();
    // The oldest quiet in the database, so a recall of one takes it.
    await database
      .query()
      .updateTable('crmLeads')
      .set({ createdAt: '1990-01-01T00:00:00.000Z' })
      .where('id', '=', stale.id)
      .execute();
    await database
      .query()
      .updateTable('crmLeads')
      .set({ createdAt: ago(days * 86_400_000 - 12 * 3_600_000) })
      .where('id', '=', soon.id)
      .execute();
    // Off (its default; the demo dataset imported earlier turns it on):
    // nothing happens.
    await service.saveSettings(actor('admin'), { leadPoolRecall: false });
    expect(await recallStalledLeads(service, now, 1)).toEqual({
      checked: 0,
      warned: 0,
      recalled: 0,
    });
    await service.saveSettings(actor('admin'), { leadPoolRecall: true });
    try {
      const pass = await recallStalledLeads(service, now, 1);
      expect(pass.recalled).toBe(1);
      const recalled = await service.get(actor('admin'), 'leads', stale.id);
      expect(recalled.ownerId).toBeFalsy();
      expect(recalled.pooledAt).toBeTruthy();
      const [line] = await historyOf(stale.id, 'recalled');
      expect(line?.actorId).toBe('system');
      expect(JSON.parse(toText(line?.changes))).toEqual({
        days,
        ownerId: 'rep',
      });
      const { data: timeline } = await service.historyOf(
        actor('admin'),
        'leads',
        stale.id,
      );
      expect(
        timeline.find((entry) => entry.action === 'recalled')?.changes,
      ).toMatchObject({ days });
      expect(
        sentAbout(stale.id).filter(([event]) => event === 'pooled'),
      ).toHaveLength(1);
      // The other lead's owner is told once, however often the pass runs.
      expect(
        sentAbout(soon.id).filter(([event]) => event === 'poolSoon'),
      ).toHaveLength(1);
      expect(
        (await service.get(actor('admin'), 'leads', soon.id)).ownerId,
      ).toBe('rep');
      await recallStalledLeads(service, now, 0);
      expect(
        sentAbout(soon.id).filter(([event]) => event === 'poolSoon'),
      ).toHaveLength(1);
    } finally {
      await service.saveSettings(actor('admin'), { leadPoolRecall: false });
    }
  });
});
describe('the lead pool in plans', () => {
  // An agent's run acting for `user` with the actions listed.
  const asRun = (
    path: string,
    actions: string[],
    method = 'GET',
    body?: unknown,
    user = 'rep',
  ): Promise<Response> =>
    router.request(path, {
      method,
      headers: {
        'x-test-user': user,
        'x-test-run-actions': actions.join(','),
        'Content-Type': 'application/json',
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  const propose = (user: string, steps: unknown[]) =>
    asRun(
      '/plans',
      ['crm.plans/create'],
      'POST',
      { title: 'Lead pool', steps },
      user,
    );
  const pooled = async (name: string) => {
    const lead = await service.save(actor('rep'), 'leads', {
      name,
      company: 'Pool Works',
      source: 'website',
      status: 'working',
    });
    await releaseLead(service, actor('rep'), lead.id, 'Not my region');
    return lead;
  };

  it('refuses an agent claiming or releasing directly: it proposes a plan', async () => {
    const lead = await pooled('Directly claimed lead');
    const claim = await asRun(
      `/leads/${lead.id}/claim`,
      ['crm.leads/edit'],
      'POST',
      {},
    );
    expect(claim.status).toBe(400);
    expect((await claim.json()).error.reason).toBe('PLAN_REQUIRED');
    // Reading leads alone does not reach it.
    const reading = await asRun(
      `/leads/${lead.id}/claim`,
      ['crm.leads/view'],
      'POST',
      {},
    );
    expect(reading.status).toBe(403);
    const release = await asRun(
      `/leads/${lead.id}/release`,
      ['crm.leads/edit'],
      'POST',
      { reason: 'x' },
    );
    expect(release.status).toBe(400);
    expect((await release.json()).error.reason).toBe('PLAN_REQUIRED');
    expect(
      (await service.get(actor('admin'), 'leads', lead.id)).ownerId,
    ).toBeFalsy();
  });

  it('claims a pooled lead once the person confirms the plan', async () => {
    const lead = await pooled('Planned claim');
    const proposed = await propose('other', [
      { op: 'lead.claim', params: { leadId: lead.id } },
    ]);
    expect(proposed.status).toBe(201);
    const plan = (await proposed.json()).data as PlanOutcome['plan'];
    expect(plan.steps[0]?.check).toMatchObject({
      entity: 'leads',
      id: lead.id,
      // By its title, with its company, as the lead reads everywhere.
      name: 'Planned claim / Pool Works',
      changes: [{ field: 'ownerId', from: null, to: 'other' }],
    });
    // Rehearsed and rolled back: still in the pool.
    expect(
      (await service.get(actor('admin'), 'leads', lead.id)).ownerId,
    ).toBeFalsy();
    const executed = await request(
      `/plans/${plan.id}/execute`,
      'other',
      'POST',
      {
        revision: plan.revision,
      },
    );
    expect(executed.status).toBe(200);
    expect((await executed.json()).data.status).toBe('executed');
    expect((await service.get(actor('admin'), 'leads', lead.id)).ownerId).toBe(
      'other',
    );
    const claimed = await database
      .query()
      .selectFrom('crmHistory')
      .select(['actorId', 'origin'])
      .where('recordId', '=', lead.id)
      .where('action', '=', 'claimed')
      .executeTakeFirstOrThrow();
    expect(claimed.actorId).toBe('other');
    expect(JSON.parse(toText(claimed.origin))).toMatchObject({
      kind: 'plan',
      planId: plan.id,
    });
  });

  it('refuses a plan whose words hold a character the model broke', async () => {
    const lead = await pooled('Broken words');
    const broken = 'Next ��.';
    for (const body of [
      {
        title: broken,
        steps: [{ op: 'lead.claim', params: { leadId: lead.id } }],
      },
      {
        title: 'Lead pool',
        summary: broken,
        steps: [{ op: 'lead.claim', params: { leadId: lead.id } }],
      },
    ]) {
      const response = await asRun(
        '/plans',
        ['crm.plans/create'],
        'POST',
        body,
        'other',
      );
      expect(response.status).toBe(400);
      expect(JSON.stringify(await response.json())).toContain('U+FFFD');
    }
    const release = await propose('rep', [
      { op: 'lead.release', params: { leadId: lead.id, reason: broken } },
    ]);
    expect(release.status).toBe(400);
  });

  it('refuses a claim the person may not make when the plan is rehearsed', async () => {
    const lead = await pooled('Unclaimable by an administrator');
    // An administrator reads leads but does not sell.
    const refused = await propose('admin', [
      { op: 'lead.claim', params: { leadId: lead.id } },
    ]);
    expect(refused.status).toBe(400);
    expect(await refused.json()).toMatchObject({
      error: {
        reason: 'PLAN_STEP_REFUSED',
        fieldViolations: [{ field: 'steps.1' }],
      },
    });
  });

  it('releases the person’s own lead with its reason once confirmed', async () => {
    const lead = await service.save(actor('rep'), 'leads', {
      name: 'Planned release',
      source: 'website',
      status: 'nurturing',
    });
    // The reason is required.
    expect(
      (
        await propose('rep', [
          { op: 'lead.release', params: { leadId: lead.id } },
        ])
      ).status,
    ).toBe(400);
    // Someone else's lead, without the assign capability.
    const theirs = await propose('other', [
      { op: 'lead.release', params: { leadId: lead.id, reason: 'Not mine' } },
    ]);
    expect(await theirs.json()).toMatchObject({
      error: { reason: 'PLAN_STEP_REFUSED' },
    });
    const proposed = await propose('rep', [
      {
        op: 'lead.release',
        params: { leadId: lead.id, reason: 'Moving to the north region' },
      },
    ]);
    expect(proposed.status).toBe(201);
    const plan = (await proposed.json()).data as PlanOutcome['plan'];
    expect(plan.steps[0]?.check?.changes).toEqual([
      { field: 'ownerId', from: 'rep', to: null },
      { field: 'reason', from: null, to: 'Moving to the north region' },
    ]);
    expect((await service.get(actor('admin'), 'leads', lead.id)).ownerId).toBe(
      'rep',
    );
    // The person rewords the reason on the card; an empty one is refused.
    const reword = (revision: number, reason: string) =>
      request(`/plans/${plan.id}/steps/1`, 'rep', 'PATCH', {
        revision,
        values: { reason },
      });
    expect((await reword(plan.revision, '  ')).status).toBe(400);
    const reworded = await reword(plan.revision, 'Moving to the north office');
    expect(reworded.status).toBe(200);
    const revised = (await reworded.json()).data as PlanOutcome['plan'];
    expect(revised.steps[0]?.check?.changes).toContainEqual({
      field: 'reason',
      from: null,
      to: 'Moving to the north office',
    });
    expect(
      (
        await request(`/plans/${plan.id}/execute`, 'rep', 'POST', {
          revision: revised.revision,
        })
      ).status,
    ).toBe(200);
    const released = await service.get(actor('admin'), 'leads', lead.id);
    expect(released.ownerId).toBeFalsy();
    expect(released.pooledAt).toBeTruthy();
    const line = await database
      .query()
      .selectFrom('crmHistory')
      .select('changes')
      .where('recordId', '=', lead.id)
      .where('action', '=', 'released')
      .executeTakeFirstOrThrow();
    expect(JSON.parse(toText(line.changes))).toEqual({
      reason: 'Moving to the north office',
      ownerId: 'rep',
    });
  });
});
