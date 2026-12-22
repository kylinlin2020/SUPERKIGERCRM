import { AuthenticationProvider } from '@nocobase/app-plugin-authentication/client';
import type { ApiCall } from '@nocobase/app-testing/client';
import { QueryClient, useQueryClient } from '@tanstack/react-query';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect, type ReactElement, type ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { crmMetadata, renderCrm } from '../helpers/crm-client.js';

// The assistant can answer, so the cards offer Discuss (tests/setup/agent-chat-fake).
vi.mock('@nocobase/app-plugin-agents/client/chat', async (importOriginal) =>
  (await import('../setup/agent-chat-fake.js')).fakeChatModule(
    await importOriginal(),
  ),
);

const state = vi.hoisted(() => ({
  // The mailboxes the reader may send from.
  senders: [] as { id: string; address: string }[],
  // The email step's send, which the card's "accept all" calls.
  send: vi.fn(),
}));
// Whether the reader may assign, and whether there is a model to ask (the
// workspace's `assistant`).
let assign = true;
let assistant = true;
// What a write answers (the AI writing up the notes answers its text).
let answer: unknown = { data: {} };
// The records a card names, read one at a time (useRecord): act-1 long gone
// by (overdue); any other task still ahead, already prepared; and the lead.
const recordOf = (entity: string, id: string) =>
  entity === 'tasks'
    ? {
        id,
        name: '首次电话',
        status: 'open',
        ownerId: 'rep',
        dueAt:
          id === 'act-1'
            ? '2020-01-01T02:00:00.000Z'
            : '2099-01-01T02:00:00.000Z',
        description:
          id === 'act-1'
            ? ''
            : '**准备要点**\n- 梳理方案\n\n**邮件草稿**\n\n方案\n\n您好。',
      }
    : { id, name: '张伟', company: '沃格光电', ownerId: 'rep' };
const api = vi.fn((call: ApiCall): unknown => {
  if (call.method !== 'GET') return answer;
  const id = call.query?.ids;
  if (typeof id === 'string')
    return {
      data: [recordOf(call.path, id)],
      meta: { total: 1, page: 1, pageSize: 1, titles: {}, names: {} },
    };
  return undefined;
});
// The writes the card sent, as path, method and body.
const writes = () =>
  api.mock.calls
    .map(([call]) => call)
    .filter((call) => call.method !== 'GET')
    .map((call) => [call.path, call.method, call.json] as const);
// No mail here: the Mail plugin needs the application root, which these
// tests do not mount, so the email step and the mail hooks are stand-ins.
// The email step has tests of its own (email-step.test.tsx).
vi.mock('../../client/components/crm/email-step.js', () => ({
  // As the real one: sent with the whole card, what else it writes goes
  // first.
  EmailStep: ({
    sendRef,
    beforeSend,
  }: {
    sendRef?: { current: ((all: boolean) => Promise<void>) | null };
    beforeSend?: () => Promise<void>;
  }) => {
    if (sendRef)
      sendRef.current = async (all: boolean) => {
        if (all) await beforeSend?.();
        await state.send(all);
      };
    return null;
  },
}));
vi.mock('../../client/components/crm/mail.js', async (importOriginal) => ({
  ...(await importOriginal<
    typeof import('../../client/components/crm/mail.js')
  >()),
  useMailSetup: () => ({
    can: false,
    companies: [],
    providers: [],
    senders: state.senders,
    loading: false,
  }),
  useMailComposer: () => ({
    available: false,
    compose: () => undefined,
    composer: null,
  }),
}));

const { VerdictPanel } =
  await import('../../client/components/crm/lead-evaluation.js');

