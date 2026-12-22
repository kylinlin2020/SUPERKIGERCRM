import type { ApiCall } from '@nocobase/app-testing/client';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Metadata } from '../../client/components/crm/api.js';
import zhCN from '../../client/locales/zh-CN.js';
import { renderCrm } from '../helpers/crm-client.js';

// The task list reads as a to-do list: open tasks by when they are due,
// then what is done or cancelled, folded at first, each ticked or set aside
// in place.

const { TaskList } = await import('../../client/components/crm/task-list.js');

function Page({
  status,
  filtered = false,
  onClear = () => undefined,
}: {
  status: string;
  filtered?: boolean;
  onClear?: () => void;
}): ReactElement {
  const params = new URLSearchParams({ search: '' });
  return (
    <TaskList
      params={params}
      status={status}
      filtered={filtered}
      onClear={onClear}
    />
  );
}

const task = (
  id: string,
  name: string,
  status: string,
  ownerId = 'rep',
): Record<string, unknown> => ({
  id,
  name,
  status,
  ownerId,
  // Untimed, so the open ones sit in a group shown at first.
  dueAt: null,
  leadId: 'lead-1',
  internalParticipants: [],
});

const page = (data: Record<string, unknown>[]) => ({
  data,
  meta: {
    total: data.length,
    page: 1,
    pageSize: 50,
    titles: { 'lead-1': '罗雨萱 / 新域零售' },
    names: {},
  },
});

// The list's own feedback, in the application's wording.
const feedback = zhCN.listFeedback;
// A sales rep, 赵敏, who may update their own tasks only.
const metadata: Partial<Metadata> = {
  users: [
    {
      id: 'rep',
      name: '赵敏',
      roles: ['sales-representative'],
      disabled: false,
      canApprove: false,
    },
  ],
  permissions: {
    tasks: { update: { fields: '*', all: false } },
  } as unknown as Metadata['permissions'],
};
// The open tasks, then the closed ones, as GET tasks answers them.
const lists = (query: ApiCall['query']): unknown =>
  query?.excludeStatus === 'open'
    ? page([
        task('done-1', '已完成的任务', 'completed'),
        task('off-1', '已取消的任务', 'cancelled'),
      ])
    : page([
        task('open-1', '我的待办', 'open'),
        task('open-2', '别人的待办', 'open', 'other'),
      ]);
// What GET tasks answers in the test; changes answer as they are made.
let answer: (call: ApiCall) => unknown = (call) => lists(call.query);
const api = vi.fn((call: ApiCall): unknown =>
  call.method === 'GET' && call.path === 'tasks'
    ? answer(call)
    : call.method === 'GET'
      ? undefined
      : { data: {} },
);
// The task list reads, by their query.
const reads = () =>
  api.mock.calls
    .map(([call]) => call)
    .filter((call) => call.method === 'GET' && call.path === 'tasks')
    .map((call) => call.query ?? {});

const renderList = (
  status = '',
  filters: { filtered?: boolean; onClear?: () => void } = {},
) =>
  renderCrm(<Page status={status} {...filters} />, {
    api,
    locale: 'zh-CN',
    metadata,
  });

