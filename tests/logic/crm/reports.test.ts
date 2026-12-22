import { statistics } from '../../../server/providers/crm/statistics.js';
import { dashboard } from '../../../server/providers/crm/dashboard.js';
import { baseTotals, reports } from '../../../server/providers/crm/reports.js';
import { roundMoney, sumMoney } from '../../../server/providers/crm/money.js';
import {
  toText,
  type CrmRecord,
} from '../../../server/providers/crm/schema.js';
import { describe, expect, it, onTestFinished } from 'vitest';
import { type Row } from '@nocobase/db';
import { lastExchanges } from '../../../server/providers/crm/exchanges.js';
import {
  actor,
  addUser,
  authorization,
  collectionGrant,
  database,
  request,
  service,
  startCrmServer,
} from '../../helpers/crm-server.js';

startCrmServer();

describe('CRM API security and domain rules', () => {
  it('computes statistics with real money, dates, status history, pagination and contact links', async () => {
    // A seller of the test's own: the overview's figures below are over
    // everything the seller holds.
    const seller = 'statistics-rep';
    await addUser(seller);
    const company = await service.save(actor(seller), 'companies', {
      name: 'Statistics company',
    });
    const contact = await service.save(actor(seller), 'contacts', {
      name: 'Statistics contact',
      companyId: company.id,
    });
    const opportunity = await service.save(actor(seller), 'opportunities', {
      name: 'Statistics opportunity',
      companyId: company.id,
      amount: 1000,
      currency: 'CNY',
      contacts: [{ contactId: contact.id, role: 'other', primary: true }],
    });
    const planned = await service.save(actor('other'), 'tasks', {
      name: 'Colleague next meeting',
      companyId: company.id,
      opportunityId: opportunity.id,
      dueAt: new Date(Date.now() + 86400000).toISOString(),
      internalParticipants: [seller],
    });
    // "The ones I take part in" finds it as the column stores it; a
    // colleague who does not take part does not.
    const taking = async (participantId: string) =>
      (
        await service.list(actor('manager'), 'tasks', {
          participantId,
          pageSize: 500,
        })
      ).data.map((r) => r.id);
    expect(await taking(seller)).toContain(planned.id);
    expect(await taking('manager')).not.toContain(planned.id);
    expect(
      (
        await service.list(actor(seller), 'tasks', {
          involvedId: seller,
          pageSize: 500,
        })
      ).data.map((r) => r.id),
    ).toContain(planned.id);
    expect(
      (
        await service.list(actor(seller), 'opportunities', {
          contactId: contact.id,
        })
      ).data.map((r) => r.id),
    ).toContain(opportunity.id);
    // The workspace counts risks with the list pages' rules and lists the
    // reader's own planned tasks.
    const board = await dashboard(service, actor(seller), {});
    const team = await dashboard(service, actor(seller), { scope: 'team' });
    expect(team.sellers).toEqual(board.sellers);
    expect((team.sellers as Row[]).find((s) => s.id === seller)).toMatchObject({
      pipeline: (board.business as Row).pipeline,
      staleLeads: (board.attention as Row).staleLeads,
      staleCompanies: (board.attention as Row).staleCompanies,
      staleOpportunities: (board.attention as Row).staleOpportunities,
      uncontacted: (board.attention as Row).uncontacted,
    });
    expect(board.attention).toMatchObject({ overdueOpportunities: 0 });
    expect(board.business).toMatchObject({ pipeline: { CNY: 1000 } });
    // The base-currency figures sit beside the per-currency ones, which keep
    // their shape.
    const rates = await service.exchangeRates();
    const business = board.business as Row;
    expect(board.businessBase).toEqual({
      pipeline: baseTotals(business.pipeline as Row, rates),
      weighted: baseTotals(business.weighted as Row, rates),
      wonThisMonth: baseTotals(business.wonThisMonth as Row, rates),
    });
    expect((board.today as { total: number }).total).toBe(0);
    expect(
      (board.funnel as { stage: string; count: number }[])[0],
    ).toMatchObject({ stage: 'contact' });
    // Each source's conversion rate follows the overall one: converted over
    // that source's leads that are not invalid; in the reader's own scope,
    // of the reader's own leads.
    for (const row of board.sources as {
      source: string;
      converted: number;
      conversionRate: number | null;
    }[]) {
      const { data: fromSource } = await service.list(actor(seller), 'leads', {
        source: row.source,
        ownerId: seller,
        pageSize: 500,
      });
      const eligible = fromSource.filter((r) => r.status !== 'invalid').length;
      expect(row.conversionRate).toBe(
        eligible ? row.converted / eligible : null,
      );
    }
    const stats = await statistics(service, actor(seller), 'opportunities', {
      search: 'Statistics opportunity',
    });
    expect(stats.metrics).toMatchObject({
      pipeline: { CNY: 1000 },
      weighted: { CNY: 100 },
      open: 1,
    });
    expect(stats.base).toEqual({
      pipeline: baseTotals({ CNY: 1000 }, rates),
      weighted: baseTotals({ CNY: 100 }, rates),
      wonThisMonth: baseTotals({}, rates),
    });
    // Stalled as a lead is: a deal with something planned ahead is not;
    // once nothing is planned and it has gone without contact for the
    // leads' stale days, it is, and the overview counts it.
    expect(stats.metrics).toMatchObject({ stale: 0 });
    await service.save(
      actor('other'),
      'tasks',
      { status: 'cancelled' },
      planned.id,
    );
    await service.database
      .query()
      .updateTable('crmOpportunities')
      .set({ createdAt: new Date(Date.now() - 60 * 86400000).toISOString() })
      .where('id', '=', opportunity.id)
      .execute();
    const stalled = await statistics(service, actor(seller), 'opportunities', {
      search: 'Statistics opportunity',
    });
    expect(stalled.metrics).toMatchObject({ stale: 1 });
    expect(stalled.members?.stale).toEqual([opportunity.id]);
    expect(
      (await dashboard(service, actor(seller), {})).attention,
    ).toMatchObject({ staleOpportunities: 1 });
    await service.save(
      actor(seller),
      'opportunities',
      { stage: 'won' },
      opportunity.id,
    );
    const companies = await statistics(service, actor(seller), 'companies', {
      search: 'Statistics company',
    });
    expect(companies.metrics).toMatchObject({
      customers: 1,
      churnedThisMonth: 0,
    });
    await service.save(
      actor(seller),
      'companies',
      { status: 'churned', churnReason: 'price' },
      company.id,
    );
    expect(
      (
        await statistics(service, actor(seller), 'companies', {
          search: 'Statistics company',
        })
      ).metrics,
    ).toMatchObject({ customers: 0, churnedThisMonth: 1 });
    const contacts = await statistics(service, actor(seller), 'contacts', {
      companyId: company.id,
    });
    expect(contacts.metrics).toMatchObject({
      inactiveContacts: 0,
      missingContact: 1,
    });
    expect(contacts.members).toMatchObject({ inactiveContacts: [] });
    // Pages of one: two leads give two pages, each a different lead.
    for (const name of ['Statistics page lead 1', 'Statistics page lead 2'])
      await service.save(actor(seller), 'leads', { name, source: 'website' });
    const page = { search: 'Statistics page lead', pageSize: 1 };
    const first = await service.list(actor(seller), 'leads', page);
    const second = await service.list(actor(seller), 'leads', {
      ...page,
      page: 2,
    });
    expect(first.total).toBe(2);
    expect(first.data[0].id).not.toBe(second.data[0].id);
    expect(planned.status).toBe('open');
  });
  it('rejects text measures when grouping leads by creation time', async () => {
    const response = await request(
      '/leads/summary?groupBy=createdAt&measures=phone',
      'rep',
    );
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({
      error: { reason: 'INVALID_INPUT', metadata: { field: 'measures' } },
    });
  });
  it('checks measure access when grouping opportunities by expected close date', async ({
    onTestFinished,
  }) => {
    const set = await authorization.permissionSets.create({
      key: 'summary-without-amount',
      grants: [
        collectionGrant('crmOpportunities', {
          read: { fields: ['expectedCloseAt'], recordAccess: ['allRecords'] },
        }),
      ],
    });
    const assignment = await authorization.permissionSets.assign({
      permissionSet: set.key,
      subject: { type: 'user', id: 'restricted' },
    });
    onTestFinished(async () => {
      await authorization.permissionSets.revoke(assignment.id);
      await authorization.permissionSets.delete(set.key);
    });
    const path =
      '/opportunities/summary?groupBy=expectedCloseAt&period=quarter';
    expect((await request(path, 'restricted')).status).toBe(200);
    const response = await request(`${path}&measures=amount`, 'restricted');
    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({
      error: { reason: 'FORBIDDEN', metadata: { field: 'amount' } },
    });
  });
  it("summarizes records by field and period within the reader's scope, per currency", async () => {
    const company = await service.save(actor('rep'), 'companies', {
      name: 'Summary company',
    });
    for (const [name, stage, amount, currency, expectedCloseAt] of [
      ['Summary A', 'contact', 100, 'CNY', '2026-07-15'],
      ['Summary B', 'contact', 50, 'CNY', '2026-08-01'],
      ['Summary C', 'qualification', 30, 'USD', '2026-08-20'],
    ] as const)
      await service.save(actor('rep'), 'opportunities', {
        name,
        companyId: company.id,
        stage,
        amount,
        currency,
        expectedCloseAt,
      });
    const byStage = await service.summarize(
      actor('rep'),
      'opportunities',
      { companyId: toText(company.id) },
      { groupBy: 'stage', measures: ['amount'] },
    );
    expect(byStage.total).toBe(3);
    expect(byStage).not.toHaveProperty('period');
    expect(byStage.truncated).toBe(false);
    // Largest group first; amounts are never added across currencies.
    const summaryRates = await service.exchangeRates();
    expect(byStage.groups).toEqual([
      {
        key: 'contact',
        count: 2,
        measures: [
          {
            field: 'amount',
            currency: 'CNY',
            sum: 150,
            // Beside each per-currency sum, its base-currency conversion.
            sumBase: baseTotals({ CNY: 150 }, summaryRates),
            average: 75,
            min: 50,
            max: 100,
            counted: 2,
          },
        ],
      },
      {
        key: 'qualification',
        count: 1,
        measures: [
          {
            field: 'amount',
            currency: 'USD',
            sum: 30,
            sumBase: baseTotals({ USD: 30 }, summaryRates),
            average: 30,
            min: 30,
            max: 30,
            counted: 1,
          },
        ],
      },
    ]);
    expect(byStage.overall.map((m) => [m.currency, m.sum])).toEqual([
      ['CNY', 150],
      ['USD', 30],
    ]);
    for (const measure of byStage.overall)
      if (measure.currency)
        expect(measure.sumBase).toEqual(
          baseTotals({ [measure.currency]: measure.sum }, summaryRates),
        );
    // A date groups by period, in time order.
    const byMonth = await service.summarize(
      actor('rep'),
      'opportunities',
      { companyId: toText(company.id) },
      { groupBy: 'expectedCloseAt', measures: ['amount'] },
    );
    expect(byMonth.period).toBe('month');
    expect(byMonth.overall).toEqual(byStage.overall);
    expect(byMonth.groups.map((g) => [g.key, g.count])).toEqual([
      ['2026-07', 1],
      ['2026-08', 2],
    ]);
    const byQuarter = await service.summarize(
      actor('rep'),
      'opportunities',
      { companyId: toText(company.id) },
      { groupBy: 'expectedCloseAt', period: 'quarter', measures: ['amount'] },
    );
    expect(byQuarter.groups).toEqual([
      { key: '2026-Q3', count: 3, measures: byStage.overall },
    ]);
    // Free text cannot be a group, and only numbers add up.
    await expect(
      service.summarize(actor('rep'), 'opportunities', {}, { groupBy: 'name' }),
    ).rejects.toMatchObject({ code: 'invalidInput', field: 'groupBy' });
    await expect(
      service.summarize(
        actor('rep'),
        'opportunities',
        {},
        { measures: ['stage'] },
      ),
    ).rejects.toMatchObject({ code: 'invalidInput', field: 'measures' });
    // Someone without read access gets no numbers either.
    await expect(
      service.summarize(actor('outsider'), 'opportunities', {}, {}),
    ).rejects.toMatchObject({ code: 'forbidden' });
  });
  it('rounds a statistic and a summary the same way, in the base currency', async ({
    onTestFinished,
  }) => {
    const before = await service.settings();
    onTestFinished(async () => {
      await service.saveSettings(actor('admin'), {
        baseCurrency: before.baseCurrency,
        exchangeRates: before.exchangeRates,
      });
    });
    await service.saveSettings(actor('admin'), {
      baseCurrency: 'CNY',
      exchangeRates: { USD: 3 },
    });
    const company = await service.save(actor('rep'), 'companies', {
      name: 'Rounded deals Co',
    });
    // 0.1 + 0.2 is 0.30000000000000004 as doubles: both keep 0.3, and both
    // convert it at the rate the same way, 0.9.
    for (const [name, amount] of [
      ['Rounded deal A', 0.1],
      ['Rounded deal B', 0.2],
    ] as const)
      await service.save(actor('rep'), 'opportunities', {
        name,
        companyId: company.id,
        stage: 'contact',
        amount,
        currency: 'USD',
      });
    const stats = await statistics(service, actor('rep'), 'opportunities', {
      search: 'Rounded deal',
    });
    expect(stats.metrics.pipeline).toEqual({ USD: 0.3 });
    expect(stats.base?.pipeline).toEqual({ amount: 0.9, missing: [] });
    const summary = await service.summarize(
      actor('rep'),
      'opportunities',
      { search: 'Rounded deal' },
      { measures: ['amount'] },
    );
    expect(summary.overall.find((m) => m.field === 'amount')).toMatchObject({
      currency: 'USD',
      sum: 0.3,
      sumBase: { amount: 0.9, missing: [] },
    });
  });
});

