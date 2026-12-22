import { toText } from './schema.js';
import type { Row } from '@nocobase/db';
import type { Actor } from './authorization.js';
import {
  probabilities,
  stages,
  type CrmRecord,
  type Entity,
  type CrmSettings,
} from './schema.js';
import { array, type CrmService, type ListResult } from './service.js';
import { allRecords, statistics } from './statistics.js';
import { baseTotals, groupRecords, reports } from './reports.js';
import { endOfDay } from './zone-time.js';
import { roundMoney } from './money.js';

export { allRecords };

// Shared with the browser bundle, which takes it from there.
export { zoneOffsetMinutes } from './zone-time.js';

// A workspace card shows this many before asking for the next page.
export const AGENDA_PAGE = 5;
export type AgendaName = 'today' | 'overdue' | 'approvals';
export const agendaNames: AgendaName[] = ['today', 'overdue', 'approvals'];

// One of the workspace's three lists, a page at a time, straight from the
// list query: today's agenda is what is still ahead today, anything not
// started whose time has passed is overdue (the rule the task list's
// card uses), and the approvals are the ones waiting for the reader — or,
// in the team scope, for anyone. The reader's own agenda is what they run
// or take part in.
export async function agenda(
  service: CrmService,
  actor: Actor,
  name: AgendaName,
  options: { scope?: string; page?: number; pageSize?: number },
  snapshot?: { settings: CrmSettings; now: Date },
): Promise<ListResult> {
  const team = options.scope === 'team';
  const page = options.page ?? 1;
  const pageSize = options.pageSize ?? AGENDA_PAGE;
  if (name === 'approvals')
    return service.list(actor, 'approvals', {
      status: 'pending',
      approverId: team ? undefined : actor.id,
      sort: '-submittedAt',
      page,
      pageSize,
    });
  const settings = snapshot?.settings ?? (await service.settings());
  const now = snapshot?.now ?? new Date();
  const endOfToday = endOfDay(now, settings.timeZone);
  const involvedId = team ? undefined : actor.id;
  return name === 'today'
    ? service.list(actor, 'tasks', {
        status: 'open',
        dueFrom: now.toISOString(),
        dueTo: endOfToday.toISOString(),
        involvedId,
        sort: 'dueAt',
        page,
        pageSize,
      })
    : service.list(actor, 'tasks', {
        status: 'open',
        dueTo: new Date(now.getTime() - 1).toISOString(),
        involvedId,
        sort: '-dueAt',
        page,
        pageSize,
      });
}

