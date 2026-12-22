import type { Row } from '@nocobase/db';
import type { Actor } from './authorization.js';
import {
  definitions,
  probabilities,
  toText,
  type CrmRecord,
  type CrmSettings,
  type Entity,
} from './schema.js';
import { aggregateIso } from './aggregate-time.js';
import { lastExchanges, upcomingTasks } from './exchanges.js';
import { baseTotals, type BaseTotal } from './reports.js';
import type { CrmService, ListOptions } from './service.js';
import { roundMoney } from './money.js';

export async function allRecords(
  service: CrmService,
  actor: Actor,
  entity: Entity,
  options: ListOptions = {},
): Promise<CrmRecord[]> {
  const result: CrmRecord[] = [];
  let page = 1;
  while (true) {
    const batch = await service.list(actor, entity, {
      ...options,
      page,
      pageSize: 1000,
    });
    result.push(...batch.data);
    if (result.length >= batch.total || !batch.data.length) return result;
    page++;
  }
}

// Whether an open task is past due. A date-only task is due at the end of
// its business day (zone-time.ts), so one rule covers both; a task with no
// due time never is.
export function taskOverdue(task: CrmRecord, now: Date): boolean {
  return Boolean(task.dueAt) && new Date(toText(task.dueAt)) < now;
}

// A stalled lead: being worked or nurtured, nothing planned ahead, and
// quiet (no exchange, else since it was created) for longer than the
// stalled days. The overview's card, the list's, and the lead pool's daily
// recall (lead-pool.ts) all count by this, so they agree.
export function leadStalled(
  lead: Row,
  last: ReadonlyMap<string, number>,
  upcoming: ReadonlySet<string>,
  now: number,
  staleDays: number,
): boolean {
  if (!['working', 'nurturing'].includes(toText(lead.status))) return false;
  const id = toText(lead.id);
  if (upcoming.has(id)) return false;
  const latest = Math.max(
    last.get(id) ?? 0,
    new Date(lead.createdAt as string | Date).getTime() || 0,
  );
  return now - latest > staleDays * 86400000;
}