beforeEach(() => {
  localStorage.clear();
  answer = (call) => lists(call.query);
  api.mockClear();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('the task list', () => {
  // A failed read is said so, with a retry, never drawn as an empty list
  // (components/crm/list-feedback.tsx).
  it('says a failed read failed and reads again on Retry', async () => {
    let fail = true;
    answer = () =>
      fail
        ? new Response(null, { status: 503 })
        : page([task('open-1', '我的待办', 'open')]);
    // The read is tried again a few times, backing off, before it fails.
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await renderList();
    await act(() => vi.advanceTimersByTimeAsync(10_000));
    expect(await screen.findByText(feedback.failed)).toBeTruthy();
    expect(screen.queryByText(feedback.empty)).toBeNull();
    fail = false;
    await userEvent.click(screen.getByRole('button', { name: feedback.retry }));
    expect(await screen.findByText('我的待办')).toBeTruthy();
  });

  it('tells nothing yet from no results, and clears the filters', async () => {
    answer = () => page([]);
    const first = await renderList();
    expect(await screen.findByText(feedback.empty)).toBeTruthy();
    expect(screen.queryByRole('button', { name: feedback.clear })).toBeNull();
    first.unmount();
    const onClear = vi.fn();
    await renderList('', { filtered: true, onClear });
    expect(await screen.findByText(feedback.noResults)).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: feedback.clear }));
    expect(onClear).toHaveBeenCalledOnce();
  });

  it('lists what is to do, then what is closed folded away', async () => {
    await renderList();
    expect(await screen.findByText('我的待办')).toBeTruthy();
    const closedGroup = screen.getByRole('button', { name: /已结束/ });
    expect(closedGroup.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByText('已完成的任务')).toBeNull();
    // Open tasks soonest first; what is done latest first.
    expect(reads()).toContainEqual(
      expect.objectContaining({ status: 'open', orderBy: 'dueAt' }),
    );
    expect(reads()).toContainEqual(
      expect.objectContaining({ excludeStatus: 'open', orderBy: '-updatedAt' }),
    );
    await userEvent.click(closedGroup);
    expect(await screen.findByText('已完成的任务')).toBeTruthy();
    expect(screen.getByText('我的待办')).toBeTruthy();
    // Completed is ticked; cancelled has no box to tick.
    expect(
      screen
        .getByRole('checkbox', { name: '重新打开' })
        .getAttribute('aria-checked'),
    ).toBe('true');
    expect(screen.getAllByRole('checkbox', { name: '重新打开' })).toHaveLength(
      1,
    );
  });

  it('shows the tasks due later at first, only the closed ones folded', async () => {
    answer = ({ query }) =>
      query?.excludeStatus === 'open'
        ? page([task('done-1', '已完成的任务', 'completed')])
        : page([
            {
              ...task('later-1', '下个月的待办', 'open'),
              dueAt: '2099-01-05T01:00:00.000Z',
            },
          ]);
    await renderList();
    expect(await screen.findByText('下个月的待办')).toBeTruthy();
    expect(
      screen
        .getByRole('button', { name: /以后/ })
        .getAttribute('aria-expanded'),
    ).toBe('true');
    expect(
      screen
        .getByRole('button', { name: /已结束/ })
        .getAttribute('aria-expanded'),
    ).toBe('false');
  });

  it('completes a task through its outcome dialog and opens it again', async () => {
    await renderList();
    await screen.findByText('我的待办');
    // Someone else's task is not the reader's to tick, once the reader's
    // permissions are read.
    await waitFor(() =>
      expect(
        screen
          .getAllByRole('checkbox', { name: '标记为已完成' })[1]!
          .hasAttribute('data-disabled'),
      ).toBe(true),
    );
    const boxes = screen.getAllByRole('checkbox', { name: '标记为已完成' });
    // Ticking asks what came of it, as the task page's Complete does.
    await userEvent.click(boxes[0]!);
    const dialog = await screen.findByRole('dialog');
    expect(api).not.toHaveBeenCalledWith(
      expect.objectContaining({ method: 'PATCH', path: 'tasks/open-1' }),
    );
    await userEvent.click(within(dialog).getByRole('button', { name: '完成' }));
    await waitFor(() =>
      expect(api).toHaveBeenCalledWith({
        method: 'POST',
        path: 'tasks/open-1/recordOutcome',
        json: expect.objectContaining({ outcome: '' }),
      }),
    );
    await userEvent.click(screen.getByRole('button', { name: /已结束/ }));
    await userEvent.click(
      await screen.findByRole('checkbox', { name: '重新打开' }),
    );
    await waitFor(() =>
      expect(api).toHaveBeenCalledWith({
        method: 'PATCH',
        path: 'tasks/done-1',
        json: { status: 'open' },
      }),
    );
  });

  it('lists one status alone when the filters pick it', async () => {
    await renderList('completed');
    await screen.findByText('我的待办');
    expect(screen.queryByRole('tab')).toBeNull();
    expect(reads().every((query) => !('excludeStatus' in query))).toBe(true);
    expect(reads()).toContainEqual(
      expect.objectContaining({ status: 'completed' }),
    );
  });
});
