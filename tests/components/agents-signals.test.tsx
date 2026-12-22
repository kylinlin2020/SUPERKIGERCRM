import type { ApiCall } from '@nocobase/app-testing/client';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it, vi } from 'vitest';
import { crmText, renderCrm } from '../helpers/crm-client.js';

// The Agents page (client/pages/crm-agents.tsx): a card each at /agents
// (components/crm/agents-overview.tsx), each opening its agent's page; and
// the Company signals agent's page: its checks as its runs, the signals'
// seen, dismissed and new as its outcomes, and each check opening its
// company.
const { text: english } = await crmText();
const overview = {
  agent: 'signals',
  switches: { enabled: true, triggers: { daily: true } },
  triggers: ['daily'],
  week: {
    runs: 3,
    accepted: 1,
    dismissed: 1,
    pending: 2,
    failed: 0,
    acceptance: 0.5,
  },
  month: {
    runs: 3,
    accepted: 1,
    dismissed: 1,
    pending: 2,
    failed: 0,
    acceptance: 0.5,
  },
  all: {
    runs: 9,
    accepted: 3,
    dismissed: 1,
    pending: 5,
    failed: 0,
    acceptance: 0.75,
  },
  total: 1,
  page: 1,
  pageSize: 20,
  runs: [
    {
      id: 'k1',
      recordId: 'c1',
      name: 'Shanghai Electric',
      ownerId: 'rep',
      createdAt: new Date().toISOString(),
      trigger: 'daily',
      status: 'found',
      recommendation: null,
      grade: null,
      summary: 'Shanghai Electric names a new CIO.',
    },
  ],
};
// The assistant's card shows only while the AI can run (`assistant`); its
// switch is `chat`.
let assistantMeta: Record<string, unknown> = {};
// Whoever manages the settings, unless a test reads as someone else.
let settingsAccess = true;
// The skill library's id of each method skill the agents' pages link to.
let methodSkills: Record<string, string> = {};
// Only the skill library may be read, and only where a test grants it.
let canSkills = false;
// Its agent's setup (work-agent-setup.tsx): its own skill chosen, a second
// one in the library.
const setup = {
  model: null,
  effectiveModel: { modelService: 'deepseek', model: 'deepseek-v4.1-flash' },
  instructions: 'Check the company.',
  defaultInstructions: 'Check the company.',
  custom: false,
  skills: ['skill-1'],
  defaultSkills: ['skill-1'],
  library: [
    {
      id: 'skill-1',
      name: 'company-signals',
      description: 'Checks a company for news.',
    },
    { id: 'skill-2', name: 'house-style', description: 'How we write.' },
  ],
};
const skill = {
  id: 'skill-1',
  name: 'company-signals',
  description: 'Checks a company for news.',
  content:
    '---\nname: company-signals\ndescription: Checks a company for news.\n---\n\n# Company signals\n\nSearch the web.',
};
// A second page of the company checks, when a test has one.
let laterRuns: (typeof overview)['runs'] = [];
// The API as the page asks it: an agent's figures and runs, its setup, a
// skill, and every switch and save, which answer with what they were given.
const api = vi.fn((call: ApiCall): unknown => {
  const { method, path, query } = call;
  if (method === 'GET' && path === 'aiAgents/signals/setup')
    return { data: setup };
  if (method === 'GET' && path === 'agents/skills/skill-1')
    return { data: skill };
  if (method === 'GET' && path.startsWith('aiAgents/'))
    return query?.page === '2'
      ? { data: { ...overview, page: 2, runs: laterRuns } }
      : { data: overview };
  if (method === 'PUT') return { data: call.json };
  return undefined;
});

