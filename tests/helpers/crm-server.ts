// The CRM's server as its integration tests use it (tests/logic/crm/): the
// CRM service on a fresh database with its migrations, permission sets and
// users, its routes, and stand-ins for the plugins it calls (mail, agents,
// files, WhatsApp's Cloud API, the web search). Routes are signed in with
// the `x-test-user` header; tests/logic/crm/route-access.test.ts checks the
// same routes through the real application's sign-in instead.
import { createEphemeralDatabase } from '../setup/ephemeral-database.js';
import { loggingToken } from '@nocobase/app-server/logging';
import { randomUUID } from 'node:crypto';
import { saveAgentSwitch } from '../../server/providers/crm/agents.js';
import { toText } from '../../server/providers/crm/schema.js';
import {
  CompanySignals,
  companySignalsToken,
} from '../../server/providers/crm/company-signals.js';
import salesSetsSeed from '../../database/main/seeds/202610040001_crm_sales_permission_sets.js';
import { afterAll, beforeAll, expect, vi } from 'vitest';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { Readable } from 'node:stream';
import { driveManagerToken } from '@nocobase/app-server/drive';
import { type DatabaseManager } from '@nocobase/db';
import { type TestDatabase } from '@nocobase/app-testing/server';
import {
  createAppAuthorization,
  authorizationToken,
  type AppAuthorization,
} from '@nocobase/app-plugin-authorization/server';
import { authenticationToken } from '@nocobase/app-plugin-authentication';
import { createAppPaths } from '@nocobase/app-server/config';
import {
  ServiceContainer,
  type ServiceResolver,
} from '@nocobase/service-provider';
import { mailServiceToken } from '@nocobase/app-plugin-mail/server';
import { inAppNotificationStoreToken } from '@nocobase/app-plugin-notification-in-app/server';
import {
  MailTimeline,
  mailTimelineToken,
} from '../../server/providers/crm/mail-timeline.js';
import { Hono, type MiddlewareHandler } from 'hono';
import {
  registerCrmResources,
  provisionCrm,
  roleKey,
  type Actor,
} from '../../server/providers/crm/authorization.js';
import {
  CrmService,
  type CrmMessage,
} from '../../server/providers/crm/service.js';
import { crmToken } from '../../server/providers/crm/index.js';
import { releaseLead } from '../../server/providers/crm/lead-pool.js';
import { crmRoutes } from '../../server/routes/crm.js';
import { whatsappWebhookRoutes } from '../../server/routes/whatsapp.js';
import {
  WhatsAppService,
  whatsappToken,
} from '../../server/providers/crm/whatsapp/service.js';
import { secretsServiceToken } from '@nocobase/app-server/secrets';
import { serverFileRepositoryManagerToken } from '@nocobase/app-plugin-file/server';
import {
  agentsToken,
  type Agents,
  type CallerIdentity,
} from '@nocobase/app-plugin-agents/server/tokens';
import {
  CrmPlans,
  crmPlansToken,
  type PlanOutcome,
} from '../../server/providers/crm/plans/engine.js';
import { crmActionGate } from '../../server/providers/crm-agents/gate.js';
import { defaultSettings } from '../../server/providers/crm/schema.js';
import { LeadEvaluator } from '../../server/providers/crm/lead-evaluation.js';
import { ApprovalReviewer } from '../../server/providers/crm/approval-review.js';
import {
  OpportunityEvaluator,
  opportunityEvaluatorToken,
} from '../../server/providers/crm/opportunity-evaluation.js';
import { fakeModel } from '../setup/model-fake.js';
import { userManagementServiceToken } from '@nocobase/app-plugin-users/server/tokens';
import { MockLanguageModelV4 } from 'ai/test';
import type { WebSearcher } from '../../server/providers/crm/web-research.js';
import type { Application } from '@nocobase/app-server/application';
import { TaskPreparer } from '../../server/providers/crm/task-preparation.js';

