import { randomUUID } from 'node:crypto';
import { agenda, dashboard } from '../../../server/providers/crm/dashboard.js';
import {
  fieldsFor,
  lostReasons,
  object,
  toText,
  entities,
  type CrmRecord,
} from '../../../server/providers/crm/schema.js';
import phoneMigration from '../../../database/main/migrations/202610030001_crm_phone_numbers.js';
import { normalizePhone } from '../../../server/providers/crm/phone.js';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { type FilterAst, type Row } from '@nocobase/db';
import type { Knex } from 'knex';
import {
  endOfDay,
  isEndOfDay,
} from '../../../server/providers/crm/zone-time.js';
import {
  lastExchanges,
  upcomingTasks,
} from '../../../server/providers/crm/exchanges.js';
import {
  conditions,
  taskGrants,
  type Actor,
} from '../../../server/providers/crm/authorization.js';
import { isSettingsEntity } from '../../../server/providers/crm/resources.js';
import { RELATED_PAGE } from '../../../server/providers/crm/service.js';
import {
  conversionPreview,
  convertLead,
} from '../../../server/providers/crm/conversion.js';
import { pendingDecisions } from '../../../server/providers/crm/lead-evaluation.js';
import {
  actor,
  authorization,
  collectionGrant,
  database,
  request,
  service,
  startCrmServer,
} from '../../helpers/crm-server.js';

startCrmServer();

