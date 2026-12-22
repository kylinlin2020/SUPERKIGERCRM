import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ApiClientError } from '@nocobase/app-client';
import type { ApiCall } from '@nocobase/app-testing/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactElement, ReactNode } from 'react';
import { Route, Routes, useLocation } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { chatFake } from '../setup/agent-chat-fake.js';
import { renderCrm } from '../helpers/crm-client.js';

// The conversations with the assistant (the Agents plugin's native chat with
// the CRM's scope): the list beside the one open, a new one, the composer's
// keys, and the plans the assistant proposed placed among its messages.

const state = vi.hoisted(() => ({
  send: vi.fn(),
  archive: vi.fn(),
  agents: [] as unknown[],
  open: [] as unknown[],
  archived: [] as unknown[],
  messages: [] as unknown[],
  plans: [] as unknown[],
  // Conversations the plugin answers 404 for.
  missing: [] as string[],
  // The models an administrator offers the assistant (the workspace's).
  assistantModels: undefined as string[] | undefined,
  // Whether the CRM finds a model to ask (the metadata's `assistant`).
  assistant: true,
}));

// The Agents plugin's chat is not registered here: its hooks answer from
// `state` and the shared stand-in (tests/setup/agent-chat-fake.ts).
vi.mock('@nocobase/app-plugin-agents/client/chat', async (importOriginal) => {
  const actual =
    await importOriginal<
      typeof import('@nocobase/app-plugin-agents/client/chat')
    >();
  const list = (items: unknown[]) => ({
    data: { pages: [{ items, nextCursor: null }], pageParams: [null] },
    isLoading: false,
    error: null,
    hasNextPage: false,
    isFetchingNextPage: false,
    fetchNextPage: vi.fn(),
    refetch: vi.fn(),
  });
  const fake = (await import('../setup/agent-chat-fake.js')).fakeChatModule(
    actual,
  );
  return {
    ...actual,
    // The panel's pieces the composer uses: pins, sources, uploads.
    useChatPanel: fake.useChatPanel,
    useChatSources: fake.useChatSources,
    useChatAttachments: fake.useChatAttachments,
    useChatApi: fake.useChatApi,
    useChatController: fake.useChatController,
    useChatModels: fake.useChatModels,
    useChatStream: fake.useChatStream,
    ChatProvider: ({ children }: { children: ReactNode }) => children,
    useChatAgents: () => ({
      data: state.agents,
      isLoading: false,
      error: null,
    }),
    useConversationList: (query: { archived?: boolean }) =>
      list(query.archived ? state.archived : state.open),
    useConversation: (id: string | null) =>
      id && state.missing.includes(id)
        ? {
            data: undefined,
            isLoading: false,
            error: new ApiClientError('gone', {
              status: 404,
              method: 'GET',
              url: `/api/agents/conversations/${id}`,
              payload: {
                error: {
                  status: 'NOT_FOUND',
                  reason: 'NOT_FOUND',
                  domain: 'agents',
                },
              },
            }),
            refetch: vi.fn(),
          }
        : {
            data: id
              ? {
                  ...(state.open.find(
                    (item) => (item as { id: string }).id === id,
                  ) as object),
                  availability: {
                    online: true,
                    reason: null,
                    onlineRunners: 1,
                  },
                }
              : undefined,
            isLoading: false,
            error: null,
            refetch: vi.fn(),
          },
    useConversationMessages: () => ({
      items: state.messages,
      pending: [],
      hasMore: false,
      olderToken: null,
      lastSeq: state.messages.length,
      loaded: true,
      loadingOlder: false,
      error: null,
      loadOlder: vi.fn(),
      fetchNewer: vi.fn(),
      dispatch: vi.fn(),
    }),
    useSendMessage: () => state.send,
    useConversationActions: () => ({
      archive: { mutate: state.archive, isPending: false },
      markRead: vi.fn(),
    }),
    AgentAvatar: () => <span />,
  };
});

// The CRM's API: the plans of the conversations; the workspace from the
// fixture's metadata below.
const api = vi.fn(({ method, path }: ApiCall) =>
  method === 'GET' && path === 'plans'
    ? { data: state.plans, meta: { total: state.plans.length } }
    : undefined,
);
const root = { id: 'root', name: 'Root' };
const metadata = () => ({
  userId: 'root',
  users: [
    {
      id: 'root',
      name: 'Root',
      roles: [],
      disabled: false,
      canApprove: false,
    },
  ],
  assistant: state.assistant,
  // Not switched off by an administrator.
  chat: state.assistant,
  assistantModels: state.assistantModels,
});
const crm = (ui: ReactElement, route = '/') =>
  renderCrm(ui, {
    api,
    route,
    locale: 'zh-CN',
    user: root,
    metadata: metadata(),
  });

