import type { ApiCall } from '@nocobase/app-testing/client';
import {
  act,
  fireEvent,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { Route, Routes, useLocation } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SidebarProvider } from '../../client/components/ui/sidebar.js';
import { crmText, renderCrm } from '../helpers/crm-client.js';

// The global search: ⌘K, keyword results grouped by kind, going to a record
// or its list, and asking the AI, which opens its panel on the question.

const state = vi.hoisted(() => ({
  assistant: true,
  // A read-only demo site (Demo Mode).
  demoSite: false,
}));

// Demo Mode is another plugin, not registered here: its hook says whether
// this is a demo site.
vi.mock('@nocobase/app-plugin-demo-mode/client', () => ({
  useDemoMode: () => state.demoSite,
}));

const { text: english } = await crmText();

const lead = {
  id: 'l1',
  name: 'Zhou Wei',
  company: 'Orbit Kitchen',
  status: 'new',
};
const company = { id: 'a1', name: 'Orbit Group', industry: 'retail' };

// The search's results for any keyword, and whatever else the search
// sends (keeping or discarding an answer) taken.
const api = vi.fn((call: ApiCall): unknown => {
  if (call.method === 'GET' && call.path === 'search')
    return {
      data: [
        { entity: 'leads', total: 7, rows: [lead], titles: {}, names: {} },
        {
          entity: 'companies',
          total: 1,
          rows: [company],
          titles: {},
          names: {},
        },
      ],
    };
  if (call.path.startsWith('searchAnswers/')) return { data: {} };
  return undefined;
});
// The paths the search asked, with their keyword.
const requests = () =>
  api.mock.calls.map(([call]) =>
    call.query?.q ? `${call.path}?q=${String(call.query.q)}` : call.path,
  );
// The assistant on the Agents plugin (tests/setup/agent-chat-fake).
vi.mock('@nocobase/app-plugin-agents/client/chat', async (importOriginal) =>
  (await import('../setup/agent-chat-fake.js')).fakeChatModule(
    await importOriginal(),
  ),
);
const { chatFake } = await import('../setup/agent-chat-fake.js');

const { GlobalSearchProvider } =
  await import('../../client/components/crm/global-search.js');
const { SearchHeaderButton, SearchNavButton } =
  await import('../../client/components/crm/search-buttons.js');
const { GlobalSearchDialog } =
  await import('../../client/components/crm/search-dialog.js');

function Where() {
  const location = useLocation();
  return (
    <output data-testid='where'>{location.pathname + location.search}</output>
  );
}

function renderSearch(extra?: ReactNode, open = true) {
  return renderCrm(
    <SidebarProvider defaultOpen={open}>
      <GlobalSearchProvider>
        <SearchHeaderButton />
        <SearchNavButton />
        <span data-crm-search-host hidden />
        <GlobalSearchDialog />
        {extra}
        <Routes>
          <Route path='*' element={<Where />} />
        </Routes>
      </GlobalSearchProvider>
    </SidebarProvider>,
    {
      api,
      route: '/tasks',
      metadata: {
        // The AI can answer, and the assistant is left switched on.
        assistant: state.assistant,
        chat: state.assistant,
      },
    },
  );
}

const pressShortcut = () =>
  act(() => {
    window.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'k', metaKey: true, bubbles: true }),
    );
  });

