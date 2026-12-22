import type { ApiCall } from '@nocobase/app-testing/client';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState, type ReactElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { renderCrm } from '../helpers/crm-client.js';

// The assistant can answer, so the cards offer Discuss (tests/setup/agent-chat-fake):
// the chat is the Agents plugin's, which the fixture does not register.
vi.mock('@nocobase/app-plugin-agents/client/chat', async (importOriginal) =>
  (await import('../setup/agent-chat-fake.js')).fakeChatModule(
    await importOriginal(),
  ),
);

// The AI's review of an approval reads as a follow-up's card does: in the
// timeline it leaves its heading to its line, and everything to do with it
// sits at its foot, Discuss at the left, Ignore and the accept at the right.

const { ReviewPanel } =
  await import('../../client/components/crm/approval-review.js');

// Whether there is a model to ask (the workspace's `assistant`).
let assistant = true;
let approval: Record<string, unknown> = {};
const api = vi.fn((call: ApiCall): unknown => {
  if (call.method === 'GET' && call.path === 'approvals/approval-1')
    return { data: { record: approval } };
  if (call.method === 'POST') return { data: {} };
  return undefined;
});

const entry = {
  id: 'review-1',
  recordId: 'approval-1',
  status: 'pending' as const,
  createdAt: '2026-10-09T03:00:00.000Z',
  ai: {
    result: {
      recommendation: 'approve' as const,
      summary: '折扣在标准之内，建议批准。',
      asked: '九折',
      reasons: [],
      together: null,
      precedents: '无',
      risks: [],
      missing: [],
      conditions: null,
      comment: '同意。',
    },
  },
};

// The approver, 李明, reading in Chinese.
const renderCard = (ui: ReactElement) =>
  renderCrm(ui, {
    api,
    locale: 'zh-CN',
    user: { id: 'boss', name: '李明' },
    metadata: {
      userId: 'boss',
      assistant,
      chat: assistant,
      users: [
        {
          id: 'boss',
          name: '李明',
          roles: [],
          disabled: false,
          canApprove: true,
        },
      ],
    },
  });

beforeEach(() => {
  api.mockClear();
  approval = { approverId: 'boss', status: 'pending' };
  assistant = true;
});

describe('the approval review card', () => {
  it('leaves its heading to the timeline line and keeps its actions at its foot', async () => {
    const { container } = await renderCard(
      <ReviewPanel
        entry={entry}
        approvalId='approval-1'
        approvalName='九折申请'
        onChanged={() => Promise.resolve()}
        inFeed
      />,
    );
    expect(await screen.findByText('折扣在标准之内，建议批准。')).toBeTruthy();
    expect(screen.queryByText('AI 审批建议')).toBeNull();
    const accept = await screen.findByRole('button', { name: /按建议批准/ });
    const foot = container.querySelector('.border-t') as HTMLElement;
    expect(within(foot).getByRole('button', { name: /讨论/ })).toBeTruthy();
    expect(within(foot).getByRole('button', { name: /忽略/ })).toBeTruthy();
    expect(foot.contains(accept)).toBe(true);
    await userEvent.click(accept);
    await waitFor(() =>
      expect(api).toHaveBeenCalledWith({
        method: 'POST',
        path: 'approvals/approval-1/reviews/review-1/decide',
        json: { decision: 'approve', comment: '同意。' },
      }),
    );
  });

  it('is decided as it is without a model to ask, its redo button greyed', async () => {
    const card = (
      <ReviewPanel
        entry={entry}
        approvalId='approval-1'
        approvalName='九折申请'
        onChanged={() => Promise.resolve()}
        inFeed
      />
    );
    const first = await renderCard(card);
    expect(await screen.findByPlaceholderText('告诉 AI 怎么改')).toBeTruthy();
    first.unmount();
    assistant = false;
    await renderCard(card);
    expect(await screen.findByText('折扣在标准之内，建议批准。')).toBeTruthy();
    expect(
      await screen.findByRole('button', { name: /按建议批准/ }),
    ).toBeTruthy();
    await userEvent.type(
      screen.getByPlaceholderText('告诉 AI 怎么改'),
      '再看看',
    );
    expect(
      (screen.getByRole('button', { name: '调整' }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
  });

  // Drawn while the AI still worked, the card takes the comment it then
  // drafts.
  it('fills in the comment the AI drafts once it is done', async () => {
    // The same card, given the finished review once the AI is done.
    let finish = (): void => undefined;
    function Card(): ReactElement {
      const [shown, setShown] = useState<typeof entry>({
        ...entry,
        status: 'running' as never,
        ai: {} as never,
      });
      finish = () => setShown(entry);
      return (
        <ReviewPanel
          entry={shown}
          approvalId='approval-1'
          approvalName='九折申请'
          onChanged={() => Promise.resolve()}
        />
      );
    }
    await renderCard(<Card />);
    expect(await screen.findByText('AI 审批建议')).toBeTruthy();
    act(() => finish());
    expect(await screen.findByDisplayValue('同意。')).toBeTruthy();
  });

  it('offers only Discuss to anyone but the approver', async () => {
    approval = { approverId: 'someone-else', status: 'pending' };
    const { container } = await renderCard(
      <ReviewPanel
        entry={entry}
        approvalId='approval-1'
        approvalName='九折申请'
        onChanged={() => Promise.resolve()}
      />,
    );
    expect(await screen.findByText('AI 审批建议')).toBeTruthy();
    // The approval read, which names someone else as its approver.
    await waitFor(() =>
      expect(api).toHaveBeenCalledWith({
        method: 'GET',
        path: 'approvals/approval-1',
      }),
    );
    const foot = container.querySelector('.border-t') as HTMLElement;
    expect(
      await within(foot).findByRole('button', { name: /讨论/ }),
    ).toBeTruthy();
    expect(within(foot).queryByRole('button', { name: /忽略/ })).toBeNull();
    expect(within(foot).queryByRole('textbox')).toBeNull();
  });
});
