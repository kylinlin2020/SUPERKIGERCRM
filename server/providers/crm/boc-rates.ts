import { randomUUID } from 'node:crypto';
import { requireCapability, type Actor } from './authorization.js';
import { CrmError, MAX_EXCHANGE_RATE, currencies, toText } from './schema.js';
import type { CrmService } from './service.js';
import { dayIn } from './zone-time.js';
import { upsertCrmSetting } from './upsert-setting.js';

// The Bank of China's foreign exchange quotations
// (https://www.boc.cn/sourcedb/whpj/), read into the exchange rate history:
// the page quotes each foreign currency in CNY per 100 units, the second
// column being its spot buying rate, and the CRM keeps the rate of one unit
// against its base currency (schema.ts, exchangeRates).
//
// The page declares utf-8 but is served in GBK/GB2312, so it is decoded as
// GB18030, which reads both. Its table is one row per currency, the name in
// the first cell and the buying rate in the second; an empty buying rate
// means the bank quotes none for that currency that day.

export const BOC_RATES_URL = 'https://www.boc.cn/sourcedb/whpj/';
// The page is small; a fetch that takes longer is a network problem, not a
// slow page, and the scheduler pass should end rather than hang.
export const BOC_RATES_TIMEOUT_MS = 20_000;
export const BOC_SOURCE = 'BOC';

// The currencies of the application in the page's words. Currencies the page
// lists that the CRM does not use (the Swiss franc, the rouble, ...) are
// ignored.
const BOC_CURRENCY_NAMES: Record<string, string> = {
  美元: 'USD',
  欧元: 'EUR',
  英镑: 'GBP',
  日元: 'JPY',
  港币: 'HKD',
  新加坡元: 'SGD',
  澳大利亚元: 'AUD',
  加拿大元: 'CAD',
};

