import path from 'node:path';
import { describeMigration } from '@nocobase/app-testing/server';
import { afterEach, describe, expect, it } from 'vitest';
import { toText } from '../../../server/providers/crm/schema.js';
import { dayIn } from '../../../server/providers/crm/zone-time.js';
import {
  actor,
  database,
  request,
  service,
  startCrmServer,
} from '../../helpers/crm-server.js';

startCrmServer();

describeMigration('202612190007_crm_exchange_rates', {
  sources: [
    {
      packageName: 'crm-exchange-rates-test',
      directory: path.resolve(
        import.meta.dirname,
        '../../../database/main/migrations',
      ),
    },
  ],
  up: async ({ connection, expectCollection }) => {
    const rates = expectCollection('crmExchangeRates');
    await rates.toExist();
    for (const name of [
      'id',
      'name',
      'ownerId',
      'createdById',
      'createdAt',
      'updatedAt',
      'currency',
      'rate',
      'effectiveAt',
      'source',
      'note',
    ])
      await rates.toHaveField(name);
    await rates.toHaveField('name', { type: 'string', nullable: false });
    await rates.toHaveField('currency', {
      type: 'string',
      nullable: false,
      length: 3,
    });
    await rates.toHaveField('rate', { type: 'double', nullable: false });
    await rates.toHaveField('effectiveAt', {
      type: 'datetimeTz',
      nullable: false,
    });
    await rates.toHaveField('source', { type: 'string', nullable: true });
    await rates.toHaveField('note', { type: 'text', nullable: true });
    // Reading a currency's latest rate up to a day orders this pair.
    await rates.toHaveIndex(['currency', 'effectiveAt']);
    const at = new Date().toISOString();
    await connection.query
      .insertInto('crmExchangeRates')
      .values({
        id: 'migration-rate',
        name: 'USD 2026-12-19',
        ownerId: 'rep',
        createdById: 'rep',
        createdAt: at,
        updatedAt: at,
        currency: 'USD',
        rate: 7.2,
        effectiveAt: '2026-12-19T00:00:00.000Z',
        source: 'PBOC',
        note: 'A note',
      })
      .execute();
    expect(
      await connection.query
        .selectFrom('crmExchangeRates')
        .select(['currency', 'rate', 'effectiveAt', 'source'])
        .where('id', '=', 'migration-rate')
        .executeTakeFirstOrThrow(),
    ).toEqual({
      currency: 'USD',
      rate: 7.2,
      effectiveAt: '2026-12-19T00:00:00.000Z',
      source: 'PBOC',
    });
  },
  down: async ({ expectCollection }) => {
    await expectCollection('crmExchangeRates').not.toExist();
  },
});

// The business day `offset` days from today, as a date the service takes:
// a date is kept at midnight UTC, so its UTC day is the day given.
const day = (offset: number, timeZone = 'Asia/Shanghai'): string =>
  new Date(
    Date.parse(dayIn(new Date(), timeZone) + 'T00:00:00.000Z') +
      offset * 86_400_000,
  )
    .toISOString()
    .slice(0, 10);

