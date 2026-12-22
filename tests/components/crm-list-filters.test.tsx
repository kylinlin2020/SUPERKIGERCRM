import type { ApiCall } from '@nocobase/app-testing/client';
import { createTestI18nRuntime } from '@nocobase/i18n/testing';
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect } from 'react';
import { Route, Routes, useLocation, useNavigate } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Metadata } from '../../client/components/crm/api.js';
import CrmListPage from '../../client/pages/crm-list.js';
import {
  CRM_NAMESPACE,
  crmLocales,
  crmText,
  renderCrm,
} from '../helpers/crm-client.js';

// A CRM list's filters (client/pages/crm-list.tsx): a Filters menu in the
// header with its keyword box, the applied conditions following it as
// chips, all kept in the address.

// Who the list's owners can be.
const person = (id: string, name: string) => ({
  id,
  name,
  roles: ['sales-representative'],
  disabled: false,
  canApprove: false,
});
const metadata = {
  users: [person('rep', 'Mia Chen'), person('lee', 'Lee Park')],
  permissions: {
    contacts: { read: { fields: '*' }, create: true },
    leads: { read: { fields: '*' }, create: true },
  } as unknown as Metadata['permissions'],
};
const page = () => ({
  data: [contact],
  meta: { total: 1, page: 1, pageSize: 20, titles: {}, names: {} },
});
// Every read the page sends other than the application's own answers a
// page holding the one contact, unless a test answers it otherwise.
let answer: (call: ApiCall) => unknown = () => page();
const api = vi.fn((call: ApiCall): unknown =>
  call.method !== 'GET' ||
  call.path === 'workspace' ||
  call.path.startsWith('authorization/')
    ? undefined
    : answer(call),
);

const { text } = await crmText();
// The application's own wording (the list toolbar's), outside the CRM's.
const t = (
  await createTestI18nRuntime({ namespaces: { [CRM_NAMESPACE]: crmLocales } })
).getFixedT(CRM_NAMESPACE, 'en-US');

const contact = {
  id: 'c1',
  name: 'Ana Souza',
  ownerId: 'rep',
  employed: true,
};

// Where the list is, and a way to leave it for another address, which
// opens the page afresh there as a new visit does, in the same application.
const goRef: { to: (path: string) => void } = { to: () => undefined };
function Location() {
  const location = useLocation();
  const navigate = useNavigate();
  useEffect(() => {
    goRef.to = (path) => void navigate(path);
  });
  return <output data-testid='location'>{location.search}</output>;
}
function Page() {
  const { search } = useLocation();
  return <CrmListPage key={search} />;
}

const renderList = (path: string) =>
  renderCrm(
    <Routes>
      <Route
        path='/:entity'
        element={
          <>
            <Page />
            <Location />
          </>
        }
      />
    </Routes>,
    { route: path, api, metadata },
  );
// The query a call sent.
const searchOf = (call: ApiCall): URLSearchParams =>
  new URLSearchParams(
    Object.entries(call.query ?? {}).flatMap(([name, value]) =>
      (Array.isArray(value) ? value : [value]).map(
        (item) => [name, String(item)] as [string, string],
      ),
    ),
  );
const gets = (path: string) =>
  api.mock.calls
    .map(([call]) => call)
    .filter((call) => call.method === 'GET' && call.path === path);

// The list's own reads, by the query they sent.
function listQueries(): URLSearchParams[] {
  return gets('contacts')
    .map(searchOf)
    .filter((query) => query.has('page'));
}
const lastQuery = (): URLSearchParams => listQueries().at(-1)!;

const filtersButton = (count = 0) =>
  screen.getByRole('button', {
    name: count
      ? t('listToolbar.filtersApplied', { count })
      : t('listToolbar.filters'),
  });
const removeButton = (name: string) =>
  screen.getByRole('button', {
    name: t('listToolbar.removeFilter', { name: name }),
  });

beforeEach(() => {
  answer = () => page();
  api.mockClear();
  goRef.to = () => undefined;
});

