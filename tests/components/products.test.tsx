import type { ApiCall } from '@nocobase/app-testing/client';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  EntityDefinition,
  Metadata,
} from '../../client/components/crm/api.js';
import { money } from '../../client/components/crm/api.js';
import CrmListPage from '../../client/pages/crm-list.js';
import EntityDetail from '../../client/pages/crm-entity-detail.js';
import { definitions } from '../../server/providers/crm/schema.js';
import { renderCrm } from '../helpers/crm-client.js';

// No mail in these pages: the Mail plugin needs the application root, which
// these tests do not mount.
vi.mock('../../client/components/crm/mail.js', async (importOriginal) => ({
  ...(await importOriginal<
    typeof import('../../client/components/crm/mail.js')
  >()),
  useMailSetup: () => ({
    can: false,
    companies: [],
    providers: [],
    senders: [],
    loading: false,
  }),
}));

// The product catalogue (client/pages/crm-list.tsx, crm-entity-detail.tsx):
// its list, and a product created from it. The definition is the test's own,
// so nothing depends on the server's products schema being merged.

const productDefinition: EntityDefinition = {
  table: 'crmProducts',
  statuses: [],
  columns: ['sku', 'name', 'unitPrice', 'currency', 'active'],
  fields: [
    { key: 'sku', type: 'text', required: true },
    { key: 'name', type: 'text', required: true },
    { key: 'spec', type: 'text' },
    { key: 'hsCode', type: 'text' },
    { key: 'unit', type: 'text' },
    { key: 'currency', type: 'select', required: true, options: ['USD', 'CNY'] },
    { key: 'unitPrice', type: 'number', required: true },
    { key: 'stockQuantity', type: 'number' },
    { key: 'description', type: 'textarea' },
    { key: 'active', type: 'boolean', required: true },
  ],
};

const person = {
  id: 'rep',
  name: 'Riley Rep',
  roles: ['sales-representative'],
  disabled: false,
  canApprove: false,
};
const metadata: Partial<Metadata> = {
  definitions: {
    ...definitions,
    products: productDefinition,
  } as Metadata['definitions'],
  users: [person],
  permissions: {
    products: {
      read: { fields: '*' },
      create: { fields: '*' },
      update: { fields: '*' },
      delete: true,
    },
  } as unknown as Metadata['permissions'],
};

const at = '2026-12-19T01:00:00.000Z';
const widget = {
  id: 'prod-1',
  sku: 'SKU-100',
  name: 'Blue widget',
  spec: '10 cm',
  hsCode: '8471.30',
  unit: 'PCS',
  currency: 'USD',
  unitPrice: 120,
  stockQuantity: 120,
  description: '',
  active: true,
  ownerId: 'rep',
  createdById: 'rep',
  createdAt: at,
  updatedAt: at,
};
const retired = {
  ...widget,
  id: 'prod-2',
  sku: 'SKU-200',
  name: 'Old gadget',
  unitPrice: 35,
  stockQuantity: 0,
  active: false,
};

// The catalogue entry as last saved: a PATCH settles it, so the page read
// again after one shows what was saved.
const state = { product: { ...widget } as Record<string, unknown> };
const api = vi.fn((call: ApiCall): unknown => {
  const { method, path } = call;
  if (method === 'GET' && path === 'products')
    return {
      data: [state.product, retired],
      meta: { total: 2, page: 1, pageSize: 20, titles: {}, names: {} },
    };
  if (method === 'POST' && path === 'products')
    return { data: { id: 'prod-3', ...(call.json as object) } };
  if (method === 'GET' && path === 'products/prod-1')
    return {
      data: {
        record: state.product,
        titles: {},
        names: {},
        related: {},
        relatedTotals: {},
        history: [],
        historyTotal: 0,
        permissions: { edit: true, delete: true, approve: false },
      },
    };
  if (method === 'GET' && path === 'products/prod-1/comments/attachments')
    return { data: [] };
  if (method === 'PATCH' && path === 'products/prod-1') {
    state.product = { ...state.product, ...(call.json as object) };
    return { data: state.product };
  }
  return undefined;
});

const renderList = () =>
  renderCrm(
    <Routes>
      <Route path='/:entity' element={<CrmListPage />} />
    </Routes>,
    { api, route: '/products', metadata },
  );

