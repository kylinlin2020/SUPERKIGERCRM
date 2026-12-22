import notificationInApp from '@nocobase/app-plugin-notification-in-app/client';
import type { ApiCall } from '@nocobase/app-testing/client';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactElement } from 'react';
import { Route, Routes, useLocation } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { Metadata } from '../../client/components/crm/api.js';
import { renderCrm } from '../helpers/crm-client.js';

// The AI's suggestions waiting on the reader are a category of the inbox's
// To do view: listed there, counted on To do, chosen into the address and
// decided in the detail pane; the old Waiting on me address leads there.

// The cards stand in for the verdict and review panels and the record's
// pane (tested on their own: record-pages, plan-card, approval-review-card),
// each naming the card it was opened at.
vi.mock('../../client/components/crm/lead-evaluation.js', () => ({
  VerdictPanel: ({ entry }: { entry: { id: string } }) => (
    <p>panel {entry.id}</p>
  ),
}));
// The detail pane is the record's left column opened at the AI's card.
vi.mock('../../client/pages/crm-detail.js', () => ({
  RecordPane: ({ focus }: { focus: string }) => <p>panel {focus}</p>,
}));
vi.mock('../../client/components/crm/approval-review.js', () => ({
  ReviewPanel: ({ entry }: { entry: { id: string } }) => (
    <p>review {entry.id}</p>
  ),
}));
const { default: InboxPage } = await import('../../client/pages/inbox.js');
const { default: DecisionsRedirect } =
  await import('../../client/pages/crm-decisions.js');

function Where(): ReactElement {
  const location = useLocation();
  return (
    <output data-testid='where'>{location.pathname + location.search}</output>
  );
}

const entry = (id: string, name: string, status = 'pending') => ({
  id,
  entity: 'leads',
  status,
  createdAt: '2026-10-03T05:00:00.000Z',
  lead: {
    id: `lead-${id}`,
    name,
    company: null,
    ownerId: 'rep',
    status: 'working',
  },
  ai: { result: { recommendation: 'follow', summary: `${name} 的建议` } },
});

// The suggestions waiting, as the decisions API counts them.
let decisions: unknown = {};
let plans: unknown[] = [];
// Whether the reader holds the suggestions' page grant.
let can = true;
// Whether the screen is wide enough to open a suggestion beside the list.
let wide = true;
// Whether there is a model to ask (the workspace's `assistant`).
let assistant = true;
// The in-app notification plugin's own items none, what the CRM knows of
// them nothing, and the suggestions waiting as the decisions API counts
// them.
const api = vi.fn((call: ApiCall): unknown => {
  const { path } = call;
  if (path === 'notificationInApp/unreadCount') return { data: { count: 0 } };
  if (path === 'notificationInApp/messages') return { data: [], meta: {} };
  if (path === 'notices') return { data: [] };
  if (path === 'decisions') return decisions;
  if (path === 'plans') return { data: plans, meta: { total: plans.length } };
  return undefined;
});
const asked = (path: string) =>
  api.mock.calls.filter(([call]) => call.path === path);

const matchMedia = Object.getOwnPropertyDescriptor(window, 'matchMedia');
beforeEach(() => {
  can = true;
  wide = true;
  assistant = true;
  api.mockClear();
  decisions = {
    data: [entry('e1', '周晓'), entry('e2', '林悦', 'accepted')],
    meta: { page: 1, pageSize: 100, total: 2, pending: 1 },
  };
  plans = [];
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    writable: true,
    value: (query: string) => ({
      matches: wide,
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }),
  });
});
afterEach(() => {
  if (matchMedia) Object.defineProperty(window, 'matchMedia', matchMedia);
  else Reflect.deleteProperty(window, 'matchMedia');
});

// The in-app notification plugin's inbox page in a started application
// (since template 2.0.0-beta.7), in Chinese, for 赵敏, who may update their
// own leads.
async function renderAt(path: string): Promise<void> {
  await renderCrm(
    <Routes>
      <Route
        path='/inbox'
        element={
          <>
            <InboxPage />
            <Where />
          </>
        }
      />
      <Route path='/crm/decisions' element={<DecisionsRedirect />} />
    </Routes>,
    {
      plugins: [notificationInApp({ inboxRoute: false, headerButton: false })],
      route: path,
      locale: 'zh-CN',
      // The plugin's page reads the application's own keys (its back link,
      // the list feedback) through the application namespace, which the
      // fixture renders the CRM's namespace in place of.
      strictTranslations: false,
      api,
      metadata: {
        assistant,
        users: [
          {
            id: 'rep',
            name: '赵敏',
            roles: [],
            disabled: false,
            canApprove: false,
          },
        ],
        permissions: {
          leads: { update: { fields: '*', all: false } },
        } as unknown as Metadata['permissions'],
      },
      grants: can
        ? [
            {
              resource: { type: 'page', id: 'crm-decisions' },
              actions: ['access'],
            },
          ]
        : [],
    },
  );
}