// The assistant's readiness and the chat panel are the Agents plugin's,
// which this page does not register: stand-ins for its hooks.
vi.mock(
  '../../client/components/crm/agent-chat/ask.js',
  async (importOriginal) => ({
    ...(await importOriginal<
      typeof import('../../client/components/crm/agent-chat/ask.js')
    >()),
    useAgentReadiness: () => ({ state: 'ready', agent: {} }),
    useAssistantName: () => 'Sales Expert',
    useAssistantDescription: () => 'Answers about the pipeline.',
    useChatModelChoices: () => [],
  }),
);
vi.mock('@nocobase/app-plugin-agents/client/chat', async (importOriginal) => ({
  ...(await importOriginal<
    typeof import('@nocobase/app-plugin-agents/client/chat')
  >()),
  useChatPanel: () => ({ openChat: vi.fn() }),
}));
// The runs under way come from the realtime channel, which is not started.
vi.mock('../../client/components/crm/waiting-count.js', () => ({
  useRunningAgents: () => ({}),
}));
// The trail the page gives the shell's header, which is not rendered.
const breadcrumb = vi.fn();
vi.mock('@nocobase/app-client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@nocobase/app-client')>()),
  usePageBreadcrumb: (levels: unknown) => breadcrumb(levels),
}));
const { default: AgentsPage } =
  await import('../../client/pages/crm-agents.js');

beforeEach(() => {
  assistantMeta = {};
  settingsAccess = true;
  methodSkills = {};
  canSkills = false;
  laterRuns = [];
  overview.total = 1;
  api.mockClear();
  breadcrumb.mockClear();
});

const renderAt = (route: string) =>
  renderCrm(<AgentsPage />, {
    route,
    api,
    metadata: {
      ...assistantMeta,
      settingsAccess,
      methodSkills,
      agents: { signals: { enabled: true, triggers: { daily: true } } },
      // Its agent, renamed by an administrator: the tab and the card follow.
      workAgentNames: {
        signals: {
          name: 'Market watch',
          nameText: null,
          model: { modelService: 'qwen', model: 'qwen3.8-flash' },
        },
      },
    },
    grants: canSkills
      ? [
          {
            resource: { type: 'settings', id: 'agents.skills' },
            actions: ['read'],
          },
        ]
      : [],
  });
// The calls of one method and path.
const calls = (method: string, path: string) =>
  api.mock.calls
    .map(([call]) => call)
    .filter((call) => call.method === method && call.path === path);
const hrefs = () =>
  [...document.querySelectorAll('a')].map((link) => link.getAttribute('href'));

it('shows the company signals as an agent: its checks, the signals read, and each check opening its company', async () => {
  // A reader of the page who manages no settings.
  settingsAccess = false;
  await renderAt('/agents/companies');
  // The model it asks (its name heads the page: the frame's heading, and
  // the header's trail, below).
  expect(await screen.findByText('Model: qwen · qwen3.8-flash')).toBeTruthy();
  // What it does and who decides, one paragraph under its name.
  expect(
    (await screen.findByText(/It changes nothing on the company/)).textContent,
  ).toMatch(new RegExp(`^${english('agentWork.signals').slice(0, 20)}`));
  expect(document.body.textContent).not.toContain('Run by');
  // Its settings show its triggers alone to a reader who manages no
  // settings; its skill by its name in the library, plain for a reader of
  // no skills.
  expect(screen.getByText('Settings')).toBeTruthy();
  expect(screen.queryByRole('combobox', { name: 'Model' })).toBeNull();
  expect(screen.getByText('company-signals').tagName).toBe('SPAN');
  expect(screen.getByText(/08:00 in the business time zone/)).toBeTruthy();
  // The signals' own names for the figures.
  for (const label of ['Checks', 'Signals found', 'Dismiss rate'])
    expect(screen.getByText(label)).toBeTruthy();
  // Worth acting on went, counting nearly what Signals found does.
  expect(screen.queryByText('Worth acting on')).toBeNull();
  expect(screen.getByText('50%')).toBeTruthy();
  // Over all of it too: the period's third choice, beside the status
  // filter's own All.
  fireEvent.click(screen.getAllByRole('button', { name: 'All' })[0]!);
  expect(await screen.findByText('75%')).toBeTruthy();
  // A check's outcomes to filter by, and the check opening its company.
  for (const label of ['Found news', 'Nothing new'])
    expect(screen.getAllByText(label).length).toBeGreaterThan(0);
  expect(
    screen.getByText('Shanghai Electric').closest('a')?.getAttribute('href'),
  ).toBe('/companies/c1');
  expect(screen.getByText('Shanghai Electric names a new CIO.')).toBeTruthy();
  expect(breadcrumb).toHaveBeenLastCalledWith([
    { label: 'Agents', to: '/agents' },
    { label: 'Market watch' },
  ]);
});

