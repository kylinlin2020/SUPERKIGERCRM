import type { ApiCall } from '@nocobase/app-testing/client';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import type { Metadata } from '../../client/components/crm/api.js';
import { csvCell, parseCsv } from '../../client/components/crm/csv.js';
import {
  customColumn,
  packCustomColumns,
  withCustomColumns,
} from '../../client/components/crm/custom-field-values.js';
import { readImportCsv } from '../../client/components/crm/import-csv.js';
import type { CustomField } from '../../server/providers/crm/custom-fields.js';
import { definitions } from '../../server/providers/crm/schema.js';
import { renderCrm } from '../helpers/crm-client.js';

// A custom field travels through a CSV file under its label: exported in
// its column, read back from it on import and sent as the record's
// `customFields`.

const region: CustomField = {
  key: 'cf_csvregn1',
  label: 'Region',
  type: 'select',
  options: ['North', 'South'],
};
const tags: CustomField = {
  key: 'cf_csvtags1',
  label: 'Tags',
  type: 'multi',
  options: ['Retail', 'Online'],
};
// Labelled as one of the CRM's own columns, so under its key instead.
const site: CustomField = { key: 'cf_csvsite1', label: 'website', type: 'url' };
const custom = [region, tags, site];
const ownColumns = definitions.companies.fields.map((f) => f.key);

const writes: ApiCall[] = [];
const api = vi.fn((call: ApiCall): unknown => {
  if (call.method === 'GET') return undefined;
  writes.push(call);
  return { data: [] };
});
const metadata = {
  customFields: { companies: custom, contacts: [] },
  permissions: {
    companies: { create: { fields: '*' }, read: { fields: '*' } },
  } as unknown as Metadata['permissions'],
};

const { ImportDialog } =
  await import('../../client/components/crm/import-export.js');

it('names each custom column by its label, or its key where that is taken', () => {
  expect(custom.map((f) => customColumn(f, ownColumns))).toEqual([
    'Region',
    'Tags',
    'cf_csvsite1',
  ]);
});

it('reads back what it exported', () => {
  const record = {
    id: 'c1',
    name: 'Acme',
    customFields: {
      [region.key]: 'North',
      [tags.key]: ['Retail', 'Online'],
      [site.key]: 'https://acme.example',
    },
  };
  const columns = ['name', ...custom.map((f) => customColumn(f, ownColumns))];
  const row = withCustomColumns(record, custom, ownColumns);
  const file = [columns, columns.map((c) => row[c])]
    .map((cells) => cells.map(csvCell).join(','))
    .join('\r\n');
  expect(parseCsv(file)[1]).toEqual([
    'Acme',
    'North',
    '["Retail","Online"]',
    'https://acme.example',
  ]);
  const fields = [
    ...definitions.companies.fields,
    ...custom.map((f) => ({
      key: customColumn(f, ownColumns),
      type: 'text' as const,
    })),
  ];
  const [read] = readImportCsv(file, fields).records;
  expect(packCustomColumns(read, custom, ownColumns)).toEqual({
    name: 'Acme',
    customFields: record.customFields,
  });
});

it('takes a multi field’s choices separated by commas or semicolons', () => {
  expect(
    packCustomColumns(
      { name: 'Acme', Tags: 'Retail；Online, ' },
      custom,
      ownColumns,
    ),
  ).toEqual({
    name: 'Acme',
    customFields: { [tags.key]: ['Retail', 'Online'] },
  });
  // A row without custom columns sends no `customFields`.
  expect(packCustomColumns({ name: 'Acme' }, custom, ownColumns)).toEqual({
    name: 'Acme',
  });
});

it('imports a file with custom columns as the records’ custom values', async () => {
  const user = userEvent.setup();
  await renderCrm(<ImportDialog entity='companies' onClose={vi.fn()} />, {
    api,
    metadata,
  });
  await user.upload(
    await screen.findByLabelText('Import CSV'),
    new File(
      [
        'name,Region,Tags,cf_csvsite1\nAcme,North,"Retail; Online",https://acme.example\n',
      ],
      'companies.csv',
      { type: 'text/csv' },
    ),
  );
  // Previewed under the fields' labels.
  const table = await screen.findByRole('table');
  expect(
    within(table)
      .getAllByRole('columnheader')
      .map((c) => c.textContent),
  ).toEqual(['Name', 'Region', 'Tags', 'website']);
  await user.click(screen.getByRole('button', { name: 'Confirm' }));
  await waitFor(() =>
    expect(writes).toEqual([
      expect.objectContaining({
        method: 'POST',
        path: 'companies/import',
        json: {
          rows: [
            {
              name: 'Acme',
              customFields: {
                [region.key]: 'North',
                [tags.key]: ['Retail', 'Online'],
                [site.key]: 'https://acme.example',
              },
            },
          ],
        },
      }),
    ]),
  );
});
