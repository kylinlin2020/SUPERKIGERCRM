import type { Expression, ExpressionBuilder, Row, SqlBool } from '@nocobase/db';
import { readEntry } from './ai-entries.js';
import { requireCapability, type Actor } from './authorization.js';
import { CrmError, toText, type Entity } from './schema.js';
import type { CrmService } from './service.js';
import { resolveTitles } from './titles.js';
import { doesTask } from './task-participants.js';
import { jsonTextLike } from './json-text.js';

// The CRM's agents as the Agents section of the menu shows them: the AI's
// work the system starts on its own, one agent per kind of record it works
// on. Each runs on triggers (a lead created, the daily check, a task done,
// a customer's reply…) that an administrator switches on and off here, the
// agent as a whole too; a person asking for a follow-up on a record is
// never switched off. Their runs are the `ai` entries of the records'
// history (ai-entries.ts), read with the reader's access.

export const AGENTS = ['leads', 'opportunities', 'approvals', 'tasks'] as const;
export type AgentName = (typeof AGENTS)[number];
// Every agent the page switches, the company signals' check too
// (company-signals.ts), which keeps its runs in a table of its own rather
// than as `ai` entries, so it is not among AGENTS, and the form capture,
// which has no runs, its "triggers" the forms it fills: off, as a whole or
// for a form, that form's New dialog opens on the form alone and its route
// refuses (captureOn).
export const SWITCHED_AGENTS = [...AGENTS, 'signals', 'capture'] as const;
export type SwitchedAgent = (typeof SWITCHED_AGENTS)[number];

// The triggers each agent runs on, in the order its page lists them.
export const AGENT_TRIGGERS: Record<SwitchedAgent, readonly string[]> = {
  leads: [
    'created',
    'daily',
    'taskDone',
    'customerReplied',
    'companyChanged',
    'merged',
  ],
  opportunities: [
    'opened',
    'daily',
    'taskDone',
    'approvalDecided',
    'customerReplied',
  ],
  approvals: ['submitted'],
  // Today's timed tasks, prepared on the morning of their day.
  tasks: ['daily'],
  // The watched companies, looked up on the web each morning.
  signals: ['daily'],
  // The forms it fills when a person asks, in their New dialogs.
  capture: ['leads', 'opportunities', 'companies'],
};

// The daily checks' signals (lead-signals.ts, deal-signals.ts) all fall
// under the agent's daily trigger.
const DAILY_SIGNALS = new Set([
  'uncontacted',
  'silent',
  'nurtureDue',
  'closeDue',
  'resumeDue',
  // The company's news worth acting on, which the deals' daily pass takes.
  'companySignal',
]);
export const switchOf = (trigger: string): string =>
  DAILY_SIGNALS.has(trigger) ? 'daily' : trigger;

export interface AgentSwitch {
  // Whether it runs on its own at all.
  enabled: boolean;
  triggers: Record<string, boolean>;
}
export type AgentSwitches = Record<SwitchedAgent, AgentSwitch>;

export const AGENT_SWITCHES = 'agents';
const ROW = AGENT_SWITCHES;

// The triggers off until an administrator switches them on: the daily
// passes, which go over every open record each morning (their scheduler
// tasks read as disabled meanwhile, CrmProvider).
const OFF_BY_DEFAULT = new Set(['daily']);

// The switches as stored: each agent's, and the assistant's (`assistant`,
// its `enabled` alone).
type StoredSwitches = Partial<Record<string, Partial<AgentSwitch>>>;
async function storedSwitches(service: CrmService): Promise<StoredSwitches> {
  const row = await service.database
    .query()
    .selectFrom('crmSettings')
    .select('value')
    .where('id', '=', ROW)
    .executeTakeFirst();
  return parseSwitches(row?.value);
}
export function parseSwitches(raw: unknown): StoredSwitches {
  return (
    typeof raw === 'string' ? JSON.parse(raw) : (raw ?? {})
  ) as StoredSwitches;
}
async function storeSwitches(
  service: CrmService,
  stored: StoredSwitches,
): Promise<void> {
  const value = JSON.stringify(stored);
  await service.database.transaction(async ({ query }) => {
    const existing = await query
      .selectFrom('crmSettings')
      .select('id')
      .where('id', '=', ROW)
      .executeTakeFirst();
    if (existing)
      await query
        .updateTable('crmSettings')
        .set({ value, updatedAt: new Date().toISOString() })
        .where('id', '=', ROW)
        .execute();
    else
      await query
        .insertInto('crmSettings')
        .values({ id: ROW, value, updatedAt: new Date().toISOString() })
        .execute();
  });
}