export let testDatabase: TestDatabase | undefined;
export let database: DatabaseManager;
export let authorization: AppAuthorization;
// A plain collection grant as a permission set may store it, with the record
// access and fields each action keeps.
export const collectionGrant = (
  table: string,
  actions: Record<
    string,
    { fields?: '*' | readonly string[]; recordAccess?: readonly string[] }
  >,
) => ({
  resource: { type: 'database.collection', id: table },
  actions: Object.entries(actions).map(([action, policy]) => ({
    action,
    policy: { type: 'database', ...policy },
  })),
});
export let service: CrmService;
// The messages the tests' service sent, in order.
export const sentMessages: (CrmMessage & { at: number })[] = [];
// Those about one record, as [event, recipient, key], by when they were sent
// and, for those sent together, by event and recipient.
export const sentAbout = (recordId: unknown) =>
  sentMessages
    .filter((message) => message.recordId === toText(recordId))
    .sort(
      (a, b) =>
        a.at - b.at ||
        a.event.localeCompare(b.event) ||
        a.recipientId.localeCompare(b.recipientId),
    )
    .map((message) => [message.event, message.recipientId, message.key]);
// Users whose password the demo import set back through the users plugin.
export const passwordResets: string[] = [];
export let folder: string;
export let router: Hono;
export let signals: CompanySignals;
export let whatsapp: WhatsAppService;
// The plugins' stand-ins the routes resolve, for the demo import's tests.
export let appContainer: ServiceContainer;
export const warn = vi.fn();
export let webhooks: Hono;
// What the WhatsApp channel's fake fetched: a media file per id.
export const waMedia = new Map<string, string>();
// What the CRM sent to Meta (the fake Graph API below), and a refusal to
// answer the next send with: Meta's error code.
export const waSent: { url: string; body: unknown }[] = [];
let waRefuse: number | undefined;
// Meta refuses the next message the CRM sends with this error code.
export const refuseNextWhatsAppSend = (code: number): void => {
  waRefuse = code;
};
// What the faked web search answers, and how it was asked: its questions,
// and the work whose agent's model searched.
export const web = {
  on: true,
  answers: [] as { text: string; pages: Record<string, unknown>[] }[],
  calls: [] as { search: boolean }[],
  works: [] as string[],
};
// A model asked with the Agents plugin's web search, faked: each question
// takes the next answer `next` gives, its pages what the search returns
// (in their order, so they number from 1) and its text the model's answer;
// `fail` makes the search fail, to be retried. `asked` sees each question
// and whether it searches.
export type FakeAnswer = {
  text: string;
  pages: Record<string, unknown>[];
  fail?: boolean;
};
export function fakeSearcher(
  next: () => FakeAnswer,
  asked?: (question: string, search: boolean) => void,
): WebSearcher {
  let current: FakeAnswer = { text: '', pages: [] };
  const usage = {
    inputTokens: { total: 3000, noCache: 3000, cacheRead: 0, cacheWrite: 0 },
    outputTokens: { total: 300, text: 300, reasoning: 0 },
  };
  const model = new MockLanguageModelV4({
    doGenerate: (options) => {
      const searching = Boolean(options.tools?.length);
      if (!options.prompt.some((message) => message.role === 'tool')) {
        current = next();
        const user = options.prompt.findLast(
          (message) => message.role === 'user',
        );
        asked?.(
          Array.isArray(user?.content)
            ? user.content
                .map((part) => (part.type === 'text' ? part.text : ''))
                .join('')
            : '',
          searching,
        );
        if (searching)
          return Promise.resolve({
            content: [
              {
                type: 'tool-call' as const,
                toolCallId: 'c1',
                toolName: 'web_search',
                input: JSON.stringify({ query: 'q' }),
              },
            ],
            finishReason: { unified: 'tool-calls' as const, raw: 'tool_calls' },
            usage,
            warnings: [],
          });
      }
      return Promise.resolve({
        content: [{ type: 'text' as const, text: current.text }],
        finishReason: { unified: 'stop' as const, raw: 'stop' },
        usage,
        warnings: [],
      });
    },
  });
  return {
    service: 'deepseek',
    model: 'deepseek-flash',
    languageModel: () => Promise.resolve(model),
    search: (queries) =>
      current.fail
        ? Promise.reject(
            Object.assign(new Error('500 upstream'), {
              name: 'ModelError',
              code: 'network',
            }),
          )
        : Promise.resolve({
            results: queries.map((query) => ({
              query,
              status: 'success' as const,
              findings: current.text,
              sources: current.pages.map((page) => ({
                title: toText(page.title),
                url: toText(page.url),
              })),
            })),
          }),
  };
}
// The faked search the company signals ask: the next of `web.answers`.
export const webSearcher = (): WebSearcher =>
  fakeSearcher(
    () => web.answers.shift() ?? { text: '{"events":[]}', pages: [] },
    (_question, search) => web.calls.push({ search }),
  );
