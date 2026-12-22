import type { ApiCall } from '@nocobase/app-testing/client';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  EntityDefinition,
  Metadata,
} from '../../client/components/crm/api.js';
import {
  defaultSettings,
  definitions,
} from '../../server/providers/crm/schema.js';
import { crmText, renderCrm } from '../helpers/crm-client.js';

const { text } = await crmText();

// The settings page's in-app notification switches: each kind of message
// the CRM sends, on by default, saved by the reminders card's own Save with
// that card's settings alone; and the business guidance page, the shipped
// guidance until an administrator writes over it.

// The application's languages, outside the application's root here.
vi.mock('@nocobase/app-plugin-i18n/client', () => ({
  useAppLocale: () => ({ locales: [], locale: 'en-US' }),
}));

// The scheduler, as the lead pool's recall task follows its setting
// through it: whoever manages the settings may manage the schedules here.
let recallEnabled = true;
// The document header and bank details the sales documents print with,
// kept in the settings as one object.
interface DocumentProfile {
  companyName: string;
  companyAddress: string;
  companyPhone: string;
  companyEmail: string;
  bankName: string;
  bankAccountName: string;
  bankAccountNumber: string;
  bankSwift: string;
}
const emptyProfile = (): DocumentProfile => ({
  companyName: '',
  companyAddress: '',
  companyPhone: '',
  companyEmail: '',
  bankName: '',
  bankAccountName: '',
  bankAccountNumber: '',
  bankSwift: '',
});
// The exchange rates' definition is the test's own, so nothing depends on
// the server's exchange-rates schema being merged.
const exchangeRateDefinition: EntityDefinition = {
  table: 'crmExchangeRates',
  statuses: [],
  columns: ['name', 'currency', 'rate', 'effectiveAt', 'source'],
  fields: [
    { key: 'name', type: 'text' },
    { key: 'currency', type: 'select', options: ['USD', 'EUR', 'CNY'] },
    { key: 'rate', type: 'number' },
    { key: 'effectiveAt', type: 'date' },
    { key: 'source', type: 'text' },
    { key: 'note', type: 'textarea' },
  ],
};
// The rate history the server answers with, newest kept first by the page.
interface ExchangeRateRow {
  id: string;
  currency: string;
  rate: number;
  effectiveAt: string;
  source?: string;
  note?: string;
}
let exchangeHistory: ExchangeRateRow[] = [];
// What POST systemSettings/exchangeRates/refresh answers: the summary below
// unless a test holds it pending or fails it.
const syncedAnswer = (): unknown => ({
  data: {
    fetchedAt: '2026-12-20T01:00:00.000Z',
    created: 1,
    updated: 2,
    skipped: ['EUR'],
    rates: { USD: 7.25, CNY: 1 },
  },
});
let syncAnswer: () => unknown = syncedAnswer;
// The settings the server answers with: the CRM's as shipped, unless a test
// changes what it is about before rendering.
let settingsData: typeof defaultSettings & {
  documentProfile?: DocumentProfile;
} = { ...defaultSettings };
// The CRM's settings as shipped, and the scheduler's recall task; every
// write is taken.
const api = vi.fn((call: ApiCall): unknown => {
  if (call.method === 'GET' && call.path === 'systemSettings')
    return { data: settingsData };
  if (call.method === 'GET' && call.path === 'scheduler/schedules')
    return {
      data: [
        { id: 's-recall', key: 'crm.lead-pool-recall', enabled: recallEnabled },
      ],
      meta: { total: 1 },
    };
  if (call.method === 'GET' && call.path === 'exchangeRates')
    return {
      data: exchangeHistory,
      meta: { total: exchangeHistory.length, page: 1, pageSize: 50 },
    };
  if (
    call.method === 'POST' &&
    call.path === 'systemSettings/exchangeRates/refresh'
  )
    return syncAnswer();
  if (call.method === 'POST' && call.path === 'exchangeRates') {
    const row = {
      id: `rate-${String(exchangeHistory.length + 1)}`,
      ...(call.json as Omit<ExchangeRateRow, 'id'>),
    };
    exchangeHistory = [row, ...exchangeHistory];
    return { data: row };
  }
  if (call.method === 'DELETE' && call.path.startsWith('exchangeRates/')) {
    const id = call.path.slice('exchangeRates/'.length);
    exchangeHistory = exchangeHistory.filter((row) => row.id !== id);
    return { data: {} };
  }
  if (call.method !== 'GET') return { data: {} };
  return undefined;
});
const options = {
  api,
  metadata: {
    settingsAccess: true,
    definitions: { ...definitions, exchangeRates: exchangeRateDefinition },
    permissions: {
      exchangeRates: {
        read: { fields: '*' },
        create: { fields: '*' },
        update: { fields: '*' },
        delete: true,
      },
    },
  } as unknown as Partial<Metadata>,
  grants: [
    {
      resource: { type: 'settings', id: 'scheduler.schedules' },
      actions: ['manage'],
    },
  ],
};
const posts = () =>
  api.mock.calls
    .map(([call]) => call)
    .filter((call) => call.method === 'POST')
    .map((call) => call.path);
