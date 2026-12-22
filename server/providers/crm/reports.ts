import type { Row } from '@nocobase/db';
import { liveActivity } from './exchanges.js';
import type { Actor } from './authorization.js';
import { probabilities, stages, toText, type CrmRecord } from './schema.js';
import type { CrmService } from './service.js';
import { roundMoney } from './money.js';

// The overview's reports beyond its counts (dashboard.ts): what was won and
// what is likely to be, why deals are lost or paused, how long a deal takes
// and where it waits, and, for the team, how much work each person does.
// Each reads the records the reader may read, with the overview's scope.

export function groupRecords<T extends Row>(rows: T[], field: string) {
  const grouped = new Map<string, T[]>();
  for (const row of rows) {
    const key = toText(row[field]);
    const group = grouped.get(key) ?? [];
    group.push(row);
    grouped.set(key, group);
  }
  return grouped;
}

const DAY = 86400000;
// Deals at least this likely (proposal on) count as the forecast's commit.
const COMMIT = 0.6;
const OPEN = (deal: CrmRecord): boolean =>
  !['won', 'lost', 'paused'].includes(toText(deal.stage));

// Sums of an amount per currency, as the overview's other money figures.
function totals(
  records: CrmRecord[],
  weight: (r: CrmRecord) => number = () => 1,
): Row {
  const sums = records.reduce<Row>((sum, r) => {
    const currency = toText(r.currency);
    sum[currency] =
      Number(sum[currency] ?? 0) + Number(r.amount ?? 0) * weight(r);
    return sum;
  }, {});
  // Each currency's figure is money: rounded once its sum is complete.
  for (const currency of Object.keys(sums))
    sums[currency] = roundMoney(Number(sums[currency]));
  return sums;
}

// An amount in the base currency: the per-currency totals added at their
// rates, and the currencies left out because they have none.
export interface BaseTotal {
  amount: number;
  missing: string[];
}

// The per-currency totals of a report figure added up in the base currency,
// at the settings' exchange rates (CrmService.exchangeRates). A currency
// without a rate is never counted at a guessed one: it is named in missing
// and left out of amount. The base currency always has its rate of 1, so a
// total already in it comes back as it is.
export function baseTotals(
  sums: Readonly<Record<string, unknown>>,
  rates: Readonly<Record<string, number>>,
): BaseTotal {
  const missing: string[] = [];
  let amount = 0;
  for (const [currency, value] of Object.entries(sums)) {
    const rate = rates[currency];
    if (rate === undefined) missing.push(currency);
    else amount += Number(value ?? 0) * rate;
  }
  return { amount: roundMoney(amount), missing: missing.sort() };
}

const average = (values: number[]): number | null =>
  values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;

