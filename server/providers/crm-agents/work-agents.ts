import type { Agents } from '@nocobase/app-plugin-agents/server/tokens';
import type { Skill } from '@nocobase/app-plugin-agents/shared/skills';
import type { DatabaseManager } from '@nocobase/db';
import { upsertCrmSetting } from '../crm/upsert-setting.js';
import { BACKGROUND_INSTRUCTIONS } from './background.js';

// The CRM's work agents, one for each kind of work the AI does on its own,
// as the Agent work page's tabs are: lead follow-up, opportunity follow-up,
// approval review, task preparation and company research, and the form
// capture, which fills a new record's form for the person who asked. Each is how an
// administrator configures its work on that page: the model the work asks
// and the instructions that open each run's system prompt; its method skill
// is the library's (crm/ai-model.ts reads it). The work is one model call
// each, made by the CRM's code with the material it gathered, never a
// conversation, and nobody chats with them. The things people ask of the AI
// on a record go to the agent of that record's work: a lead's merge to the
// lead follow-up, a task's outcome write-up to the task preparation; a new
// lead's, opportunity's or company's form to the form capture (since
// 2026-12-03; the lead's and the deal's follow-ups and the company research
// filled them before), whose model a person waits on in the dialog.
//
// They are the CRM's own since the Agents plugin 1.0 (template 1.0.0-beta.74),
// which keeps no online agents: its agents are the coding tools runners
// report.

// Where their settings are kept, in `crmSettings`.
export const WORK_AGENTS_SETTINGS = 'ai-work-agents';

const WORKS = [
  'leads',
  'opportunities',
  'approvals',
  'tasks',
  'signals',
  'capture',
] as const;
export type Work = (typeof WORKS)[number];

export type ModelRef = { modelService: string; model: string };

export const WORK_AGENTS: Record<
  Work,
  { name: string; skill: string; task: string }
> = {
  leads: {
    name: 'Lead follow-up',
    skill: 'lead-follow-up',
    task: "following leads up, the lead's company looked up on the web first, and proposing how to merge duplicate leads",
  },
  opportunities: {
    name: 'Opportunity follow-up',
    skill: 'opportunity-follow-up',
    task: 'following opportunities up',
  },
  approvals: {
    name: 'Approval review',
    skill: 'approval-review',
    task: 'reviewing approval requests for their approvers',
  },
  tasks: {
    // Named for its first work, as the others are (Task assistant until
    // 2026-12-02, for both of its works, the name the usage page keeps for
    // its use until then); it also writes up a task's outcome.
    name: 'Task preparation',
    skill: 'task-preparation',
    task: 'preparing tasks for their owners and writing up what came of a task',
  },
  // Company research until 2026-12-03, when it also looked up a new
  // company's particulars and a lead's company before its follow-up: each
  // agent searches the web with its own model since, every model searching.
  signals: {
    name: 'Company signals',
    skill: 'company-signals',
    task: 'finding on the web what happened lately at the companies the team watches: funding, hiring, new executives, major news and risks',
  },
  // A new lead's, opportunity's or company's form filled from what a person
  // pasted or uploaded, or, a new company's, from what it finds on the web.
  capture: {
    name: 'Form capture',
    skill: 'form-capture',
    task: "filling a new record's form (a lead's, an opportunity's, a company's) from what a person pasted or uploaded, or from what it found searching the web for a new company, for that person to check and save",
  },
};

// A work's shipped instructions: what it does, then the rules every work
// keeps.
export function workInstructions(work: Work): string {
  const rules = BACKGROUND_INSTRUCTIONS.split('\n').slice(1).join('\n');
  return `You do one part of the CRM's work: ${WORK_AGENTS[work].task}. Nobody reads your answer as a chat: the CRM reads it and shows the result to the people who decide.\n${rules}`;
}

// What an administrator set for a work: its model (null: the default), its
// instructions (null: the shipped ones) and the skills of the library its
// runs follow, by id (null: its method skill, the one the CRM ships).
interface WorkAgentSetting {
  model: ModelRef | null;
  instructions: string | null;
  skills: string[] | null;
}

