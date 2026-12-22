import { ApiClientError } from '@nocobase/app-client';
import { Trash2 } from 'lucide-react';
import { PageContainer } from '../components/page-container.js';
import { PageHeader } from '../components/page-header.js';
import { toText } from '../components/crm/api.js';
import { useState, type ReactElement, type ReactNode } from 'react';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '../components/ui/alert-dialog.js';
import { Button } from '../components/ui/button.js';
import { Input } from '../components/ui/input.js';
import { Switch } from '../components/ui/switch.js';
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '../components/ui/card.js';
import { Textarea } from '../components/ui/textarea.js';
import { Loading, ErrorNotice } from '../components/crm/common.js';
import { Choice } from '../components/crm/form.js';
import { InlineDate } from '../components/crm/inline-date.js';
import { useAppLocale } from '@nocobase/app-plugin-i18n/client';
import { labelOf } from '#lib/language-label';
import { aiLanguages } from '../../server/locales/crm-ai/languages.js';
import {
  LONG_TEXT_LIMIT,
  TEXT_LIMIT,
} from '../../server/providers/crm/limits.js';
import {
  CrmClientError,
  useCrmApi,
  useCrmQuery,
  useCrmText,
  useMetadata,
  useRefresh,
  type CrmSettings,
} from '../components/crm/api.js';
import { useFollowRecallSchedule } from '../components/crm/schedules.js';
interface SettingsResponse {
  settings: CrmSettings;
}
// What each card holds and saves.
// The assistant's ask box at the bottom of the pages (assistantDock) was
// switched here until 2026-12-03; it is on the assistant's page now
// (assistant-model-setup.tsx).
const BUSINESS_FIELDS = ['currency', 'timeZone', 'aiLanguage'] as const;
// The defaults card also holds whether stalled leads go back to the lead
// pool each day: how the team works, not a reminder to anyone.
const BUSINESS = [...BUSINESS_FIELDS, 'leadPoolRecall'] as const;
// The base currency and the rates against it, sent together by their card's
// Save: a rate means nothing without the currency it is counted in.
const EXCHANGE = ['baseCurrency', 'exchangeRates'] as const;
const REMINDER_DAYS = [
  'taskReminderMinutes',
  'closeReminderDays',
  'uncontactedDays',
  'leadStaleDays',
  'staleDays',
  'nurtureReviewDays',
] as const;
const NOTIFICATIONS = [
  'notifyApprovals',
  'notifyRecordChanges',
  'notifyComments',
  'notifyTaskReminders',
] as const;
const REMINDERS = [...REMINDER_DAYS, ...NOTIFICATIONS] as const;
// The document header and bank details the sales documents print with,
// kept as one object in the settings (CrmSettings.documentProfile).
const DOCUMENT_PROFILE_FIELDS = [
  'companyName',
  'companyAddress',
  'companyPhone',
  'companyEmail',
  'bankName',
  'bankAccountName',
  'bankAccountNumber',
  'bankSwift',
] as const;
type DocumentProfile = Record<(typeof DOCUMENT_PROFILE_FIELDS)[number], string>;
// The settings as the server keeps them once it answers with the document
// profile; an answer from before it has one leaves the fields empty.
type SettingsWithProfile = CrmSettings & {
  documentProfile?: Partial<DocumentProfile>;
};
const documentProfileOf = (settings: SettingsWithProfile): DocumentProfile =>
  Object.fromEntries(
    DOCUMENT_PROFILE_FIELDS.map((key) => [
      key,
      toText(settings.documentProfile?.[key]),
    ]),
  ) as DocumentProfile;

// The history of the exchange rates (crmExchangeRates): every rate saved
// with the day it took effect from. The server converts at the newest record
// of each currency, so the list reads newest first and a record is deleted
// from it here.
const EXCHANGE_HISTORY = 'exchangeRates?sort=-effectiveAt&pageSize=50';
interface ExchangeRateRecord {
  id?: string | number;
  name?: string;
  currency?: string;
  rate?: number;
  effectiveAt?: string;
  source?: string;
  note?: string;
}
// What POST systemSettings/exchangeRates/refresh answers: when it fetched,
// how many rates it added to the history or updated there, the currencies
// it found no rate for, and the rates themselves.
interface ExchangeSyncResult {
  fetchedAt: string;
  created: number;
  updated: number;
  skipped: string[];
  rates: Record<string, number>;
}
// What the reader may do with the exchange rates, from the workspace, as the
// CRM reports each object's operations. The object is read by name, as the
// client's Entity type may not list it among the records' kinds.
type ExchangeAccess = false | { fields: string[] | '*'; all?: boolean };
const exchangeAccess = (permissions: unknown): Record<string, ExchangeAccess> =>
  ((permissions as { exchangeRates?: unknown } | undefined)?.exchangeRates ??
    {}) as Record<string, ExchangeAccess>;
