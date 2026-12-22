// Custom fields: the few fields an administrator adds to companies and
// contacts on Settings → Custom fields, beside the fields the CRM defines in
// code. Their definitions are the `customFields` row of `crmSettings`; their
// values are one JSON object per record (`customFields` on `crmCompanies` and
// `crmContacts`), keyed by each field's key. They are shown, edited, listed,
// filtered, exported and imported, and read by the AI, but no business rule
// depends on them: a rule that needs a field gets a real one in code.
//
// No imports but the limits, so the browser bundle can take it.
import { LIST_LIMIT, LONG_TEXT_LIMIT, TEXT_LIMIT } from './limits.js';

export const CUSTOM_FIELDS_SETTING = 'customFields';
export const customFieldEntities = ['companies', 'contacts'] as const;
export type CustomFieldEntity = (typeof customFieldEntities)[number];
export const customFieldTypes = [
  'text',
  'textarea',
  'number',
  'date',
  'select',
  'multi',
  'url',
] as const;
export type CustomFieldType = (typeof customFieldTypes)[number];

export interface CustomField {
  // Generated when the field is added (`cf_` and eight characters) and
  // never changed, so renaming a field keeps its values.
  key: string;
  label: string;
  type: CustomFieldType;
  // The choices of a select or multi field.
  options?: string[];
  // The record forms ask for it. Records created without a person filling
  // the form (a lead's conversion, an AI capture, the demo) may leave it
  // empty; an edit may not clear it.
  required?: boolean;
  // Turned off: no longer shown or editable, its values kept, and it can be
  // turned on again.
  archived?: boolean;
  // Deleted, its values cleared from every record:
  // shown nowhere and never changed again, kept only so the history's
  // lines that changed it still read its label.
  deleted?: boolean;
}
export type CustomFieldSettings = Record<CustomFieldEntity, CustomField[]>;
export type CustomValue = string | number | string[];
export type CustomValues = Record<string, CustomValue>;

// How many fields an object takes, and how many choices a field.
export const CUSTOM_FIELD_LIMIT = 30;
export const CUSTOM_OPTION_LIMIT = 100;

const KEY = /^cf_[a-z0-9]{8}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

// Whether a field key is a custom field's.
export const isCustomFieldKey = (key: string): boolean => KEY.test(key);

export const hasCustomFields = (entity: string): entity is CustomFieldEntity =>
  (customFieldEntities as readonly string[]).includes(entity);

// The objects whose records hold custom values: the two that define them,
// and a lead, which holds its contact's and its company's until it is
// converted, when each goes to the record it makes or fills.
export const customFieldHolders = ['companies', 'contacts', 'leads'] as const;
export type CustomFieldHolder = (typeof customFieldHolders)[number];
export const holdsCustomFields = (
  entity: string,
): entity is CustomFieldHolder =>
  (customFieldHolders as readonly string[]).includes(entity);

// The fields a record of the object takes: a lead's are the contact's and
// the company's, none required, since a lead is often a name and a message.
export function customFieldsFor(
  settings: CustomFieldSettings,
  entity: string,
): CustomField[] {
  if (entity === 'leads')
    return [...settings.contacts, ...settings.companies].map(
      ({ required: _required, ...field }) => field,
    );
  return hasCustomFields(entity) ? settings[entity] : [];
}

// The stored values of the given fields alone, turned on: what a lead's
// conversion carries to the contact or the company.
export function customValuesOf(
  fields: readonly CustomField[],
  stored: unknown,
): CustomValues {
  const kept = parsed(stored);
  if (!isObject(kept)) return {};
  return Object.fromEntries(
    fields
      .filter((f) => !f.archived && !f.deleted && !empty(kept[f.key]))
      .map((f) => [f.key, kept[f.key] as CustomValue]),
  );
}