// The settings saved, in order.
const saves = () =>
  api.mock.calls
    .map(([call]) => call)
    .filter((call) => call.method === 'PUT' && call.path === 'systemSettings')
    .map((call) => call.json as Record<string, unknown>);
// The exchange card of the settings page.
const exchangeCard = async (): Promise<HTMLElement> =>
  (await screen.findByText(text('exchangeRates.title'))).closest(
    '#settings-exchange',
  ) as HTMLElement;
// The exchange rate history card of the settings page.
const historyCard = async (): Promise<HTMLElement> =>
  (await screen.findByText(text('exchangeRates.history.title'))).closest(
    '#settings-exchange-history',
  ) as HTMLElement;
// The rates sent, in order.
const ratePosts = () =>
  api.mock.calls
    .map(([call]) => call)
    .filter((call) => call.method === 'POST' && call.path === 'exchangeRates')
    .map((call) => call.json as Record<string, unknown>);
// The sync requests sent, in order.
const syncPosts = () =>
  api.mock.calls
    .map(([call]) => call)
    .filter(
      (call) =>
        call.method === 'POST' &&
        call.path === 'systemSettings/exchangeRates/refresh',
    );
// The rates deleted, by path.
const rateDeletes = () =>
  api.mock.calls
    .map(([call]) => call)
    .filter(
      (call) =>
        call.method === 'DELETE' && call.path.startsWith('exchangeRates/'),
    )
    .map((call) => call.path);
// A day as the date fields are sent, yyyy-MM-dd.
const dayText = (day: Date): string =>
  `${String(day.getFullYear())}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`;
// The document header and bank details card of the settings page.
const profileCard = async (): Promise<HTMLElement> =>
  (await screen.findByText(text('documentProfile.title'))).closest(
    '#settings-document-profile',
  ) as HTMLElement;

beforeEach(() => {
  recallEnabled = true;
  settingsData = { ...defaultSettings };
  exchangeHistory = [];
  syncAnswer = syncedAnswer;
  api.mockClear();
});

const { default: SettingsPage } =
  await import('../../client/pages/crm-settings.js');
const { default: GuidancePage } =
  await import('../../client/pages/crm-guidance.js');

