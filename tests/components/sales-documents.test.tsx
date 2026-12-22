import type { ApiCall } from '@nocobase/app-testing/client';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactElement } from 'react';
import { Route, Routes, useLocation } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CrmRecord, Metadata } from '../../client/components/crm/api.js';
import { money } from '../../client/components/crm/api.js';
import CrmListPage from '../../client/pages/crm-list.js';
import EntityDetail from '../../client/pages/crm-entity-detail.js';
import { definitions } from '../../server/providers/crm/schema.js';
import { renderCrm } from '../helpers/crm-client.js';

// A sales document (a quotation or a proforma invoice): its list, its page,
// and its lines edited in place, the server recomputing the amounts.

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

const person = {
  id: 'rep',
  name: 'Riley Rep',
  roles: ['sales-representative'],
  disabled: false,
  canApprove: false,
};
// The approver a submitted document's approval waits on.
const manager = {
  id: 'manager',
  name: 'Dana Manager',
  roles: ['sales-manager'],
  disabled: false,
  canApprove: true,
};
// The shipping fields, the origin country and the document kinds the sales
// documents gain: given to the test's metadata, so it does not depend on the
// server's definitions having them yet, and not added twice once they do.
const shippingFields = [
  'portOfLoading',
  'portOfDestination',
  'vessel',
  'blNumber',
  'containerNo',
  'shippingMarks',
  'originCountry',
] as const;
const newKinds = [
  'commercialInvoice',
  'salesContract',
  'salesOrder',
  'deliveryNote',
  'certificateOfOrigin',
  'receipt',
] as const;
const baseSalesFields = definitions.salesDocuments.fields;
const salesDocumentDefinition = {
  ...definitions.salesDocuments,
  fields: [
    ...baseSalesFields
      .filter((field) => !shippingFields.some((key) => key === field.key))
      .map((field) =>
        field.key === 'kind'
          ? {
              ...field,
              options: [
                ...(field.options ?? []),
                ...newKinds.filter(
                  (kind) => !(field.options ?? []).includes(kind),
                ),
              ],
            }
          : field,
      ),
    ...shippingFields.map(
      (key) =>
        baseSalesFields.find((field) => field.key === key) ?? {
          key,
          type: 'text' as const,
        },
    ),
  ],
};
const metadata: Partial<Metadata> = {
  definitions: { ...definitions, salesDocuments: salesDocumentDefinition },
  users: [person, manager],
  permissions: {
    salesDocuments: {
      read: { fields: '*' },
      create: { fields: '*' },
      update: { fields: '*' },
      delete: true,
    },
  } as unknown as Metadata['permissions'],
};

const updatedAt = '2026-12-18T03:00:00.000Z';
const document = {
  id: 'doc-1',
  name: 'QT-20261219-0001',
  number: 'QT-20261219-0001',
  kind: 'quotation',
  status: 'draft',
  currency: 'USD',
  exchangeRate: 7.1,
  opportunityId: 'opp-1',
  companyId: 'company-1',
  contactId: 'contact-1',
  ownerId: 'rep',
  createdById: 'rep',
  validUntil: '2026-12-31T00:00:00.000Z',
  items: [
    { name: 'Widget', quantity: 2, unitPrice: 100, amount: 200 },
    { name: 'Gadget', quantity: 1, unitPrice: 50, amount: 50 },
  ],
  subtotal: 250,
  discountAmount: 10,
  taxAmount: 5,
  total: 245,
  notes: '',
  terms: '',
  attachments: [],
  createdAt: '2026-12-19T01:00:00.000Z',
  updatedAt,
};
const titles = {
  'opp-1': 'Enterprise rollout',
  'company-1': 'Acme',
  'contact-1': 'Ana Souza',
  // The document the origin link names.
  'doc-origin': 'QT-20261218-0001',
};
// A catalogue entry the lines are picked from (the products list).
const product = {
  id: 'prod-9',
  sku: 'SKU-9',
  name: 'Blue widget',
  unitPrice: 42,
  hsCode: '8471.30',
  currency: 'USD',
  active: true,
};

// An approval a document was submitted for, as the approvals list answers
// it: the latest first, waiting on its approver.
const approval: CrmRecord = {
  id: 'appr-1',
  name: 'Quotation approval QT-20261219-0001',
  salesDocumentId: 'doc-1',
  opportunityId: 'opp-1',
  topic: 'discount',
  status: 'pending',
  ownerId: 'rep',
  approverId: 'manager',
  submittedAt: '2026-12-19T02:00:00.000Z',
  createdAt: '2026-12-19T02:00:00.000Z',
  updatedAt: '2026-12-19T02:00:00.000Z',
};