// Every agent on, and every trigger but the daily passes, unless an
// administrator switched it otherwise.
export async function agentSwitches(
  service: CrmService,
): Promise<AgentSwitches> {
  return switchesOf(await storedSwitches(service));
}
export function switchesOf(stored: StoredSwitches): AgentSwitches {
  return Object.fromEntries(
    SWITCHED_AGENTS.map((agent) => [
      agent,
      {
        enabled: stored[agent]?.enabled !== false,
        triggers: Object.fromEntries(
          AGENT_TRIGGERS[agent].map((trigger) => {
            const on = stored[agent]?.triggers?.[trigger];
            return [
              trigger,
              typeof on === 'boolean' ? on : !OFF_BY_DEFAULT.has(trigger),
            ];
          }),
        ),
      },
    ]),
  ) as AgentSwitches;
}

// Whether the agent runs on this trigger now: itself on, and the trigger.
export async function agentOn(
  service: CrmService,
  agent: SwitchedAgent,
  trigger: string,
): Promise<boolean> {
  const switches = (await agentSwitches(service))[agent];
  return switches.enabled && switches.triggers[switchOf(trigger)] !== false;
}

// Whether this form may be filled by the AI (the form capture,
// crm-agents/work-agents.ts): its switch on, and the form's. Off, its
// capture refuses (`captureOff`); the company look-up an agent asks for
// keeps its search's own answer.
export async function captureOn(
  service: CrmService,
  form: 'leads' | 'opportunities' | 'companies',
): Promise<boolean> {
  const capture = (await agentSwitches(service)).capture;
  return capture.enabled && capture.triggers[form] !== false;
}

// An administrator's change to one agent's switches; unknown triggers are
// refused.
export async function saveAgentSwitch(
  service: CrmService,
  actor: Actor,
  agent: string,
  input: Partial<AgentSwitch>,
): Promise<AgentSwitches> {
  await requireCapability(actor, 'manage', 'settings');
  if (!SWITCHED_AGENTS.includes(agent as SwitchedAgent))
    throw new CrmError('notFound', 404);
  const name = agent as SwitchedAgent;
  const current = await agentSwitches(service);
  const next: AgentSwitch = {
    enabled: current[name].enabled,
    triggers: { ...current[name].triggers },
  };
  if (input.enabled !== undefined) {
    if (typeof input.enabled !== 'boolean')
      throw new CrmError('invalidInput', 400, 'enabled');
    next.enabled = input.enabled;
  }
  for (const [trigger, on] of Object.entries(input.triggers ?? {})) {
    if (!AGENT_TRIGGERS[name].includes(trigger) || typeof on !== 'boolean')
      throw new CrmError('invalidInput', 400, 'triggers');
    next.triggers[trigger] = on;
  }
  // The assistant's switch, stored beside them, kept.
  await storeSwitches(service, {
    ...(await storedSwitches(service)),
    ...current,
    [name]: next,
  });
  return agentSwitches(service);
}

// The assistant's switch (an application change of 2026-12-02): on unless
// an administrator switched it off. Off, nobody talks to the assistant: the
// pages offer it nowhere (the metadata's `chat`), a new conversation is
// refused (crm-agents/assistant.ts), its tools run no command in one begun
// before, and no news wakes it. The work agents are apart: they run while
// there is a model to ask, whatever this says.
export async function assistantSwitchedOn(
  service: CrmService,
): Promise<boolean> {
  return (await storedSwitches(service)).assistant?.enabled !== false;
}

