import {
  agentOn,
  agentOverview,
  agentSwitches,
  assistantSwitchedOn,
  chatEnabled,
  saveAgentSwitch,
} from '../../../server/providers/crm/agents.js';
import { toText, entities } from '../../../server/providers/crm/schema.js';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { authenticationToken } from '@nocobase/app-plugin-authentication';
import { OnlineAgentConfigurator } from '@nocobase/app-plugin-agents/server/online-agent';
import { ServiceContainer } from '@nocobase/service-provider';
import { endOfDay } from '../../../server/providers/crm/zone-time.js';
import {
  conditions,
  type Actor,
} from '../../../server/providers/crm/authorization.js';
import { registerContextKinds } from '../../../server/providers/crm-agents/context.js';
import { defaultSettings } from '../../../server/providers/crm/schema.js';
import { crmConversationRules } from '../../../server/providers/crm-agents/rules.js';
import {
  ASSISTANT_SCOPE,
  assistantActor,
  configureAssistant,
} from '../../../server/providers/crm-agents/assistant.js';
import {
  namePlaceholderModel,
  placeholderModel,
} from '../../../server/providers/crm-agents/placeholder-model.js';
import { provisionSkills } from '../../../server/providers/crm-agents/library.js';
import {
  saveWorkAgent,
  WORK_AGENTS_SETTINGS,
  workAgentNames,
  workAgentSettings,
} from '../../../server/providers/crm-agents/work-agents.js';
import { followUpLead } from '../../../server/providers/crm/feedback.js';
import { LeadEvaluator } from '../../../server/providers/crm/lead-evaluation.js';
import { settingsGuidance } from '../../../server/providers/crm/guidance.js';
import { fakeModel } from '../../setup/model-fake.js';
import {
  latestPreparation,
  scanTaskPreparation,
  TaskPreparer,
} from '../../../server/providers/crm/task-preparation.js';
import {
  actor,
  checkLateFollowUp,
  database,
  fakeAgents,
  request,
  service,
  warn,
  startCrmServer,
} from '../../helpers/crm-server.js';

startCrmServer();