const { default: AgentChatPage } =
  await import('../../client/pages/crm-agent-chat/index.js');
const { Conversation } =
  await import('../../client/components/crm/agent-chat/conversation.js');

const agent = {
  id: 'online',
  name: 'Online agent',
  description: null,
  nameText: null,
  descriptionText: null,
  avatar: null,
  runnerNames: [],
  personalOnly: false,
  isSystemDefault: true,
  isMyDefault: false,
  availability: { online: true, reason: null, onlineRunners: 0 },
};
const conversation = (id: string, title: string) => ({
  id,
  title,
  titleSource: 'agent',
  category: 'chat',
  source: 'crm',
  mode: 'online',
  agent: {
    id: 'online',
    name: 'Online agent',
    nameText: null,
    avatar: null,
    archived: false,
  },
  fallbackFrom: null,
  model: null,
  read: true,
  lastMessageAt: '2026-10-10T08:00:00.000Z',
  archivedAt: null,
  createdAt: '2026-10-10T07:00:00.000Z',
  updatedAt: '2026-10-10T08:00:00.000Z',
  run: null,
  execution: { status: 'idle' },
});
// A saved message as the plugin's chat answers it: an SDK UI message.
const message = (
  seq: number,
  role: 'user' | 'assistant',
  content: string,
  at: string,
) => ({
  id: `m${seq}`,
  role,
  metadata: { conversationId: 'c1', createdAt: at, revision: 1, seq },
  parts: [
    role === 'assistant'
      ? { type: 'text', text: content, state: 'done' }
      : { type: 'text', text: content },
  ],
});

function Where(): ReactElement {
  const location = useLocation();
  return (
    <output data-testid='where'>{location.pathname + location.search}</output>
  );
}

const matchMedia = window.matchMedia;
beforeEach(() => {
  chatFake.reset();
  state.agents = [agent];
  state.assistantModels = undefined;
  state.assistant = true;
  state.open = [];
  state.missing = [];
  state.archived = [];
  state.messages = [];
  state.plans = [];
  state.send.mockReset();
  state.archive.mockReset();
  api.mockClear();
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  })) as unknown as typeof window.matchMedia;
});
afterEach(() => {
  window.matchMedia = matchMedia;
  chatFake.reset();
});

const page = () => (
  <Routes>
    <Route
      path='/agent-chat'
      element={
        <>
          <AgentChatPage />
          <Where />
        </>
      }
    >
      <Route path=':conversationId' element={null} />
    </Route>
    <Route path='/' element={<p>Overview page</p>} />
  </Routes>
);
// Rendered again with the same router and cache, as the page is when the
// chat's hooks answer anew; ready once the workspace is read and the page
// shows its heading or composer.
async function renderAt(path: string): Promise<{ rerender: () => void }> {
  const result = await crm(page(), path);
  await waitFor(() => {
    expect(api).toHaveBeenCalledWith({ method: 'GET', path: 'workspace' });
    expect(
      screen.queryAllByRole('heading').length +
        screen.queryAllByRole('textbox').length,
    ).toBeGreaterThan(0);
  });
  return { rerender: () => result.rerender(page()) };
}

