import type { ApiCall } from '@nocobase/app-testing/client';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactElement } from 'react';
import { useLocation } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { money } from '../../client/components/crm/api.js';
import { crmText, renderCrm } from '../helpers/crm-client.js';

// The reports (client/pages/crm-reports.tsx): how the business is going,
// the team's or the reader's own, from the dashboard endpoint; its key
// figures open their lists, and the assistant writes an analysis when it
// can.

const en = await crmText('en-US');
const zh = await crmText('zh-CN');

// The assistant runs in the Agents plugin's chat, which the shell's layout
// provides and a page alone does not: stand-ins for asking it.
const askAgent = vi.fn(async () => undefined);
vi.mock(
  '../../client/components/crm/agent-chat/ask.js',
  async (importOriginal) => ({
    ...(await importOriginal<
      typeof import('../../client/components/crm/agent-chat/ask.js')
    >()),
    useAgentReadiness: () => ({ state: 'ready', agent: { id: 'sales' } }),
    useAskAgent: () => askAgent,
  }),
);
const { default: ReportsPage } =
  await import('../../client/pages/crm-reports.js');

// The dashboard's figures, by scope.
const figures = (scope: string) => ({
  data: {
    business: {
      pipeline: { USD: scope === 'team' ? 120000 : 30000 },
      weighted: { USD: 48000 },
      wonThisMonth: { USD: 9000 },
      newLeads: scope === 'team' ? 12 : 4,
    },
    // The same money figures in the base currency (USD), which the base
    // currency's own items carry with no currency left out.
    businessBase: {
      pipeline: { amount: 864000, missing: [] },
      weighted: { amount: 345600, missing: [] },
      wonThisMonth: { amount: 64800, missing: [] },
    },
    overall: {
      conversionRate: 0.25,
      winRate: null,
      customers: 3,
      companies: 6,
    },
    funnel: [
      {
        stage: 'qualification',
        count: 5,
        amount: { USD: 50000 },
        amountBase: { amount: 360000, missing: [] },
      },
      {
        stage: 'proposal',
        count: 2,
        amount: { USD: 20000, EUR: 5000 },
        amountBase: { amount: 180000, missing: ['EUR'] },
      },
    ],
    trends: [],
    sources: [
      {
        source: 'web',
        leads: 4,
        converted: 1,
        conversionRate: 0.25,
        won: { USD: 1000 },
        wonBase: { amount: 7200, missing: [] },
      },
    ],
    sellers: [
      {
        id: 'rep',
        name: 'Riley Rep',
        pipeline: { USD: 30000 },
        pipelineBase: { amount: 216000, missing: [] },
        wonThisMonth: { USD: 9000 },
        wonThisMonthBase: { amount: 64800, missing: ['EUR'] },
        uncontacted: 1,
        staleLeads: 0,
        staleCompanies: 0,
        staleOpportunities: 0,
        overdueTasks: 0,
      },
    ],
    revenue: {
      months: [
        {
          month: '2026-11',
          count: 2,
          won: { USD: 1000 },
          wonBase: { amount: 7200, missing: [] },
        },
      ],
      forecast: {
        month: {
          from: '2026-12',
          to: '2026-12',
          won: { USD: 9000 },
          wonBase: { amount: 64800, missing: [] },
          wonCount: 1,
          commit: { USD: 5000 },
          commitBase: { amount: 36000, missing: [] },
          commitCount: 2,
          weighted: { USD: 4000 },
          weightedBase: { amount: 28800, missing: [] },
          bestCase: { USD: 8000, EUR: 1000 },
          bestCaseBase: { amount: 57600, missing: ['EUR'] },
          bestCaseCount: 3,
        },
        quarter: {
          from: '2026-10',
          to: '2026-12',
          won: { USD: 20000 },
          wonBase: { amount: 144000, missing: [] },
          wonCount: 2,
          commit: { USD: 9000 },
          commitBase: { amount: 64800, missing: [] },
          commitCount: 3,
          weighted: { USD: 7000 },
          weightedBase: { amount: 50400, missing: [] },
          bestCase: { USD: 12000 },
          bestCaseBase: { amount: 86400, missing: [] },
          bestCaseCount: 4,
        },
      },
    },
    reasons: {
      lost: [
        {
          reason: 'price',
          count: 2,
          amount: { USD: 5000 },
          amountBase: { amount: 36000, missing: ['EUR'] },
        },
      ],
      lostCount: 2,
      paused: [
        {
          reason: 'budget',
          count: 1,
          amount: { USD: 1000 },
          amountBase: { amount: 7200, missing: [] },
        },
      ],
      pausedCount: 1,
    },
  },
});
let failure: Response | undefined;
const api = vi.fn((call: ApiCall): unknown =>
  call.method === 'GET' && call.path === 'dashboard'
    ? (failure ?? figures(String(call.query?.scope)))
    : undefined,
);

