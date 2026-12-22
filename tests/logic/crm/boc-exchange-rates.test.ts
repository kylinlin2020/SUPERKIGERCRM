import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  BOC_RATES_URL,
  bocRatesToBase,
  fetchBocRates,
  parseBocRates,
  syncBocRates,
} from '../../../server/providers/crm/boc-rates.js';
import { registerExchangeRateSync } from '../../../server/providers/crm/index.js';
import { scheduleTexts } from '../../../server/providers/crm/schedule-texts.js';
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

const fixture = (name: string): Buffer =>
  readFileSync(resolve(import.meta.dirname, '../../fixtures', name));
// The Bank of China page: as it is served (GBK), as the sample was saved
// (utf-8), and one holding only the USD and EUR rows.
const pageGbk = fixture('boc-sample-gbk.html');
const pageHtml = fixture('boc-sample.html').toString('utf8');
const partialGbk = fixture('boc-sample-partial-gbk.html');

const page = (bytes: Uint8Array): Response =>
  new Response(new Uint8Array(bytes), {
    headers: { 'content-type': 'text/html' },
  });
// The next fetch answers the page given.
const answerWith = (bytes: Uint8Array): void => {
  vi.stubGlobal('fetch', async () => page(bytes));
};
afterEach(() => vi.unstubAllGlobals());