describe('the settings page', () => {
  it("switches a kind of in-app message off and saves it with the reminders card's settings", async () => {
    const user = userEvent.setup();
    await renderCrm(<SettingsPage />, {
      ...options,
      route: '/settings/general',
    });
    const approvals = await screen.findByRole('switch', {
      name: text('notifications.notifyApprovals'),
    });
    for (const name of [
      text('notifications.notifyApprovals'),
      text('notifications.notifyRecordChanges'),
      text('notifications.notifyTaskReminders'),
    ])
      expect(
        screen.getByRole('switch', { name }).getAttribute('aria-checked'),
      ).toBe('true');
    const card = document.getElementById('settings-reminders') as HTMLElement;
    const save = within(card).getByRole('button', { name: text('save') });
    // Nothing to save until something on the card changes.
    expect(save).toHaveProperty('disabled', true);
    await user.click(approvals);
    expect(approvals.getAttribute('aria-checked')).toBe('false');
    await user.click(save);
    await waitFor(() =>
      expect(saves()).toEqual([
        expect.objectContaining({
          notifyApprovals: false,
          notifyRecordChanges: true,
          notifyTaskReminders: true,
        }),
      ]),
    );
    // The business card's settings are its own Save's.
    expect(saves().at(-1)).not.toHaveProperty('currency');
  });

  it('shows the base currency and a rate for every other currency, the base fixed at 1', async () => {
    settingsData = {
      ...defaultSettings,
      baseCurrency: 'CNY',
      exchangeRates: { USD: 7.2 },
    };
    await renderCrm(<SettingsPage />, {
      ...options,
      route: '/settings/general',
    });
    const card = await exchangeCard();
    expect(
      within(card).getByRole('combobox', {
        name: text('fields.baseCurrency'),
      }),
    ).toHaveTextContent('CNY');
    // The base currency's own rate is 1, shown but not editable.
    const base = within(card).getByRole('spinbutton', {
      name: text('exchangeRates.rate', { currency: 'CNY', base: 'CNY' }),
    });
    expect(base).toHaveProperty('value', '1');
    expect(base).toHaveProperty('disabled', true);
    // A saved rate fills its field; the others start empty.
    expect(
      within(card).getByRole('spinbutton', {
        name: text('exchangeRates.rate', { currency: 'USD', base: 'CNY' }),
      }),
    ).toHaveProperty('value', '7.2');
    expect(
      within(card).getByRole('spinbutton', {
        name: text('exchangeRates.rate', { currency: 'EUR', base: 'CNY' }),
      }),
    ).toHaveProperty('value', '');
  });

  it('saves the base currency and the exchange rates together', async () => {
    const user = userEvent.setup();
    await renderCrm(<SettingsPage />, {
      ...options,
      route: '/settings/general',
    });
    const card = await exchangeCard();
    await user.click(
      within(card).getByRole('combobox', {
        name: text('fields.baseCurrency'),
      }),
    );
    await user.click(await screen.findByRole('option', { name: 'CNY' }));
    await user.type(
      within(card).getByRole('spinbutton', {
        name: text('exchangeRates.rate', { currency: 'USD', base: 'CNY' }),
      }),
      '7.2',
    );
    await user.click(within(card).getByRole('button', { name: text('save') }));
    await waitFor(() =>
      expect(saves().at(-1)).toEqual({
        baseCurrency: 'CNY',
        exchangeRates: { USD: 7.2 },
      }),
    );
    // Saved: the card has nothing left to send.
    await waitFor(() =>
      expect(
        within(card).getByRole('button', { name: text('save') }),
      ).toHaveProperty('disabled', true),
    );
  });

  it('does not submit a rate that is not a positive number', async () => {
    const user = userEvent.setup();
    await renderCrm(<SettingsPage />, {
      ...options,
      route: '/settings/general',
    });
    const card = await exchangeCard();
    await user.type(
      within(card).getByRole('spinbutton', {
        name: text('exchangeRates.rate', { currency: 'EUR', base: 'USD' }),
      }),
      '0',
    );
    expect(within(card).getByText(text('exchangeRates.invalid'))).toBeTruthy();
    const save = within(card).getByRole('button', { name: text('save') });
    expect(save).toHaveProperty('disabled', true);
    await user.click(save);
    expect(saves()).toEqual([]);
  });

  it('lists the exchange rate history newest first', async () => {
    exchangeHistory = [
      {
        id: 'rate-old',
        currency: 'USD',
        rate: 7.1,
        effectiveAt: '2026-01-05',
        source: 'Bank',
      },
      {
        id: 'rate-new',
        currency: 'USD',
        rate: 7.3,
        effectiveAt: '2026-12-01',
        source: 'Reuters',
      },
      {
        id: 'rate-mid',
        currency: 'EUR',
        rate: 7.9,
        effectiveAt: '2026-06-10',
      },
    ];
    await renderCrm(<SettingsPage />, {
      ...options,
      route: '/settings/general',
    });
    const card = await historyCard();
    const rows = within(card).getAllByRole('listitem');
    expect(rows).toHaveLength(3);
    // The newest effective date first, whatever order the server sent.
    expect(rows[0]).toHaveTextContent('USD');
    expect(rows[0]).toHaveTextContent('7.3');
    expect(rows[0]).toHaveTextContent('2026-12-01');
    expect(rows[0]).toHaveTextContent('Reuters');
    expect(rows[1]).toHaveTextContent('2026-06-10');
    expect(rows[2]).toHaveTextContent('2026-01-05');
  });

  it('adds a rate from the history form and reads the list again', async () => {
    const user = userEvent.setup();
    await renderCrm(<SettingsPage />, {
      ...options,
      route: '/settings/general',
    });
    const card = await historyCard();
    await user.click(
      within(card).getByRole('combobox', { name: text('fields.currency') }),
    );
    await user.click(await screen.findByRole('option', { name: 'USD' }));
    await user.type(
      within(card).getByRole('spinbutton', {
        name: text('exchangeRates.history.rate'),
      }),
      '7.2',
    );
    await user.type(
      within(card).getByRole('textbox', {
        name: text('exchangeRates.history.source'),
      }),
      'Reuters',
    );
    await user.type(
      within(card).getByRole('textbox', {
        name: text('exchangeRates.history.note'),
      }),
      'Year end',
    );
    await user.click(
      within(card).getByRole('button', {
        name: text('exchangeRates.history.add'),
      }),
    );
    await waitFor(() => expect(ratePosts()).toHaveLength(1));
    // Today until another day is picked.
    const day = dayText(new Date());
    expect(ratePosts()[0]).toMatchObject({
      name: `USD ${day}`,
      currency: 'USD',
      rate: 7.2,
      effectiveAt: day,
      source: 'Reuters',
      note: 'Year end',
    });
    // The list was read again: the saved rate is shown.
    await waitFor(() => expect(within(card).getByText('7.2')).toBeTruthy());
  });

  it('asks for a currency and a positive rate before sending', async () => {
    const user = userEvent.setup();
    await renderCrm(<SettingsPage />, {
      ...options,
      route: '/settings/general',
    });
    const card = await historyCard();
    await user.click(
      within(card).getByRole('button', {
        name: text('exchangeRates.history.add'),
      }),
    );
    expect(within(card).getByText(text('requiredField'))).toBeTruthy();
    expect(within(card).getByText(text('exchangeRates.invalid'))).toBeTruthy();
    expect(ratePosts()).toEqual([]);
  });

  it('deletes a rate after confirming and reads the list again', async () => {
    exchangeHistory = [
      {
        id: 'rate-9',
        currency: 'EUR',
        rate: 7.9,
        effectiveAt: '2026-06-10',
      },
    ];
    const user = userEvent.setup();
    await renderCrm(<SettingsPage />, {
      ...options,
      route: '/settings/general',
    });
    const card = await historyCard();
    await user.click(
      within(card).getByRole('button', {
        name: text('exchangeRates.history.deleteOf', {
          currency: 'EUR',
          date: '2026-06-10',
        }),
      }),
    );
    const dialog = await screen.findByRole('alertdialog');
    await user.click(
      within(dialog).getByRole('button', { name: text('delete') }),
    );
    await waitFor(() =>
      expect(rateDeletes()).toEqual(['exchangeRates/rate-9']),
    );
    await waitFor(() =>
      expect(
        within(card).getByText(text('exchangeRates.history.empty')),
      ).toBeTruthy(),
    );
  });

  it('says the rates are synced from the Bank of China every morning', async () => {
    await renderCrm(<SettingsPage />, {
      ...options,
      route: '/settings/general',
    });
    const card = await historyCard();
    expect(
      within(card).getByText(text('exchangeRates.history.autoSync')),
    ).toBeTruthy();
  });

  it('syncs the rates on demand, showing the summary and reading the list again', async () => {
    const user = userEvent.setup();
    exchangeHistory = [
      {
        id: 'rate-old',
        currency: 'USD',
        rate: 7.1,
        effectiveAt: '2026-01-05',
      },
    ];
    // Held until the test lets it answer, so the button can be seen waiting.
    let release: (() => void) | undefined;
    syncAnswer = () =>
      new Promise((resolve) => {
        release = () => {
          // The rate the sync wrote, which the list shows once read again.
          exchangeHistory = [
            {
              id: 'rate-synced',
              currency: 'USD',
              rate: 7.25,
              effectiveAt: '2026-12-20',
              source: 'Bank of China',
            },
            ...exchangeHistory,
          ];
          resolve({
            data: {
              fetchedAt: '2026-12-20T01:00:00.000Z',
              created: 1,
              updated: 1,
              skipped: ['EUR'],
              rates: { USD: 7.25 },
            },
          });
        };
      });
    await renderCrm(<SettingsPage />, {
      ...options,
      route: '/settings/general',
    });
    const card = await historyCard();
    const reads = () =>
      api.mock.calls.filter(
        ([call]) =>
          call.method === 'GET' && call.path.startsWith('exchangeRates'),
      ).length;
    const before = reads();
    const button = within(card).getByRole('button', {
      name: text('exchangeRates.history.syncNow'),
    });
    await user.click(button);
    await waitFor(() => expect(syncPosts()).toHaveLength(1));
    // In flight: disabled, and saying it is syncing.
    expect(button).toHaveProperty('disabled', true);
    expect(button).toHaveTextContent(text('exchangeRates.history.syncing'));
    await act(async () => {
      release?.();
    });
    await waitFor(() =>
      expect(
        within(card).getByText(
          text('exchangeRates.history.synced', { created: 1, updated: 1 }),
        ),
      ).toBeTruthy(),
    );
    expect(
      within(card).getByText(
        text('exchangeRates.history.skipped', { currencies: 'EUR' }),
      ),
    ).toBeTruthy();
    // The history was read again, the synced rate beside the old one.
    await waitFor(() => expect(reads()).toBeGreaterThan(before));
    await waitFor(() => expect(within(card).getByText('7.25')).toBeTruthy());
  });

  it('words a failed fetch of the bank rates', async () => {
    const user = userEvent.setup();
    syncAnswer = () =>
      Response.json(
        {
          error: {
            status: '502',
            reason: 'UNAVAILABLE',
            message: 'The bank did not answer.',
          },
        },
        { status: 502 },
      );
    await renderCrm(<SettingsPage />, {
      ...options,
      route: '/settings/general',
    });
    const card = await historyCard();
    await user.click(
      within(card).getByRole('button', {
        name: text('exchangeRates.history.syncNow'),
      }),
    );
    await waitFor(() =>
      expect(
        within(card).getByText(text('errors.exchangeRatesUnavailable')),
      ).toBeTruthy(),
    );
  });

  it('words a refused sync as a permission error', async () => {
    const user = userEvent.setup();
    syncAnswer = () =>
      Response.json(
        {
          error: {
            status: 'PERMISSION_DENIED',
            reason: 'FORBIDDEN',
            message: 'Not allowed.',
          },
        },
        { status: 403 },
      );
    await renderCrm(<SettingsPage />, {
      ...options,
      route: '/settings/general',
    });
    const card = await historyCard();
    await user.click(
      within(card).getByRole('button', {
        name: text('exchangeRates.history.syncNow'),
      }),
    );
    await waitFor(() =>
      expect(within(card).getByText(text('errors.forbidden'))).toBeTruthy(),
    );
  });

  it('offers no sync without the settings permission', async () => {
    await renderCrm(<SettingsPage />, {
      ...options,
      metadata: { ...options.metadata, settingsAccess: false },
      route: '/settings/general',
    });
    const card = await historyCard();
    expect(
      within(card).queryByRole('button', {
        name: text('exchangeRates.history.syncNow'),
      }),
    ).toBeNull();
  });

  it('shows the saved document header and bank details', async () => {
    settingsData = {
      ...defaultSettings,
      documentProfile: {
        companyName: 'Noco Trading',
        companyAddress: '1 Example Road, Shanghai',
        companyPhone: '+86 21 5555 0000',
        companyEmail: 'sales@example.com',
        bankName: 'Bank of China',
        bankAccountName: 'Noco Trading Co., Ltd.',
        bankAccountNumber: '6222 0000 1111 2222',
        bankSwift: 'BKCHCNBJ',
      },
    };
    await renderCrm(<SettingsPage />, {
      ...options,
      route: '/settings/general',
    });
    const card = await profileCard();
    for (const [key, value] of Object.entries(settingsData.documentProfile!))
      expect(
        within(card).getByRole('textbox', {
          name: text(`documentProfile.${key}`),
        }),
      ).toHaveProperty('value', value);
  });

  it('saves the document header and bank details from their own card', async () => {
    const user = userEvent.setup();
    await renderCrm(<SettingsPage />, {
      ...options,
      route: '/settings/general',
    });
    const card = await profileCard();
    const save = within(card).getByRole('button', { name: text('save') });
    // Nothing to save until something on the card changes.
    expect(save).toHaveProperty('disabled', true);
    await user.type(
      within(card).getByRole('textbox', {
        name: text('documentProfile.companyName'),
      }),
      'Noco Trading',
    );
    await user.type(
      within(card).getByRole('textbox', {
        name: text('documentProfile.bankName'),
      }),
      'Bank of China',
    );
    await user.type(
      within(card).getByRole('textbox', {
        name: text('documentProfile.bankAccountNumber'),
      }),
      '6222',
    );
    await user.click(save);
    await waitFor(() =>
      expect(saves().at(-1)).toEqual({
        documentProfile: {
          ...emptyProfile(),
          companyName: 'Noco Trading',
          bankName: 'Bank of China',
          bankAccountNumber: '6222',
        },
      }),
    );
    // Saved: the card has nothing left to send, and the other cards' settings
    // were not sent with it.
    await waitFor(() =>
      expect(
        within(card).getByRole('button', { name: text('save') }),
      ).toHaveProperty('disabled', true),
    );
    expect(saves().at(-1)).not.toHaveProperty('currency');
  });

  it('pauses the lead pool recall task while its setting is off, and enables it when switched on', async () => {
    const user = userEvent.setup();
    await renderCrm(<SettingsPage />, {
      ...options,
      route: '/settings/general',
    });
    // Off by default: the task, enabled when registered, is paused.
    await waitFor(() =>
      expect(posts()).toEqual(['scheduler/schedules/s-recall/disable']),
    );
    recallEnabled = false;
    await user.click(
      await screen.findByRole('switch', { name: text('pool.recallSetting') }),
    );
    // In the defaults card, saved by its Save.
    const card = document.getElementById('settings-business') as HTMLElement;
    await user.click(within(card).getByRole('button', { name: text('save') }));
    await waitFor(() =>
      expect(saves()).toContainEqual(
        expect.objectContaining({ leadPoolRecall: true }),
      ),
    );
    await waitFor(() =>
      expect(posts()).toEqual([
        'scheduler/schedules/s-recall/disable',
        'scheduler/schedules/s-recall/enable',
      ]),
    );
  });

  it("keeps only the lead pool's switch in the defaults card, the ask box's being on the assistant's page", async () => {
    await renderCrm(<SettingsPage />, {
      ...options,
      route: '/settings/general',
    });
    await screen.findByText(text('business'));
    const card = document.getElementById('settings-business') as HTMLElement;
    expect(within(card).getByText(text('business'))).toBeTruthy();
    expect(
      within(card)
        .getAllByRole('switch')
        .map((item) => item.getAttribute('aria-label')),
    ).toEqual([text('pool.recallSetting')]);
  });

  it('shows the shipped business guidance, saves one written over it, and restores the default', async () => {
    const user = userEvent.setup();
    await renderCrm(<GuidancePage />, { ...options, route: '/guidance' });
    const box = await screen.findByRole('textbox', { name: text('guidance') });
    // Under the Agents page, an arrow ahead of its heading leads back there.
    expect(
      screen.getByRole('button', { name: /back/iu }).getAttribute('href'),
    ).toBe('/agents');
    // The shipped guidance, in the AI language (English by default).
    expect((box as HTMLTextAreaElement).value).toContain('Company: (fill in)');
    expect(screen.getByText(text('guidanceShipped'))).toBeTruthy();
    const restore = screen.getByRole('button', {
      name: text('guidanceRestore'),
    });
    expect(restore).toHaveProperty('disabled', true);
    await user.clear(box);
    await user.type(box, '# Our rules{Enter}- Quote list prices only');
    expect(screen.getByText(text('guidanceCustom'))).toBeTruthy();
    await user.click(screen.getByRole('button', { name: text('save') }));
    await waitFor(() =>
      expect(saves().at(-1)).toMatchObject({
        businessGuidance: '# Our rules\n- Quote list prices only',
      }),
    );
    // Back to the shipped one, after a confirmation: cancelled, nothing
    // changes; confirmed, it is saved as empty at once.
    const calls = saves().length;
    await user.click(restore);
    let dialog = screen.getByRole('dialog', {
      name: text('guidanceRestoreTitle'),
    });
    await user.click(
      within(dialog).getByRole('button', { name: text('cancel') }),
    );
    expect(screen.queryByRole('dialog')).toBeNull();
    expect((box as HTMLTextAreaElement).value).toContain('# Our rules');
    expect(saves()).toHaveLength(calls);
    await user.click(restore);
    dialog = screen.getByRole('dialog', { name: text('guidanceRestoreTitle') });
    await user.click(
      within(dialog).getByRole('button', { name: text('guidanceRestore') }),
    );
    await waitFor(() =>
      expect(saves().at(-1)).toMatchObject({ businessGuidance: '' }),
    );
    expect((box as HTMLTextAreaElement).value).toContain('Company: (fill in)');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });
});
