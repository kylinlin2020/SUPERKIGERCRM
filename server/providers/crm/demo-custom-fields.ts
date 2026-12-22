// The demo's custom fields: a few on companies and on contacts, one of each
// type, turned off, with values on every demo company and contact, so an
// administrator who turns one on sees it filled. Written only where no
// custom field is in use, so the demo never sits beside an administrator's
// own; removed with the demo (by their keys, which only the demo uses).
import type { DatabaseManager, QueryAdapter, Row } from '@nocobase/db';
import { customFieldsEnUS } from './demo-content/custom-fields-en-US.js';
import { customFieldsZhCN } from './demo-content/custom-fields-zh-CN.js';
import type { DemoLanguage } from './demo-content/index.js';
import type { DemoCustomFieldsText } from './demo-content/types.js';
import {
  CUSTOM_FIELDS_SETTING,
  readCustomFields,
  type CustomField,
  type CustomValues,
} from './custom-fields.js';
import { toText } from './schema.js';
import { upsertCrmSetting } from './upsert-setting.js';
import { encodeRow } from './values.js';

const texts: Record<DemoLanguage, DemoCustomFieldsText> = {
  'zh-CN': customFieldsZhCN,
  'en-US': customFieldsEnUS,
};

type Name = keyof DemoCustomFieldsText['labels'];

const COMPANY_FIELDS: [Name, CustomField['type']][] = [
  ['taxId', 'text'],
  ['background', 'textarea'],
  ['budget', 'number'],
  ['firstContact', 'date'],
  ['tier', 'select'],
  ['modules', 'multi'],
  ['rfp', 'url'],
];
const CONTACT_FIELDS: [Name, CustomField['type']][] = [
  ['handle', 'text'],
  ['preferences', 'textarea'],
  ['birthday', 'date'],
  ['role', 'select'],
  ['topics', 'multi'],
  ['homepage', 'url'],
];

// Fixed keys, `cf_` and eight characters as every key, which no generated
// key is likely to repeat: the demo's fields are found by them.
const KEYS: Record<Name, string> = {
  taxId: 'cf_dmco0001',
  background: 'cf_dmco0002',
  budget: 'cf_dmco0003',
  firstContact: 'cf_dmco0004',
  tier: 'cf_dmco0005',
  modules: 'cf_dmco0006',
  rfp: 'cf_dmco0007',
  handle: 'cf_dmct0001',
  preferences: 'cf_dmct0002',
  birthday: 'cf_dmct0003',
  role: 'cf_dmct0004',
  topics: 'cf_dmct0005',
  homepage: 'cf_dmct0006',
};
export const DEMO_CUSTOM_FIELD_KEYS: readonly string[] = Object.values(KEYS);

function definitions(
  text: DemoCustomFieldsText,
  list: [Name, CustomField['type']][],
): CustomField[] {
  const options: Partial<Record<Name, readonly string[]>> = {
    tier: text.tiers,
    modules: text.modules,
    role: text.roles,
    topics: text.topics,
  };
  return list.map(([name, type]) => ({
    key: KEYS[name],
    label: text.labels[name],
    type,
    ...(options[name] ? { options: [...options[name]] } : {}),
    archived: true,
  }));
}

// A few of the list, starting at the record's place in it.
const some = (list: readonly string[], at: number, count: number) =>
  Array.from({ length: count }, (_, n) => list[(at + n) % list.length]);
const pad = (n: number) => String(n).padStart(2, '0');
const day = (value: unknown, daysBefore: number): string | undefined => {
  const time = new Date(value as string).getTime();
  return Number.isFinite(time)
    ? new Date(time - daysBefore * 86400000).toISOString().slice(0, 10)
    : undefined;
};
const without = (values: Record<string, unknown>): CustomValues =>
  Object.fromEntries(
    Object.entries(values).filter(([, v]) => v !== undefined && v !== ''),
  ) as CustomValues;

// A plausible, fictional unified social credit code: 18 characters.
function taxId(n: number): string {
  const alphabet = '0123456789ABCDEFGHJKLMNPQRTUWXY';
  let code = '';
  for (
    let k = 0, seed = (n + 1) * 7919;
    k < 9;
    k++, seed = (seed * 31 + 17) % 999983
  )
    code += alphabet[seed % alphabet.length];
  return `91${String(110000 + ((n * 4231) % 540000)).padStart(6, '0')}${code}${alphabet[n % 10]}`;
}

const BUDGETS = [80, 150, 300, 45, 600, 120, 220, 60, 900, 35, 180, 260];

