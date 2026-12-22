import { fireEvent, screen } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { renderCrm } from '../helpers/crm-client.js';
import { headerActions } from '../../client/header-actions.js';
import { AssistantHeaderButton } from '../../client/components/crm/assistant-header-button.js';
// The Demo Mode and Agents plugins are not registered here: stand-ins for
// their menu and hooks, which the test steers through `state`.
vi.mock('@nocobase/app-plugin-demo-mode/client/menu', () => ({
  DemoModeMenu: () => null,
}));

const state = vi.hoisted(() => ({
  readiness: { state: 'ready' } as { state: string; reason?: string },
  open: false,
  demoSite: false,
  conversationId: null as string | null,
  toggleChat: vi.fn(),
  openChat: vi.fn(),
}));
vi.mock('@nocobase/app-plugin-demo-mode/client', () => ({
  useDemoMode: () => state.demoSite,
}));
vi.mock('@nocobase/app-plugin-agents/client/chat', () => ({
  useChatPanel: () => ({
    open: state.open,
    conversationId: state.conversationId,
    toggleChat: state.toggleChat,
    openChat: state.openChat,
  }),
  useConversationList: () => ({
    data: {
      pages: [
        {
          items: [
            { id: 'c1', source: 'crm' },
            { id: 'c2', source: 'crm' },
          ],
        },
      ],
    },
  }),
}));
// The assistant's readiness reads the Agents plugin's services.
vi.mock('../../client/components/crm/agent-chat/ask.js', () => ({
  useAgentReadiness: () => state.readiness,
  useAssistantSwitchedOff: () => false,
  listedConversations: (pages: { items: unknown[] }[] | undefined) =>
    (pages ?? []).flatMap((page) => page.items),
}));

beforeEach(() => {
  state.readiness = { state: 'ready' };
  state.open = false;
  state.demoSite = false;
  state.conversationId = null;
  state.toggleChat.mockReset();
  state.openChat.mockReset();
});

// The header carries no Settings or Inbox entry: the settings pages open
// from the menu's last entry and the inbox is the menu's, right under the
// overview (client/routes.ts). The application registers the demo entry and
// the assistant, reachable from every page (client/header-actions.ts), both
// beside the account menu on a phone too.
it('has the demo entry and the assistant, and neither a settings nor an inbox entry', () => {
  expect(headerActions.map(({ name, placement }) => [name, placement])).toEqual(
    [
      ['crm-demo-mode', 'beforeAccount'],
      ['crm-assistant', 'beforeAccount'],
    ],
  );
  expect(
    headerActions.find(({ name }) => name === 'crm-assistant')?.component,
  ).toBe(AssistantHeaderButton);
});

it('opens the panel where it was left, as ⌘J does, and closes it again', async () => {
  const { rerender } = await renderCrm(<AssistantHeaderButton />);
  const button = screen.getByRole('button', { name: 'Ask AI' });
  expect(button.getAttribute('aria-expanded')).toBe('false');
  fireEvent.click(button);
  expect(state.toggleChat).toHaveBeenCalledTimes(1);
  state.open = true;
  rerender(<AssistantHeaderButton />);
  expect(
    screen
      .getByRole('button', { name: 'Ask AI' })
      .getAttribute('aria-expanded'),
  ).toBe('true');
});

it('says why, disabled, while the assistant cannot answer, and waits while it loads', async () => {
  state.readiness = { state: 'unavailable', reason: 'Not set up' };
  const { rerender } = await renderCrm(<AssistantHeaderButton />);
  const button = screen.getByRole('button', { name: 'Not set up' });
  expect(button.hasAttribute('disabled')).toBe(true);
  state.readiness = { state: 'loading' };
  rerender(<AssistantHeaderButton />);
  expect(screen.queryByRole('button')).toBeNull();
});

it('opens the first conversation on a demo site, where they can be read', async () => {
  state.readiness = { state: 'unavailable', reason: 'Demo site' };
  state.demoSite = true;
  const { rerender } = await renderCrm(<AssistantHeaderButton />);
  const button = screen.getByRole('button', { name: 'Ask AI' });
  expect(button.hasAttribute('disabled')).toBe(false);
  fireEvent.click(button);
  expect(state.openChat).toHaveBeenCalledWith({
    conversationId: 'c1',
    view: 'chat',
  });
  expect(state.toggleChat).not.toHaveBeenCalled();
  // One already open stays; an open panel closes.
  state.conversationId = 'c2';
  rerender(<AssistantHeaderButton />);
  fireEvent.click(screen.getByRole('button', { name: 'Ask AI' }));
  expect(state.toggleChat).toHaveBeenCalledTimes(1);
  expect(state.openChat).toHaveBeenCalledTimes(1);
  // One remembered but gone (the demo reset, another account's): the
  // first again.
  state.conversationId = 'gone';
  rerender(<AssistantHeaderButton />);
  fireEvent.click(screen.getByRole('button', { name: 'Ask AI' }));
  expect(state.openChat).toHaveBeenLastCalledWith({
    conversationId: 'c1',
    view: 'chat',
  });
});
