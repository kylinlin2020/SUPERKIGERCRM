import type { ApiCall } from '@nocobase/app-testing/client';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { renderCrm } from '../helpers/crm-client.js';

// A company's signals (client/components/crm/company-signals.tsx): the
// whole list with their sources, marking a signal seen or dismissing it;
// and, under the company's title, the chip that checks now and the Watch
// button, for whoever may edit the company.
const { CompanySignals, SignalsStatus, WatchButton } =
  await import('../../client/components/crm/company-signals.js');
const signal = {
  id: 's1',
  type: 'funding',
  title: 'Acme raised a Series B.',
  summary: 'Led by Example Capital.',
  occurredOn: '2026-10-02',
  sources: [{ title: 'Acme B', url: 'https://n.example.cn/b', site: 'News' }],
  status: 'new',
  // Found yesterday: new for a week.
  createdAt: new Date(Date.now() - 86_400_000).toISOString(),
};
// What the company's signals read answers, the page after it, and what a
// check finds.
let data: Record<string, unknown> = {};
let later: Record<string, unknown> | undefined;
let found: unknown[] = [];
const api = vi.fn((call: ApiCall): unknown => {
  const { method, path, query } = call;
  if (method === 'GET' && path === 'companies/c1/signals')
    return { data: query?.page === '2' && later ? later : data };
  if (method === 'POST' && path === 'companies/c1/signals/check')
    return { data: { found } };
  if (method === 'PATCH' || method === 'PUT') return {};
  return undefined;
});
// Whether a call of this method, path and body was sent.
const sent = (method: string, path: string, json?: unknown) =>
  api.mock.calls.some(
    ([call]) =>
      call.method === method &&
      call.path === path &&
      (json === undefined ||
        JSON.stringify(call.json) === JSON.stringify(json)),
  );
const page = () => renderCrm(<CompanySignals companyId='c1' />, { api });
const heading = () =>
  renderCrm(
    <>
      <SignalsStatus companyId='c1' companyName='Acme' />
      <WatchButton companyId='c1' />
    </>,
    { api },
  );
beforeEach(() => {
  api.mockClear();
  later = undefined;
  found = [];
  data = {
    available: true,
    watched: false,
    inDailyCheck: true,
    checkedAt: '2026-10-14T01:30:00.000Z',
    canEdit: true,
    total: 2,
    open: 1,
    fresh: 1,
    page: 1,
    pageSize: 20,
    signals: [
      signal,
      { ...signal, id: 's2', title: 'Old news', status: 'dismissed' },
    ],
  };
});

it('lists the signals with their sources, and lets an editor decide', async () => {
  await page();
  expect(await screen.findByText('Acme raised a Series B.')).toBeTruthy();
  expect(screen.getAllByText('Funding')).toHaveLength(2);
  expect(
    (screen.getAllByText('News')[0]!.closest('a') as HTMLAnchorElement).href,
  ).toBe('https://n.example.cn/b');
  expect(
    screen.getByText(
      'Checked on the web every week while it has an open deal. Last checked 2026-10-14 09:30.',
    ),
  ).toBeTruthy();
  // A dismissed one is listed last; dismissing is the one decision, which
  // can be undone, and nothing is marked seen.
  expect(screen.getByText('Dismissed')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Seen' })).toBeNull();
  expect(screen.getAllByRole('button', { name: 'Dismiss' })).toHaveLength(1);
  // A dismissed one can be restored.
  fireEvent.click(screen.getByRole('button', { name: 'Restore' }));
  await waitFor(() =>
    expect(sent('PATCH', 'signals/s2', { status: 'new' })).toBe(true),
  );
  fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
  await waitFor(() =>
    expect(sent('PATCH', 'signals/s1', { status: 'dismissed' })).toBe(true),
  );
  // Checked now from the list too; its Watch is under the company's title.
  expect(screen.queryByRole('button', { name: 'Watch' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Check now' }));
  await waitFor(() =>
    expect(screen.getByText('Nothing new found.')).toBeTruthy(),
  );
});

it("checks now from the chip under the company's title, which counts the new ones, and watches it", async () => {
  found = [signal];
  // The chip counts the new ones as the server does, whatever the page.
  data = { ...data, fresh: 1, total: 9, open: 7 };
  await heading();
  expect(await screen.findByText('1 new')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Watch' }));
  await waitFor(() =>
    expect(sent('PUT', 'companies/c1/signals/watch', { watched: true })).toBe(
      true,
    ),
  );
  fireEvent.click(screen.getByRole('button', { name: 'Check now' }));
  await waitFor(() =>
    expect(screen.getByText('New signals found: 1.')).toBeTruthy(),
  );
  expect(sent('POST', 'companies/c1/signals/check')).toBe(true);
});

it('says when nothing can search, and offers no changes to a reader', async () => {
  data = { ...data, available: false, canEdit: false, signals: [] };
  await page();
  await heading();
  expect(
    await screen.findByText(
      'Checking on the web needs a model service, set up in System settings → AI → Model services.',
    ),
  ).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Check now' })).toBeNull();
  expect(screen.queryByLabelText('Watch')).toBeNull();
  expect(screen.getByText(/No signals yet/)).toBeTruthy();
});

it('loads the next page as the list reaches its end', async () => {
  data = { ...data, total: 3 };
  later = {
    ...data,
    page: 2,
    signals: [{ ...signal, id: 's3', title: 'Older news' }],
  };
  await page();
  fireEvent.click(await screen.findByRole('button', { name: 'Load more' }));
  await waitFor(() => expect(screen.getByText('Older news')).toBeTruthy());
  expect(api.mock.calls.at(-1)?.[0]).toMatchObject({
    method: 'GET',
    path: 'companies/c1/signals',
    query: { page: '2', pageSize: '20' },
  });
  // All three loaded: nothing more to load.
  expect(screen.queryByRole('button', { name: 'Load more' })).toBeNull();
});
