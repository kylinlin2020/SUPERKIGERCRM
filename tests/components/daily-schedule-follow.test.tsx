import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, expect, it, vi } from 'vitest';

import {
  useAlignDailySchedules,
  useFollowDailySchedule,
} from '../../client/components/crm/schedules.js';

// A work agent's daily scheduler task follows the agent and its daily
// trigger: paused when either goes off, enabled again when both are on, and
// left alone by whoever may not manage the schedules.

let canManage = true;
vi.mock('@nocobase/app-plugin-authorization/client', () => ({
  useCan: ({ resource }: { resource: { id: string } }) => ({
    can: canManage && resource.id === 'scheduler.schedules',
  }),
}));
let enabled = true;
const request = vi.fn(async ({ path }: { path: string; method?: string }) =>
  path === 'scheduler/schedules'
    ? {
        data: [
          { id: 's-1', key: 'crm.lead-signals', enabled },
          { id: 's-2', key: 'crm.file-sweep', enabled: true },
        ],
        meta: { total: 2 },
      }
    : { data: {} },
);
vi.mock('@nocobase/app-client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@nocobase/app-client')>()),
  useApiClient: () => ({ request }),
}));
// Keyed by the signed-in account, which no provider gives here.
vi.mock('../../client/components/admin-hooks.js', async (importOriginal) => ({
  ...(await importOriginal<
    typeof import('../../client/components/admin-hooks.js')
  >()),
  useAdminQueryKey: () => ['admin'],
}));

const follow = () => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return renderHook(() => useFollowDailySchedule(), {
    wrapper: ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  }).result.current;
};
const posts = () =>
  request.mock.calls
    .map(([input]) => input)
    .filter((input) => input.method === 'POST')
    .map((input) => input.path);

beforeEach(() => {
  canManage = true;
  enabled = true;
  request.mockClear();
});

it('pauses the task when the daily trigger goes off', async () => {
  await follow()('leads', { enabled: true, triggers: { daily: false } });
  expect(posts()).toEqual(['scheduler/schedules/s-1/disable']);
});

it('pauses the task when the agent goes off, its daily trigger on', async () => {
  await follow()('leads', { enabled: false, triggers: { daily: true } });
  expect(posts()).toEqual(['scheduler/schedules/s-1/disable']);
});

it('enables a paused task when the agent and its daily trigger are on', async () => {
  enabled = false;
  await follow()('leads', { enabled: true, triggers: { daily: true } });
  expect(posts()).toEqual(['scheduler/schedules/s-1/enable']);
});

it('leaves a task already as it should be', async () => {
  enabled = false;
  await follow()('leads', { enabled: true, triggers: { daily: false } });
  expect(posts()).toEqual([]);
});

it('changes nothing for an agent without a daily task', async () => {
  await follow()('capture', { enabled: false, triggers: {} });
  expect(request).not.toHaveBeenCalled();
});

it('changes nothing for whoever may not manage the schedules', async () => {
  canManage = false;
  await follow()('leads', { enabled: false, triggers: { daily: true } });
  expect(request).not.toHaveBeenCalled();
});

it('aligns the daily tasks with the switches once when the Agents page opens', async () => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const switches = {
    leads: { enabled: true, triggers: { daily: false } },
    capture: { enabled: true, triggers: {} },
  };
  const { rerender } = renderHook(() => useAlignDailySchedules(switches), {
    wrapper: ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  });
  await waitFor(() =>
    expect(posts()).toEqual(['scheduler/schedules/s-1/disable']),
  );
  rerender();
  await Promise.resolve();
  expect(posts()).toHaveLength(1);
});