// The workspace reads top to bottom: what to do today, where the risks are,
// how the month's business stands, and how the team does. The team scope
// is open to every role: the records are visible to all anyway, and the
// workspace only sums what the list pages already show.
// Every risk and business number is the same rule the list pages' cards use
// (statistics.ts), so a card here and the card on the list agree.
export async function dashboard(
  service: CrmService,
  actor: Actor,
  options: { scope?: string },
): Promise<Row> {
  const team = options.scope === 'team';
  const ownerId = team ? undefined : actor.id;
  const settings = await service.settings();
  const rates = await service.exchangeRates();
  const now = new Date();
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: settings.timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const dayOf = (value: unknown): string =>
    value ? formatter.format(new Date(toText(value))) : '';
  const today = dayOf(now);
  const month = today.slice(0, 7);

  // The cards, drill-downs and reports share the list's read scope. Fetch
  // only their inputs, once per object, without the list's page counts,
  // attachments, descriptions or other large fields.
  const project = async (
    entity: Entity,
    columns: string[],
    filters: Parameters<CrmService['list']>[2] = {},
  ) => {
    const { select, fields } = await service.filtered(actor, entity, filters);
    const required = ['id', 'ownerId', 'createdAt', 'status', ...columns];
    // Completed tasks feed this calendar month and the last four calendar
    // weeks. Keep 31 days before the business date (including a time-zone
    // margin). The existing local day checks decide the exact boundaries.
    let scoped = select;
    if (entity === 'tasks' && filters.status === 'completed') {
      const since = new Date(Date.parse(today) - 31 * 86400000).toISOString();
      const dates = ['completedAt', 'dueAt'].filter((key) =>
        fields.includes(key),
      );
      if (!dates.length) return [];
      // A task without a visible completion time falls back to its due date.
      scoped = scoped.where((eb) =>
        eb.or(dates.map((key) => eb(key, '>=', since))),
      );
    }
    return scoped
      .clearSelect()
      .select(fields.filter((field) => required.includes(field)))
      .orderBy('createdAt', 'desc')
      .orderBy('id', 'asc')
      .execute<CrmRecord>();
  };
  const [
    leadRows,
    companyRows,
    dealRows,
    completed,
    approvalRows,
    contacts,
    tasks,
  ] = await Promise.all([
    project('leads', ['source', 'convertedAt']),
    project('companies', []),
    project('opportunities', [
      'name',
      'stage',
      'companyId',
      'source',
      'amount',
      'currency',
      'expectedCloseAt',
      'closedAt',
      'lostReason',
      'pauseReason',
    ]),
    project('tasks', ['completedAt', 'dueAt'], {
      status: 'completed',
      ownerId,
    }),
    project('approvals', ['decidedAt'], { ownerId }),
    service.filtered(actor, 'contacts', {}),
    service.filtered(actor, 'tasks', {
      status: 'open',
      dueTo: new Date(+now - 1).toISOString(),
    }),
  ]);
  let missing = contacts.select.clearSelect();
  for (const field of ['phone', 'email'])
    if (contacts.fields.includes(field)) {
      missing = missing.where((eb) =>
        eb.or([eb(field, 'is', null), eb(field, '=', '')]),
      );
    }
  if (ownerId) missing = missing.where('ownerId', '=', ownerId);
  const [contactIds, missingCount, overdue] = await Promise.all([
    contacts.fields.includes('companyId')
      ? contacts.select.clearSelect().select('companyId').distinct().execute()
      : [],
    missing.select((eb) => [eb.fn.countAll().as('n')]).executeTakeFirst(),
    tasks.fields.includes('dueAt') && tasks.fields.includes('status')
      ? tasks.select
          .clearSelect()
          .select((eb) => ['ownerId', eb.fn.countAll().as('n')])
          .groupBy('ownerId')
          .execute()
      : [],
  ]);
  const overdueByOwner = new Map(
    overdue.map((row) => [row.ownerId, Number(row.n)]),
  );
  const shared = {
    settings,
    now,
    contactCompanies: new Set(contactIds.map((c) => c.companyId)),
    opportunities: dealRows,
    rates,
  };
  const inScope = (row: CrmRecord) => !ownerId || row.ownerId === ownerId;
  const allLeads = leadRows.filter(inScope);
  const deals = dealRows.filter(inScope);
  // Keep the team membership of each risk, even on Mine: the seller table
  // always shows every seller the reader may see.
  const [leads, companies, opportunities, approvals, lists] = await Promise.all(
    [
      statistics(service, actor, 'leads', {}, { ...shared, records: leadRows }),
      statistics(
        service,
        actor,
        'companies',
        {},
        { ...shared, records: companyRows },
      ),
      statistics(
        service,
        actor,
        'opportunities',
        {},
        { ...shared, records: dealRows },
      ),
      statistics(
        service,
        actor,
        'approvals',
        {},
        { ...shared, records: approvalRows },
      ),
      Promise.all(
        agendaNames.map((name) =>
          agenda(service, actor, name, options, { settings, now }),
        ),
      ),
    ],
  );
  const [todayList, overdueList, approvalList] = lists;
  const approvalMetrics = approvals.metrics;
  const pooledLeads = leads.metrics.pool;
  const completedThisMonth = completed.filter(
    (t) =>
      t.status === 'completed' &&
      dayOf(t.completedAt ?? t.dueAt).startsWith(month),
  ).length;

  function groups(
    rows: CrmRecord[],
    members: Record<string, string[]> | undefined,
  ) {
    const byId = new Map(rows.map((row) => [row.id, row]));
    const index = new Map<
      string,
      { all: CrmRecord[]; byOwner: Map<string, CrmRecord[]> }
    >();
    for (const [metric, ids] of Object.entries(members ?? {})) {
      const all = ids.map((id) => byId.get(id)!);
      index.set(metric, { all, byOwner: groupRecords(all, 'ownerId') });
    }
    return (metric: string, id = ownerId) => {
      const match = index.get(metric);
      return (id ? match?.byOwner.get(id) : match?.all) ?? [];
    };
  }
  const leadGroup = groups(leadRows, leads.members);
  const companyGroup = groups(companyRows, companies.members);
  const dealGroup = groups(dealRows, opportunities.members);
  const totals = (records: CrmRecord[], weighted = false): Row => {
    const sums = records.reduce<Row>((sum, r) => {
      const currency = toText(r.currency);
      sum[currency] =
        Number(sum[currency] ?? 0) +
        Number(r.amount ?? 0) *
          (weighted ? (probabilities[toText(r.stage)] ?? 0) : 1);
      return sum;
    }, {});
    for (const currency of Object.keys(sums))
      sums[currency] = roundMoney(Number(sums[currency]));
    return sums;
  };
  const openStages = stages.filter(
    (stage) => !['won', 'lost', 'paused'].includes(stage),
  );
  const funnel = openStages.map((stage) => {
    const inStage = deals.filter((r) => r.stage === stage);
    const amount = totals(inStage);
    return {
      stage,
      count: inStage.length,
      amount,
      amountBase: baseTotals(amount, rates),
    };
  });

  // Per seller, the same numbers the person's own workspace would show.
  // Administrators own nothing and are not a row.
  const users = (await service.users(actor)).filter(
    (u) =>
      !u.disabled &&
      array(u.roles).some((r) =>
        ['sales-representative', 'sales-manager'].includes(toText(r)),
      ),
  );
  const sellers = users.map((u) => {
    const pipeline = totals(dealGroup('open', toText(u.id)));
    const wonThisMonth = totals(dealGroup('wonThisMonth', toText(u.id)));
    return {
      id: u.id,
      name: u.name,
      pipeline,
      pipelineBase: baseTotals(pipeline, rates),
      wonThisMonth,
      wonThisMonthBase: baseTotals(wonThisMonth, rates),
      uncontacted: leadGroup('uncontacted', toText(u.id)).length,
      staleLeads: leadGroup('stale', toText(u.id)).length,
      staleCompanies: companyGroup('stale', toText(u.id)).length,
      staleOpportunities: dealGroup('stale', toText(u.id)).length,
      overdueTasks: overdueByOwner.get(u.id) ?? 0,
    };
  });
  const eligible = allLeads.filter((r) => r.status !== 'invalid').length;
  const decided = deals.filter(
    (r) => r.stage === 'won' || r.stage === 'lost',
  ).length;
  const wonDeals = deals.filter((r) => r.stage === 'won');
  const sources = [...new Set(allLeads.map((r) => toText(r.source)))].map(
    (source) => {
      const fromSource = allLeads.filter((r) => r.source === source);
      const converted = fromSource.filter(
        (r) => r.status === 'converted',
      ).length;
      // The overall rate's definition, per source: converted over the
      // source's leads that are not invalid; null when there are none.
      const eligible = fromSource.filter((r) => r.status !== 'invalid').length;
      const won = totals(wonDeals.filter((r) => r.source === source));
      return {
        source,
        leads: fromSource.length,
        converted,
        conversionRate: eligible ? converted / eligible : null,
        won,
        wonBase: baseTotals(won, rates),
      };
    },
  );
  // Won / lost by month over the last six months, oldest first.
  const closed = deals.filter((r) => ['won', 'lost'].includes(toText(r.stage)));
  const trends = Array.from({ length: 6 }, (_, i) => {
    const d = new Date(
      Date.UTC(
        Number(month.slice(0, 4)),
        Number(month.slice(5)) - 1 - (5 - i),
        15,
      ),
    );
    const key = d.toISOString().slice(0, 7);
    const inMonth = closed.filter(
      (r) => r.closedAt && dayOf(r.closedAt).startsWith(key),
    );
    return {
      month: key,
      won: inMonth.filter((r) => r.stage === 'won').length,
      lost: inMonth.filter((r) => r.stage === 'lost').length,
    };
  });

  // The reports beyond the counts (reports.ts): won and forecast amounts,
  // lost and paused reasons, the sales cycle and, for the team, its work.
  const more = await reports(service, actor, {
    team,
    timeZone: settings.timeZone,
    deals,
    sellers: users,
    ownerId,
    tasks: completed,
    now,
    rates,
  });

  const pipeline = totals(dealGroup('open'));
  const weighted = totals(dealGroup('open'), true);
  const wonThisMonth = totals(dealGroup('wonThisMonth'));

  return {
    ...more,
    scope: team ? 'team' : 'mine',
    today: todayList,
    overdue: overdueList,
    approvals: approvalList,
    attention: {
      uncontacted: leadGroup('uncontacted').length,
      staleLeads: leadGroup('stale').length,
      pooledLeads,
      staleCompanies: companyGroup('stale').length,
      staleOpportunities: dealGroup('stale').length,
      noContacts: companyGroup('noContacts').length,
      missingContact: Number(missingCount?.n ?? 0),
      closingSoon: dealGroup('closingSoon').length,
      overdueOpportunities: dealGroup('overdueOpportunities').length,
      toSubmit: approvalMetrics.toSubmit,
    },
    business: {
      newLeads: leadGroup('newThisMonth').length,
      convertedLeads: leadGroup('convertedThisMonth').length,
      pipeline,
      weighted,
      wonThisMonth,
      churnedThisMonth: companyGroup('churnedThisMonth').length,
      newCompanies: companyGroup('newThisMonth').length,
      completedThisMonth,
      approvedThisMonth: approvalMetrics.approvedThisMonth,
      rejectedThisMonth: approvalMetrics.rejectedThisMonth,
      approvalRate: approvalMetrics.approvalRate,
    },
    // This month's money figures in the base currency, by the figure's name
    // (business keeps its per-currency totals).
    businessBase: {
      pipeline: baseTotals(pipeline, rates),
      weighted: baseTotals(weighted, rates),
      wonThisMonth: baseTotals(wonThisMonth, rates),
    },
    // Whole-history ratios and standing counts, kept apart from the
    // month's numbers.
    overall: {
      conversionRate: eligible
        ? allLeads.filter((r) => r.status === 'converted').length / eligible
        : null,
      winRate: decided ? wonDeals.length / decided : null,
      customers: companyGroup('customers').length,
      companies: companyRows.filter(inScope).length,
    },
    funnel,
    sellers,
    sources,
    trends,
  };
}