const renderDetail = () =>
  renderCrm(
    <Routes>
      <Route
        path='/:entity/:id/*'
        element={<EntityDetail entity='products' id='prod-1' />}
      />
    </Routes>,
    { api, route: '/products/prod-1', metadata },
  );

// What Testing Library reads: it folds the narrow no-break space money()
// puts after the currency into an ordinary space.
const shown = (value: number): string =>
  money(value, 'USD', 'en-US').replace(/\u202f/g, ' ');

beforeEach(() => {
  api.mockClear();
  state.product = { ...widget };
});

describe('the products list', () => {
  it('lists a product by its SKU, name, price in its currency and whether it is active', async () => {
    await renderList();
    const row = await screen.findByRole('row', { name: /SKU-100/ });
    expect(within(row).getByText('Blue widget')).toBeTruthy();
    // The price with its currency, in one column.
    expect(within(row).getByText(shown(120))).toBeTruthy();
    // The stock in its unit of measure, in a column of its own even though
    // the definition does not list it among its columns.
    expect(within(row).getByText('120 PCS')).toBeTruthy();
    expect(within(row).getByText('Yes')).toBeTruthy();
    // A retired product says so.
    const old = screen.getByRole('row', { name: /SKU-200/ });
    expect(within(old).getByText('No')).toBeTruthy();
    // No separate currency column repeating it.
    expect(screen.queryByRole('columnheader', { name: 'Currency' })).toBeNull();
    for (const name of ['SKU', 'Name', 'Unit price', 'Stock quantity', 'Active'])
      expect(screen.getByRole('columnheader', { name })).toBeTruthy();
    // The page is the catalogue's, and creating one is offered from it.
    expect(
      screen.getByRole('button', { name: 'New product' }),
    ).toBeTruthy();
  });

  it('creates a product with every field the form offers', async () => {
    await renderList();
    await userEvent.click(
      await screen.findByRole('button', { name: 'New product' }),
    );
    await userEvent.type(await screen.findByLabelText('SKU'), 'SKU-300');
    await userEvent.type(screen.getByLabelText('Name'), 'Green widget');
    await userEvent.type(screen.getByLabelText('Specification'), '20 cm');
    await userEvent.type(screen.getByLabelText('HS code'), '8471.90');
    await userEvent.type(screen.getByLabelText('Unit'), 'SET');
    await userEvent.click(screen.getByRole('combobox', { name: 'Currency' }));
    await userEvent.click(await screen.findByRole('option', { name: 'USD' }));
    await userEvent.type(screen.getByLabelText('Unit price'), '12.5');
    // The stock is the form's too, editable with the rest.
    await userEvent.type(screen.getByLabelText('Stock quantity'), '5');
    await userEvent.click(screen.getByRole('combobox', { name: 'Active' }));
    await userEvent.click(await screen.findByRole('option', { name: 'Yes' }));
    await userEvent.click(
      screen.getByRole('button', { name: 'Save', exact: true }),
    );
    await waitFor(() =>
      expect(api).toHaveBeenCalledWith({
        method: 'POST',
        path: 'products',
        json: expect.objectContaining({
          sku: 'SKU-300',
          name: 'Green widget',
          spec: '20 cm',
          hsCode: '8471.90',
          unit: 'SET',
          currency: 'USD',
          unitPrice: 12.5,
          stockQuantity: 5,
          active: true,
        }),
      }),
    );
  });
});

describe('a product page', () => {
  it('shows its stock in its unit and edits it in place', async () => {
    await renderDetail();
    // The stock with its unit, in the particulars.
    expect(await screen.findByText('120 PCS')).toBeTruthy();
    await userEvent.dblClick(
      screen.getByRole('button', { name: 'Stock quantity' }),
    );
    const input = screen.getByRole('spinbutton', { name: 'Stock quantity' });
    await userEvent.clear(input);
    await userEvent.type(input, '90{Enter}');
    // The one field is saved alone...
    await waitFor(() =>
      expect(api).toHaveBeenCalledWith({
        method: 'PATCH',
        path: 'products/prod-1',
        json: { stockQuantity: 90 },
      }),
    );
    // ...and the page read again shows what was saved.
    expect(await screen.findByText('90 PCS')).toBeTruthy();
  });
});
