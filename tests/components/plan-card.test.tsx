import type { ApiCall } from '@nocobase/app-testing/client';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { crmZh } from '../../client/locales/crm/index.js';
import type { PlanView } from '../../client/components/crm/plans.js';
import { renderCrm } from '../helpers/crm-client.js';

// A plan an agent proposed is decided on its card: what each step changes,
// old value beside new, which steps to keep, and what came of the decision.

// The assistant panel the conversation opens in (tests/setup/agent-chat-fake):
// the Agents plugin's chat, which the fixture does not register.
vi.mock('@nocobase/app-plugin-agents/client/chat', async (importOriginal) =>
  (await import('../setup/agent-chat-fake.js')).fakeChatModule(
    await importOriginal(),
  ),
);
const { chatFake } = await import('../setup/agent-chat-fake.js');
const { PlanCard } = await import('../../client/components/crm/plan-card.js');

const step = (
  position: number,
  changes: { field: string; from: unknown; to: unknown }[],
  op: PlanView['steps'][number]['op'] = 'record.update',
) => ({
  id: `s${position}`,
  position,
  op,
  ref: null,
  params: {},
  check: { entity: 'leads' as const, id: 'lead-1', name: '周晓', changes },
  status: 'pending' as const,
  result: null,
});

const plan = (overrides: Partial<PlanView> = {}): PlanView => ({
  id: 'p1',
  title: '更新周晓的线索',
  summary: null,
  status: 'pending',
  revision: 3,
  proposerUserId: 'rep',
  agentId: 'a1',
  agentName: 'AI',
  runId: 'r1',
  conversationId: 'c1',
  deciderUserId: null,
  decidedAt: null,
  failure: null,
  expiresAt: new Date(Date.now() + 5 * 3_600_000).toISOString(),
  createdAt: new Date().toISOString(),
  steps: [
    step(1, [{ field: 'name', from: '周小', to: '周晓' }]),
    step(
      2,
      [{ field: 'comment', from: null, to: '展会上认识' }],
      'comment.create',
    ),
  ],
  titles: {},
  ...overrides,
});

// The plans listed for the conversation, and how a decision is answered.
let plans: unknown[] = [];
let decide: (call: ApiCall) => unknown = () => ({ data: {} });
const api = vi.fn((call: ApiCall): unknown => {
  if (call.method === 'GET' && call.path === 'plans')
    return { data: plans, meta: { total: plans.length } };
  if (call.method === 'POST') return decide(call);
  return undefined;
});

// 赵敏, reading in Chinese.
const renderWith = (node: ReactNode) =>
  renderCrm(<>{node}</>, {
    api,
    locale: 'zh-CN',
    metadata: {
      users: [
        {
          id: 'rep',
          name: '赵敏',
          roles: [],
          disabled: false,
          canApprove: false,
        },
      ],
    },
  });

