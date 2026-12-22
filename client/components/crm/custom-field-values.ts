// The custom fields of companies and contacts on the pages: their
// definitions in the workspace (`meta.customFields`) and their values, one
// object on the record (`record.customFields`), shown and edited through
// the CRM's own Field, Value and InlineField (custom-fields.tsx), and in
// lists, CSV files and history (server/providers/crm/custom-fields.ts).
import {
  customFieldsFor,
  holdsCustomFields,
  isCustomFieldKey,
  type CustomField,
  type CustomFieldEntity,
} from '../../../server/providers/crm/custom-fields.js';
import {
  toText,
  type CrmRecord,
  type Entity,
  type Field,
  type Metadata,
} from './api.js';

export { isCustomFieldKey };

// The object's custom fields in the administrator's order: those turned on,
// or with `archived` those turned off too. A deleted field is left out but
// for the history (`deleted`), which still names it. A lead's are its
// contact's and its company's, none required (`from` picks one of them).
export function customFieldsOf(
  meta: Metadata | undefined,
  entity: Entity,
  {
    archived = false,
    deleted = false,
    from,
  }: {
    archived?: boolean;
    deleted?: boolean;
    from?: CustomFieldEntity;
  } = {},
): CustomField[] {
  if (!holdsCustomFields(entity) || !meta?.customFields) return [];
  const all = customFieldsFor(meta.customFields, entity);
  const own = from ? meta.customFields[from].map((f) => f.key) : undefined;
  const fields = own ? all.filter((f) => own.includes(f.key)) : all;
  return fields.filter(
    (f) => (archived || !f.archived) && (deleted || !f.deleted),
  );
}

// Whether the reader may read, or change, a record's custom fields: the
// `customFields` field of their permission set.
export function mayReadCustomFields(
  meta: Metadata | undefined,
  entity: Entity,
): boolean {
  const read = meta?.permissions[entity]?.read;
  return Boolean(
    read && (read.fields === '*' || read.fields.includes('customFields')),
  );
}

// The definition as one of the CRM's fields.
export function customFieldAsField(field: CustomField): Field {
  return {
    key: field.key,
    type: field.type,
    ...(field.options ? { options: field.options } : {}),
    ...(field.required ? { required: true } : {}),
  };
}

// The record with its custom values beside its own fields, as InlineField
// and Value read a value: `record[field.key]`.
export function withCustomValues(record: CrmRecord): CrmRecord {
  const values = record.customFields;
  return values && typeof values === 'object' && !Array.isArray(values)
    ? { ...(values as Record<string, unknown>), ...record }
    : record;
}

// A select's or a multi's choices, as written.
export const customChoices = (
  field: CustomField,
): { value: string; label: string }[] =>
  (field.options ?? []).map((o) => ({ value: o, label: o }));

// A custom field's column in a CSV file: its label, or its key where the
// label is also one of the CRM's own column names.
export function customColumn(
  field: CustomField,
  ownColumns: readonly string[],
): string {
  return ownColumns.includes(field.label) ? field.key : field.label;
}

// A record as a CSV row: its custom values under their columns.
export function withCustomColumns(
  record: CrmRecord,
  fields: readonly CustomField[],
  ownColumns: readonly string[],
): CrmRecord {
  const values = withCustomValues(record);
  return {
    ...record,
    ...Object.fromEntries(
      fields.map((f) => [customColumn(f, ownColumns), values[f.key]]),
    ),
  };
}

// An imported row's custom columns as the `customFields` change. A multi
// field's cell is a JSON list, or its choices separated by commas or
// semicolons.
export function packCustomColumns(
  row: Record<string, unknown>,
  fields: readonly CustomField[],
  ownColumns: readonly string[],
): Record<string, unknown> {
  const own = { ...row };
  const values: Record<string, unknown> = {};
  for (const field of fields) {
    const column = customColumn(field, ownColumns);
    if (!(column in own)) continue;
    const cell = own[column];
    delete own[column];
    if (field.type === 'multi' && typeof cell === 'string') {
      let list: unknown;
      try {
        list = JSON.parse(cell);
      } catch {
        list = cell.split(/[,;，；、]/u);
      }
      values[field.key] = Array.isArray(list)
        ? list.map((v) => toText(v).trim()).filter(Boolean)
        : [toText(list)];
    } else values[field.key] = cell;
  }
  return Object.keys(values).length ? { ...own, customFields: values } : own;
}

// A history entry's `customFields` change (the whole object before and
// after) as a change of each custom field it touched, under the field's
// key, as the CRM's own fields are recorded.
export function expandCustomChanges(
  changes: Record<string, unknown>,
  previous: Record<string, unknown> | undefined,
): {
  changes: Record<string, unknown>;
  previous: Record<string, unknown> | undefined;
} {
  if (!('customFields' in changes)) return { changes, previous };
  const object = (value: unknown): Record<string, unknown> =>
    value && typeof value === 'object' && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {};
  const after = object(changes.customFields);
  const before = object(previous?.customFields);
  const { customFields: _after, ...ownChanges } = changes;
  const { customFields: _before, ...ownPrevious } = previous ?? {};
  const keys = [
    ...new Set([...Object.keys(before), ...Object.keys(after)]),
  ].filter(
    (key) =>
      JSON.stringify(after[key] ?? null) !==
      JSON.stringify(before[key] ?? null),
  );
  return {
    changes: {
      ...ownChanges,
      ...Object.fromEntries(keys.map((k) => [k, after[k] ?? null])),
    },
    previous: previous
      ? {
          ...ownPrevious,
          ...Object.fromEntries(keys.map((k) => [k, before[k] ?? null])),
        }
      : undefined,
  };
}
