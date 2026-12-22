import type { ApiCall } from '@nocobase/app-testing/client';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactElement } from 'react';
import { Route, Routes, useLocation } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Metadata } from '../../client/components/crm/api.js';
import { renderCrm } from '../helpers/crm-client.js';

// The task page is laid out as the lead's: no header, the particulars
// in groups on the left, the timeline and its other tabs on the right.

// No mail in these pages: the Mail plugin needs the application root, which
// these tests do not mount (tests/components/record-mail.test.tsx covers mail).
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
// The long text's fold measures itself; jsdom has no observer to do so.
beforeEach(() => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    },
  );
});
afterEach(() => {
  vi.unstubAllGlobals();
});

const { default: EntityDetail } =
  await import('../../client/pages/crm-entity-detail.js');

function Where(): ReactElement {
  return <output data-testid='where'>{useLocation().pathname}</output>;
}

const planned = {
  id: 'act-1',
  name: '新域零售 培训计划沟通',
  status: 'open',
  ownerId: 'rep',
  dueAt: '2026-10-23T03:00:00.000Z',
  endAt: '2026-10-23T04:00:00.000Z',
  leadId: 'lead-1',
  description: '回顾最新进展',
  attachments: [],
  createdAt: '2026-09-22T02:00:00.000Z',
  updatedAt: '2026-09-22T02:00:00.000Z',
};

let record: Record<string, unknown> = {};
let history: Record<string, unknown>[] = [];
let canDelete = true;
// The task's page as the server gives it, its AI preparation (none yet)
// and the plans agents proposed that would change it (none); every change
// answers as made.
const api = vi.fn((call: ApiCall): unknown => {
  const { method, path } = call;
  if (method !== 'GET') return { data: {} };
  if (path === 'tasks/act-1')
    return {
      data: {
        record,
        titles: { 'lead-1': '罗雨萱 / 新域零售' },
        names: {},
        related: {},
        relatedTotals: {},
        history,
        historyTotal: history.length,
        permissions: { edit: true, delete: canDelete, approve: false },
      },
    };
  if (path === 'tasks/act-1/preparations/latest') return { data: null };
  if (path === 'plans') return { data: [], meta: { total: 0 } };
  return undefined;
});
const changes = (path: string) =>
  api.mock.calls
    .map(([call]) => call)
    .filter((call) => call.method === 'PATCH' && call.path === path);

// 赵敏, a sales rep who may assign, with the assistant on.
const metadata: Partial<Metadata> = {
  assign: true,
  assistant: true,
  chat: true,
  users: [
    {
      id: 'rep',
      name: '赵敏',
      roles: ['sales-representative'],
      disabled: false,
      canApprove: false,
    },
  ],
};

const renderPage = async (path = '/tasks/act-1') => {
  const view = await renderCrm(
    <Routes>
      <Route
        path='/:entity/:id/*'
        element={
          <>
            <EntityDetail entity='tasks' id='act-1' />
            <Where />
          </>
        }
      />
    </Routes>,
    {
      api,
      metadata,
      route: path,
      locale: 'zh-CN',
      // The preparation chip looks up its status word before it knows
      // there is no preparation (`evaluation.statuses.`, never shown), which
      // a running application renders as nothing.
      strictTranslations: false,
    },
  );
  // The page, once the task is read.
  await screen.findByRole('heading', { level: 1 });
  return view;
};

beforeEach(() => {
  api.mockClear();
  record = { ...planned };
  canDelete = true;
  history = [];
});

