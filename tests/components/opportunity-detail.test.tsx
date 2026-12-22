import type { ApiCall } from '@nocobase/app-testing/client';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactElement } from 'react';
import { Route, Routes, useLocation } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Metadata } from '../../client/components/crm/api.js';
import { money } from '../../client/components/crm/api.js';
import {
  defaultSettings,
  probabilities,
} from '../../server/providers/crm/schema.js';
import { renderCrm } from '../helpers/crm-client.js';

// The opportunity page is laid out as the lead's: company / name heading
// the particulars, the stage a row among them, the tabs on the right.

const state = {
  record: {} as Record<string, unknown>,
  canDelete: true,
};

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
// What GET /workspace answers: a sales rep who may assign, with the AI
// able to follow up, and who may create none of the related records.
const metadata: Partial<Metadata> = {
  assign: true,
  assistant: true,
  chat: true,
  probabilities,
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
    contacts: { create: false },
    tasks: { create: false },
    approvals: { create: false },
  } as unknown as Metadata['permissions'],
};
// The API as the page asks it: the deal, its company, no evaluation and no
// files; the stage changes answer as saved.
const api = vi.fn((call: ApiCall): unknown => {
  const { method, path } = call;
  if (method === 'GET' && path === 'opportunities/opp-1')
    return {
      data: {
        record: state.record,
        titles: { 'company-1': '沃格光电' },
        names: {},
        related: { approvals: [] },
        relatedTotals: {},
        history: [],
        historyTotal: 0,
        permissions: { edit: true, delete: state.canDelete, approve: false },
      },
    };
  // Its company, as the company card reads it.
  if (method === 'GET' && path === 'companies')
    return {
      data: [{ id: 'company-1', name: '沃格光电' }],
      meta: { total: 1, page: 1, pageSize: 1, titles: {}, names: {} },
    };
  // No AI evaluation yet, no files on its comments.
  if (method === 'GET' && path === 'opportunities/opp-1/evaluations/latest')
    return { data: null };
  if (method === 'GET' && path === 'opportunities/opp-1/comments/attachments')
    return { data: [] };
  if (method === 'PATCH')
    return { data: { ...state.record, ...(call.json as object) } };
  return undefined;
});

// The long text's fold measures itself; jsdom has no observer to do so.
class NoResizeObserver {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}

const { default: EntityDetail } =
  await import('../../client/pages/crm-entity-detail.js');

function Where(): ReactElement {
  return <output data-testid='where'>{useLocation().pathname}</output>;
}

async function renderPage(
  path = '/opportunities/opp-1',
  metadataOverrides: Partial<Metadata> = {},
): Promise<void> {
  await renderCrm(
    <Routes>
      <Route
        path='/:entity/:id/*'
        element={
          <>
            <EntityDetail entity='opportunities' id='opp-1' />
            <Where />
          </>
        }
      />
    </Routes>,
    {
      api,
      route: path,
      locale: 'zh-CN',
      metadata: { ...metadata, ...metadataOverrides },
    },
  );
  // The page has its record.
  await screen.findAllByRole('heading', { level: 1, name: /供应链集成系统/ });
}

