import type { ApiCall } from '@nocobase/app-testing/client';
import { screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { renderCrm } from '../helpers/crm-client.js';

// The count beside Tasks in the menu: the reader's open tasks due by the end
// of today in the business time zone, those overdue included, for whoever
// sees the tasks page.

// The inbox's count and refresh are the notification plugin's, which the
// fixture does not register.
vi.mock('@nocobase/app-plugin-notification-in-app/client/inbox', () => ({
  useInboxRefresh: () => undefined,
  useInboxUnreadCount: () => ({ data: 0 }),
}));

const { useTasksDue } =
  await import('../../client/components/crm/waiting-count.js');

const api = vi.fn((call: ApiCall): unknown =>
  call.method === 'GET' && call.path === 'tasks'
    ? {
        data: [],
        meta: { page: 1, pageSize: 1, total: 4, titles: {}, names: {} },
      }
    : undefined,
);
const taskCalls = () =>
  api.mock.calls.map(([call]) => call).filter((call) => call.path === 'tasks');

function Count() {
  return <output aria-label='Tasks due'>{useTasksDue()}</output>;
}

const renderCount = (canSeeTasks: boolean) =>
  renderCrm(<Count />, {
    api,
    grants: canSeeTasks
      ? [{ resource: { type: 'page', id: 'crm-tasks' }, actions: ['access'] }]
      : [],
  });

beforeEach(() => {
  // 22:30 on 3 December in Shanghai.
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-03T14:30:00Z'));
  api.mockClear();
});

afterEach(() => {
  vi.useRealTimers();
});

it("counts the reader's open tasks due by the end of the business day", async () => {
  await renderCount(true);
  await waitFor(() =>
    expect(screen.getByLabelText('Tasks due').textContent).toBe('4'),
  );
  // The day's last instant in Shanghai, 23:59:59.999 at UTC+8.
  expect(taskCalls()).toEqual([
    {
      method: 'GET',
      path: 'tasks',
      query: {
        involvedId: 'rep',
        status: 'open',
        dueTo: '2026-12-03T15:59:59.999Z',
        pageSize: '1',
      },
    },
  ]);
});

it('asks nothing for someone who does not see the tasks page', async () => {
  await renderCount(false);
  // The workspace and the permissions read, the count staying at none.
  await waitFor(() =>
    expect(api).toHaveBeenCalledWith(
      expect.objectContaining({ path: 'authorization/permissions' }),
    ),
  );
  await waitFor(() =>
    expect(api).toHaveBeenCalledWith(
      expect.objectContaining({ path: 'workspace' }),
    ),
  );
  expect(screen.getByLabelText('Tasks due').textContent).toBe('0');
  expect(taskCalls()).toEqual([]);
});
