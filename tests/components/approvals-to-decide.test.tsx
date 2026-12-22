import type { ApiCall } from '@nocobase/app-testing/client';
import { screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { renderCrm } from '../helpers/crm-client.js';

// The count beside Approvals in the menu: the approvals submitted to the
// reader and not yet decided, for whoever may decide them.

// The inbox's count and refresh are the notification plugin's, which the
// fixture does not register.
vi.mock('@nocobase/app-plugin-notification-in-app/client/inbox', () => ({
  useInboxRefresh: () => undefined,
  useInboxUnreadCount: () => ({ data: 0 }),
}));

const { useApprovalsToDecide } =
  await import('../../client/components/crm/waiting-count.js');

const api = vi.fn((call: ApiCall): unknown =>
  call.method === 'GET' && call.path === 'approvals'
    ? {
        data: [],
        meta: { page: 1, pageSize: 1, total: 3, titles: {}, names: {} },
      }
    : undefined,
);
const approvalCalls = () =>
  api.mock.calls
    .map(([call]) => call)
    .filter((call) => call.path === 'approvals');

function Count() {
  return <output aria-label='To decide'>{useApprovalsToDecide()}</output>;
}

// The manager, who decides approvals or not.
const renderCount = (canApprove: boolean) =>
  renderCrm(<Count />, {
    api,
    user: { id: 'mgr', name: 'Morgan Manager' },
    metadata: {
      userId: 'mgr',
      users: [
        {
          id: 'mgr',
          name: 'Morgan Manager',
          roles: ['manager'],
          disabled: false,
          canApprove,
        },
      ],
    },
  });

beforeEach(() => {
  api.mockClear();
});

it('counts the pending approvals submitted to the reader', async () => {
  await renderCount(true);
  await waitFor(() =>
    expect(screen.getByLabelText('To decide').textContent).toBe('3'),
  );
  expect(approvalCalls()).toEqual([
    {
      method: 'GET',
      path: 'approvals',
      query: { approverId: 'mgr', status: 'pending', pageSize: '1' },
    },
  ]);
});

it('asks nothing for someone who does not decide approvals', async () => {
  await renderCount(false);
  await waitFor(() =>
    expect(api).toHaveBeenCalledWith(
      expect.objectContaining({ path: 'workspace' }),
    ),
  );
  expect(screen.getByLabelText('To decide').textContent).toBe('0');
  expect(approvalCalls()).toEqual([]);
});
