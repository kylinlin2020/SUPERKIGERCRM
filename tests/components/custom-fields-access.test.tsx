import { screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import type { Metadata } from '../../client/components/crm/api.js';
import type { CustomField } from '../../server/providers/crm/custom-fields.js';
import { renderCrm } from '../helpers/crm-client.js';

// A reader sees and writes the custom fields only where their permission
// set gives them the record's `customFields` field.

const zone: CustomField = {
  key: 'cf_permzone',
  label: 'Zone',
  type: 'select',
  options: ['North', 'South'],
};
const company = {
  id: 'c1',
  name: 'Acme',
  ownerId: 'u1',
  customFields: { [zone.key]: 'North' },
};
const everything = [
  'name',
  'ownerId',
  'industry',
  'status',
  'source',
  'customFields',
];
const without = everything.filter((f) => f !== 'customFields');
const metadataWith = (fields: string[]) => ({
  customFields: { companies: [zone], contacts: [] },
  permissions: {
    companies: {
      read: { fields },
      create: { fields },
      update: { fields, all: true },
    },
  } as unknown as Metadata['permissions'],
});
const api = vi.fn(() => undefined);

const { CustomFieldRows } =
  await import('../../client/components/crm/custom-fields.js');
const { RecordForm } = await import('../../client/components/crm/form.js');

it('shows the custom rows to a reader of the field, and none to another', async () => {
  const shown = await renderCrm(
    <CustomFieldRows entity='companies' record={company} editable />,
    { api, metadata: metadataWith(everything) },
  );
  expect(await screen.findByText('Zone')).toBeTruthy();
  expect(screen.getByText('North')).toBeTruthy();
  shown.unmount();
  await renderCrm(
    <CustomFieldRows entity='companies' record={company} editable />,
    { api, metadata: metadataWith(without) },
  );
  expect(screen.queryByText('Zone')).toBeNull();
  expect(screen.queryByText('North')).toBeNull();
});

it('asks for the custom fields in a form only where the reader may write them', async () => {
  const shown = await renderCrm(
    <RecordForm entity='companies' onClose={vi.fn()} />,
    { api, metadata: metadataWith(everything) },
  );
  expect(await screen.findByText('Zone')).toBeTruthy();
  shown.unmount();
  await renderCrm(<RecordForm entity='companies' onClose={vi.fn()} />, {
    api,
    metadata: metadataWith(without),
  });
  expect(await screen.findByLabelText(/Company name|Name/u)).toBeTruthy();
  expect(screen.queryByText('Zone')).toBeNull();
});