// Whether people may talk to the assistant now: a model to ask, and its
// switch on.
export async function chatEnabled(service: CrmService): Promise<boolean> {
  return (
    (await service.assistantEnabled()) && (await assistantSwitchedOn(service))
  );
}

// An administrator's change to the assistant's switch.
export async function saveAssistantSwitch(
  service: CrmService,
  actor: Actor,
  enabled: boolean,
): Promise<{ enabled: boolean }> {
  await requireCapability(actor, 'manage', 'settings');
  const stored = await storedSwitches(service);
  await storeSwitches(service, { ...stored, assistant: { enabled } });
  return { enabled: await assistantSwitchedOn(service) };
}

const DAY = 86_400_000;
// Whose runs on a record the reader sees: an approval's review its
// approver's alone, a task's preparation its owner's and participants'
// (they read with those people's access and mail); every other agent's
// anyone's who reads the record.
const readsRuns = (agent: AgentName, record: Row, actor: Actor): boolean =>
  agent === 'approvals'
    ? record.approverId === actor.id
    : agent === 'tasks'
      ? doesTask(record, actor.id)
      : true;
const STATUSES = ['running', 'pending', 'accepted', 'dismissed', 'failed'];

// The records whose runs a reader sees, as readsRuns says, narrowed as a
// list narrows them.
const runsReadable = (agent: AgentName, actor: Actor) =>
  agent === 'approvals'
    ? { approverId: actor.id }
    : agent === 'tasks'
      ? { involvedId: actor.id }
      : {};

// An `ai` entry's JSON as the column keeps it: JSON text in a JSON string,
// its quotes escaped (`\"trigger\":\"created\"`, `_` standing for the
// backslash, as json-text.ts explains), or plain JSON; a key alone, or a
// key with its value.
const keyed = (key: string, value?: string): string[] =>
  value === undefined
    ? [`%"${key}":%`, `%_"${key}_":%`]
    : [`%"${key}":"${value}"%`, `%_"${key}_":_"${value}_"%`];

// The runs started the way the page names (triggerOf below): by a trigger
// (the daily one by any of its signals), revised in a sentence, or asked
// for (an approval's review on its submission). A name it does not know
// matches nothing.
async function startedBy(
  service: CrmService,
  agent: AgentName,
  trigger: string,
): Promise<(eb: ExpressionBuilder) => Expression<SqlBool>> {
  const like = (patterns: string[]) =>
    jsonTextLike(service.database.connection(), 'crmHistory', 'ai', patterns);
  const nothing = (eb: ExpressionBuilder) => eb('id', '=', '');
  if (!/^[A-Za-z]+$/u.test(trigger)) return nothing;
  const anyTrigger = await like(keyed('trigger'));
  const instruction = await like(keyed('instruction'));
  const unprompted = (eb: ExpressionBuilder) =>
    eb.and([eb.not(anyTrigger(eb)), eb.not(instruction(eb))]);
  if (trigger === 'revised')
    return (eb) => eb.and([eb.not(anyTrigger(eb)), instruction(eb)]);
  const asked = agent === 'approvals' ? 'submitted' : 'asked';
  const named =
    trigger === 'daily'
      ? ['daily', ...DAILY_SIGNALS]
      : AGENT_TRIGGERS[agent].includes(trigger) || trigger === asked
        ? [trigger]
        : [];
  const by = named.length
    ? await like(named.flatMap((one) => keyed('trigger', one)))
    : null;
  if (trigger === asked)
    return (eb) => (by ? eb.or([by(eb), unprompted(eb)]) : unprompted(eb));
  return by ?? nothing;
}