describe('the agent conversations', () => {
  it('collapses into the side panel, back to the overview when it was opened first', async () => {
    await renderAt('/agent-chat');
    expect(screen.getByRole('heading', { name: '全部对话' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '收起' }));
    expect(await screen.findByText('Overview page')).toBeTruthy();
    expect(chatFake.opened.at(-1)).toEqual({});
  });

  it('starts with an empty state holding the only way to a new one', async () => {
    await renderAt('/agent-chat');
    expect(screen.getByText('还没有对话')).toBeTruthy();
    // A link drawn as a button: the only one, in the empty state.
    const start = screen.getAllByRole('button', { name: '新建对话' });
    expect(start).toHaveLength(1);
    expect(start[0]).toHaveAttribute('href', '/agent-chat/new');
  });

  it('offers the archived ones from the empty state once every conversation is archived', async () => {
    state.archived = [conversation('c9', '旧对话')];
    await renderAt('/agent-chat');
    expect(screen.getByText('还没有对话')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: '显示已归档' }));
    await waitFor(() =>
      expect(screen.getByTestId('where').textContent).toBe(
        '/agent-chat?archived=1',
      ),
    );
    expect(screen.getByRole('link', { name: /旧对话/u })).toBeTruthy();
  });

  it('lists the conversations, none open until one is picked', async () => {
    state.open = [conversation('c1', '展会线索'), conversation('c2', '月报')];
    await renderAt('/agent-chat');
    const list = screen.getByRole('navigation', { name: '对话' });
    expect(within(list).getAllByRole('link')).toHaveLength(2);
    expect(screen.getByText('选择一个对话，或新建一个')).toBeTruthy();
  });

  it('says when nothing is archived and hides the archived list again', async () => {
    state.open = [conversation('c1', '展会线索')];
    await renderAt('/agent-chat?archived=1');
    expect(screen.getByText('没有已归档的对话')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: '隐藏已归档' }));
    await waitFor(() =>
      expect(screen.getByTestId('where').textContent).toBe('/agent-chat'),
    );
  });

  it('places the plans of a conversation among its messages, by time', async () => {
    state.open = [conversation('c1', '展会线索')];
    state.messages = [
      message(1, 'user', '把周晓加成线索', '2026-10-10T07:00:00.000Z'),
      message(
        2,
        'assistant',
        '计划已提出，等你确认。',
        '2026-10-10T07:02:00.000Z',
      ),
    ];
    state.plans = [
      {
        id: 'p1',
        title: '新增线索周晓',
        summary: null,
        status: 'pending',
        revision: 1,
        proposerUserId: 'root',
        agentId: 'crm-assistant',
        agentName: 'Sales Expert',
        runId: 'r1',
        conversationId: 'c1',
        deciderUserId: null,
        decidedAt: null,
        failure: null,
        expiresAt: '2099-01-01T00:00:00.000Z',
        createdAt: '2026-10-10T07:01:00.000Z',
        steps: [],
        titles: {},
      },
    ];
    await renderAt('/agent-chat/c1');
    const card = await screen.findByRole('region', { name: '新增线索周晓' });
    const asked = screen.getByText('把周晓加成线索');
    const answered = screen.getByText('计划已提出，等你确认。');
    expect(
      asked.compareDocumentPosition(card) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      card.compareDocumentPosition(answered) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    // Inside its conversation the card does not link back to it.
    expect(within(card).queryByRole('link', { name: '来自对话' })).toBeNull();
  });

  it('shows a plan as soon as the tool call in the reply that proposed it answers', async () => {
    state.open = [conversation('c1', '展会线索')];
    const asked = message(
      1,
      'user',
      '把周晓加成线索',
      '2026-10-10T07:00:00.000Z',
    );
    // The reply has its place (and its seq) from the moment it begins.
    const reply = message(2, 'assistant', '', '2026-10-10T07:00:01.000Z');
    state.messages = [asked, { ...reply, parts: [] }];
    const view = await renderAt('/agent-chat/c1');
    await waitFor(() =>
      expect(api.mock.calls.some(([call]) => call.path === 'plans')).toBe(true),
    );
    state.plans = [
      {
        id: 'p1',
        title: '新增线索周晓',
        summary: null,
        status: 'pending',
        revision: 1,
        proposerUserId: 'root',
        agentId: 'crm-assistant',
        agentName: 'Sales Expert',
        runId: 'r1',
        conversationId: 'c1',
        deciderUserId: null,
        decidedAt: null,
        failure: null,
        expiresAt: '2099-01-01T00:00:00.000Z',
        createdAt: '2026-10-10T07:00:05.000Z',
        steps: [],
        titles: {},
      },
    ];
    state.messages = [
      asked,
      {
        ...reply,
        parts: [
          {
            type: 'tool-crm',
            toolCallId: 't1',
            state: 'output-available',
            input: {},
            output: {},
          },
        ],
      },
    ];
    view.rerender();
    expect(
      await screen.findByRole('region', { name: '新增线索周晓' }),
    ).toBeTruthy();
  });

  it('sends on Enter, never on Shift+Enter or while composing', async () => {
    state.open = [conversation('c1', '展会线索')];
    await renderAt('/agent-chat/c1');
    const box = screen.getByRole('textbox', { name: '问任何问题…' });
    await userEvent.type(box, '本周新线索有几条');
    fireEvent.keyDown(box, { key: 'Enter', isComposing: true, keyCode: 229 });
    fireEvent.keyDown(box, { key: 'Enter', shiftKey: true });
    expect(state.send).not.toHaveBeenCalled();
    fireEvent.keyDown(box, { key: 'Enter' });
    // The page it was written on goes with it; nothing was pinned.
    expect(state.send).toHaveBeenCalledWith({
      content: '本周新线索有几条',
      context: { route: window.location.pathname, items: [] },
      attachments: [],
    });
    expect((box as HTMLTextAreaElement).value).toBe('');
  });

  it('archives the open conversation and goes back to the list', async () => {
    state.open = [conversation('c1', '展会线索')];
    state.archive.mockImplementation(
      (_input: unknown, options?: { onSuccess?: () => void }) =>
        options?.onSuccess?.(),
    );
    await renderAt('/agent-chat/c1');
    // Behind the conversation's "…" menu.
    await userEvent.click(screen.getByRole('button', { name: '对话操作' }));
    await userEvent.click(
      await screen.findByRole('menuitem', { name: '归档' }),
    );
    expect(state.archive).toHaveBeenCalledWith(
      { id: 'c1', archived: true },
      expect.anything(),
    );
    await waitFor(() =>
      expect(screen.getByTestId('where').textContent).toBe('/agent-chat'),
    );
  });

  it('starts a first conversation without the empty list or a second way to start one', async () => {
    await renderAt('/agent-chat/new');
    expect(screen.queryByRole('navigation')).toBeNull();
    expect(screen.queryByText('没有已归档的对话')).toBeNull();
    expect(screen.queryByRole('button', { name: '新建对话' })).toBeNull();
    expect(screen.getByRole('textbox', { name: '问任何问题…' })).toBeTruthy();
  });

  it("shows none of the reader's plans in a conversation not yet started", async () => {
    state.open = [conversation('c1', '展会线索')];
    state.plans = [
      {
        id: 'p1',
        title: '别处的计划',
        summary: null,
        status: 'pending',
        revision: 1,
        proposerUserId: 'root',
        agentId: 'crm-assistant',
        agentName: 'Sales Expert',
        runId: 'r1',
        conversationId: 'c9',
        deciderUserId: null,
        decidedAt: null,
        failure: null,
        expiresAt: '2099-01-01T00:00:00.000Z',
        createdAt: '2026-10-10T07:01:00.000Z',
        steps: [],
        titles: {},
      },
    ];
    // The inbox's unfiltered query, already in the cache.
    const client = new QueryClient();
    client.setQueryData(
      ['crm', 'root', 'zh-CN', 'plans?pageSize=100'],
      state.plans,
    );
    await crm(
      // Its own cache, to hold the inbox's query beforehand.
      <QueryClientProvider client={client}>
        <Routes>
          <Route path='/agent-chat' element={<AgentChatPage />}>
            <Route path=':conversationId' element={null} />
          </Route>
        </Routes>
      </QueryClientProvider>,
      '/agent-chat/new',
    );
    expect(
      await screen.findByRole('textbox', { name: '问任何问题…' }),
    ).toBeTruthy();
    expect(screen.queryByText('别处的计划')).toBeNull();
  });

  it('says a conversation that is gone does not exist on its page', async () => {
    state.missing = ['gone'];
    state.open = [conversation('c1', '展会线索')];
    await renderAt('/agent-chat/gone');
    expect(await screen.findByText('这个对话不存在。')).toBeTruthy();
  });

  it('starts afresh in the panel when its remembered conversation is gone', async () => {
    state.missing = ['gone'];
    const missing = vi.fn();
    await crm(
      <Conversation
        conversationId='gone'
        agents={[agent] as never}
        onCreated={vi.fn()}
        onArchived={vi.fn()}
        onRestored={vi.fn()}
        onMissing={missing}
        inPanel
      />,
    );
    await waitFor(() => expect(missing).toHaveBeenCalled());
    expect(screen.queryByText('这个对话不存在。')).toBeNull();
  });

  it('points to the models when the assistant is not there', async () => {
    state.assistant = false;
    state.open = [conversation('c1', '展会线索')];
    await renderAt('/agent-chat/new');
    expect(screen.getByText('还没有 Agent')).toBeTruthy();
    expect(screen.getByRole('button', { name: '配置模型' })).toHaveAttribute(
      'href',
      '/settings/models',
    );
  });

  it('names the assistant as the CRM does while no model is set up', async () => {
    // The assistant is listed only while a chat model is set up; an
    // imported conversation still reads as the assistant's, not as "Agent".
    state.assistant = false;
    state.open = [conversation('c1', '顺丰这条线索怎么跟')];
    await renderAt('/agent-chat/c1');
    // Named over what it does, under the conversation's title.
    expect(
      await screen.findByText(/^销售专家 · 懂销售的 AI 助手/u),
    ).toBeTruthy();
    expect(screen.queryByText('Agent')).toBeNull();
  });

  it('moves a conversation whose model is gone to the first model on offer', async () => {
    // Created with Qwen and a model whose service was removed since, and
    // answering with the removed one: every reply on it would fail.
    chatFake.reset();
    chatFake.config = {
      scope: ['crm'],
      model: ['qwen/qwen-max', 'ollama/deepseek-r1:8b'],
      selectedModel: { modelService: 'ollama', model: 'deepseek-r1:8b' },
    };
    state.open = [conversation('c1', '华住评审会的折扣怎么谈')];
    await renderAt('/agent-chat/c1');
    await waitFor(() =>
      expect(chatFake.configured).toEqual([
        {
          conversationId: 'c1',
          config: {},
          model: { modelService: 'qwen', model: 'qwen-max' },
        },
      ]),
    );
    // Moved once; every model on offer to pick from.
    expect(
      await screen.findByRole('combobox', { name: '模型' }),
    ).toHaveTextContent('Qwen Max');
    expect(chatFake.configured).toHaveLength(1);
    chatFake.reset();
  });

  it('offers every model on offer, one added since through its scopes', async () => {
    // Created while only Qwen was set up; OpenAI was added since.
    const user = userEvent.setup();
    chatFake.reset();
    chatFake.config = {
      scope: ['crm'],
      model: ['qwen/qwen-max'],
      selectedModel: { modelService: 'qwen', model: 'qwen-max' },
    };
    state.open = [conversation('c1', '顺丰这条线索怎么跟')];
    await renderAt('/agent-chat/c1');
    const picker = await screen.findByRole('combobox', { name: '模型' });
    expect(picker).toHaveTextContent('Qwen Max');
    expect(chatFake.configured).toEqual([]);
    await user.click(picker);
    await user.click(await screen.findByRole('option', { name: /GPT 5/ }));
    // Not among the conversation's models: its scopes resolved again.
    await waitFor(() =>
      expect(chatFake.configured).toEqual([
        {
          conversationId: 'c1',
          config: { scope: ['crm'] },
          model: { modelService: 'openai', model: 'gpt-5' },
        },
      ]),
    );
    await waitFor(() => expect(picker).toHaveTextContent('GPT 5'));
    // Back to one it had: no scopes resolved.
    await user.click(picker);
    await user.click(await screen.findByRole('option', { name: /Qwen Max/ }));
    await waitFor(() =>
      expect(chatFake.configured.at(-1)).toEqual({
        conversationId: 'c1',
        config: {},
        model: { modelService: 'qwen', model: 'qwen-max' },
      }),
    );
    chatFake.reset();
  });

  it('offers only the models an administrator offers the assistant', async () => {
    // GPT 5 alone offered; the conversation answers with Qwen.
    chatFake.reset();
    state.assistantModels = ['openai/gpt-5'];
    chatFake.config = {
      scope: ['crm'],
      model: ['qwen/qwen-max', 'openai/gpt-5'],
      selectedModel: { modelService: 'qwen', model: 'qwen-max' },
    };
    state.open = [conversation('c1', '顺丰这条线索怎么跟')];
    await renderAt('/agent-chat/c1');
    // Moved to the one offered, which the conversation already allows.
    await waitFor(() =>
      expect(chatFake.configured).toEqual([
        {
          conversationId: 'c1',
          config: {},
          model: { modelService: 'openai', model: 'gpt-5' },
        },
      ]),
    );
    // One model: no picker once moved.
    await waitFor(() =>
      expect(screen.queryByRole('combobox', { name: '模型' })).toBeNull(),
    );
    chatFake.reset();
  });

  it('keeps Send off in a conversation under way while the assistant has no model', async () => {
    // The conversation reads as online; the assistant is not listed.
    state.assistant = false;
    state.open = [conversation('c1', '顺丰这条线索怎么跟')];
    await renderAt('/agent-chat/c1');
    await userEvent.type(
      await screen.findByRole('textbox', { name: '问任何问题…' }),
      'hi',
    );
    expect(screen.getByRole('button', { name: '发送' })).toBeDisabled();
    expect(screen.getByText(/^助手暂时不可用/u)).toBeTruthy();
  });
});