// `&nbsp;` and the other entities a cell may hold, as text.
const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
};
function decodeEntities(value: string): string {
  return value.replace(
    /&(?:#x([0-9a-f]+)|#(\d+)|([a-z]+));/gi,
    (
      match,
      hex: string | undefined,
      decimal: string | undefined,
      name: string | undefined,
    ) => {
      if (hex !== undefined) return codePoint(parseInt(hex, 16), match);
      if (decimal !== undefined) return codePoint(Number(decimal), match);
      return ENTITIES[(name ?? '').toLowerCase()] ?? match;
    },
  );
}
function codePoint(value: number, fallback: string): string {
  return Number.isFinite(value) && value > 0 && value <= 0x10ffff
    ? String.fromCodePoint(value)
    : fallback;
}
// A cell's text: its markup removed, its entities read, its whitespace one
// space.
function cellText(html: string): string {
  return decodeEntities(html.replace(/<[^>]*>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
}

// The rate of one unit of each currency the CRM uses, in CNY, from the page's
// HTML: the spot buying rate (the second cell) divided by 100. A row with no
// buying rate, a negative or unreadable one, or a currency the CRM does not
// use is left out.
export function parseBocRates(html: string): Record<string, number> {
  const rates: Record<string, number> = {};
  for (const row of html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)) {
    const cells = [...row[1].matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)].map(
      (cell) => cellText(cell[1]),
    );
    if (cells.length < 2) continue;
    const currency = BOC_CURRENCY_NAMES[cells[0].replace(/\s+/g, '')];
    if (!currency || !currencies.includes(currency)) continue;
    const perHundred = Number(cells[1].replace(/[,\s]/g, ''));
    if (!Number.isFinite(perHundred) || perHundred <= 0) continue;
    rates[currency] = perHundred / 100;
  }
  return rates;
}

// The page fetched and decoded, or a readable error: the caller (the daily
// task, the settings' refresh) reports it rather than trying again.
export async function fetchBocRates(
  fetcher: typeof fetch = fetch,
): Promise<Record<string, number>> {
  let response: Response;
  try {
    response = await fetcher(BOC_RATES_URL, {
      headers: {
        accept: 'text/html,application/xhtml+xml',
        'user-agent':
          'Mozilla/5.0 (compatible; NocoCRM; +https://www.nocobase.com/)',
      },
      signal: AbortSignal.timeout(BOC_RATES_TIMEOUT_MS),
    });
  } catch (error) {
    throw new Error(
      `Could not fetch the Bank of China exchange rates from ${BOC_RATES_URL}: ${errorText(error)}`,
      { cause: error },
    );
  }
  if (!response.ok)
    throw new Error(
      `The Bank of China exchange rate page answered HTTP ${response.status}.`,
    );
  // The page has been served as both UTF-8 and GBK over time (its meta tag
  // is not reliable), so read the bytes both ways and keep the reading that
  // yields the most rates: the right decoding is the one that parses.
  const bytes = new Uint8Array(await response.arrayBuffer());
  let rates: Record<string, number> = {};
  for (const encoding of ['utf-8', 'gb18030']) {
    const parsed = parseBocRates(new TextDecoder(encoding).decode(bytes));
    if (Object.keys(parsed).length > Object.keys(rates).length) rates = parsed;
  }
  if (!Object.keys(rates).length)
    throw new Error(
      'The Bank of China exchange rate page held no rate the CRM uses: the page may have changed.',
    );
  return rates;
}
function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

// The rates against the CRM's base currency, from the CNY per unit rates:
// one unit of a currency is worth cnyPerUnit(currency) / cnyPerUnit(base) of
// the base. A base of CNY needs no quote of its own, being the page's own
// measure; any other base must be quoted, or nothing converts.
export function bocRatesToBase(
  cnyPerUnit: Record<string, number>,
  baseCurrency: string,
): Record<string, number> {
  if (baseCurrency === 'CNY') return { ...cnyPerUnit };
  const base = cnyPerUnit[baseCurrency];
  if (!Number.isFinite(base) || base <= 0)
    throw new Error(
      `The Bank of China page quotes no rate for the base currency ${baseCurrency}.`,
    );
  const rates: Record<string, number> = {};
  for (const [currency, value] of Object.entries(cnyPerUnit)) {
    if (!Number.isFinite(value) || value <= 0) continue;
    const rate = value / base;
    if (rate > 0 && rate <= MAX_EXCHANGE_RATE) rates[currency] = rate;
  }
  return rates;
}

export interface BocSyncResult {
  // When the page was fetched, as an instant.
  fetchedAt: string;
  // The currencies added to the history, and those whose record of the day
  // was updated.
  created: number;
  updated: number;
  // The currencies left without a rate: the bank quoted none for it, or
  // none for the base currency.
  skipped: string[];
  // What was saved, by currency, against the base currency.
  rates: Record<string, number>;
}

// Today's rates from the Bank of China written into the exchange rate
// history, one record per currency and day with source BOC: a record of the
// day is updated, none is created again, so the pass may run as often as it
// is asked. `actor` is whoever asked from the settings, who must manage
// them and owns what is written; the daily task has no user and writes as
// the system.
export async function syncBocRates(
  service: CrmService,
  actor?: Actor,
): Promise<BocSyncResult> {
  if (actor) await requireCapability(actor, 'manage', 'settings');
  const settings = await service.settings();
  let cnyPerUnit: Record<string, number>;
  try {
    cnyPerUnit = await fetchBocRates();
  } catch (error) {
    throw new CrmError(
      'exchangeRatesUnavailable',
      502,
      undefined,
      errorText(error),
    );
  }
  const fetchedAt = new Date().toISOString();
  let converted: Record<string, number>;
  try {
    converted = bocRatesToBase(cnyPerUnit, settings.baseCurrency);
  } catch {
    // The base currency is not quoted: nothing can be expressed in it.
    converted = {};
  }
  const base = settings.baseCurrency;
  // Four decimals: enough for a low-valued currency (JPY is about 0.047
  // against CNY) while still a rate a person reads.
  const roundRate = (rate: number): number =>
    Math.round((rate + Number.EPSILON) * 10000) / 10000;
  const rates = Object.fromEntries(
    Object.entries(converted)
      .filter(
        ([currency, rate]) =>
          currency !== base &&
          Number.isFinite(rate) &&
          rate > 0 &&
          rate <= MAX_EXCHANGE_RATE,
      )
      .map(([currency, rate]) => [currency, roundRate(rate)]),
  );
  // CNY is the page's own measure, never quoted and never missing; the base
  // is 1 whatever the page says.
  const skipped = currencies.filter(
    (currency) =>
      currency !== base && currency !== 'CNY' && rates[currency] === undefined,
  );
  const day = dayIn(new Date(), settings.timeZone);
  const effectiveAt = `${day}T00:00:00.000Z`;
  const ownerId = actor?.id ?? 'system';
  const query = service.database.query();
  const currenciesToWrite = Object.keys(rates);
  const rows = currenciesToWrite.length
    ? await query
        .selectFrom('crmExchangeRates')
        .select(['id', 'currency', 'effectiveAt'])
        .where('source', '=', BOC_SOURCE)
        .where('currency', 'in', currenciesToWrite)
        .execute()
    : [];
  // The records already holding today's rate of a currency, by currency.
  const existing = new Map<string, string[]>();
  for (const row of rows) {
    // A date is kept at midnight UTC, so its UTC day is the day it was
    // given.
    if (toText(row.effectiveAt).slice(0, 10) !== day) continue;
    const currency = toText(row.currency);
    existing.set(currency, [...(existing.get(currency) ?? []), toText(row.id)]);
  }
  let created = 0;
  let updated = 0;
  if (currenciesToWrite.length)
    await service.database.transaction(async ({ query: tx }) => {
      for (const [currency, rate] of Object.entries(rates)) {
        const at = new Date().toISOString();
        const name = `${currency} ${day}`;
        const ids = existing.get(currency) ?? [];
        if (ids.length) {
          await tx
            .updateTable('crmExchangeRates')
            .set({ name, rate, updatedAt: at })
            .where('id', 'in', ids)
            .execute();
          updated += 1;
          continue;
        }
        await tx
          .insertInto('crmExchangeRates')
          .values({
            id: randomUUID(),
            name,
            ownerId,
            createdById: ownerId,
            createdAt: at,
            updatedAt: at,
            currency,
            rate,
            effectiveAt,
            source: BOC_SOURCE,
            note: null,
          })
          .execute();
        created += 1;
      }
    });
  // The same rates into the settings the base currency card edits, so a sync
  // fills its boxes too: a currency the page did not quote keeps what was
  // saved for it.
  if (currenciesToWrite.length)
    await upsertCrmSetting(service.database, 'business', (current) => {
      // The repository hands the value back as stored: a JSON string here,
      // as it is written to the json column.
      let stored: unknown = current;
      if (typeof stored === 'string') {
        try {
          stored = JSON.parse(stored);
        } catch {
          stored = {};
        }
      }
      const value =
        stored && typeof stored === 'object' && !Array.isArray(stored)
          ? (stored as Record<string, unknown>)
          : {};
      const saved =
        value.exchangeRates &&
        typeof value.exchangeRates === 'object' &&
        !Array.isArray(value.exchangeRates)
          ? (value.exchangeRates as Record<string, unknown>)
          : {};
      return { ...value, exchangeRates: { ...saved, ...rates } };
    });
  return { fetchedAt, created, updated, skipped, rates };
}