// The record as last saved: a PATCH settles it, so a page read again after
// one shows what was saved. The payments and approvals read against it are
// the test's; a submission adds its approval to them, as the server would.
const state = {
  document: { ...document },
  payments: [] as CrmRecord[],
  approvals: [] as CrmRecord[],
  // Whether the convert endpoint refuses, for the failure's notice.
  convertFails: false,
  // Whether shipping refuses for want of stock.
  shipFails: false,
};
const api = vi.fn((call: ApiCall): unknown => {
  const { method, path } = call;
  if (method === 'GET' && path === 'salesDocuments/doc-1')
    return {
      data: {
        record: state.document,
        titles,
        names: {},
        related: {},
        relatedTotals: {},
        history: [],
        historyTotal: 0,
        permissions: { edit: true, delete: true, approve: false },
      },
    };
  if (method === 'GET' && path === 'salesDocuments/doc-1/comments/attachments')
    return { data: [] };
  if (method === 'GET' && path === 'salesDocuments')
    return {
      data: [state.document],
      meta: { total: 1, page: 1, pageSize: 20, titles, names: {} },
    };
  if (method === 'GET' && path === 'payments')
    return {
      data: state.payments,
      meta: {
        total: state.payments.length,
        page: 1,
        pageSize: 100,
        titles: {},
        names: {},
      },
    };
  if (method === 'GET' && path === 'products' && call.query?.pageSize === '100')
    return {
      data: {
        data: [product],
        meta: { total: 1, page: 1, pageSize: 100, titles: {}, names: {} },
      },
    };
  if (method === 'GET' && path === 'approvals')
    return {
      data: state.approvals,
      meta: {
        total: state.approvals.length,
        page: 1,
        pageSize: 20,
        titles: {},
        names: {},
      },
    };
  if (method === 'POST' && path === 'salesDocuments/doc-1/convert') {
    if (state.convertFails)
      return new Response(
        JSON.stringify({ error: { message: 'Not allowed' } }),
        { status: 500, headers: { 'content-type': 'application/json' } },
      );
    // The document made from it, as the server answers it: a new id and
    // number, the chosen kind and its origin kept.
    const kind = (call.json as { kind?: string } | undefined)?.kind;
    return {
      data: {
        ...state.document,
        id: 'doc-2',
        name: 'SO-20261220-0001',
        number: 'SO-20261220-0001',
        kind: kind ?? 'salesOrder',
        originDocumentId: 'doc-1',
      },
    };
  }
  if (method === 'POST' && path === 'salesDocuments/doc-1/ship') {
    if (state.shipFails)
      return new Response(
        JSON.stringify({
          error: {
            code: 400,
            status: 'FAILED_PRECONDITION',
            reason: 'INSUFFICIENT_STOCK',
            domain: 'crm',
            message: 'Not enough stock to ship the delivery note.',
            fieldViolations: [
              { field: 'items', description: 'Not enough stock.' },
            ],
            metadata: {
              field: 'items',
              products: [
                { name: 'Blue widget', required: 5, available: 2 },
              ],
            },
          },
        }),
        { status: 400, headers: { 'content-type': 'application/json' } },
      );
    // Shipped: the server keeps when, and the document read again shows it.
    state.document = {
      ...state.document,
      stockMovedAt: '2026-12-20T02:00:00.000Z',
    };
    return { data: state.document };
  }
  if (method === 'POST' && path === 'salesDocuments/doc-1/submitApproval') {
    // The server's answer: the waiting approval, added to the document's.
    const made = { ...approval };
    state.approvals = [made, ...state.approvals];
    return { data: made };
  }
  if (method === 'PATCH' && path === 'salesDocuments/doc-1') {
    state.document = { ...state.document, ...(call.json as object) };
    return { data: state.document };
  }
  return undefined;
});

// The long text's fold measures itself; jsdom has no observer to do so.
class NoResizeObserver {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}

function Where(): ReactElement {
  return <output data-testid='where'>{useLocation().pathname}</output>;
}

const renderList = (): Promise<unknown> =>
  renderCrm(
    <Routes>
      <Route path='/:entity' element={<CrmListPage />} />
    </Routes>,
    { api, route: '/salesDocuments', metadata },
  );

const renderDetail = (
  locale: 'en-US' | 'zh-CN' = 'en-US',
  // Sees each request as sent, headers included, which the API calls
  // answerApi takes do not carry.
  onRequest?: (request: Request) => void,
): Promise<unknown> =>
  renderCrm(
    <Routes>
      <Route
        path='/:entity/:id/*'
        element={
          <>
            <EntityDetail entity='salesDocuments' id='doc-1' />
            <Where />
          </>
        }
      />
    </Routes>,
    { api, route: '/salesDocuments/doc-1', metadata, locale, onRequest },
  );