// The base-currency conversion of a report figure (reports.ts): the
// per-currency totals added at their rates, never across one without.
describe('base currency totals', () => {
  it('converts per-currency totals and names the currencies without a rate', () => {
    // One currency, the base one: it is already what it is.
    expect(baseTotals({ CNY: 300 }, { CNY: 1 })).toEqual({
      amount: 300,
      missing: [],
    });
    // Several, each at its own rate.
    expect(baseTotals({ CNY: 300, USD: 100 }, { CNY: 1, USD: 7 })).toEqual({
      amount: 1000,
      missing: [],
    });
    // No rate for one: it is named, in a stable order, and never added at a
    // guessed rate.
    expect(baseTotals({ USD: 100, CNY: 300, EUR: 50 }, { CNY: 1 })).toEqual({
      amount: 300,
      missing: ['EUR', 'USD'],
    });
    // Nothing to add.
    expect(baseTotals({}, { CNY: 1 })).toEqual({ amount: 0, missing: [] });
    // The total is money: 0.1 + 0.2 of one currency is 0.3, not
    // 0.30000000000000004, and a rate leaves no binary remainder either.
    expect(baseTotals({ USD: 0.1, CNY: 0.2 }, { USD: 1, CNY: 1 })).toEqual({
      amount: 0.3,
      missing: [],
    });
    expect(baseTotals({ USD: 0.1 }, { USD: 3 })).toEqual({
      amount: 0.3,
      missing: [],
    });
  });
});