describe('a CRM list’s filters', () => {
  it('applies a condition from the menu, and its chip removes it', async () => {
    await renderList('/contacts');
    expect(await screen.findByText('Ana Souza')).toBeTruthy();
    // Beside the create button in the header, no row of fields above the
    // list.
    const create = screen.getByRole('button', {
      name: text('newRecord', { entity: text('entity.contacts') }),
    });
    expect(filtersButton().compareDocumentPosition(create)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
    expect(screen.queryByRole('combobox')).toBe(null);
    // The funnel alone, named by its label and on hover.
    expect(filtersButton().textContent).toBe('');
    expect(filtersButton().getAttribute('title')).toBe(
      t('listToolbar.filters'),
    );

    await userEvent.click(filtersButton());
    await userEvent.click(
      await screen.findByRole('menuitem', { name: text('owner') }),
    );
    await userEvent.click(
      await screen.findByRole('menuitemradio', { name: 'Lee Park' }),
    );
    await waitFor(() => expect(lastQuery().get('ownerId')).toBe('lee'));
    expect(screen.getByTestId('location').textContent).toContain('ownerId=lee');

    await userEvent.click(removeButton(text('owner')));
    await waitFor(() => expect(lastQuery().get('ownerId')).toBe(''));
    expect(screen.getByTestId('location').textContent).not.toContain('ownerId');
    expect(filtersButton()).toBeTruthy();
  });

  it('reads its conditions from the address, ignoring values it does not offer, and clears them', async () => {
    await renderList(
      '/contacts?employed=false&search=acme&ownerId=ghost&source=nowhere',
    );
    await waitFor(() => expect(lastQuery().get('employed')).toBe('false'));
    expect(lastQuery().get('q')).toBe('acme');
    expect(lastQuery().get('ownerId')).toBe('');
    expect(lastQuery().get('source')).toBe('');
    // The keyword and the employment state, as chips.
    expect(removeButton(t('listToolbar.keyword'))).toBeTruthy();
    expect(removeButton(text('fields.employed'))).toBeTruthy();
    expect(screen.getByText('acme')).toBeTruthy();

    await userEvent.click(filtersButton(2));
    // The menu starts with the keyword's box, the term in it.
    expect(
      await screen.findByRole('textbox', {
        name: text('filterIn', { list: text('entities.contacts') }),
      }),
    ).toHaveProperty('value', 'acme');
    await userEvent.click(
      await screen.findByRole('menuitem', { name: t('listToolbar.clear') }),
    );
    await waitFor(() => {
      expect(lastQuery().get('employed')).toBe('');
      expect(lastQuery().get('q')).toBe('');
    });
    expect(screen.getByTestId('location').textContent).toBe('');
  });

  it('waits for a statistic card’s members before reading its records', async () => {
    let members: (value: unknown) => void = () => undefined;
    answer = (call) =>
      call.path === 'contacts/statistics'
        ? new Promise((resolve) => {
            members = resolve;
          })
        : page();
    await renderList('/contacts?metric=inactiveContacts');
    await waitFor(() => expect(gets('contacts/statistics')).toHaveLength(1));
    // Never unfiltered while the members are on their way.
    expect(listQueries()).toEqual([]);
    members({ data: { members: { inactiveContacts: ['c1'] } } });
    await waitFor(() => expect(lastQuery().get('ids')).toBe('c1'));
    expect(listQueries().every((query) => query.get('ids') === 'c1')).toBe(
      true,
    );
  });

  it.each([
    ['the list', '/contacts', 'contacts'],
    ['the board', '/leads', 'leads'],
  ])(
    'shows %s as loading, not what an earlier visit left, while a card’s members are on their way',
    async (_, path, entity) => {
      await renderList(path);
      expect(await screen.findAllByText('Ana Souza')).not.toHaveLength(0);
      answer = (call) =>
        call.path === `${entity}/statistics`
          ? new Promise(() => undefined)
          : page();
      // A later visit, in the same application and its cache.
      act(() => goRef.to(`${path}?metric=inactiveContacts`));
      await waitFor(() => expect(gets(`${entity}/statistics`)).toHaveLength(1));
      expect(screen.queryByText('Ana Souza')).toBeNull();
    },
  );

  it('reads only its columns on the board, not the list beside them', async () => {
    await renderList('/leads');
    await waitFor(() =>
      expect(
        gets('leads').some((call) => searchOf(call).get('status') === 'new'),
      ).toBe(true),
    );
    const reads = gets('leads')
      .map(searchOf)
      .filter((query) => query.has('page'));
    // Each column asks with its status; no read without one.
    expect(reads.length).toBeGreaterThan(0);
    expect(reads.every((query) => Boolean(query.get('status')))).toBe(true);
  });

  it('shows the global search’s found records as a chip of their own', async () => {
    await renderList('/contacts?ids=c1,c2&found=Brazil%20buyers');
    await waitFor(() => expect(lastQuery().get('ids')).toBe('c1,c2'));
    expect(
      screen.getByText(
        text('globalSearch.foundChip', { title: 'Brazil buyers' }),
      ),
    ).toBeTruthy();
    await userEvent.click(removeButton(text('showing')));
    await waitFor(() => expect(lastQuery().get('ids')).toBe(null));
    expect(screen.getByTestId('location').textContent).toBe('');
  });
});

describe('a CRM list’s custom fields', () => {
  // A select field and a text field (settings/custom-fields): neither is a
  // column; the select one is a filter.
  const region = {
    key: 'cf_region01',
    label: 'Region',
    type: 'select',
    options: ['North', 'South'],
  };
  const note = { key: 'cf_note0001', label: 'Private note', type: 'text' };
  const withCustom = {
    ...metadata,
    customFields: { companies: [], contacts: [region, note] },
  } as unknown as Partial<Metadata>;

  it('shows no custom column and filters by a select field’s choices', async () => {
    answer = () => ({
      ...page(),
      data: [{ ...contact, customFields: { cf_region01: 'North' } }],
    });
    renderCrm(
      <Routes>
        <Route path='/:entity' element={<Page />} />
      </Routes>,
      { route: '/contacts', api, metadata: withCustom },
    );
    expect(await screen.findByText('Ana Souza')).toBeTruthy();
    expect(screen.queryByRole('columnheader', { name: 'Region' })).toBe(null);
    await userEvent.click(filtersButton());
    expect(screen.queryByRole('menuitem', { name: 'Private note' })).toBe(null);
    await userEvent.click(
      await screen.findByRole('menuitem', { name: 'Region' }),
    );
    await userEvent.click(
      await screen.findByRole('menuitemradio', { name: 'South' }),
    );
    await waitFor(() =>
      expect(lastQuery().get('custom')).toBe(
        JSON.stringify({ cf_region01: 'South' }),
      ),
    );
    // Cleared with the other conditions.
    await userEvent.click(removeButton('Region'));
    await waitFor(() => expect(lastQuery().has('custom')).toBe(false));
  });
});