// A day as yyyy-MM-dd, the way every date in the application is written and
// the date fields are sent.
const dayText = (day: Date): string =>
  `${String(day.getFullYear())}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`;
const today = (): string => dayText(new Date());
const dayOf = (value: string): Date | undefined => {
  const [year, month, day] = value.split('-').map(Number);
  return year && month && day ? new Date(year, month - 1, day) : undefined;
};

export default function SettingsPage(): ReactElement {
  const settings = useCrmQuery<CrmSettings>('systemSettings');
  const { text } = useCrmText();
  if (settings.isLoading) return <Loading />;
  if (!settings.data)
    return (
      <PageContainer>
        <PageHeader title={text('settings')} />
        <ErrorNotice error={settings.error} />
      </PageContainer>
    );
  return <SettingsForm initial={{ settings: settings.data }} />;
}
function SettingsForm({
  initial,
}: {
  initial: SettingsResponse;
}): ReactElement {
  const { text } = useCrmText();
  const { locales } = useAppLocale();
  const api = useCrmApi();
  const refresh = useRefresh();
  const [settings, setSettings] = useState<SettingsWithProfile>(
    initial.settings,
  );
  // What the server holds, which a card's Save is offered against.
  const [stored, setStored] = useState<SettingsWithProfile>(initial.settings);
  const [error, setError] = useState<unknown>();
  // The card being saved, and the card saved last.
  const [saving, setSaving] = useState<string>();
  const [saved, setSaved] = useState<string>();
  // The lead pool's daily recall runs only while its setting is on.
  const followRecall = useFollowRecallSchedule(stored.leadPoolRecall === true);
  const set = (key: keyof CrmSettings, value: unknown): void => {
    setSettings((s) => ({ ...s, [key]: value }));
    setSaved(undefined);
  };
  // One field of the document profile, the others kept.
  const setProfile = (key: keyof DocumentProfile, value: string): void => {
    setSettings((current) => ({
      ...current,
      documentProfile: { ...documentProfileOf(current), [key]: value },
    }));
    setSaved(undefined);
  };
  // The exchange rates as typed, by currency: kept as text until saved, so
  // a rate being typed ("0.") is not read as a number before it is one.
  const [rateText, setRateText] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      Object.entries(initial.settings.exchangeRates ?? {}).map(
        ([currency, rate]) => [currency, String(rate)],
      ),
    ),
  );
  const currencies = settings.options.currency ?? [];
  // A rate entry: empty is no rate, a positive number within the CRM's
  // bound is one it keeps, and anything else is invalid until corrected.
  const rateEntry = (currency: string): number | undefined | 'invalid' => {
    const value = (rateText[currency] ?? '').trim();
    if (!value) return undefined;
    const rate = Number(value);
    return Number.isFinite(rate) && rate > 0 && rate <= 1e9 ? rate : 'invalid';
  };
  // What the exchange card would save: the rates typed, the base currency's
  // left out since it is always 1.
  const draftRates = (): Record<string, number> =>
    Object.fromEntries(
      currencies.flatMap((currency) => {
        if (currency === settings.baseCurrency) return [];
        const rate = rateEntry(currency);
        return typeof rate === 'number' ? [[currency, rate]] : [];
      }),
    );
  const ratesInvalid = currencies.some(
    (currency) =>
      currency !== settings.baseCurrency && rateEntry(currency) === 'invalid',
  );
  const ratesChanged =
    settings.baseCurrency !== stored.baseCurrency ||
    currencies.some(
      (currency) =>
        currency !== settings.baseCurrency &&
        rateEntry(currency) !== (stored.exchangeRates ?? {})[currency],
    );
  // Each card saves its own settings alone, the route taking any part of
  // them, and only once one of them differs from what is stored.
  const saveCard = (
    card: string,
    keys: readonly (keyof CrmSettings)[],
    // A card whose fields are not the settings' own values yet (the exchange
    // rates, kept as typed): what to send, whether it changed, and whether
    // it is ready to send.
    draft?: {
      changes: Partial<SettingsWithProfile>;
      changed: boolean;
      invalid?: boolean;
    },
  ) => {
    const changes: Partial<SettingsWithProfile> =
      draft?.changes ??
      (Object.fromEntries(
        keys.map((key) => [key, settings[key]]),
      ) as Partial<SettingsWithProfile>);
    const changed =
      draft?.changed ?? keys.some((key) => settings[key] !== stored[key]);
    return (
      <div className='flex items-center justify-end gap-3'>
        {saved === card && (
          <span role='status' className='text-sm text-muted-foreground'>
            {text('settingsSaved')}
          </span>
        )}
        <Button
          disabled={!changed || draft?.invalid === true || saving !== undefined}
          onClick={() => {
            void (async () => {
              setSaving(card);
              setError(undefined);
              try {
                await api('systemSettings', 'PUT', changes);
                setStored((current) => ({ ...current, ...changes }));
                if ('leadPoolRecall' in changes)
                  await followRecall(changes.leadPoolRecall === true).catch(
                    () => {
                      // The Schedules page shows the task as it is.
                    },
                  );
                await refresh();
                setSaved(card);
              } catch (e) {
                setError(e);
              } finally {
                setSaving(undefined);
              }
            })();
          }}
        >
          {saving === card ? text('saving') : text('save')}
        </Button>
      </div>
    );
  };
  // The fields two across; `extra` takes the next cell after them.
  const fields = (
    keys: readonly (keyof CrmSettings)[],
    extra?: ReactNode,
  ): ReactElement => (
    <div className='grid gap-4 sm:grid-cols-2'>
      {keys.map((key) => (
        <label key={key} className='grid gap-2 text-sm'>
          {text(`fields.${toText(key)}`)}
          {key === 'timeZone' ? (
            // IANA zones the browser knows, with the saved one kept even when
            // it is not among them; a typed zone name is easy to get wrong
            // and everything date-related hangs on it.
            <Choice
              label={text('fields.timeZone')}
              value={toText(settings.timeZone)}
              choices={[
                ...new Set([
                  toText(settings.timeZone),
                  ...Intl.supportedValuesOf('timeZone'),
                ]),
              ]
                .filter(Boolean)
                .map((v) => ({ value: v, label: v }))}
              onChange={(v) => set(key, v)}
            />
          ) : key === 'aiLanguage' ? (
            // What the AI writes in when it works on its own, the same for
            // the whole team; the chat answers in the user's language.
            <Choice
              label={text('fields.aiLanguage')}
              value={toText(settings.aiLanguage)}
              // The interface's languages, each named as the language
              // picker names it.
              choices={aiLanguages.map((v) => ({
                value: v,
                label: labelOf(
                  locales.find((item) => item.locale === v) ?? {
                    locale: v,
                    label:
                      new Intl.DisplayNames([v], { type: 'language' }).of(v) ??
                      v,
                  },
                ),
              }))}
              onChange={(v) => set(key, v)}
            />
          ) : key === 'currency' ? (
            // The default for new opportunities, from the currency list
            // defined in code (server/providers/crm/schema.ts).
            <Choice
              label={text('fields.currency')}
              value={toText(settings.currency)}
              choices={(settings.options.currency ?? []).map((v) => ({
                value: v,
                label: v,
              }))}
              onChange={(v) => set(key, v)}
            />
          ) : (
            <Input
              value={toText(settings[key])}
              type={typeof settings[key] === 'number' ? 'number' : 'text'}
              // No native `min` (the browser's own message, rule V1): a
              // number below zero is taken as zero.
              onChange={(e) =>
                set(
                  key,
                  typeof settings[key] === 'number'
                    ? Math.max(0, Number(e.target.value))
                    : e.target.value,
                )
              }
            />
          )}
        </label>
      ))}
      {extra}
    </div>
  );
  return (
    <PageContainer>
      <PageHeader
        title={text('settings')}
        description={text('settingsDescription')}
      />
      <ErrorNotice error={error} />
      {/* One page, its parts one under another: the defaults and
          the reminders each saved by their own card's Save. */}
      <Card
        id='settings-business'
        className='scroll-mt-16 border border-border shadow-xs ring-0'
      >
        <CardHeader>
          <CardTitle>{text('business')}</CardTitle>
        </CardHeader>
        <CardContent className='space-y-6'>
          {fields(
            BUSINESS_FIELDS,
            // Whether the stalled leads go back to the lead pool each day
            // (lead-pool.ts), by the stalled days set under Reminders: a
            // field as its neighbours are, its name above and the switch
            // where a select would be, its rule beside it.
            <div className='grid content-start gap-2 text-sm'>
              {text('pool.recallSetting')}
              <div className='flex min-h-9 items-center gap-3'>
                <Switch
                  checked={settings.leadPoolRecall === true}
                  onCheckedChange={(on) => set('leadPoolRecall', on)}
                  aria-label={toText(text('pool.recallSetting'))}
                />
                <span className='text-xs text-muted-foreground'>
                  {text('pool.recallSettingHint', {
                    days: settings.leadStaleDays,
                  })}
                </span>
              </div>
            </div>,
          )}
          {saveCard('business', BUSINESS)}
        </CardContent>
      </Card>
      {/* The base currency the books are kept in, and what one unit of
          each other currency is worth in it (CrmService.exchangeRates). */}
      <Card
        id='settings-exchange'
        className='scroll-mt-16 border border-border shadow-xs ring-0'
      >
        <CardHeader>
          <CardTitle>{text('exchangeRates.title')}</CardTitle>
        </CardHeader>
        <CardContent className='space-y-6'>
          <div className='space-y-2'>
            <label className='grid gap-2 text-sm'>
              {text('fields.baseCurrency')}
              <Choice
                label={text('fields.baseCurrency')}
                value={settings.baseCurrency}
                choices={currencies.map((currency) => ({
                  value: currency,
                  label: currency,
                }))}
                onChange={(value) => set('baseCurrency', value)}
              />
            </label>
            <p className='text-xs text-muted-foreground'>
              {text('exchangeRates.hint')}
            </p>
          </div>
          <div className='grid gap-4 sm:grid-cols-2'>
            {[
              settings.baseCurrency,
              ...currencies.filter(
                (currency) => currency !== settings.baseCurrency,
              ),
            ].map((currency) => {
              const label = text('exchangeRates.rate', {
                currency,
                base: settings.baseCurrency,
              });
              return currency === settings.baseCurrency ? (
                <div key={currency} className='grid gap-2 text-sm'>
                  <span>{label}</span>
                  <Input type='number' value='1' disabled aria-label={label} />
                  <span className='text-xs text-muted-foreground'>
                    {text('exchangeRates.fixed')}
                  </span>
                </div>
              ) : (
                <label key={currency} className='grid gap-2 text-sm'>
                  <span>{label}</span>
                  <Input
                    type='number'
                    step='any'
                    value={rateText[currency] ?? ''}
                    aria-label={label}
                    aria-invalid={
                      rateEntry(currency) === 'invalid' || undefined
                    }
                    onChange={(event) => {
                      const value = event.target.value;
                      setRateText((current) => ({
                        ...current,
                        [currency]: value,
                      }));
                      setSaved(undefined);
                    }}
                  />
                  {rateEntry(currency) === 'invalid' && (
                    <span className='text-xs text-destructive'>
                      {text('exchangeRates.invalid')}
                    </span>
                  )}
                </label>
              );
            })}
          </div>
          {saveCard('exchange', EXCHANGE, {
            changes: {
              baseCurrency: settings.baseCurrency,
              exchangeRates: draftRates(),
            },
            changed: ratesChanged,
            invalid: ratesInvalid,
          })}
        </CardContent>
      </Card>
      {/* The rates kept over time, beside the currency they are counted in:
          each reads as what the server converts at, the newest of its
          currency. */}
      <ExchangeHistoryCard currencies={currencies} />
      {/* The letterhead and bank details the sales documents print
          with; saved as one object by their card's Save. */}
      <Card
        id='settings-document-profile'
        className='scroll-mt-16 border border-border shadow-xs ring-0'
      >
        <CardHeader>
          <CardTitle>{text('documentProfile.title')}</CardTitle>
        </CardHeader>
        <CardContent className='space-y-6'>
          <p className='text-xs text-muted-foreground'>
            {text('documentProfile.hint')}
          </p>
          <div className='grid gap-4 sm:grid-cols-2'>
            {DOCUMENT_PROFILE_FIELDS.map((key) => (
              <label key={key} className='grid gap-2 text-sm'>
                {text(`documentProfile.${key}`)}
                <Input
                  value={toText(settings.documentProfile?.[key])}
                  onChange={(event) => setProfile(key, event.target.value)}
                />
              </label>
            ))}
          </div>
          {saveCard('documentProfile', [], {
            changes: { documentProfile: documentProfileOf(settings) },
            changed:
              JSON.stringify(documentProfileOf(settings)) !==
              JSON.stringify(documentProfileOf(stored)),
          })}
        </CardContent>
      </Card>
      <Card
        id='settings-reminders'
        className='scroll-mt-16 border border-border shadow-xs ring-0'
      >
        <CardHeader>
          <CardTitle>{text('reminders')}</CardTitle>
        </CardHeader>
        <CardContent className='space-y-6'>
          <div className='space-y-6'>
            {fields(REMINDER_DAYS)}
            {/* Each kind of in-app message the CRM sends, on unless
                switched off (service.ts, queueMessage). */}
            <div className='space-y-2'>
              <p className='text-sm font-medium'>
                {text('notifications.heading')}
              </p>
              <ul className='divide-y divide-border rounded-lg border border-border px-3'>
                {NOTIFICATIONS.map((key) => (
                  <li
                    key={key}
                    className='flex items-start justify-between gap-4 py-2.5'
                  >
                    <div className='min-w-0 space-y-0.5'>
                      <p className='text-sm'>{text(`notifications.${key}`)}</p>
                      <p className='text-xs text-muted-foreground'>
                        {text(`notifications.${key}Hint`)}
                      </p>
                    </div>
                    <Switch
                      checked={settings[key] !== false}
                      onCheckedChange={(on) => set(key, on)}
                      aria-label={toText(text(`notifications.${key}`))}
                    />
                  </li>
                ))}
              </ul>
            </div>
          </div>
          {saveCard('reminders', REMINDERS)}
        </CardContent>
      </Card>
    </PageContainer>
  );
}