export function newCustomFieldKey(): string {
  const alphabet = 'abcdefghijklmnopqrstuvwxyz0123456789';
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  return `cf_${Array.from(bytes, (b) => alphabet[b % alphabet.length]).join('')}`;
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

function parsed(value: unknown): unknown {
  if (typeof value !== 'string') return value;
  try {
    return JSON.parse(value) as unknown;
  } catch {
    return undefined;
  }
}

// The stored definitions, whatever was kept: a damaged entry is left out
// rather than stopping the pages from opening.
export function readCustomFields(value: unknown): CustomFieldSettings {
  const stored = parsed(value);
  const result = { companies: [], contacts: [] } as CustomFieldSettings;
  if (!isObject(stored)) return result;
  for (const entity of customFieldEntities) {
    const list = stored[entity];
    if (!Array.isArray(list)) continue;
    for (const item of list) {
      try {
        const field = checkedField(item);
        if (isObject(item) && item.deleted === true) field.deleted = true;
        result[entity].push(field);
      } catch {
        // Skipped: see above.
      }
    }
  }
  return result;
}

// A field's definition as given, checked and trimmed; throws the reason.
function checkedField(item: unknown): CustomField {
  if (!isObject(item)) throw new Error('field');
  const { key, label, type, options, required, archived } = item;
  if (typeof key !== 'string' || !KEY.test(key)) throw new Error('key');
  if (typeof label !== 'string' || !label.trim()) throw new Error('label');
  if (label.trim().length > TEXT_LIMIT) throw new Error('label');
  if (!(customFieldTypes as readonly unknown[]).includes(type))
    throw new Error('type');
  const field: CustomField = {
    key,
    label: label.trim(),
    type: type as CustomFieldType,
  };
  if (field.type === 'select' || field.type === 'multi') {
    if (!Array.isArray(options)) throw new Error('options');
    const choices = [
      ...new Set(options.map((o) => (typeof o === 'string' ? o.trim() : ''))),
    ];
    if (
      !choices.length ||
      choices.length > CUSTOM_OPTION_LIMIT ||
      choices.some((o) => !o || o.length > TEXT_LIMIT)
    )
      throw new Error('options');
    field.options = choices;
  }
  if (required === true) field.required = true;
  if (archived === true) field.archived = true;
  return field;
}

// The definitions an administrator saves for one object, checked against
// what was kept: a field keeps its key and type for good (its values were
// written for that type), a field is turned off rather than removed, and
// labels are unique among the object's fields. Throws the reason, one of
// `field`, `key`, `label`, `type`, `options`, `duplicateLabel`, `typeChanged`,
// `removed`, `tooMany`.
// The list given holds the fields not deleted, in their order; the deleted
// ones, which a save cannot name or change, follow them as they were.
export function checkCustomFields(
  input: unknown,
  previous: readonly CustomField[],
): CustomField[] {
  if (!Array.isArray(input)) throw new Error('field');
  const fields = input.map(checkedField);
  if (fields.length > CUSTOM_FIELD_LIMIT) throw new Error('tooMany');
  const deleted = previous.filter((p) => p.deleted);
  const keys = new Set<string>();
  const labels = new Set<string>();
  for (const field of fields) {
    if (keys.has(field.key) || deleted.some((d) => d.key === field.key))
      throw new Error('key');
    keys.add(field.key);
    const label = field.label.toLowerCase();
    if (labels.has(label)) throw new Error('duplicateLabel');
    labels.add(label);
    const before = previous.find((p) => p.key === field.key);
    if (before && before.type !== field.type) throw new Error('typeChanged');
  }
  if (previous.some((p) => !p.deleted && !keys.has(p.key)))
    throw new Error('removed');
  return [...fields, ...deleted];
}

// The list with one field deleted, or the reason it cannot be.
export function deleteCustomField(
  fields: readonly CustomField[],
  key: string,
): CustomField[] {
  const field = fields.find((f) => f.key === key && !f.deleted);
  if (!field) throw new Error('key');
  return fields.map((f) => (f.key === key ? { ...f, deleted: true } : f));
}

const empty = (value: unknown): boolean =>
  value === undefined ||
  value === null ||
  (typeof value === 'string' && !value.trim()) ||
  (Array.isArray(value) && !value.length);

// One value as stored for its field, or the reason it is refused.
export function customValue(
  field: CustomField,
  value: unknown,
): { value: CustomValue } | { error: 'invalidInput' } {
  const invalid = { error: 'invalidInput' } as const;
  switch (field.type) {
    case 'number': {
      const number = typeof value === 'string' ? Number(value) : value;
      if (typeof number !== 'number' || !Number.isFinite(number))
        return invalid;
      if (Math.abs(number) > 1e14) return invalid;
      return { value: number };
    }
    case 'date': {
      if (typeof value !== 'string') return invalid;
      const day = value.trim().slice(0, 10);
      if (!DATE.test(day) || !Number.isFinite(Date.parse(`${day}T00:00:00Z`)))
        return invalid;
      return { value: day };
    }
    case 'select': {
      if (typeof value !== 'string') return invalid;
      const choice = value.trim();
      return field.options?.includes(choice) ? { value: choice } : invalid;
    }
    case 'multi': {
      if (!Array.isArray(value) || value.length > LIST_LIMIT) return invalid;
      const choices = [
        ...new Set(value.map((v) => (typeof v === 'string' ? v.trim() : ''))),
      ];
      if (choices.some((c) => !field.options?.includes(c))) return invalid;
      return { value: choices };
    }
    case 'url': {
      if (typeof value !== 'string') return invalid;
      const link = value.trim();
      // A link is opened from the record: only a web address is taken.
      if (link.length > TEXT_LIMIT) return invalid;
      const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(link)
        ? link
        : `https://${link}`;
      try {
        const url = new URL(withScheme);
        if (url.protocol !== 'http:' && url.protocol !== 'https:')
          return invalid;
      } catch {
        return invalid;
      }
      return { value: link };
    }
    default: {
      if (typeof value !== 'string') return invalid;
      const text = value.trim();
      const limit = field.type === 'textarea' ? LONG_TEXT_LIMIT : TEXT_LIMIT;
      return text.length > limit ? invalid : { value: text };
    }
  }
}

// A record's values after a write: what it kept, with the change applied.
// `change` names only the fields it sets; an empty value clears one. A
// field of another object, an unknown one or a turned-off one is refused,
// and so is clearing a required one. Values of fields since turned off stay
// as they were. Returns the values, or the field at fault.
export function mergeCustomValues(
  fields: readonly CustomField[],
  stored: unknown,
  change: unknown,
): { values: CustomValues } | { error: string; key?: string } {
  const kept = parsed(stored);
  const values: CustomValues = isObject(kept)
    ? { ...(kept as CustomValues) }
    : {};
  if (change === undefined || change === null) return { values };
  if (!isObject(change)) return { error: 'invalidInput' };
  for (const [key, raw] of Object.entries(change)) {
    const field = fields.find(
      (f) => f.key === key && !f.archived && !f.deleted,
    );
    if (!field) return { error: 'invalidInput', key };
    if (empty(raw)) {
      if (field.required) return { error: 'required', key };
      delete values[key];
      continue;
    }
    const result = customValue(field, raw);
    if ('error' in result) return { error: result.error, key };
    values[key] = result.value;
  }
  return { values };
}

// The values as text for the model, one line a field with a value, in the
// order the administrator set: "Region: North".
export function customFieldLines(
  fields: readonly CustomField[],
  stored: unknown,
): string[] {
  const kept = parsed(stored);
  if (!isObject(kept)) return [];
  return fields
    .filter((f) => !f.archived && !f.deleted && !empty(kept[f.key]))
    .map((f) => {
      const value = kept[f.key];
      return `${f.label}: ${Array.isArray(value) ? value.join(', ') : String(value)}`;
    });
}

// LIKE patterns matching records whose select field holds this choice, for
// the list's filter. The column holds `encodeRow`'s JSON text as a JSON
// string (json-text.ts), so read as text its quotes are escaped
// (`\"cf_…\":\"Gold\"`): each escaping backslash is matched by `_`, which
// keeps backslashes out of the pattern, where PostgreSQL and MySQL take
// them as LIKE's escape. A plain JSON object's text is matched too, with
// or without a space after the colon. A quote, backslash or percent sign in
// the choice matches anything there.
export function customChoiceLikes(key: string, choice: string): string[] {
  const bare = choice.replace(/[%"\\]+/g, '%');
  return [
    `%"${key}":"${bare}"%`,
    `%"${key}": "${bare}"%`,
    `%_"${key}_":_"${bare}_"%`,
    `%_"${key}_": _"${bare}_"%`,
  ];
}