export async function reports(
  service: CrmService,
  actor: Actor,
  input: {
    team: boolean;
    timeZone: string;
    deals: CrmRecord[];
    sellers: readonly Row[];
    now?: Date;
    ownerId?: string;
    tasks?: CrmRecord[];
    // The settings' exchange rates (CrmService.exchangeRates); read from the
    // service when a caller does not bring them.
    rates?: Record<string, number>;
  },
): Promise<Row> {
  const { deals, timeZone } = input;
  const now = input.now ?? new Date();
  const rates = input.rates ?? (await service.exchangeRates());
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const dayOf = (value: unknown): string =>
    value ? formatter.format(new Date(toText(value))) : '';
  const today = dayOf(now);
  const year = Number(today.slice(0, 4));
  const monthNumber = Number(today.slice(5, 7));
  const monthKey = (offset: number): string =>
    new Date(Date.UTC(year, monthNumber - 1 + offset, 15))
      .toISOString()
      .slice(0, 7);
  const won = deals.filter((r) => r.stage === 'won' && r.closedAt);

  // What was won, month by month over the last six, and what the open
  // deals expected to close this month and this quarter may bring: the
  // likelier ones (commit), all of them (best case) and their weighted sum.
  const months = Array.from({ length: 6 }, (_, i) => {
    const key = monthKey(i - 5);
    const inMonth = won.filter((r) => dayOf(r.closedAt).startsWith(key));
    const amount = totals(inMonth);
    return {
      month: key,
      count: inMonth.length,
      won: amount,
      wonBase: baseTotals(amount, rates),
    };
  });
  const quarterStart = Math.floor((monthNumber - 1) / 3) * 3;
  const periods = {
    month: [monthKey(0), monthKey(0)],
    quarter: [
      monthKey(quarterStart - monthNumber + 1),
      monthKey(quarterStart - monthNumber + 3),
    ],
  } as const;
  const forecast = Object.fromEntries(
    Object.entries(periods).map(([name, [from, to]]) => {
      const within = (day: string): boolean =>
        day.slice(0, 7) >= from && day.slice(0, 7) <= to;
      const expected = deals.filter(
        (r) =>
          OPEN(r) && r.expectedCloseAt && within(toText(r.expectedCloseAt)),
      );
      const likely = expected.filter(
        (r) => (probabilities[toText(r.stage)] ?? 0) >= COMMIT,
      );
      const closedWon = won.filter((r) => within(dayOf(r.closedAt)));
      const wonAmount = totals(closedWon);
      const commit = totals(likely);
      const bestCase = totals(expected);
      const weighted = totals(
        expected,
        (r) => probabilities[toText(r.stage)] ?? 0,
      );
      return [
        name,
        {
          from,
          to,
          won: wonAmount,
          wonBase: baseTotals(wonAmount, rates),
          wonCount: closedWon.length,
          commit,
          commitBase: baseTotals(commit, rates),
          commitCount: likely.length,
          bestCase,
          bestCaseBase: baseTotals(bestCase, rates),
          bestCaseCount: expected.length,
          weighted,
          weightedBase: baseTotals(weighted, rates),
        },
      ];
    }),
  );

  // Why deals were lost over the last 90 days, and why the paused ones
  // wait, each reason with its deals and their amount.
  const since = now.getTime() - 90 * DAY;
  const byReason = (records: CrmRecord[], field: string): Row[] =>
    [...new Set(records.map((r) => toText(r[field] ?? '')))]
      .map((reason) => {
        const of = records.filter((r) => toText(r[field] ?? '') === reason);
        const amount = totals(of);
        return {
          reason: reason || null,
          count: of.length,
          amount,
          amountBase: baseTotals(amount, rates),
        };
      })
      .sort((a, b) => b.count - a.count);
  const lost = deals.filter(
    (r) =>
      r.stage === 'lost' &&
      r.closedAt &&
      Date.parse(toText(r.closedAt)) >= since,
  );
  const paused = deals.filter((r) => r.stage === 'paused');
  const reasons = {
    lost: byReason(lost, 'lostReason'),
    lostCount: lost.length,
    paused: byReason(paused, 'pauseReason'),
    pausedCount: paused.length,
  };

  // How long a deal takes from its creation to being won (those won in the
  // last year), and how long deals stay in each open stage, from the
  // stage changes in their history: the finished stays give the average;
  // an open deal past one and a half times it (two weeks at least, a month
  // where no average exists yet) is waiting too long.
  const year12 = now.getTime() - 365 * DAY;
  const recentWins = won.filter(
    (r) => Date.parse(toText(r.closedAt)) >= year12 && r.createdAt,
  );
  const cycleDays = average(
    recentWins.map(
      (r) =>
        (Date.parse(toText(r.closedAt)) - Date.parse(toText(r.createdAt))) /
        DAY,
    ),
  );
  const changes = await stageChanges(service, actor, input.ownerId, deals);
  const stays = new Map<string, number[]>();
  const current = new Map<string, number>();
  for (const deal of deals) {
    const steps = changes.get(toText(deal.id)) ?? [];
    let stage = steps[0]?.from ?? toText(deal.stage);
    let entered = Date.parse(toText(deal.createdAt));
    for (const step of steps) {
      if (Number.isFinite(entered) && step.at >= entered) {
        const values = stays.get(stage) ?? [];
        values.push((step.at - entered) / DAY);
        stays.set(stage, values);
      }
      stage = step.to;
      entered = step.at;
    }
    if (OPEN(deal) && Number.isFinite(entered))
      current.set(toText(deal.id), (now.getTime() - entered) / DAY);
  }
  const openStages = stages.filter(
    (stage) => !['won', 'lost', 'paused'].includes(stage),
  );
  const averages = Object.fromEntries(
    openStages.map((stage) => [stage, average(stays.get(stage) ?? [])]),
  );
  const limit = (stage: string): number =>
    Math.max(14, 1.5 * (averages[stage] ?? 20));
  const waiting = deals
    .filter(
      (r) =>
        OPEN(r) && (current.get(toText(r.id)) ?? 0) > limit(toText(r.stage)),
    )
    .map((r) => ({
      id: r.id,
      name: r.name,
      stage: r.stage,
      ownerId: r.ownerId,
      days: Math.floor(current.get(toText(r.id)) ?? 0),
    }))
    .sort((a, b) => b.days - a.days);
  const cycle = {
    wonDays: cycleDays,
    wonCount: recentWins.length,
    stages: openStages.map((stage) => ({
      stage,
      averageDays: averages[stage],
      stays: (stays.get(stage) ?? []).length,
      open: deals.filter((r) => r.stage === stage).length,
      waiting: waiting.filter((r) => r.stage === stage).length,
    })),
    waiting: waiting.slice(0, 10),
    waitingCount: waiting.length,
  };

  return {
    revenue: { months, forecast },
    reasons,
    cycle,
    ...(input.team
      ? {
          activity: await activity(
            service,
            actor,
            input.sellers,
            dayOf,
            now,
            input.tasks,
          ),
        }
      : {}),
  };
}