type Stored = {
  version: 1;
  works: Partial<Record<Work, WorkAgentSetting>>;
};

function parse(value: unknown): unknown {
  try {
    return typeof value === 'string' ? JSON.parse(value) : value;
  } catch {
    return null;
  }
}

function modelOf(value: unknown): ModelRef | null {
  const found = value as { modelService?: unknown; model?: unknown } | null;
  return typeof found?.modelService === 'string' &&
    found.modelService &&
    typeof found.model === 'string' &&
    found.model
    ? { modelService: found.modelService, model: found.model }
    : null;
}

function storedOf(value: unknown): Stored {
  const parsed = parse(value) as {
    works?: Record<string, unknown>;
  } | null;
  const works: Partial<Record<Work, WorkAgentSetting>> = {};
  for (const work of WORKS) {
    const entry = parsed?.works?.[work] as {
      model?: unknown;
      instructions?: unknown;
      skills?: unknown;
    } | null;
    if (!entry) continue;
    works[work] = {
      model: modelOf(entry.model),
      instructions:
        typeof entry.instructions === 'string' && entry.instructions.trim()
          ? entry.instructions
          : null,
      skills: Array.isArray(entry.skills)
        ? entry.skills.filter((id): id is string => typeof id === 'string')
        : null,
    };
  }
  return { version: 1, works };
}

async function readStored(database: DatabaseManager): Promise<Stored | null> {
  const row = await database
    .query()
    .selectFrom('crmSettings')
    .select('value')
    .where('id', '=', WORK_AGENTS_SETTINGS)
    .executeTakeFirst()
    .catch(() => undefined);
  return row ? storedOf(row.value) : null;
}

// What an administrator set for each work.
export async function workAgentSettings(
  database: DatabaseManager,
): Promise<Partial<Record<Work, WorkAgentSetting>>> {
  return (await readStored(database))?.works ?? {};
}

// Sets a work's model, instructions and skills; null for any goes back to
// the default, and skills left out stay as they were.
export async function saveWorkAgent(
  database: DatabaseManager,
  work: Work,
  setting: Omit<WorkAgentSetting, 'skills'> & { skills?: string[] | null },
): Promise<void> {
  const instructions = setting.instructions?.trim()
    ? setting.instructions.trim()
    : null;
  await upsertCrmSetting(database, WORK_AGENTS_SETTINGS, (current) => {
    const stored = storedOf(current);
    stored.works[work] = {
      model: setting.model,
      // The shipped text kept as such, so a later release's applies.
      instructions:
        instructions === workInstructions(work) ? null : instructions,
      skills:
        setting.skills === undefined
          ? (stored.works[work]?.skills ?? null)
          : setting.skills,
    };
    return stored;
  });
}

// Every chat model of the enabled services, in their order (no provider
// put first since 2026-12-03, when DeepSeek's services led).
export async function chatModels(
  agents: Agents,
): Promise<(ModelRef & { provider: string })[]> {
  const { services } = await agents.models.gateway.catalog('chat');
  return services.flatMap((service) =>
    service.models
      .filter((model) => model.kind === 'chat')
      .map((model) => ({
        modelService: service.name,
        model: model.value,
        provider: service.provider,
      })),
  );
}

// The model a work asks while nobody chose one: the first chat model of
// the enabled services (DeepSeek's fast one led until 2026-12-03, each
// agent now running on the model chosen on its page); null while no
// service offers a chat model.
function defaultModel(
  models: readonly (ModelRef & { provider: string })[],
): ModelRef | null {
  const first = models[0];
  return first
    ? { modelService: first.modelService, model: first.model }
    : null;
}