// `met`: whether anyone at the company is known; one added from a list,
// whom nobody has met, has no background or first contact yet.
function companyValues(
  text: DemoCustomFieldsText,
  company: Row,
  n: number,
  met: boolean,
): CustomValues {
  const module = text.modules[n % text.modules.length];
  const background = (
    text.backgrounds[toText(company.source)] ?? text.backgrounds.other
  )
    .replaceAll('{city}', toText(company.city))
    .replaceAll('{module}', module);
  const website = toText(company.website).replace(/\/+$/u, '');
  const status = toText(company.status);
  return without({
    // A company or two whose code nobody has written down yet.
    [KEYS.taxId]: n % 5 === 4 ? undefined : taxId(n),
    [KEYS.background]: met ? background : undefined,
    [KEYS.budget]: BUDGETS[n % BUDGETS.length] * text.budgetPerTenThousand,
    [KEYS.firstContact]: met
      ? day(company.createdAt, 7 + (n % 5) * 9)
      : undefined,
    [KEYS.tier]:
      text.tiers[status === 'customer' ? 0 : status === 'qualified' ? 1 : 2],
    [KEYS.modules]: some(text.modules, n, 2 + (n % 2)),
    [KEYS.rfp]:
      n % 3 === 0 && website
        ? `${website}/procurement/rfp-${pad(1 + (n % 12))}`
        : undefined,
  });
}

function contactValues(
  text: DemoCustomFieldsText,
  contact: Row,
  n: number,
): CustomValues {
  const mailbox = toText(contact.email).split('@')[0] ?? '';
  const first = toText(contact.name).split(' ')[0] ?? '';
  const handle =
    text.handle.from === 'mailbox'
      ? mailbox && `${mailbox.replaceAll('.', '_')}${10 + ((n * 37) % 90)}`
      : text.handle.names[first];
  return without({
    [KEYS.handle]: handle,
    [KEYS.preferences]: text.preferences[n % text.preferences.length],
    [KEYS.birthday]: `${1972 + ((n * 7) % 22)}-${pad(1 + ((n * 5) % 12))}-${pad(1 + ((n * 11) % 28))}`,
    [KEYS.role]: contact.primary ? text.roles[0] : text.roles[1 + (n % 3)],
    [KEYS.topics]: some(text.topics, n, 1 + (n % 2)),
    [KEYS.homepage]:
      n % 4 === 0 && mailbox
        ? `https://${mailbox.replaceAll('.', '-')}.example`
        : undefined,
  });
}

/**
 * Writes the demo's custom fields, turned off, and their values on the demo
 * companies and contacts given (in the order they were made), unless some
 * custom field is already in use. Returns whether it wrote them.
 */
export async function populateDemoCustomFields(
  database: DatabaseManager,
  query: QueryAdapter,
  language: DemoLanguage,
  records: readonly { entity: string; id: string }[],
): Promise<boolean> {
  const text = texts[language];
  let written = false;
  await upsertCrmSetting(database, CUSTOM_FIELDS_SETTING, (current) => {
    const kept = readCustomFields(current);
    if ([...kept.companies, ...kept.contacts].some((f) => !f.deleted))
      return kept;
    written = true;
    return {
      companies: [...definitions(text, COMPANY_FIELDS), ...kept.companies],
      contacts: [...definitions(text, CONTACT_FIELDS), ...kept.contacts],
    };
  });
  if (!written) return false;
  // The companies someone at which is known.
  const contactIds = records
    .filter((r) => r.entity === 'contacts')
    .map((r) => r.id);
  const met = new Set(
    contactIds.length
      ? (
          await query
            .selectFrom('crmContacts')
            .select('companyId')
            .where('id', 'in', contactIds)
            .execute()
        ).map((row) => toText(row.companyId))
      : [],
  );
  for (const [entity, table, values] of [
    [
      'companies',
      'crmCompanies',
      (text: DemoCustomFieldsText, row: Row, n: number) =>
        companyValues(text, row, n, met.has(toText(row.id))),
    ],
    ['contacts', 'crmContacts', contactValues],
  ] as const) {
    const ids = records.filter((r) => r.entity === entity).map((r) => r.id);
    if (!ids.length) continue;
    const rows = await query
      .selectFrom(table)
      .selectAll()
      .where('id', 'in', ids)
      .execute();
    const byId = new Map(rows.map((row) => [toText(row.id), row]));
    for (const [n, id] of ids.entries()) {
      const row = byId.get(id);
      if (!row) continue;
      await query
        .updateTable(table)
        .set(encodeRow({ customFields: values(text, row, n) }))
        .where('id', '=', id)
        .execute();
    }
  }
  return true;
}

// Takes the demo's custom fields out of the definitions, turned on or off.
export async function removeDemoCustomFields(
  database: DatabaseManager,
): Promise<void> {
  const row = await database
    .query()
    .selectFrom('crmSettings')
    .select('value')
    .where('id', '=', CUSTOM_FIELDS_SETTING)
    .executeTakeFirst();
  const kept = readCustomFields(row?.value);
  const demo = (f: CustomField) => DEMO_CUSTOM_FIELD_KEYS.includes(f.key);
  if (![...kept.companies, ...kept.contacts].some(demo)) return;
  await upsertCrmSetting(database, CUSTOM_FIELDS_SETTING, (current) => {
    const now = readCustomFields(current);
    return {
      companies: now.companies.filter((f) => !demo(f)),
      contacts: now.contacts.filter((f) => !demo(f)),
    };
  });
}