const amount = (value: number): string => money(value, 'USD', 'en-US');
// What Testing Library reads: it folds the narrow no-break space money()
// puts after the currency into an ordinary space.
const shown = (value: number): string => amount(value).replace(/\u202f/g, ' ');
// How many times the page read the document itself.
const detailReads = (): number =>
  api.mock.calls.filter(
    ([call]) =>
      (call as ApiCall).method === 'GET' &&
      (call as ApiCall).path === 'salesDocuments/doc-1',
  ).length;

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', NoResizeObserver);
  api.mockClear();
  state.document = { ...document };
  state.payments = [];
  state.approvals = [];
  state.convertFails = false;
  state.shipFails = false;
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe('the sales documents list', () => {
  it('lists a document by its number, kind, status, total in its currency and its deal', async () => {
    await renderList();
    expect(await screen.findByText('QT-20261219-0001')).toBeTruthy();
    const row = screen.getByRole('row', { name: /QT-20261219-0001/ });
    expect(within(row).getByText('Quotation')).toBeTruthy();
    expect(within(row).getByText('Draft')).toBeTruthy();
    expect(within(row).getByText('Enterprise rollout')).toBeTruthy();
    // The total with its currency, in one column.
    expect(within(row).getByText(shown(245))).toBeTruthy();
    // No separate currency column repeating it.
    expect(screen.queryByRole('columnheader', { name: 'Currency' })).toBeNull();
    for (const name of ['Number', 'Type', 'Status', 'Total', 'Updated'])
      expect(screen.getByRole('columnheader', { name })).toBeTruthy();
    // The row's own record opens its page.
    expect(
      within(row).getByRole('link', { name: 'QT-20261219-0001' }),
    ).toHaveAttribute('href', '/salesDocuments/doc-1');
    // Creating one is offered from the header.
    expect(
      screen.getByRole('button', { name: 'New sales document' }),
    ).toBeTruthy();
  });

  it('names a commercial invoice in the list', async () => {
    state.document = { ...document, kind: 'commercialInvoice' };
    await renderList();
    const row = await screen.findByRole('row', {
      name: /QT-20261219-0001/,
    });
    expect(within(row).getByText('Commercial invoice')).toBeTruthy();
  });

  it('offers the commercial invoice and the shipping fields when a document is created', async () => {
    await renderList();
    await userEvent.click(
      await screen.findByRole('button', { name: 'New sales document' }),
    );
    // The shipping fields are the form's own, edited with the rest.
    expect(await screen.findByLabelText('Port of loading')).toBeTruthy();
    expect(screen.getByLabelText('Shipping marks')).toBeTruthy();
    await userEvent.click(
      await screen.findByRole('combobox', { name: 'Type' }),
    );
    // The select draws its list twice (trigger and popup), so any copy counts.
    expect(
      (await screen.findAllByRole('option', { name: 'Commercial invoice' }))
        .length,
    ).toBeGreaterThan(0);
  });

  it('offers every new kind, each named, and the origin country', async () => {
    await renderList();
    await userEvent.click(
      await screen.findByRole('button', { name: 'New sales document' }),
    );
    // The origin country is a field of the form, a certificate of origin's
    // own.
    expect(await screen.findByLabelText('Country of origin')).toBeTruthy();
    await userEvent.click(
      await screen.findByRole('combobox', { name: 'Type' }),
    );
    for (const label of [
      'Sales contract',
      'Sales order',
      'Delivery note',
      'Certificate of origin',
      'Receipt',
    ])
      expect(
        (await screen.findAllByRole('option', { name: label })).length,
      ).toBeGreaterThan(0);
  });
});