// The sync's failure as ErrorNotice words it, by the HTTP status: a 502 is
// the bank's page unreadable, a 403 a refusal whatever reason the server's
// body names, anything else the server's own error.
const syncFailure = (error: unknown): unknown => {
  if (!(error instanceof ApiClientError)) return error;
  if (error.status === 502)
    return new CrmClientError('exchangeRatesUnavailable');
  if (error.status === 403) return new CrmClientError('forbidden');
  return error;
};
// The exchange rate history: the rates saved over time, the newest first,
// with a form adding one and a row's delete. The server converts at the
// newest record of each currency, so correcting a rate means adding one and
// removing the wrong one.
function ExchangeHistoryCard({
  currencies,
}: {
  currencies: readonly string[];
}): ReactElement {
  const { text, language } = useCrmText();
  const meta = useMetadata();
  const api = useCrmApi();
  const refresh = useRefresh();
  const history = useCrmQuery<ExchangeRateRecord[]>(EXCHANGE_HISTORY);
  const access = exchangeAccess(meta.data?.permissions);
  const mayAdd = Boolean(access.create);
  const mayDelete = Boolean(access.delete);
  const [currency, setCurrency] = useState('');
  const [rate, setRate] = useState('');
  const [effectiveAt, setEffectiveAt] = useState<string>(today);
  const [source, setSource] = useState('');
  const [note, setNote] = useState('');
  const [problems, setProblems] = useState<{
    currency?: string;
    rate?: string;
  }>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<unknown>();
  const [deleting, setDeleting] = useState<ExchangeRateRecord>();
  const [removing, setRemoving] = useState(false);
  const [deleteError, setDeleteError] = useState<unknown>();
  // Running the daily sync now: only a settings manager may (the route
  // checks the same), its button says while it runs, and what it answered
  // or failed with stays under it.
  const maySync = meta.data?.settingsAccess === true;
  const [syncing, setSyncing] = useState(false);
  const [synced, setSynced] = useState<{
    created: number;
    updated: number;
    skipped: string[];
  }>();
  const [syncError, setSyncError] = useState<unknown>();
  // A rate typed: a positive number within the CRM's bound, as the card
  // above takes one.
  const rateValue = Number(rate.trim());
  const rateOk =
    rate.trim() !== '' &&
    Number.isFinite(rateValue) &&
    rateValue > 0 &&
    rateValue <= 1e9;
  const records = [...(history.data ?? [])].sort((a, b) =>
    toText(b.effectiveAt).localeCompare(toText(a.effectiveAt)),
  );
  const submit = async (): Promise<void> => {
    const found: typeof problems = {};
    if (!currency) found.currency = toText(text('requiredField'));
    if (!rateOk) found.rate = toText(text('exchangeRates.invalid'));
    setProblems(found);
    if (Object.keys(found).length) return;
    setSaving(true);
    setError(undefined);
    try {
      // The name the record is titled by, the fields the form asks for,
      // and the day it takes effect from.
      await api('exchangeRates', 'POST', {
        name: `${currency} ${effectiveAt}`,
        currency,
        rate: rateValue,
        effectiveAt,
        // Left out when empty, so the server keeps its own default.
        ...(source.trim() ? { source: source.trim() } : {}),
        ...(note.trim() ? { note: note.trim() } : {}),
      });
      setCurrency('');
      setRate('');
      setSource('');
      setNote('');
      await refresh();
    } catch (cause) {
      setError(cause);
    } finally {
      setSaving(false);
    }
  };
  const remove = async (): Promise<void> => {
    if (deleting?.id === undefined) return;
    setRemoving(true);
    setDeleteError(undefined);
    try {
      await api(`exchangeRates/${toText(deleting.id)}`, 'DELETE');
      setDeleting(undefined);
      await refresh();
    } catch (cause) {
      setDeleteError(cause);
    } finally {
      setRemoving(false);
    }
  };
  const sync = async (): Promise<void> => {
    setSyncing(true);
    setSynced(undefined);
    setSyncError(undefined);
    try {
      const answer = await api<{ data: ExchangeSyncResult }>(
        'systemSettings/exchangeRates/refresh',
        'POST',
      );
      setSynced({
        created: answer.data.created,
        updated: answer.data.updated,
        skipped: answer.data.skipped ?? [],
      });
      // The rates the sync wrote are in the history now.
      await refresh();
    } catch (cause) {
      setSyncError(cause);
    } finally {
      setSyncing(false);
    }
  };
  return (
    <Card
      id='settings-exchange-history'
      className='scroll-mt-16 border border-border shadow-xs ring-0'
    >
      <CardHeader>
        <CardTitle>{text('exchangeRates.history.title')}</CardTitle>
      </CardHeader>
      <CardContent className='space-y-6'>
        <p className='text-xs text-muted-foreground'>
          {text('exchangeRates.history.hint')}
        </p>
        <p className='text-xs text-muted-foreground'>
          {text('exchangeRates.history.autoSync')}
        </p>
        <div className='space-y-2'>
          {maySync && (
            <div className='flex flex-wrap items-center gap-3'>
              <Button
                variant='outline'
                size='sm'
                disabled={syncing}
                onClick={() => void sync()}
              >
                {syncing
                  ? text('exchangeRates.history.syncing')
                  : text('exchangeRates.history.syncNow')}
              </Button>
              {synced && (
                <span role='status' className='text-xs text-muted-foreground'>
                  {text('exchangeRates.history.synced', {
                    created: synced.created,
                    updated: synced.updated,
                  })}
                </span>
              )}
            </div>
          )}
          {synced?.skipped.length ? (
            <p className='text-xs text-muted-foreground'>
              {text('exchangeRates.history.skipped', {
                currencies: synced.skipped.join(', '),
              })}
            </p>
          ) : null}
          <ErrorNotice error={syncFailure(syncError)} />
        </div>
        <ErrorNotice error={error} />
        {mayAdd && (
          <form
            noValidate
            className='space-y-4'
            onSubmit={(event) => {
              event.preventDefault();
              void submit();
            }}
          >
            <div className='grid gap-4 sm:grid-cols-2'>
              <label className='grid gap-2 text-sm'>
                {text('fields.currency')}
                <Choice
                  label={text('fields.currency')}
                  value={currency}
                  choices={currencies.map((item) => ({
                    value: item,
                    label: item,
                  }))}
                  onChange={(value) => {
                    setCurrency(value);
                    setProblems(({ currency: _currency, ...rest }) => rest);
                  }}
                />
                {problems.currency && (
                  <span className='text-xs text-destructive'>
                    {problems.currency}
                  </span>
                )}
              </label>
              <label className='grid gap-2 text-sm'>
                {text('exchangeRates.history.rate')}
                <Input
                  type='number'
                  step='any'
                  inputMode='decimal'
                  value={rate}
                  aria-invalid={problems.rate ? true : undefined}
                  onChange={(event) => {
                    setRate(event.target.value);
                    setProblems(({ rate: _rate, ...rest }) => rest);
                  }}
                />
                {problems.rate && (
                  <span className='text-xs text-destructive'>
                    {problems.rate}
                  </span>
                )}
              </label>
              <div className='grid gap-2 text-sm'>
                <span>{text('exchangeRates.history.effectiveAt')}</span>
                <InlineDate
                  language={language}
                  value={dayOf(effectiveAt)}
                  // A date is required: picking the selected day again
                  // keeps it rather than clearing it.
                  onPick={(day) => {
                    if (day) setEffectiveAt(day);
                  }}
                  aria-label={toText(text('exchangeRates.history.effectiveAt'))}
                />
              </div>
              <label className='grid gap-2 text-sm'>
                {text('exchangeRates.history.source')}
                <Input
                  value={source}
                  maxLength={TEXT_LIMIT}
                  onChange={(event) => setSource(event.target.value)}
                />
              </label>
              <label className='grid gap-2 text-sm sm:col-span-2'>
                {text('exchangeRates.history.note')}
                <Textarea
                  rows={2}
                  value={note}
                  maxLength={LONG_TEXT_LIMIT}
                  onChange={(event) => setNote(event.target.value)}
                />
              </label>
            </div>
            <div className='flex justify-end'>
              <Button type='submit' disabled={saving}>
                {saving ? text('saving') : text('exchangeRates.history.add')}
              </Button>
            </div>
          </form>
        )}
        {history.isLoading ? (
          <p className='text-sm text-muted-foreground'>{text('loading')}</p>
        ) : (
          <>
            <ErrorNotice error={history.error} />
            {records.length ? (
              <ul className='divide-y divide-border rounded-lg border border-border'>
                {records.map((record) => (
                  <li
                    key={toText(record.id)}
                    className='flex items-center gap-3 px-3 py-2.5'
                  >
                    <div className='min-w-0 flex-1'>
                      <p className='flex items-baseline gap-2 text-sm'>
                        <span className='font-medium'>
                          {toText(record.currency)}
                        </span>
                        <span className='tabular-nums'>
                          {toText(record.rate)}
                        </span>
                      </p>
                      <p className='truncate text-xs text-muted-foreground'>
                        {toText(record.effectiveAt).slice(0, 10)}
                        {record.source ? ` · ${toText(record.source)}` : ''}
                      </p>
                      {record.note ? (
                        <p className='truncate text-xs text-muted-foreground'>
                          {toText(record.note)}
                        </p>
                      ) : null}
                    </div>
                    {mayDelete && (
                      <Button
                        variant='ghost'
                        size='icon-sm'
                        aria-label={text('exchangeRates.history.deleteOf', {
                          currency: toText(record.currency),
                          date: toText(record.effectiveAt).slice(0, 10),
                        })}
                        onClick={() => {
                          setDeleteError(undefined);
                          setDeleting(record);
                        }}
                      >
                        <Trash2 />
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              !history.error && (
                <p className='rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground'>
                  {text('exchangeRates.history.empty')}
                </p>
              )
            )}
          </>
        )}
      </CardContent>
      {deleting && (
        <AlertDialog
          open
          onOpenChange={(open) => {
            if (!open && !removing) setDeleting(undefined);
          }}
        >
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>
                {text('exchangeRates.history.deleteTitle')}
              </AlertDialogTitle>
              <AlertDialogDescription>
                {text('exchangeRates.history.deleteHint', {
                  currency: toText(deleting.currency),
                  rate: toText(deleting.rate),
                  date: toText(deleting.effectiveAt).slice(0, 10),
                })}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <ErrorNotice error={deleteError} />
            <AlertDialogFooter>
              <AlertDialogCancel disabled={removing}>
                {text('cancel')}
              </AlertDialogCancel>
              <AlertDialogAction
                variant='destructive'
                disabled={removing}
                onClick={(event) => {
                  // Kept open while it is sent, so a refusal shows here.
                  event.preventDefault();
                  void remove();
                }}
              >
                {removing
                  ? text('exchangeRates.history.deleting')
                  : text('delete')}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      )}
    </Card>
  );
}