describe('CRM decision and detail queries', () => {
  const matches = (field: string, value: string): FilterAst => ({
    kind: 'filter',
    version: 1,
    root: {
      kind: 'group',
      logic: 'and',
      items: [{ kind: 'condition', path: [field], operator: '$eq', value }],
    },
  });
  const reader = async (id: string) => {
    const user = actor(id);
    const decisions: NonNullable<Actor['decisions']> = {};
    for (const entity of entities) {
      // Settings objects (the exchange rates) are not a seller's to read;
      // nothing here decides about them.
      if (isSettingsEntity(entity)) continue;
      decisions[`${entity}.read`] = await conditions(user, entity, 'read');
    }
    return { ...user, decisions };
  };

  it('batches pending cards by update scope and keeps handled cards on read-only leads', async () => {
    const rep = await reader('rep');
    const read = rep.decisions['leads.read']!;
    rep.decisions['leads.read'] = {
      ...read,
      fields: read.fields.filter((field) => field !== 'source'),
    };
    rep.decisions['leads.update'] = {
      ...read,
      action: 'update',
      scope: matches('source', 'website'),
    };
    const lead = (source: string) =>
      service.save(actor('rep'), 'leads', {
        name: randomUUID(),
        source,
      });
    const editable = await lead('website');
    const locked = await lead('exhibition');
    const card = (recordId: string, aiStatus: string) => ({
      id: randomUUID(),
      recordId,
      entity: 'leads',
      actorId: rep.id,
      action: 'ai',
      source: 'ai',
      aiStatus,
      ai: JSON.stringify({ kind: 'evaluation' }),
      changes: JSON.stringify({}),
      createdAt: new Date().toISOString(),
    });
    const first = card(editable.id, 'pending');
    const hidden = card(locked.id, 'pending');
    const handled = card(locked.id, 'dismissed');
    const cards = [first, hidden, handled];
    const query = database.query();
    onTestFinished(async () => {
      await query
        .deleteFrom('crmHistory')
        .where(
          'id',
          'in',
          cards.map((c) => c.id),
        )
        .execute();
    });
    const client = await database.connection().client<Knex>();
    const list = async () => {
      let reads = 0;
      const count = ({ sql }: { sql: string }) => {
        if (/\bcrm_leads\b/i.test(sql)) reads++;
      };
      client.on('query', count);
      try {
        const result = await pendingDecisions(service, rep, {
          state: 'all',
          pageSize: 100,
        });
        return { reads, ids: result.data.map((item) => item.id) };
      } finally {
        client.off('query', count);
      }
    };
    await query.insertInto('crmHistory').values(first).execute();
    const one = await list();
    expect(one.reads).toBeGreaterThan(0);
    expect(one.ids).toContain(first.id);
    await query.insertInto('crmHistory').values([hidden, handled]).execute();
    const mixed = await list();
    expect(mixed.reads).toBe(one.reads);
    expect(mixed.ids).toEqual(expect.arrayContaining([first.id, handled.id]));
    expect(mixed.ids).not.toContain(hidden.id);
    rep.decisions['leads.update'] = null;
    const denied = await list();
    expect(denied.ids).not.toContain(first.id);
    expect(denied.ids).toContain(handled.id);
  });

  it('evaluates independent detail scopes without returning hidden fields or permission markers', async () => {
    const lead = await service.save(actor('rep'), 'leads', {
      name: 'Scoped detail',
    });
    const user = await reader('manager');
    const read = user.decisions['leads.read']!;
    user.decisions['leads.read'] = {
      ...read,
      fields: ['id', 'name', 'status'],
    };
    user.decisions['leads.update'] = {
      ...read,
      action: 'update',
      scope: matches('ownerId', 'rep'),
    };
    user.decisions['leads.delete'] = await conditions(
      actor('manager'),
      'leads',
      'delete',
    );
    const detail = await service.detail(user, 'leads', lead.id);
    expect(detail.record).toEqual({
      id: lead.id,
      name: lead.name,
      status: lead.status,
    });
    expect(detail.permissions).toMatchObject({ edit: true, delete: false });
    user.decisions['leads.read'] = {
      ...read,
      scope: matches('ownerId', 'manager'),
    };
    await expect(service.detail(user, 'leads', lead.id)).rejects.toMatchObject({
      code: 'notFound',
    });
    await database
      .query()
      .updateTable('crmLeads')
      .set({ status: 'converted' })
      .where('id', '=', lead.id)
      .execute();
    expect(
      (await service.detail(actor('admin'), 'leads', lead.id)).permissions,
    ).toMatchObject({ edit: false, delete: false });
  });

  it('counts every blocker beyond the first page and outside the visible scope', async () => {
    const manager = actor('manager');
    const company = await service.save(manager, 'companies', {
      name: 'Company with hidden records',
    });
    const deal = await service.save(manager, 'opportunities', {
      name: 'Hidden deal',
      ownerId: 'rep',
      companyId: company.id,
    });
    const approval = await service.save(actor('rep'), 'approvals', {
      name: 'Hidden approval',
      opportunityId: deal.id,
      topic: 'discount',
      description: 'Terms',
      approverId: 'manager',
    });
    await service.approvalAction(actor('rep'), approval.id, 'submit');
    const contact = await service.save(manager, 'contacts', {
      name: 'Visible contact',
      companyId: company.id,
    });
    const query = database.query();
    const row = await query
      .selectFrom('crmContacts')
      .selectAll()
      .where('id', '=', contact.id)
      .executeTakeFirstOrThrow();
    await query
      .insertInto('crmContacts')
      .values(
        Array.from({ length: RELATED_PAGE + 1 }, () => ({
          ...row,
          id: randomUUID(),
        })),
      )
      .execute();
    const all = await service.detail(manager, 'companies', company.id);
    expect(object(all.related).contacts).toHaveLength(RELATED_PAGE);
    expect(all.blockers).toEqual({
      contacts: RELATED_PAGE + 2,
      opportunities: 1,
    });
    const restricted = await reader('manager');
    for (const entity of ['companies', 'opportunities'] as const)
      restricted.decisions[`${entity}.delete`] = await conditions(
        manager,
        entity,
        'delete',
      );
    for (const child of ['contacts', 'opportunities', 'approvals'] as const) {
      const key = `${child}.read`;
      restricted.decisions[key] = {
        ...restricted.decisions[key]!,
        scope: matches('id', contact.id),
      };
    }
    const companyView = await service.detail(
      restricted,
      'companies',
      company.id,
    );
    expect(companyView.relatedTotals).toMatchObject({
      contacts: 1,
      opportunities: 0,
    });
    expect(companyView.blockers).toEqual(all.blockers);
    restricted.decisions['opportunities.read'] = await conditions(
      manager,
      'opportunities',
      'read',
    );
    const dealView = await service.detail(restricted, 'opportunities', deal.id);
    expect(object(dealView.relatedTotals).approvals).toBe(0);
    expect(dealView.blockers).toEqual({ approvals: 1 });
    expect(dealView.history).not.toContainEqual(
      expect.objectContaining({ entity: 'approvals' }),
    );
    await expect(
      service.remove(restricted, 'opportunities', deal.id),
    ).rejects.toMatchObject({ code: 'relatedRecords' });
  });
});
describe('CRM API security and domain rules', () => {
  it('counts recent completions and legacy tasks dated only by their due date', async () => {
    const count = async () => {
      const board = await dashboard(service, actor('rep'), {});
      return Number((board.business as Row).completedThisMonth);
    };
    const initial = await count();
    const task = await service.save(actor('rep'), 'tasks', {
      name: 'Recent contact',
      status: 'completed',
    });
    const old = new Date(Date.now() - 60 * 86400000);
    const change = (completedAt: Date | null, dueAt: Date) =>
      database
        .query()
        .updateTable('crmTasks')
        .set({ completedAt, dueAt })
        .where('id', '=', task.id)
        .execute();
    try {
      await change(new Date(), old);
      expect(await count()).toBe(initial + 1);
      await change(null, new Date());
      expect(await count()).toBe(initial + 1);
      await change(old, old);
      expect(await count()).toBe(initial);
    } finally {
      await database
        .query()
        .deleteFrom('crmTasks')
        .where('id', '=', task.id)
        .execute();
    }
  });
  it('allows shared reads, own updates, creator-only manager deletes and admin deletes', async () => {
    const lead = await service.save(actor('rep'), 'leads', {
      name: 'Permission test',
    });
    expect((await request(`/leads/${lead.id}`, 'other')).status).toBe(200);
    expect(
      (
        await request(`/leads/${lead.id}`, 'other', 'PATCH', {
          name: 'Wrong owner',
        })
      ).status,
    ).toBe(404);
    expect((await request(`/leads/${lead.id}`, 'rep', 'DELETE')).status).toBe(
      403,
    );
    expect(
      (
        await request(`/leads/${lead.id}`, 'rep', 'PATCH', {
          name: 'Updated by owner',
        })
      ).status,
    ).toBe(200);
    // A manager deletes only what they created; this lead is the rep's, so
    // for deletion it is out of their scope. An administrator may delete it.
    expect(
      (await request(`/leads/${lead.id}`, 'manager', 'DELETE')).status,
    ).toBe(404);
    expect((await request(`/leads/${lead.id}`, 'admin', 'DELETE')).status).toBe(
      204,
    );
    await expect(
      service.save(actor('rep'), 'leads', {
        name: 'Cannot assign',
        ownerId: 'other',
      }),
    ).rejects.toMatchObject({ code: 'forbidden' });
  });
  it('takes lead-only tasks when a lead is deleted and keeps anchored ones', async () => {
    const lead = await service.save(actor('manager'), 'leads', {
      name: 'Lead with tasks',
    });
    const company = await service.save(actor('manager'), 'companies', {
      name: 'Anchor for kept task',
    });
    const leadOnly = await service.save(actor('manager'), 'tasks', {
      name: 'Lead only',
      dueAt: '2026-09-01T09:00:00.000Z',
      leadId: lead.id,
    });
    // Linked both ways, as a task could be before a task concerned either a
    // lead or a company.
    const anchored = await service.save(actor('manager'), 'tasks', {
      name: 'Also on the company',
      dueAt: '2026-09-01T09:00:00.000Z',
      leadId: lead.id,
    });
    await database
      .query()
      .updateTable('crmTasks')
      .set({ companyId: company.id })
      .where('id', '=', anchored.id)
      .execute();
    await service.remove(actor('manager'), 'leads', toText(lead.id));
    await expect(
      service.get(actor('manager'), 'tasks', toText(leadOnly.id)),
    ).rejects.toMatchObject({ code: 'notFound' });
    // The survivor keeps every other link, so it still satisfies the rule that an
    // task must reference a lead, company or opportunity.
    const kept = await service.get(
      actor('manager'),
      'tasks',
      toText(anchored.id),
    );
    expect(kept.leadId).toBeNull();
    expect(kept.companyId).toBe(company.id);
    await expect(
      service.get(actor('manager'), 'leads', toText(lead.id)),
    ).rejects.toMatchObject({ code: 'notFound' });
  });
  it('deletes a company with only tasks, cascading like a lead, and reports blockers', async () => {
    const company = await service.save(actor('manager'), 'companies', {
      name: 'Company with tasks',
    });
    const lead = await service.save(actor('manager'), 'leads', {
      name: 'Anchor lead',
    });
    const companyOnly = await service.save(actor('manager'), 'tasks', {
      name: 'Company only',
      dueAt: '2026-09-01T09:00:00.000Z',
      companyId: company.id,
    });
    // Linked both ways, as a task could be before a task concerned either a
    // lead or a company.
    const anchored = await service.save(actor('manager'), 'tasks', {
      name: 'Also on a lead',
      dueAt: '2026-09-01T09:00:00.000Z',
      companyId: company.id,
    });
    await database
      .query()
      .updateTable('crmTasks')
      .set({ leadId: lead.id })
      .where('id', '=', anchored.id)
      .execute();
    // Tasks alone do not block, so the detail reports nothing in the way.
    const before = await service.detail(
      actor('manager'),
      'companies',
      toText(company.id),
    );
    expect(before.blockers).toEqual({});
    // A contact does block, and is named in the count.
    const contact = await service.save(actor('manager'), 'contacts', {
      name: 'Blocking contact',
      companyId: company.id,
    });
    const blocked = await service.detail(
      actor('manager'),
      'companies',
      toText(company.id),
    );
    expect(blocked.blockers).toEqual({ contacts: 1 });
    await expect(
      service.remove(actor('manager'), 'companies', toText(company.id)),
    ).rejects.toMatchObject({ code: 'relatedRecords' });
    // A contact deletes directly: it is taken out of the opportunities that
    // list it, and those survive.
    const deal = await service.save(actor('manager'), 'opportunities', {
      name: 'Deal with contact',
      companyId: company.id,
      contacts: [{ contactId: contact.id, role: 'other' }],
    });
    const contactDetail = await service.detail(
      actor('manager'),
      'contacts',
      toText(contact.id),
    );
    expect(contactDetail.blockers).toEqual({});
    expect(contactDetail.unlinks).toEqual({ opportunities: 1 });
    await service.remove(actor('manager'), 'contacts', toText(contact.id));
    expect(
      (await service.get(actor('manager'), 'opportunities', toText(deal.id)))
        .contacts,
    ).toEqual([]);
    // An opportunity's tasks are unlinked, not deleted: a task on
    // a deal always carries the deal's company too, so it keeps an anchor.
    const dealOnly = await service.save(actor('manager'), 'tasks', {
      name: 'Deal only',
      dueAt: '2026-09-02T09:00:00.000Z',
      opportunityId: deal.id,
    });
    await database
      .query()
      .updateTable('crmTasks')
      .set({ opportunityId: deal.id })
      .where('id', '=', anchored.id)
      .execute();
    expect(
      (await service.detail(actor('manager'), 'opportunities', toText(deal.id)))
        .blockers,
    ).toEqual({});
    await service.remove(actor('manager'), 'opportunities', toText(deal.id));
    const unlinked = await service.get(
      actor('manager'),
      'tasks',
      toText(dealOnly.id),
    );
    expect(unlinked.opportunityId).toBeNull();
    expect(unlinked.companyId).toBe(company.id);
    expect(
      (await service.get(actor('manager'), 'tasks', toText(anchored.id)))
        .opportunityId,
    ).toBeNull();
    await service.remove(actor('manager'), 'companies', toText(company.id));
    await expect(
      service.get(actor('manager'), 'tasks', toText(companyOnly.id)),
    ).rejects.toMatchObject({ code: 'notFound' });
    const kept = await service.get(
      actor('manager'),
      'tasks',
      toText(anchored.id),
    );
    expect(kept.companyId).toBeNull();
    expect(kept.leadId).toBe(lead.id);
  });
  it("carries a lead's gender to its contact and keeps a company's annual revenue", async () => {
    const lead = await service.save(actor('rep'), 'leads', {
      name: 'Gendered Person',
      company: 'Revenue Works',
      gender: 'female',
      source: 'exhibition',
    });
    const converted = await convertLead(service, actor('rep'), lead.id, {});
    const contact = await service.get(
      actor('rep'),
      'contacts',
      toText(converted.convertedContactId),
    );
    expect(contact.gender).toBe('female');
    const company = await service.save(
      actor('rep'),
      'companies',
      { annualRevenue: 120000000, currency: 'CNY' },
      toText(converted.convertedCompanyId),
    );
    expect(Number(company.annualRevenue)).toBe(120000000);
    expect(company.currency).toBe('CNY');
  });
  it("carries a lead's annual revenue and its currency to the company", async () => {
    const lead = await service.save(actor('rep'), 'leads', {
      name: 'Revenue Person',
      company: 'Turnover Works',
      annualRevenue: 8500000,
      currency: 'USD',
      source: 'exhibition',
    });
    const converted = await convertLead(service, actor('rep'), lead.id, {});
    const company = await service.get(
      actor('rep'),
      'companies',
      toText(converted.convertedCompanyId),
    );
    expect(Number(company.annualRevenue)).toBe(8500000);
    expect(company.currency).toBe('USD');
  });
  it('saves the values the person changed in the conversion dialog', async () => {
    const lead = await service.save(actor('rep'), 'leads', {
      name: 'Edited Person',
      company: 'Edited Works',
      jobTitle: 'Buyer',
      source: 'exhibition',
    });
    const converted = await convertLead(service, actor('rep'), lead.id, {
      company: { industry: 'manufacturing', website: 'https://edited.test' },
      contact: { jobTitle: 'Purchasing director', phone: '13800000000' },
      createOpportunity: true,
      opportunityName: 'Edited deal',
      amount: 50000,
      opportunity: {
        currency: 'EUR',
        expectedCloseAt: '2026-12-31',
        // Only the currency and the close date are taken from here.
        stage: 'won',
      },
    });
    expect(
      await service.get(
        actor('rep'),
        'companies',
        toText(converted.convertedCompanyId),
      ),
    ).toMatchObject({
      name: 'Edited Works',
      industry: 'manufacturing',
      website: 'https://edited.test',
      source: 'exhibition',
    });
    expect(
      await service.get(
        actor('rep'),
        'contacts',
        toText(converted.convertedContactId),
      ),
    ).toMatchObject({
      name: 'Edited Person',
      jobTitle: 'Purchasing director',
      phone: '13800000000',
    });
    const deal = await service.get(
      actor('rep'),
      'opportunities',
      toText(converted.convertedOpportunityId),
    );
    // A converted lead's deal starts at qualification.
    expect(deal).toMatchObject({ currency: 'EUR', stage: 'qualification' });
    expect(toText(deal.expectedCloseAt).slice(0, 10)).toBe('2026-12-31');
  });
  it('names an opportunity saved without a name as the forms suggest, in the working language', async () => {
    const before = (await service.settings()).aiLanguage;
    try {
      await service.saveSettings(actor('admin'), { aiLanguage: 'en-US' });
      const company = await service.save(actor('rep'), 'companies', {
        name: 'Unnamed Deal Works',
      });
      // Through the API, a plan or an import.
      expect(
        await service.save(actor('rep'), 'opportunities', {
          companyId: company.id,
        }),
      ).toMatchObject({ name: 'Unnamed Deal Works opportunity' });
      // A conversion that names none.
      const lead = await service.save(actor('rep'), 'leads', {
        name: 'Unnamed Person',
        company: 'Unnamed Convert Works',
        source: 'website',
      });
      const converted = await convertLead(service, actor('rep'), lead.id, {
        createOpportunity: true,
      });
      expect(
        await service.get(
          actor('rep'),
          'opportunities',
          toText(converted.convertedOpportunityId),
        ),
      ).toMatchObject({ name: 'Unnamed Convert Works opportunity' });
      // In Chinese, and a company name at the column's length keeps the
      // suffix within it.
      await service.saveSettings(actor('admin'), { aiLanguage: 'zh-CN' });
      const long = await service.save(actor('rep'), 'companies', {
        name: 'L'.repeat(255),
      });
      const named = await service.save(actor('rep'), 'opportunities', {
        companyId: long.id,
      });
      expect(toText(named.name)).toHaveLength(255);
      expect(
        toText(named.name).endsWith(
          (
            await import('../../../server/locales/crm-ai/texts/index.js')
          ).aiTexts('zh-CN').opportunitySuffix,
        ),
      ).toBe(true);
    } finally {
      await service.saveSettings(actor('admin'), { aiLanguage: before });
    }
  });
  it('converts atomically, links historical tasks and makes the lead immutable', async () => {
    const lead = await service.save(actor('rep'), 'leads', {
      name: 'Contact A',
      company: 'Company A',
      email: 'a@example.test',
      linkedin: 'linkedin.com/in/contact-a',
    });
    const task = await service.save(actor('rep'), 'tasks', {
      name: 'Intro',
      leadId: lead.id,
      dueAt: '2026-09-09T01:00:00Z',
    });
    // A task still to do is no contact yet; a comment on one made is.
    expect((await service.get(actor('rep'), 'leads', lead.id)).status).toBe(
      'new',
    );
    await service.addComment(actor('rep'), 'leads', lead.id, 'Called them.');
    expect((await service.get(actor('rep'), 'leads', lead.id)).status).toBe(
      'working',
    );
    const before = (await service.list(actor('rep'), 'companies')).total;
    await expect(
      convertLead(service, actor('rep'), lead.id, {
        createOpportunity: true,
        amount: -1,
      }),
    ).rejects.toMatchObject({ code: 'invalidInput' });
    expect((await service.list(actor('rep'), 'companies')).total).toBe(before);
    expect((await service.get(actor('rep'), 'leads', lead.id)).status).toBe(
      'working',
    );
    const converted = await convertLead(service, actor('rep'), lead.id, {
      createOpportunity: true,
      amount: 1200,
    });
    expect(converted.status).toBe('converted');
    // The person's LinkedIn profile goes to the contact the conversion made.
    expect(
      (
        await service.get(
          actor('rep'),
          'contacts',
          toText(converted.convertedContactId),
        )
      ).linkedin,
    ).toBe('linkedin.com/in/contact-a');
    const linked = await service.get(actor('rep'), 'tasks', task.id);
    expect(linked.companyId).toBe(converted.convertedCompanyId);
    expect(linked.opportunityId).toBe(converted.convertedOpportunityId);
    await expect(
      service.save(actor('rep'), 'leads', { name: 'No' }, lead.id),
    ).rejects.toMatchObject({ code: 'convertedReadOnly' });
    await expect(
      service.remove(actor('admin'), 'leads', lead.id),
    ).rejects.toMatchObject({ code: 'convertedReadOnly' });
  });
  it('finds the company, the contact and the open deals a conversion may duplicate', async () => {
    const company = await service.save(actor('rep'), 'companies', {
      name: 'Duplicate Optics',
    });
    // The lead gave no phone or e-mail: its person is found by name at the
    // matching company, not by name alone elsewhere.
    const same = await service.save(actor('rep'), 'contacts', {
      name: 'Wei Zhang',
      companyId: company.id,
    });
    const elsewhere = await service.save(actor('rep'), 'companies', {
      name: 'Unrelated Works',
    });
    await service.save(actor('rep'), 'contacts', {
      name: 'Wei Zhang',
      companyId: elsewhere.id,
    });
    const open = await service.save(actor('rep'), 'opportunities', {
      name: 'Optics rollout',
      companyId: company.id,
      amount: 100,
    });
    await service.save(actor('rep'), 'opportunities', {
      name: 'Optics pilot',
      companyId: company.id,
      amount: 100,
      stage: 'lost',
      lostReason: lostReasons[0],
    });
    const lead = await service.save(actor('rep'), 'leads', {
      name: 'Wei Zhang',
      company: 'Duplicate Optics',
    });
    const preview = await conversionPreview(service, actor('rep'), lead.id);
    expect((preview.companies as CrmRecord[]).map((r) => r.id)).toEqual([
      company.id,
    ]);
    expect((preview.contacts as CrmRecord[]).map((r) => r.id)).toEqual([
      same.id,
    ]);
    expect((preview.opportunities as CrmRecord[]).map((r) => r.id)).toEqual([
      open.id,
    ]);
    // A company the CRM does not know: nothing to link, no deals.
    const fresh = await service.save(actor('rep'), 'leads', {
      name: 'Wei Zhang',
      company: 'Brand New Glass',
    });
    expect(
      await conversionPreview(service, actor('rep'), fresh.id),
    ).toMatchObject({ companies: [], contacts: [], opportunities: [] });
  });
  it('sorts contact opportunities before paging, including display order and ties', async () => {
    const company = await service.save(actor('rep'), 'companies', {
      name: 'Contact order',
    });
    const person = await service.save(actor('rep'), 'contacts', {
      name: 'Jordan',
      companyId: company.id,
    });
    const deals: string[] = [];
    onTestFinished(async () => {
      for (const id of deals)
        await service.remove(actor('admin'), 'opportunities', id);
      await service.remove(actor('admin'), 'contacts', person.id);
      await service.remove(actor('admin'), 'companies', company.id);
    });
    for (const name of ['Plan 10', 'Plan 2', 'Excluded', 'Plan 3']) {
      const deal = await service.save(actor('rep'), 'opportunities', {
        companyId: company.id,
        name,
        contacts:
          name === 'Excluded' ? [] : [{ contactId: person.id, role: 'other' }],
      });
      deals.push(deal.id);
      await database
        .query()
        .updateTable('crmOpportunities')
        .set({
          createdAt:
            name === 'Plan 10'
              ? '2025-01-01T00:00:00Z'
              : '2025-01-02T00:00:00Z',
        })
        .where('id', '=', deal.id)
        .execute();
    }
    const list = (sort: string, page = 1) =>
      service.list(actor('rep'), 'opportunities', {
        contactId: person.id,
        sort,
        page,
        pageSize: 1,
      });
    expect(await list('name')).toMatchObject({
      total: 3,
      data: [{ name: 'Plan 2' }],
    });
    expect(await list('-name', 2)).toMatchObject({
      data: [{ name: 'Plan 3' }],
    });
    expect(await list('createdAt')).toMatchObject({
      data: [{ name: 'Plan 10' }],
    });
    // PostgreSQL cannot order a JSON column in SQL. Blank attachments
    // tie, so they use the same creation order as the default list.
    expect(await list('attachments')).toEqual(await list('-createdAt'));
  });
  it('keeps retired loss and pause reasons on unrelated edits but rejects newly supplied invalid reasons', async () => {
    const company = await service.save(actor('rep'), 'companies', {
      name: 'Legacy reasons',
    });
    const deals: string[] = [];
    onTestFinished(async () => {
      for (const id of deals)
        await service.remove(actor('admin'), 'opportunities', id);
      await service.remove(actor('admin'), 'companies', company.id);
    });
    for (const [stage, key] of [
      ['lost', 'lostReason'],
      ['paused', 'pauseReason'],
    ] as const) {
      const deal = await service.save(actor('rep'), 'opportunities', {
        companyId: company.id,
        name: 'Existing',
      });
      deals.push(deal.id);
      await database
        .query()
        .updateTable('crmOpportunities')
        .set({ stage, [key]: 'retired' })
        .where('id', '=', deal.id)
        .execute();
      const edit = (changes: Row) =>
        service.save(actor('rep'), 'opportunities', changes, deal.id);
      expect(await edit({ name: 'Renamed' })).toMatchObject({
        stage,
        [key]: 'retired',
      });
      await expect(edit({ [key]: 'unknown' })).rejects.toMatchObject({
        code: 'invalidInput',
        field: key,
      });
      await expect(edit({ [key]: null })).rejects.toMatchObject({
        code: 'required',
        field: key,
      });
    }
  });
  it('validates opportunity contacts and preserves customer status after reopening', async () => {
    const company = await service.save(actor('rep'), 'companies', {
      name: 'Deal company',
    });
    const other = await service.save(actor('rep'), 'companies', {
      name: 'Other company',
    });
    const contact = await service.save(actor('rep'), 'contacts', {
      name: 'Wrong company',
      companyId: other.id,
    });
    await expect(
      service.save(actor('rep'), 'opportunities', {
        name: 'Bad deal',
        companyId: company.id,
        contacts: [{ contactId: contact.id, role: 'other', primary: true }],
      }),
    ).rejects.toMatchObject({ code: 'companyMismatch' });
    const opportunity = await service.save(actor('rep'), 'opportunities', {
      name: 'Deal',
      companyId: company.id,
      amount: 100,
    });
    await expect(
      service.save(
        actor('rep'),
        'opportunities',
        { stage: 'lost' },
        opportunity.id,
      ),
    ).rejects.toMatchObject({ field: 'lostReason' });
    const won = await service.save(
      actor('rep'),
      'opportunities',
      { stage: 'won' },
      opportunity.id,
    );
    expect(won.closedAt).toBeTruthy();
    expect(
      (await service.get(actor('rep'), 'companies', company.id)).status,
    ).toBe('customer');
    const reopened = await service.save(
      actor('rep'),
      'opportunities',
      { stage: 'negotiation' },
      opportunity.id,
    );
    expect(reopened.closedAt).toBeNull();
    expect(
      (await service.get(actor('rep'), 'companies', company.id)).status,
    ).toBe('customer');
  });
  it('moves a deal to another company without its contacts, and never with tasks', async () => {
    const [from, to] = await Promise.all(
      ['Move from', 'Move to'].map((name) =>
        service.save(actor('rep'), 'companies', { name, source: 'website' }),
      ),
    );
    const contact = await service.save(actor('rep'), 'contacts', {
      name: 'Old company person',
      companyId: from.id,
      gender: 'unknown',
    });
    const deal = await service.save(actor('rep'), 'opportunities', {
      name: 'Moving deal',
      companyId: from.id,
      contacts: [{ contactId: contact.id, role: 'other' }],
    });
    // Its contacts are the old company's people: moving it alone is refused.
    await expect(
      service.save(
        actor('rep'),
        'opportunities',
        { companyId: to.id },
        deal.id,
      ),
    ).rejects.toMatchObject({ code: 'companyMismatch' });
    // Moved together with the contacts taken off, as the page confirms it.
    const moved = await service.save(
      actor('rep'),
      'opportunities',
      { companyId: to.id, contacts: [] },
      deal.id,
    );
    expect(moved.companyId).toBe(to.id);
    expect(moved.contacts).toEqual([]);
    // Once it has tasks it stays with its company, and says so first.
    await service.save(actor('rep'), 'tasks', {
      name: 'Deal call',
      opportunityId: deal.id,
      dueAt: '2026-09-01T02:00:00.000Z',
    });
    await expect(
      service.save(
        actor('rep'),
        'opportunities',
        { companyId: from.id, contacts: [] },
        deal.id,
      ),
    ).rejects.toMatchObject({ code: 'opportunityHasTasks' });
  });
  it('keeps a field within what its column holds', async () => {
    const save = (input: Record<string, unknown>) =>
      service.save(actor('rep'), 'leads', {
        name: 'Limit lead',
        source: 'website',
        ...input,
      });
    // A single-line value fits the 255-character column on any database.
    expect((await save({ company: 'x'.repeat(255) })).company).toHaveLength(
      255,
    );
    await expect(save({ company: 'x'.repeat(256) })).rejects.toMatchObject({
      code: 'invalidInput',
      field: 'company',
    });
    // A long text takes up to 30,000 characters.
    expect((await save({ message: 'x'.repeat(30000) })).message).toHaveLength(
      30000,
    );
    await expect(save({ message: 'x'.repeat(30001) })).rejects.toMatchObject({
      code: 'invalidInput',
      field: 'message',
    });
  });
  it('sorts a list by a column the reader may read, by what the page shows', async ({
    onTestFinished,
  }) => {
    const leads = (sort: string, page = 1, pageSize = 10) =>
      service
        .list(actor('rep'), 'leads', {
          search: 'Sortcase',
          sort,
          page,
          pageSize,
        })
        .then((result) => result.data.map((lead) => lead.name));
    for (const [name, source, company] of [
      ['Sortcase b', 'partner', 'Beta'],
      ['Sortcase A', 'outbound', ''],
      ['Sortcase c', 'website', 'alpha'],
      ['Sortcase 10', 'exhibition', 'Gamma'],
    ])
      await service.save(actor('rep'), 'leads', { name, source, company });
    // Text by the reader's language, numbers within it numerically.
    expect(await leads('name')).toEqual([
      'Sortcase 10',
      'Sortcase A',
      'Sortcase b',
      'Sortcase c',
    ]);
    expect(await leads('-name')).toEqual([
      'Sortcase c',
      'Sortcase b',
      'Sortcase A',
      'Sortcase 10',
    ]);
    // An option field in the order its options are defined, and pages cut
    // from that order.
    expect(await leads('source')).toEqual([
      'Sortcase c',
      'Sortcase 10',
      'Sortcase b',
      'Sortcase A',
    ]);
    expect(await leads('-source', 2, 2)).toEqual(['Sortcase 10', 'Sortcase c']);
    // A blank sorts last in either direction.
    expect(await leads('company')).toEqual([
      'Sortcase c',
      'Sortcase b',
      'Sortcase 10',
      'Sortcase A',
    ]);
    expect(await leads('-company')).toEqual([
      'Sortcase 10',
      'Sortcase b',
      'Sortcase c',
      'Sortcase A',
    ]);
    // A relation by the name it shows rather than its id.
    const zeta = await service.save(actor('rep'), 'companies', {
      name: 'Sortcase Zeta',
      source: 'website',
    });
    const alpha = await service.save(actor('rep'), 'companies', {
      name: 'Sortcase Alpha',
      source: 'website',
    });
    for (const [name, companyId] of [
      ['Sortcase at Zeta', zeta.id],
      ['Sortcase at Alpha', alpha.id],
    ])
      await service.save(actor('rep'), 'contacts', {
        name,
        companyId,
        gender: 'unknown',
      });
    expect(
      (
        await service.list(actor('rep'), 'contacts', {
          search: 'Sortcase',
          sort: 'companyId',
        })
      ).data.map((contact) => contact.name),
    ).toEqual(['Sortcase at Alpha', 'Sortcase at Zeta']);
    // A column the reader may not read, or no column at all, is refused:
    // its order would reveal its values.
    const sets = authorization.permissionSets;
    const limited = await sets.create({
      key: 'sort-without-email',
      grants: [
        collectionGrant('crmLeads', {
          read: {
            fields: fieldsFor('leads').filter((field) => field !== 'email'),
            recordAccess: ['allRecords'],
          },
        }),
      ],
    });
    const assignment = await sets.assign({
      permissionSet: limited.key,
      subject: { type: 'user', id: 'restricted' },
    });
    onTestFinished(async () => {
      await sets.revoke(assignment.id);
      await sets.delete(limited.key);
    });
    for (const [user, sort] of [
      ['restricted', 'email'],
      ['rep', 'password'],
    ])
      await expect(
        service.list(actor(user), 'leads', { sort }),
      ).rejects.toMatchObject({ code: 'invalidInput' });
    expect((await request('/leads?orderBy=-email', 'restricted')).status).toBe(
      400,
    );
  });
  it('lists tasks starting at the same time with the one created later first', async () => {
    const lead = await service.save(actor('rep'), 'leads', {
      name: 'Tie lead',
      source: 'website',
    });
    const save = (name: string, dueAt: string) =>
      service.save(actor('rep'), 'tasks', {
        name,
        leadId: lead.id,
        dueAt,
      });
    // Far from today, so the later tests' counts of today's tasks, which
    // share this database, never include them.
    const earlier = await save('Tie earlier', '2099-11-02T02:00:00Z');
    const first = await save('Tie first created', '2099-11-03T02:00:00Z');
    const second = await save('Tie second created', '2099-11-03T02:00:00Z');
    // Created a minute apart, whatever the clock's resolution.
    for (const [record, minutesAgo] of [
      [earlier, 3],
      [first, 2],
      [second, 1],
    ] as const)
      await database
        .query()
        .updateTable('crmTasks')
        .set({
          createdAt: new Date(Date.now() - minutesAgo * 60_000).toISOString(),
        })
        .where('id', '=', record.id)
        .execute();
    expect(
      (
        await service.list(actor('rep'), 'tasks', {
          leadId: lead.id,
          sort: '-dueAt',
        })
      ).data.map((task) => task.name),
    ).toEqual(['Tie second created', 'Tie first created', 'Tie earlier']);
  });
  it('rolls back every row in a failed CSV import', async () => {
    const response = await request('/leads/import', 'rep', 'POST', {
      rows: [{ name: 'Rollback sentinel' }, { name: '' }],
    });
    expect(response.status).toBe(400);
    expect(
      (
        await service.list(actor('rep'), 'leads', {
          search: 'Rollback sentinel',
        })
      ).total,
    ).toBe(0);
  });
  it('records what an update changed with the values it replaced', async () => {
    const lead = await service.save(actor('rep'), 'leads', {
      name: 'History lead',
      company: 'Before company',
      jobTitle: 'Buyer',
    });
    const id = toText(lead.id);
    // The form resends unchanged fields; only real changes are recorded.
    await service.save(
      actor('rep'),
      'leads',
      { name: 'History lead', company: 'After company', jobTitle: 'Buyer' },
      id,
    );
    const { data } = await service.historyOf(actor('rep'), 'leads', id);
    const update = data.find((e) => e.action === 'updated')!;
    expect(update.changes).toEqual({ company: 'After company' });
    expect(update.previous).toEqual({ company: 'Before company' });
    // A creation has nothing before it.
    expect(data.find((e) => e.action === 'created')?.previous).toBeNull();
    // A save that changes nothing adds no entry.
    await service.save(
      actor('rep'),
      'leads',
      { name: 'History lead', company: 'After company' },
      id,
    );
    expect(
      (await service.historyOf(actor('rep'), 'leads', id)).data,
    ).toHaveLength(data.length);
  });
});

