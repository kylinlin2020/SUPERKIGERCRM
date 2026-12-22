import type { ApiCall } from '@nocobase/app-testing/client';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import {
  writableField,
  type Metadata,
} from '../../client/components/crm/api.js';
import { parseCsv } from '../../client/components/crm/csv.js';
import CrmListPage from '../../client/pages/crm-list.js';
import { renderCrm } from '../helpers/crm-client.js';

// Importing and exporting a CSV file carries only what a client may write:
// a field the server fills in (readOnly) or keeps (serverOwned) is left out
// of the template, and a file that carries one has it dropped rather than
// submitted.

const writes: ApiCall[] = [];
const api = vi.fn((call: ApiCall): unknown => {
  if (call.method === 'GET') return undefined;
  writes.push(call);
  return { data: [] };
});
const metadata = {
  permissions: {
    salesDocuments: { create: { fields: '*' }, read: { fields: '*' } },
  } as unknown as Metadata['permissions'],
};

const { ImportDialog } =
  await import('../../client/components/crm/import-export.js');

// Downloading goes through a blob URL, kept here so the test can read it.
let downloaded: Blob | undefined;
const createObjectURL = vi.fn((blob: Blob): string => {
  downloaded = blob;
  return 'blob:test';
});
const revokeObjectURL = vi.fn();
const url = URL as unknown as {
  createObjectURL?: (blob: Blob) => string;
  revokeObjectURL?: (url: string) => void;
};
const original = { create: url.createObjectURL, revoke: url.revokeObjectURL };
let click: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  writes.length = 0;
  downloaded = undefined;
  url.createObjectURL = createObjectURL;
  url.revokeObjectURL = revokeObjectURL;
  // jsdom cannot follow a download link.
  click = vi
    .spyOn(HTMLAnchorElement.prototype, 'click')
    .mockImplementation(() => undefined);
});
afterEach(() => {
  url.createObjectURL = original.create;
  url.revokeObjectURL = original.revoke;
  click.mockRestore();
});

it('leaves a field the server fills in or keeps out of the template', async () => {
  const user = userEvent.setup();
  await renderCrm(<ImportDialog entity='salesDocuments' onClose={vi.fn()} />, {
    api,
    metadata,
  });
  await user.click(
    await screen.findByRole('button', { name: 'Download template' }),
  );
  expect(downloaded).toBeDefined();
  const [header] = parseCsv(await downloaded!.text());
  // The document's own writable fields are there...
  expect(header).toContain('kind');
  expect(header).toContain('notes');
  // ...while the number the server generates and the fields it keeps are not.
  expect(header).not.toContain('number');
  expect(header).not.toContain('paidAmount');
  expect(header).not.toContain('paymentStatus');
});

it('drops a column the server owns instead of submitting it', async () => {
  const user = userEvent.setup();
  await renderCrm(<ImportDialog entity='salesDocuments' onClose={vi.fn()} />, {
    api,
    metadata,
  });
  await user.upload(
    await screen.findByLabelText('Import CSV'),
    new File(
      [
        'notes,number,paidAmount,paymentStatus\nFirst shipment,QT-1,10,unpaid\n',
      ],
      'documents.csv',
      { type: 'text/csv' },
    ),
  );
  // The preview names the columns the import keeps, not the dropped ones.
  const table = await screen.findByRole('table');
  expect(
    within(table)
      .getAllByRole('columnheader')
      .map((c) => c.textContent),
  ).toEqual(['Notes']);
  await user.click(screen.getByRole('button', { name: 'Confirm' }));
  await waitFor(() =>
    expect(writes).toEqual([
      expect.objectContaining({
        method: 'POST',
        path: 'salesDocuments/import',
        json: { rows: [{ notes: 'First shipment' }] },
      }),
    ]),
  );
});

it('leaves a field the server fills in or keeps out of the export', async () => {
  const user = userEvent.setup();
  const document = {
    id: 'd1',
    name: 'QT-1',
    kind: 'quotation',
    notes: 'First shipment',
    number: 'QT-1',
    paidAmount: 10,
    paymentStatus: 'unpaid',
  };
  const exportApi = vi.fn((call: ApiCall): unknown => {
    if (call.method !== 'GET') return undefined;
    if (call.path === 'salesDocuments/export') return { data: [document] };
    if (call.path === 'salesDocuments')
      return {
        data: [document],
        meta: { total: 1, page: 1, pageSize: 20, titles: {}, names: {} },
      };
    return undefined;
  });
  await renderCrm(
    <Routes>
      <Route path='/:entity' element={<CrmListPage />} />
    </Routes>,
    {
      route: '/salesDocuments',
      api: exportApi,
      metadata: {
        export: true,
        permissions: {
          salesDocuments: { read: { fields: '*' } },
        } as unknown as Metadata['permissions'],
      },
    },
  );
  await user.click(await screen.findByRole('button', { name: 'Export CSV' }));
  await waitFor(() => expect(downloaded).toBeDefined());
  const [header] = parseCsv(await downloaded!.text());
  expect(header).toContain('kind');
  expect(header).toContain('notes');
  expect(header).not.toContain('number');
  expect(header).not.toContain('paidAmount');
  expect(header).not.toContain('paymentStatus');
});

it('counts a field the server fills in or keeps as not writable', () => {
  expect(writableField({ key: 'number', type: 'text', readOnly: true })).toBe(
    false,
  );
  expect(
    writableField({ key: 'paidAmount', type: 'number', serverOwned: true }),
  ).toBe(false);
  expect(writableField({ key: 'notes', type: 'textarea' })).toBe(true);
});