// The card in the manager's workspace, in Chinese, once the workspace and
// every record it names are read.
let queries: QueryClient | undefined;
function Settled({ children }: { children: ReactNode }): ReactElement {
  const client = useQueryClient();
  useEffect(() => {
    queries = client;
  });
  return <>{children}</>;
}
async function render(ui: ReactElement) {
  const view = await renderCrm(<Settled>{ui}</Settled>, {
    api,
    locale: 'zh-CN',
    user: { id: 'manager', name: '李明' },
    metadata: {
      userId: 'manager',
      assign,
      assistant,
      settings: {
        ...crmMetadata().settings,
        timeZone: 'Asia/Shanghai',
        aiLanguage: 'zh-CN',
      },
      users: [
        {
          id: 'rep',
          name: '赵敏',
          roles: ['sales-representative'],
          disabled: false,
          canApprove: false,
        },
        {
          id: 'manager',
          name: '李明',
          roles: ['sales-manager'],
          disabled: false,
          canApprove: true,
        },
      ],
    },
  });
  await settled();
  return {
    ...view,
    // Rendered again inside the same providers, so the card keeps its state.
    rerender: async (next: ReactElement) => {
      await view.rerender(
        <AuthenticationProvider>
          <Settled>{next}</Settled>
        </AuthenticationProvider>,
      );
      await settled();
    },
  };
}
// Every read the card started has come back: no query in use is still
// waiting for its first answer, and none is being read.
const settled = async () => {
  await waitFor(() => {
    const active = queries?.getQueryCache().findAll({ type: 'active' }) ?? [];
    expect(active.length).toBeGreaterThan(0);
    expect(
      active.filter(
        (query) =>
          query.state.status === 'pending' ||
          query.state.fetchStatus === 'fetching',
      ),
    ).toEqual([]);
  });
};

const entry = {
  id: 'entry-1',
  status: 'pending' as const,
  createdAt: '2026-10-01T02:00:00.000Z',
  ai: {
    result: {
      recommendation: 'follow' as const,
      grade: 'A' as const,
      summary: '需求明确',
      reasons: [],
      edition: null,
      invalidReason: null,
      nextStep: { type: 'task', subject: '确认集成范围', inDays: 2 },
      prep: ['梳理方案'],
      questions: ['覆盖哪些环节？'],
    },
  },
};

// The long text's fold measures itself; jsdom has no observer to do so.
beforeEach(() => {
  queries = undefined;
  if (!('ResizeObserver' in globalThis))
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe(): void {}
        unobserve(): void {}
        disconnect(): void {}
      },
    );
  api.mockClear();
  answer = { data: {} };
  assign = true;
  assistant = true;
  state.senders = [];
  state.send.mockReset();
  state.send.mockResolvedValue(undefined);
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe('the task a follow-up card creates', () => {
  it('lays it out and accepts it as the person changed it', async () => {
    await render(
      <VerdictPanel
        entry={entry}
        recordId='lead-1'
        editable
        onChanged={() => Promise.resolve()}
      />,
    );
    expect(screen.getByText('将创建的任务')).toBeTruthy();
    // Shown as it will be, not as a form: the proposed name, the lead's
    // owner and the description it will hold, headed.
    expect(screen.getByRole('button', { name: '名称' }).textContent).toBe(
      '确认集成范围',
    );
    expect(screen.getByRole('button', { name: '负责人' }).textContent).toBe(
      '赵敏',
    );
    expect(screen.getByRole('button', { name: '描述' }).textContent).toContain(
      '梳理方案',
    );
    // Not repeated in the list above.
    expect(screen.queryByText('准备要点：')).toBeNull();
    expect(screen.queryByText('下一步：')).toBeNull();
    // A double-click edits a value; Escape takes it back, Enter keeps it.
    await userEvent.dblClick(screen.getByRole('button', { name: '名称' }));
    const name = screen.getByRole('textbox', { name: '名称' });
    await userEvent.clear(name);
    await userEvent.type(name, '不要这个{Escape}');
    expect(screen.getByRole('button', { name: '名称' }).textContent).toBe(
      '确认集成范围',
    );
    await userEvent.dblClick(screen.getByRole('button', { name: '名称' }));
    await userEvent.clear(screen.getByRole('textbox', { name: '名称' }));
    await userEvent.type(
      screen.getByRole('textbox', { name: '名称' }),
      '发送方案资料{Enter}',
    );
    // The description opens as the Markdown it holds.
    await userEvent.dblClick(screen.getByRole('button', { name: '描述' }));
    expect(
      (screen.getByRole('textbox', { name: '描述' }) as HTMLTextAreaElement)
        .value,
    ).toBe('**准备要点**\n- 梳理方案\n\n**要问的问题**\n- 覆盖哪些环节？');
    await userEvent.keyboard('{Escape}');
    await userEvent.click(screen.getByRole('button', { name: '全部采纳' }));
    await waitFor(() =>
      expect(writes()).toContainEqual([
        'leads/lead-1/evaluations/entry-1/decide',
        'POST',
        { decision: 'accept', fields: [], task: { name: '发送方案资料' } },
      ]),
    );
  });

  it('edits the start as yyyy-mm-dd HH:mm on a 24-hour clock', async () => {
    await render(
      <VerdictPanel
        entry={entry}
        recordId='lead-1'
        editable
        onChanged={() => Promise.resolve()}
      />,
    );
    await userEvent.dblClick(screen.getByRole('button', { name: '时间' }));
    const start = await screen.findByRole('textbox', { name: '时间' });
    expect(start).not.toHaveAttribute('type', 'datetime-local');
    expect((start as HTMLInputElement).value).toMatch(
      /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/,
    );
    await userEvent.clear(start);
    await userEvent.type(start, '2026-10-09 15:45{Enter}');
    await userEvent.click(screen.getByRole('button', { name: '全部采纳' }));
    // Typed on the laptop's clock, sent as the instant it names.
    await waitFor(() =>
      expect(writes()).toContainEqual([
        'leads/lead-1/evaluations/entry-1/decide',
        'POST',
        {
          decision: 'accept',
          fields: [],
          task: { dueAt: new Date(2026, 9, 9, 15, 45).toISOString() },
        },
      ]),
    );
  });
  it('keeps the owner for whoever may not assign', async () => {
    assign = false;
    await render(
      <VerdictPanel
        entry={entry}
        recordId='lead-1'
        editable
        onChanged={() => Promise.resolve()}
      />,
    );
    // Shown, but not opened for editing.
    expect(screen.getByText('赵敏')).toBeTruthy();
    expect(screen.queryByRole('button', { name: '负责人' })).toBeNull();
  });

  it('is not laid out on a card the reader cannot decide', async () => {
    await render(
      <VerdictPanel
        entry={entry}
        recordId='lead-1'
        editable={false}
        onChanged={() => Promise.resolve()}
      />,
    );
    expect(screen.queryByText('将创建的任务')).toBeNull();
    expect(screen.getByText('下一步：')).toBeTruthy();
  });
});