it('sets its model, skills and instructions in a card on its page, its own skill chosen until changed', async () => {
  await renderAt('/agents/companies');
  // On the page, no dialog; the description card leaves the model and
  // skills to it. One Settings card: its model, skills and instructions,
  // then its triggers.
  const settings = (await screen.findByText('Settings')).closest(
    '[data-slot="card"]',
  ) as HTMLElement;
  expect(
    await within(settings).findByRole('combobox', { name: 'Model' }),
  ).toBeTruthy();
  expect(within(settings).getByText('Runs automatically')).toBeTruthy();
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(screen.queryByText('Model: qwen · qwen3.8-flash')).toBeNull();
  // Its own skill chosen, as a chip in the skills' dropdown.
  const field = await screen.findByRole('combobox', { name: 'Skills' });
  const chips = () =>
    Array.from(
      document.querySelectorAll('[data-slot="combobox-chip"]'),
      (chip) => chip.textContent,
    );
  expect(chips()).toEqual(['company-signals']);
  expect(screen.getByLabelText('Instructions')).toHaveProperty(
    'value',
    'Check the company.',
  );
  const save = screen.getByRole('button', { name: 'Save' });
  expect(save).toHaveProperty('disabled', true);
  // The library to choose from, its own skill marked the default; a second
  // one chosen, then saved in the library's order.
  await userEvent.click(field);
  const other = await screen.findByRole('option', { name: /house-style/ });
  expect(
    screen.getByRole('option', { name: /company-signals/ }).textContent,
  ).toContain('Default');
  await userEvent.click(other);
  expect(chips()).toEqual(['company-signals', 'house-style']);
  expect(save).toHaveProperty('disabled', false);
  fireEvent.click(save);
  expect(await screen.findByText('Settings saved')).toBeTruthy();
  expect(calls('PUT', 'aiAgents/signals/setup').map((c) => c.json)).toEqual([
    { model: null, skills: ['skill-1', 'skill-2'], instructions: null },
  ]);
});

it('opens a chosen skill in the drawer from its chip, for a reader of the library who sets it up', async () => {
  canSkills = true;
  await renderAt('/agents/companies');
  await userEvent.click(
    await screen.findByRole('button', { name: 'company-signals' }),
  );
  expect(await screen.findByText('Search the web.')).toBeTruthy();
  expect(calls('GET', 'agents/skills/skill-1')).toHaveLength(1);
  // The dropdown stays closed.
  expect(screen.queryByRole('option')).toBeNull();
});

it('opens its skill in a drawer for a reader of the skill library', async () => {
  settingsAccess = false;
  canSkills = true;
  methodSkills = { 'company-signals': 'skill-1' };
  await renderAt('/agents/companies');
  fireEvent.click(
    await screen.findByRole('button', { name: 'company-signals' }),
  );
  // Its SKILL.md, its front matter left to the heading, and the way to the
  // Skills page, where it is edited.
  expect(await screen.findByText('Search the web.')).toBeTruthy();
  expect(screen.getByText('Checks a company for news.')).toBeTruthy();
  expect(document.body.textContent).not.toContain('name: company-signals');
  expect(
    screen.getByText('Open full page').closest('a')?.getAttribute('href'),
  ).toBe('/settings/skills/skill-1');
});