describe('the sales document page', () => {
  it('reads its particulars, its lines and the amounts they add up to', async () => {
    await renderDetail();
    expect(
      (await screen.findAllByRole('heading', { level: 1 })).some((heading) =>
        heading.textContent?.includes('QT-20261219-0001'),
      ),
    ).toBe(true);
    // The header fields, each in its row.
    for (const name of [
      'Type',
      'Status',
      'Opportunity',
      'Company',
      'Contact',
      'Currency',
      'Exchange rate',
      'Valid until',
      'Discount',
      'Tax',
      'Notes',
      'Terms',
    ])
      expect(screen.getAllByText(name).length).toBeGreaterThan(0);
    expect(screen.getAllByText('Enterprise rollout').length).toBeGreaterThan(0);
    // The lines, read-only, with each line's amount.
    const items = screen
      .getByRole('heading', { name: 'Line items' })
      .closest('section') as HTMLElement;
    for (const cell of ['Widget', 'Gadget'])
      expect(within(items).getByText(cell)).toBeTruthy();
    expect(within(items).getAllByText(shown(200))).toHaveLength(1);
    // The gadget's unit price and its amount are both 50.
    expect(within(items).getAllByText(shown(50)).length).toBeGreaterThan(0);
    // The document's amounts, in its currency.
    for (const [label, value] of [
      ['Subtotal', 250],
      ['Discount', 10],
      ['Tax', 5],
      ['Total', 245],
    ] as const) {
      const term = within(items).getByText(label);
      expect(term.parentElement?.textContent).toContain(amount(value));
    }
  });

  it('shows where its payments stand, what was paid and what is left', async () => {
    state.document = {
      ...document,
      paidAmount: 100,
      paymentStatus: 'partial',
    };
    await renderDetail();
    const block = (
      await screen.findByRole('heading', { name: 'Payments' })
    ).closest('section') as HTMLElement;
    // The status as a badge, and the server's paid amount rather than the
    // (here empty) payment list's sum: 100 paid of 245, 145 left.
    expect(within(block).getByText('Partially paid')).toBeTruthy();
    const received = within(block).getByText('Received');
    expect(
      within(received.nextElementSibling as HTMLElement).getByText(shown(100)),
    ).toBeTruthy();
    const outstanding = within(block).getByText('Outstanding');
    expect(
      within(outstanding.nextElementSibling as HTMLElement).getByText(
        shown(145),
      ),
    ).toBeTruthy();
  });

  it('shows the shipping fields and edits one in place', async () => {
    const shipped = {
      ...document,
      portOfLoading: 'Shanghai',
      portOfDestination: 'Rotterdam',
      vessel: 'MV Example 3',
      blNumber: 'BL-20261219-01',
      containerNo: 'TGHU1234567',
      shippingMarks: 'ACME / ROTTERDAM / C1-10',
    };
    state.document = shipped;
    await renderDetail();
    // Under their own group, each value read there.
    expect(
      (await screen.findByRole('heading', { name: 'Shipping' })).closest(
        'section',
      ),
    ).toBeTruthy();
    for (const value of [
      'Shanghai',
      'Rotterdam',
      'MV Example 3',
      'BL-20261219-01',
      'TGHU1234567',
      'ACME / ROTTERDAM / C1-10',
    ])
      expect(await screen.findByText(value)).toBeTruthy();
    // A field is edited where it reads: double-click opens it, Enter saves
    // that field alone.
    await userEvent.dblClick(
      screen.getByRole('button', { name: 'Port of loading' }),
    );
    const input = screen.getByRole('textbox', { name: 'Port of loading' });
    await userEvent.clear(input);
    await userEvent.type(input, 'Ningbo{Enter}');
    await waitFor(() =>
      expect(api).toHaveBeenCalledWith({
        method: 'PATCH',
        path: 'salesDocuments/doc-1',
        json: { portOfLoading: 'Ningbo' },
      }),
    );
    // The saved value is read again.
    expect(await screen.findByText('Ningbo')).toBeTruthy();
  });

  it('names a commercial invoice beside its number', async () => {
    state.document = { ...document, kind: 'commercialInvoice' };
    await renderDetail();
    expect(
      (await screen.findAllByText('Commercial invoice')).length,
    ).toBeGreaterThan(0);
  });

  it('edits the lines in place and saves them alone, the server settling the amounts', async () => {
    await renderDetail();
    await screen.findByRole('heading', { name: 'Line items' });
    await userEvent.click(screen.getByRole('button', { name: 'Edit lines' }));
    const quantity = screen.getByLabelText('Quantity 1');
    await userEvent.clear(quantity);
    await userEvent.type(quantity, '3');
    const price = screen.getByLabelText('Unit price 2');
    await userEvent.clear(price);
    await userEvent.type(price, '75');
    // A line added and another removed.
    await userEvent.click(screen.getByRole('button', { name: 'Add line' }));
    await userEvent.type(screen.getByLabelText('Item 3'), 'Extra');
    await userEvent.clear(screen.getByLabelText('Quantity 3'));
    await userEvent.type(screen.getByLabelText('Quantity 3'), '2');
    await userEvent.type(screen.getByLabelText('Unit price 3'), '10');
    await userEvent.click(
      screen.getByRole('button', { name: 'Remove line 2' }),
    );
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(api).toHaveBeenCalledWith({
        method: 'PATCH',
        path: 'salesDocuments/doc-1',
        json: {
          items: [
            { name: 'Widget', quantity: 3, unitPrice: 100, amount: 300 },
            { name: 'Extra', quantity: 2, unitPrice: 10, amount: 20 },
          ],
        },
      }),
    );
    // Saved, the editor closes and the page reads again.
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Save' })).toBeNull(),
    );
  });

  it('fills a line from the product picked, keeps it editable and saves its id and HS code', async () => {
    await renderDetail();
    await screen.findByRole('heading', { name: 'Line items' });
    await userEvent.click(screen.getByRole('button', { name: 'Edit lines' }));
    // The catalogue is read when the editor opens.
    await waitFor(() =>
      expect(api).toHaveBeenCalledWith({
        method: 'GET',
        path: 'products',
        query: { pageSize: '100' },
      }),
    );
    await userEvent.click(screen.getByRole('combobox', { name: 'Product 1' }));
    const option = (
      await screen.findAllByRole('option', { name: 'SKU-9 · Blue widget' })
    )[0];
    await userEvent.click(option);
    // Name, price and HS code come from the product...
    expect(screen.getByLabelText('Item 1')).toHaveValue('Blue widget');
    expect(screen.getByLabelText('Unit price 1')).toHaveValue(42);
    expect(screen.getByLabelText('HS code 1')).toHaveValue('8471.30');
    // ...and stay editable: the price is changed after the pick.
    const price = screen.getByLabelText('Unit price 1');
    await userEvent.clear(price);
    await userEvent.type(price, '45');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(api).toHaveBeenCalledWith({
        method: 'PATCH',
        path: 'salesDocuments/doc-1',
        json: {
          items: [
            {
              name: 'Blue widget',
              quantity: 2,
              unitPrice: 45,
              amount: 90,
              productId: 'prod-9',
              hsCode: '8471.30',
            },
            { name: 'Gadget', quantity: 1, unitPrice: 50, amount: 50 },
          ],
        },
      }),
    );
  });

  it('opens its printable page in a new tab, in the interface language', async () => {
    await renderDetail();
    const print = await screen.findByRole('link', { name: 'Print' });
    expect(print).toHaveAttribute(
      'href',
      '/main/api/salesDocuments/doc-1/print?lang=en-US',
    );
    expect(print).toHaveAttribute('target', '_blank');
    // A new tab, not this one.
    expect(print).toHaveAttribute('rel', 'noopener noreferrer');
    // Its PDF beside it, the same document and language, in a new tab too.
    const pdf = screen.getByRole('link', { name: 'Download PDF' });
    expect(pdf).toHaveAttribute(
      'href',
      '/main/api/salesDocuments/doc-1/print.pdf?lang=en-US',
    );
    expect(pdf).toHaveAttribute('target', '_blank');
    expect(pdf).toHaveAttribute('rel', 'noopener noreferrer');
  });

  it('asks for the Chinese printable page from a Chinese interface', async () => {
    await renderDetail('zh-CN');
    const print = await screen.findByRole('link', { name: '打印' });
    expect(print).toHaveAttribute(
      'href',
      '/main/api/salesDocuments/doc-1/print?lang=zh-CN',
    );
    // The PDF link is translated too, and asks for the same language.
    const pdf = screen.getByRole('link', { name: '下载 PDF' });
    expect(pdf).toHaveAttribute(
      'href',
      '/main/api/salesDocuments/doc-1/print.pdf?lang=zh-CN',
    );
  });
});