describe('resolved titles and paged filters', () => {
  it('names every record a page refers to and filters tasks by date', async () => {
    const company = await service.save(actor('rep'), 'companies', {
      name: 'Titled company',
    });
    const contact = await service.save(actor('rep'), 'contacts', {
      name: 'Titled person',
      companyId: company.id,
    });
    const deal = await service.save(actor('rep'), 'opportunities', {
      name: 'Titled deal',
      companyId: company.id,
      amount: 12345,
      currency: 'CNY',
      contacts: [{ contactId: contact.id, role: 'other' }],
    });
    const task = await service.save(actor('rep'), 'tasks', {
      name: 'Titled call',
      companyId: company.id,
      opportunityId: deal.id,
      dueAt: '2031-03-10T09:00:00.000Z',
    });
    const approval = await service.save(actor('rep'), 'approvals', {
      name: 'Titled approval',
      opportunityId: deal.id,
      topic: 'discount',
      approverId: 'manager',
    });
    const page = async (path: string): Promise<Record<string, any>> =>
      (await request(path, 'rep').then((r) => r.json())) as Record<string, any>;
    // A contact and a deal carry their company in the title; the bare name
    // stays available for lists already scoped to that company.
    const contacts = await page(`/contacts?ids=${toText(contact.id)}`);
    expect(contacts.meta.titles[toText(contact.id)]).toBe(
      'Titled person / Titled company',
    );
    expect(contacts.meta.names[toText(contact.id)]).toBe('Titled person');
    const deals = await page(`/opportunities?ids=${toText(deal.id)}`);
    expect(deals.meta.titles[toText(deal.id)]).toBe(
      'Titled company / Titled deal',
    );
    expect(deals.meta.titles[toText(company.id)]).toBe('Titled company');
    expect(deals.meta.titles[toText(contact.id)]).toBe(
      'Titled person / Titled company',
    );
    // The approval list names the deal and carries its size for the column.
    const approvals = await page(`/approvals?ids=${toText(approval.id)}`);
    expect(approvals.meta.titles[toText(deal.id)]).toBe(
      'Titled company / Titled deal',
    );
    expect(approvals.meta.opportunities[toText(deal.id)]).toEqual({
      amount: 12345,
      currency: 'CNY',
    });
    // A detail page gets the names of what it links to and, for a deal, the
    // company's contacts to offer.
    const detail = await page(`/opportunities/${toText(deal.id)}`);
    expect(detail.data.titles[toText(company.id)]).toBe('Titled company');
    expect(
      detail.data.related.contacts.map((c: { id: string }) => c.id),
    ).toContain(contact.id);
    // Tasks by when they happen, for the calendar's month.
    const inMarch = await page(
      '/tasks?dueFrom=2031-03-01T00:00:00.000Z&dueTo=2031-03-31T23:59:59.999Z',
    );
    expect(inMarch.data.map((r: { id: string }) => r.id)).toContain(task.id);
    expect(inMarch.meta.titles[toText(deal.id)]).toBe(
      'Titled company / Titled deal',
    );
    const inApril = await page(
      '/tasks?dueFrom=2031-04-01T00:00:00.000Z&dueTo=2031-04-30T23:59:59.999Z',
    );
    expect(inApril.data.map((r: { id: string }) => r.id)).not.toContain(
      task.id,
    );
    // A picker leaves out one status, and the whole-table lookup is gone.
    const leads = await page('/leads?excludeStatus=new&pageSize=100');
    expect(
      leads.data.every((r: { status: string }) => r.status !== 'new'),
    ).toBe(true);
    expect((await request('/leads/lookup', 'rep')).status).toBe(404);
  });
  it("pages a detail page's related lists, its history and the AI actions", async () => {
    const company = await service.save(actor('rep'), 'companies', {
      name: 'Busy company',
    });
    for (let i = 0; i < 23; i++)
      await service.save(actor('rep'), 'contacts', {
        name: `Person ${toText(i)}`,
        companyId: company.id,
      });
    // Twenty-two history entries: the creation and twenty-one renames.
    for (let i = 0; i < 21; i++)
      await service.save(
        actor('rep'),
        'companies',
        { name: `Busy company ${toText(i)}` },
        toText(company.id),
      );
    const detail = (await request(
      `/companies/${toText(company.id)}`,
      'rep',
    ).then((r) => r.json())) as {
      data: {
        related: { contacts: unknown[] };
        relatedTotals: { contacts: number };
        history: unknown[];
        historyTotal: number;
      };
    };
    expect(detail.data.related.contacts).toHaveLength(20);
    expect(detail.data.relatedTotals.contacts).toBe(23);
    expect(detail.data.history).toHaveLength(20);
    expect(detail.data.historyTotal).toBe(22);
    const contacts = (await request(
      `/contacts?companyId=${toText(company.id)}&page=2&pageSize=20`,
      'rep',
    ).then((r) => r.json())) as { data: unknown[]; meta: { total: number } };
    expect(contacts.data).toHaveLength(3);
    expect(contacts.meta.total).toBe(23);
    const history = (await request(
      `/companies/${toText(company.id)}/history?page=2&pageSize=20`,
      'rep',
    ).then((r) => r.json())) as {
      data: unknown[];
      meta: { total: number; page: number };
    };
    expect(history.meta.page).toBe(2);
    expect(history.data).toHaveLength(2);
    expect(history.meta.total).toBe(22);
    // History is read within the reader's access, like the record.
    expect(
      (await request(`/companies/${toText(company.id)}/history`, 'outsider'))
        .status,
    ).toBe(403);
  });
  it('pages the workspace lists in fives and only for the reader', async () => {
    // Seven overdue tasks of the reader's own, one of somebody else's.
    const late = await service.save(actor('rep'), 'companies', {
      name: 'Late company',
    });
    for (let i = 0; i < 7; i++)
      await service.save(actor('rep'), 'tasks', {
        name: `Overdue ${toText(i)}`,
        companyId: late.id,
        dueAt: `2020-01-0${toText(i + 1)}T09:00:00.000Z`,
      });
    await service.save(actor('other'), 'tasks', {
      name: 'Someone else is late',
      companyId: late.id,
      dueAt: '2020-02-01T09:00:00.000Z',
    });
    // The reader's overdue tasks as the task list counts them. A task an
    // earlier test left due about now may fall due while the board is
    // read, so the board's count is between the counts before and after.
    const overdueNow = async () =>
      (
        await service.list(actor('rep'), 'tasks', {
          status: 'open',
          involvedId: 'rep',
          dueTo: new Date().toISOString(),
          pageSize: 1,
        })
      ).total;
    const before = await overdueNow();
    const board = (await request('/dashboard?scope=mine', 'rep').then((r) =>
      r.json(),
    )) as { data: { overdue: { data: { name: string }[]; total: number } } };
    const after = await overdueNow();
    expect(board.data.overdue.data).toHaveLength(5);
    expect(board.data.overdue.total).toBeGreaterThanOrEqual(before);
    expect(board.data.overdue.total).toBeLessThanOrEqual(after);
    expect(
      board.data.overdue.data.some((r) => r.name === 'Someone else is late'),
    ).toBe(false);
    const second = (await request(
      '/dashboard/overdue?scope=mine&page=2&pageSize=5',
      'rep',
    ).then((r) => r.json())) as {
      data: { name: string }[];
      meta: { page: number };
    };
    expect(second.meta.page).toBe(2);
    expect(second.data.length).toBeGreaterThan(0);
    expect(second.data.length).toBeLessThanOrEqual(5);
    expect((await request('/dashboard/nothing', 'rep')).status).toBe(400);
    // The team scope sees everyone's.
    const team = (await request(
      '/dashboard/overdue?scope=team&pageSize=100',
      'rep',
    ).then((r) => r.json())) as { data: { name: string }[] };
    expect(team.data.some((r) => r.name === 'Someone else is late')).toBe(true);
  });
});
describe('comments in the activity feed', () => {
  it('lets anyone who may read a record add a comment, and only its author change or remove it', async () => {
    const lead = await service.save(actor('rep'), 'leads', {
      name: 'Noted',
      source: 'website',
    });
    const id = toText(lead.id);
    // Unauthenticated, empty, or for someone who may not read the lead.
    expect(
      (await request(`/leads/${id}/comments`, undefined, 'POST', { text: 'x' }))
        .status,
    ).toBe(401);
    expect(
      (await request(`/leads/${id}/comments`, 'rep', 'POST', { text: '  ' }))
        .status,
    ).toBe(400);
    expect(
      (
        await request(`/leads/${id}/comments`, 'outsider', 'POST', {
          text: 'x',
        })
      ).status,
    ).toBe(403);
    // The owner, and another rep who may read but not edit the lead.
    const own = await (
      await request(`/leads/${id}/comments`, 'rep', 'POST', {
        text: 'Already runs SAP; wants an integration only.',
      })
    ).json();
    expect(
      (
        await request(`/leads/${id}/comments`, 'other', 'POST', {
          text: 'Seen',
        })
      ).status,
    ).toBe(201);
    const feed = await service.historyOf(actor('rep'), 'leads', id);
    const comments = feed.data.filter((entry) => entry.action === 'comment');
    expect(
      comments.map((comment) => object(comment.changes).text).sort(),
    ).toEqual(['Already runs SAP; wants an integration only.', 'Seen']);
    // Comments can be read alone (the AI follow-ups read them so).
    expect(
      (
        await service.historyOf(actor('rep'), 'leads', id, {
          action: 'comment',
        })
      ).data.every((entry) => entry.action === 'comment'),
    ).toBe(true);
    // A person's comment counts among the people's entries.
    expect(
      (
        await service.historyOf(actor('rep'), 'leads', id, { source: 'user' })
      ).data.filter((entry) => entry.action === 'comment'),
    ).toHaveLength(2);
    // Only the author changes or removes it.
    const commentId = toText(own.data.id);
    expect(
      (
        await request(`/comments/${commentId}`, 'other', 'PATCH', {
          text: 'Not mine',
        })
      ).status,
    ).toBe(403);
    expect(
      (await request(`/comments/${commentId}`, 'other', 'DELETE')).status,
    ).toBe(403);
    const edited = await (
      await request(`/comments/${commentId}`, 'rep', 'PATCH', {
        text: 'Runs SAP ECC; integration only.',
      })
    ).json();
    expect(object(edited.data.changes).text).toBe(
      'Runs SAP ECC; integration only.',
    );
    const [after] = (
      await service.historyOf(actor('rep'), 'leads', id)
    ).data.filter((entry) => entry.id === commentId);
    expect(after?.editedAt).toBeTruthy();
    expect(object(after?.previous).text).toBe(
      'Already runs SAP; wants an integration only.',
    );
    // The feed says, at the time of the edit, who changed which comment (the
    // timeline leads there) and to what; the comments tab lists the comment alone.
    expect(
      (await service.historyOf(actor('rep'), 'leads', id)).data,
    ).toContainEqual(
      expect.objectContaining({
        action: 'commentEdited',
        actorId: 'rep',
        changes: { text: 'Runs SAP ECC; integration only.', commentId },
      }),
    );
    expect(
      (
        await service.historyOf(actor('rep'), 'leads', id, {
          action: 'comment',
        })
      ).data.some((entry) => entry.action === 'commentEdited'),
    ).toBe(false);
    // Other entries are not comments and stay as they are.
    const created = feed.data.find((entry) => entry.action === 'created');
    expect(
      (
        await request(`/comments/${toText(created?.id)}`, 'rep', 'PATCH', {
          text: 'x',
        })
      ).status,
    ).toBe(404);
    expect(
      (await request(`/comments/${commentId}`, 'rep', 'DELETE')).status,
    ).toBe(204);
    const after2 = (await service.historyOf(actor('rep'), 'leads', id)).data;
    expect(after2.some((entry) => entry.id === commentId)).toBe(false);
    // The feed says a comment was removed, and by whom, without its text.
    expect(after2).toContainEqual(
      expect.objectContaining({
        action: 'commentDeleted',
        actorId: 'rep',
        changes: {},
      }),
    );
  });
});
describe('phone numbers', () => {
  it('keeps a number one way however it was written', () => {
    for (const [written, kept] of [
      ['138 0000 5217', '13800005217'],
      ['+86 138-0145-3665', '13801453665'],
      ['008613801433591', '13801433591'],
      ['8613801433591', '13801433591'],
      ['008688888888', '088888888'],
      ['0101234567', '010-1234567'],
      ['01012345678', '010-12345678'],
      ['057188888888', '0571-88888888'],
      ['0571 8888 8888', '0571-88888888'],
      ['(010) 1234-5678', '010-12345678'],
      ['+86 571 8888 8888', '0571-88888888'],
      ['+1 415 555 0134', '+14155550134'],
      ['0571-88888888转8021', '0571-88888888-8021'],
      ['400-800-1234', '4008001234'],
      ['见名片', '见名片'],
    ])
      expect(normalizePhone(written)).toBe(kept);
    // Kept as kept: normalising again changes nothing.
    for (const kept of ['13800005217', '0571-88888888-8021', '+14155550134'])
      expect(normalizePhone(kept)).toBe(kept);
  });

  it("saves a lead's number so, and finds it however it is typed", async () => {
    const lead = await service.save(actor('rep'), 'leads', {
      name: '号码规范',
      company: '号码规范公司',
      phone: '+86 139-1234-0099',
      source: 'website',
    });
    expect(lead.phone).toBe('13912340099');
    const found = await service.list(actor('rep'), 'leads', {
      search: '139 1234 0099',
    });
    expect(found.data.map((l) => l.id)).toContain(lead.id);
  });

  it('formats new landlines for search and leaves earlier numbers alone on unrelated edits', async () => {
    const rep = actor('rep');
    const lead = await service.save(rep, 'leads', {
      name: 'Landline',
      phone: '057188888888',
    });
    expect(lead.phone).toBe('0571-88888888');
    const found = await service.list(rep, 'leads', { search: '057188888888' });
    expect(found.data.map((row) => row.id)).toContain(lead.id);

    await service.database
      .query()
      .updateTable('crmLeads')
      .set({ phone: '057188888888' })
      .where('id', '=', lead.id)
      .execute();
    const edited = await service.save(
      rep,
      'leads',
      { name: 'Renamed' },
      lead.id,
    );
    expect(edited.phone).toBe('057188888888');
  });

  it('migrates the numbers already kept', async () => {
    const query = service.database.query();
    await query
      .updateTable('crmContacts')
      .set({ phone: '138 0000 7788' })
      .where(
        'id',
        '=',
        (
          await service.save(actor('rep'), 'contacts', {
            name: '迁移号码',
            companyId: (
              await service.save(actor('rep'), 'companies', {
                name: '迁移号码客户',
              })
            ).id,
          })
        ).id,
      )
      .execute();
    await phoneMigration.up({
      query,
      builder: service.database.builder(),
    } as never);
    const row = await query
      .selectFrom('crmContacts')
      .select('phone')
      .where('name', '=', '迁移号码')
      .executeTakeFirst();
    expect(row?.phone).toBe('13800007788');
  });
});
describe('tasks', () => {
  it("renames a set's grants on activities to tasks, keeping actions and scopes", () => {
    const scoped = {
      action: 'edit',
      policy: { type: 'composite', scopes: { records: 'recordsIOwn' } },
    };
    expect(
      taskGrants([
        {
          resource: { type: 'composite', id: 'crm.activities' },
          actions: [scoped],
        },
        {
          resource: { type: 'page', id: 'crm-activities' },
          actions: [{ action: 'access' }],
        },
        {
          resource: { type: 'collection', id: 'crmActivities' },
          actions: [{ action: 'read' }],
        },
        {
          resource: { type: 'page', id: 'crm-leads' },
          actions: [{ action: 'access' }],
        },
      ] as never),
    ).toEqual([
      { resource: { type: 'composite', id: 'crm.tasks' }, actions: [scoped] },
      {
        resource: { type: 'page', id: 'crm-tasks' },
        actions: [{ action: 'access' }],
      },
      {
        resource: { type: 'collection', id: 'crmTasks' },
        actions: [{ action: 'read' }],
      },
      {
        resource: { type: 'page', id: 'crm-leads' },
        actions: [{ action: 'access' }],
      },
    ]);
    expect(
      taskGrants([
        { resource: { type: 'page', id: 'crm-leads' }, actions: [] },
      ] as never),
    ).toBeUndefined();
  });
  it('uses the offset at the end of the day when daylight saving starts or ends', async () => {
    const settings = {
      ...(await service.settings()),
      timeZone: 'America/New_York',
    };
    const list = vi
      .spyOn(service, 'list')
      .mockResolvedValue({ data: [], total: 0, page: 1, pageSize: 5 });
    try {
      for (const [at, end] of [
        ['2026-03-08T06:00:00Z', '2026-03-09T03:59:59.999Z'],
        ['2026-11-01T05:00:00Z', '2026-11-02T04:59:59.999Z'],
      ]) {
        await agenda(
          service,
          actor('rep'),
          'today',
          {},
          { settings, now: new Date(at) },
        );
        expect(list.mock.calls.at(-1)?.[2]).toMatchObject({ dueTo: end });
      }
    } finally {
      list.mockRestore();
    }
  });

  it('needs only a title; a date-only task is kept as the end of its day', async () => {
    const plain = await service.save(actor('rep'), 'tasks', {
      name: 'Send the case study',
    });
    expect(plain).toMatchObject({ status: 'open', ownerId: 'rep' });
    expect(plain.dueAt ?? null).toBeNull();
    await expect(
      service.save(actor('rep'), 'tasks', { name: '  ' }),
    ).rejects.toMatchObject({ code: 'required' });
    // A date alone is the last instant of its business day, which a time
    // picked to the minute never is.
    const zone = (await service.settings()).timeZone;
    const dayEnd = endOfDay(new Date('2026-11-03T14:00:00.000Z'), zone);
    const dated = await service.save(actor('rep'), 'tasks', {
      name: 'Renewal reminder',
      dueAt: dayEnd.toISOString(),
    });
    const due = new Date(toText(dated.dueAt));
    expect(isEndOfDay(due, zone)).toBe(true);
    expect(
      new Intl.DateTimeFormat('sv-SE', {
        timeZone: zone,
        dateStyle: 'short',
        timeStyle: 'medium',
      }).format(due),
    ).toBe('2026-11-03 23:59:59');
    expect(isEndOfDay(new Date('2026-11-03T06:30:00.000Z'), zone)).toBe(false);
  });

  it('links a task to a lead, or to a company and its deal, not both', async () => {
    const lead = await service.save(actor('rep'), 'leads', {
      name: 'Either lead',
      source: 'website',
    });
    const company = await service.save(actor('rep'), 'companies', {
      name: 'Either company',
    });
    await expect(
      service.save(actor('rep'), 'tasks', {
        name: 'Both',
        leadId: lead.id,
        companyId: company.id,
      }),
    ).rejects.toMatchObject({ code: 'leadOrCompany' });
    expect(
      await service.save(actor('rep'), 'tasks', {
        name: 'Lead only',
        leadId: lead.id,
      }),
    ).toMatchObject({ leadId: lead.id });
    expect(
      await service.save(actor('rep'), 'tasks', {
        name: 'Company only',
        companyId: company.id,
      }),
    ).toMatchObject({ companyId: company.id });
  });
  it('counts a completed task, a comment or mail as contact, and an open task due ahead as planned', async () => {
    const lead = await service.save(actor('rep'), 'leads', {
      name: 'Exchanges',
      source: 'website',
    });
    const id = toText(lead.id);
    expect((await lastExchanges(database, 'leads')).has(id)).toBe(false);
    const ahead = new Date(Date.now() + 86_400_000).toISOString();
    await service.save(actor('rep'), 'tasks', {
      name: 'Call back',
      leadId: id,
      dueAt: ahead,
    });
    expect((await upcomingTasks(database.query(), 'leads')).has(id)).toBe(true);
    // Planned is not contact.
    expect((await lastExchanges(database, 'leads')).has(id)).toBe(false);
    await service.addComment(actor('rep'), 'leads', id, 'Spoke on the phone.');
    expect((await lastExchanges(database, 'leads')).get(id)).toBeGreaterThan(
      Date.now() - 60_000,
    );
  });
});