it("counts what waits now apart from a period's figures on a work agent's page", async () => {
  await renderAt('/agents/leads');
  // The period's figures name no waiting; the run list's Waiting carries
  // all of it, whichever period is chosen.
  const waiting = await screen.findAllByText('Waiting');
  expect(waiting).toHaveLength(1);
  // An arrow ahead of its heading leads back to the agents.
  expect(
    screen.getByRole('button', { name: 'Back' }).getAttribute('href'),
  ).toBe('/agents');
  expect(waiting[0]!.closest('button')?.textContent).toBe('Waiting5');
  fireEvent.click(screen.getByRole('button', { name: 'Last 30 days' }));
  expect(screen.getAllByText('Waiting')).toHaveLength(1);
});

it('reads the runs a page at a time, each after the last, with no end but the last run', async () => {
  overview.total = 21;
  laterRuns = [
    {
      ...overview.runs[0]!,
      id: 'k2',
      recordId: 'c2',
      name: 'Ningbo Port',
      summary: null as unknown as string,
    },
  ];
  await renderAt('/agents/companies');
  // Each run beside its record's kind.
  const first = (await screen.findByText('Shanghai Electric')).closest('li');
  expect(first?.querySelector('svg')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Load more' }));
  expect(await screen.findByText('Ningbo Port')).toBeTruthy();
  expect(api.mock.calls.at(-1)?.[0]).toMatchObject({
    method: 'GET',
    path: 'aiAgents/signals',
    query: { pageSize: '20', page: '2' },
  });
  expect(screen.getByText('Shanghai Electric')).toBeTruthy();
  // Every run read, nothing more to load.
  expect(screen.queryByRole('button', { name: 'Load more' })).toBeNull();
});

it('draws every agent as a card at /agents, each opening its page', async () => {
  await renderAt('/agents');
  expect(await screen.findByText('Form capture')).toBeTruthy();
  await waitFor(() =>
    expect(screen.getAllByTitle(/^Last run /u)).toHaveLength(5),
  );
  // The business guidance first, a button of the page's for whoever
  // manages the settings, then the banner's way to the model services, none
  // being set up here, then the agents' cards: the assistant's too.
  expect(hrefs()).toEqual([
    '/agents/guidance',
    '/settings/models',
    '/agents/assistant',
    '/agents/leads',
    '/agents/opportunities',
    '/agents/approvals',
    '/agents/tasks',
    '/agents/companies',
    // The form capture last, which no trigger starts: where it works in
    // place of figures, and no switch.
    '/agents/forms',
  ]);
  expect(
    screen.getByText('When creating leads, opportunities and companies'),
  ).toBeTruthy();
  // Its own switch, apart from its page's link: off, the new record
  // dialogs open on their form.
  const capture = screen.getByRole('switch', { name: 'Allow AI organise' });
  expect(capture.closest('a')).toBeNull();
  fireEvent.click(capture);
  await waitFor(() =>
    expect(calls('PUT', 'aiAgents/capture/switches').at(-1)?.json).toEqual({
      enabled: false,
    }),
  );
  // The renamed agent by its name, the others by their work's.
  expect(screen.getByText('Market watch')).toBeTruthy();
  expect(screen.getByText('Lead follow-up')).toBeTruthy();
  // The last 30 days, the signals' by their own names, and when it ran,
  // named on hover; nothing of what waits, which the inbox counts.
  expect(screen.getAllByText('Last 30 days')).toHaveLength(5);
  expect(screen.getByText('Signals found')).toBeTruthy();
  expect(screen.queryByText('Waiting')).toBeNull();
  // Each switched as a whole beside its tag, apart from its page's link.
  const switches = screen.getAllByRole('switch', { name: 'Runs on its own' });
  expect(switches).toHaveLength(5);
  expect(switches[0]!.closest('a')).toBeNull();
  fireEvent.click(switches[0]!);
  await waitFor(() =>
    expect(calls('PUT', 'aiAgents/leads/switches').at(-1)?.json).toEqual({
      enabled: false,
    }),
  );
  // The assistant too while the AI cannot run.
  expect(screen.getByText('Sales Expert')).toBeTruthy();
});

it("shows the form capture's page as its setup alone", async () => {
  await renderAt('/agents/forms');
  // What it does under its name (the shell's heading).
  expect(await screen.findByText(/^Fills a new lead's/u)).toBeTruthy();
  // Its method skill, and none of a work agent's triggers, figures or runs.
  expect(screen.getByText('form-capture')).toBeTruthy();
  expect(screen.queryByText('Last 30 days')).toBeNull();
  // The forms it fills, each switched where a work agent's triggers are.
  const company = await screen.findByRole('switch', { name: 'New company' });
  expect(screen.getByRole('switch', { name: 'New lead' })).toBeTruthy();
  expect(screen.getByRole('switch', { name: 'New opportunity' })).toBeTruthy();
  fireEvent.click(company);
  await waitFor(() =>
    expect(calls('PUT', 'aiAgents/capture/switches').at(-1)?.json).toEqual({
      triggers: { companies: false },
    }),
  );
  expect(calls('GET', 'aiAgents/capture')).toEqual([]);
});

it("opens the company work's tab from its former address", async () => {
  await renderAt('/agents/signals');
  expect(await screen.findByText('Settings')).toBeTruthy();
});

it('shows one banner over the cards while no model is set up, the cards as their switches say', async () => {
  assistantMeta = { assistant: false, chat: false, assistantSwitch: true };
  await renderAt('/agents');
  const card = within(
    (await screen.findByText('Sales Expert')).closest(
      '[data-slot="card"]',
    ) as HTMLElement,
  );
  // On as its switch says, the cards saying nothing of the model.
  expect(card.getByText('On')).toBeTruthy();
  expect(card.queryByText('Off')).toBeNull();
  expect(
    screen
      .getByRole('switch', { name: 'Allow conversations' })
      .getAttribute('aria-checked'),
  ).toBe('true');
  // One banner over every card says why, leading whoever manages the
  // settings to the model services.
  const banner = within(screen.getByRole('alert'));
  expect(banner.getByText('No AI model is set up yet')).toBeTruthy();
  expect(
    banner.getByRole('button', { name: 'Set up models' }).getAttribute('href'),
  ).toBe('/settings/models');
  expect(screen.getAllByText('No AI model is set up yet')).toHaveLength(1);
});

it('switches the assistant from its card, which names no model and starts no conversation', async () => {
  assistantMeta = { assistant: true, chat: false };
  const first = await renderAt('/agents');
  // Its card, on whose tag its state reads as the work agents' do.
  const card = async () =>
    within(
      (await screen.findByText('Sales Expert')).closest(
        '[data-slot="card"]',
      ) as HTMLElement,
    );
  expect((await card()).getByText('Off')).toBeTruthy();
  expect((await card()).queryByText('On')).toBeNull();
  const toggle = screen.getByRole('switch', { name: 'Allow conversations' });
  expect(toggle.getAttribute('aria-checked')).toBe('false');
  fireEvent.click(toggle);
  await waitFor(() =>
    expect(calls('PUT', 'aiAgents/assistant/switch').at(-1)?.json).toEqual({
      enabled: true,
    }),
  );
  first.unmount();
  assistantMeta = { assistant: true, chat: true };
  await renderAt('/agents');
  expect((await card()).getByText('On')).toBeTruthy();
  expect(
    screen
      .getByRole('switch', { name: 'Allow conversations' })
      .getAttribute('aria-checked'),
  ).toBe('true');
  // The card names no model and offers no conversation of its own.
  expect(screen.queryByText(/A new conversation asks/u)).toBeNull();
  expect(screen.queryByText('Start a conversation')).toBeNull();
});

it('keeps the business guidance to whoever manages the settings', async () => {
  // A reader who manages no settings sees no button for it, and its address
  // leads them to the cards.
  settingsAccess = false;
  await renderAt('/agents');
  expect(await screen.findByText('Form capture')).toBeTruthy();
  expect(hrefs()).not.toContain('/agents/guidance');
  expect(screen.queryByText('Business guidance')).toBeNull();
});