// The history cleared between tests (the file shares a database).
const clearRates = async (): Promise<void> => {
  await database
    .query()
    .deleteFrom('crmExchangeRates')
    .where('id', 'is not', null)
    .execute();
};
// Settings saved for one test and put back after it.
const useSettings = async (
  onTestFinished: (callback: () => unknown) => void,
  patch: { baseCurrency?: string; timeZone?: string },
): Promise<void> => {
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

describe('parseBocRates', () => {
  it('reads the spot buying rate of each currency the CRM uses, per unit', () => {
    const rates = parseBocRates(pageHtml);
    // Every app currency the page quotes, and no other (the page lists many
    // the CRM does not use).
    expect(Object.keys(rates).sort()).toEqual([
      'AUD',
      'CAD',
      'EUR',
      'GBP',
      'HKD',
      'JPY',
      'SGD',
      'USD',
    ]);
    // The page quotes CNY per 100 units; the CRM keeps one unit.
    expect(rates.USD).toBeCloseTo(6.695, 6);
    expect(rates.EUR).toBeCloseTo(7.1281, 6);
    expect(rates.GBP).toBeCloseTo(8.5368, 6);
    expect(rates.JPY).toBeCloseTo(0.041289, 6);
    expect(rates.HKD).toBeCloseTo(0.8543, 6);
    expect(rates.SGD).toBeCloseTo(5.1293, 6);
    expect(rates.AUD).toBeCloseTo(4.3192, 6);
    expect(rates.CAD).toBeCloseTo(4.6342, 6);
  });

  it('ignores unknown currencies and unreadable quotes, and reads entities', () => {
    const rates = parseBocRates(`
      <table>
        <tr><th>货币名称</th><th>现汇买入价</th></tr>
        <tr><td>瑞士法郎</td><td>768.41</td></tr>
        <tr><td>美&nbsp;元</td><td>&nbsp;</td></tr>
        <tr><td>欧元</td><td> 712.81 </td></tr>
        <tr><td>英镑</td><td>-1</td></tr>
        <tr><td>日元</td><td>not a number</td></tr>
        <tr><td>美元</td><td>669&#46;5</td></tr>
      </table>`);
    expect(Object.keys(rates).sort()).toEqual(['EUR', 'USD']);
    expect(rates.EUR).toBeCloseTo(7.1281, 8);
    expect(rates.USD).toBeCloseTo(6.695, 8);
  });
});

describe('fetchBocRates', () => {
  it('fetches the page with a user agent and decodes its GBK bytes', async () => {
    const calls: { url: string; init?: RequestInit }[] = [];
    const fetcher = (async (url: string, init?: RequestInit) => {
      calls.push({ url, init });
      return page(pageGbk);
    }) as unknown as typeof fetch;
    expect(await fetchBocRates(fetcher)).toEqual(parseBocRates(pageHtml));
    expect(calls[0].url).toBe(BOC_RATES_URL);
    const headers = calls[0].init?.headers as Record<string, string>;
    expect(headers['user-agent']).toContain('NocoCRM');
    expect(calls[0].init?.signal).toBeInstanceOf(AbortSignal);
  });

  it('decodes the UTF-8 bytes the page now serves', async () => {
    const fetcher = (async () =>
      page(new TextEncoder().encode(pageHtml))) as unknown as typeof fetch;
    expect(await fetchBocRates(fetcher)).toEqual(parseBocRates(pageHtml));
  });

  it('reports an HTTP failure, a network failure and a changed page', async () => {
    const answer = (respond: () => Promise<Response>) =>
      fetchBocRates(respond as unknown as typeof fetch);
    await expect(
      answer(async () => new Response('down', { status: 503 })),
    ).rejects.toThrow(/HTTP 503/);
    await expect(
      answer(async () => {
        throw new Error('getaddrinfo ENOTFOUND www.boc.cn');
      }),
    ).rejects.toThrow(/Bank of China.*ENOTFOUND/s);
    await expect(
      answer(async () => page(new TextEncoder().encode('<html></html>'))),
    ).rejects.toThrow(/no rate/);
  });
});

describe('bocRatesToBase', () => {
  const cny = { USD: 6.695, EUR: 7.1281, JPY: 0.041289 };
  it("keeps the page's rates for a CNY base", () => {
    expect(bocRatesToBase(cny, 'CNY')).toEqual(cny);
  });
  it('crosses the rates through another base currency', () => {
    const rates = bocRatesToBase(cny, 'USD');
    expect(rates.USD).toBe(1);
    expect(rates.EUR).toBeCloseTo(7.1281 / 6.695, 10);
    expect(rates.JPY).toBeCloseTo(0.041289 / 6.695, 10);
    // The cross rate is the same whichever currency is the base.
    const inEur = bocRatesToBase(cny, 'EUR');
    expect(inEur.JPY).toBeCloseTo(rates.JPY / rates.EUR, 10);
  });
  it('refuses a base currency the page does not quote', () => {
    expect(() => bocRatesToBase(cny, 'HKD')).toThrow(/HKD/);
  });
});

describe('syncBocRates', () => {
  afterEach(clearRates);
  it("writes today's rates once and updates them on a second pass", async ({
    onTestFinished,
  }) => {
    await useSettings(onTestFinished, {
      baseCurrency: 'CNY',
      timeZone: 'Asia/Shanghai',
    });
    answerWith(pageGbk);
    const first = await syncBocRates(service);
    expect(first).toMatchObject({ created: 8, updated: 0, skipped: [] });
    expect(first.fetchedAt).toMatch(
      /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/,
    );
    // Four decimals, as the settings card shows it.
    expect(first.rates.USD).toBe(6.695);
    const day = dayIn(new Date(), 'Asia/Shanghai');
    const rows = await database
      .query()
      .selectFrom('crmExchangeRates')
      .selectAll()
      .execute();
    expect(rows).toHaveLength(8);
    for (const row of rows) {
      expect(row.source).toBe('BOC');
      expect(toText(row.effectiveAt)).toBe(`${day}T00:00:00.000Z`);
      // The daily task has no user: the system owns what it writes.
      expect(row.ownerId).toBe('system');
      expect(row.createdById).toBe('system');
      expect(row.name).toBe(`${toText(row.currency)} ${day}`);
    }
    expect(Number(rows.find((row) => row.currency === 'USD')?.rate)).toBe(
      6.695,
    );
    // The same rates go into the settings the base currency card edits,
    // keeping a currency the page did not quote.
    const saved = (await service.settings()).exchangeRates;
    expect(saved.USD).toBe(6.695);
    // The same day again: the same records updated, none added, and the
    // record keeps who created it.
    const second = await syncBocRates(service, actor('admin'));
    expect(second).toMatchObject({ created: 0, updated: 8 });
    const again = await database
      .query()
      .selectFrom('crmExchangeRates')
      .select(['id', 'ownerId'])
      .execute();
    expect(again).toHaveLength(8);
    expect(again.every((row) => row.ownerId === 'system')).toBe(true);
  });

  it('skips a currency the page does not quote', async ({ onTestFinished }) => {
    await useSettings(onTestFinished, {
      baseCurrency: 'USD',
      timeZone: 'Asia/Shanghai',
      exchangeRates: { GBP: 9.5 },
    });
    answerWith(partialGbk);
    const pass = await syncBocRates(service);
    // The base is never written: it is 1 whatever the page says.
    expect(Object.keys(pass.rates)).toEqual(['EUR']);
    expect(pass.rates.EUR).toBe(1.0647);
    const saved = (await service.settings()).exchangeRates;
    expect(saved.EUR).toBe(1.0647);
    // A currency the page did not quote keeps its saved rate.
    expect(saved.GBP).toBe(9.5);
    expect(pass).toMatchObject({ created: 1, updated: 0 });
    expect(pass.skipped.sort()).toEqual([
      'AUD',
      'CAD',
      'GBP',
      'HKD',
      'JPY',
      'SGD',
    ]);
    expect(
      (
        await database
          .query()
          .selectFrom('crmExchangeRates')
          .select('currency')
          .execute()
      ).map((row) => row.currency),
    ).toEqual(['EUR']);
  });

  it('skips every currency when the base currency is not quoted', async ({
    onTestFinished,
  }) => {
    await useSettings(onTestFinished, {
      baseCurrency: 'JPY',
      timeZone: 'Asia/Shanghai',
    });
    answerWith(partialGbk);
    const pass = await syncBocRates(service);
    expect(pass).toMatchObject({ created: 0, updated: 0, rates: {} });
    expect(pass.skipped.sort()).toEqual([
      'AUD',
      'CAD',
      'EUR',
      'GBP',
      'HKD',
      'SGD',
      'USD',
    ]);
    expect(
      await database
        .query()
        .selectFrom('crmExchangeRates')
        .select('id')
        .execute(),
    ).toHaveLength(0);
  });

  it('refuses an actor who does not manage the settings', async () => {
    await expect(syncBocRates(service, actor('rep'))).rejects.toMatchObject({
      code: 'forbidden',
      status: 403,
    });
  });
});

describe('the exchange rate schedule', () => {
  it("registers the daily nine o'clock sync and isolates its failure", async () => {
    const registerTarget = vi.fn();
    const defineSchedule = vi.fn();
    const warn = vi.fn();
    registerExchangeRateSync(
      { registerTarget, defineSchedule } as unknown as Parameters<
        typeof registerExchangeRateSync
      >[0],
      service,
      scheduleTexts,
      'Asia/Shanghai',
      warn,
    );
    expect(defineSchedule).toHaveBeenCalledWith({
      key: 'crm.exchange-rate-sync',
      title: scheduleTexts.exchangeTitle,
      description: scheduleTexts.exchangeDescription,
      schedule: { cron: '0 9 * * *', timezone: 'Asia/Shanghai' },
      target: { type: 'app.crm-exchange-rate-sync', config: {} },
    });
    const target = registerTarget.mock.calls[0][0] as {
      type: string;
      start: () => Promise<{ state: string; reason?: string }>;
    };
    expect(target.type).toBe('app.crm-exchange-rate-sync');
    // The bank unreachable: a warning and a failed pass, not a throw.
    vi.stubGlobal('fetch', async () => {
      throw new Error('offline');
    });
    await expect(target.start()).resolves.toMatchObject({ state: 'failed' });
    expect(warn).toHaveBeenCalledTimes(1);
  });
});

describe('POST /systemSettings/exchangeRates/refresh', () => {
  const path = '/systemSettings/exchangeRates/refresh';
  afterEach(clearRates);
  it('fetches and saves the rates for a settings manager', async ({
    onTestFinished,
  }) => {
    await useSettings(onTestFinished, {
      baseCurrency: 'CNY',
      timeZone: 'Asia/Shanghai',
    });
    answerWith(pageGbk);
    const response = await request(path, 'admin', 'POST');
    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      data: {
        fetchedAt: string;
        created: number;
        updated: number;
        skipped: string[];
        rates: Record<string, number>;
      };
    };
    expect(body.data).toMatchObject({ created: 8, updated: 0, skipped: [] });
    expect(body.data.fetchedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(body.data.rates.USD).toBe(6.695);
    const rows = await database
      .query()
      .selectFrom('crmExchangeRates')
      .select(['ownerId', 'source'])
      .execute();
    expect(rows).toHaveLength(8);
    // The person who asked owns what was written.
    expect(
      rows.every((row) => row.ownerId === 'admin' && row.source === 'BOC'),
    ).toBe(true);
  });

  it('refuses a seller and an anonymous request', async () => {
    expect((await request(path, 'rep', 'POST')).status).toBe(403);
    expect((await request(path, undefined, 'POST')).status).toBe(401);
  });

  it("answers 502 when the bank's page cannot be fetched", async () => {
    vi.stubGlobal('fetch', async () => {
      throw new Error('getaddrinfo ENOTFOUND www.boc.cn');
    });
    const response = await request(path, 'admin', 'POST');
    expect(response.status).toBe(502);
    expect(await response.json()).toMatchObject({
      error: {
        code: 502,
        status: 'UNAVAILABLE',
        reason: 'EXCHANGE_RATES_UNAVAILABLE',
        domain: 'crm',
      },
    });
  });
});