describe('the sales document approval', () => {
  it('shows the waiting approval, and offers no second submission', async () => {
    state.approvals = [{ ...approval }];
    await renderDetail();
    const group = (
      await screen.findByRole('heading', { name: 'Approval' })
    ).closest('section') as HTMLElement;
    // Where it stands, what it is about, who decides it and when it was sent.
    expect(await within(group).findByText('Pending approval')).toBeTruthy();
    expect(within(group).getByText('Discount')).toBeTruthy();
    expect(within(group).getByText('Dana Manager')).toBeTruthy();
    expect(within(group).getByText(/2026-12-19/)).toBeTruthy();
    // It opens on the approval's page.
    expect(
      within(group).getByRole('link', {
        name: 'Quotation approval QT-20261219-0001',
      }),
    ).toHaveAttribute('href', '/approvals/appr-1');
    // Waiting: no button to submit it again.
    expect(
      within(group).queryByRole('button', { name: 'Submit for approval' }),
    ).toBeNull();
  });

  it('submits an open document with an operation key', async () => {
    const requests: Request[] = [];
    await renderDetail('en-US', (request) => requests.push(request));
    await userEvent.click(
      await screen.findByRole('button', { name: 'Submit for approval' }),
    );
    await waitFor(() =>
      expect(api).toHaveBeenCalledWith({
        method: 'POST',
        path: 'salesDocuments/doc-1/submitApproval',
      }),
    );
    // The operation key: the clock in milliseconds and a UUID.
    const sent = requests.find(
      (request) =>
        request.method === 'POST' && request.url.includes('submitApproval'),
    );
    expect(sent?.headers.get('Idempotency-Key')).toMatch(
      /^\d+\.[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
    );
    // Settle the read after it before the test ends.
    await waitFor(() => expect(detailReads()).toBe(2));
  });

  it('reads the page again after the submission, showing the approval it made', async () => {
    await renderDetail();
    await waitFor(() => expect(detailReads()).toBe(1));
    await userEvent.click(
      await screen.findByRole('button', { name: 'Submit for approval' }),
    );
    // The document read again, and its approval, now waiting, with the
    // button gone.
    await waitFor(() => expect(detailReads()).toBe(2));
    expect(await screen.findByText('Pending approval')).toBeTruthy();
    expect(
      screen.queryByRole('button', { name: 'Submit for approval' }),
    ).toBeNull();
  });
});

describe('a packing list', () => {
  // The same document as a packing list: cartons and weights instead of
  // prices.
  const packing = {
    ...document,
    kind: 'packingList',
    items: [
      {
        name: 'Carton A',
        quantity: 10,
        unitPrice: 0,
        amount: 0,
        cartons: 2,
        grossWeight: 12.5,
        netWeight: 11,
      },
    ],
    subtotal: 0,
    discountAmount: 0,
    taxAmount: 0,
    total: 0,
  };

  it('names it in the list', async () => {
    state.document = { ...packing };
    await renderList();
    expect(await screen.findByText('Packing list')).toBeTruthy();
  });

  it('shows cartons and weights instead of prices, and saves them', async () => {
    state.document = { ...packing };
    await renderDetail();
    // Its page names it a packing list beside its number.
    expect((await screen.findAllByText('Packing list')).length).toBeGreaterThan(
      0,
    );
    const items = (
      await screen.findByRole('heading', { name: 'Line items' })
    ).closest('section') as HTMLElement;
    for (const name of ['Cartons', 'Gross weight (kg)', 'Net weight (kg)'])
      expect(within(items).getByRole('columnheader', { name })).toBeTruthy();
    expect(
      within(items).queryByRole('columnheader', { name: 'Unit price' }),
    ).toBeNull();
    expect(
      within(items).queryByRole('columnheader', { name: 'Amount' }),
    ).toBeNull();
    await userEvent.click(
      within(items).getByRole('button', { name: 'Edit lines' }),
    );
    // A packing list moves no stock: no shipping button.
    expect(screen.queryByRole('button', { name: 'Ship' })).toBeNull();
    // The editor is the packing list's own: no price, and cartons and
    // weights to type.
    expect(screen.queryByLabelText('Unit price 1')).toBeNull();
    const cartons = screen.getByLabelText('Cartons 1');
    await userEvent.clear(cartons);
    await userEvent.type(cartons, '3');
    const gross = screen.getByLabelText('Gross weight (kg) 1');
    await userEvent.clear(gross);
    await userEvent.type(gross, '20');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(api).toHaveBeenCalledWith({
        method: 'PATCH',
        path: 'salesDocuments/doc-1',
        json: {
          items: [
            {
              name: 'Carton A',
              quantity: 10,
              unitPrice: 0,
              amount: 0,
              cartons: 3,
              grossWeight: 20,
              netWeight: 11,
            },
          ],
        },
      }),
    );
  });

  it('refuses malformed cartons before saving', async () => {
    state.document = { ...packing };
    await renderDetail();
    await screen.findByRole('heading', { name: 'Line items' });
    await userEvent.click(screen.getByRole('button', { name: 'Edit lines' }));
    const cartons = screen.getByLabelText('Cartons 1');
    await userEvent.clear(cartons);
    await userEvent.type(cartons, '1.5');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(
      await screen.findByText(
        'Each line needs an item, a quantity above 0, whole cartons and weights of 0 or more.',
      ),
    ).toBeTruthy();
    expect(
      api.mock.calls.some(([call]) => (call as ApiCall).method === 'PATCH'),
    ).toBe(false);
  });
});