export async function statistics(
  service: CrmService,
  actor: Actor,
  entity: Entity,
  options: ListOptions,
  snapshot?: {
    records: CrmRecord[];
    settings: CrmSettings;
    now: Date;
    contactCompanies: Set<unknown>;
    opportunities: CrmRecord[];
    // The settings' exchange rates (CrmService.exchangeRates), read from the
    // service when a caller does not bring them.
    rates?: Record<string, number>;
  },
) {
  const records =
    snapshot?.records ??
    (await allRecords(service, actor, entity, {
      ...options,
      from: undefined,
      to: undefined,
    }));
  const settings = snapshot?.settings ?? (await service.settings());
  const now = snapshot?.now ?? new Date();
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: settings.timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const date = (value: unknown): string =>
    value ? formatter.format(new Date(toText(value))) : '';
  const today = date(now);
  const total: Row = { total: records.length };
  let members: Record<string, string[]> | undefined;
  // The money figures converted to the base currency, by the metric's name:
  // kept beside the metrics, which stay per currency.
  let base: Record<string, BaseTotal> | undefined;
  const count = (predicate: (r: CrmRecord) => boolean): number =>
    records.filter(predicate).length;
  const statusField = definitions[entity].statusField;
  const statuses = definitions[entity].statuses.map((status) => ({
    status,
    count: count((r) => r[statusField ?? 'status'] === status),
  }));
  if (entity === 'leads') {
    // The same rules the dashboard uses for its reminders, so the numbers
    // here and the risks there agree. "Contacted" means an exchange: a task
    // completed, a note, mail (exchanges.ts).
    const query = service.database.query();
    const last = await lastExchanges(service.database, 'leads');
    const upcoming = await upcomingTasks(query, 'leads', now);
    // A lead in the lead pool waits for someone to claim it, which its own
    // count says; it is no one's to contact or to have let go quiet.
    const inPool = (r: CrmRecord): boolean =>
      !r.ownerId && ['new', 'working', 'nurturing'].includes(toText(r.status));
    const pool = records.filter(inPool);
    // Every new lead nobody has talked to yet is waiting on someone; there
    // is no grace period.
    const uncontacted = records.filter(
      (r) => r.status === 'new' && !last.has(r.id) && !inPool(r),
    );
    const stale = records.filter(
      (r) =>
        !inPool(r) &&
        leadStalled(r, last, upcoming, +now, settings.leadStaleDays),
    );
    // Invalid leads were never a chance to convert, so they leave the base.
    const eligible = count((r) => r.status !== 'invalid');
    // Month counts are two plain numbers rather than a monthly rate: leads
    // created this month have not had time to convert, and a rate over
    // this month's conversions divided by this month's arrivals compares
    // different leads. All-time by creation is the one comparable rate.
    const month = today.slice(0, 7);
    const newThisMonth = records.filter(
      (r) => date(r.createdAt).slice(0, 7) === month,
    );
    const convertedThisMonth = records.filter(
      (r) =>
        Boolean(r.convertedAt) && date(r.convertedAt).slice(0, 7) === month,
    );
    Object.assign(total, {
      uncontacted: uncontacted.length,
      stale: stale.length,
      pool: pool.length,
      newThisMonth: newThisMonth.length,
      convertedThisMonth: convertedThisMonth.length,
      conversionRate: eligible
        ? count((r) => r.status === 'converted') / eligible
        : null,
    });
    // The records behind each count, so a click on the card can list them.
    members = {
      uncontacted: uncontacted.map((r) => r.id),
      stale: stale.map((r) => r.id),
      pool: pool.map((r) => r.id),
      newThisMonth: newThisMonth.map((r) => r.id),
      convertedThisMonth: convertedThisMonth.map((r) => r.id),
    };
  }
  // A company's or a deal's last exchange with the customer
  // (exchanges.ts), from its creation when it has had none.
  const exchanges =
    entity === 'companies' || entity === 'opportunities'
      ? await lastExchanges(service.database, entity)
      : new Map<string, number>();
  const month = today.slice(0, 7);
  const inMonth = (value: unknown): boolean =>
    Boolean(value) && date(value).slice(0, 7) === month;
  const lastExchangeAt = (r: CrmRecord): number =>
    Math.max(exchanges.get(r.id) ?? 0, +new Date(r.createdAt));

  if (entity === 'companies') {
    const contactCompanies =
      snapshot?.contactCompanies ??
      new Set(
        (await allRecords(service, actor, 'contacts')).map((c) => c.companyId),
      );
    const opportunities =
      snapshot?.opportunities ??
      (await allRecords(service, actor, 'opportunities'));
    const openStages = new Set([
      'contact',
      'qualification',
      'validation',
      'proposal',
      'negotiation',
      'contract',
    ]);
    // The dashboard's staleCompany rule, so the card and the reminder agree.
    // A scheduled task does not clear it: the company has still not been
    // reached for that long.
    const stale = records.filter(
      (r) =>
        r.status !== 'churned' &&
        +now - lastExchangeAt(r) > settings.staleDays * 86400000,
    );
    const noContacts = records.filter((r) => !contactCompanies.has(r.id));
    const openCompanies = new Set(
      opportunities
        .filter((o) => openStages.has(toText(o.stage)))
        .map((o) => o.companyId),
    );
    const noOpenOpportunity = records.filter(
      (r) =>
        ['qualified', 'customer'].includes(toText(r.status)) &&
        !openCompanies.has(r.id),
    );
    const newThisMonth = records.filter((r) => inMonth(r.createdAt));
    const customers = records.filter((r) => r.status === 'customer');
    // Churned this month: churned now, and the move to churned happened this
    // month. The move is read from history, since the record keeps no date
    // for it; only the churned companies are looked up.
    const churned = records.filter((r) => r.status === 'churned');
    const moves = churned.length
      ? await service.database
          .query()
          .selectFrom('crmHistory')
          .select((eb) => ['recordId', eb.fn.max('createdAt').as('lastMove')])
          .where('entity', '=', 'companies')
          .where('action', '=', 'status')
          .where('toValue', '=', 'churned')
          .groupBy('recordId')
          .execute()
      : [];
    const recent = new Set(
      moves
        .filter((m) =>
          inMonth(
            aggregateIso(service.database.connection().dialect, m.lastMove),
          ),
        )
        .map((m) => m.recordId),
    );
    const churnedThisMonth = churned.filter((r) => recent.has(r.id));
    // Card order: how big the book is, what needs doing, which way it moves.
    // newThisMonth is not a card; the churn card quotes it in its note.
    Object.assign(total, {
      customers: customers.length,
      stale: stale.length,
      noOpenOpportunity: noOpenOpportunity.length,
      noContacts: noContacts.length,
      churnedThisMonth: churnedThisMonth.length,
      newThisMonth: newThisMonth.length,
    });
    members = {
      customers: customers.map((r) => r.id),
      stale: stale.map((r) => r.id),
      noOpenOpportunity: noOpenOpportunity.map((r) => r.id),
      noContacts: noContacts.map((r) => r.id),
      churnedThisMonth: churnedThisMonth.map((r) => r.id),
      newThisMonth: newThisMonth.map((r) => r.id),
    };
  }
  if (entity === 'contacts') {
    const missingContact = records.filter((r) => !r.phone && !r.email);
    const inactive = records.filter((r) => !r.employed);
    const newThisMonth = records.filter((r) => inMonth(r.createdAt));
    Object.assign(total, {
      missingContact: missingContact.length,
      inactiveContacts: inactive.length,
      newThisMonth: newThisMonth.length,
    });
    members = {
      missingContact: missingContact.map((r) => r.id),
      inactiveContacts: inactive.map((r) => r.id),
      newThisMonth: newThisMonth.map((r) => r.id),
    };
  }
  if (entity === 'tasks') {
    // A task with no due time is in none of these.
    const todayTasks = records.filter((r) => date(r.dueAt) === today);
    const overdue = records.filter(
      (r) => r.status === 'open' && taskOverdue(r, now),
    );
    const upcoming = records.filter(
      (r) => r.status === 'open' && Boolean(r.dueAt) && !taskOverdue(r, now),
    );
    const completedThisMonth = records.filter(
      (r) => r.status === 'completed' && inMonth(r.completedAt ?? r.dueAt),
    );
    Object.assign(total, {
      todayTasks: todayTasks.length,
      overdueTasks: overdue.length,
      upcoming: upcoming.length,
      completedThisMonth: completedThisMonth.length,
    });
    members = {
      todayTasks: todayTasks.map((r) => r.id),
      overdueTasks: overdue.map((r) => r.id),
      upcoming: upcoming.map((r) => r.id),
      completedThisMonth: completedThisMonth.map((r) => r.id),
    };
  }
  if (entity === 'opportunities') {
    const open = records.filter(
      (r) => !['won', 'lost', 'paused'].includes(toText(r.stage)),
    );
    const decided = records.filter((r) =>
      ['won', 'lost'].includes(toText(r.stage)),
    );
    const amounts = (values: CrmRecord[], weighted = false): Row => {
      const sums = values.reduce<Row>(
        (sum, r) => ({
          ...sum,
          [toText(r.currency)]:
            Number(sum[toText(r.currency)] ?? 0) +
            Number(r.amount ?? 0) *
              (weighted ? (probabilities[toText(r.stage)] ?? 0) : 1),
        }),
        {},
      );
      for (const currency of Object.keys(sums))
        sums[currency] = roundMoney(Number(sums[currency]));
      return sums;
    };
    const soon = +now + settings.closeReminderDays * 86400000;
    // The dashboard's closing-soon rule.
    const closingSoon = open.filter(
      (r) =>
        r.expectedCloseAt &&
        +new Date(toText(r.expectedCloseAt)) >= +now &&
        +new Date(toText(r.expectedCloseAt)) <= soon,
    );
    const overdue = open.filter(
      (r) => r.expectedCloseAt && +new Date(toText(r.expectedCloseAt)) < +now,
    );
    const wonThisMonth = records.filter(
      (r) => r.stage === 'won' && inMonth(r.closedAt),
    );
    // Stalled, as a lead is: open, no exchange for the leads' stale days
    // and nothing planned ahead (the daily deal check's "silent" signal).
    const upcoming = await upcomingTasks(
      service.database.query(),
      'opportunities',
      now,
    );
    const stale = open.filter(
      (r) =>
        !upcoming.has(r.id) &&
        +now - lastExchangeAt(r) > settings.leadStaleDays * 86400000,
    );
    const pipeline = amounts(open);
    const weighted = amounts(open, true);
    const wonMonth = amounts(wonThisMonth);
    Object.assign(total, {
      open: open.length,
      stale: stale.length,
      pipeline,
      weighted,
      closingSoon: closingSoon.length,
      overdueOpportunities: overdue.length,
      wonThisMonth: wonMonth,
      // All time, like the lead conversion rate: decided deals only.
      winRate: decided.length
        ? decided.filter((r) => r.stage === 'won').length / decided.length
        : null,
    });
    const rates = snapshot?.rates ?? (await service.exchangeRates());
    base = {
      pipeline: baseTotals(pipeline, rates),
      weighted: baseTotals(weighted, rates),
      wonThisMonth: baseTotals(wonMonth, rates),
    };
    members = {
      open: open.map((r) => r.id),
      stale: stale.map((r) => r.id),
      closingSoon: closingSoon.map((r) => r.id),
      overdueOpportunities: overdue.map((r) => r.id),
      wonThisMonth: wonThisMonth.map((r) => r.id),
    };
  }
  if (entity === 'approvals') {
    // What the reader has to decide, what they are waiting on, what they
    // still have to send, and how this month's decisions went.
    const pending = records.filter((r) => r.status === 'pending');
    const myDecisions = pending.filter((r) => r.approverId === actor.id);
    const waitingLong = myDecisions.filter(
      (r) =>
        r.submittedAt && +now - +new Date(toText(r.submittedAt)) > 3 * 86400000,
    );
    const awaitingApproval = pending.filter((r) => r.ownerId === actor.id);
    const toSubmit = records.filter(
      (r) =>
        r.ownerId === actor.id &&
        ['draft', 'withdrawn'].includes(toText(r.status)),
    );
    const decidedThisMonth = records.filter(
      (r) =>
        ['approved', 'rejected'].includes(toText(r.status)) &&
        inMonth(r.decidedAt),
    );
    const approvedThisMonth = decidedThisMonth.filter(
      (r) => r.status === 'approved',
    );
    const rejectedThisMonth = decidedThisMonth.filter(
      (r) => r.status === 'rejected',
    );
    Object.assign(total, {
      myDecisions: myDecisions.length,
      // For the card's note: how many have waited past three days.
      waitingLong: waitingLong.length,
      awaitingApproval: awaitingApproval.length,
      toSubmit: toSubmit.length,
      approvedThisMonth: approvedThisMonth.length,
      rejectedThisMonth: rejectedThisMonth.length,
      approvalRate: decidedThisMonth.length
        ? approvedThisMonth.length / decidedThisMonth.length
        : null,
    });
    members = {
      myDecisions: myDecisions.map((r) => r.id),
      awaitingApproval: awaitingApproval.map((r) => r.id),
      toSubmit: toSubmit.map((r) => r.id),
      approvedThisMonth: approvedThisMonth.map((r) => r.id),
      rejectedThisMonth: rejectedThisMonth.map((r) => r.id),
    };
  }
  return {
    metrics: total,
    statuses,
    ...(members ? { members } : {}),
    ...(base ? { base } : {}),
  };
}
