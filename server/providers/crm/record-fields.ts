import type { Row } from '@nocobase/db';
import { LIST_LIMIT, fieldLimit } from './limits.js';
import { jsonValue } from './values.js';
import {
  CrmError,
  definitions,
  toText,
  type Entity,
  type CrmSettings,
  type Field,
  type CrmRecord,
} from './schema.js';
import { normalizePhone } from './phone.js';
import { isCountry, isSubdivision, subdivisionCode } from './geography.js';

// The roles that may own records; see save().
export const sellerRoles = ['sales-representative', 'sales-manager'];

export function array(value: unknown): unknown[] {
  const parsed = jsonValue(value);
  return Array.isArray(parsed) ? parsed : [];
}

function validateType(input: Row, field: Field, value: unknown): void {
  if (field.type === 'number') {
    if (
      !Number.isFinite(Number(value)) ||
      Number(value) < 0 ||
      Number(value) > 1e14
    )
      throw new CrmError('invalidInput', 400, field.key);
    input[field.key] = Number(value);
  } else if (field.type === 'boolean') {
    if (typeof value !== 'boolean' && value !== 0 && value !== 1)
      throw new CrmError('invalidInput', 400, field.key);
    input[field.key] = Boolean(value);
  } else if (['date', 'datetime'].includes(field.type)) {
    if (!Number.isFinite(new Date(toText(value)).getTime()))
      throw new CrmError('invalidInput', 400, field.key);
    input[field.key] = new Date(toText(value)).toISOString();
  } else if (['multi', 'contacts', 'files', 'json'].includes(field.type)) {
    // A JSON field holds a list here (line items); what each entry means is
    // the owning service's to check.
    if (!Array.isArray(value) || value.length > LIST_LIMIT)
      throw new CrmError('invalidInput', 400, field.key);
  } else {
    // A field's own column may be shorter than a text field's (the
    // shipment details), and the database's length error is not an answer.
    if (
      typeof value !== 'string' ||
      value.length > fieldLimit(field.key, field.type)
    )
      throw new CrmError('invalidInput', 400, field.key);
  }
}

export function validateFields(
  entity: Entity,
  input: Row,
  previous: CrmRecord | undefined,
  settings: CrmSettings,
): void {
  for (const field of definitions[entity].fields) {
    let value = input[field.key];
    if (typeof value === 'string') {
      // Editing another field must not reformat a stored phone number.
      if (field.key !== 'phone') value = value.trim();
      else if (value !== previous?.phone) value = normalizePhone(value);
      input[field.key] = value || null;
    }
    if (
      field.required &&
      (value === undefined || value === null || value === '')
    )
      throw new CrmError('required', 400, field.key);
    if (value === undefined || value === null || value === '') continue;

    validateType(input, field, value);
    const options =
      settings.options[
        field.key === 'type' && entity === 'companies'
          ? 'companyType'
          : field.key
      ] ?? field.options;
    if (
      field.type === 'select' &&
      options &&
      !options.includes(toText(value)) &&
      value !== previous?.[field.key]
    )
      throw new CrmError('invalidInput', 400, field.key);
    if (
      field.type === 'email' &&
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(toText(value))
    )
      throw new CrmError('invalidInput', 400, field.key);
    // "url" fields accept any text: a website typed as "example.com" is
    // still a website. The client links it when it looks like one.
    // Values predating the ISO codes stay editable, matching the select rule above.
    const unchanged = value === previous?.[field.key];
    if (field.type === 'country' && !isCountry(toText(value)) && !unchanged)
      throw new CrmError('invalidInput', 400, field.key);
    if (field.type === 'subdivision' && !unchanged) {
      const country = toText(input.country ?? previous?.country);
      if (!isSubdivision(country, toText(value))) {
        // A name (in either language, "Jiangxi") is taken for its code.
        const code = subdivisionCode(country, toText(value));
        if (!code) throw new CrmError('invalidInput', 400, field.key);
        input[field.key] = code;
      }
    }
  }
}