beforeEach(() => {
  failure = undefined;
  api.mockClear();
  askAgent.mockClear();
});

function Location(): ReactElement {
  const { pathname, search } = useLocation();
  return <output aria-label='Location'>{`${pathname}${search}`}</output>;
}

const renderPage = (locale: 'en-US' | 'zh-CN' = 'en-US', chat = true) =>
  renderCrm(
    <>
      <ReportsPage />
      <Location />
    </>,
    {
      route: '/reports',
      locale,
      api,
      metadata: { assistant: chat, chat },
      // A revenue column's hint is optional: its key is looked up with an
      // empty default (dashboard-reports.tsx), which a strict lookup refuses.
      strictTranslations: false,
    },
  );
const scopes = () =>
  api.mock.calls
    .map(([call]) => call)
    .filter((call) => call.path === 'dashboard')
    .map((call) => call.query?.scope);
// A figure's card by its title, in the key figures or the overall section.
const metric = (title: string) =>
  within(
    [
      document.getElementById('reports-keyFigures'),
      document.getElementById('reports-overall'),
    ].find((section) => section && within(section).queryByText(title))!,
  )
    .getByText(title, { exact: true })
    .closest('[data-slot="card"]') as HTMLElement;

describe('the reports', () => {
  it("shows the team's figures first, then the reader's own, the team's section only for the team", async () => {
    const user = userEvent.setup();
    await renderPage();
    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: en.text('reportsTitle'),
      }),
    ).toBeVisible();
    await screen.findByText(en.text('keyFigures'), { selector: 'h2' });
    expect(metric(en.text('pipeline')).textContent).toContain(
      money(120000, 'USD', 'en-US'),
    );
    expect(metric(en.text('newLeads'))).toHaveTextContent('12');
    expect(metric(en.text('leadConversionRate'))).toHaveTextContent('25%');
    // No rate yet reads as a dash, with why.
    expect(metric(en.text('winRate'))).toHaveTextContent(
      `—${en.text('noRate')}`,
    );
    // The funnel, a row per stage with its count.
    expect(screen.getByText(en.text('options.qualification'))).toBeVisible();
    expect(
      screen.getByText(en.text('teamSection'), { selector: 'h2' }),
    ).toBeVisible();
    expect(scopes()).toEqual(['team']);

    // The scope's switch, drawn beside the title on a phone and among the
    // actions on wider screens.
    await user.click(
      screen.getAllByRole('button', { name: en.text('scopeMine') })[0]!,
    );
    await waitFor(() =>
      expect(metric(en.text('pipeline')).textContent).toContain(
        money(30000, 'USD', 'en-US'),
      ),
    );
    expect(scopes()).toEqual(['team', 'mine']);
    expect(
      screen.queryByText(en.text('teamSection'), { selector: 'h2' }),
    ).toBeNull();
  });

  it('opens the list behind a key figure', async () => {
    const user = userEvent.setup();
    await renderPage();
    await screen.findByText(en.text('keyFigures'), { selector: 'h2' });
    await user.click(
      within(metric(en.text('wonThisMonth'))).getByText(
        en.text('wonThisMonth'),
      ),
    );
    expect(screen.getByRole('status', { name: 'Location' })).toHaveTextContent(
      '/opportunities?metric=wonThisMonth',
    );
  });

  it('shows every money figure converted to the base currency, and what was left out', async () => {
    await renderPage();
    await screen.findByText(en.text('keyFigures'), { selector: 'h2' });

    // A key figure's note carries its converted amount under the figure.
    expect(metric(en.text('pipeline')).textContent).toContain(
      `≈ ${money(864000, 'USD', 'en-US')}`,
    );

    // Won by month: the column converts its per-currency total too.
    const months = screen
      .getByText(en.text('reports.wonByMonth'))
      .closest('[data-slot="card"]') as HTMLElement;
    expect(months.textContent).toContain(`≈ ${money(7200, 'USD', 'en-US')}`);

    // A forecast line with every currency converted explains the symbol…
    const forecast = screen
      .getByText(en.text('reports.forecast'))
      .closest('[data-slot="card"]') as HTMLElement;
    const converted = within(forecast).getAllByTitle(
      en.text('reports.baseHint'),
    );
    expect(converted.map((line) => line.textContent).join(' ')).toContain(
      `≈ ${money(64800, 'USD', 'en-US')}`,
    );
    expect(converted[0]).toBeVisible();
    // …and one with a currency the settings have no rate for marks it,
    // naming the currency on hover.
    expect(
      within(forecast).getByTitle(
        en.text('reports.missingRates', { currencies: 'EUR' }),
      ),
    ).toHaveTextContent('*');

    // The reasons and the team's sellers and sources carry theirs as well.
    const reasons = screen
      .getByText(en.text('reports.lostReasons'))
      .closest('[data-slot="card"]') as HTMLElement;
    expect(
      within(reasons).getByTitle(
        en.text('reports.missingRates', { currencies: 'EUR' }),
      ),
    ).toBeVisible();
    const table = (title: string): HTMLElement =>
      screen
        .getAllByText(title)
        .map((el) => el.closest('[data-slot="card"]'))
        .find((card): card is HTMLElement => Boolean(card))!;
    expect(table(en.text('sellers')).textContent).toContain(
      `≈ ${money(216000, 'USD', 'en-US')}`,
    );
    expect(table(en.text('sources')).textContent).toContain(
      `≈ ${money(7200, 'USD', 'en-US')}`,
    );
  });

  it('asks the assistant for a written analysis, and offers none while it is off', async () => {
    const user = userEvent.setup();
    const first = await renderPage();
    await user.click(
      await screen.findByRole('button', {
        name: en.text('dock.q.home.analyze'),
      }),
    );
    expect(askAgent).toHaveBeenCalledWith({
      text: en.text('prompts.analyzeSales'),
      agent: { id: 'sales' },
    });
    first.unmount();
    await renderPage('en-US', false);
    await screen.findByText(en.text('keyFigures'), { selector: 'h2' });
    expect(
      screen.queryByRole('button', { name: en.text('dock.q.home.analyze') }),
    ).toBeNull();
  });

  it('says what went wrong when the figures cannot be read', async () => {
    // A refusal, which the data hooks do not retry: a server error would
    // wait through their backoff first.
    failure = Response.json({ error: { message: 'Failed' } }, { status: 403 });
    await renderPage();
    expect(await screen.findByRole('alert')).toBeVisible();
    expect(
      screen.queryByText(en.text('keyFigures'), { selector: 'h2' }),
    ).toBeNull();
  });

  it('reads in Chinese for a Chinese reader', async () => {
    await renderPage('zh-CN');
    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: zh.text('reportsTitle'),
      }),
    ).toBeVisible();
    expect(
      await screen.findByText(zh.text('keyFigures'), { selector: 'h2' }),
    ).toBeVisible();
    expect(metric(zh.text('pipeline')).textContent).toContain(
      money(120000, 'USD', 'zh-CN'),
    );
  });
});