// The stage changes of these deals, oldest first, from their history.
async function stageChanges(
  service: CrmService,
  actor: Actor,
  ownerId: string | undefined,
  deals: CrmRecord[],
): Promise<Map<string, { from: string; to: string; at: number }[]>> {
  const result = new Map<string, { from: string; to: string; at: number }[]>();
  if (!deals.length) return result;
  const readable = await service.readableIds(actor, 'opportunities');
  const rows = await service.database
    .query()
    .selectFrom('crmHistory')
    .select(['recordId', 'fromValue', 'toValue', 'createdAt'])
    .where('entity', '=', 'opportunities')
    .where('action', '=', 'stage')
    .where((eb) =>
      eb(
        'recordId',
        'in',
        deals.length <= 500
          ? deals.map((d) => d.id)
          : ownerId
            ? readable(eb).where('ownerId', '=', ownerId)
            : readable(eb),
      ),
    )
    .execute();
  for (const row of rows) {
    const at = Date.parse(toText(row.createdAt));
    if (!Number.isFinite(at)) continue;
    const list = result.get(toText(row.recordId)) ?? [];
    list.push({ from: toText(row.fromValue), to: toText(row.toValue), at });
    result.set(toText(row.recordId), list);
  }
  for (const list of result.values()) list.sort((a, b) => a.at - b.at);
  return result;
}

// What each seller did in each of the last four weeks (Monday to Sunday in
// the business time zone, this week last): the tasks they completed, the
// comments they wrote and the mail conversations of theirs that reached a
// record's timeline.
async function activity(
  service: CrmService,
  actor: Actor,
  sellers: readonly Row[],
  dayOf: (date: unknown) => string,
  now: Date,
  completed?: CrmRecord[],
): Promise<Row> {
  const today = dayOf(now);
  const todayUtc = Date.parse(`${today}T00:00:00Z`);
  const weekday = (new Date(todayUtc).getUTCDay() + 6) % 7;
  const weeks = Array.from({ length: 4 }, (_, i) =>
    new Date(todayUtc - (weekday + (3 - i) * 7) * DAY)
      .toISOString()
      .slice(0, 10),
  );
  const weekOf = (date: unknown): number => {
    const day = dayOf(date);
    for (let i = weeks.length - 1; i >= 0; i--) if (day >= weeks[i]) return i;
    return -1;
  };
  // A day's margin before the first Monday, for the time zone.
  const from = new Date(
    Date.parse(`${weeks[0]}T00:00:00Z`) - DAY,
  ).toISOString();
  const tasks =
    completed ??
    (await (
      await service.filtered(actor, 'tasks', { status: 'completed' })
    ).select.execute());
  const entries = await service.database
    .query()
    .selectFrom('crmHistory')
    .select(['actorId', 'action', 'createdAt', 'occurredAt'])
    .where('action', 'in', ['comment', 'mail'])
    .where(liveActivity)
    .where('createdAt', '>=', from)
    .execute();
  const byOwner = groupRecords(tasks, 'ownerId');
  const byActor = groupRecords(entries, 'actorId');
  const rows = sellers.map((seller) => {
    const id = toText(seller.id);
    const counts = weeks.map(() => ({ tasks: 0, comments: 0, mails: 0 }));
    for (const task of byOwner.get(id) ?? []) {
      // Completed when it was, else when it was due, as the overview's
      // month counts it (statistics.ts).
      const done = task.completedAt ?? task.dueAt;
      if (!done) continue;
      const week = weekOf(done);
      if (week >= 0) counts[week].tasks++;
    }
    for (const entry of byActor.get(id) ?? []) {
      const week = weekOf(entry.occurredAt ?? entry.createdAt);
      if (week < 0) continue;
      if (entry.action === 'comment') counts[week].comments++;
      else counts[week].mails++;
    }
    const total = counts.reduce(
      (sum, c) => ({
        tasks: sum.tasks + c.tasks,
        comments: sum.comments + c.comments,
        mails: sum.mails + c.mails,
      }),
      { tasks: 0, comments: 0, mails: 0 },
    );
    return { id, name: seller.name, weeks: counts, total };
  });
  return { weeks, rows };
}