// The model a work asks and the instructions its runs open with: the one an
// administrator chose while an enabled service still offers it, else the
// default; null when there is no chat model at all.
export async function workAgentRun(
  agents: Agents,
  // Null where there is none (tests): the defaults.
  database: DatabaseManager | null,
  work: Work,
): Promise<{ model: ModelRef; instructions: string } | null> {
  const setting = database
    ? (await workAgentSettings(database))[work]
    : undefined;
  const models = await chatModels(agents);
  return resolveRun(work, setting, models);
}
function resolveRun(
  work: Work,
  setting: WorkAgentSetting | undefined,
  models: Awaited<ReturnType<typeof chatModels>>,
) {
  const chosen = setting?.model;
  const offered =
    chosen &&
    models.some(
      (model) =>
        model.modelService === chosen.modelService &&
        model.model === chosen.model,
    );
  const model = offered ? chosen : defaultModel(models);
  if (!model) return null;
  return {
    model,
    instructions: (setting?.instructions ?? workInstructions(work)).trim(),
  };
}

// The skills a work's runs follow, as the library has them: the ones an
// administrator chose, in their order, any deleted since left out; while
// they chose none, its method skill (`defaults`, empty when the library
// lacks it). `library` is every skill there, to choose from.
export async function workSkills(
  agents: Agents,
  database: DatabaseManager | null,
  work: Work,
  library?: readonly Skill[],
): Promise<{
  chosen: Skill[];
  defaults: string[];
  custom: boolean;
  library: readonly Skill[];
}> {
  const all = library ?? (await agents.skills.list());
  const setting = database
    ? (await workAgentSettings(database))[work]
    : undefined;
  return resolveSkills(work, setting, all);
}
function resolveSkills(
  work: Work,
  setting: WorkAgentSetting | undefined,
  all: readonly Skill[],
) {
  const defaults = all
    .filter((skill) => skill.slug === WORK_AGENTS[work].skill)
    .map((skill) => skill.id);
  const ids = setting?.skills ?? defaults;
  return {
    chosen: ids.flatMap((id) => all.filter((skill) => skill.id === id)),
    defaults,
    custom: Boolean(setting?.skills),
    library: all,
  };
}

// The work agents as the CRM names the one doing their work: the name and
// description as references the client translates (the English name is the
// usage page's source), the model each asks now and whether an
// administrator chose it, and its instructions.
interface WorkAgentName {
  name: string;
  nameText: { key: string; ns: string } | null;
  description: string | null;
  descriptionText: { key: string; ns: string } | null;
  model: ModelRef | null;
  // The skills its runs follow, by id and name.
  skills: { id: string; name: string }[];
}
export async function workAgentNames(
  agents: Agents | null,
  database: DatabaseManager,
  snapshot?: {
    settingsValue: unknown;
    models: Awaited<ReturnType<typeof chatModels>>;
  },
): Promise<Partial<Record<Work, WorkAgentName>>> {
  const settings = snapshot
    ? storedOf(snapshot.settingsValue).works
    : await workAgentSettings(database);
  const models =
    snapshot?.models ??
    (agents ? await chatModels(agents).catch(() => []) : []);
  const names: Partial<Record<Work, WorkAgentName>> = {};
  const library = agents
    ? await Promise.resolve()
        .then(() => agents.skills.list())
        .catch(() => [])
    : [];
  for (const work of WORKS) {
    const run = resolveRun(work, settings[work], models);
    const chosen = agents ? resolveSkills(work, settings[work], library) : null;
    // Unless others were chosen, its method skill, by name alone (no id)
    // where the library lacks it: the run reads the shipped file then
    // (ai-model.ts, readWorkSkills).
    const skills =
      chosen && (chosen.custom || chosen.chosen.length)
        ? chosen.chosen.map((skill) => ({ id: skill.id, name: skill.name }))
        : [{ id: '', name: WORK_AGENTS[work].skill }];
    names[work] = {
      name: WORK_AGENTS[work].name,
      nameText: { key: `crm.agentWork.names.${work}`, ns: 'crm' },
      description: null,
      descriptionText: { key: `crm.agentWork.${work}`, ns: 'crm' },
      model: run?.model ?? null,
      skills,
    };
  }
  return names;
}
