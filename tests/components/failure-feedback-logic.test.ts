import { describe, expect, it } from 'vitest';
import {
  CrmClientError,
  errorCode,
  type Field,
  type Metadata,
} from '../../client/components/crm/api.js';
import { fieldChoices } from '../../client/components/crm/field-choices.js';
import { readImportCsv } from '../../client/components/crm/import-csv.js';
import { mergePick } from '../../client/components/crm/lead-merge-picks.js';
import { crmText } from '../helpers/crm-client.js';

// The rules shared by a record's form and its in-place editing, the CSV
// import's reading of a file, and the owner a lead merge sends.

// The CRM's real wording, as a form passes it.
const { text } = await crmText();

const meta = {
  userId: 'rep',
  users: [
    {
      id: 'rep',
      name: 'Riley',
      roles: ['sales-representative'],
      disabled: false,
      canApprove: false,
    },
    {
      id: 'boss',
      name: 'Morgan',
      roles: ['sales-manager'],
      disabled: false,
      canApprove: true,
    },
    {
      id: 'ops',
      name: 'Olive',
      roles: ['sales-operations'],
      disabled: false,
      canApprove: false,
    },
  ],
  settings: {
    options: { type: ['partner'], companyType: ['customer', 'reseller'] },
  },
} as unknown as Metadata;

describe('fieldChoices', () => {
  it('offers an approval only to those who may approve it', () => {
    const field: Field = {
      key: 'approverId',
      type: 'relation',
      relation: 'users',
    };
    expect(fieldChoices('approvals', field, meta, text)).toEqual([
      { value: 'boss', label: 'Morgan' },
    ]);
  });

  it("reads a company's type from its own options", () => {
    const field: Field = { key: 'type', type: 'select', options: ['x'] };
    expect(
      fieldChoices('companies', field, meta, text).map((c) => c.value),
    ).toEqual(['customer', 'reseller']);
    expect(
      fieldChoices('leads', field, meta, text).map((c) => c.value),
    ).toEqual(['partner']);
  });
});

describe('readImportCsv', () => {
  const fields: Field[] = [
    { key: 'name', type: 'text' },
    { key: 'phone', type: 'text' },
    { key: 'email', type: 'email' },
    { key: 'tags', type: 'multi' },
  ];
  const code = (source: string): string => {
    try {
      readImportCsv(source, fields);
    } catch (error) {
      return errorCode(error).code;
    }
    return '';
  };

  it("keeps the file's column order when a row leaves a cell empty", () => {
    const { header, records } = readImportCsv(
      'name,phone,email\nAda,,ada@example.com\nBob,123,\n',
      fields,
    );
    expect(header).toEqual(['name', 'phone', 'email']);
    expect(records).toEqual([
      { name: 'Ada', email: 'ada@example.com' },
      { name: 'Bob', phone: '123' },
    ]);
  });

  it('names why a file cannot be imported', () => {
    expect(code('name,unknown\nAda,1')).toBe('importColumns');
    expect(code('name,name\nAda,Ada')).toBe('importColumns');
    expect(code('name,phone\n')).toBe('importLimit');
    expect(code('')).toBe('importLimit');
    expect(code('name,phone\nAda')).toBe('invalidCsv');
    expect(code('name,tags\nAda,[oops')).toBe('invalidCsv');
    expect(code('name\n"Ada')).toBe('invalidCsv');
  });
});

describe('mergePick', () => {
  const data = {
    leads: [
      { id: 'a', ownerId: 'rep' },
      { id: 'b', ownerId: 'other' },
    ],
    picks: { ownerId: 'b', name: 'b' },
  };

  it("sends the kept lead's owner when the reader may not hand it to another", () => {
    expect(mergePick('ownerId', data, 'a', {}, { userId: 'rep' })).toBe('a');
    expect(mergePick('name', data, 'a', {}, { userId: 'rep' })).toBe('b');
  });

  it('sends the picked owner for whoever may assign leads', () => {
    expect(
      mergePick('ownerId', data, 'a', {}, { userId: 'rep', assign: true }),
    ).toBe('b');
  });
});

it("words a client's own failure by its code, not as a server error", () => {
  expect(errorCode(new CrmClientError('mailNotSent')).code).toBe('mailNotSent');
});
