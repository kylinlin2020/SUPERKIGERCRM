import { describe, expect, it } from 'vitest';
import { CrmService } from '../../../server/providers/crm/service.js';
import {
  currencies,
  defaultSettings,
  documentProfileLimits,
  emptyDocumentProfile,
} from '../../../server/providers/crm/schema.js';
import {
  actor,
  authorization,
  database,
  request,
  service,
  startCrmServer,
} from '../../helpers/crm-server.js';

startCrmServer();

// The settings as the API serves them.
async function settings(): Promise<{
  baseCurrency: string;
  exchangeRates: Record<string, number>;
  documentProfile: Record<string, string>;
  options: Record<string, string[]>;
}> {
  const response = await request('/systemSettings', 'admin');
  expect(response.status).toBe(200);
  return (
    (await response.json()) as {
      data: {
        baseCurrency: string;
        exchangeRates: Record<string, number>;
        documentProfile: Record<string, string>;
        options: Record<string, string[]>;
      };
    }
  ).data;
}

describe('base currency and exchange rates', () => {
  it('starts with the base currency of the application language and no rates', async () => {
    const defaults = (defaultLocale?: string) =>
      new CrmService(
        database,
        authorization,
        undefined,
        defaultLocale ? { defaultLocale } : {},
      ).defaults;
    expect(defaults('zh-CN').baseCurrency).toBe('CNY');
    expect(defaults('ja-JP').baseCurrency).toBe('JPY');
    expect(defaults('de-DE').baseCurrency).toBe('EUR');
    expect(defaults('en-US').baseCurrency).toBe('USD');
    expect(defaults().baseCurrency).toBe('USD');
    // The currency of a new opportunity keeps its own language default.
    expect(defaults('zh-CN').currency).toBe('CNY');
    expect(defaults('zh-CN').exchangeRates).toEqual({});
    // The served settings carry both fields.
    const current = await settings();
    expect(currencies).toContain(current.baseCurrency);
    expect(current.exchangeRates).toEqual({});
  });

  it('saves a base currency and its exchange rates, refusing invalid ones', async ({
    onTestFinished,
  }) => {
    const before = await service.settings();
    onTestFinished(async () => {
      await service.saveSettings(actor('admin'), {
        baseCurrency: before.baseCurrency,
        exchangeRates: before.exchangeRates,
      });
    });
    const saved = await request('/systemSettings', 'admin', 'PUT', {
      baseCurrency: 'CNY',
      exchangeRates: { USD: 7.2, EUR: 7.8 },
    });
    expect(saved.status).toBe(200);
    expect(((await saved.json()) as { data: unknown }).data).toMatchObject({
      baseCurrency: 'CNY',
      exchangeRates: { USD: 7.2, EUR: 7.8 },
    });
    expect(await settings()).toMatchObject({
      baseCurrency: 'CNY',
      exchangeRates: { USD: 7.2, EUR: 7.8 },
    });
    const refused = async (body: unknown) => {
      const response = await request('/systemSettings', 'admin', 'PUT', body);
      expect(response.status).toBe(400);
      expect(await response.json()).toMatchObject({
        error: { reason: 'INVALID_INPUT' },
      });
    };
    // A base currency the CRM does not offer.
    await refused({ baseCurrency: 'XXX' });
    // Rates of currencies it does not offer, and values that are not a
    // positive finite number within the bound.
    await refused({ exchangeRates: { XXX: 1 } });
    await refused({ exchangeRates: { USD: 0 } });
    await refused({ exchangeRates: { USD: -1 } });
    await refused({ exchangeRates: { USD: 1e10 } });
    await refused({ exchangeRates: { USD: '1' } });
    await refused({ exchangeRates: [1] });
    // The service refuses what JSON cannot carry, too.
    await expect(
      service.saveSettings(actor('admin'), {
        exchangeRates: { USD: Number.NaN },
      }),
    ).rejects.toMatchObject({ code: 'invalidInput', field: 'exchangeRates' });
    await expect(
      service.saveSettings(actor('admin'), {
        exchangeRates: { USD: Infinity },
      }),
    ).rejects.toMatchObject({ code: 'invalidInput', field: 'exchangeRates' });
    // A refusal saves nothing.
    expect(await settings()).toMatchObject({
      baseCurrency: 'CNY',
      exchangeRates: { USD: 7.2, EUR: 7.8 },
    });
  });

  it('normalizes the exchange rates against the base currency', async ({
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
      exchangeRates: { USD: 7.2, EUR: 7.8 },
    });
    expect(await service.exchangeRates()).toEqual({
      USD: 7.2,
      EUR: 7.8,
      CNY: 1,
    });
    // A stored rate for the base currency is ignored: it is always 1.
    await service.saveSettings(actor('admin'), {
      exchangeRates: { CNY: 5 },
    });
    expect(await service.exchangeRates()).toEqual({ CNY: 1 });
    // A stored table is read defensively: currencies the CRM does not offer,
    // and rates that are not positive numbers, are dropped.
    const read = service.businessSettings({
      baseCurrency: 'XXX',
      exchangeRates: { USD: -1, EUR: 2, XXX: 3 },
    });
    expect(read.baseCurrency).toBe(service.defaults.baseCurrency);
    expect(read.exchangeRates).toEqual({ EUR: 2 });
  });

  it('converts an amount to the base currency at its rate', async ({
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
      exchangeRates: { USD: 7.2 },
    });
    expect(await service.toBaseCurrency(10, 'USD')).toBeCloseTo(72);
    // Already in the base currency: no rate needed.
    expect(await service.toBaseCurrency(10, 'CNY')).toBe(10);
    // No rate for it.
    expect(await service.toBaseCurrency(10, 'EUR')).toBeNull();
  });

  it('still refuses unknown settings and drops the option lists', async () => {
    const unknown = await request('/systemSettings', 'admin', 'PUT', {
      exchangeRate: { USD: 7.2 },
    });
    expect(unknown.status).toBe(400);
    await expect(
      service.saveSettings(actor('admin'), { exchangeRate: {} }),
    ).rejects.toMatchObject({ code: 'invalidInput', field: 'exchangeRate' });
    const saved = await service.saveSettings(actor('admin'), {
      options: { currency: ['CHF'] },
    });
    expect(saved.options).toEqual(defaultSettings.options);
  });
});