// The one rounding rule for money (money.ts).
describe('money rounding', () => {
  it('rounds to cents on the decimal value, half away from zero', () => {
    // The binary classic: 0.1 + 0.2 is 0.30000000000000004.
    expect(roundMoney(0.1 + 0.2)).toBe(0.3);
    // A product that lands at a half cent: 3 × 0.335 is 1.0050000000000001.
    expect(roundMoney(3 * 0.335)).toBe(1.01);
    // Doubles that sit below their decimal value: 1.005 and 2.675.
    expect(roundMoney(1.005)).toBe(1.01);
    expect(roundMoney(2.675)).toBe(2.68);
    // Away from zero for a negative amount.
    expect(roundMoney(-1.005)).toBe(-1.01);
    // Large values keep their magnitude: the decimal exponent is folded in.
    expect(roundMoney(123456789.125)).toBe(123456789.13);
    expect(roundMoney(1e21)).toBe(1e21);
    // What is not a number stays for the caller to refuse.
    expect(roundMoney(Number.NaN)).toBeNaN();
    expect(sumMoney([0.1, 0.2])).toBe(0.3);
    expect(sumMoney([])).toBe(0);
  });
});

// The overview's reports beyond its counts (reports.ts), on deals laid out
// around a fixed day: what was won, what is likely to close, why deals
// were lost, how long they stay in each stage, and the team's work.
describe('overview reports', () => {
  it('reads won amounts, the forecast, loss reasons and stage stays', async () => {
    const now = new Date('2026-08-20T04:00:00.000Z');
    const deal = (values: Record<string, unknown>) =>
      ({
        id: `report-${String(values.name)}`,
        currency: 'CNY',
        ownerId: 'rep',
        createdAt: '2026-08-01T04:00:00.000Z',
        ...values,
      }) as unknown as CrmRecord;
    const deals = [
      // Won this month and two months ago.
      deal({
        name: 'won-aug',
        stage: 'won',
        amount: 300,
        closedAt: '2026-08-05T04:00:00.000Z',
        createdAt: '2026-07-06T04:00:00.000Z',
      }),
      deal({
        name: 'won-jun',
        stage: 'won',
        amount: 100,
        closedAt: '2026-06-10T04:00:00.000Z',
        createdAt: '2026-05-31T04:00:00.000Z',
      }),
      // Expected this month: one likely (proposal), one early.
      deal({
        name: 'likely',
        stage: 'proposal',
        amount: 1000,
        expectedCloseAt: '2026-08-28',
      }),
      deal({
        name: 'early',
        stage: 'contact',
        amount: 500,
        expectedCloseAt: '2026-08-30',
      }),
      // Expected next month, in the quarter but not the month.
      deal({
        name: 'september',
        stage: 'negotiation',
        amount: 2000,
        expectedCloseAt: '2026-09-15',
      }),
      deal({
        name: 'lost',
        stage: 'lost',
        amount: 50,
        lostReason: 'price',
        closedAt: '2026-08-10T04:00:00.000Z',
      }),
      deal({
        name: 'paused',
        stage: 'paused',
        amount: 70,
        pauseReason: 'budgetDeferred',
      }),
    ];
    // The likely deal entered proposal on 8 August after six days in
    // contact.
    await database
      .query()
      .insertInto('crmHistory')
      .values({
        id: 'report-stage-1',
        entity: 'opportunities',
        recordId: 'report-likely',
        actorId: 'rep',
        action: 'stage',
        fromValue: 'contact',
        toValue: 'proposal',
        createdAt: '2026-08-07T04:00:00.000Z',
      })
      .execute();
    const result = await reports(service, actor('manager'), {
      team: false,
      timeZone: 'Asia/Shanghai',
      deals,
      sellers: [],
      now,
      rates: { CNY: 1 },
    });
    const revenue = result.revenue as {
      months: {
        month: string;
        won: Record<string, number>;
        wonBase: { amount: number; missing: string[] };
      }[];
      forecast: Record<string, Record<string, unknown>>;
    };
    expect(revenue.months.map((m) => m.month)).toEqual([
      '2026-03',
      '2026-04',
      '2026-05',
      '2026-06',
      '2026-07',
      '2026-08',
    ]);
    expect(revenue.months.at(-1)?.won).toEqual({ CNY: 300 });
    expect(revenue.months.at(-1)?.wonBase).toEqual({
      amount: 300,
      missing: [],
    });
    expect(revenue.months[3].won).toEqual({ CNY: 100 });
    expect(revenue.forecast.month).toMatchObject({
      won: { CNY: 300 },
      wonBase: { amount: 300, missing: [] },
      commit: { CNY: 1000 },
      commitBase: { amount: 1000, missing: [] },
      commitCount: 1,
      bestCase: { CNY: 1500 },
      bestCaseBase: { amount: 1500, missing: [] },
      bestCaseCount: 2,
      weighted: { CNY: 1000 * 0.6 + 500 * 0.1 },
      weightedBase: { amount: 1000 * 0.6 + 500 * 0.1, missing: [] },
    });
    // The quarter (July to September) adds September's deal.
    expect(revenue.forecast.quarter).toMatchObject({
      from: '2026-07',
      to: '2026-09',
      commit: { CNY: 3000 },
      bestCase: { CNY: 3500 },
    });
    expect(result.reasons).toMatchObject({
      lost: [
        {
          reason: 'price',
          count: 1,
          amount: { CNY: 50 },
          amountBase: { amount: 50, missing: [] },
        },
      ],
      paused: [{ reason: 'budgetDeferred', count: 1 }],
    });
    const cycle = result.cycle as {
      wonDays: number;
      wonCount: number;
      stages: { stage: string; averageDays: number | null; open: number }[];
    };
    // Won after 30 and 10 days.
    expect(cycle.wonCount).toBe(2);
    expect(cycle.wonDays).toBeCloseTo(20);
    expect(cycle.stages.find((s) => s.stage === 'contact')).toMatchObject({
      averageDays: 6,
      open: 1,
    });
    expect(result).not.toHaveProperty('activity');
  });

  it('names a currency without a rate in missing instead of adding it', async () => {
    const now = new Date('2026-08-20T04:00:00.000Z');
    const deal = (values: Record<string, unknown>) =>
      ({
        id: `base-${String(values.name)}`,
        ownerId: 'rep',
        createdAt: '2026-08-01T04:00:00.000Z',
        ...values,
      }) as unknown as CrmRecord;
    const deals = [
      deal({
        name: 'cny',
        stage: 'won',
        amount: 300,
        currency: 'CNY',
        closedAt: '2026-08-05T04:00:00.000Z',
      }),
      deal({
        name: 'usd',
        stage: 'won',
        amount: 100,
        currency: 'USD',
        closedAt: '2026-08-06T04:00:00.000Z',
      }),
    ];
    const result = await reports(service, actor('manager'), {
      team: false,
      timeZone: 'UTC',
      deals,
      sellers: [],
      now,
      rates: { CNY: 1 },
    });
    const month = (
      result.revenue as {
        months: {
          won: Record<string, number>;
          wonBase: { amount: number; missing: string[] };
        }[];
      }
    ).months.at(-1)!;
    // The per-currency figure keeps every currency...
    expect(month.won).toEqual({ CNY: 300, USD: 100 });
    // ...the base one counts only what has a rate, and says what it left out.
    expect(month.wonBase).toEqual({ amount: 300, missing: ['USD'] });
  });

  it('keeps each report total rounded, as the statistic beside it', async () => {
    const now = new Date('2026-08-20T04:00:00.000Z');
    const won = (name: string, amount: number) =>
      ({
        id: `rounded-${name}`,
        name,
        stage: 'won',
        amount,
        currency: 'USD',
        ownerId: 'rep',
        createdAt: '2026-08-01T04:00:00.000Z',
        closedAt: '2026-08-05T04:00:00.000Z',
      }) as unknown as CrmRecord;
    const result = await reports(service, actor('manager'), {
      team: false,
      timeZone: 'UTC',
      deals: [won('a', 0.1), won('b', 0.2)],
      sellers: [],
      now,
      rates: { USD: 3 },
    });
    const month = (
      result.revenue as {
        months: {
          won: Record<string, number>;
          wonBase: { amount: number; missing: string[] };
        }[];
      }
    ).months.at(-1)!;
    expect(month.won).toEqual({ USD: 0.3 });
    expect(month.wonBase).toEqual({ amount: 0.9, missing: [] });
  });

  it('reads the exchange rates from the settings when a caller brings none', async ({
    onTestFinished,
  }) => {
    const before = await service.settings();
    onTestFinished(async () => {
      await service.saveSettings(actor('admin'), {
        baseCurrency: before.baseCurrency,
        exchangeRates: before.exchangeRates,
      });
    });
    await service.saveSettings(actor('admin'), {
      baseCurrency: 'CNY',
      exchangeRates: { USD: 7 },
    });
    const deal = {
      id: 'base-settings',
      name: 'Settings rate',
      stage: 'won',
      amount: 100,
      currency: 'USD',
      ownerId: 'rep',
      createdAt: '2026-08-01T04:00:00.000Z',
      closedAt: '2026-08-05T04:00:00.000Z',
    } as unknown as CrmRecord;
    const result = await reports(service, actor('manager'), {
      team: false,
      timeZone: 'UTC',
      deals: [deal],
      sellers: [],
      now: new Date('2026-08-20T04:00:00.000Z'),
    });
    expect(
      (
        result.revenue as {
          months: { wonBase: { amount: number; missing: string[] } }[];
        }
      ).months.at(-1)?.wonBase,
    ).toEqual({ amount: 700, missing: [] });
  });

  it('counts edited comments but ignores deleted thread placeholders in reports and last exchanges', async () => {
    const lead = await service.save(actor('rep'), 'leads', {
      name: 'Thread activity',
    });
    onTestFinished(() => service.remove(actor('admin'), 'leads', lead.id));
    const comments = async () => {
      const result = await reports(service, actor('manager'), {
        team: true,
        timeZone: 'UTC',
        deals: [],
        sellers: [{ id: 'rep', name: 'Rep' }],
      });
      return (result.activity as { rows: { total: { comments: number } }[] })
        .rows[0].total.comments;
    };
    const before = await comments();
    const parent = await service.addComment(
      actor('rep'),
      'leads',
      lead.id,
      'Question',
    );
    const reply = await service.addComment(
      actor('manager'),
      'leads',
      lead.id,
      'Answer',
      [],
      parent.id,
    );
    const earlier = '2023-01-01T00:00:00.000Z';
    await database
      .query()
      .updateTable('crmHistory')
      .set({ createdAt: earlier })
      .where('id', '=', reply.id)
      .execute();
    await service.editComment(actor('rep'), toText(parent.id), 'Updated');
    const last = async () =>
      (await lastExchanges(database, 'leads')).get(lead.id);
    expect(await comments()).toBe(before + 1);
    expect(await last()).toBeGreaterThan(Date.parse(earlier));
    await service.removeComment(actor('rep'), toText(parent.id));
    expect(await comments()).toBe(before);
    expect(await last()).toBe(Date.parse(earlier));
  });

  it("counts each seller's completed tasks and comments by week, for the team", async () => {
    type Activity = {
      weeks: string[];
      rows: {
        id: string;
        weeks: { tasks: number; comments: number }[];
        total: { tasks: number; comments: number };
      }[];
    };
    const activityOf = async () =>
      (
        await reports(service, actor('manager'), {
          team: true,
          timeZone: 'Asia/Shanghai',
          deals: [],
          sellers: [{ id: 'rep', name: 'Rep' }],
        })
      ).activity as Activity;
    // What the tests before left, so the task and comment added below are
    // counted exactly.
    const before = (await activityOf()).rows[0];
    const lead = await service.save(actor('rep'), 'leads', {
      name: 'Activity lead',
      company: 'Activity Co',
      source: 'website',
    });
    await service.addComment(actor('rep'), 'leads', toText(lead.id), 'Called');
    await service.save(actor('rep'), 'tasks', {
      name: 'Done this week',
      leadId: lead.id,
      status: 'completed',
    });
    const activity = await activityOf();
    expect(activity.weeks).toHaveLength(4);
    const rep = activity.rows[0];
    expect(rep.id).toBe('rep');
    expect(rep.weeks.at(-1)?.tasks).toBe(before.weeks.at(-1)!.tasks + 1);
    expect(rep.weeks.at(-1)?.comments).toBe(before.weeks.at(-1)!.comments + 1);
    expect(rep.total.comments).toBe(before.total.comments + 1);
  });
});
