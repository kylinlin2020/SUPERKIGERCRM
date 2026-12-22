import type { ApiCall } from '@nocobase/app-testing/client';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactElement } from 'react';
import { Route, Routes, useLocation } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  CrmRecord,
  Entity,
  Metadata,
} from '../../client/components/crm/api.js';
import { money } from '../../client/components/crm/api.js';
import { probabilities } from '../../server/providers/crm/schema.js';
import { renderCrm } from '../helpers/crm-client.js';

// A record's tabs for the records its own detail read does not carry: a
// deal's, a company's and a contact's sales documents, and a company's
// payments, each list narrowed to the record it is shown on (ReferenceList,
// related-records.tsx). The first page comes from the list endpoint with the tab's first
// opening, and the rest page by page as the list is scrolled.

// No mail in these pages: the Mail plugin needs the application root, which
// these tests do not mount (tests/components/record-mail.test.tsx covers it).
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
  useMailComposer: () => ({
    available: false,
    compose: () => undefined,
    composer: null,
  }),
}));

const person = {
  id: 'rep',
  name: 'Riley Rep',
  roles: ['sales-representative'],
  disabled: false,
  canApprove: false,
};
const metadata: Partial<Metadata> = {
  assign: true,
  assistant: true,
  chat: true,
  probabilities,
  users: [person],
  permissions: {
    salesDocuments: {
      read: { fields: '*' },
      create: { fields: '*' },
      update: { fields: '*' },
    },
    payments: { read: { fields: '*' }, create: { fields: '*' } },
    contacts: { create: false },
    tasks: { create: false },
    approvals: { create: false },
    opportunities: { create: false },
  } as unknown as Metadata['permissions'],
};

const at = '2026-12-19T01:00:00.000Z';
const stamps = { createdAt: at, updatedAt: at };
const company: CrmRecord = {
  id: 'company-1',
  name: 'Acme',
  ownerId: 'rep',
  status: 'customer',
  attachments: [],
  ...stamps,
};
const deal: CrmRecord = {
  id: 'opp-1',
  name: 'Enterprise rollout',
  companyId: 'company-1',
  stage: 'contact',
  ownerId: 'rep',
  amount: 300000,
  currency: 'USD',
  contacts: [],
  attachments: [],
  ...stamps,
};
const contact: CrmRecord = {
  id: 'contact-1',
  name: 'Ana Souza',
  companyId: 'company-1',
  ownerId: 'rep',
  ...stamps,
};
const document: CrmRecord = {
  id: 'doc-1',
  name: 'QT-20261219-0001',
  number: 'QT-20261219-0001',
  kind: 'quotation',
  status: 'draft',
  total: 245,
  currency: 'USD',
  opportunityId: 'opp-1',
  companyId: 'company-1',
  contactId: 'contact-1',
  ownerId: 'rep',
  ...stamps,
};
const secondDocument: CrmRecord = {
  ...document,
  id: 'doc-2',
  name: 'PI-20261220-0001',
  number: 'PI-20261220-0001',
  kind: 'proformaInvoice',
  status: 'sent',
  total: 0,
};
const receipt: CrmRecord = {
  id: 'pay-1',
  name: 'Deposit',
  amount: 100,
  currency: 'USD',
  method: 'bankTransfer',
  receivedAt: '2026-12-15',
  companyId: 'company-1',
  ownerId: 'rep',
  ...stamps,
};

// The lists' answers, as each test sets them: the first page and the page
// after it, with the server's total.
const state = {
  documents: [document] as CrmRecord[],
  moreDocuments: [secondDocument] as CrmRecord[],
  documentsTotal: 1,
  payments: [receipt] as CrmRecord[],
  paymentsTotal: 1,
};

const detailOf = (record: CrmRecord, related: Record<string, unknown[]>) => ({
  data: {
    record,
    titles: { 'company-1': 'Acme' },
    names: {},
    related,
    relatedTotals: {},
    history: [],
    historyTotal: 0,
    permissions: { edit: true, delete: true, approve: false },
  },
});

const api = vi.fn((call: ApiCall): unknown => {
  const { method, path, query } = call;
  if (method !== 'GET') return { data: {} };
  if (path === 'opportunities/opp-1')
    return detailOf(deal, { approvals: [] });
  if (path === 'companies/company-1')
    return detailOf(company, {
      contacts: [],
      opportunities: [],
      leads: [],
    });
  if (path === 'contacts/contact-1')
    return detailOf(contact, { opportunities: [] });
  // The company card on a deal's or a person's page.
  if (path === 'companies' && query?.ids)
    return {
      data: [company],
      meta: { total: 1, page: 1, pageSize: 1, titles: {}, names: {} },
    };
  if (path.endsWith('/evaluations/latest')) return { data: null };
  if (path.endsWith('/comments/attachments')) return { data: [] };
  // The company's signals, under its heading.
  if (path === 'companies/company-1/signals')
    return {
      data: {
        available: false,
        watched: false,
        inDailyCheck: false,
        checkedAt: null,
        canEdit: false,
        total: 0,
        open: 0,
        fresh: 0,
        page: 1,
        pageSize: 20,
        signals: [],
      },
    };
  if (path === 'salesDocuments') {
    const page = Number(query?.page ?? 1);
    return {
      data: page === 1 ? state.documents : state.moreDocuments,
      meta: {
        total: state.documentsTotal,
        page,
        pageSize: 20,
        titles: {},
        names: {},
      },
    };
  }
  if (path === 'payments')
    return {
      data: state.payments,
      meta: {
        total: state.paymentsTotal,
        page: 1,
        pageSize: 20,
        titles: {},
        names: {},
      },
    };
  return undefined;
});

// The long text's fold measures itself; jsdom has no observer to do so.
class NoResizeObserver {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}

