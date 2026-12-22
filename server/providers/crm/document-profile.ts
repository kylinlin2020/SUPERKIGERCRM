import {
  CrmError,
  documentProfileLimits,
  emptyDocumentProfile,
  type DocumentProfile,
} from './schema.js';

// The seller's and its bank's details a trade document prints
// (documentProfile in the settings): read leniently from what is stored,
// checked strictly when an administrator saves them.

export type DocumentProfileField = keyof DocumentProfile;

export const documentProfileFields = Object.keys(
  documentProfileLimits,
) as DocumentProfileField[];

export function isDocumentProfileField(
  key: string,
): key is DocumentProfileField {
  return key in documentProfileLimits;
}

// What a stored value stands for: each known field that is a string within
// its limit, anything else (an unknown key, a wrong type, too long) left at
// its default. Never a refusal: one bad entry cannot break every reader.
export function readDocumentProfile(value: unknown): DocumentProfile {
  const profile = { ...emptyDocumentProfile };
  if (!value || typeof value !== 'object' || Array.isArray(value))
    return profile;
  for (const [key, entry] of Object.entries(value)) {
    if (!isDocumentProfileField(key)) continue;
    if (typeof entry !== 'string' || entry.length > documentProfileLimits[key])
      continue;
    profile[key] = entry;
  }
  return profile;
}

// What a save asks for, checked: a plain object, only the known fields, each
// a string within its limit. A field left out keeps the value `base` has;
// `base` is the current profile, so a partial save changes what it names.
export function checkDocumentProfile(
  value: unknown,
  base: DocumentProfile = emptyDocumentProfile,
): DocumentProfile {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new CrmError('invalidInput', 400, 'documentProfile');
  const profile = { ...base };
  for (const [key, entry] of Object.entries(value)) {
    if (!isDocumentProfileField(key))
      throw new CrmError('invalidInput', 400, 'documentProfile');
    if (typeof entry !== 'string' || entry.length > documentProfileLimits[key])
      throw new CrmError('invalidInput', 400, 'documentProfile');
    profile[key] = entry;
  }
  return profile;
}