// An agent's page: its switches, how its runs fared over the last 7 and 30
// days and over all of them (`all`, whose `pending` is what waits now), and
// all its runs newest first, a page at a time. Only the runs on records the
// reader may read; an approval's review only for its approver, who alone
// reads it (approval-review.ts), and a task's preparation only for its owner
// and participants (task-preparation.ts). Counted and paged by the database
// (the index of 202612020001_crm_history_agent_runs): the entries' cards are
// read only for the page shown.
export async function agentOverview(
  service: CrmService,
  actor: Actor,
  agent: string,
  options: {
    page?: number;
    pageSize?: number;
    trigger?: string;
    status?: string;
  },
): Promise<Row> {
  if (!AGENTS.includes(agent as AgentName)) throw new CrmError('notFound', 404);
  const name = agent as AgentName;
  const entity: Entity = name;
  const now = Date.now();
  const query = service.database.query();
  const readable = await service.readableIds(
    actor,
    entity,
    runsReadable(name, actor),
  );
  const runsOf = () =>
    query
      .selectFrom('crmHistory')
      .where('entity', '=', entity)
      .where('action', '=', 'ai')
      .where((eb) => eb('recordId', 'in', readable(eb)));
  // Those still marked running: under way, or lapsed, which readEntry
  // reads as failed. Few: a run lapses within a day.
  const lapsed = (
    await runsOf()
      .select(['id', 'recordId', 'createdAt', 'aiStatus', 'ai'])
      .where('aiStatus', '=', 'running')
      .execute()
  )
    .map((row) => readEntry(row))
    .filter((entry) => entry.status === 'failed');
  const lapsedIds = lapsed.map((entry) => entry.id);
  // A card superseded unseen by a newer one was not a run of its own to
  // judge; an approval's review retired with what became of its approval
  // was (one at most an approval).
  const retired =
    name === 'approvals'
      ? (
          await runsOf()
            .select(['id', 'recordId', 'createdAt', 'aiStatus', 'ai'])
            .where('aiStatus', '=', 'superseded')
            .execute()
        )
          .map((row) => readEntry(row))
          .filter((entry) =>
            Boolean((entry.ai as { approvalOutcome?: string }).approvalOutcome),
          )
      : [];
  const retiredIds = retired.map((entry) => entry.id);
  const stats = async (days?: number): Promise<Row> => {
    const since = days ? new Date(now - days * DAY).toISOString() : '';
    let counted = runsOf().where('aiStatus', '!=', 'superseded');
    if (since) counted = counted.where('createdAt', '>=', since);
    const rows = await counted
      .select((eb) => ['aiStatus', eb.fn.countAll().as('n')])
      .groupBy('aiStatus')
      .execute();
    const counts: Record<string, number> = Object.fromEntries(
      [...STATUSES, 'retired'].map((s) => [s, 0]),
    );
    let runs = 0;
    for (const row of rows) {
      const n = Number(row.n ?? 0);
      runs += n;
      const key = toText(row.aiStatus);
      if (key in counts) counts[key] += n;
    }
    const within = (entry: { createdAt: string }) =>
      !days || Date.parse(entry.createdAt) >= now - days * DAY;
    const late = lapsed.filter(within).length;
    counts.running -= late;
    counts.failed += late;
    counts.retired = retired.filter(within).length;
    runs += counts.retired;
    const decided = counts.accepted + counts.dismissed;
    return {
      runs,
      ...counts,
      // Of those a person decided, the share accepted.
      acceptance: decided ? counts.accepted / decided : null,
    };
  };
  const triggerOf = (entry: ReturnType<typeof readEntry>): string =>
    entry.ai.trigger
      ? switchOf(entry.ai.trigger)
      : entry.ai.instruction
        ? 'revised'
        : name === 'approvals'
          ? 'submitted'
          : 'asked';
  const statusOf = (entry: ReturnType<typeof readEntry>): string =>
    entry.status === 'superseded' ? 'retired' : entry.status;
  const among = (eb: ExpressionBuilder, ids: string[]) =>
    ids.length ? eb('id', 'in', ids) : eb('id', '=', '');
  let listed = runsOf().where((eb) =>
    eb.or([eb('aiStatus', '!=', 'superseded'), among(eb, retiredIds)]),
  );
  const status = options.status;
  if (status === 'running')
    listed = listed
      .where('aiStatus', '=', 'running')
      .where((eb) => eb.not(among(eb, lapsedIds)));
  else if (status === 'failed')
    listed = listed.where((eb) =>
      eb.or([eb('aiStatus', '=', 'failed'), among(eb, lapsedIds)]),
    );
  else if (status === 'retired')
    listed = listed.where((eb) => among(eb, retiredIds));
  else if (status) listed = listed.where('aiStatus', '=', status);
  if (options.trigger) {
    const started = await startedBy(service, name, options.trigger);
    listed = listed.where((eb) => started(eb));
  }
  const total = Number(
    (
      await listed
        .select((eb) => [eb.fn.countAll().as('total')])
        .executeTakeFirst()
    )?.total ?? 0,
  );
  const page = Math.max(1, options.page ?? 1);
  const pageSize = Math.min(100, Math.max(1, options.pageSize ?? 20));
  const shown = (
    await listed
      .selectAll()
      .orderBy('createdAt', 'desc')
      .orderBy('id', 'desc')
      .limit(pageSize)
      .offset((page - 1) * pageSize)
      .execute()
  ).map((row) => readEntry(row));
  // The records of the page shown, with what its rows need from them.
  const ids = [...new Set(shown.map((e) => e.recordId))];
  const records = new Map<string, Row>();
  if (ids.length) {
    const { data } = await service.list(actor, entity, {
      ids: ids.join(','),
      pageSize: 1000,
    });
    for (const record of data) records.set(toText(record.id), record);
  }
  const { titles } = await resolveTitles(
    service,
    actor,
    {},
    {
      [entity]: ids,
    },
  );
  const switches = (await agentSwitches(service))[name];
  return {
    agent: name,
    switches,
    triggers: AGENT_TRIGGERS[name],
    week: await stats(7),
    month: await stats(30),
    all: await stats(),
    total,
    page,
    pageSize,
    runs: shown.map((e) => {
      const record = records.get(e.recordId);
      const result = (e.ai.result ?? {}) as Row;
      return {
        id: e.id,
        recordId: e.recordId,
        name: titles[e.recordId] ?? toText(record?.name ?? ''),
        ownerId: record?.ownerId ?? null,
        createdAt: e.createdAt,
        trigger: triggerOf(e),
        status: statusOf(e),
        recommendation: result.recommendation ?? null,
        grade: result.grade ?? null,
        summary: result.summary ?? null,
      };
    }),
  };
}