describe('a delivery note', () => {
  // The same document as a delivery note: cartons and weights instead of
  // prices.
  const delivery = {
    ...document,
    kind: 'deliveryNote',
    items: [
      {
        name: 'Carton A',
        quantity: 10,
        unitPrice: 0,
        amount: 0,
        cartons: 2,
        grossWeight: 12.5,
        netWeight: 11,
      },
    ],
    subtotal: 0,
    discountAmount: 0,
    taxAmount: 0,
    total: 0,
  };

  it('shows cartons and weights instead of prices, and saves them', async () => {
    state.document = { ...delivery };
    await renderDetail();
    expect(
      (await screen.findAllByText('Delivery note')).length,
    ).toBeGreaterThan(0);
    const items = (
      await screen.findByRole('heading', { name: 'Line items' })
    ).closest('section') as HTMLElement;
    for (const name of ['Cartons', 'Gross weight (kg)', 'Net weight (kg)'])
      expect(within(items).getByRole('columnheader', { name })).toBeTruthy();
    expect(
      within(items).queryByRole('columnheader', { name: 'Unit price' }),
    ).toBeNull();
    await userEvent.click(
      within(items).getByRole('button', { name: 'Edit lines' }),
    );
    // Its editor has no price, and cartons and weights to type.
    expect(screen.queryByLabelText('Unit price 1')).toBeNull();
    const cartons = screen.getByLabelText('Cartons 1');
    await userEvent.clear(cartons);
    await userEvent.type(cartons, '3');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(api).toHaveBeenCalledWith({
        method: 'PATCH',
        path: 'salesDocuments/doc-1',
        json: {
          items: [
            {
              name: 'Carton A',
              quantity: 10,
              unitPrice: 0,
              amount: 0,
              cartons: 3,
              grossWeight: 12.5,
              netWeight: 11,
            },
          ],
        },
      }),
    );
  });

  it('offers shipping before it ships', async () => {
    state.document = { ...delivery };
    await renderDetail();
    // Not shipped: the button, and no time yet.
    expect(await screen.findByRole('button', { name: 'Ship' })).toBeTruthy();
    expect(screen.queryByText('Shipped at')).toBeNull();
  });

  it('shows only the time once it has shipped', async () => {
    state.document = {
      ...delivery,
      stockMovedAt: '2026-12-20T02:00:00.000Z',
    };
    await renderDetail();
    // When it shipped, and no button to do it again.
    expect(await screen.findByText('Shipped at')).toBeTruthy();
    expect(await screen.findByText(/2026-12-20/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Ship' })).toBeNull();
  });

  it('confirms the shipment, sends an operation key and shows when it shipped', async () => {
    state.document = { ...delivery };
    const requests: Request[] = [];
    await renderDetail('en-US', (request) => requests.push(request));
    await userEvent.click(
      await screen.findByRole('button', { name: 'Ship' }),
    );
    const dialog = await screen.findByRole('alertdialog');
    // The warning: the stock is deducted by line, and it cannot be undone.
    expect(within(dialog).getByText('Ship this delivery note?')).toBeTruthy();
    expect(
      within(dialog).getByText(
        'Stock is deducted for each line. This cannot be undone.',
      ),
    ).toBeTruthy();
    await userEvent.click(
      within(dialog).getByRole('button', { name: 'Ship' }),
    );
    await waitFor(() =>
      expect(api).toHaveBeenCalledWith({
        method: 'POST',
        path: 'salesDocuments/doc-1/ship',
      }),
    );
    // The operation key: the clock in milliseconds and a UUID.
    const sent = requests.find(
      (request) =>
        request.method === 'POST' && request.url.includes('/ship'),
    );
    expect(sent?.headers.get('Idempotency-Key')).toMatch(
      /^\d+\.[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
    );
    // The document read again: its shipped time, the dialog gone.
    await waitFor(() => expect(detailReads()).toBe(2));
    expect(await screen.findByText(/2026-12-20/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Ship' })).toBeNull();
  });

  it('lists what stock is short when shipping is refused', async () => {
    state.document = { ...delivery };
    state.shipFails = true;
    await renderDetail();
    await userEvent.click(
      await screen.findByRole('button', { name: 'Ship' }),
    );
    const dialog = await screen.findByRole('alertdialog');
    await userEvent.click(
      within(dialog).getByRole('button', { name: 'Ship' }),
    );
    // Each product with what is needed and what is available, the dialog
    // still open to try again.
    expect(
      await screen.findByText('Not enough stock to ship this delivery note.'),
    ).toBeTruthy();
    expect(screen.getByText('Blue widget: 5 needed, 2 available')).toBeTruthy();
    expect(screen.getByRole('alertdialog')).toBeTruthy();
    // Nothing was read again.
    expect(detailReads()).toBe(1);
  });
});

describe('a certificate of origin', () => {
  const certificate = {
    ...document,
    kind: 'certificateOfOrigin',
    originCountry: 'CN',
    items: [
      {
        name: 'Widget',
        quantity: 2,
        unitPrice: 0,
        amount: 0,
        hsCode: '8471.30',
      },
    ],
    subtotal: 0,
    discountAmount: 0,
    taxAmount: 0,
    total: 0,
  };

  it('shows its origin country and its lines’ HS codes, pricing nothing', async () => {
    state.document = { ...certificate };
    await renderDetail();
    expect(
      (await screen.findAllByText('Certificate of origin')).length,
    ).toBeGreaterThan(0);
    // The origin country, in the shipping group.
    const shipping = (
      await screen.findByRole('heading', { name: 'Shipping' })
    ).closest('section') as HTMLElement;
    expect(within(shipping).getByText('Country of origin')).toBeTruthy();
    expect(within(shipping).getByText('CN')).toBeTruthy();
    const items = (
      await screen.findByRole('heading', { name: 'Line items' })
    ).closest('section') as HTMLElement;
    // Its lines give the HS code a column of its own, and no price.
    expect(
      within(items).getByRole('columnheader', { name: 'HS code' }),
    ).toBeTruthy();
    expect(within(items).getByText('8471.30')).toBeTruthy();
    expect(
      within(items).queryByRole('columnheader', { name: 'Unit price' }),
    ).toBeNull();
    await userEvent.click(
      within(items).getByRole('button', { name: 'Edit lines' }),
    );
    // In the editor the HS code is read, not typed, and no price is asked.
    expect(screen.queryByLabelText('Unit price 1')).toBeNull();
    expect(screen.queryByLabelText('HS code 1')).toBeNull();
    expect(screen.getByText('8471.30')).toBeTruthy();
  });
});

describe('a receipt', () => {
  const payment: CrmRecord = {
    id: 'pay-1',
    name: 'Deposit',
    amount: 245,
    currency: 'USD',
    method: 'bankTransfer',
    receivedAt: '2026-12-19',
    salesDocumentId: 'doc-1',
  };

  it('keeps its priced lines and shows what was received', async () => {
    state.document = { ...document, kind: 'receipt' };
    state.payments = [payment];
    await renderDetail();
    expect((await screen.findAllByText('Receipt')).length).toBeGreaterThan(0);
    // A receipt prices its lines as an invoice does.
    const items = (
      await screen.findByRole('heading', { name: 'Line items' })
    ).closest('section') as HTMLElement;
    expect(
      within(items).getByRole('columnheader', { name: 'Unit price' }),
    ).toBeTruthy();
    await userEvent.click(
      within(items).getByRole('button', { name: 'Edit lines' }),
    );
    expect(screen.getByLabelText('Unit price 1')).toHaveValue(100);
    // The payment against it, and the sum received.
    const block = (
      await screen.findByRole('heading', { name: 'Payments' })
    ).closest('section') as HTMLElement;
    expect(within(block).getByText('Deposit')).toBeTruthy();
    const received = within(block).getByText('Amount received');
    expect(
      within(received.nextElementSibling as HTMLElement).getByText(shown(245)),
    ).toBeTruthy();
  });

  it('shows what it vouches for instead of an unpaid status or balance', async () => {
    // The server may have settled it as unpaid, having no payment against
    // the receipt document itself: a receipt still vouches for money in.
    state.document = {
      ...document,
      kind: 'receipt',
      paymentStatus: 'unpaid',
      paidAmount: 0,
    };
    await renderDetail();
    const block = (
      await screen.findByRole('heading', { name: 'Payments' })
    ).closest('section') as HTMLElement;
    // Its total is what was received.
    const summary = within(block).getByText('Amount received');
    expect(
      within(summary.nextElementSibling as HTMLElement).getByText(shown(245)),
    ).toBeTruthy();
    // No collection status, no outstanding balance, and no empty payments
    // line reading as nothing received.
    expect(within(block).queryByText('Unpaid')).toBeNull();
    expect(within(block).queryByText('Payment status')).toBeNull();
    expect(within(block).queryByText('Outstanding')).toBeNull();
    expect(await within(block).findByText('No linked payment')).toBeTruthy();
  });

  it('shows a safe placeholder when its amount is 0 or missing', async () => {
    state.document = {
      ...document,
      kind: 'receipt',
      subtotal: 0,
      discountAmount: 0,
      taxAmount: 0,
      total: 0,
      paidAmount: 0,
      paymentStatus: 'unpaid',
    };
    await renderDetail();
    const block = (
      await screen.findByRole('heading', { name: 'Payments' })
    ).closest('section') as HTMLElement;
    expect(within(block).getByText('No amount recorded')).toBeTruthy();
    // Nothing reads as a negative balance.
    expect(block.textContent).not.toContain('-');
    expect(within(block).queryByText('Outstanding')).toBeNull();
  });

  it('keeps the status and the outstanding balance for other documents', async () => {
    state.document = {
      ...document,
      paidAmount: 100,
      paymentStatus: 'partial',
    };
    await renderDetail();
    const block = (
      await screen.findByRole('heading', { name: 'Payments' })
    ).closest('section') as HTMLElement;
    expect(within(block).getByText('Partially paid')).toBeTruthy();
    expect(within(block).getByText('Outstanding')).toBeTruthy();
    expect(within(block).queryByText('Amount received')).toBeNull();
  });
});

describe('converting a sales document', () => {
  it('offers the kinds a quotation converts to', async () => {
    await renderDetail();
    await userEvent.click(
      await screen.findByRole('button', { name: 'Convert' }),
    );
    expect(
      (await screen.findAllByRole('menuitem')).map((item) => item.textContent),
    ).toEqual(['Sales order', 'Proforma invoice', 'Commercial invoice']);
  });

  it('offers no conversion for a packing list', async () => {
    state.document = { ...document, kind: 'packingList' };
    await renderDetail();
    await screen.findByRole('heading', { name: 'Line items' });
    expect(screen.queryByRole('button', { name: 'Convert' })).toBeNull();
  });

  it('sends the chosen kind with an operation key, then opens the new document', async () => {
    const requests: Request[] = [];
    await renderDetail('en-US', (request) => requests.push(request));
    await userEvent.click(
      await screen.findByRole('button', { name: 'Convert' }),
    );
    const before = Date.now();
    await userEvent.click(
      await screen.findByRole('menuitem', { name: 'Sales order' }),
    );
    const after = Date.now();
    await waitFor(() =>
      expect(api).toHaveBeenCalledWith({
        method: 'POST',
        path: 'salesDocuments/doc-1/convert',
        json: { kind: 'salesOrder' },
      }),
    );
    // The operation key: the clock in milliseconds and a UUID.
    const sent = requests.find(
      (request) =>
        request.method === 'POST' && request.url.includes('/convert'),
    );
    const [milliseconds, uuid] = (
      sent?.headers.get('Idempotency-Key') ?? ''
    ).split('.');
    expect(Number(milliseconds)).toBeGreaterThanOrEqual(before);
    expect(Number(milliseconds)).toBeLessThanOrEqual(after);
    expect(uuid).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
    );
    // The page read again, then the document it made opened.
    await waitFor(() => expect(detailReads()).toBe(2));
    await waitFor(() =>
      expect(screen.getByTestId('where').textContent).toBe(
        '/salesDocuments/doc-2',
      ),
    );
  });

  it('says a conversion the server refused', async () => {
    state.convertFails = true;
    await renderDetail();
    await userEvent.click(
      await screen.findByRole('button', { name: 'Convert' }),
    );
    await userEvent.click(
      await screen.findByRole('menuitem', { name: 'Sales order' }),
    );
    expect(await screen.findByRole('alert')).toBeTruthy();
    // Still on the document, not sent to one that was never made.
    expect(screen.getByTestId('where').textContent).toBe(
      '/salesDocuments/doc-1',
    );
  });

  it('links the document it was made from', async () => {
    state.document = { ...document, originDocumentId: 'doc-origin' };
    await renderDetail();
    expect(await screen.findByText('Source document')).toBeTruthy();
    expect(
      await screen.findByRole('link', { name: 'QT-20261218-0001' }),
    ).toHaveAttribute('href', '/salesDocuments/doc-origin');
  });

  it('shows no source document when it was made from none', async () => {
    await renderDetail();
    await screen.findByRole('heading', { name: 'Line items' });
    expect(screen.queryByText('Source document')).toBeNull();
  });
});