beforeEach(() => {
  chatFake.reset();
  plans = [];
  decide = () => ({ data: {} });
  api.mockClear();
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe('a plan card', () => {
  it('shows each custom field a step writes under its own label', async () => {
    await renderCrm(
      <PlanCard
        plan={plan({
          steps: [
            step(1, [
              {
                field: 'customFields',
                from: { cf_ct0text1: '旧称呼', cf_ct0sel01: '决策者' },
                to: { cf_ct0text1: '小周' },
              },
            ]),
          ],
        })}
      />,
      {
        api,
        locale: 'zh-CN',
        metadata: {
          customFields: {
            companies: [],
            contacts: [
              { key: 'cf_ct0text1', label: '称呼', type: 'text' },
              {
                key: 'cf_ct0sel01',
                label: '决策角色',
                type: 'select',
                options: ['决策者', '影响者'],
              },
            ],
          },
        },
      },
    );
    const card = await screen.findByRole('region', { name: '更新周晓的线索' });
    // Only the field it changes, old value beside new, never the raw object.
    expect(await within(card).findByText('称呼')).toBeTruthy();
    expect(within(card).getByText('旧称呼')).toBeTruthy();
    expect(within(card).getByText('小周')).toBeTruthy();
    expect(within(card).queryByText('决策角色')).toBeNull();
    expect(within(card).queryByText(/customFields|cf_ct0/u)).toBeNull();
  });

  it('shows a paragraph changed with its old text above, struck and plain', async () => {
    // The long text's fold measures itself.
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe(): void {}
        disconnect(): void {}
      },
    );
    await renderWith(
      <PlanCard
        plan={plan({
          steps: [
            step(1, [
              {
                field: 'message',
                from: '**目标**\n回顾最新进展，确认客户当前的需求和顾虑。',
                to: '约到并打完电话',
              },
            ]),
          ],
        })}
      />,
    );
    const old = await screen.findByText(/回顾最新进展/u);
    expect(old.className).toContain('line-through');
    expect(old.className).toContain('line-clamp-2');
    expect(old.textContent).not.toContain('**');
  });

  it('shows an email whole before it is sent, and whether it went', async () => {
    const email = {
      ...step(1, [], 'mail.send'),
      check: {
        entity: 'opportunities' as const,
        id: 'deal-1',
        name: '年度采购',
        changes: [],
        mail: {
          from: 'me@example.com',
          to: ['buyer@example.com'],
          cc: [],
          subject: '报价已批准',
          text: '您好，\n折扣已经批准。',
          salesDocumentIds: ['doc-1'],
          attachments: [
            {
              id: 'doc-1',
              name: 'QT-20260101-0001',
              fileName: 'QT-20260101-0001.pdf',
            },
          ],
        },
      },
    };
    const approve = {
      ...step(2, [{ field: 'status', from: 'pending', to: 'approved' }]),
      op: 'approval.decide' as const,
      params: { decision: 'approve' },
      check: {
        entity: 'approvals' as const,
        id: 'approval-1',
        name: '九折',
        changes: [{ field: 'status', from: 'pending', to: 'approved' }],
      },
    };
    await renderWith(<PlanCard plan={plan({ steps: [email, approve] })} />);
    const card = await screen.findByRole('region', {
      name: '更新周晓的线索',
    });
    expect(within(card).getByText('发送邮件')).toBeTruthy();
    expect(within(card).getByText('buyer@example.com')).toBeTruthy();
    expect(within(card).getByText('报价已批准')).toBeTruthy();
    expect(within(card).getByText(/折扣已经批准/u)).toBeTruthy();
    // The sales documents it carries, by number and file name.
    expect(within(card).getByText('附件')).toBeTruthy();
    expect(within(card).getByText('QT-20260101-0001')).toBeTruthy();
    expect(within(card).getByText('QT-20260101-0001.pdf')).toBeTruthy();
    expect(within(card).getByText('执行后从你的邮箱发出。')).toBeTruthy();
    // Deciding an approval reads as the decision.
    expect(within(card).getByText('批准')).toBeTruthy();
  });

  it('says an email of a plan carried out was not sent', async () => {
    const email = {
      ...step(1, [], 'mail.send'),
      status: 'failed' as const,
      result: { code: 'mailFailed' },
      check: {
        entity: 'contacts' as const,
        id: null,
        name: '',
        changes: [],
        mail: {
          from: 'me@example.com',
          to: ['buyer@example.com'],
          cc: [],
          subject: '提醒',
          text: '还感兴趣吗？',
        },
      },
    };
    await renderWith(
      <PlanCard
        plan={plan({
          status: 'executed',
          deciderUserId: 'rep',
          decidedAt: new Date().toISOString(),
          steps: [email],
        })}
      />,
    );
    expect(await screen.findByText('未发送：邮件没能发出。')).toBeTruthy();
    // It can be sent again, and the retry names only that step.
    await userEvent.click(screen.getByRole('button', { name: '重试' }));
    await waitFor(() =>
      expect(api).toHaveBeenCalledWith({
        method: 'POST',
        path: 'plans/p1/execute',
        json: { revision: 3, retry: [1] },
      }),
    );
  });

  it('says an email whose delivery is unknown was not confirmed, and offers a retry', async () => {
    const email = {
      ...step(1, [], 'mail.send'),
      status: 'unknown' as const,
      result: { submissionId: 'submission-1', delivery: 'unknown' },
      check: {
        entity: 'contacts' as const,
        id: null,
        name: '',
        changes: [],
        mail: {
          from: 'me@example.com',
          to: ['buyer@example.com'],
          cc: [],
          subject: '提醒',
          text: '还感兴趣吗？',
        },
      },
    };
    await renderWith(
      <PlanCard
        plan={plan({
          status: 'executed',
          deciderUserId: 'rep',
          decidedAt: new Date().toISOString(),
          steps: [email],
        })}
      />,
    );
    // Neither sent nor failed: the person is told to check before retrying.
    expect(await screen.findByText(/发送结果未知/u)).toBeTruthy();
    expect(screen.queryByText('已发送')).toBeNull();
    expect(screen.getByRole('button', { name: '重试' })).toBeTruthy();
  });

  it.each(['pending', 'executed'] as const)(
    'names the company and deal a %s step creating a task links to',
    async (status) => {
      const task = {
        ...step(
          1,
          [
            { field: 'name', from: null, to: '方案演示' },
            { field: 'companyId', from: null, to: 'company-1' },
            { field: 'opportunityId', from: null, to: 'deal-1' },
          ],
          'record.create',
        ),
        status: status === 'pending' ? ('pending' as const) : ('done' as const),
        check: {
          entity: 'tasks' as const,
          id: null,
          name: '方案演示',
          changes: [
            { field: 'name', from: null, to: '方案演示' },
            { field: 'companyId', from: null, to: 'company-1' },
            { field: 'opportunityId', from: null, to: 'deal-1' },
          ],
        },
      };
      await renderWith(
        <PlanCard
          plan={plan({
            status,
            deciderUserId: status === 'pending' ? null : 'rep',
            decidedAt: status === 'pending' ? null : new Date().toISOString(),
            steps: [task],
            titles: {
              'company-1': '华光科技',
              'deal-1': '华光科技 / 年度采购',
            },
          })}
        />,
      );
      const card = await screen.findByRole('region', {
        name: '更新周晓的线索',
      });
      // Each by its name, linked to its page, not by what kind of record.
      expect(
        (
          await within(card).findByRole('link', { name: '华光科技' })
        ).getAttribute('href'),
      ).toContain('company-1');
      expect(
        within(card)
          .getByRole('link', { name: '华光科技 / 年度采购' })
          .getAttribute('href'),
      ).toContain('deal-1');
      for (const entity of ['companies', 'opportunities'])
        expect(
          within(card).queryByText(crmZh.entities[entity as 'companies']),
        ).toBeNull();
    },
  );

  it('shows each change from its old value to its new one, without hover', async () => {
    await renderWith(<PlanCard plan={plan()} />);
    const card = await screen.findByRole('region', {
      name: '更新周晓的线索',
    });
    const old = within(card).getByText('周小');
    expect(old.closest('.line-through')).toBeTruthy();
    expect(within(card).getByText('展会上认识')).toBeTruthy();
    expect(within(card).getByText('5 小时后过期')).toBeTruthy();
  });

  it('carries out the steps kept, and its button counts them', async () => {
    decide = () => ({
      data: plan({ status: 'executed', deciderUserId: 'rep' }),
    });
    await renderWith(<PlanCard plan={plan()} />);
    await userEvent.click(
      await screen.findByRole('checkbox', { name: '保留第 2 步' }),
    );
    const button = screen.getByRole('button', { name: '执行 1 项改动' });
    // In the primary, as the assistant's confirmation cards were.
    expect(button.className).toContain('bg-primary');
    await userEvent.click(button);
    await waitFor(() =>
      expect(api).toHaveBeenCalledWith({
        method: 'POST',
        path: 'plans/p1/execute',
        json: { revision: 3, skip: [2] },
      }),
    );
  });

  it('says a plan that no longer exists is gone, and offers nothing', async () => {
    decide = () =>
      Response.json(
        {
          error: {
            message: 'gone',
            status: 'NOT_FOUND',
            reason: 'NOT_FOUND',
            domain: 'crm',
          },
        },
        { status: 404 },
      );
    await renderWith(<PlanCard plan={plan()} />);
    await userEvent.click(await screen.findByRole('button', { name: '忽略' }));
    expect(await screen.findByText('这些建议的改动已不存在。')).toBeTruthy();
    expect(screen.queryByRole('button', { name: '忽略' })).toBeNull();
    expect(document.activeElement?.textContent).toBe(
      '这些建议的改动已不存在。',
    );
  });

  it('shows a plan being carried out without its buttons', async () => {
    await renderWith(<PlanCard plan={plan({ status: 'executing' })} />);
    expect(await screen.findByText('执行中…')).toBeTruthy();
    expect(screen.getByText('执行中')).toHaveClass(
      'text-info',
      'bg-info/10',
      'dark:bg-info/20',
    );
    expect(screen.queryByRole('button', { name: /执行 \d/u })).toBeNull();
    expect(screen.queryByRole('button', { name: '忽略' })).toBeNull();
  });

  it('says a plan was replaced by a newer one', async () => {
    await renderWith(
      <PlanCard
        plan={plan({
          status: 'superseded',
          failure: { code: 'superseded', supersededBy: 'p2' },
        })}
      />,
    );
    expect(await screen.findByText('已替换')).toBeTruthy();
    expect(screen.getByText(/已被后来提出的同类改动替换/u)).toBeTruthy();
    expect(screen.queryByRole('button', { name: '忽略' })).toBeNull();
  });

  it('explains a stale plan', async () => {
    await renderWith(
      <PlanCard plan={plan({ status: 'stale', failure: { position: 1 } })} />,
    );
    expect(
      await screen.findByText(/涉及的记录在提出建议后被改动过/u),
    ).toBeTruthy();
  });

  it('shows a WhatsApp message with its customer and words before it goes', async () => {
    const message = {
      ...step(1, [], 'whatsapp.send'),
      check: {
        entity: 'leads' as const,
        id: 'lead-1',
        name: '周晓',
        changes: [],
        whatsapp: {
          conversationId: 'conv-1',
          to: 'Nina Weber',
          phone: '+49 151 00000002',
          from: '15550003333',
          text: '您好，报价已经发出。',
        },
      },
    };
    await renderWith(<PlanCard plan={plan({ steps: [message] })} />);
    const card = await screen.findByRole('region', { name: '更新周晓的线索' });
    expect(within(card).getByText('发送 WhatsApp 消息')).toBeTruthy();
    expect(
      within(card).getByText('Nina Weber · +49 151 00000002'),
    ).toBeTruthy();
    expect(within(card).getByText('15550003333')).toBeTruthy();
    expect(within(card).getByText('您好，报价已经发出。')).toBeTruthy();
    expect(within(card).getByText('执行后从该对话的号码发出。')).toBeTruthy();
    // The customer and the number, not the raw parameters.
    expect(within(card).queryByText(/conversationId|conv-1/u)).toBeNull();
  });

  it('says a WhatsApp message of a plan carried out was not sent, and why', async () => {
    const message = {
      ...step(1, [], 'whatsapp.send'),
      status: 'failed' as const,
      result: { code: 'windowClosed' },
      check: {
        entity: 'contacts' as const,
        id: null,
        name: '',
        changes: [],
        whatsapp: {
          conversationId: 'conv-1',
          to: 'Nina Weber',
          phone: null,
          from: '15550003333',
          text: '还在吗？',
        },
      },
    };
    await renderWith(
      <PlanCard
        plan={plan({
          status: 'executed',
          deciderUserId: 'rep',
          decidedAt: new Date().toISOString(),
          steps: [message],
        })}
      />,
    );
    expect(
      await screen.findByText(
        '未发送：24 小时回复窗口已关闭，WhatsApp 现在只接受审核通过的模板消息。',
      ),
    ).toBeTruthy();
    // Nothing is offered to send it again: a WhatsApp message has no retry.
    expect(screen.queryByRole('button', { name: '重试' })).toBeNull();
  });
});