// The Agents section (agents.ts): an administrator switches an agent or one
// of its triggers off, an automatic start then does nothing while a person
// asking still does, and an agent's page lists its runs on the records the
// reader may read.
describe('agents', () => {
  it('switches agents and their triggers, for administrators only', async () => {
    // Nothing switched yet: every agent and trigger on but the daily passes.
    const stored = await database
      .query()
      .selectFrom('crmSettings')
      .select('value')
      .where('id', '=', 'agents')
      .executeTakeFirstOrThrow();
    await database
      .query()
      .deleteFrom('crmSettings')
      .where('id', '=', 'agents')
      .execute();
    const defaults = await agentSwitches(service);
    await database
      .query()
      .insertInto('crmSettings')
      .values({ id: 'agents', value: stored.value, updatedAt: new Date() })
      .execute();
    for (const agent of ['leads', 'opportunities', 'tasks', 'signals'] as const)
      expect(defaults[agent]).toMatchObject({
        enabled: true,
        triggers: { daily: false },
      });
    expect(defaults.leads.triggers.created).toBe(true);
    expect(defaults.approvals.triggers.submitted).toBe(true);
    expect(
      (
        await request('/aiAgents/leads/switches', 'rep', 'PUT', {
          triggers: { daily: false },
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await request('/aiAgents/leads/switches', 'admin', 'PUT', {
          triggers: { nonsense: false },
        })
      ).status,
    ).toBe(400);
    expect((await request('/aiAgents/robots', 'admin', 'GET')).status).toBe(
      400,
    );
    const saved = await request('/aiAgents/leads/switches', 'admin', 'PUT', {
      triggers: { taskDone: false },
    });
    expect(saved.status).toBe(200);
    expect(await agentOn(service, 'leads', 'taskDone')).toBe(false);
    expect(await agentOn(service, 'leads', 'created')).toBe(true);
    // The daily check's signals fall under its daily switch.
    expect(await agentOn(service, 'leads', 'uncontacted')).toBe(true);
    await saveAgentSwitch(service, actor('admin'), 'leads', { enabled: false });
    expect(await agentOn(service, 'leads', 'created')).toBe(false);
    // The metadata tells the forms, which then offer no follow-up.
    const meta = (await (await request('/workspace', 'rep')).json()).data as {
      agents: Record<string, { enabled: boolean }>;
    };
    expect(meta.agents.leads.enabled).toBe(false);
    expect(meta.agents.opportunities.enabled).toBe(true);
    // A follow-up something started on its own does not run; the evaluator
    // is never asked.
    const lead = await service.save(actor('rep'), 'leads', {
      name: 'Switched off',
      source: 'website',
    });
    const request_ = vi.fn();
    expect(
      await followUpLead(
        service,
        { request: request_ } as unknown as LeadEvaluator,
        actor('rep'),
        toText(lead.id),
        'customerReplied',
      ),
    ).toBe(false);
    expect(request_).not.toHaveBeenCalled();
    await saveAgentSwitch(service, actor('admin'), 'leads', {
      enabled: true,
      triggers: { taskDone: true },
    });
    expect(await agentOn(service, 'leads', 'taskDone')).toBe(true);
  });

  it("offers the assistant's conversations the models an administrator picks, the default first", async () => {
    const agents = fakeAgents as unknown as Record<string, unknown>;
    // The enabled services' chat models, as the gateway's catalog lists
    // them; a test may take one away.
    let services = [
      {
        name: 'deepseek',
        provider: 'deepseek',
        models: [{ value: 'deepseek-flash', kind: 'chat' }],
      },
      {
        name: 'ollama-cloud',
        provider: 'ollama',
        models: [
          { value: 'deepseek-v4.1-flash', kind: 'chat' },
          { value: 'glm-5.4', kind: 'chat' },
        ],
      },
    ];
    agents.models = {
      gateway: { catalog: () => Promise.resolve({ services }) },
    };
    type Setting = {
      models: string[];
      defaultModel: string | null;
      offered: string[];
    };
    const read = async (response: Response) =>
      ((await response.json()) as { data: Setting }).data;
    const offered = async () =>
      (
        (await (await request('/workspace', 'rep')).json()) as {
          data: { assistantModels: string[] };
        }
      ).data.assistantModels;
    const put = (body: unknown) =>
      request('/aiAgents/assistant/models', 'admin', 'PUT', body);
    try {
      expect((await request('/aiAgents/assistant/models')).status).toBe(401);
      expect((await request('/aiAgents/assistant/models', 'rep')).status).toBe(
        403,
      );
      expect(
        (
          await request('/aiAgents/assistant/models', 'rep', 'PUT', {
            models: [],
            defaultModel: null,
          })
        ).status,
      ).toBe(403);
      // None picked: every chat model, in the services' order.
      expect(
        await read(await request('/aiAgents/assistant/models', 'admin')),
      ).toEqual({
        models: [],
        defaultModel: null,
        offered: [
          'deepseek/deepseek-flash',
          'ollama-cloud/deepseek-v4.1-flash',
          'ollama-cloud/glm-5.4',
        ],
      });
      // A model no service offers, or a default outside those picked: refused.
      for (const [body, field] of [
        [{ models: ['nowhere/x'], defaultModel: null }, 'models'],
        [
          {
            models: ['ollama-cloud/glm-5.4'],
            defaultModel: 'deepseek/deepseek-flash',
          },
          'defaultModel',
        ],
      ] as const) {
        const refused = await put(body);
        expect(refused.status).toBe(400);
        expect(
          (
            (await refused.json()) as {
              error: { fieldViolations: { field: string }[] };
            }
          ).error.fieldViolations[0]?.field,
        ).toBe(field);
      }
      // Two picked, the second the default: offered first, the others out.
      const saved = await put({
        models: ['deepseek/deepseek-flash', 'ollama-cloud/glm-5.4'],
        defaultModel: 'ollama-cloud/glm-5.4',
      });
      expect(saved.status).toBe(200);
      expect(await read(saved)).toMatchObject({
        offered: ['ollama-cloud/glm-5.4', 'deepseek/deepseek-flash'],
      });
      expect(await offered()).toEqual([
        'ollama-cloud/glm-5.4',
        'deepseek/deepseek-flash',
      ]);
      // The default's service gone: the others picked, the default passed over.
      services = services.filter((item) => item.name !== 'ollama-cloud');
      expect(await offered()).toEqual(['deepseek/deepseek-flash']);
      // None picked offered any more: every model, so a conversation has one.
      await put({ models: ['deepseek/deepseek-flash'], defaultModel: null });
      services = [
        {
          name: 'qwen',
          provider: 'alibaba',
          models: [{ value: 'qwen-max', kind: 'chat' }],
        },
      ];
      expect(await offered()).toEqual(['qwen/qwen-max']);
    } finally {
      await put({ models: [], defaultModel: null }).catch(() => undefined);
      delete agents.models;
    }
  });

  it('keeps both work agents when their first settings are saved concurrently', async () => {
    const query = database.query();
    const previous = await query
      .selectFrom('crmSettings')
      .selectAll()
      .where('id', '=', WORK_AGENTS_SETTINGS)
      .executeTakeFirst();
    const clear = () =>
      query
        .deleteFrom('crmSettings')
        .where('id', '=', WORK_AGENTS_SETTINGS)
        .execute();
    onTestFinished(async () => {
      await clear();
      if (previous)
        await query.insertInto('crmSettings').values(previous).execute();
    });
    await clear();
    await Promise.all([
      saveWorkAgent(database, 'leads', {
        model: null,
        instructions: 'Lead guidance',
      }),
      saveWorkAgent(database, 'tasks', {
        model: null,
        instructions: 'Task guidance',
      }),
    ]);
    expect(await workAgentSettings(database)).toMatchObject({
      leads: { instructions: 'Lead guidance' },
      tasks: { instructions: 'Task guidance' },
    });
  });

  it("sets a work agent's skills from the library for whoever manages the settings, its method skill until changed", async () => {
    const agents = fakeAgents as unknown as Record<string, unknown>;
    agents.skills = {
      list: () =>
        Promise.resolve([
          {
            id: 's1',
            slug: 'lead-follow-up',
            name: 'lead-follow-up',
            description: 'Follow a lead up.',
          },
          {
            id: 's2',
            slug: 'house-style',
            name: 'house-style',
            description: 'How we write.',
          },
        ]),
    };
    type Setup = {
      skills: string[];
      defaultSkills: string[];
      library: { id: string }[];
    };
    const setupOf = async (response: Response) =>
      ((await response.json()) as { data: Setup }).data;
    const put = (body: unknown) =>
      request('/aiAgents/leads/setup', 'admin', 'PUT', body);
    try {
      expect((await request('/aiAgents/leads/setup')).status).toBe(401);
      expect((await request('/aiAgents/leads/setup', 'rep')).status).toBe(403);
      expect(
        (
          await request('/aiAgents/leads/setup', 'rep', 'PUT', {
            model: null,
            instructions: null,
            skills: [],
          })
        ).status,
      ).toBe(403);
      // Its method skill chosen, the library to choose from.
      const first = await setupOf(
        await request('/aiAgents/leads/setup', 'admin'),
      );
      expect(first.skills).toEqual(['s1']);
      expect(first.defaultSkills).toEqual(['s1']);
      expect(first.library.map((skill) => skill.id)).toEqual(['s1', 's2']);
      // A skill the library lacks is refused.
      const unknown = await put({
        model: null,
        instructions: null,
        skills: ['gone'],
      });
      expect(unknown.status).toBe(400);
      // Another beside it, in the order given; then none at all.
      expect(
        (
          await setupOf(
            await put({
              model: null,
              instructions: null,
              skills: ['s2', 's1'],
            }),
          )
        ).skills,
      ).toEqual(['s2', 's1']);
      expect(
        (await workAgentNames(fakeAgents, database)).leads?.skills,
      ).toEqual([
        { id: 's2', name: 'house-style' },
        { id: 's1', name: 'lead-follow-up' },
      ]);
      expect(
        (
          await setupOf(
            await put({ model: null, instructions: null, skills: [] }),
          )
        ).skills,
      ).toEqual([]);
      // Left out, the skills are kept; its method skill alone is the default
      // again.
      expect(
        (await setupOf(await put({ model: null, instructions: null }))).skills,
      ).toEqual([]);
      expect(
        (
          await setupOf(
            await put({ model: null, instructions: null, skills: ['s1'] }),
          )
        ).skills,
      ).toEqual(['s1']);
      expect(
        (await workAgentSettings(database)).leads?.skills ?? null,
      ).toBeNull();
    } finally {
      delete agents.skills;
      await put({ model: null, instructions: null, skills: null });
    }
  });

  it('sets up the form capture as a work agent of its own, by form-capture, with no switches', async () => {
    const agents = fakeAgents as unknown as Record<string, unknown>;
    agents.skills = {
      list: () =>
        Promise.resolve([
          {
            id: 'f1',
            slug: 'form-capture',
            name: 'form-capture',
            description: 'Fill a form.',
          },
          {
            id: 'l1',
            slug: 'lead-follow-up',
            name: 'lead-follow-up',
            description: 'Follow a lead up.',
          },
        ]),
    };
    try {
      expect((await request('/aiAgents/capture/setup', 'rep')).status).toBe(
        403,
      );
      const setup = (
        (await (await request('/aiAgents/capture/setup', 'admin')).json()) as {
          data: { skills: string[]; defaultSkills: string[] };
        }
      ).data;
      expect(setup.skills).toEqual(['f1']);
      expect(setup.defaultSkills).toEqual(['f1']);
      // No runs of its own: it fills a form when asked.
      expect((await request('/aiAgents/capture', 'admin')).status).toBe(400);
      // Its triggers the forms it fills, each on until switched off.
      expect((await agentSwitches(service)).capture).toEqual({
        enabled: true,
        triggers: { leads: true, opportunities: true, companies: true },
      });
      // Off for companies alone, a new company's capture is refused.
      expect(
        (
          await request('/aiAgents/capture/switches', 'admin', 'PUT', {
            triggers: { companies: false },
          })
        ).status,
      ).toBe(200);
      const formOff = await request('/companies/capture', 'rep', 'POST', {
        name: 'Acme',
      });
      expect(await formOff.json()).toMatchObject({
        error: { reason: 'CAPTURE_OFF' },
      });
      await request('/aiAgents/capture/switches', 'admin', 'PUT', {
        triggers: { companies: true },
      });
      // Switched off by whoever manages the settings, a capture is refused.
      expect(
        (
          await request('/aiAgents/capture/switches', 'rep', 'PUT', {
            enabled: false,
          })
        ).status,
      ).toBe(403);
      const off = await request('/aiAgents/capture/switches', 'admin', 'PUT', {
        enabled: false,
      });
      expect(off.status).toBe(200);
      expect(
        ((await off.json()) as { data: { capture: { enabled: boolean } } }).data
          .capture.enabled,
      ).toBe(false);
      const refused = await request('/companies/capture', 'rep', 'POST', {
        name: 'Acme',
      });
      expect(refused.status).toBe(400);
      expect(await refused.json()).toMatchObject({
        error: { reason: 'CAPTURE_OFF' },
      });
    } finally {
      delete agents.skills;
      await request('/aiAgents/capture/switches', 'admin', 'PUT', {
        enabled: true,
      });
    }
  });

  it('switches the assistant off and on for whoever manages the settings, the work agents apart', async () => {
    const aiCheck = service.aiCheck;
    // A model to ask, which the tests otherwise lack.
    service.aiCheck = () => Promise.resolve(true);
    try {
      expect(await assistantSwitchedOn(service)).toBe(true);
      expect(await chatEnabled(service)).toBe(true);
      expect(
        (await request('/aiAgents/assistant/switch', 'admin', 'PUT', {}))
          .status,
      ).toBe(400);
      for (const [who, status] of [
        [undefined, 401],
        ['rep', 403],
      ] as const)
        expect(
          (
            await request('/aiAgents/assistant/switch', who, 'PUT', {
              enabled: false,
            })
          ).status,
        ).toBe(status);
      expect(await assistantSwitchedOn(service)).toBe(true);
      const saved = await request(
        '/aiAgents/assistant/switch',
        'admin',
        'PUT',
        {
          enabled: false,
        },
      );
      expect(saved.status).toBe(200);
      expect((await saved.json()).data).toEqual({ enabled: false });
      expect(await chatEnabled(service)).toBe(false);
      // The pages read it: the AI still runs, the assistant is not offered.
      const meta = (await (await request('/workspace', 'rep')).json()).data as {
        assistant: boolean;
        chat: boolean;
        assistantSwitch: boolean;
      };
      expect(meta).toMatchObject({
        assistant: true,
        chat: false,
        assistantSwitch: false,
      });
      // A work agent's switch saved meanwhile keeps the assistant's; saved
      // as it was, so the task preparation's daily pass runs on as before.
      const daily = (await agentSwitches(service)).tasks.triggers.daily;
      await saveAgentSwitch(service, actor('admin'), 'tasks', {
        triggers: { daily },
      });
      expect(await assistantSwitchedOn(service)).toBe(false);
      expect(await agentOn(service, 'approvals', 'submitted')).toBe(true);
      await request('/aiAgents/assistant/switch', 'admin', 'PUT', {
        enabled: true,
      });
      expect(await chatEnabled(service)).toBe(true);
    } finally {
      service.aiCheck = aiCheck;
    }
  });

  it("lists an agent's runs on readable records, with how they fared", async () => {
    const lead = await service.save(actor('rep'), 'leads', {
      name: 'Agent run lead',
      source: 'website',
    });
    const entry = (
      id: string,
      status: string,
      ai: Record<string, unknown>,
      daysAgo = 0,
    ) =>
      database
        .query()
        .insertInto('crmHistory')
        .values({
          id,
          entity: 'leads',
          recordId: lead.id,
          actorId: 'rep',
          action: 'ai',
          changes: '{}',
          source: 'ai',
          aiStatus: status,
          ai: JSON.stringify({
            kind: 'evaluation',
            result: { recommendation: 'follow', grade: 'B', summary: 'Go' },
            ...ai,
          }),
          createdAt: new Date(Date.now() - daysAgo * 86_400_000).toISOString(),
        })
        .execute();
    // What the runs before this test left, so the counts below are exact.
    const start = (await agentOverview(service, actor('rep'), 'leads', {
      pageSize: 100,
    })) as Record<string, Record<string, number>>;
    await entry('agent-run-1', 'accepted', { trigger: 'silent' });
    await entry('agent-run-2', 'dismissed', {});
    const overview = await agentOverview(service, actor('rep'), 'leads', {});
    const runs = overview.runs as {
      id: string;
      trigger: string;
      status: string;
    }[];
    expect(runs.find((r) => r.id === 'agent-run-1')).toMatchObject({
      trigger: 'daily',
      status: 'accepted',
    });
    expect(runs.find((r) => r.id === 'agent-run-2')).toMatchObject({
      trigger: 'asked',
      status: 'dismissed',
    });
    expect((overview.week as { runs: number }).runs).toBe(start.week.runs + 2);
    const filtered = await agentOverview(service, actor('rep'), 'leads', {
      status: 'accepted',
    });
    expect(
      (filtered.runs as { status: string }[]).every(
        (r) => r.status === 'accepted',
      ),
    ).toBe(true);
    await expect(
      agentOverview(service, actor('outsider'), 'leads', {}),
    ).rejects.toMatchObject({ code: 'forbidden', status: 403 });
    // Counted over all of it too: a suggestion of half a year ago still
    // waits, a run queued two days ago and never started lapsed, one
    // revised in a sentence, and a card superseded unseen is no run.
    await entry('agent-run-old', 'pending', { trigger: 'created' }, 200);
    await entry('agent-run-lapsed', 'running', {}, 2);
    await entry('agent-run-revised', 'pending', { instruction: 'Shorter' });
    await entry('agent-run-superseded', 'superseded', {});
    const all = await agentOverview(service, actor('rep'), 'leads', {
      pageSize: 100,
    });
    const ids = (all.runs as { id: string }[]).map((r) => r.id);
    expect(ids).toContain('agent-run-old');
    expect(ids).not.toContain('agent-run-superseded');
    const figures = all as Record<string, Record<string, number>>;
    expect(figures.all.pending - figures.month.pending).toBe(1);
    expect(figures.all.runs - figures.month.runs).toBe(1);
    expect(
      (all.runs as { id: string; status: string; trigger: string }[]).find(
        (r) => r.id === 'agent-run-lapsed',
      ),
    ).toMatchObject({ status: 'failed', trigger: 'asked' });
    expect(figures.month.running).toBe(0);
    // The lapsed run is the one failure added.
    expect(figures.month.failed).toBe(start.month.failed + 1);
    // Filtered and paged by the database.
    const listed = async (filter: { trigger?: string; status?: string }) =>
      (
        (
          await agentOverview(service, actor('rep'), 'leads', {
            ...filter,
            pageSize: 100,
          })
        ).runs as { id: string }[]
      ).map((r) => r.id);
    expect(await listed({ trigger: 'daily' })).toContain('agent-run-1');
    expect(await listed({ trigger: 'daily' })).not.toContain('agent-run-2');
    expect(await listed({ trigger: 'created' })).toContain('agent-run-old');
    const revised = await listed({ trigger: 'revised' });
    expect(revised).toContain('agent-run-revised');
    expect(revised).not.toContain('agent-run-1');
    expect(revised).not.toContain('agent-run-2');
    const asked = await listed({ trigger: 'asked' });
    expect(asked).toEqual(
      expect.arrayContaining(['agent-run-2', 'agent-run-lapsed']),
    );
    expect(asked).not.toContain('agent-run-revised');
    expect(await listed({ trigger: 'nonsense' })).toEqual([]);
    expect(await listed({ status: 'failed' })).toContain('agent-run-lapsed');
    expect(await listed({ status: 'running' })).not.toContain(
      'agent-run-lapsed',
    );
    const second = await agentOverview(service, actor('rep'), 'leads', {
      page: 2,
      pageSize: 1,
    });
    expect(second.total).toBe(all.total);
    expect((second.runs as { id: string }[])[0]?.id).toBe(ids[1]);
  });

  it("counts a task's preparations for whoever does the task alone", async () => {
    const task = await service.save(actor('rep'), 'tasks', {
      name: 'Agent counted meeting',
      dueAt: '2026-12-03T02:00:00.000Z',
      internalParticipants: ['other'],
    });
    await database
      .query()
      .insertInto('crmHistory')
      .values({
        id: 'agent-prep-1',
        entity: 'tasks',
        recordId: task.id,
        actorId: 'rep',
        action: 'ai',
        changes: '{}',
        source: 'ai',
        aiStatus: 'pending',
        ai: JSON.stringify({ kind: 'preparation', trigger: 'daily' }),
        createdAt: new Date().toISOString(),
      })
      .execute();
    const seen = async (who: string) => {
      const overview = await agentOverview(service, actor(who), 'tasks', {
        pageSize: 100,
      });
      return (overview.runs as { id: string }[]).some(
        (run) => run.id === 'agent-prep-1',
      );
    };
    // Its owner and its participant; a manager who reads the task does not.
    expect(
      (await service.list(actor('manager'), 'tasks', { ids: task.id })).data,
    ).toHaveLength(1);
    expect(await seen('rep')).toBe(true);
    expect(await seen('other')).toBe(true);
    expect(await seen('manager')).toBe(false);
  });
});
describe('task preparation', () => {
  const preparation = {
    summary: 'Agree the date of the pilot.',
    brief: 'They asked for a quote last week and liked it.',
    people: [{ name: 'Lin Yue', note: 'Decision maker, cares about cost' }],
    company: 'Opened a plant in Suzhou (https://example.com/news)',
    questions: ['Who signs the order?'],
    bring: ['The quote'],
    risks: ['A competitor is cheaper'],
    agenda: ['Recap the quote', 'Agree the pilot date'],
  };
  it.each(['success', 'failure'] as const)(
    'ignores a late preparation %s after rerun',
    async (outcome) => {
      const company = await service.save(actor('rep'), 'companies', {
        name: 'Preparation rerun',
        ownerId: 'rep',
      });
      const task = await service.save(actor('rep'), 'tasks', {
        name: 'Pilot call',
        companyId: company.id,
        ownerId: 'rep',
        dueAt: new Date(Date.now() + 3600000).toISOString(),
      });
      await checkLateFollowUp(
        TaskPreparer,
        task.id,
        preparation,
        outcome,
        'rerun',
      );
    },
  );

  it("prepares a task for the people doing it alone, who write it into the task's description", async () => {
    const enabled = vi
      .spyOn(service, 'assistantEnabled')
      .mockResolvedValue(true);
    try {
      const container = new ServiceContainer();
      const { prompts } = fakeModel(container, preparation);
      const preparer = new TaskPreparer(service, container);
      const company = await service.save(actor('rep'), 'companies', {
        name: 'Prep Works',
        ownerId: 'rep',
      });
      const task = await service.save(actor('rep'), 'tasks', {
        name: 'Pilot call',
        description: 'My own notes.',
        companyId: company.id,
        ownerId: 'rep',
        dueAt: new Date(Date.now() + 3_600_000).toISOString(),
      });
      // Only the people doing it may ask.
      await expect(
        preparer.request(actor('manager'), task.id),
      ).rejects.toMatchObject({ code: 'forbidden' });
      await preparer.request(actor('rep'), task.id);
      await preparer.idle();
      const latest = await latestPreparation(service, actor('rep'), task.id);
      expect(latest).toMatchObject({
        status: 'pending',
        ai: { result: { summary: 'Agree the date of the pilot.' } },
      });
      // Prepared in one turn from the skill and the task; no web research,
      // so no news of the company.
      expect(prompts).toHaveLength(1);
      expect(prompts[0]).toContain('# Task preparation');
      expect(prompts[0]).toContain('Pilot call');
      expect(latest?.ai.result?.company).toBeNull();
      // The owner's alone: no one else reads it, as the latest or in the
      // task's history.
      expect(
        await latestPreparation(service, actor('manager'), task.id),
      ).toBeNull();
      const told = async (who: string) =>
        (await service.historyOf(actor(who), 'tasks', task.id)).data.some(
          (event) => event.action === 'ai',
        );
      expect(await told('rep')).toBe(true);
      expect(await told('manager')).toBe(false);
      // A participant reads it too, and may ask for one.
      await service.save(
        actor('rep'),
        'tasks',
        { internalParticipants: ['manager'] },
        task.id,
      );
      expect(
        await latestPreparation(service, actor('manager'), task.id),
      ).not.toBeNull();
      expect(await told('manager')).toBe(true);
      // A participant may ask for it again.
      const asked = await preparer.request(actor('manager'), task.id);
      await preparer.idle();
      const redone = await latestPreparation(service, actor('rep'), task.id);
      expect(redone!.id).toBe(asked!.id);
      // Written in: the points under To prepare, the questions under To
      // ask, the owner's own notes kept.
      expect(
        await preparer.decide(actor('rep'), task.id, redone!.id, 'accept'),
      ).toMatchObject({ status: 'accepted' });
      const description = toText(
        (await service.get(actor('rep'), 'tasks', task.id)).description,
      );
      expect(description).toContain('My own notes.');
      expect(description).toContain('- Agree the pilot date');
      expect(description).toContain('- The quote');
      expect(description).toContain('- Who signs the order?');
    } finally {
      enabled.mockRestore();
    }
  });

  it("prepares on the morning only today's timed tasks with a record, once", async () => {
    const company = await service.save(actor('rep'), 'companies', {
      name: 'Morning Works',
      ownerId: 'rep',
    });
    const { timeZone } = await service.settings();
    const now = new Date();
    const later = new Date(
      Math.min(
        now.getTime() + 60_000,
        endOfDay(now, timeZone).getTime() - 60_000,
      ),
    );
    const timed = await service.save(actor('rep'), 'tasks', {
      name: 'Timed call',
      companyId: company.id,
      ownerId: 'rep',
      dueAt: later.toISOString(),
    });
    const unlinked = await service.save(actor('rep'), 'tasks', {
      name: 'Unlinked call',
      ownerId: 'rep',
      dueAt: later.toISOString(),
    });
    const dateOnly = await service.save(actor('rep'), 'tasks', {
      name: 'Date-only call',
      companyId: company.id,
      ownerId: 'rep',
      dueAt: endOfDay(now, timeZone).toISOString(),
    });
    const asked: string[] = [];
    const preparer = {
      available: async () => true,
      request: async (by: Actor, taskId: string, trigger: unknown) => {
        expect(by.id).toBe('rep');
        expect(trigger).toBe('daily');
        asked.push(taskId);
        await database
          .query()
          .insertInto('crmHistory')
          .values({
            // A history id holds at most 36 characters.
            id: `prep-${taskId.slice(0, 8)}`,
            entity: 'tasks',
            recordId: taskId,
            actorId: by.id,
            action: 'ai',
            source: 'ai',
            aiStatus: 'pending',
            ai: JSON.stringify({ kind: 'evaluation', trigger }),
            changes: JSON.stringify({}),
            createdAt: new Date().toISOString(),
          })
          .execute();
        return { id: `prep-${taskId.slice(0, 8)}` };
      },
    } as unknown as TaskPreparer;
    await scanTaskPreparation(service, preparer, now, 1000);
    expect(asked).toContain(timed.id);
    expect(asked).not.toContain(unlinked.id);
    expect(asked).not.toContain(dateOnly.id);
    // Once: the next pass leaves a prepared task alone.
    asked.length = 0;
    await scanTaskPreparation(service, preparer, now, 1000);
    expect(asked).not.toContain(timed.id);
  });
});
describe("The assistant's conversations on the Agents plugin", () => {
  // What the CRM registers on the plugin's context kinds, by kind.
  const resolvers = (): Map<
    string,
    (
      conn: unknown,
      userId: string,
      ids: readonly string[],
    ) => Promise<ReadonlyMap<string, { title: string; url: string | null }>>
  > => {
    const found = new Map();
    registerContextKinds(
      {
        conversations: {
          contextKinds: {
            register: (kind: string, resolve: unknown) => {
              found.set(kind, resolve);
              return () => undefined;
            },
          },
        },
      } as never,
      service,
      '/main',
    );
    return found;
  };

  // What the person may read, as their last workspace load leaves it.
  const remember = async (userId: string): Promise<void> => {
    const reads: Record<string, never> = {};
    for (const entity of entities)
      reads[`${entity}.read`] = (await conditions(
        actor(userId),
        entity,
        'read',
      ).catch(() => null)) as never;
    service.rememberReads(userId, reads);
  };

  it('names in a message only the records the person may read', async () => {
    await remember('rep');
    await remember('outsider');
    const lead = await service.save(actor('rep'), 'leads', {
      name: 'Context lead',
    });
    const id = toText(lead.id);
    const leads = resolvers().get('leads')!;
    // Inside a transaction, as the plugin calls them when a message is saved.
    const within = <T>(run: (conn: unknown) => Promise<T>): Promise<T> =>
      database.transaction((conn) => run(conn));
    const mine = await within((conn) => leads(conn, 'rep', [id, 'missing']));
    expect([...mine.keys()]).toEqual([id]);
    expect(mine.get(id)).toMatchObject({
      title: 'Context lead',
      url: `/main/leads/${id}`,
    });
    // Someone who may not read it learns nothing of it.
    expect((await within((conn) => leads(conn, 'outsider', [id]))).size).toBe(
      0,
    );
  });

  it('names nothing without a recent snapshot of what the person may read', async () => {
    const lead = await service.save(actor('rep'), 'leads', {
      name: 'Unsnapshotted lead',
    });
    const leads = resolvers().get('leads')!;
    const seen = await database.transaction((conn) =>
      leads(conn, 'nobody-yet', [toText(lead.id)]),
    );
    expect(seen.size).toBe(0);
  });

  it('names an AI card for whoever reads its record, and for no one else', async () => {
    await remember('rep');
    await remember('outsider');
    const lead = await service.save(actor('rep'), 'leads', {
      name: 'Card lead',
    });
    const now = new Date().toISOString();
    await database
      .query()
      .insertInto('crmHistory')
      .values({
        id: 'card-1',
        entity: 'leads',
        recordId: toText(lead.id),
        actorId: 'rep',
        action: 'evaluation',
        source: 'ai',
        changes: JSON.stringify({}),
        createdAt: now,
      })
      .execute();
    const cards = resolvers().get('crm-evaluation')!;
    const within = <T>(run: (conn: unknown) => Promise<T>): Promise<T> =>
      database.transaction((conn) => run(conn));
    const seen = await within((conn) => cards(conn, 'rep', ['card-1']));
    expect(seen.get('card-1')).toMatchObject({
      title: 'AI follow-up: Card lead',
      url: `/main/leads/${toText(lead.id)}?focus=card-1`,
    });
    expect(
      (await within((conn) => cards(conn, 'outsider', ['card-1']))).size,
    ).toBe(0);
  });

  it('gives every conversation the business guidance and the time zone', async () => {
    const rules = crmConversationRules(() => ({
      ...defaultSettings,
      timeZone: 'Europe/Berlin',
      aiLanguage: 'en-US',
    }));
    const lines = await rules({} as never, {} as never);
    expect(lines.rules?.some((rule) => rule.includes('Europe/Berlin'))).toBe(
      true,
    );
    // The mail it writes is signed by the person it works for.
    const named = await rules({} as never, { ownerName: '赵敏' } as never);
    expect(named.rules?.[0]).toContain('You work for 赵敏');
    expect(lines.rules?.some((rule) => rule.includes('web search'))).toBe(true);
    // The guidance's headings each lead a section.
    expect(lines.sections?.length).toBeGreaterThan(1);
    expect(
      lines.sections?.every((section) => section[0]?.startsWith('#')),
    ).toBe(true);
  });

  it('works from the guidance an administrator wrote, and from the shipped one once it is cleared', async () => {
    try {
      const saved = await service.saveSettings(actor('admin'), {
        businessGuidance: '# Our rules\n- Quote list prices only',
      });
      expect(saved.businessGuidance).toBe(
        '# Our rules\n- Quote list prices only',
      );
      expect(settingsGuidance(saved)).toBe(
        '# Our rules\n- Quote list prices only',
      );
      const lines = await crmConversationRules(() => saved)(
        {} as never,
        {} as never,
      );
      expect(lines.sections).toEqual([
        ['# Our rules', '- Quote list prices only'],
      ]);
      // Only an administrator writes it, within a long text's length.
      await expect(
        service.saveSettings(actor('rep'), { businessGuidance: 'x' }),
      ).rejects.toBeInstanceOf(Error);
      await expect(
        service.saveSettings(actor('admin'), {
          businessGuidance: 'x'.repeat(30_001),
        }),
      ).rejects.toMatchObject({
        code: 'invalidInput',
        field: 'businessGuidance',
      });
      // Blank is the shipped guidance again.
      const cleared = await service.saveSettings(actor('admin'), {
        businessGuidance: '  ',
      });
      expect(cleared.businessGuidance).toBe('');
      // The template, in the AI language these tests run with.
      expect(settingsGuidance(cleared)).toMatch(
        /Company: \(fill in\)|公司名称：（请填写）/,
      );
      expect(settingsGuidance(cleared)).not.toContain('# Our rules');
    } finally {
      await service.saveSettings(actor('admin'), { businessGuidance: '' });
    }
  });

  it("gives the assistant's conversations the CRM's prompt, its tools and every chat model, in the services' order", async () => {
    const configurator = new OnlineAgentConfigurator();
    const resolvers: unknown[] = [];
    const container = new ServiceContainer();
    container.instance(authenticationToken, {
      addCredentialResolver: (resolver: unknown) => {
        resolvers.push(resolver);
        return () => undefined;
      },
    } as never);
    const fakeOnline = {
      onlineAgent: {
        configurator,
      },
      models: {
        gateway: {
          catalog: () =>
            Promise.resolve({
              services: [
                {
                  name: 'qwen',
                  title: 'Qwen',
                  provider: 'alibaba',
                  models: [
                    { value: 'max', kind: 'chat' },
                    { value: 'embed', kind: 'embedding' },
                  ],
                },
                {
                  name: 'deepseek',
                  title: 'DeepSeek',
                  provider: 'deepseek',
                  models: [{ value: 'flash', kind: 'chat' }],
                },
              ],
            }),
        },
      },
    } as never;
    configureAssistant(
      { container, publicBasePath: '/main' } as never,
      fakeOnline,
      service,
      () => ({ ...defaultSettings, timeZone: 'Asia/Shanghai' }),
    );
    expect(configurator.toolDefinition('crm')).toBeDefined();
    expect(configurator.toolDefinition('crm_skill')).toBeDefined();
    expect(resolvers).toHaveLength(1);
    const context = assistantActor(service, 'rep');
    const scope = await configurator.resolve(context, {
      scope: [ASSISTANT_SCOPE],
    });
    expect(scope).toMatchObject({
      agentId: 'online',
      tool: ['crm', 'crm_skill'],
      model: ['qwen/max', 'deepseek/flash'],
    });
    const prompt = scope.systemPrompt;
    // Who it works for, how it reaches the CRM, how changes are proposed,
    // and the time where the CRM works.
    expect(prompt).toContain('You work for rep:');
    expect(prompt).toContain('Find things with the `crm` tool');
    expect(prompt).toContain(
      "run `crm plan create` with the plan as the command's `body`",
    );
    expect(prompt).toContain('<crm-news>');
    expect(prompt).toContain('Asia/Shanghai');
    expect(prompt).not.toContain('--file /tmp/plan.json');
    // The CRM's explicit tools replace native defaults (including bash).
    // Reopening a saved conversation preserves its prompt and tool snapshot.
    expect(await configurator.resolve(context, {}, scope)).toEqual(scope);
  });

  it("names the work agents in the viewer's language, with the model each asks now", async () => {
    const names = await workAgentNames(
      {
        models: {
          gateway: {
            catalog: () =>
              Promise.resolve({
                services: [
                  {
                    name: 'qwen',
                    title: 'Qwen',
                    provider: 'alibaba',
                    models: [{ value: 'max', kind: 'chat' }],
                  },
                ],
              }),
          },
        },
      } as never,
      database,
    );
    expect(names.leads).toEqual({
      name: 'Lead follow-up',
      nameText: { key: 'crm.agentWork.names.leads', ns: 'crm' },
      description: null,
      descriptionText: { key: 'crm.agentWork.leads', ns: 'crm' },
      model: { modelService: 'qwen', model: 'max' },
      // Its method skill by name, the library holding none here.
      skills: [{ id: '', name: 'lead-follow-up' }],
    });
    expect(names.signals?.name).toBe('Company signals');
    // The form capture, which fills a new record's form, by its own skill.
    expect(names.capture).toMatchObject({
      name: 'Form capture',
      nameText: { key: 'crm.agentWork.names.capture', ns: 'crm' },
      skills: [{ id: '', name: 'form-capture' }],
    });
  });

  it("names the configured model on the assistant's conversations that name none, so they can be read", async () => {
    const query = database.query();
    const ids = ['no-model', 'with-model', 'other-chat', 'later'];
    await query.deleteFrom('agConversations').where('id', 'in', ids).execute();
    const native = JSON.stringify({ onlineAgent: { version: 1 } });
    const row = (
      id: string,
      metadata: string | null,
      model: string | null,
    ) => ({
      id,
      userId: 'rep',
      source: 'crm',
      agentId: '0',
      mode: null,
      modelService: model ? 'qwen' : null,
      model,
      metadata,
      createdAt: '2026-10-21T09:00:00.000Z',
    });
    await query
      .insertInto('agConversations')
      .values([
        row('no-model', native, null),
        row('with-model', native, 'max'),
        row('other-chat', null, null),
        row('later', native, null),
      ])
      .execute();
    const app = {
      config: {
        get: () => ({
          deepseek: { enabledModels: [{ value: 'deepseek-flash' }] },
        }),
      },
    } as unknown as Parameters<typeof namePlaceholderModel>[0];
    // The import names only the conversations it made.
    await namePlaceholderModel(app, query, ['no-model']);
    const read = async () =>
      Object.fromEntries(
        (
          await query
            .selectFrom('agConversations')
            .select(['id', 'modelService', 'model'])
            .where('id', 'in', ids)
            .execute()
        ).map((found) => [found.id, `${found.modelService}/${found.model}`]),
      );
    expect(await read()).toMatchObject({
      'no-model': 'deepseek/deepseek-flash',
      later: 'null/null',
    });
    // At start, every one of the assistant's that names none.
    await namePlaceholderModel(app, query);
    expect(await read()).toEqual({
      'no-model': 'deepseek/deepseek-flash',
      'with-model': 'qwen/max',
      'other-chat': 'null/null',
      later: 'deepseek/deepseek-flash',
    });
    await query.deleteFrom('agConversations').where('id', 'in', ids).execute();
    // With no service configured (the default), a fixed name, which no
    // service on the Models page has.
    expect(
      placeholderModel({
        config: { get: () => ({}) },
      } as unknown as Parameters<typeof placeholderModel>[0]),
    ).toEqual({ modelService: 'placeholder', model: 'placeholder' });
  });

  it('puts the method skills into the library once, keeping one a person added', async () => {
    const created: string[] = [];
    const fakeAgents = {
      skills: {
        // A person added a lead follow-up skill of their own already.
        list: () => Promise.resolve([{ id: 'mine', slug: 'lead-follow-up' }]),
        get: () => Promise.reject(new Error('not found')),
        create: (_by: null, input: { content: string }) => {
          created.push(/^name:\s*(\S+)$/mu.exec(input.content)?.[1] ?? '');
          return Promise.resolve({ id: `skill-${String(created.length)}` });
        },
      },
    } as never;
    await database
      .query()
      .deleteFrom('crmSettings')
      .where('id', '=', 'agents-skills-v1')
      .execute();
    const dir = resolve(process.cwd(), 'ai/skills');
    await provisionSkills(fakeAgents, database, dir, { warn });
    await provisionSkills(fakeAgents, database, dir, { warn });
    expect(created).toEqual([
      'opportunity-follow-up',
      'approval-review',
      'task-preparation',
      'company-signals',
      'form-capture',
    ]);
    const marker = await database
      .query()
      .selectFrom('crmSettings')
      .select('value')
      .where('id', '=', 'agents-skills-v1')
      .executeTakeFirst();
    expect(JSON.parse(toText(marker?.value)).skillIds['lead-follow-up']).toBe(
      'mine',
    );
  });

  it('adds the skills a start without their files missed, and never one already put there', async () => {
    const created: string[] = [];
    const fakeAgents = {
      skills: {
        list: () => Promise.resolve([]),
        get: () => Promise.reject(new Error('not found')),
        create: (_by: null, input: { content: string }) => {
          created.push(/^name:\s*(\S+)$/mu.exec(input.content)?.[1] ?? '');
          return Promise.resolve({ id: `skill-${String(created.length)}` });
        },
        attached: () => Promise.resolve([]),
        attach: (_target: unknown, ids: string[]) => Promise.resolve(ids),
      },
    } as never;
    await database
      .query()
      .deleteFrom('crmSettings')
      .where('id', '=', 'agents-skills-v1')
      .execute();
    // A deployment built without the files: nothing to add, but the marker
    // is written.
    const missing = vi.fn();
    await provisionSkills(
      fakeAgents,
      database,
      resolve(process.cwd(), 'no-such-dir'),
      { warn: missing },
    );
    expect(missing).toHaveBeenCalledWith(
      expect.objectContaining({ slug: 'lead-follow-up' }),
      expect.stringContaining('shipped CRM skill'),
    );
    expect(created).toEqual([]);
    // An administrator's deleted skill keeps its id in the marker.
    await database
      .query()
      .updateTable('crmSettings')
      .set({
        value: JSON.stringify({
          version: 1,
          skillIds: { 'lead-follow-up': 'deleted-one' },
        }),
      })
      .where('id', '=', 'agents-skills-v1')
      .execute();
    // The next start finds the files: the four never put there are added.
    const dir = resolve(process.cwd(), 'ai/skills');
    await provisionSkills(fakeAgents, database, dir, { warn });
    await provisionSkills(fakeAgents, database, dir, { warn });
    expect(created).toEqual([
      'opportunity-follow-up',
      'approval-review',
      'task-preparation',
      'company-signals',
      'form-capture',
    ]);
    const marker = await database
      .query()
      .selectFrom('crmSettings')
      .select('value')
      .where('id', '=', 'agents-skills-v1')
      .executeTakeFirst();
    expect(JSON.parse(toText(marker?.value))).toEqual({
      version: 1,
      skillIds: {
        'lead-follow-up': 'deleted-one',
        'opportunity-follow-up': 'skill-1',
        'approval-review': 'skill-2',
        'task-preparation': 'skill-3',
        'company-signals': 'skill-4',
        'form-capture': 'skill-5',
      },
    });
  });

  it("brings the skills nobody changed up to the shipped SKILL.md, and leaves a person's edits alone", async () => {
    const dir = resolve(process.cwd(), 'ai/skills');
    const shipped = (slug: string): Promise<string> =>
      readFile(resolve(dir, slug, 'SKILL.md'), 'utf8');
    const old = (slug: string): string => `---\nname: ${slug}\n---\nOld`;
    // In the library: lead follow-up and task preparation as an earlier
    // release put them; opportunity follow-up edited by a person; approval
    // review renamed; company signals already current.
    const library: Record<
      string,
      { slug: string; content: string; version: number; by: (string | null)[] }
    > = {
      lead: {
        slug: 'lead-follow-up',
        content: old('lead-follow-up'),
        version: 1,
        by: [null],
      },
      task: {
        slug: 'task-preparation',
        content: old('task-preparation'),
        version: 2,
        by: [null, null],
      },
      opp: {
        slug: 'opportunity-follow-up',
        content: old('opportunity-follow-up'),
        version: 2,
        by: [null, 'u1'],
      },
      approval: {
        slug: 'our-approvals',
        content: old('our-approvals'),
        version: 1,
        by: [null],
      },
      signals: {
        slug: 'company-signals',
        content: await shipped('company-signals'),
        version: 1,
        by: [null],
      },
    };
    const saved: string[] = [];
    const fakeAgents = {
      skills: {
        list: () => Promise.resolve([]),
        // Form capture, shipped later, is added as new.
        create: () => Promise.resolve({ id: 'added' }),
        get: (id: string) => {
          const skill = library[id];
          return skill
            ? Promise.resolve({ ...skill, id, files: [] })
            : Promise.reject(new Error('not found'));
        },
        versions: (id: string) =>
          Promise.resolve(
            (library[id]?.by ?? []).map((createdById, i) => ({
              version: i + 1,
              createdById,
            })),
          ),
        save: (
          id: string,
          by: string | null,
          input: {
            content: string;
            files: unknown[];
            expectedRevision: number;
          },
        ) => {
          const skill = library[id];
          expect(by).toBeNull();
          expect(input.expectedRevision).toBe(skill.version);
          skill.content = input.content;
          skill.version += 1;
          skill.by.push(null);
          saved.push(id);
          return Promise.resolve({ ...skill, id, files: [] });
        },
      },
    } as never;
    await database
      .query()
      .deleteFrom('crmSettings')
      .where('id', '=', 'agents-skills-v1')
      .execute();
    await database
      .query()
      .insertInto('crmSettings')
      .values({
        id: 'agents-skills-v1',
        value: JSON.stringify({
          version: 1,
          skillIds: {
            'lead-follow-up': 'lead',
            'task-preparation': 'task',
            'opportunity-follow-up': 'opp',
            'approval-review': 'approval',
            'company-signals': 'signals',
          },
        }),
        updatedAt: new Date(),
      })
      .execute();
    await provisionSkills(fakeAgents, database, dir, { warn });
    expect(saved).toEqual(['lead', 'task']);
    expect(library.lead.content).toBe(await shipped('lead-follow-up'));
    expect(library.task.content).toBe(await shipped('task-preparation'));
    expect(library.opp.content).toBe(old('opportunity-follow-up'));
    expect(library.approval.content).toBe(old('our-approvals'));
    // Current now, so the next start saves nothing.
    await provisionSkills(fakeAgents, database, dir, { warn });
    expect(saved).toEqual(['lead', 'task']);
  });
});