const deal = {
  id: 'opp-1',
  name: '供应链集成系统',
  companyId: 'company-1',
  stage: 'contact',
  ownerId: 'rep',
  amount: 300000,
  currency: 'CNY',
  source: 'exhibition',
  contacts: [],
  attachments: [],
  createdAt: '2026-10-02T07:18:00.000Z',
  updatedAt: '2026-10-02T07:18:00.000Z',
};

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', NoResizeObserver);
  api.mockClear();
  state.record = { ...deal };
  state.canDelete = true;
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe('the opportunity page', () => {
  it('heads the column with the company and the name, the particulars in two cards', async () => {
    await renderPage();
    for (const heading of screen.getAllByRole('heading', { level: 1 })) {
      expect(heading.textContent).toContain('沃格光电');
      expect(heading.textContent).toContain('供应链集成系统');
    }
    expect(screen.queryByText(/ID: opp-1/)).toBeNull();
    // The deal's card, then its company's.
    for (const group of ['概况', '所属公司'])
      expect(screen.getByRole('heading', { name: group })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: '详情' })).toBeNull();
    // No stepper: the stage is a row among the particulars.
    expect(screen.getByRole('button', { name: '阶段' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /赢单/ })).toBeNull();
  });

  it("shows the open stage's win probability beside the stage, not as a row of its own", async () => {
    await renderPage();
    const chance = `${Math.round(probabilities.contact * 100)}%`;
    const stage = screen.getByRole('button', { name: '阶段' });
    expect(stage.textContent).toContain(chance);
    expect(screen.queryByText('成交概率')).toBeNull();
    expect(screen.queryByText('关闭时间')).toBeNull();
  });

  it('shows no probability for a won deal, its closing told by the timeline', async () => {
    state.record = {
      ...deal,
      stage: 'won',
      closedAt: '2026-10-05T02:00:00.000Z',
    };
    await renderPage();
    expect(screen.queryByText('100%')).toBeNull();
    expect(screen.queryByText('关闭时间')).toBeNull();
  });

  it('shows the amount in the base currency beside it, at the saved rate', async () => {
    state.record = { ...deal, amount: 10000, currency: 'USD' };
    await renderPage('/opportunities/opp-1', {
      settings: {
        ...defaultSettings,
        baseCurrency: 'CNY',
        exchangeRates: { USD: 7.2 },
      },
    });
    const shown = `≈ ${money(72000, 'CNY', 'zh-CN')}`.replace(/\u202f/g, ' ');
    expect(screen.getByText(shown)).toBeTruthy();
  });

  it('leaves the base amount out when the settings hold no rate for its currency', async () => {
    // The default settings: US dollars as the base currency, no rates.
    await renderPage();
    expect(screen.queryByText(/≈/)).toBeNull();
  });

  it('shows the resume date while paused', async () => {
    state.record = {
      ...deal,
      stage: 'paused',
      pauseReason: 'budgetDeferred',
      resumeAt: '2026-11-01',
    };
    await renderPage();
    expect(screen.getByText('预计恢复日期')).toBeTruthy();
  });

  it('shows the trade terms and the expected ship date among the particulars', async () => {
    state.record = {
      ...deal,
      incoterms: 'FOB',
      paymentTerms: '30% T/T, balance against B/L copy',
      expectedShipDate: '2026-12-01',
    };
    await renderPage();
    for (const [label, value] of [
      ['贸易术语', '船上交货'],
      ['付款条款', '30% T/T, balance against B/L copy'],
      ['预计发货日期', '2026-12-01'],
    ]) {
      const row = screen.getByText(label).closest('div') as HTMLElement;
      expect(within(row).getByText(value)).toBeTruthy();
    }
  });

  it('keeps the three rows when the deal has none of them', async () => {
    await renderPage();
    for (const [label, placeholder] of [
      ['贸易术语', '选择贸易术语'],
      ['付款条款', '填写付款条款'],
      ['预计发货日期', '选择预计发货日期'],
    ]) {
      const row = screen.getByText(label).closest('div') as HTMLElement;
      expect(within(row).getByText(placeholder)).toBeTruthy();
    }
  });

  it('clears the pause reason and resume date when a paused deal is lost', async () => {
    state.record = {
      ...deal,
      stage: 'paused',
      pauseReason: 'budgetDeferred',
      resumeAt: '2026-11-01',
    };
    await renderPage();
    await userEvent.click(screen.getByRole('button', { name: '阶段' }));
    await userEvent.click(
      await screen.findByRole('menuitem', { name: '输单' }),
    );
    await userEvent.click(
      await screen.findByRole('menuitem', { name: '价格' }),
    );
    await waitFor(() =>
      expect(api).toHaveBeenCalledWith({
        method: 'PATCH',
        path: 'opportunities/opp-1',
        json: {
          lostReason: 'price',
          pauseReason: null,
          resumeAt: null,
          stage: 'lost',
        },
      }),
    );
  });

  it('gives each of the five tabs its place, the timeline without a count', async () => {
    await renderPage();
    for (const name of ['动态', '任务', '联系人', '审批', '附件'])
      expect(
        screen.getAllByRole('tab', { name: new RegExp(name) }),
      ).toHaveLength(1);
    for (const tab of screen.getAllByRole('tab', { name: /动态/ }))
      expect(tab.textContent).toBe('动态');
    await userEvent.click(screen.getAllByRole('tab', { name: /联系人/ })[0]);
    await waitFor(() =>
      expect(screen.getByTestId('where').textContent).toBe(
        '/opportunities/opp-1/contacts',
      ),
    );
  });

  it('keeps asking the AI to follow up among the actions beside the heading, not in the tab bar', async () => {
    await renderPage();
    const followUp = screen.getByRole('button', { name: /跟进/ });
    expect(followUp.closest('[role="tablist"]')).toBeNull();
    // The record's header, which holds the heading and no tabs.
    const header = followUp.closest('header') as HTMLElement;
    expect(within(header).getByRole('heading', { level: 1 })).toBeTruthy();
    expect(within(header).queryByRole('tab')).toBeNull();
  });

  it('offers no follow-up on a won deal', async () => {
    state.record = {
      ...deal,
      stage: 'won',
      closedAt: '2026-10-05T02:00:00.000Z',
    };
    await renderPage();
    expect(screen.queryByRole('button', { name: /跟进/ })).toBeNull();
  });

  it('puts deleting the deal in the More menu only for whoever may delete', async () => {
    await renderPage();
    await userEvent.click(screen.getByRole('button', { name: '更多…' }));
    expect(
      await screen.findByRole('menuitem', { name: '删除商机' }),
    ).toBeTruthy();
  });

  it('leaves the More menu out without delete permission', async () => {
    state.canDelete = false;
    await renderPage();
    expect(screen.queryByRole('button', { name: '更多…' })).toBeNull();
  });
});