describe('a follow-up card without a model to ask', () => {
  it('is shown and decided as it is, its redo button greyed', async () => {
    const card = () =>
      render(
        <VerdictPanel
          entry={entry}
          recordId='lead-1'
          editable
          onChanged={() => Promise.resolve()}
        />,
      );
    const first = await card();
    expect(screen.getByPlaceholderText('告诉 AI 怎么改')).toBeTruthy();
    first.unmount();
    assistant = false;
    await card();
    // What the AI concluded, and taking it or leaving it, stay.
    expect(screen.getByText('将创建的任务')).toBeTruthy();
    expect(screen.getByRole('button', { name: '全部采纳' })).toBeTruthy();
    // Redoing it would ask a model there is none of: the row stays, its
    // button greyed whatever is typed.
    await userEvent.type(
      screen.getByPlaceholderText('告诉 AI 怎么改'),
      '改成电话{Enter}',
    );
    expect(
      (screen.getByRole('button', { name: '调整' }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
    // Its hover says why.
    await userEvent.hover(
      screen.getByRole('button', { name: '调整' }).parentElement!,
    );
    expect(
      await screen.findByText('还没有配置 AI 模型，请联系管理员。'),
    ).toBeTruthy();
    expect(writes().some(([path]) => path.includes('revise'))).toBe(false);
    await userEvent.click(screen.getByRole('button', { name: '全部采纳' }));
    await waitFor(() =>
      expect(writes()).toContainEqual([
        'leads/lead-1/evaluations/entry-1/decide',
        'POST',
        expect.objectContaining({ decision: 'accept' }),
      ]),
    );
  });
});

describe('the planned task description', () => {
  it('heads what to prepare, ask and send, in the AI language', async () => {
    const { planDescription } =
      await import('../../server/providers/crm/plan.js');
    expect(
      planDescription(
        {
          prep: ['带案例'],
          questions: [],
          email: { subject: '方案', body: '您好。' },
        },
        'zh-CN',
      ),
    ).toBe('**准备要点**\n- 带案例\n\n**邮件草稿**\n\n方案\n\n您好。');
    expect(planDescription({ questions: ['Who decides?'] }, 'en-US')).toBe(
      '**To ask**\n- Who decides?',
    );
  });
});

describe('a follow-up that carries on an overdue task', () => {
  it('asks whether it was done, and records what came of it', async () => {
    await render(
      <VerdictPanel
        entry={{
          ...entry,
          ai: {
            result: {
              ...entry.ai.result,
              nextStep: {
                type: 'task',
                subject: '首次电话',
                inDays: 1,
                taskId: 'act-1',
              },
            },
          },
        }}
        recordId='lead-1'
        editable
        onChanged={() => Promise.resolve()}
      />,
    );
    expect(screen.getByText('逾期的任务')).toBeTruthy();
    // The task is shown as it stands, while its outcome is being told:
    // read, not open for changes.
    expect(screen.getByText('首次电话')).toBeTruthy();
    expect(screen.queryByRole('button', { name: '名称' })).toBeNull();
    // Done is the first answer: what came of it is needed to record it.
    const record = screen.getByRole('button', { name: '全部采纳' });
    expect((record as HTMLButtonElement).disabled).toBe(true);
    await userEvent.type(
      screen.getByRole('textbox', { name: '结果' }),
      '对方下周看演示',
    );
    await userEvent.click(screen.getByRole('button', { name: '全部采纳' }));
    await waitFor(() =>
      expect(writes()).toContainEqual([
        'leads/lead-1/evaluations/entry-1/decide',
        'POST',
        {
          decision: 'accept',
          fields: [],
          task: { mode: 'report', outcome: '对方下周看演示' },
        },
      ]),
    );
    // Not done: moved instead, which needs no outcome.
    await userEvent.click(screen.getByRole('radio', { name: '未完成，改期' }));
    expect(
      (screen.getByRole('button', { name: '全部采纳' }) as HTMLButtonElement)
        .disabled,
    ).toBe(false);
  });
});

describe('a follow-up on a task that has an earlier one', () => {
  it('takes the place of the earlier parts, keeping what a person wrote', async () => {
    const { mergePlanDescription } =
      await import('../../server/providers/crm/plan.js');
    const before = [
      '客户要求先看报价',
      '',
      '**准备要点**',
      '- 旧要点',
      '',
      '**要问的问题**',
      '- 旧问题',
      '',
      '**邮件草稿**',
      '',
      '旧主题',
      '',
      '旧正文',
    ].join('\n');
    expect(
      mergePlanDescription(
        before,
        { prep: ['新要点'], questions: ['新问题'] },
        'zh-CN',
      ),
    ).toBe(
      [
        '客户要求先看报价',
        '',
        '**准备要点**',
        '- 新要点',
        '',
        '**要问的问题**',
        '- 新问题',
        '',
        '**邮件草稿**',
        '',
        '旧主题',
        '',
        '旧正文',
      ].join('\n'),
    );
    // Run on what it wrote, the same follow-up changes nothing.
    const once = mergePlanDescription('', { prep: ['要点'] }, 'zh-CN');
    expect(mergePlanDescription(once, { prep: ['要点'] }, 'zh-CN')).toBe(once);
  });
});

describe('a follow-up that carries on a planned task', () => {
  const carry = (email: { subject: string; body: string }) => ({
    ...entry,
    ai: {
      result: {
        ...entry.ai.result,
        prep: [],
        questions: [],
        email,
        nextStep: {
          type: 'task',
          subject: '首次电话',
          inDays: 2,
          taskId: 'act-2',
        },
      },
    },
  });

  it('says when the task is ready as it is', async () => {
    await render(
      <VerdictPanel
        entry={carry({ subject: '方案', body: '您好。' })}
        recordId='lead-1'
        editable
        onChanged={() => Promise.resolve()}
      />,
    );
    expect(screen.getByText('跟进的任务（已安排）')).toBeTruthy();
    expect(screen.getByText('任务内容已经准备好，无需改动。')).toBeTruthy();
    expect(screen.getByRole('button', { name: '全部采纳' })).toBeTruthy();
  });

  it('says what accepting changes on it', async () => {
    await render(
      <VerdictPanel
        entry={carry({ subject: '方案', body: '您好，附上案例。' })}
        recordId='lead-1'
        editable
        onChanged={() => Promise.resolve()}
      />,
    );
    expect(
      screen.getByText('采纳后：准备要点 不变 · 邮件草稿 更新'),
    ).toBeTruthy();
    expect(screen.getByRole('button', { name: '全部采纳' })).toBeTruthy();
  });

  it('may be told as done though not yet due, the notes written up by the AI', async () => {
    answer = { data: { text: '**对方反馈**\n- 下周看演示' } };
    await render(
      <VerdictPanel
        entry={carry({ subject: '方案', body: '您好。' })}
        recordId='lead-1'
        editable
        onChanged={() => Promise.resolve()}
      />,
    );
    // Not due: "not yet" to start with.
    await userEvent.click(screen.getByRole('radio', { name: '已完成' }));
    const outcome = screen.getByRole('textbox', { name: '结果' });
    await userEvent.type(outcome, '张总说下周看演示');
    await userEvent.click(screen.getByRole('button', { name: 'AI 整理' }));
    await waitFor(() =>
      expect(writes()).toContainEqual([
        'tasks/act-2/organiseFeedback',
        'POST',
        { text: '张总说下周看演示' },
      ]),
    );
    expect(
      (
        screen.getByRole('textbox', {
          name: '结果',
        }) as HTMLTextAreaElement
      ).value,
    ).toBe('**对方反馈**\n- 下周看演示');
    expect(screen.getByRole('button', { name: '全部采纳' })).toBeTruthy();
    // The lead followed up anew once recorded, unless unticked.
    const again = screen.getByRole('checkbox', {
      name: '记录后让 AI 继续跟进',
    });
    expect(again).toBeChecked();
    await userEvent.click(again);
    await userEvent.click(screen.getByRole('button', { name: '全部采纳' }));
    await waitFor(() =>
      expect(writes().at(-1)).toEqual([
        'leads/lead-1/evaluations/entry-1/decide',
        'POST',
        expect.objectContaining({
          decision: 'accept',
          task: expect.objectContaining({
            mode: 'report',
            outcome: '**对方反馈**\n- 下周看演示',
            followUp: false,
          }),
        }),
      ]),
    );
  });
});

describe("a deal's follow-up card", () => {
  const deal = (result: Record<string, unknown>) => ({
    id: 'entry-2',
    status: 'pending' as const,
    createdAt: '2026-10-01T02:00:00.000Z',
    ai: {
      result: {
        recommendation: 'advance' as const,
        confidence: 'medium' as const,
        stage: 'validation',
        summary: '演示做过，客户试用反馈良好',
        reasons: ['上周演示（备注）'],
        risks: ['还没见过拍板人'],
        nextStep: { type: 'task', subject: '技术评估会', inDays: 2 },
        prep: ['带上部署方案'],
        questions: [],
        email: null,
        updates: [
          {
            field: 'expectedCloseAt' as const,
            value: '2026-12-31',
            reason: '客户说年底上线',
            current: null,
          },
          {
            field: 'amount' as const,
            value: '60000',
            reason: '加了实施服务',
            current: '50000',
          },
        ],
        pauseReason: null,
        resumeInDays: null,
        lostReason: null,
        revisitInDays: null,
        changes: [],
        ...result,
      },
    },
  });

  it('advances the stage with the updates still ticked and plans the next step', async () => {
    await render(
      <VerdictPanel
        entity='opportunities'
        entry={deal({})}
        recordId='opp-1'
        editable
        onChanged={() => Promise.resolve()}
      />,
    );
    // The verdict in a few words, the stage it moves to and its risks.
    expect(screen.getByText('推进到方案验证 · 把握一般')).toBeTruthy();
    expect(screen.getByText('改为方案验证')).toBeTruthy();
    expect(screen.getByText('还没见过拍板人')).toBeTruthy();
    // Both changes ticked; the amount is unticked here.
    const boxes = screen.getAllByRole('checkbox');
    expect(boxes).toHaveLength(2);
    await userEvent.click(boxes[1]);
    expect(screen.getByRole('button', { name: '名称' }).textContent).toBe(
      '技术评估会',
    );
    await userEvent.click(screen.getByRole('button', { name: '全部采纳' }));
    await waitFor(() =>
      expect(writes()).toContainEqual([
        'opportunities/opp-1/evaluations/entry-2/decide',
        'POST',
        {
          decision: 'accept',
          fields: ['expectedCloseAt'],
          companyFields: [],
          task: {},
        },
      ]),
    );
  });

  // The terms on the table, each with where it stands against the approvals.
  it('lists the terms and where each stands', async () => {
    await render(
      <VerdictPanel
        entity='opportunities'
        entry={deal({
          terms: [
            {
              topic: 'discount',
              term: '85 折',
              status: 'approved',
              approval: '一期8折优惠申请',
            },
            {
              topic: 'paymentTerms',
              term: '尾款验收后 60 天',
              status: 'needed',
            },
          ],
        })}
        recordId='opp-1'
        editable
        onChanged={() => Promise.resolve()}
      />,
    );
    expect(screen.getByText('条款核对')).toBeTruthy();
    const row = (term: string) =>
      screen.getByText(term).parentElement?.textContent ?? '';
    expect(row('85 折')).toContain('已批准');
    expect(row('85 折')).toContain('一期8折优惠申请');
    expect(row('尾款验收后 60 天')).toContain('需审批');
  });

  // Followed up after its approvals were decided: which, and how.
  it('names the approvals whose outcomes started it', async () => {
    const entry = deal({});
    await render(
      <VerdictPanel
        entity='opportunities'
        entry={{
          ...entry,
          ai: {
            ...entry.ai,
            trigger: 'approvalDecided',
            decidedApprovals: [
              { id: 'a1', name: '一期 8 折', status: 'approved' },
              { id: 'a2', name: '源码交付', status: 'rejected' },
            ],
          },
        }}
        recordId='opp-1'
        editable
        onChanged={() => Promise.resolve()}
      />,
    );
    expect(
      screen.getByText(
        '审批有了结果（一期 8 折 已通过 · 源码交付 已拒绝），Agent 继续跟进。',
      ),
    ).toBeTruthy();
  });

  it('pauses with the task to resume it', async () => {
    await render(
      <VerdictPanel
        entity='opportunities'
        entry={deal({
          recommendation: 'pause',
          stage: null,
          nextStep: null,
          prep: [],
          updates: [],
          pauseReason: 'budgetDeferred',
          resumeInDays: 60,
        })}
        recordId='opp-1'
        editable
        onChanged={() => Promise.resolve()}
      />,
    );
    expect(screen.getByText('预算推迟')).toBeTruthy();
    // The task named as the server names it: the deal, then what it is.
    expect(screen.getByRole('button', { name: '名称' }).textContent).toBe(
      '张伟 恢复跟进',
    );
    await userEvent.click(screen.getByRole('button', { name: '全部采纳' }));
    await waitFor(() =>
      expect(writes()).toContainEqual([
        'opportunities/opp-1/evaluations/entry-2/decide',
        'POST',
        { decision: 'accept', fields: [], companyFields: [], task: {} },
      ]),
    );
  });

  // Drawn while the AI still worked, the card ticks what its result then
  // proposes, as a card drawn on the result does.
  it('ticks the updates and findings that arrive once the AI is done', async () => {
    const done = deal({
      enrich: [
        {
          field: 'website',
          value: 'https://example.com',
          source: null,
          current: null,
        },
      ],
    });
    const view = await render(
      <VerdictPanel
        entity='opportunities'
        entry={{ ...done, status: 'running', ai: {} }}
        recordId='opp-1'
        editable
        onChanged={() => Promise.resolve()}
      />,
    );
    expect(screen.queryAllByRole('checkbox')).toHaveLength(0);
    await view.rerender(
      <VerdictPanel
        entity='opportunities'
        entry={done}
        recordId='opp-1'
        editable
        onChanged={() => Promise.resolve()}
      />,
    );
    const boxes = screen.getAllByRole('checkbox');
    expect(boxes).toHaveLength(3);
    for (const box of boxes)
      expect(box.getAttribute('aria-checked')).toBe('true');
    await userEvent.click(screen.getByRole('button', { name: '全部采纳' }));
    await waitFor(() =>
      expect(writes()).toContainEqual([
        'opportunities/opp-1/evaluations/entry-2/decide',
        'POST',
        {
          decision: 'accept',
          fields: ['expectedCloseAt', 'amount'],
          companyFields: ['website'],
          task: {},
        },
      ]),
    );
  });

  // A deal and its company both have a description: ticking one leaves
  // the other be, and the deal's is still written once the company's
  // findings were.
  it("keeps the deal's fields apart from its company's of the same name", async () => {
    const both = deal({
      updates: [
        {
          field: 'description',
          value: '采购 200 套',
          reason: '邮件',
          current: null,
        },
      ],
      enrich: [
        {
          field: 'description',
          value: '制造企业',
          source: null,
          current: null,
        },
      ],
    });
    const view = await render(
      <VerdictPanel
        entity='opportunities'
        entry={both}
        recordId='opp-1'
        editable
        onChanged={() => Promise.resolve()}
      />,
    );
    const [update, finding] = screen.getAllByRole('checkbox');
    await userEvent.click(finding);
    expect(update.getAttribute('aria-checked')).toBe('true');
    expect(finding.getAttribute('aria-checked')).toBe('false');
    await userEvent.click(screen.getByRole('button', { name: '全部采纳' }));
    await waitFor(() =>
      expect(writes().at(-1)).toEqual([
        'opportunities/opp-1/evaluations/entry-2/decide',
        'POST',
        {
          decision: 'accept',
          fields: ['description'],
          companyFields: [],
          task: {},
        },
      ]),
    );
    // The company's findings written already: the deal's own still goes.
    await view.rerender(
      <VerdictPanel
        entity='opportunities'
        entry={{
          ...both,
          ai: {
            ...both.ai,
            enrichedAt: '2026-10-01T03:00:00.000Z',
            enrichedFields: ['description'],
          },
        }}
        recordId='opp-1'
        editable
        onChanged={() => Promise.resolve()}
      />,
    );
    await userEvent.click(screen.getByRole('button', { name: '全部采纳' }));
    await waitFor(() =>
      expect(writes().at(-1)).toEqual([
        'opportunities/opp-1/evaluations/entry-2/decide',
        'POST',
        {
          decision: 'accept',
          fields: ['description'],
          companyFields: [],
          task: {},
        },
      ]),
    );
  });

  // An email to send and approvals to submit: the approvals are confirmed
  // before the email goes; cancelling sends, accepts and submits nothing.
  it('confirms the approvals before its email goes', async () => {
    state.senders = [{ id: 'box-1', address: 'rep@example.com' }];
    await render(
      <VerdictPanel
        entity='opportunities'
        entry={deal({
          nextStep: { type: 'email', subject: '报价确认', inDays: 0 },
          email: { subject: '报价确认', body: '您好' },
          prep: [],
          updates: [],
          approvals: [
            {
              topic: 'discount',
              name: '一期 8 折',
              reason: '客户要求',
              details: '',
            },
          ],
        })}
        recordId='opp-1'
        editable
        onChanged={() => Promise.resolve()}
      />,
    );
    await userEvent.click(screen.getByRole('button', { name: '全部采纳' }));
    expect(screen.getByText('提交 1 个审批？')).toBeTruthy();
    expect(state.send).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: '取消' }));
    expect(state.send).not.toHaveBeenCalled();
    expect(writes()).toEqual([]);
    await userEvent.click(screen.getByRole('button', { name: '全部采纳' }));
    await userEvent.click(
      screen.getByRole('button', { name: '采纳并提交审批' }),
    );
    await waitFor(() => expect(state.send).toHaveBeenCalledWith(true));
    // The send accepts the card once the email is gone (EmailStep).
    expect(writes()).toEqual([]);
  });

  // A slow send: the confirmation goes once, and the dialog can be neither
  // confirmed again nor cancelled until the send is done.
  it('sends and submits once while a slow send is under way', async () => {
    state.senders = [{ id: 'box-1', address: 'rep@example.com' }];
    let finish = (): void => undefined;
    state.send.mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    await render(
      <VerdictPanel
        entity='opportunities'
        entry={deal({
          nextStep: { type: 'email', subject: '报价确认', inDays: 0 },
          email: { subject: '报价确认', body: '您好' },
          prep: [],
          updates: [],
          approvals: [
            {
              topic: 'discount',
              name: '一期 8 折',
              reason: '客户要求',
              details: '',
            },
          ],
        })}
        recordId='opp-1'
        editable
        onChanged={() => Promise.resolve()}
      />,
    );
    await userEvent.click(screen.getByRole('button', { name: '全部采纳' }));
    const confirm = screen.getByRole('button', { name: '采纳并提交审批' });
    await userEvent.click(confirm);
    expect(state.send).toHaveBeenCalledTimes(1);
    expect((confirm as HTMLButtonElement).disabled).toBe(true);
    expect(
      (screen.getByRole('button', { name: '取消' }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
    await userEvent.click(confirm);
    await userEvent.keyboard('{Escape}');
    expect(screen.getByText('提交 1 个审批？')).toBeTruthy();
    expect(state.send).toHaveBeenCalledTimes(1);
    finish();
    await waitFor(() =>
      expect(screen.queryByText('提交 1 个审批？')).toBeNull(),
    );
    expect(state.send).toHaveBeenCalledTimes(1);
  });

  // The ticked fields are written before the email goes; when the send
  // then fails, sending again writes only what is still unwritten, each
  // side told by its own record.
  describe('sent again after a failed send', () => {
    const emailCard = (ai: Record<string, unknown>) => {
      const card = deal({
        nextStep: { type: 'email', subject: '报价确认', inDays: 0 },
        email: { subject: '报价确认', body: '您好' },
        prep: [],
        approvals: [],
        updates: [
          {
            field: 'description',
            value: '采购 200 套',
            reason: '邮件',
            current: null,
          },
        ],
        enrich: [
          {
            field: 'description',
            value: '制造企业',
            source: null,
            current: null,
          },
        ],
      });
      return { ...card, ai: { ...card.ai, ...ai } };
    };
    const sendAgain = async (ai: Record<string, unknown>) => {
      state.senders = [{ id: 'box-1', address: 'rep@example.com' }];
      await render(
        <VerdictPanel
          entity='opportunities'
          entry={emailCard(ai)}
          recordId='opp-1'
          editable
          onChanged={() => Promise.resolve()}
        />,
      );
      await userEvent.click(screen.getByRole('button', { name: '全部采纳' }));
      await waitFor(() => expect(state.send).toHaveBeenCalledWith(true));
    };
    const enrich = 'opportunities/opp-1/evaluations/entry-2/enrich';

    it('leaves out the deal fields already written', async () => {
      await sendAgain({ updatedFields: ['description'] });
      await waitFor(() =>
        expect(writes()).toContainEqual([
          enrich,
          'POST',
          {
            fields: [],
            companyFields: ['description'],
          },
        ]),
      );
    });

    it('writes nothing ahead when everything was written', async () => {
      await sendAgain({
        updatedFields: ['description'],
        enrichedAt: '2026-10-01T03:00:00.000Z',
        enrichedFields: ['description'],
      });
      expect(writes()).toEqual([]);
    });

    it("still writes the deal's field when only the company's was", async () => {
      await sendAgain({
        enrichedAt: '2026-10-01T03:00:00.000Z',
        enrichedFields: ['description'],
      });
      await waitFor(() =>
        expect(writes()).toContainEqual([
          enrich,
          'POST',
          {
            fields: ['description'],
            companyFields: [],
          },
        ]),
      );
    });
  });
});

// An email as the next step plans no task: without a mailbox to send it
// from here, accepting says the person sends it themselves.
describe('a follow-up whose next step is an email', () => {
  it('accepts without planning a contact, for a reader with no mailbox', async () => {
    await render(
      <VerdictPanel
        entry={{
          ...entry,
          ai: {
            result: {
              ...entry.ai.result,
              nextStep: { type: 'email', subject: '方案沟通', inDays: 0 },
              email: { subject: '方案沟通', body: '周晓，您好：' },
            },
          },
        }}
        recordId='lead-1'
        editable
        onChanged={() => Promise.resolve()}
      />,
    );
    expect(screen.getByRole('button', { name: '全部采纳' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: '采纳并安排联系' })).toBeNull();
    expect(screen.queryByText('将创建的任务')).toBeNull();
  });
});

// A lead card's web look-up of the company: folded to a line, opening on
// what it found with its marks linking the pages; or why none was made.
describe("a follow-up card's web look-up", () => {
  it('folds what it found, its marks linking the pages it read', async () => {
    await render(
      <VerdictPanel
        entry={{
          ...entry,
          ai: {
            ...entry.ai,
            research: {
              at: '2026-10-19T02:00:00.000Z',
              text: '- 做精密零件 [ref_1]\n- 招聘数字化经理 [ref_2] [ref_9]',
              pages: [
                {
                  index: 1,
                  title: '调研精工官网',
                  url: 'https://www.research.example/about',
                  site: 'research.example',
                },
                {
                  index: 2,
                  title: '招聘',
                  url: 'https://jobs.example/1',
                  site: 'jobs.example',
                },
              ],
            },
          },
        }}
        recordId='lead-1'
        editable
        onChanged={() => Promise.resolve()}
      />,
    );
    const line = screen.getByRole('button', {
      name: /联网查了公司 · 2 个来源/,
    });
    expect(screen.queryByText(/做精密零件/)).toBeNull();
    await userEvent.click(line);
    expect(screen.getByText(/做精密零件/)).toBeTruthy();
    // A mark is a link to its page, in a new tab; one naming no page goes.
    const marks = screen.getAllByRole('link', { name: '[2]' });
    expect(marks[0]).toHaveAttribute('href', 'https://jobs.example/1');
    expect(marks[0]).toHaveAttribute('target', '_blank');
    expect(screen.queryByText(/ref_9/)).toBeNull();
    expect(screen.getByRole('link', { name: '调研精工官网' })).toHaveAttribute(
      'href',
      'https://www.research.example/about',
    );
  });

  it('says why the company was not looked up when one was due', async () => {
    await render(
      <VerdictPanel
        entry={{ ...entry, ai: { ...entry.ai, researchMiss: 'unavailable' } }}
        recordId='lead-1'
        editable
        onChanged={() => Promise.resolve()}
      />,
    );
    expect(
      screen.getByText('没有能联网搜索的模型，这次没有查公司'),
    ).toBeTruthy();
  });
});