describe('the global search', () => {
  // jsdom has no scrollIntoView, which cmdk calls; put back after each test.
  const scrollIntoView = Object.getOwnPropertyDescriptor(
    Element.prototype,
    'scrollIntoView',
  );
  beforeEach(() => {
    state.assistant = true;
    state.demoSite = false;
    api.mockClear();
    chatFake.reset();
    chatFake.messages = [
      {
        id: 'm1',
        role: 'assistant',
        metadata: {
          conversationId: 'c1',
          createdAt: '2026-10-12T08:00:00.000Z',
          revision: 1,
        },
        parts: [
          { type: 'text', text: 'Orbit has two open leads.', state: 'done' },
        ],
      },
    ];
    // cmdk measures its list and scrolls the selection into view.
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe(): void {}
        unobserve(): void {}
        disconnect(): void {}
      },
    );
    Element.prototype.scrollIntoView = vi.fn();
    vi.stubGlobal('matchMedia', () => ({
      matches: false,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    if (scrollIntoView)
      Object.defineProperty(
        Element.prototype,
        'scrollIntoView',
        scrollIntoView,
      );
    else Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
  });

  it('opens with the shortcut, lists matches by kind, and goes to a record', async () => {
    const user = userEvent.setup();
    await renderSearch();
    pressShortcut();
    const dialog = await screen.findByRole('dialog');
    const input = within(dialog).getByRole('combobox', {
      name: english('globalSearch.placeholder'),
    });
    await user.type(input, 'orbit');
    expect(
      await within(dialog).findByText(`${english('entities.leads')} · 7`),
    ).toBeTruthy();
    expect(
      within(dialog).getByText(`${english('entities.companies')} · 1`),
    ).toBeTruthy();
    expect(requests()).toContain('search?q=orbit');
    // The typed word in bold, in the name and on the detail line.
    expect(
      within(dialog)
        .getAllByText('Orbit')
        .every((node) => node.tagName === 'STRONG'),
    ).toBe(true);
    // The first result is selected; Enter opens it.
    await user.keyboard('{Enter}');
    expect(screen.getByTestId('where').textContent).toBe('/leads/l1');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('sits beside the brand, and in the collapsed sidebar under the overview', async () => {
    const label = new RegExp(english('globalSearch.label'));
    const { unmount } = await renderSearch();
    // Expanded: the icon button alone.
    expect(await screen.findAllByRole('button', { name: label })).toHaveLength(
      1,
    );
    expect(screen.queryByText(english('globalSearch.label'))).toBeNull();
    unmount();
    // Collapsed: the menu's item, which shows its label.
    await renderSearch(undefined, false);
    expect(await screen.findByText(english('globalSearch.label'))).toBeTruthy();
  });

  it("opens a kind's whole list with the search, and asks the AI from the last row", async () => {
    const user = userEvent.setup();
    await renderSearch();
    await user.click(
      await screen.findByRole('button', {
        name: new RegExp(english('globalSearch.label')),
      }),
    );
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByRole('combobox'), 'orbit');
    await user.click(
      await within(dialog).findByText(
        english('globalSearch.showAllIn', {
          list: english('entities.leads'),
          count: 7,
        }),
      ),
    );
    expect(screen.getByTestId('where').textContent).toBe('/leads?search=orbit');
    pressShortcut();
    const again = await screen.findByRole('dialog');
    await user.click(
      await within(again).findByText(
        english('globalSearch.askAbout', { text: 'orbit' }),
      ),
    );
    // The question goes to the assistant in a conversation of the search's
    // own, answered in the dialog; the panel opens only on going on asking,
    // which keeps it.
    await waitFor(() => expect(chatFake.sent).toHaveLength(1));
    expect(chatFake.created[0]).toMatchObject({
      agentId: 'online',
      source: 'crm-search',
      config: { scope: ['crm'] },
    });
    expect(chatFake.sent[0]).toMatchObject({ content: 'orbit' });
    expect(screen.getByRole('dialog')).toBeTruthy();
    expect(chatFake.opened).toEqual([]);
    expect(await screen.findByText('Orbit has two open leads.')).toBeTruthy();
    await user.click(
      screen.getByRole('button', {
        name: english('globalSearch.continueAsking'),
      }),
    );
    expect(screen.queryByRole('dialog')).toBeNull();
    await waitFor(() => expect(requests()).toContain('searchAnswers/c1/keep'));
    expect(chatFake.opened).toEqual([{ conversationId: 'c1', view: 'chat' }]);
  });

  it('discards an answer left for the results', async () => {
    const user = userEvent.setup();
    await renderSearch();
    pressShortcut();
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByRole('combobox'), 'orbit');
    await user.click(
      await within(dialog).findByText(
        english('globalSearch.askAbout', { text: 'orbit' }),
      ),
    );
    await waitFor(() => expect(chatFake.sent).toHaveLength(1));
    await user.click(
      await screen.findByRole('button', {
        name: english('globalSearch.backToResults'),
      }),
    );
    await waitFor(() => expect(requests()).toContain('searchAnswers/c1'));
    expect(chatFake.opened).toEqual([]);
    // Back on the results, the question still typed.
    expect(
      await screen.findByText(
        english('globalSearch.askAbout', { text: 'orbit' }),
      ),
    ).toBeTruthy();
  });

  it('discards an answer whose conversation is created after the dialog closed', async () => {
    const user = userEvent.setup();
    await renderSearch();
    pressShortcut();
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByRole('combobox'), 'orbit');
    const ask = await within(dialog).findByText(
      english('globalSearch.askAbout', { text: 'orbit' }),
    );
    // Asked and closed at once: the conversation is created only after.
    act(() => {
      fireEvent.click(ask);
      fireEvent.keyDown(document.activeElement ?? document.body, {
        key: 'Escape',
      });
    });
    expect(screen.queryByRole('dialog')).toBeNull();
    await waitFor(() => expect(chatFake.sent).toHaveLength(1));
    await waitFor(() => expect(requests()).toContain('searchAnswers/c1'));
    expect(chatFake.stopped).toEqual(['c1']);
  });

  it('says the AI gave no answer when its run ends without one', async () => {
    const user = userEvent.setup();
    chatFake.messages = [];
    chatFake.outcome = 'failed';
    await renderSearch();
    pressShortcut();
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByRole('combobox'), 'orbit');
    await user.click(
      await within(dialog).findByText(
        english('globalSearch.askAbout', { text: 'orbit' }),
      ),
    );
    expect(
      await screen.findByText(english('globalSearch.noAnswer')),
    ).toBeTruthy();
    expect(screen.queryByText(english('globalSearch.answering'))).toBeNull();
  });

  it('says the AI gave no answer when the question was refused after the conversation was made', async () => {
    const user = userEvent.setup();
    chatFake.messages = [];
    chatFake.pending = [{ clientId: 'm1', content: 'orbit', status: 'failed' }];
    await renderSearch();
    pressShortcut();
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByRole('combobox'), 'orbit');
    await user.click(
      await within(dialog).findByText(
        english('globalSearch.askAbout', { text: 'orbit' }),
      ),
    );
    expect(
      await screen.findByText(english('globalSearch.noAnswer')),
    ).toBeTruthy();
    expect(screen.queryByText(english('globalSearch.answering'))).toBeNull();
  });

  it('shows why when the answer cannot be read', async () => {
    const user = userEvent.setup();
    chatFake.messages = [];
    chatFake.messagesError = new Error('offline');
    await renderSearch();
    pressShortcut();
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByRole('combobox'), 'orbit');
    await user.click(
      await within(dialog).findByText(
        english('globalSearch.askAbout', { text: 'orbit' }),
      ),
    );
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.queryByText(english('globalSearch.answering'))).toBeNull();
  });

  it('offers the AI disabled with the reason while the chat cannot start, and not at all with the assistant off', async () => {
    const user = userEvent.setup();
    // A demo site takes no question.
    state.demoSite = true;
    const first = await renderSearch();
    pressShortcut();
    let dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByRole('combobox'), 'orbit');
    const askRow = await within(dialog).findByText(
      english('globalSearch.askAbout', { text: 'orbit' }),
    );
    expect(askRow.closest('[cmdk-item]')).toHaveAttribute(
      'aria-disabled',
      'true',
    );
    // The reason in the open, since a disabled row takes no pointer.
    expect(
      within(dialog).getByText(english('agentPanel.demoSite')),
    ).toBeTruthy();
    first.unmount();
    state.demoSite = false;
    state.assistant = false;
    chatFake.reset();
    await renderSearch();
    pressShortcut();
    dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByRole('combobox'), 'orbit');
    await within(dialog).findByText(`${english('entities.leads')} · 7`);
    expect(
      within(dialog).queryByText(
        english('globalSearch.askAbout', { text: 'orbit' }),
      ),
    ).toBeNull();
  });

  it('does not open over another dialog', async () => {
    await renderSearch(<div role='dialog' aria-label='Another' />);
    pressShortcut();
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true, isComposing: true });
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
  });
});