export let plans: CrmPlans;
export const planOutcomes: PlanOutcome[] = [];
// What reached a conversation as news (a plan's outcome, the AI's work).
export const delivered: {
  conversationId: string;
  news: Record<string, unknown>;
}[] = [];
export let fakeAgents: Agents;
// The Mail plugin as the mail timeline sees it: each user's connected
// mailboxes and the messages they hold, set by a test.
export type FakeMessage = {
  id: string;
  companyId: string;
  conversationId?: string;
  from: { address: string; name?: string };
  to: { address: string }[];
  cc?: { address: string }[];
  subject: string;
  receivedAt: string;
  draft?: boolean;
};
export const mailbox: {
  accounts: Record<string, string>;
  messages: FakeMessage[];
  // The accounts whose synchronization has completed, by user; absent, the
  // plugin reports none (as before it was asked).
  synced?: Record<string, string[]>;
} = {
  accounts: {},
  messages: [],
};
export const fakeMail = {
  has: (token: unknown) => token === mailServiceToken,
  resolve: (token: unknown) => {
    if (token !== mailServiceToken) throw new Error('not registered');
    return {
      listAccounts: async ({ actorId }: { actorId: string }) =>
        mailbox.accounts[actorId]
          ? [{ id: `mailbox-${actorId}`, address: mailbox.accounts[actorId] }]
          : [],
      listSyncRuns: async ({ actorId }: { actorId: string }) => {
        if (!mailbox.synced) throw new Error('not asked');
        return (mailbox.synced[actorId] ?? []).map((accountId) => ({
          accountId,
          status: 'completed',
        }));
      },
      listMessages: async ({ actorId }: { actorId: string }) => ({
        items: mailbox.messages
          .filter((m) => m.accountId === `mailbox-${actorId}`)
          .map((m) => ({ cc: [], bcc: [], read: true, ...m }))
          .sort((a, b) => b.receivedAt.localeCompare(a.receivedAt)),
      }),
    };
  },
} as unknown as ServiceResolver;
export let timeline: MailTimeline;
export const deletedMedia = vi.fn(async (_key: string) => undefined);
export const demoMail: {
  connected: {
    userId: string;
    address: string;
    password: string;
    provider: unknown;
  }[];
  removed: { userId: string; accountId: string }[];
} = { connected: [], removed: [] };
// The in-app notifications the demo's removal deletes, by item id.
export const deletedNotices: { id: string; userId: string }[] = [];
export const actor = (id: string): Actor => ({
  id,
  locale: 'en-US',
  scope: authorization.for({
    principal: { type: 'user', id },
    subjects: [{ type: 'authenticated', id: '*' }],
  }),
});
// Fixes the AI's language for the tests of one describe, whatever the tests
// before left it at, and puts it back after: the follow-ups write, quote
// and name things in it.
export const pinAiLanguage = (language: string): void => {
  let before: string;
  beforeAll(async () => {
    before = (await service.settings()).aiLanguage;
    await service.saveSettings(actor('admin'), { aiLanguage: language });
  });
  afterAll(async () => {
    await service.saveSettings(actor('admin'), { aiLanguage: before });
  });
};
async function setUp(): Promise<void> {
  folder = await mkdtemp(resolve(tmpdir(), 'crm-test-'));
  testDatabase = await createEphemeralDatabase();
  database = testDatabase.database;
  // The in-app notification plugin's items, as the demo's removal reads them.
  await database.builder().createCollection('notificationInAppItems', (c) => {
    c.string('id');
    c.primary('id');
    c.string('userId');
    c.string('deliveryId').nullable();
    c.string('notificationId');
    c.string('title').nullable();
    c.text('body').nullable();
    c.string('actionUrl').nullable();
    c.text('target').nullable();
    c.datetimeTz('readAt').nullable();
    c.datetimeTz('createdAt').nullable();
    c.datetimeTz('updatedAt').nullable();
    c.string('kind').nullable();
    c.string('category').nullable();
    c.string('sourceType').nullable();
    c.string('sourceId').nullable();
  });
  // The Agents plugin's conversations, as the search's answers write them.
  await database.builder().createCollection('agConversations', (c) => {
    c.string('id');
    c.primary('id');
    c.string('userId');
    c.string('source');
    // Its binding to the plugin's chat, and the model it answers with.
    c.string('agentId').nullable();
    c.string('mode').nullable();
    c.string('modelService').nullable();
    c.string('model').nullable();
    c.json('metadata').nullable();
    c.datetimeTz('createdAt').nullable();
  });
  await database.builder().createCollection('agConversationMessages', (c) => {
    c.string('id');
    c.primary('id');
    c.string('conversationId');
    c.integer('seq').nullable();
    // The notices a conversation shows (the AI's work told into it).
    c.string('role').nullable();
    c.json('content').nullable();
    c.json('workContext').nullable();
    c.json('metadata').nullable();
    c.datetimeTz('createdAt').nullable();
  });
  // The agents an earlier release of the Agents plugin kept, which the
  // CRM's work agents were.
  await database.builder().createCollection('agAgents', (c) => {
    c.string('id');
    c.primary('id');
    c.text('instructions').nullable();
    c.json('modelEntries').nullable();
    c.datetimeTz('archivedAt').nullable();
    c.datetimeTz('deletedAt').nullable();
  });
  await database.builder().createCollection('user', (c) => {
    c.string('id');
    c.primary('id');
    c.string('name');
    c.string('username');
    c.string('email');
    // The authentication plugin's company-level switch and deletion record,
    // both read by the CRM.
    c.datetimeTz('disabledAt').nullable();
    c.datetimeTz('deletedAt').nullable();
    c.datetimeTz('createdAt').nullable();
  });
  await database
    .query()
    .insertInto('user')
    .values(
      ['admin', 'manager', 'rep', 'other', 'outsider', 'restricted'].map(
        (id) => ({
          id,
          name: id,
          username: id,
          email: `${id}@example.test`,
        }),
      ),
    )
    .execute();
  const pluginRoot = resolve('node_modules/@nocobase/app-plugin-authorization');
  await database
    .createMigrator({
      sources: [
        {
          packageName: 'authorization',
          directory: resolve(pluginRoot, 'dist/database/migrations'),
        },
        // The knowledge base plugin's tables, which the application's own
        // migrations (the default space) read; the running application runs
        // them before its own.
        {
          packageName: 'knowledge',
          directory: resolve(
            'node_modules/@nocobase/app-plugin-knowledge/dist/database/migrations',
          ),
        },
        { packageName: 'crm', directory: resolve('database/main/migrations') },
      ],
    })
    .latest();
  authorization = createAppAuthorization({
    connection: database.connection(),
  });
  registerCrmResources(authorization);
  // The plugin's seed creates the root set on installation; the tests run
  // only the migrations, so the set is created here as the seed does. The
  // CRM's administrator is that set.
  await authorization.permissionSets.create({
    key: 'root',
    title: 'System administrator',
    grants: [],
  });
  // The sales sets come from the CRM's installation seed, then boot's
  // one-time changes run, as on a new installation.
  await runSalesSetsSeed();
  await provisionCrm(authorization, database);
  for (const [id, role] of [
    ['admin', 'system-administrator'],
    ['manager', 'sales-manager'],
    ['rep', 'sales-representative'],
    ['other', 'sales-representative'],
  ] as const)
    await authorization.permissionSets.assign({
      permissionSet: roleKey(role),
      subject: { type: 'user', id },
    });
  service = new CrmService(database, authorization);
  // What the CRM sends goes to the list below instead of the Notification
  // plugin (CrmProvider's deliver), each message once by its key.
  service.deliver = (message) => {
    if (sentMessages.some((sent) => sent.key === message.key))
      return Promise.resolve(false);
    sentMessages.push({ ...message, at: sentMessages.length });
    return Promise.resolve(true);
  };
  // The daily passes are off until an administrator switches them on; the
  // tests of those passes find them on.
  for (const agent of ['leads', 'opportunities', 'tasks', 'signals'] as const)
    await saveAgentSwitch(service, actor('admin'), agent, {
      triggers: { daily: true },
    });
  const container = new ServiceContainer();
  appContainer = container;
  container.instance(loggingToken, {
    getLogger: () => ({ warn }),
  } as unknown as ReturnType<typeof container.resolve<typeof loggingToken>>);
  const required = (): MiddlewareHandler => async (c, next) => {
    const id = c.req.header('x-test-user');
    if (!id) return c.json({ code: 'unauthorized' }, 401);
    // An agent's run acting for the user, configured with the actions the
    // header lists (as the Agents plugin's run credential carries it).
    const runActions = c.req.header('x-test-run-actions');
    // The credential of a command the assistant runs in a conversation.
    const assistant = c.req.header('x-test-assistant');
    c.set(
      'auth',
      assistant !== undefined
        ? {
            user: { id },
            credential: {
              type: 'crm-assistant',
              id: assistant,
              userId: id,
              scheme: 'crmAssistantToken',
              data: { conversationId: assistant },
            },
          }
        : runActions === undefined
          ? { user: { id } }
          : {
              user: { id },
              credential: {
                type: 'run',
                data: {
                  run: {
                    run: {
                      id: 'run-1',
                      actorUserId: id,
                      subjectKind: 'conversation',
                      subjectId: 'conversation-1',
                      threadScope: 'main',
                      parentRunId: null,
                    },
                  },
                  agent: {
                    id: 'agent-1',
                    name: 'AI',
                    actions: runActions.split(',').filter(Boolean),
                  },
                },
              },
            },
    );
    await next();
  };
  container.instance(authenticationToken, { required } as unknown as ReturnType<
    typeof container.resolve<typeof authenticationToken>
  >);
  container.instance(authorizationToken, authorization);
  container.instance(crmToken, service);
  container.instance(
    opportunityEvaluatorToken,
    new OpportunityEvaluator(service, container),
  );
  container.instance(driveManagerToken, {
    use: () => ({
      delete: deletedMedia,
      getStream: (key: string) =>
        Promise.resolve(Readable.from(Buffer.from(key))),
    }),
  } as unknown as ReturnType<
    typeof container.resolve<typeof driveManagerToken>
  >);
  // The Agents plugin as the CRM's routes use it: the gate, and where a
  // run's plan goes back to.
  const gate = crmActionGate(service);
  fakeAgents = {
    gate: { allowed: (identity: CallerIdentity) => gate.allowed(identity) },
    tx: { read: () => null, run: (fn: (tx: null) => unknown) => fn(null) },
    conversations: {
      homeOf: () => Promise.resolve({ id: 'conversation-1' }),
      deliver: (
        _tx: unknown,
        conversationId: string,
        news: Record<string, unknown>,
      ) => {
        delivered.push({ conversationId, news });
        return Promise.resolve(null);
      },
    },
  } as unknown as Agents;
  container.instance(agentsToken, fakeAgents);
  plans = new CrmPlans(service, {
    leads: () => undefined,
    opportunities: () => undefined,
    whatsapp: () => whatsapp,
  });
  plans.onDecided = (outcome) => {
    planOutcomes.push(outcome);
    return Promise.resolve();
  };
  container.instance(crmPlansToken, plans);
  timeline = new MailTimeline(service, fakeMail);
  container.instance(mailTimelineToken, timeline);
  // What the demo import needs from the users plugin: an account with a role.
  container.instance(userManagementServiceToken, {
    async create(input: {
      name: string;
      username: string;
      email: string;
      password: string;
      roleScopes: Record<string, string | readonly string[]>;
    }) {
      // The users plugin's rules, which the demo accounts must satisfy.
      if (input.password.length < 8)
        throw new Error('Password must be at least 8 characters');
      const roles = input.roleScopes.app;
      if (!Array.isArray(roles))
        throw new Error('Role scope "app" requires a multiple selection');
      const id = `demo-${input.username}`;
      await database
        .query()
        .insertInto('user')
        .values({
          id,
          name: input.name,
          username: input.username,
          email: input.email,
        })
        .execute();
      for (const permissionSet of roles)
        await authorization.permissionSets.assign({
          permissionSet,
          subject: { type: 'user', id },
        });
      return { id };
    },
    // A reused account gets the demo password back; the import relies on it.
    async resetPassword(userId: string, password: string) {
      if (password.length < 8)
        throw new Error('Password must be at least 8 characters');
      passwordResets.push(userId);
    },
    // A demo account disabled since is enabled again by the import.
    async enable(userId: string) {
      await database
        .query()
        .updateTable('user')
        .set({ disabledAt: null })
        .where('id', '=', userId)
        .execute();
      return { id: userId };
    },
    // A reused account gets its demo name back.
    async update(userId: string, input: { name?: string }) {
      if (input.name !== undefined)
        await database
          .query()
          .updateTable('user')
          .set({ name: input.name })
          .where('id', '=', userId)
          .execute();
      return { id: userId };
    },
  } as unknown as ReturnType<
    typeof container.resolve<typeof userManagementServiceToken>
  >);
  // The Mail plugin as the demo import sees it: mailboxes connected and
  // removed as the user they belong to.
  container.instance(mailServiceToken, {
    listAccounts: async () => [],
    listMessages: async () => ({ items: [] }),
    async connectAccount(
      context: { actorId: string },
      input: { address: string; password: string; provider: unknown },
    ) {
      demoMail.connected.push({ userId: context.actorId, ...input });
      return { id: `demo-mailbox-${context.actorId}` };
    },
    async removeAccount(context: { actorId: string }, accountId: string) {
      demoMail.removed.push({ userId: context.actorId, accountId });
      return undefined;
    },
  } as unknown as ReturnType<
    typeof container.resolve<typeof mailServiceToken>
  >);
  container.instance(inAppNotificationStoreToken, {
    async update(input: { id: string; userId: string; action: string }) {
      if (input.action === 'delete')
        deletedNotices.push({ id: input.id, userId: input.userId });
      return undefined;
    },
  } as unknown as ReturnType<
    typeof container.resolve<typeof inAppNotificationStoreToken>
  >);
  // The company signals with the web search faked: each question answers
  // the next of `web.answers`.
  signals = new CompanySignals(service, (work) => {
    web.works.push(work);
    return web.on ? webSearcher() : null;
  });
  container.instance(companySignalsToken, signals);
  // WhatsApp: credentials sealed by a stand-in for the secrets service, media
  // stored as CRM files, Meta's Cloud API faked for media.
  container.instance(secretsServiceToken, {
    ready: true,
    seal: (plain: string) => `sealed:${plain}`,
    open: (sealed: string) => sealed.replace(/^sealed:/, ''),
  } as unknown as ReturnType<
    typeof container.resolve<typeof secretsServiceToken>
  >);
  container.instance(serverFileRepositoryManagerToken, {
    repository: () => ({
      async uploadOne({ file }: { file: File }) {
        const id = randomUUID();
        const now = new Date().toISOString();
        await database
          .query()
          .insertInto('crmFiles')
          .values({
            id,
            disk: 'local',
            key: `wa/${id}`,
            filename: file.name,
            mimeType: file.type,
            size: file.size,
            createdAt: now,
            updatedAt: now,
          })
          .execute();
        return { record: { id } };
      },
    }),
  } as unknown as ReturnType<
    typeof container.resolve<typeof serverFileRepositoryManagerToken>
  >);
  whatsapp = new WhatsAppService(service, container);
  whatsapp.channelFactory = async () => {
    const { cloudApiChannel } =
      await import('../../server/providers/crm/whatsapp/channel.js');
    return cloudApiChannel({
      appSecret: 'app-secret',
      accessToken: 'token',
      fetch: (async (url: string, init?: RequestInit) => {
        if (init?.method === 'POST') {
          if (url.endsWith('/media')) {
            waSent.push({ url, body: 'file' });
            return new Response(JSON.stringify({ id: 'meta-media-1' }));
          }
          const body = JSON.parse(String(init.body)) as unknown;
          waSent.push({ url, body });
          if (waRefuse !== undefined) {
            const code = waRefuse;
            waRefuse = undefined;
            return new Response(JSON.stringify({ error: { code } }), {
              status: 400,
            });
          }
          return new Response(
            JSON.stringify({
              messages: [{ id: `wamid.sent-${String(waSent.length)}` }],
            }),
          );
        }
        const id = url.split('/').pop() ?? '';
        if (url.startsWith('https://media.test/'))
          return new Response(waMedia.get(id) ?? '', {
            headers: { 'content-type': 'image/jpeg' },
          });
        if (!waMedia.has(id)) return new Response('{}', { status: 404 });
        return new Response(
          JSON.stringify({
            url: `https://media.test/${id}`,
            mime_type: 'image/jpeg',
          }),
        );
      }) as unknown as typeof fetch,
    });
  };
  container.instance(whatsappToken, whatsapp);
  service.whatsappRecords = {
    converted: (query, leadId, contactId) =>
      whatsapp.leadConverted(query, leadId, contactId),
    merged: (query, keptId, otherId) =>
      whatsapp.leadsMerged(query, keptId, otherId),
    removed: (query, entity, id) => whatsapp.recordRemoved(query, entity, id),
  };
  service.whatsappFileReadable = (reader, messageId) =>
    whatsapp
      .mediaFile(reader, messageId)
      .then(() => true)
      .catch(() => false);
  webhooks = await whatsappWebhookRoutes.createRouter({
    container,
  } as unknown as Application);
  router = await crmRoutes.createRouter({
    container,
    publicBasePath: '/test',
    paths: createAppPaths({ rootDir: folder }),
  } as Application);
}
async function tearDown(): Promise<void> {
  await testDatabase?.destroy();
  if (folder) await rm(folder, { recursive: true, force: true });
}
// A user of the test's own with a CRM role, for a test that reads figures
// over everything a seller holds and so must not meet the records the
// other tests gave the shared users.
export async function addUser(
  id: string,
  role = 'sales-representative',
): Promise<void> {
  await database
    .query()
    .insertInto('user')
    .values({ id, name: id, username: id, email: `${id}@example.test` })
    .execute();
  await authorization.permissionSets.assign({
    permissionSet: roleKey(role),
    subject: { type: 'user', id },
  });
}
// Starts the CRM for the test file that calls it: its own database, users,
// permission sets and routes, closed when the file's tests end. Each file
// gets a fresh database, so no file depends on what another wrote.
export function startCrmServer(): void {
  beforeAll(setUp);
  afterAll(tearDown);
}
export const request = (
  path: string,
  user?: string,
  method = 'GET',
  body?: unknown,
): Promise<Response> =>
  router.request(path, {
    method,
    headers: {
      ...(user ? { 'x-test-user': user } : {}),
      'Content-Type': 'application/json',
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
// The CRM's installation seed for its sales permission sets, run against the
// test database as the seeder runs it: with the default connection's query
// adapter and nothing else it needs.
export async function runSalesSetsSeed(): Promise<void> {
  await salesSetsSeed.run({
    query: database.query(),
  } as unknown as Parameters<typeof salesSetsSeed.run>[0]);
}
// Retire the card during the model call, after runEntry checked its status.
export async function checkLateFollowUp(
  Evaluator:
    | typeof LeadEvaluator
    | typeof OpportunityEvaluator
    | typeof TaskPreparer
    | typeof ApprovalReviewer,
  recordId: string,
  verdict: unknown,
  outcome: 'success' | 'failure',
  action: 'rerun' | 'release',
) {
  const crm = new CrmService(database, authorization);
  vi.spyOn(crm, 'assistantEnabled').mockResolvedValue(true);
  const finished = vi.fn(async (_id: string) => undefined);
  crm.aiFinished = finished;
  const container = new ServiceContainer();
  const evaluator = new Evaluator(crm, container);
  evaluator.useJobs(async () => undefined);
  const owner = actor('rep');
  const signal = new AbortController().signal;
  const card = (id: string) =>
    database
      .query()
      .selectFrom('crmHistory')
      .select(['aiStatus', 'ai'])
      .where('id', '=', id)
      .executeTakeFirstOrThrow();
  const old = await evaluator.request(owner, recordId);
  let replacementId: string | undefined;
  const reply = vi
    .fn()
    .mockResolvedValue(verdict)
    .mockImplementationOnce(async () => {
      if (action === 'release') {
        await releaseLead(crm, owner, recordId, 'Wrong market');
      } else {
        replacementId = (await evaluator.request(owner, recordId))!.id;
      }
      if (outcome === 'failure') throw new Error('Model failed');
      return verdict;
    });
  fakeModel(container, reply);
  await evaluator.runEntry(old!.id, 'en-US', signal);
  const retired = await card(old!.id);
  expect(retired.aiStatus).toBe('superseded');
  expect(finished).not.toHaveBeenCalled();
  if (action === 'release') {
    expect(JSON.parse(toText(retired.ai))).toMatchObject({ pooled: true });
    return;
  }
  expect(replacementId).toBeDefined();
  await evaluator.runEntry(replacementId!, 'en-US', signal);
  expect((await card(replacementId!)).aiStatus).toBe('pending');
  expect(finished.mock.calls).toEqual([[replacementId]]);
}
// The model fixtures put a retired built-in value first. Keeping it would
// hide the configured option for the same field.
export function crmWithCustomOptions() {
  const crm = new CrmService(database, authorization);
  crm.aiCheck = async () => true;
  vi.spyOn(crm, 'settings').mockResolvedValue({
    ...defaultSettings,
    options: {
      ...defaultSettings.options,
      source: ['other', 'webinar'],
      industry: ['robotics'],
      employees: ['1-25'],
      currency: ['USD', 'CHF'],
      businessType: ['pilot'],
    },
  });
  return crm;
}