describe('exchange rate records', () => {
  // The exchange rates are settings data, edited by whoever manages the CRM
  // settings (the administrator's root set here).
  const saveRate = (values: Record<string, unknown>) =>
    service.save(actor('admin'), 'exchangeRates', values);
  // Keeps one test's records out of the next (the file shares a database).
  afterEach(async () => {
    await database
      .query()
      .deleteFrom('crmExchangeRates')
      .where('id', 'is not', null)
      .execute();
  });
  // Saves settings for one test and puts them back after it.
  const useSettings = async (
    onTestFinished: (callback: () => unknown) => void,
    patch: {
      baseCurrency?: string;
      exchangeRates?: Record<string, number>;
      timeZone?: string;
    },
  ) => {
    const before = await service.settings();
    onTestFinished(async () => {
      await service.saveSettings(actor('admin'), {
        baseCurrency: before.baseCurrency,
        exchangeRates: before.exchangeRates,
        timeZone: before.timeZone,
      });
    });
    await service.saveSettings(actor('admin'), patch);
  };

  it('creates a rate, trims its text and reads it back', async () => {
    const saved = await saveRate({
      name: '  USD rate  ',
      currency: 'USD',
      rate: 7.2,
      effectiveAt: '2026-11-01',
      source: ' manual ',
      note: ' The central bank quote ',
    });
    expect(saved).toMatchObject({
      name: 'USD rate',
      currency: 'USD',
      rate: 7.2,
      effectiveAt: '2026-11-01T00:00:00.000Z',
      source: 'manual',
      note: 'The central bank quote',
    });
    const read = await service.get(
      actor('admin'),
      'exchangeRates',
      toText(saved.id),
    );
    expect(read).toMatchObject({ name: 'USD rate', rate: 7.2 });
    const list = await service.list(actor('admin'), 'exchangeRates', {
      ids: toText(saved.id),
    });
    expect(list.data.map((row) => toText(row.id))).toEqual([toText(saved.id)]);
    // The source and the note are optional.
    expect(
      await saveRate({
        name: 'No source',
        currency: 'EUR',
        rate: 8.1,
        effectiveAt: '2026-11-01',
      }),
    ).toMatchObject({ source: 'other', note: null });
  });

  it('refuses missing fields and an invalid rate, currency or date', async () => {
    const filled = {
      name: 'Rate',
      currency: 'USD',
      rate: 7.2,
      effectiveAt: '2026-11-01',
    };
    for (const [missing, field] of [
      [{ ...filled, name: undefined }, 'name'],
      [{ ...filled, currency: undefined }, 'currency'],
      [{ ...filled, rate: undefined }, 'rate'],
      [{ ...filled, effectiveAt: undefined }, 'effectiveAt'],
    ] as const)
      await expect(saveRate(missing)).rejects.toMatchObject({
        code: 'required',
        field,
      });
    // A rate is positive and within the bound, a finite number.
    for (const rate of [0, -1, 1e10, Number.NaN, Number.POSITIVE_INFINITY])
      await expect(saveRate({ ...filled, rate })).rejects.toMatchObject({
        code: 'invalidInput',
        field: 'rate',
      });
    // Exactly the bound is kept.
    expect(await saveRate({ ...filled, rate: 1e9 })).toMatchObject({
      rate: 1e9,
    });
    // A currency the CRM offers, and a date it can parse.
    await expect(
      saveRate({ ...filled, currency: 'XXX' }),
    ).rejects.toMatchObject({ code: 'invalidInput', field: 'currency' });
    await expect(
      saveRate({ ...filled, effectiveAt: 'not-a-date' }),
    ).rejects.toMatchObject({ code: 'invalidInput', field: 'effectiveAt' });
  });

  it('reads the latest rate of each currency effective today, the settings for the others', async ({
    onTestFinished,
  }) => {
    await useSettings(onTestFinished, {
      baseCurrency: 'CNY',
      exchangeRates: { USD: 7.2, EUR: 7.8, GBP: 8.9 },
      timeZone: 'Asia/Shanghai',
    });
    const rate = (currency: string, at: string, value: number) =>
      saveRate({
        name: currency + ' ' + at,
        currency,
        rate: value,
        effectiveAt: at,
      });
    // The newest record of USD is dated tomorrow, so it is not in force;
    // EUR has one history record over its settings rate; GBP only one
    // dated tomorrow, so its settings rate stands; CNY's history does not
    // beat its being the base currency.
    await rate('USD', day(-10), 6.5);
    await rate('USD', day(-3), 6.9);
    await rate('USD', day(1), 9.9);
    await rate('EUR', day(-1), 8.1);
    await rate('GBP', day(1), 9.9);
    await rate('CNY', day(-1), 5);
    expect(await service.exchangeRates()).toEqual({
      USD: 6.9,
      EUR: 8.1,
      GBP: 8.9,
      CNY: 1,
    });
    // An amount converts at the history's rate.
    expect(await service.toBaseCurrency(10, 'USD')).toBeCloseTo(69);
    expect(await service.toBaseCurrency(10, 'GBP')).toBeCloseTo(89);
  });

  it('falls back to the settings rates when no history is in force', async ({
    onTestFinished,
  }) => {
    await useSettings(onTestFinished, {
      baseCurrency: 'USD',
      exchangeRates: { EUR: 7.8, CNY: 7.1 },
    });
    expect(await service.exchangeRates()).toEqual({
      EUR: 7.8,
      CNY: 7.1,
      USD: 1,
    });
  });

  it('reads the rates in force on another day', async ({ onTestFinished }) => {
    await useSettings(onTestFinished, {
      baseCurrency: 'CNY',
      exchangeRates: { EUR: 7.8 },
      timeZone: 'Asia/Shanghai',
    });
    const rate = (at: string, value: number) =>
      saveRate({
        name: 'USD ' + at,
        currency: 'USD',
        rate: value,
        effectiveAt: at,
      });
    await rate(day(-300), 7);
    await rate(day(-200), 7.2);
    await rate(day(-100), 7.3);
    expect(await service.exchangeRatesAsOf(day(-250))).toEqual({
      USD: 7,
      EUR: 7.8,
      CNY: 1,
    });
    expect(await service.exchangeRatesAsOf(day(-150))).toEqual({
      USD: 7.2,
      EUR: 7.8,
      CNY: 1,
    });
    expect(await service.exchangeRatesAsOf(day(-1))).toEqual({
      USD: 7.3,
      EUR: 7.8,
      CNY: 1,
    });
    // Before every record: the settings alone.
    expect(await service.exchangeRatesAsOf(day(-400))).toEqual({
      EUR: 7.8,
      CNY: 1,
    });
    await expect(service.exchangeRatesAsOf('not-a-date')).rejects.toMatchObject(
      { code: 'invalidInput', field: 'at' },
    );
  });

  it('keeps the rates to settings managers, not sellers', async () => {
    // No sales set holds the exchange rates object: they are settings data.
    await expect(
      service.save(actor('rep'), 'exchangeRates', {
        name: 'Rep rate',
        currency: 'USD',
        rate: 7.2,
        effectiveAt: '2026-11-01',
      }),
    ).rejects.toMatchObject({ code: 'forbidden', status: 403 });
  });

  it('serves the entity through its standard routes', async () => {
    const created = await request('/exchangeRates', 'admin', 'POST', {
      name: 'Route rate',
      currency: 'USD',
      rate: 7.2,
      effectiveAt: '2026-11-01',
    });
    expect(created.status).toBe(201);
    const record = ((await created.json()) as { data: { id: string } }).data;
    const read = await request('/exchangeRates/' + record.id, 'admin');
    expect(read.status).toBe(200);
    // Signed out, the CRM's guard refuses.
    expect((await request('/exchangeRates')).status).toBe(401);
  });
});
