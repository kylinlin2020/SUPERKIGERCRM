import type { ApiCall } from '@nocobase/app-testing/client';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactElement } from 'react';
import { useLocation } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// The ask box and the latest conversations run in the Agents plugin's chat,
// which the shell's layout provides and a page alone does not: stand-ins
// that show the questions the page gives the box.
vi.mock('../../client/components/crm/assistant-ask-box.js', () => ({
  AssistantAskBox: ({ questions }: { questions: { text: string }[] }) => (
    <ul aria-label='Ask box'>
      {questions.map((question) => (
        <li key={question.text}>{question.text}</li>
      ))}
    </ul>
  ),
}));
vi.mock(
  '../../client/components/crm/agent-chat/recent-conversations.js',
  () => ({
    RecentConversations: () => null,
  }),
);
const { default: DashboardPage } =
  await import('../../client/pages/crm-dashboard.js');
import { defaultSettings } from '../../server/providers/crm/schema.js';
import { crmText, renderCrm } from '../helpers/crm-client.js';

// The overview, the CRM's home page (client/pages/crm-dashboard.tsx): it
// greets the reader by the time of day and shows what needs attention, a
// card each with its rule and count, each opening the list behind it. The
// assistant's ask box above them stays away while an administrator has
// switched the assistant off, as here: the ask box has its own tests.

const en = await crmText('en-US');
const zh = await crmText('zh-CN');

// What GET /dashboard?scope=team answers, by test.
let dashboard: unknown;
const api = vi.fn((call: ApiCall): unknown =>
  call.method === 'GET' && call.path === 'dashboard' ? dashboard : undefined,
);
const attention = {
  uncontacted: 3,
  pooledLeads: 0,
  staleLeads: 2,
  staleCompanies: 0,
  staleOpportunities: 1,
  closingSoon: 0,
  overdueOpportunities: 4,
  noContacts: 0,
  missingContact: 5,
  toSubmit: 1,
};

beforeEach(() => {
  dashboard = { data: { attention } };
  api.mockClear();
});

function Location(): ReactElement {
  const { pathname, search } = useLocation();
  return <output aria-label='Location'>{`${pathname}${search}`}</output>;
}

const renderPage = (
  locale: 'en-US' | 'zh-CN' = 'en-US',
  // The assistant switched off by an administrator, unless a test says.
  assistant = { assistant: true, chat: false },
) =>
  renderCrm(
    <>
      <DashboardPage />
      <Location />
    </>,
    {
      route: '/',
      locale,
      api,
      metadata: {
        ...assistant,
        settings: {
          ...defaultSettings,
          timeZone: 'Asia/Shanghai',
          leadStaleDays: 10,
        },
      },
    },
  );
// A card by its title: its count and its rule.
const card = (title: string) =>
  within(screen.getByText(title, { exact: true }).closest('button')!);

describe('the overview', () => {
  it('greets the reader and counts what needs attention, the team’s', async () => {
    await renderPage();
    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: /^(Morning|Afternoon|Evening), Riley Rep$/u,
      }),
    ).toBeVisible();
    expect(
      await screen.findByRole('heading', { level: 2, name: en.text('risks') }),
    ).toBeVisible();
    // Every card, in its order, with its count.
    const cards = screen
      .getAllByRole('button')
      .filter((button) => button.closest('section'));
    expect(cards).toHaveLength(10);
    expect(card(en.text('uncontactedCard')).getByText('3')).toBeVisible();
    expect(card(en.text('overdueOpportunities')).getByText('4')).toBeVisible();
    expect(card(en.text('pooledLeads')).getByText('0')).toBeVisible();
    // A rule names the days the settings give it.
    expect(
      card(en.text('staleLeads')).getByText(
        en.text('metricNotes.staleLeads', { days: 10 }),
      ),
    ).toBeVisible();
    // The team's figures, asked for once.
    expect(
      api.mock.calls.filter(([call]) => call.path === 'dashboard'),
    ).toEqual([
      [{ method: 'GET', path: 'dashboard', query: { scope: 'team' } }],
    ]);
    // Switched off, the assistant offers no ask box.
    expect(screen.queryByRole('list', { name: 'Ask box' })).toBeNull();
  });

  it('asks at most three questions the figures raise, the most pressing first, while the assistant is on', async () => {
    await renderPage('en-US', { assistant: true, chat: true });
    const box = await screen.findByRole('list', { name: 'Ask box' });
    await waitFor(() =>
      expect(
        within(box)
          .queryAllByRole('listitem')
          .map((item) => item.textContent),
      ).toEqual([
        en.text('overviewAsk.overdueOpportunities', { count: 4 }),
        en.text('overviewAsk.staleOpportunities', { count: 1 }),
        en.text('overviewAsk.uncontacted', { count: 3 }),
      ]),
    );
  });

  it('opens the list behind a card', async () => {
    const user = userEvent.setup();
    await renderPage();
    await user.click(
      (
        await screen.findByText(en.text('overdueOpportunities'), {
          exact: true,
        })
      ).closest('button')!,
    );
    expect(screen.getByRole('status', { name: 'Location' })).toHaveTextContent(
      '/opportunities?metric=overdueOpportunities',
    );
  });

  it('says what went wrong when the figures cannot be read, and shows no cards', async () => {
    dashboard = Response.json(
      { error: { message: 'Forbidden' } },
      { status: 403 },
    );
    await renderPage();
    expect(await screen.findByRole('alert')).toBeVisible();
    expect(
      screen.queryByRole('heading', { level: 2, name: en.text('risks') }),
    ).toBeNull();
  });

  it('reads in Chinese for a Chinese reader', async () => {
    await renderPage('zh-CN');
    expect(
      await screen.findByRole('heading', { level: 2, name: zh.text('risks') }),
    ).toBeVisible();
    expect(card(zh.text('uncontactedCard')).getByText('3')).toBeVisible();
    expect(
      screen.getByRole('heading', {
        level: 1,
        name: /^(早上好|下午好|晚上好)，Riley Rep$/u,
      }),
    ).toBeVisible();
  });
});