const { default: EntityDetail } =
  await import('../../client/pages/crm-entity-detail.js');

function Where(): ReactElement {
  return <output data-testid='where'>{useLocation().pathname}</output>;
}

async function renderPage(entity: Entity, id: string): Promise<void> {
  await renderCrm(
    <Routes>
      <Route
        path={`/${entity}/${id}/*`}
        element={
          <>
            <EntityDetail entity={entity} id={id} />
            <Where />
          </>
        }
      />
      {/* Any record opened from a tab lands here, so its address is read
          without the record page's own requests. */}
      <Route path='*' element={<Where />} />
    </Routes>,
    { api, route: `/${entity}/${id}`, metadata },
  );
  await screen.findAllByRole('heading', { level: 1 });
}

// Whether a list was asked with the reference and paging given.
const asked = (
  path: string,
  query: Record<string, string> = {},
): boolean =>
  api.mock.calls.some(([call]) => {
    const sent = call as ApiCall;
    return (
      sent.method === 'GET' &&
      sent.path === path &&
      Object.entries(query).every(
        ([key, value]) => String(sent.query?.[key]) === value,
      )
    );
  });

// What Testing Library reads: it folds the narrow no-break space money()
// puts after the currency into an ordinary space.
const shown = (value: number, currency = 'USD'): string =>
  money(value, currency, 'en-US').replace(/\u202f/g, ' ');

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', NoResizeObserver);
  api.mockClear();
  state.documents = [document];
  state.moreDocuments = [secondDocument];
  state.documentsTotal = 1;
  state.payments = [receipt];
  state.paymentsTotal = 1;
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe("a deal's sales documents", () => {
  it('has its own tab, listing the documents narrowed to the deal and opening one', async () => {
    await renderPage('opportunities', 'opp-1');
    await userEvent.click(
      await screen.findByRole('tab', { name: 'Sales documents' }),
    );
    // The list asked by the deal, one page at a time.
    await waitFor(() =>
      expect(asked('salesDocuments', { opportunityId: 'opp-1' })).toBe(true),
    );
    expect(asked('salesDocuments', { pageSize: '20' })).toBe(true);
    // Its number and name, kind, status and total in its currency.
    expect(await screen.findByText('QT-20261219-0001')).toBeTruthy();
    expect(screen.getByText('Quotation')).toBeTruthy();
    expect(screen.getByText('Draft')).toBeTruthy();
    expect(screen.getByText(shown(245))).toBeTruthy();
    // The row opens the document's page.
    const row = screen.getByRole('link', { name: /QT-20261219-0001/ });
    expect(row).toHaveAttribute('href', '/salesDocuments/doc-1');
    await userEvent.click(row);
    await waitFor(() =>
      expect(screen.getByTestId('where').textContent).toBe(
        '/salesDocuments/doc-1',
      ),
    );
  });

  it('reads the next page as the list is scrolled, joining it to the first', async () => {
    state.documentsTotal = 2;
    await renderPage('opportunities', 'opp-1');
    await userEvent.click(
      await screen.findByRole('tab', { name: 'Sales documents' }),
    );
    expect(await screen.findByText('QT-20261219-0001')).toBeTruthy();
    // Not on the first page yet.
    expect(screen.queryByText('PI-20261220-0001')).toBeNull();
    await userEvent.click(
      await screen.findByRole('button', { name: 'Load more' }),
    );
    await waitFor(() =>
      expect(
        asked('salesDocuments', { opportunityId: 'opp-1', page: '2' }),
      ).toBe(true),
    );
    expect(await screen.findByText('PI-20261220-0001')).toBeTruthy();
    // The first page stays above it.
    expect(screen.getByText('QT-20261219-0001')).toBeTruthy();
  });
});

describe("a company's documents and payments", () => {
  it('lists its sales documents by the company', async () => {
    await renderPage('companies', 'company-1');
    await userEvent.click(
      await screen.findByRole('tab', { name: 'Sales documents' }),
    );
    await waitFor(() =>
      expect(asked('salesDocuments', { companyId: 'company-1' })).toBe(true),
    );
    expect(await screen.findByText('QT-20261219-0001')).toBeTruthy();
  });

  it('lists its payments by the company, and says when there are none', async () => {
    state.payments = [];
    state.paymentsTotal = 0;
    await renderPage('companies', 'company-1');
    await userEvent.click(await screen.findByRole('tab', { name: 'Payments' }));
    await waitFor(() =>
      expect(asked('payments', { companyId: 'company-1' })).toBe(true),
    );
    expect(await screen.findByText('No payments yet')).toBeTruthy();
  });

  it('reads the payments with their amount, method and day', async () => {
    await renderPage('companies', 'company-1');
    await userEvent.click(await screen.findByRole('tab', { name: 'Payments' }));
    const row = await screen.findByRole('link', { name: /Deposit/ });
    expect(within(row).getByText(shown(100))).toBeTruthy();
    expect(within(row).getByText('Bank transfer')).toBeTruthy();
    expect(within(row).getByText('2026-12-15')).toBeTruthy();
    expect(row).toHaveAttribute('href', '/payments/pay-1');
  });
});

describe("a contact's tabs", () => {
  it('lists the sales documents narrowed to the person', async () => {
    await renderPage('contacts', 'contact-1');
    await userEvent.click(
      await screen.findByRole('tab', { name: 'Sales documents' }),
    );
    await waitFor(() =>
      expect(asked('salesDocuments', { contactId: 'contact-1' })).toBe(true),
    );
    // The same list as elsewhere, one page at a time.
    expect(asked('salesDocuments', { pageSize: '20' })).toBe(true);
    expect(await screen.findByText('QT-20261219-0001')).toBeTruthy();
  });
});