// How many runs each agent has under way on the records the reader may read
// (an approval's review only for its approver), for the menu: a run waiting
// its turn or being worked on, until it lapses (ai-entries.ts).
export async function runningAgents(
  service: CrmService,
  actor: Actor,
): Promise<Record<AgentName, number>> {
  const rows = await service.database
    .query()
    .selectFrom('crmHistory')
    .selectAll()
    .where('action', '=', 'ai')
    .where('aiStatus', '=', 'running')
    .where('entity', 'in', [...AGENTS])
    .where('createdAt', '>=', new Date(Date.now() - 2 * DAY).toISOString())
    .execute();
  const result = Object.fromEntries(AGENTS.map((a) => [a, 0])) as Record<
    AgentName,
    number
  >;
  for (const agent of AGENTS) {
    const entries = rows
      .filter((row) => row.entity === agent)
      .map((row) => readEntry(row))
      .filter((entry) => entry.status === 'running');
    if (!entries.length) continue;
    const ids = [...new Set(entries.map((e) => e.recordId))];
    const { data } = await service.list(actor, agent, {
      ids: ids.join(','),
      pageSize: 1000,
    });
    const readable = new Map(data.map((r) => [toText(r.id), r]));
    result[agent] = entries.filter((e) => {
      const record = readable.get(e.recordId);
      return Boolean(record) && readsRuns(agent, record!, actor);
    }).length;
  }
  return result;
}