describe('the task page', () => {
  it('heads the page with the name, its lead in a card of its own', async () => {
    await renderPage();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toContain(
      '新域零售 培训计划沟通',
    );
    // No generic header line with the record's id.
    expect(screen.queryByText(/ID: act-1/)).toBeNull();
    // The task's card, then the card of the lead it concerns, picked there.
    for (const group of ['概况', '关联线索'])
      expect(screen.getByRole('heading', { name: group })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: '详情' })).toBeNull();
    expect(
      screen.getByRole('link', { name: '罗雨萱 / 新域零售' }),
    ).toBeTruthy();
    // A planned task has no completion time yet.
    expect(screen.queryByText('完成时间')).toBeNull();
  });

  // Its owner may have the AI prepare it, before the first preparation by
  // the button the chip later replaces (task-preparation.tsx).
  it('offers the AI prep to the owner of an open task with a record', async () => {
    await renderPage();
    expect(await screen.findByRole('button', { name: 'AI 准备' })).toBeTruthy();
  });

  it('offers completing it only while the task is open', async () => {
    await renderPage();
    expect(screen.getByRole('button', { name: '完成' })).toBeTruthy();
  });

  it('cancels an open task once that is confirmed', async () => {
    await renderPage();
    await userEvent.click(screen.getByRole('button', { name: '取消任务' }));
    expect(changes('tasks/act-1')).toEqual([]);
    const dialog = await screen.findByRole('dialog');
    await userEvent.click(
      within(dialog).getByRole('button', { name: '取消任务' }),
    );
    await waitFor(() =>
      expect(changes('tasks/act-1').map((call) => call.json)).toEqual([
        { status: 'cancelled' },
      ]),
    );
  });

  // The outcome of a planned task goes through "Record outcome", which
  // completes it and has the AI follow up; typed into the field it would
  // do neither, so the field waits until there is one.
  // Marking it done from the status menu records its outcome, as the
  // button does, rather than completing it with nothing for the AI to read.
  it('records the outcome when the status menu marks a planned task completed', async () => {
    await renderPage();
    await userEvent.click(screen.getByRole('button', { name: '状态' }));
    await userEvent.click(
      await screen.findByRole('menuitem', { name: '已完成' }),
    );
    expect(await screen.findByRole('dialog')).toBeTruthy();
    expect(
      api.mock.calls.some(
        ([call]) =>
          call.method === 'PATCH' &&
          call.path.startsWith('tasks/') &&
          (call.json as { status?: string } | undefined)?.status ===
            'completed',
      ),
    ).toBe(false);
  });

  it('tells the result in the timeline, under the entry that completed it', async () => {
    record = {
      ...planned,
      status: 'completed',
      completedAt: '2026-10-23T04:30:00.000Z',
      result: '客户确认了报价',
    };
    history = [
      {
        id: 'done',
        entity: 'tasks',
        recordId: 'act-1',
        actorId: 'rep',
        action: 'status',
        fromValue: 'open',
        toValue: 'completed',
        changes: { status: 'completed', result: '客户确认了报价' },
        createdAt: '2026-10-23T04:30:00.000Z',
      },
    ];
    await renderPage();
    expect(screen.queryByRole('button', { name: '完成' })).toBeNull();
    // Not a row of the page: told once, under its entry.
    expect(screen.queryByText('结果')).toBeNull();
    expect(screen.getAllByText('客户确认了报价')).toHaveLength(1);
  });

  it('shows a comment of several lines whole under its line, and edits it in place', async () => {
    const comment = {
      id: 'comment-1',
      action: 'comment',
      entity: 'tasks',
      recordId: 'act-1',
      actorId: 'rep',
      changes: { text: '客户确认下周三演示\n需要准备报价单' },
      editedAt: '2026-09-23T02:00:00.000Z',
      createdAt: '2026-09-22T03:00:00.000Z',
    };
    history = [
      {
        ...comment,
        id: 'edit-1',
        action: 'commentEdited',
        changes: { text: comment.changes.text, commentId: 'comment-1' },
        createdAt: '2026-09-23T02:00:00.000Z',
      },
      comment,
    ];
    await renderPage();
    // No word before a comment on its line; its text reads whole below it,
    // as the UI Library's comment thread shows one, and its edits are not
    // entries.
    expect(screen.queryByText('评论：')).toBeNull();
    expect(screen.getAllByText(/需要准备报价单/)).toHaveLength(1);
    expect(screen.getByText('已编辑')).toBeTruthy();
    expect(screen.queryByText('编辑了评论')).toBeNull();
    // Its author changes it in place, from the line's "…" menu.
    const line = document.querySelector<HTMLElement>(
      '[data-comment="comment-1"]',
    );
    await userEvent.click(
      within(line as HTMLElement).getByRole('button', { name: '更多…' }),
    );
    await userEvent.click(
      await screen.findByRole('menuitem', { name: '编辑' }),
    );
    expect(
      (
        screen
          .getAllByRole('textbox', { name: '评论' })
          .at(-1) as HTMLTextAreaElement
      ).value,
    ).toContain('需要准备报价单');
  });

  it('writes comments in the timeline, with no Comments tab, and keeps the tab in the address', async () => {
    await renderPage();
    expect(screen.getByRole('tab', { name: /动态/ }).textContent).toBe('动态');
    expect(screen.queryByRole('tab', { name: /评论/ })).toBeNull();
    expect(screen.getByRole('textbox', { name: '评论' })).toBeTruthy();
    await userEvent.click(screen.getByRole('tab', { name: /附件/ }));
    expect(screen.getByTestId('where').textContent).toBe(
      '/tasks/act-1/attachments',
    );
  });

  it('puts deleting in the More menu only for whoever may delete', async () => {
    await renderPage();
    await userEvent.click(screen.getByRole('button', { name: '更多…' }));
    expect(
      await screen.findByRole('menuitem', { name: '删除任务' }),
    ).toBeTruthy();
  });

  it('leaves the More menu out without delete permission', async () => {
    canDelete = false;
    await renderPage();
    expect(screen.queryByRole('button', { name: '更多…' })).toBeNull();
  });
});