describe('document profile', () => {
  it('starts with an empty seller and bank profile', async () => {
    expect(
      new CrmService(database, authorization).defaults.documentProfile,
    ).toEqual(emptyDocumentProfile);
    expect((await settings()).documentProfile).toEqual(emptyDocumentProfile);
  });

  it('saves the profile, whole or in part, up to each limit', async ({
    onTestFinished,
  }) => {
    const before = (await service.settings()).documentProfile;
    onTestFinished(async () => {
      await service.saveSettings(actor('admin'), { documentProfile: before });
    });
    const profile = {
      companyName: 'Ningbo <Trade> Co',
      companyAddress: '1 Harbour Road\nNingbo',
      companyPhone: '+86 574 1234 5678',
      companyEmail: 'documents@example.com',
      bankName: 'Bank of China',
      bankAccountName: 'Ningbo Trade Co',
      bankAccountNumber: '6222 0000 0000 0000',
      bankSwift: 'BKCHCNBJ',
    };
    const saved = await request('/systemSettings', 'admin', 'PUT', {
      documentProfile: profile,
    });
    expect(saved.status).toBe(200);
    expect(
      ((await saved.json()) as { data: { documentProfile: unknown } }).data
        .documentProfile,
    ).toEqual(profile);
    expect((await service.settings()).documentProfile).toEqual(profile);
    // A save may send one field; the others keep their values.
    const partial = await service.saveSettings(actor('admin'), {
      documentProfile: { companyPhone: '123' },
    });
    expect(partial.documentProfile).toEqual({
      ...profile,
      companyPhone: '123',
    });
    // Every field takes exactly its limit.
    for (const [key, max] of Object.entries(documentProfileLimits)) {
      const atLimit = await service.saveSettings(actor('admin'), {
        documentProfile: { [key]: 'x'.repeat(max) },
      });
      expect(
        (atLimit.documentProfile as Record<string, string>)[key],
      ).toHaveLength(max);
    }
  });

  it('refuses a profile that is not an object of known string fields', async ({
    onTestFinished,
  }) => {
    const before = (await service.settings()).documentProfile;
    onTestFinished(async () => {
      await service.saveSettings(actor('admin'), { documentProfile: before });
    });
    const refused = async (body: unknown) => {
      const response = await request('/systemSettings', 'admin', 'PUT', body);
      expect(response.status).toBe(400);
      expect(await response.json()).toMatchObject({
        error: { reason: 'INVALID_INPUT' },
      });
    };
    await refused({ documentProfile: 'a company' });
    await refused({ documentProfile: [] });
    await refused({ documentProfile: null });
    await refused({ documentProfile: { companyName: 1 } });
    await refused({ documentProfile: { companyName: null } });
    // An unknown sub-key is refused, as an unknown setting is.
    await refused({ documentProfile: { fax: '123' } });
    for (const [key, max] of Object.entries(documentProfileLimits))
      await refused({ documentProfile: { [key]: 'x'.repeat(max + 1) } });
    // The service refuses them too, without the route's schema.
    for (const value of [null, 'a company', []])
      await expect(
        service.saveSettings(actor('admin'), { documentProfile: value }),
      ).rejects.toMatchObject({
        code: 'invalidInput',
        field: 'documentProfile',
      });
    await expect(
      service.saveSettings(actor('admin'), {
        documentProfile: { bankSwift: 12 },
      }),
    ).rejects.toMatchObject({ code: 'invalidInput', field: 'documentProfile' });
    await expect(
      service.saveSettings(actor('admin'), {
        documentProfile: { unknown: 'x' },
      }),
    ).rejects.toMatchObject({ code: 'invalidInput', field: 'documentProfile' });
    // A refusal saves nothing.
    expect((await service.settings()).documentProfile).toEqual(before);
  });

  it('reads a stored profile leniently', () => {
    const read = service.businessSettings({
      documentProfile: {
        companyName: 42,
        companyAddress: 'A street',
        bankSwift: 'x'.repeat(51),
        fax: 'ignored',
      },
    });
    expect(read.documentProfile).toEqual({
      ...emptyDocumentProfile,
      companyAddress: 'A street',
    });
    // What is not an object is the default.
    for (const stored of ['nope', [], 7, null])
      expect(
        service.businessSettings({ documentProfile: stored }).documentProfile,
      ).toEqual(emptyDocumentProfile);
  });
});