describe("The inbox's AI suggestions", () => {
  it('loads the suggestion list and opens a record only after selection', async () => {
    await renderAt('/inbox?view=todo');
    const item = await screen.findByText('周晓');
    expect(screen.queryByText('panel e1')).toBeNull();
    await userEvent.click(item);
    expect(await screen.findByText('panel e1')).toBeTruthy();
    // The CRM's tab over the list, named as the plugin's view (the CRM's
    // locale overrides), open, first, with the one waiting counted.
    const tabs = screen.getAllByRole('tab');
    expect(tabs.map((tab) => tab.textContent)).toEqual(['AI 建议1', '通知']);
    expect(tabs[0]).toHaveAttribute('aria-selected', 'true');
    // The handled ones under those waiting, without asking; no type filter
    // to pick, no mine/team switch, no keyboard hints.
    expect(await screen.findByText('林悦')).toBeTruthy();
    // Each says its kind by its menu icon, named on hover and to screen
    // readers, not by a tag.
    const kind = screen.getAllByTitle('线索')[0]!;
    expect(kind.querySelector('svg')).toBeTruthy();
    expect(kind.textContent).toBe('线索');
    expect(kind.querySelector('.sr-only')).toBeTruthy();
    expect(screen.queryByText('查看已处理的建议')).toBeNull();
    expect(screen.queryByRole('button', { name: '团队' })).toBeNull();
    expect(screen.getByTestId('where').textContent).toContain('decision=e1');
  });

  it('opens a handled one from the list and puts the pick in the address', async () => {
    await renderAt('/inbox?view=todo');
    await userEvent.click(await screen.findByText('林悦'));
    await waitFor(() =>
      expect(screen.getByTestId('where').textContent).toContain('decision=e2'),
    );
    expect(screen.getByText('panel e2')).toBeTruthy();
  });

  // The two tabs stand for the plugin's views: Notifications is All, named
  // in the address, with nothing picked; AI suggestions is To do.
  // A handled one steps back by its name alone; fading the whole card took
  // its time and tags below a readable contrast.
  it('dims only the name of a handled one', async () => {
    await renderAt('/inbox?view=todo');
    const handled = await screen.findByText('林悦');
    expect(handled.className).toContain('text-muted-foreground');
    expect(handled.closest('button')!.className).not.toContain('opacity');
    const waiting = await screen.findByText('周晓');
    expect(waiting.className).not.toContain('text-muted-foreground');
  });

  it('switches between its tabs by the address', async () => {
    await renderAt('/inbox?view=todo');
    const item = await screen.findByText('周晓');
    expect(screen.queryByText('panel e1')).toBeNull();
    await userEvent.click(item);
    expect(await screen.findByText('panel e1')).toBeTruthy();
    await userEvent.click(screen.getByRole('tab', { name: /通知/u }));
    await waitFor(() =>
      expect(screen.getByTestId('where').textContent).toBe('/inbox?view=all'),
    );
    expect(screen.getByRole('tab', { name: /通知/u })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await userEvent.click(screen.getByRole('tab', { name: /AI 建议/u }));
    await waitFor(() =>
      expect(screen.getByTestId('where').textContent).toContain('view=todo'),
    );
  });

  it('opens on the AI suggestions without a view', async () => {
    await renderAt('/inbox');
    await waitFor(() =>
      expect(screen.getByTestId('where').textContent).toContain('view=todo'),
    );
    expect(screen.getByRole('tab', { name: /AI 建议/u })).toHaveAttribute(
      'aria-selected',
      'true',
    );
  });

  it('stays on a notification an address picks', async () => {
    await renderAt('/inbox?item=n1');
    expect(await screen.findByRole('tab', { name: /通知/u })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(screen.getByTestId('where').textContent).toBe('/inbox?item=n1');
  });

  it('opens nothing by itself on a narrow screen', async () => {
    wide = false;
    await renderAt('/inbox?view=todo');
    expect(await screen.findByText('周晓')).toBeTruthy();
    expect(screen.getByTestId('where').textContent).toBe('/inbox?view=todo');
  });

  // An approval's review handled says what became of it, as a lead's does:
  // here the applicant withdrew the approval, which voided the review.
  it("says an approval's review was withdrawn", async () => {
    decisions = {
      data: [
        entry('e1', '周晓'),
        {
          id: 'r1',
          entity: 'approvals',
          status: 'superseded',
          createdAt: '2026-10-03T05:00:00.000Z',
          approval: {
            id: 'ap-1',
            name: '源码交付条款',
            topic: 'contractTerms',
            status: 'withdrawn',
            ownerId: 'rep',
            opportunityId: 'opp-1',
            opportunity: '老板电器',
          },
          ai: {
            approvalOutcome: 'withdrawn',
            retiredById: 'rep',
            retiredAt: '2026-10-03T06:00:00.000Z',
            result: { recommendation: 'conditional', summary: '改为源码托管' },
          },
        },
      ],
      meta: { page: 1, pageSize: 100, total: 2, pending: 1 },
    };
    await renderAt('/inbox?view=todo&kind=crm-decisions');
    const item = (await screen.findByText('源码交付条款')).closest('button')!;
    expect(item.textContent).toContain('已撤回');
    expect(within(item).getByText(/建议有条件批准/u)).toBeTruthy();
  });

  it('shows what the AI suggested without a model to ask, as an external demo does', async () => {
    assistant = false;
    await renderAt('/inbox?view=todo');
    const item = await screen.findByText('周晓');
    expect(screen.queryByText('panel e1')).toBeNull();
    await userEvent.click(item);
    expect(await screen.findByText('panel e1')).toBeTruthy();
    expect(screen.getByRole('button', { name: /AI 建议/u })).toHaveAttribute(
      'aria-current',
      'true',
    );
    expect(await screen.findByText('林悦')).toBeTruthy();
  });

  it('is notifications alone without the page grant', async () => {
    can = false;
    await renderAt('/inbox?view=todo');
    expect(
      await screen.findByRole('button', { name: /全部标为已读/u }),
    ).toBeTruthy();
    expect(screen.queryByText('周晓')).toBeNull();
    // Notifications alone, so no tabs.
    expect(screen.queryByRole('tab')).toBeNull();
    // The suggestions are never asked for.
    expect(asked('decisions')).toEqual([]);
  });

  it('opens on the notifications without the page grant', async () => {
    can = false;
    await renderAt('/inbox');
    expect(
      await screen.findByRole('button', { name: /全部标为已读/u }),
    ).toBeTruthy();
    expect(screen.getByTestId('where').textContent).toBe('/inbox');
  });

  it("opens Waiting on me's old address in the inbox", async () => {
    await renderAt('/crm/decisions?entry=e2');
    await waitFor(() =>
      expect(screen.getByTestId('where').textContent).toBe(
        '/inbox?view=todo&kind=crm-decisions&decision=e2',
      ),
    );
    expect(await screen.findByText('panel e2')).toBeTruthy();
  });

  it("groups the notifications as the plugin does, today's then the earlier ones, after the suggestions", async () => {
    const { useCrmInboxRegistry } =
      await import('../../client/components/crm/inbox-decisions.js');
    function Categories(): ReactElement {
      const { registry } = useCrmInboxRegistry();
      return (
        <output aria-label='Categories'>
          {registry.categories.map((c) => c.id).join(' ')}
        </output>
      );
    }
    await renderCrm(<Categories />, {
      api,
      locale: 'zh-CN',
      grants: [
        {
          resource: { type: 'page', id: 'crm-decisions' },
          actions: ['access'],
        },
      ],
    });
    await waitFor(() =>
      expect(screen.getByLabelText('Categories').textContent).toContain(
        'crm-decisions',
      ),
    );
    expect(screen.getByLabelText('Categories').textContent).toBe(
      'crm-decisions today info',
    );
  });
});

// A plan an agent proposed is a category of To do beside the suggestions,
// for the reader who has any; its card is decided in the detail pane.
const plan = (status = 'pending') => ({
  id: 'p1',
  title: '新增展会线索周晓',
  summary: null,
  status,
  revision: 1,
  proposerUserId: 'rep',
  agentId: 'a1',
  agentName: 'AI',
  runId: 'r1',
  conversationId: 'c1',
  deciderUserId: status === 'pending' ? null : 'rep',
  decidedAt: status === 'pending' ? null : '2026-10-03T06:00:00.000Z',
  failure: null,
  expiresAt: '2099-01-01T00:00:00.000Z',
  createdAt: '2026-10-03T05:00:00.000Z',
  steps: [
    {
      id: 's1',
      position: 1,
      op: 'record.update',
      ref: null,
      params: {},
      check: {
        entity: 'leads',
        id: 'lead-1',
        name: '周晓',
        changes: [{ field: 'name', from: '周小', to: '周晓' }],
      },
      status: 'pending',
      result: null,
    },
  ],
  titles: {},
});

// The changes agents suggest in conversations are decided in their
// conversation and on the records they change, never in the inbox.
describe('The inbox and the changes suggested in conversations', () => {
  it('lists none of them, waiting or not', async () => {
    plans = [plan(), { ...plan('executed'), id: 'p2' }];
    await renderAt('/inbox?view=todo');
    const item = await screen.findByText('周晓');
    expect(screen.queryByText('panel e1')).toBeNull();
    await userEvent.click(item);
    expect(await screen.findByText('panel e1')).toBeTruthy();
    expect(screen.queryByText('新增展会线索周晓')).toBeNull();
    // Nor are they asked for.
    expect(asked('plans')).toEqual([]);
  });
});
