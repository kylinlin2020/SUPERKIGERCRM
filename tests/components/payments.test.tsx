import type { ApiCall } from '@nocobase/app-testing/client';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  CrmRecord,
  EntityDefinition,
  Metadata,
} from '../../client/components/crm/api.js';
import { money } from '../../client/components/crm/api.js';
import { paymentBalance } from '../../client/components/crm/payment-balance.js';
import CrmListPage from '../../client/pages/crm-list.js';
import EntityDetail from '../../client/pages/crm-entity-detail.js';
import { definitions } from '../../server/providers/crm/schema.js';
import { renderCrm } from '../helpers/crm-client.js';

// The CRM's payment receipts (client/pages/crm-list.tsx, crm-entity-detail.tsx,
// components/crm/payment.tsx): their list, a receipt created from it, and the
// payments block of a sales document, with what was received against it and
// what is still outstanding. The payments definition is the test's own, so
// nothing depends on the server's payments schema being merged.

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

const paymentDefinition: EntityDefinition = {
  table: 'crmPayments',
  statuses: [],
  columns: ['name', 'amount', 'currency', 'method', 'receivedAt'],
  fields: [
    { key: 'name', type: 'text', required: true },
    { key: 'amount', type: 'number', required: true },
    {
      key: 'currency',
      type: 'select',
      required: true,
      options: ['USD', 'EUR', 'CNY'],
    },
    {
      key: 'method',
      type: 'select',
      required: true,
      options: ['bankTransfer', 'cash', 'letterOfCredit', 'other'],
    },
    // Left optional here so the form saves without picking a day; the
    // server may require one.
    { key: 'receivedAt', type: 'date' },
    { key: 'salesDocumentId', type: 'relation', relation: 'salesDocuments' },
    { key: 'companyId', type: 'relation', relation: 'companies' },
    { key: 'reference', type: 'text' },
    { key: 'notes', type: 'textarea' },
    { key: 'attachments', type: 'files' },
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
  definitions: { ...definitions, payments: paymentDefinition },
  users: [person],
  permissions: {
    payments: {
      read: { fields: '*' },
      create: { fields: '*' },
      update: { fields: '*' },
      delete: true,
    },
    salesDocuments: {
      read: { fields: '*' },
      create: { fields: '*' },
      update: { fields: '*' },
    },
  } as unknown as Metadata['permissions'],
};

const at = '2026-12-19T01:00:00.000Z';
const payment = (overrides: Partial<CrmRecord>): CrmRecord => ({
  id: 'pay-1',
  name: 'Payment',
  amount: 0,
  currency: 'USD',
  method: 'bankTransfer',
  receivedAt: '2026-12-15',
  salesDocumentId: 'doc-1',
  ownerId: 'rep',
  createdById: 'rep',
  createdAt: at,
  updatedAt: at,
  ...overrides,
});
const deposit = payment({ id: 'pay-1', name: 'Deposit', amount: 100 });
const balance = payment({
  id: 'pay-2',
  name: 'Balance',
  amount: 50,
  currency: 'EUR',
  method: 'cash',
  receivedAt: '2026-12-16',
});

// The sales document the payments are read against (its page, its total in
// its currency).
const document = {
  id: 'doc-1',
  name: 'QT-20261219-0001',
  number: 'QT-20261219-0001',
  kind: 'quotation',
  status: 'draft',
  currency: 'USD',
  ownerId: 'rep',
  createdById: 'rep',
  items: [{ name: 'Widget', quantity: 2, unitPrice: 100, amount: 200 }],
  subtotal: 200,
  discountAmount: 0,
  taxAmount: 45,
  total: 245,
  notes: '',
  terms: '',
  attachments: [],
  createdAt: at,
  updatedAt: at,
};

const state = {
  payments: [deposit, balance],
  receipt: { ...deposit },
  // What the payment's receipt is called, once issued.
  receiptTitles: {} as Record<string, string>,
  // The receipt request failing, as the server refuses it.
  receiptFails: false,
};
const api = vi.fn((call: ApiCall): unknown => {
  const { method, path } = call;
  if (method === 'GET' && path === 'payments')
    return {
      data: state.payments,
      meta: {
        total: state.payments.length,
        page: 1,
        pageSize: 20,
        titles: {},
        names: {},
      },
    };
  if (method === 'POST' && path === 'payments')
    return { data: { id: 'pay-3', ...(call.json as object) } };
  if (method === 'POST' && path === 'payments/pay-1/receipt') {
    if (state.receiptFails) throw new Error('The receipt could not be issued');
    // The server's answer: the receipt, linked back from the payment.
    const issued: CrmRecord = {
      id: 'doc-9',
      name: 'RC-20261219-0001',
      kind: 'receipt',
      total: 100,
      currency: 'USD',
      createdAt: at,
      updatedAt: at,
    };
    state.receipt = { ...state.receipt, receiptId: issued.id };
    state.receiptTitles = { 'doc-9': 'RC-20261219-0001' };
    return { data: issued };
  }
  if (method === 'GET' && path === 'payments/pay-1')
    return {
      data: {
        record: state.receipt,
        titles: { 'doc-1': 'QT-20261219-0001', ...state.receiptTitles },
        names: {},
        related: {},
        relatedTotals: {},
        history: [],
        historyTotal: 0,
        permissions: { edit: true, delete: true, approve: false },
      },
    };
  if (method === 'GET' && path === 'payments/pay-1/comments/attachments')
    return { data: [] };
  if (method === 'PATCH' && path === 'payments/pay-1') {
    state.receipt = { ...state.receipt, ...(call.json as object) };
    return { data: state.receipt };
  }
  if (method === 'GET' && path === 'salesDocuments/doc-1')
    return {
      data: {
        record: document,
        titles: {},
        names: {},
        related: {},
        relatedTotals: {},
        history: [],
        historyTotal: 0,
        permissions: { edit: true, delete: true, approve: false },
      },
    };
  if (
    method === 'GET' &&
    path === 'salesDocuments/doc-1/comments/attachments'
  )
    return { data: [] };
  return undefined;
});

// The long text's fold measures itself; jsdom has no observer to do so.
class NoResizeObserver {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}

const renderList = (): Promise<unknown> =>
  renderCrm(
    <Routes>
      <Route path='/:entity' element={<CrmListPage />} />
    </Routes>,
    { api, route: '/payments', metadata },
  );

const renderDocument = (): Promise<unknown> =>
  renderCrm(
    <Routes>
      <Route
        path='/:entity/:id/*'
        element={<EntityDetail entity='salesDocuments' id='doc-1' />}
      />
    </Routes>,
    { api, route: '/salesDocuments/doc-1', metadata },
  );

const renderPayment = (): Promise<unknown> =>
  renderCrm(
    <Routes>
      <Route
        path='/:entity/:id/*'
        element={<EntityDetail entity='payments' id='pay-1' />}
      />
    </Routes>,
    { api, route: '/payments/pay-1', metadata },
  );

// What Testing Library reads: it folds the narrow no-break space money()
// puts after the currency into an ordinary space.
const shown = (value: number, currency = 'USD'): string =>
  money(value, currency, 'en-US').replace(/\u202f/g, ' ');

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', NoResizeObserver);
  api.mockClear();
  state.payments = [deposit, balance];
  state.receipt = { ...deposit };
  state.receiptTitles = {};
  state.receiptFails = false;
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe('a document\'s payment balance', () => {
  it('counts only the payments in the document\'s currency and names the others', () => {
    expect(paymentBalance(state.payments, 'USD', 245)).toEqual({
      received: 100,
      outstanding: 145,
      otherCurrencies: ['EUR'],
    });
    expect(
      paymentBalance([deposit, payment({ id: 'pay-4', amount: 45 })], 'USD', 245),
    ).toEqual({ received: 145, outstanding: 100, otherCurrencies: [] });
  });

  it('leaves an unreadable amount out and may show an overpayment', () => {
    const unreadable = payment({
      id: 'pay-5',
      amount: 'not a number' as unknown as number,
    });
    expect(paymentBalance([unreadable], 'USD', 245)).toEqual({
      received: 0,
      outstanding: 245,
      otherCurrencies: [],
    });
    expect(paymentBalance([payment({ amount: 300 })], 'USD', 245)).toEqual({
      received: 300,
      outstanding: -55,
      otherCurrencies: [],
    });
  });
});

describe('the payments list', () => {
  it("lists a payment by its name, amount in its currency, method and day", async () => {
    await renderList();
    const row = await screen.findByRole('row', { name: /Deposit/ });
    expect(within(row).getByText(shown(100))).toBeTruthy();
    expect(within(row).getByText('Bank transfer')).toBeTruthy();
    expect(within(row).getByText('2026-12-15')).toBeTruthy();
    // Another currency is drawn in its own.
    const second = screen.getByRole('row', { name: /Balance/ });
    expect(within(second).getByText(shown(50, 'EUR'))).toBeTruthy();
    expect(within(second).getByText('Cash')).toBeTruthy();
    // No separate currency column repeating the amount's.
    expect(screen.queryByRole('columnheader', { name: 'Currency' })).toBeNull();
    for (const name of ['Name', 'Amount', 'Payment method', 'Received on'])
      expect(screen.getByRole('columnheader', { name })).toBeTruthy();
    // Creating one is offered from the header.
    expect(screen.getByRole('button', { name: 'New payment' })).toBeTruthy();
  });

  it('creates a payment with the fields the form offers', async () => {
    await renderList();
    await userEvent.click(
      await screen.findByRole('button', { name: 'New payment' }),
    );
    await userEvent.type(await screen.findByLabelText('Name'), 'Deposit');
    await userEvent.type(screen.getByLabelText('Amount'), '100');
    // A receipt starts in the company's currency.
    expect(screen.getByRole('combobox', { name: 'Currency' })).toHaveTextContent(
      'USD',
    );
    await userEvent.click(
      screen.getByRole('combobox', { name: 'Payment method' }),
    );
    await userEvent.click(
      await screen.findByRole('option', { name: 'Bank transfer' }),
    );
    await userEvent.type(screen.getByLabelText('Reference'), 'TT-001');
    await userEvent.click(
      screen.getByRole('button', { name: 'Save', exact: true }),
    );
    await waitFor(() =>
      expect(api).toHaveBeenCalledWith({
        method: 'POST',
        path: 'payments',
        json: expect.objectContaining({
          name: 'Deposit',
          amount: 100,
          currency: 'USD',
          method: 'bankTransfer',
          reference: 'TT-001',
        }),
      }),
    );
  });
});

describe('the payment page', () => {
  it('reads a receipt and edits a field in place', async () => {
    await renderPayment();
    // Its heading is its name; the particulars read the rest.
    expect(await screen.findByText('Bank transfer')).toBeTruthy();
    expect(screen.getByText(shown(100))).toBeTruthy();
    expect(screen.getByText('2026-12-15')).toBeTruthy();
    expect(
      screen.getByRole('link', { name: 'QT-20261219-0001' }),
    ).toHaveAttribute('href', '/salesDocuments/doc-1');
    // A field is edited where it reads: double-click opens it, Enter saves
    // that field alone.
    await userEvent.dblClick(screen.getByRole('button', { name: 'Reference' }));
    await userEvent.type(
      screen.getByRole('textbox', { name: 'Reference' }),
      'TT-002{Enter}',
    );
    await waitFor(() =>
      expect(api).toHaveBeenCalledWith({
        method: 'PATCH',
        path: 'payments/pay-1',
        json: { reference: 'TT-002' },
      }),
    );
    expect(await screen.findByText('TT-002')).toBeTruthy();
  });

  it('issues its receipt once, then links it instead of offering another', async () => {
    await renderPayment();
    await userEvent.click(
      await screen.findByRole('button', { name: 'Generate receipt' }),
    );
    // The payment's own receipt operation, which the server makes idempotent.
    await waitFor(() =>
      expect(api).toHaveBeenCalledWith({
        method: 'POST',
        path: 'payments/pay-1/receipt',
      }),
    );
    // The receipt it answered, linked to its sales document page.
    expect(
      await screen.findByRole('link', { name: 'RC-20261219-0001' }),
    ).toHaveAttribute('href', '/salesDocuments/doc-9');
    // Once linked, the button is gone: no second receipt.
    expect(
      screen.queryByRole('button', { name: 'Generate receipt' }),
    ).toBeNull();
  });

  it('shows the receipt already issued without asking for another', async () => {
    state.receipt = { ...deposit, receiptId: 'doc-9' };
    state.receiptTitles = { 'doc-9': 'RC-20261219-0001' };
    await renderPayment();
    expect(
      await screen.findByRole('link', { name: 'RC-20261219-0001' }),
    ).toHaveAttribute('href', '/salesDocuments/doc-9');
    expect(
      screen.queryByRole('button', { name: 'Generate receipt' }),
    ).toBeNull();
    expect(
      api.mock.calls.some(
        ([call]) =>
          (call as ApiCall).method === 'POST' &&
          (call as ApiCall).path === 'payments/pay-1/receipt',
      ),
    ).toBe(false);
  });

  it('says what failed and keeps the receipt to try again', async () => {
    state.receiptFails = true;
    await renderPayment();
    await userEvent.click(
      await screen.findByRole('button', { name: 'Generate receipt' }),
    );
    expect(await screen.findByRole('alert')).toBeTruthy();
    // Nothing was issued: the button is still there, no receipt linked.
    expect(
      screen.getByRole('button', { name: 'Generate receipt' }),
    ).toBeTruthy();
    expect(screen.queryByRole('link', { name: /RC-/ })).toBeNull();
  });
});

describe('a sales document\'s payments', () => {
  it('lists its receipts, the received sum and what is still outstanding', async () => {
    await renderDocument();
    const block = (
      await screen.findByRole('heading', { name: 'Payments' })
    ).closest('section') as HTMLElement;
    expect(await within(block).findByText('Deposit')).toBeTruthy();
    expect(within(block).getByText('Balance')).toBeTruthy();
    // The USD receipts only: 100 received of the 245 total, 145 left.
    const received = within(block).getByText('Received');
    expect(
      within(received.nextElementSibling as HTMLElement).getByText(
        shown(100),
      ),
    ).toBeTruthy();
    const outstanding = within(block).getByText('Outstanding');
    expect(
      within(outstanding.nextElementSibling as HTMLElement).getByText(
        shown(145),
      ),
    ).toBeTruthy();
    // The EUR receipt is shown in its currency and named as not counted.
    expect(within(block).getByText(shown(50, 'EUR'))).toBeTruthy();
    expect(
      within(block).getByText('Also received in EUR, not counted above.'),
    ).toBeTruthy();
  });

  it('adds a receipt already tied to the document, in its currency', async () => {
    await renderDocument();
    const block = (
      await screen.findByRole('heading', { name: 'Payments' })
    ).closest('section') as HTMLElement;
    await userEvent.click(
      within(block).getByRole('button', { name: 'Add payment' }),
    );
    // The form opens with the document picked and its currency.
    expect(await screen.findByLabelText('Name')).toBeTruthy();
    expect(screen.getByRole('combobox', { name: 'Currency' })).toHaveTextContent(
      'USD',
    );
    expect(screen.getByRole('combobox', { name: 'Sales document' })).toHaveTextContent(
      'QT-20261219-0001',
    );
    await userEvent.type(screen.getByLabelText('Name'), 'Deposit');
    await userEvent.type(screen.getByLabelText('Amount'), '100');
    await userEvent.click(
      screen.getByRole('combobox', { name: 'Payment method' }),
    );
    await userEvent.click(
      await screen.findByRole('option', { name: 'Bank transfer' }),
    );
    await userEvent.click(
      screen.getByRole('button', { name: 'Save', exact: true }),
    );
    await waitFor(() =>
      expect(api).toHaveBeenCalledWith({
        method: 'POST',
        path: 'payments',
        json: expect.objectContaining({
          name: 'Deposit',
          amount: 100,
          currency: 'USD',
          method: 'bankTransfer',
          salesDocumentId: 'doc-1',
        }),
      }),
    );
  });
});
