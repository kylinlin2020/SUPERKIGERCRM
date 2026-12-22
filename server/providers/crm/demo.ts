import {
  LEAD_GENDERS,
  companies,
  companyDay,
  contactDay,
  deals,
  leadSpecs,
  provinceOf,
  phone,
  leadPlaces,
  leadTasks,
} from './demo-schedule.js';
import {
  populateDemoCustomFields,
  removeDemoCustomFields,
} from './demo-custom-fields.js';
import { populateDemoTrade } from './demo-trade.js';
import type { QueryAdapter, Row } from '@nocobase/db';
import { parameterIdentity } from '@nocobase/lifecycle';
import { randomUUID } from 'node:crypto';
import { LIFECYCLE_PARAMETER_SCOPE } from '../lifecycles.js';
import { eventKey } from './signal-reading.js';
import type { AppAuthorization } from '@nocobase/app-plugin-authorization/server';
import { convertLead } from './conversion.js';
import {
  CrmError,
  type CrmSettings,
  definitions,
  object,
  stages,
  toText,
} from './schema.js';
import { EVALUATION } from './ai-entries.js';
import { array, CrmService, type CrmMessage } from './service.js';
import {
  demoContent,
  type DemoCity,
  type DemoLanguage,
  type DemoSeat,
} from './demo-content/index.js';
import type { DemoMailTopic } from './demo-content/types.js';
import {
  DEMO_MAIL_ROW,
  buildDemoMail,
  setDemoMailLanguage,
  type DemoConversation,
  type DemoMailbox,
} from './demo-mail.js';
import {
  listUsers,
  requireCapability,
  roleKey,
  type Actor,
} from './authorization.js';
import {
  DEFAULT_TIME_ZONE,
  isEndOfDay,
  zoneOffsetMinutes,
  dayIn,
} from './zone-time.js';
import { demoGuidance } from './demo-content/guidance.js';
import {
  populateDemoWhatsApp,
  removeDemoWhatsApp,
  type DemoWhatsAppManifest,
} from './demo-whatsapp.js';
import type { WhatsAppService } from './whatsapp/service.js';

// The demo dataset: Loomstack, a fictional software company, selling its
// licences and services to fictional customers, with companies, contacts,
// leads, opportunities, tasks and approvals dated relative to the day it is
// imported. It follows the business guidance
// in server/providers/crm/guidance.ts. One generator (populateDemo) builds it
// for both of NocoBase's mechanisms: the sample data an installation started
// with sample data enabled gets once (demo-sample.ts), and the Demo Mode
// plugin's dataset on a dedicated demo deployment (demo-lifecycle.ts), which
// also clears and resets it. A manifest row in crm_settings records exactly
// which rows an import created, so a failed one takes back only those.

// The third round of leads, the lead pool's (pool-*.ts), from this index:
// kept out of the work the first two rounds share (the cadence's
// rotation), its story staged on its own (populateDemo).
const POOL_ROUND = 38;

// A demo person's LinkedIn profile, by their mailbox: the people are made
// up, so the address is one no real profile has (nococrm-demo-…), as their
// email is at a .example domain, and opens LinkedIn's "page not found".
export const demoProfile = (mailbox: string): string =>
  `https://www.linkedin.com/in/nococrm-demo-${mailbox.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;

// The leads that came in through prospecting, where a salesperson keeps the
// person's LinkedIn profile: met at an exhibition, found by outreach, or
// introduced by a partner.
const PROSPECTED = new Set(['exhibition', 'outbound', 'partner']);
// The open deal left to drift (populateDemo): WuXi AppTec's.
const DRIFTING_DEAL = 32;

export const DEMO_MARKER = 'demo-dataset-v1';

export const demoPassword = (username: string): string => `${username}123`;

export interface DemoAccount {
  readonly seat: DemoSeat;
  readonly username: string;
  readonly name: string;
  readonly role: 'sales-manager' | 'sales-representative';
}

// The people the dataset belongs to, each language its own. The
// administrator importing it sells too: a sales manager besides (granted for
// the import's lifetime unless already held), owning a share of the records
// beside the manager and the two sellers, and projects of their own at real
// companies, and deciding the sellers' and the manager's approvals, so
// signing in as the administrator shows every part of the CRM at work. The password is the username followed by 123
// (liming123): the users plugin wants eight characters, and the platform's
// own administrator is admin123.
const demoSeats: readonly (readonly [DemoSeat, DemoAccount['role']])[] = [
  ['manager', 'sales-manager'],
  ['secondManager', 'sales-manager'],
  ['firstSeller', 'sales-representative'],
  ['secondSeller', 'sales-representative'],
];

// The demo accounts of a language.
export const demoAccountsIn = (
  language: DemoLanguage,
): readonly DemoAccount[] =>
  demoSeats.map(([seat, role]) => ({
    seat,
    ...demoContent(language).accounts[seat],
    role,
  }));

export const demoAccounts: readonly DemoAccount[] = demoAccountsIn('zh-CN');

// How the import gets an account it needs: the users plugin in the running
// application, a stub in tests.
export interface DemoAccountCreator {
  create(input: {
    name: string;
    username: string;
    email: string;
    password: string;
    role: string;
  }): Promise<{ id: string }>;
  // An account that already exists is reused, and its password set back to
  // the demo one, so the password the settings page states always holds.
  resetPassword(id: string, password: string): Promise<void>;
  // And its name set back to the demo one, should it have been changed.
  rename(id: string, name: string): Promise<void>;
  // An account disabled since (the users plugin keeps a deleted account's
  // address, so a demo account is disabled rather than deleted) is enabled
  // again.
  enable(id: string): Promise<void>;
}

// How the import gets its demo mailboxes (demo-mail.ts): through the Mail
// plugin in the running application, a stub in tests, absent without the
// plugin, when the dataset comes without mail.
export interface DemoMailboxes {
  // The account's id, or nothing when the plugin refused it (an address
  // already connected to another user).
  connect(userId: string, mailbox: DemoMailbox): Promise<string | undefined>;
  remove(userId: string, accountId: string): Promise<void>;
}

// How the removal clears from everyone's inbox the in-app notifications
// about records that no longer exist, the demo's among them: through the
// in-app notification plugin's store in the running application, absent
// without the plugin.
export interface DemoInbox {
  removeOrphans(): Promise<void>;
  // Dates the in-app notifications the import has just sent, each found by
  // its message's key once the notification plugin has delivered it, to
  // when it happened, and marks it read then, or leaves it unread.
  backdate(
    entries: readonly { key: string; at: string; readAt: string | null }[],
  ): Promise<void>;
}

// How the import writes the importer's finished conversations with the
// assistant: through the Agents plugin in the running application, a stub in
// tests, absent without the plugin or before the assistant exists.
export interface DemoChats {
  // The conversation's id, or nothing when it could not be made.
  create(
    userId: string,
    chat: {
      title: string;
      messages: readonly {
        role: 'user' | 'assistant';
        text: string;
        at: string;
      }[];
      // The record the first question was asked from, as a question from
      // the dock on its page carries it: its kind, id, title and page.
      context?: { kind: string; id: string; title: string; path: string };
    },
  ): Promise<string | undefined>;
  remove(ids: readonly string[]): Promise<void>;
}

// The business settings a dataset is written for: its amounts are in yuan,
// its people work in Shanghai or in New York, the AI writes in its language
// and works from its fictional company's business guidance, with the
// reminders' days the settings have. The import sets only those still at
// their shipped default, so an administrator's own choice stands.
type DemoSetting =
  | 'currency'
  | 'timeZone'
  | 'aiLanguage'
  | 'businessGuidance'
  | 'leadPoolRecall'
  | 'documentProfile';
const demoSettings = (
  language: DemoLanguage,
  settings: CrmSettings,
): Pick<CrmSettings, DemoSetting> => ({
  currency: 'CNY',
  timeZone: language === 'zh-CN' ? 'Asia/Shanghai' : 'America/New_York',
  aiLanguage: language,
  // The daily recall is on: the dataset has leads it took back to the
  // pool and owners it warned (POOL_ROUND).
  leadPoolRecall: true,
  businessGuidance: demoGuidance(
    {
      uncontacted: settings.uncontactedDays,
      stale: settings.leadStaleDays,
      closing: settings.closeReminderDays,
    },
    language,
  ),
  // The seller's and its bank's details the sales documents print, in the
  // dataset's language as its other text is.
  documentProfile: demoContent(language).trade.documentProfile,
});

// How far the import this process runs has got, 0 to 100; none while no
// import runs here, so a claim this process holds is never taken for an
// abandoned one.
let importPercent: number | undefined;
const reached = (percent: number): void => {
  importPercent = percent;
};

// What an import wrote so far, for taking it back should it fail: its
// records, and the settings it changed with the values they had.
interface Claim {
  manifest?: Manifest;
  settings?: Partial<Pick<CrmSettings, DemoSetting>>;
}

export interface Manifest {
  version: number;
  // Absent on an import made before the dataset had a language: Chinese.
  language?: DemoLanguage;
  label: string;
  createdAt: string;
  businessDate: string;
  ownerId: string;
  // The importer was made a sales manager by the import, which removal
  // undoes; absent when they already were one.
  importerManager?: boolean;
  records: { entity: string; id: string; name: string }[];
  // The demo mailboxes the import connected, which removal disconnects;
  // absent on an import made before the dataset had mail.
  mailAccounts?: { userId: string; accountId: string }[];
  // The importer's conversations with the assistant, which removal deletes;
  // absent on an import made before the dataset had them.
  chats?: string[];
  // The demo's WhatsApp numbers and their customers, which removal deletes;
  // absent on an import made before the dataset had them.
  whatsapp?: DemoWhatsAppManifest;
  // The business settings the import set; absent on one made before it set
  // any.
  settings?: DemoSetting[];
  // The business guidance the import wrote, which removal takes back while
  // it is unchanged; absent when it wrote none.
  guidance?: string;
}

// The marker an import claims before it writes anything, until its manifest
// replaces it.
function isImporting(value: unknown): boolean {
  const parsed: unknown = typeof value === 'string' ? JSON.parse(value) : value;
  return object(parsed).importing === true;
}

// A claim no import holds any more: last moved on ten minutes ago or more
// and not run by this process, as when the server was stopped mid-import
// (one that fails takes its claim back). It counts as none: nothing shows
// it under way, and a new import takes back what it recorded (each step
// keeps it in the claim) and claims the marker again.
const STALE_IMPORT_MS = 10 * 60 * 1000;
function abandoned(row: Row): boolean {
  if (!isImporting(row.value) || importPercent !== undefined) return false;
  const at = Date.parse(toText(row.updatedAt));
  return !Number.isNaN(at) && Date.now() - at >= STALE_IMPORT_MS;
}

// The language of the demo imported, if any (the demo mailboxes' label
// follows it).
export async function demoLanguageOf(
  service: CrmService,
): Promise<string | undefined> {
  const row = await service.database
    .query()
    .selectFrom('crmSettings')
    .select('value')
    .where('id', '=', DEMO_MARKER)
    .executeTakeFirst();
  const manifest = row ? parseManifest(row.value) : undefined;
  return manifest ? (manifest.language ?? 'zh-CN') : undefined;
}

function parseManifest(value: unknown): Manifest | undefined {
  const parsed: unknown = typeof value === 'string' ? JSON.parse(value) : value;
  const record = object(parsed);
  return Array.isArray(record.records)
    ? (record as unknown as Manifest)
    : undefined;
}

export interface DemoImportOptions {
  /** Demo Mode has already reconciled credentials without revoking carried sessions. */
  identitiesPrepared?: boolean;
  /** Dates the team's month of notifications; without it none is sent. */
  inbox?: DemoInbox;
  progress?: (fraction: number) => Promise<void>;
  strict?: boolean;
}

export async function populateDemo(
  service: CrmService,
  authz: AppAuthorization,
  actor: Actor,
  accounts: DemoAccountCreator,
  language: DemoLanguage = 'zh-CN',
  mailboxes?: DemoMailboxes,
  chats?: DemoChats,
  whatsapp?: WhatsAppService,
  options: DemoImportOptions = {},
): Promise<void> {
  await requireCapability(actor, 'manage', 'settings');
  // The marker is claimed before anything is written, so a second import
  // started beside this one (a double click, another administrator) is
  // refused at once instead of writing a second dataset that no manifest
  // records. An import that fails takes back what it wrote.
  const query = service.database.query();
  const claimed = await query
    .selectFrom('crmSettings')
    .select(['value', 'updatedAt'])
    .where('id', '=', DEMO_MARKER)
    .executeTakeFirst();
  if (claimed && abandoned(claimed)) {
    // An import cut off: what its claim recorded goes first, as a removal
    // would take it, so the new one does not write a second dataset.
    await cleanupDemoArtifacts(
      service,
      parseManifest(claimed.value),
      mailboxes,
      chats,
      whatsapp,
    );
  }
  try {
    await query
      .insertInto('crmSettings')
      .values({
        id: DEMO_MARKER,
        value: JSON.stringify({ version: 8, importing: true, records: [] }),
        updatedAt: new Date(),
      })
      .execute();
  } catch {
    throw new CrmError('demoExists', 409);
  }
  const claim: Claim = {};
  reached(0);
  try {
    // Quietly: the dataset's assignments, comments and approvals notify
    // nobody, but for the few messages populate sends on purpose.
    await service.quietly(() =>
      populate(
        service,
        authz,
        actor,
        accounts,
        language,
        mailboxes,
        chats,
        whatsapp,
        claim,
        options,
      ),
    );
  } catch (error) {
    if (claim.settings)
      await service.saveSettings(actor, claim.settings).catch(() => undefined);
    await cleanupDemoArtifacts(
      service,
      claim.manifest,
      mailboxes,
      chats,
      whatsapp,
    );
    throw error;
  } finally {
    importPercent = undefined;
  }
}

async function populate(
  service: CrmService,
  authz: AppAuthorization,
  actor: Actor,
  accounts: DemoAccountCreator,
  language: DemoLanguage,
  mailboxes: DemoMailboxes | undefined,
  chats: DemoChats | undefined,
  whatsapp: WhatsAppService | undefined,
  // What the import wrote so far, for taking it back should it fail.
  claim: Claim,
  options: DemoImportOptions,
): Promise<void> {
  const context = await prepareDemo(
    service,
    authz,
    actor,
    accounts,
    language,
    claim,
    options,
  );
  const { owner, query, progress, manifest, text, at, contacts, leads } =
    context;
  await service.mutate(owner, async (prepared, q) => {
    const save = context.saver(prepared, q);
    await populateCompanies(context, q, save);
    await populateLeads(context, q, save);
    await populateActivities(context, prepared, q, save);
  });
  await progress(35);
  const approvals = await populateApprovals(context);
  // Its trade records: the catalog, the exchange rates, the sales documents
  // of every kind with their payments, and two submitted for approval.
  await populateDemoTrade(context);
  await progress(42);
  const projects = await populateProjects(context);
  const gacApproval = await submitProjectApprovals(
    context,
    projects,
    approvals.raise,
  );
  await progress(60);
  await populateAiRuns(context, projects, approvals, gacApproval);
  await populateSignals(context, projects);
  // Its custom fields, turned off, filled on its companies and contacts.
  await populateDemoCustomFields(
    service.database,
    query,
    language,
    manifest.records,
  );
  // The company's WhatsApp numbers, with conversations as the webhook would
  // have kept them (demo-whatsapp.ts).
  if (whatsapp)
    await populateDemoWhatsApp(
      query,
      whatsapp,
      {
        text: text.whatsapp,
        at,
        contacts,
        leads,
        hworldPeople: projects.hworldPeople,
        gacPeople: projects.gacPeople,
        newHopePeople: projects.newHopePeople,
      },
      (part) => {
        manifest.whatsapp = part;
      },
    );

  await progress(65);

  await populateMail(context, projects, mailboxes);
  await progress(90);
  await populateNotifications(context, projects);
  await progress(95);
  await populateChats(context, projects, chats);
  await progress(99);
  // The manifest makes the import repeat-safe and records exactly which rows
  // it created, so removal can find them again.
  await query
    .updateTable('crmSettings')
    .set({ value: JSON.stringify(manifest), updatedAt: new Date() })
    .where('id', '=', DEMO_MARKER)
    .execute();
  reached(100);
}

type Entity = keyof typeof definitions;
type DemoContext = Awaited<ReturnType<typeof prepareDemo>>;
type Save = ReturnType<DemoContext['saver']>;
type Projects = Awaited<ReturnType<typeof populateProjects>>;
type Approvals = Awaited<ReturnType<typeof populateApprovals>>;

async function prepareDemo(
  service: CrmService,
  authz: AppAuthorization,
  actor: Actor,
  accounts: DemoAccountCreator,
  language: DemoLanguage,
  claim: Claim,
  options: DemoImportOptions,
) {
  const text = demoContent(language);
  const query = service.database.query();

  // Accounts: reuse one that exists by username, create the rest, and make
  // sure each holds its demo role and nothing else among the CRM roles.
  const existing = await listUsers(service.database);
  const disabled = new Set(
    (
      await query
        .selectFrom('user')
        .select('id')
        .where('disabledAt', 'is not', null)
        .where('deletedAt', 'is', null)
        .execute()
    ).map((row) => toText(row.id)),
  );
  const userIds = {} as Record<DemoSeat, string>;
  for (const account of demoAccountsIn(language)) {
    const found = existing.find((u) => u.username === account.username);
    if (found) {
      // One a removal disabled is the demo's again.
      if (disabled.has(found.id)) await accounts.enable(found.id);
      if (!options.identitiesPrepared)
        await accounts.resetPassword(found.id, demoPassword(account.username));
      if (found.name !== account.name)
        await accounts.rename(found.id, account.name);
    }
    const id = found
      ? found.id
      : (
          await accounts.create({
            name: account.name,
            username: account.username,
            email: `${account.username}@demo.example`,
            password: demoPassword(account.username),
            role: roleKey(account.role),
          })
        ).id;
    await authz.permissionSets.replaceSubjectAssignments({
      subject: { type: 'user', id },
      managedPermissionSets: [
        'sales-representative',
        'sales-manager',
        'system-administrator',
      ].map(roleKey),
      permissionSets: [roleKey(account.role)],
    });
    userIds[account.seat] = id;
  }
  // The importer becomes a sales manager too, keeping every set they hold.
  const managerSet = roleKey('sales-manager');
  const importerManager = !(
    await authz.permissionSets.listAssignments(managerSet)
  ).some((a) => a.subject.type === 'user' && a.subject.id === actor.id);
  // The settings the dataset is written for, before anything is dated by
  // the business time zone. One still at its default is written even when
  // the default already is the dataset's: a default follows the
  // application's language, and a later change of that language would
  // otherwise leave a Chinese dataset with an English AI and time zone.
  const before = await service.settings();
  // A setting is the dataset's to set only while it holds the shipped
  // default: the document profile is an object, compared by its content.
  const atDefault = (key: DemoSetting): boolean =>
    key === 'documentProfile'
      ? JSON.stringify(before.documentProfile) ===
        JSON.stringify(service.defaults.documentProfile)
      : before[key] === service.defaults[key];
  const adopted = Object.fromEntries(
    Object.entries(demoSettings(language, before)).filter(([key]) =>
      atDefault(key as DemoSetting),
    ),
  ) as Partial<Pick<CrmSettings, DemoSetting>>;
  const settingsSet = Object.keys(adopted) as DemoSetting[];
  if (settingsSet.length) {
    claim.settings = Object.fromEntries(
      settingsSet.map((key) => [key, before[key]]),
    );
    await service.saveSettings(actor, adopted);
  }
  const settings = await service.settings();
  const timeZone = settings.timeZone || DEFAULT_TIME_ZONE;
  const now = new Date();
  const calendarDay = dayIn(now, timeZone);
  // Local midnight of today in the business timezone.
  const base =
    Date.parse(`${calendarDay}T00:00:00Z`) -
    zoneOffsetMinutes(timeZone, now) * 60000;
  const at = (day: number, hour = 10, minute = 0): string =>
    new Date(
      base + day * 86400000 + hour * 3600000 + minute * 60000,
    ).toISOString();
  const started = now.toISOString();
  const manifest: Manifest = {
    // 7: the demo mailboxes (mailAccounts); 8: the WhatsApp number.
    version: 8,
    language,
    label: text.label,
    createdAt: started,
    businessDate: calendarDay,
    ownerId: actor.id,
    ...(settingsSet.length ? { settings: settingsSet } : {}),
    ...(adopted.businessGuidance ? { guidance: adopted.businessGuidance } : {}),
    records: [],
  };
  claim.manifest = manifest;
  if (importerManager) {
    await authz.permissionSets.replaceSubjectAssignments({
      subject: { type: 'user', id: actor.id },
      managedPermissionSets: [managerSet],
      permissionSets: [managerSet],
    });
    manifest.importerManager = true;
  }
  const actorFor = (id: string): Actor => ({
    id,
    locale: language,
    scope: authz.for({
      principal: { type: 'user', id },
      subjects: [{ type: 'authenticated', id: '*' }],
    }),
  });
  const owner = actorFor(actor.id);
  const managerActor = actorFor(userIds.manager);
  const sellerActors = [
    actorFor(userIds.firstSeller),
    actorFor(userIds.secondSeller),
  ];

  // Each step's progress, with what the import has written so far kept in
  // its claim, so an import cut off (the server stopped mid-way) can be
  // taken back by the next (populateDemo).
  const progress = async (percent: number): Promise<void> => {
    reached(percent);
    await query
      .updateTable('crmSettings')
      .set({
        value: JSON.stringify({ ...manifest, importing: true }),
        updatedAt: new Date(),
      })
      .where('id', '=', DEMO_MARKER)
      .execute();
    await options.progress?.(percent / 100);
  };
  await progress(5);
  const track = (entity: string, record: Row): Row => {
    if (!manifest.records.some((r) => r.id === record.id))
      manifest.records.push({
        entity,
        id: toText(record.id),
        name: toText(record.name),
      });
    return record;
  };
  const ids = (): string[] => manifest.records.map((r) => r.id);
  const historyAt = async (q: QueryAdapter, date: string): Promise<void> => {
    if (manifest.records.length)
      await q
        .updateTable('crmHistory')
        .set({ createdAt: date })
        .where('recordId', 'in', ids())
        .where('createdAt', '>=', started)
        .execute();
  };
  const saver =
    (prepared: Actor, q: QueryAdapter) =>
    async (entity: Entity, input: Row, day = -1, id?: string): Promise<Row> => {
      // A task done or cancelled is written as it happened: created open,
      // then closed at its time with what came of it, so its timeline reads
      // as one a person kept, the result under the entry that closed it.
      const closing =
        entity === 'tasks' &&
        !id &&
        ['completed', 'cancelled'].includes(toText(input.status));
      const record = track(
        entity,
        await service.save(
          prepared,
          entity,
          closing ? { ...input, status: 'open', result: null } : input,
          id,
          q,
        ),
      );
      const date = at(day);
      const patch: Row = { updatedAt: date };
      if (!id) patch.createdAt = date;
      if (
        entity === 'opportunities' &&
        ['won', 'lost'].includes(toText(record.stage))
      )
        patch.closedAt = date;
      if (entity === 'tasks' && record.status === 'completed')
        patch.completedAt = record.dueAt ?? date;
      await q
        .updateTable(definitions[entity].table)
        .set(patch)
        .where('id', '=', record.id)
        .execute();
      await historyAt(q, date);
      if (closing) {
        await service.save(
          prepared,
          'tasks',
          { status: input.status, result: input.result ?? null },
          toText(record.id),
          q,
        );
        // Closed when it was due, or when it was written down.
        const when = record.dueAt ? toText(record.dueAt) : date;
        await q
          .updateTable('crmTasks')
          .set({
            updatedAt: when,
            completedAt: input.status === 'completed' ? when : null,
          })
          .where('id', '=', record.id)
          .execute();
        await historyAt(q, when);
      }
      return service.get(prepared, entity, toText(record.id), q);
    };

  // Who owns which company (by index): the first seller 0,1,4 · the second
  // seller 2,5 · the manager 3 · the importing administrator 6,7; the second
  // round, from 8, rotates among the four as the leads do.
  // Leads rotate among the four by position; tasks follow their record.
  const companyOwner = (i: number): Actor =>
    i >= 8
      ? leadOwner(i)
      : [0, 1, 4].includes(i)
        ? sellerActors[0]
        : [2, 5].includes(i)
          ? sellerActors[1]
          : i === 3
            ? managerActor
            : owner;
  function leadOwner(i: number): Actor {
    return [sellerActors[0], sellerActors[1], managerActor, owner][i % 4];
  }
  // The third round's owners, by place from POOL_ROUND: none for the two
  // new leads in the pool; the first seller's and the importer's, which the
  // recall took back (the importer's at its last pass, so they find it
  // unread); the importer's and the second seller's, which it warned of.
  const poolOwners: (Actor | undefined)[] = [
    undefined,
    undefined,
    sellerActors[0],
    owner,
    owner,
    sellerActors[1],
  ];
  // The lead pool's notices, sent with the team's month of notifications
  // (tellTeam): each warning the day before a recall, and each recall.
  const poolNotices: { at: string; message: CrmMessage }[] = [];
  const companies_: Row[] = [];
  const contacts: Row[][] = [];
  const opportunities: Row[] = [];
  const leads: Row[] = [];

  return {
    service,
    actor,
    options,
    language,
    query,
    text,
    project: text.projects,
    owner,
    managerActor,
    userIds,
    settings,
    timeZone,
    calendarDay,
    base,
    started,
    at,
    track,
    historyAt,
    saver,
    progress,
    manifest,
    companyOwner,
    leadOwner,
    poolOwners,
    poolNotices,
    companies_,
    contacts,
    opportunities,
    leads,
  };
}

async function populateCompanies(
  {
    text,
    owner,
    at,
    companyOwner,
    companies_,
    contacts,
    opportunities,
  }: DemoContext,
  q: QueryAdapter,
  save: Save,
) {
  for (let i = 0; i < companies.length; i++) {
    const [industry, city, status, source, employees, revenue] = companies[i];
    const { name, domain, description, address } = text.companies[i];
    const ownerId = companyOwner(i).id;
    const company = await save(
      'companies',
      {
        name,
        ownerId,
        industry,
        city: text.cities[city],
        state: provinceOf[city],
        country: 'CN',
        status,
        source,
        employees,
        annualRevenue: revenue,
        currency: 'CNY',
        type: i === 3 ? 'partner' : 'direct',
        website: text.companies[i].website,
        linkedin: text.companies[i].linkedin ?? null,
        address,
        description,
      },
      companyDay(i),
    );
    companies_.push(company);
    const pair: Row[] = [];
    for (let j = 0; j < 2; j++) {
      const { name: personName, mailbox } = text.people[i][j];
      pair.push(
        await save(
          'contacts',
          {
            name: personName,
            ownerId,
            companyId: company.id,
            jobTitle: text.contactJobTitles[j],
            gender: j === 0 ? 'female' : 'male',
            source,
            email: i === 4 && j === 1 ? null : `${mailbox}@${domain}.example`,
            phone: i === 4 && j === 1 ? null : phone(i * 2 + j),
            employed: !(i === 7 && j === 1),
            primary: j === 0,
            // The primary contact's profile, and the other's at every
            // other company.
            linkedin: j === 0 || i % 2 === 0 ? demoProfile(mailbox) : null,
          },
          contactDay(i, j),
        ),
      );
    }
    contacts.push(pair);
  }
  for (const [
    d,
    [
      a,
      amount,
      stage,
      close,
      businessType,
      created,
      changed,
      // Built in-house instead (the content's story): a neutral reason for
      // a real company.
      lostReason = 'other',
    ],
  ] of deals.entries()) {
    const name = text.deals[d];
    const ownerId = companyOwner(a).id;
    let deal = await save(
      'opportunities',
      {
        name,
        ownerId,
        companyId: companies_[a].id,
        amount,
        currency: 'CNY',
        source: companies[a][3],
        businessType,
        expectedCloseAt: at(close, 17),
        description: text.companies[a].description,
        contacts: [
          { contactId: contacts[a][0].id, role: 'decisionMaker' },
          { contactId: contacts[a][1].id, role: 'evaluator' },
        ],
      },
      created,
    );
    const progression = ['won', 'lost', 'paused'].includes(stage)
      ? ['qualification', 'proposal', stage]
      : stages.slice(1, stages.indexOf(stage) + 1);
    for (let i = 0; i < progression.length; i++) {
      const next = progression[i];
      const day = Math.round(
        created + ((changed - created) * (i + 1)) / progression.length,
      );
      deal = await save(
        'opportunities',
        {
          stage: next,
          ...(next === 'lost' ? { lostReason } : {}),
          ...(next === 'paused'
            ? { pauseReason: 'budgetDeferred', resumeAt: at(30) }
            : {}),
        },
        day,
        toText(deal.id),
      );
    }
    opportunities.push(deal);
  }
  await save(
    'companies',
    {
      status: 'churned',
      churnReason: 'businessChange',
    },
    -20,
    toText(companies_[7].id),
  );
  // A company the importer added yesterday from a trade show's list,
  // nobody there known yet: the overview's companies with no contacts.
  // Kept out of the companies above, whose people, deals and mail go by
  // index.
  await save(
    'companies',
    {
      name: text.prospect.name,
      ownerId: owner.id,
      industry: 'manufacturing',
      city: text.cities.suzhou,
      state: provinceOf.suzhou,
      country: 'CN',
      status: 'prospect',
      source: 'exhibition',
      type: 'direct',
      website: text.prospect.website,
      linkedin: text.prospect.linkedin ?? null,
      address: text.prospect.address,
      description: text.prospect.description,
    },
    -1,
  );
  // Chronology on automatically promoted companies follows the associated won deal.
  // The second round's, by their last deal won.
  const promoted = companies
    .map((_, i): [number, number] => [
      i,
      Math.max(
        ...deals
          .filter(([company, , stage]) => company === i && stage === 'won')
          .map(([, , , close]) => close),
      ),
    ])
    .filter(([i, day]) => i >= 8 && Number.isFinite(day));
  for (const [i, day] of [[5, -18], [1, -3], ...promoted] as const)
    await q
      .updateTable('crmCompanies')
      .set({ updatedAt: at(day) })
      .where('id', '=', companies_[i].id)
      .execute();
}

async function populateLeads(
  {
    text,
    started,
    settings,
    at,
    leadOwner,
    poolOwners,
    poolNotices,
    leads,
  }: DemoContext,
  q: QueryAdapter,
  save: Save,
) {
  for (let i = 0; i < leadSpecs.length; i++) {
    const [status, source, day] = leadSpecs[i];
    const { name, mailbox, company, message, companyDescription, address } =
      text.leads[i];
    leads.push(
      await save(
        'leads',
        {
          name,
          company,
          status,
          source,
          // The third round's own owners (poolOwners): none for the two
          // in the pool from the start.
          ownerId:
            i >= POOL_ROUND
              ? (poolOwners[i - POOL_ROUND]?.id ?? null)
              : leadOwner(i).id,
          email: `${mailbox}@lead-${i + 1}.example`,
          phone: i % 4 === 0 ? null : phone(40 + i),
          linkedin: PROSPECTED.has(source) ? demoProfile(mailbox) : null,
          jobTitle: text.leadJobTitles[i % 2],
          // The same person in either language, by place: the names in
          // the content files are chosen to match.
          gender: LEAD_GENDERS[i] ?? 'unknown',
          country: 'CN',
          state: provinceOf[leadPlaces[i][1]],
          city: text.cities[leadPlaces[i][1]],
          industry: leadPlaces[i][0],
          // Half of them say what their company turns over, in CNY.
          ...(i % 2 === 0
            ? {
                annualRevenue: (5 + ((i * 7) % 40)) * 1_000_000,
                currency: 'CNY',
              }
            : {}),
          message,
          companyDescription,
          address,
          ...(status === 'invalid'
            ? { invalidReason: i === 12 ? 'badContact' : 'notTarget' }
            : {}),
        },
        day,
      ),
    );
  }
  await stagePool();
  // The lead pool's story (POOL_ROUND), as the daily recall (lead-pool.ts)
  // would have left it by now, by its own rule (leadStalled) and with its
  // notices' keys, so its next pass sends none of them again: the two new
  // leads in the pool since they came in; two leads it took back at a
  // pass of its (08:30), the second at its last, their owners warned at
  // the pass before; and two
  // whose owners it warned at its last pass that they go back at the
  // next. Each quiet spell starts with a contact, a comment by the owner.
  async function stagePool(): Promise<void> {
    const staleHours = settings.leadStaleDays * 24;
    const hours = (iso: string, h: number): string =>
      new Date(Date.parse(iso) + h * 3600000).toISOString();
    const todaysPass = at(0, 8, 30);
    const lastPass = todaysPass <= started ? todaysPass : at(-1, 8, 30);
    const contact = async (
      lead: Row,
      authorId: string,
      when: string,
    ): Promise<void> => {
      const id = toText(lead.id);
      await q
        .insertInto('crmHistory')
        .values({
          id: randomUUID(),
          entity: 'leads',
          recordId: id,
          actorId: authorId,
          action: 'comment',
          changes: JSON.stringify({
            text: `${text.leadTaskMatters.completed}\n\n${text.leadTaskFeedback}`,
          }),
          createdAt: when,
        })
        .execute();
      // Created two days before its quiet spell at the latest, however
      // long the stalled days are.
      const created = new Date(lead.createdAt as string | Date).getTime();
      const latest = Date.parse(when) - 2 * 86400000;
      if (created > latest) {
        const date = new Date(latest).toISOString();
        await q
          .updateTable('crmLeads')
          .set({ createdAt: date, updatedAt: date })
          .where('id', '=', id)
          .execute();
        await q
          .updateTable('crmHistory')
          .set({ createdAt: date })
          .where('entity', '=', 'leads')
          .where('recordId', '=', id)
          .where('action', '=', 'created')
          .execute();
      }
    };
    const notice = (
      lead: Row,
      recipientId: string,
      event: 'poolSoon' | 'pooled',
      round: string,
      when: string,
    ): void => {
      const id = toText(lead.id);
      poolNotices.push({
        at: when,
        message: {
          entity: 'leads',
          recordId: id,
          recipientId,
          event,
          key: `lead-pool:${id}:${event}:${recipientId}:${round}`,
        },
      });
    };
    // In the pool since they came in.
    for (const index of [POOL_ROUND, POOL_ROUND + 1])
      await q
        .updateTable('crmLeads')
        .set({ pooledAt: toText(at(leadSpecs[index][2])) })
        .where('id', '=', toText(leads[index].id))
        .execute();
    // Taken back at a pass: quiet for the stalled days and `over` hours
    // more by then, so the pass before found it stalled by this one.
    for (const [index, recalled, over] of [
      [POOL_ROUND + 2, at(-4, 8, 30), 17.5],
      [POOL_ROUND + 3, lastPass, 21.5],
    ] as const) {
      const lead = leads[index];
      const former = poolOwners[index - POOL_ROUND]!.id;
      const quietSince = hours(recalled, -(staleHours + over));
      await contact(lead, former, quietSince);
      await q
        .updateTable('crmLeads')
        .set({ ownerId: null, pooledAt: recalled, updatedAt: recalled })
        .where('id', '=', toText(lead.id))
        .execute();
      await q
        .insertInto('crmHistory')
        .values({
          id: randomUUID(),
          entity: 'leads',
          recordId: toText(lead.id),
          actorId: 'system',
          action: 'recalled',
          fromValue: null,
          toValue: null,
          changes: JSON.stringify({
            days: settings.leadStaleDays,
            ownerId: former,
          }),
          previous: null,
          source: null,
          origin: null,
          createdAt: recalled,
        })
        .execute();
      notice(
        lead,
        former,
        'poolSoon',
        String(Date.parse(quietSince)),
        hours(recalled, -24),
      );
      notice(lead, former, 'pooled', recalled, recalled);
    }
    // Warned at the last pass: quiet for all but the last 23 hours of the
    // stalled days then, so stalled by the next.
    for (const index of [POOL_ROUND + 4, POOL_ROUND + 5]) {
      const lead = leads[index];
      const holder = poolOwners[index - POOL_ROUND]!.id;
      const quietSince = hours(lastPass, -(staleHours - 23));
      await contact(lead, holder, quietSince);
      notice(
        lead,
        holder,
        'poolSoon',
        String(Date.parse(quietSince)),
        lastPass,
      );
    }
  }
}

async function populateActivities(
  {
    service,
    actor,
    text,
    owner,
    managerActor,
    timeZone,
    base,
    at,
    historyAt,
    companyOwner,
    leadOwner,
    companies_,
    contacts,
    opportunities,
    leads,
  }: DemoContext,
  prepared: Actor,
  q: QueryAdapter,
  save: Save,
) {
  // A task is named by what is to be done, without the customer's name:
  // the record it is linked to shows beside it wherever it is listed.
  const task = async (
    name: string,
    links: Row,
    day: number,
    hour: number,
    status = 'open',
    result?: string | null,
  ): Promise<Row> =>
    save(
      'tasks',
      {
        name,
        ...links,
        dueAt: at(day, hour),
        status,
        description: text.taskDescription,
        result: result ?? null,
      },
      Math.min(day - 2, -1),
    );
  // A call or a meeting that took place is a comment on the record it was
  // about, written by whoever held it, at the time it ended, headed by
  // what it was without the customer's name.
  const comment = async (
    entity: 'leads' | 'opportunities' | 'companies' | 'contacts',
    recordId: unknown,
    authorId: unknown,
    heading: string,
    body: string,
    day: number,
    hour: number,
  ): Promise<void> => {
    await q
      .insertInto('crmHistory')
      .values({
        id: randomUUID(),
        entity,
        recordId: toText(recordId),
        actorId: toText(authorId),
        action: 'comment',
        changes: JSON.stringify({
          // The heading as a line of its own, not bold: a comment is
          // what a person writes, without formatting.
          text: heading ? `${heading}\n\n${body}` : body,
        }),
        createdAt: at(day, hour + 1),
      })
      .execute();
  };
  // What is known of each contact, and why the churned company left: comments
  // by their owners, written when the record was.
  for (const [i, pair] of contacts.entries())
    for (const [j, contact] of pair.entries())
      await comment(
        'contacts',
        contact.id,
        contact.ownerId,
        '',
        text.contactComments[j],
        contactDay(i, j),
        9,
      );
  await comment(
    'companies',
    companies_[7].id,
    companies_[7].ownerId,
    '',
    text.churnComments,
    -20,
    9,
  );
  // What took place with each company, written by its owner over the
  // life of its first deal, each answered, where the content has a reply,
  // by a colleague: the manager, or the importer on the manager's own.
  for (const [i, notes] of text.companyNotes.entries()) {
    const first = deals.find(([company]) => company === i);
    if (!first) continue;
    const [, , , , , createdDay, changedDay] = first;
    const span = Math.max(changedDay - createdDay, notes.length + 1);
    const author = companyOwner(i);
    const colleague = author.id === managerActor.id ? owner : managerActor;
    for (const [k, note] of notes.entries()) {
      const day = Math.min(
        createdDay + Math.round((span * (k + 1)) / (notes.length + 1)),
        -1,
      );
      const id = randomUUID();
      await q
        .insertInto('crmHistory')
        .values({
          id,
          entity: 'companies',
          recordId: toText(companies_[i].id),
          actorId: toText(author.id),
          action: 'comment',
          changes: JSON.stringify({
            text: `${note.heading}\n\n${note.body}`,
          }),
          createdAt: at(day, 11),
        })
        .execute();
      if (note.reply)
        await q
          .insertInto('crmHistory')
          .values({
            id: randomUUID(),
            entity: 'companies',
            recordId: toText(companies_[i].id),
            actorId: toText(colleague.id),
            action: 'comment',
            replyToId: id,
            changes: JSON.stringify({ text: note.reply }),
            createdAt: at(day, 15),
          })
          .execute();
    }
  }
  const leadLinks = (i: number): Row => ({
    leadId: leads[i].id,
    ownerId: leadOwner(i).id,
  });
  await comment(
    'leads',
    leads[0].id,
    leadOwner(0).id,
    text.discoveryCall.name,
    text.discoveryCall.feedback,
    -12,
    10,
  );
  await comment(
    'leads',
    leads[1].id,
    leadOwner(1).id,
    text.productDemo.name,
    text.productDemo.feedback,
    -5,
    14,
  );
  // What was done on the leads before they were decided: two tasks on
  // each lead converted, which the conversion gives its company too, and
  // a first contact on each invalid one, with what came of it.
  // Each [day, hour]: after the lead came in (a task is created two days
  // before it is due), and before the conversion's morning.
  for (const [i, times] of [
    [
      0,
      [
        [-14, 10],
        [-11, 15],
      ],
    ],
    [
      1,
      [
        [-5, 9],
        [-4, 9],
      ],
    ],
  ] as const)
    for (const [k, done] of text.convertedLeadTasks[i].entries())
      await task(
        done.name,
        leadLinks(i),
        times[k]?.[0] ?? -2,
        times[k]?.[1] ?? 10,
        'completed',
        done.result,
      );
  for (const [k, i, day] of [
    [0, 11, -8],
    [1, 12, -11],
    [2, 25, -16],
    [3, 33, -14],
  ] as const)
    await task(
      text.invalidLeadTasks[k].name,
      leadLinks(i),
      day,
      11,
      'completed',
      text.invalidLeadTasks[k].result,
    );
  for (const [i, companyIndex, contactIndex, day] of [
    [0, 0, 0, -10],
    [1, 4, 0, -4],
  ] as const) {
    const converted = await convertLead(
      service,
      prepared,
      toText(leads[i].id),
      {
        companyId: companies_[companyIndex].id,
        contactId: contacts[companyIndex][contactIndex].id,
        createOpportunity: false,
      },
      q,
    );
    await q
      .updateTable('crmLeads')
      .set({ convertedAt: at(day), updatedAt: at(day) })
      .where('id', '=', converted.id)
      .execute();
    await q
      .updateTable('crmTasks')
      .set({ updatedAt: at(day) })
      .where('leadId', '=', converted.id)
      .execute();
    await historyAt(q, at(day));
    leads[i] = converted;
  }
  // Completed comments and upcoming meetings across the active pipeline.
  for (let i = 0; i < 6; i++) {
    const a = deals[i][0];
    const links: Row = {
      companyId: companies_[a].id,
      opportunityId: opportunities[i].id,
      ownerId: companyOwner(a).id,
    };
    await comment(
      'opportunities',
      links.opportunityId,
      links.ownerId,
      text.completedMatters[i],
      text.completedFeedback[i],
      -6 - i,
      10,
    );
    // The importer joins two of the colleagues' meetings ahead, so the
    // task list's "ones I take part in" has something to show.
    const joins = (i === 0 || i === 3) && links.ownerId !== actor.id;
    if (i < 5)
      await task(
        text.plannedMatters[i],
        joins ? { ...links, internalParticipants: [actor.id] } : links,
        [0, 0, -2, 2, 5][i],
        [10, 15, 11, 14, 10][i],
        'open',
      );
  }
  // Two late-evening calls today, so the workspace's "upcoming today" list
  // still has entries at the end of the working day.
  await task(
    text.eveningCall,
    {
      companyId: companies_[0].id,
      opportunityId: opportunities[0].id,
      ownerId: companyOwner(0).id,
    },
    0,
    21.5,
    'open',
  );
  await task(
    text.ssoConfirmation,
    {
      companyId: companies_[1].id,
      opportunityId: opportunities[1].id,
      ownerId: companyOwner(1).id,
    },
    0,
    23.5,
    'open',
  );
  const taskLabel = (status: string): string =>
    status === 'completed'
      ? text.leadTaskMatters.completed
      : status === 'cancelled'
        ? text.leadTaskMatters.cancelled
        : text.leadTaskMatters.planned;
  // A contact that took place is a comment; what is still to do, or called
  // off, a task.
  for (const [i, day, hour, status] of leadTasks)
    if (status === 'completed')
      await comment(
        'leads',
        leads[i].id,
        leadOwner(i).id,
        taskLabel(status),
        text.leadTaskFeedback,
        day,
        hour,
      );
    else await task(taskLabel(status), leadLinks(i), day, hour, status);
  // A steady cadence beyond the hand-placed fortnight, so the calendar
  // and the day's agenda have something on every working day from a
  // month back to three months ahead, whichever day the demo is opened
  // on: past days are completed (with the odd no-show or cancellation),
  // future days are planned. The work rotates over the live deals and
  // the open leads, owned by whoever owns the record.
  const activeDeals = opportunities
    .map((deal, index) => ({ deal, index }))
    .filter(
      ({ index }) => !['won', 'lost', 'paused'].includes(deals[index][2]),
    );
  // Not the third round, whose story is its own (stagePool).
  const openLeads = leads
    .slice(0, POOL_ROUND)
    .map((lead, index) => ({ lead, index }))
    .filter(
      ({ lead }) => !['converted', 'invalid'].includes(toText(lead.status)),
    );
  // Left to drift, so the overview's Needs attention has something to
  // show: two nurtured leads and a deal with nothing planned ahead, their
  // last contact over the stale days back.
  // None has an AI run, which would read the plans it names.
  const driftingLeads = new Set([24, 37]);
  const driftingDeals = new Set([DRIFTING_DEAL]);
  // Which of the past matters took place with the customer (a comment of
  // it) and which were the team's own work (a task done).
  const cadenceExchange = [true, true, true, false, true, false];
  const weekdayOf = new Intl.DateTimeFormat('en-US', {
    timeZone,
    weekday: 'short',
  });
  let n = 0;
  for (let day = -30; day <= 90; day++) {
    if (day >= -14 && day <= 7) continue;
    // Noon, so the weekday is the business day whatever the zone offset.
    const weekday = weekdayOf.format(
      new Date(base + day * 86400000 + 12 * 3600000),
    );
    if (weekday === 'Sat' || weekday === 'Sun') continue;
    const perDay = day % 3 === 0 ? 2 : 1;
    for (let k = 0; k < perDay; k++, n++) {
      const hour = [9, 10, 11, 14, 15, 16][n % 6];
      const name = text.cadenceMatters[n % text.cadenceMatters.length];
      const exchange = cadenceExchange[n % cadenceExchange.length];
      const status =
        day < 0
          ? n % 9 === 4 || n % 11 === 6
            ? 'cancelled'
            : 'completed'
          : 'open';
      const feedback =
        status === 'completed'
          ? text.cadenceFeedback[n % text.cadenceFeedback.length]
          : null;
      if (n % 3 === 2 && openLeads.length) {
        const { lead, index } = openLeads[n % openLeads.length];
        if (status === 'open' && driftingLeads.has(index)) continue;
        if (status === 'completed' && exchange && feedback)
          await comment(
            'leads',
            lead.id,
            leadOwner(index).id,
            name,
            feedback,
            day,
            hour,
          );
        else await task(name, leadLinks(index), day, hour, status, feedback);
      } else {
        const { deal, index } = activeDeals[n % activeDeals.length];
        if (status === 'open' && driftingDeals.has(index)) continue;
        const a = deals[index][0];
        if (status === 'completed' && exchange && feedback)
          await comment(
            'opportunities',
            deal.id,
            companyOwner(a).id,
            name,
            feedback,
            day,
            hour,
          );
        else
          await task(
            name,
            {
              companyId: companies_[a].id,
              opportunityId: deal.id,
              ownerId: companyOwner(a).id,
              // Now and then the importer takes part in a colleague's.
              ...(n % 4 === 1 && companyOwner(a).id !== actor.id
                ? { internalParticipants: [actor.id] }
                : {}),
            },
            day,
            hour,
            status,
            feedback,
          );
      }
    }
  }
}

// Approvals are raised by whoever owns the deal. The importing
// administrator, a sales manager for the demo, decides the sellers' and the
// manager's: two wait on them, one they have decided; their own go to the
// manager. So the importer's inbox holds approvals to decide, each with the
// AI's review, as well as approvals of their own waiting on someone else.

async function populateApprovals({
  service,
  text,
  owner,
  managerActor,
  at,
  historyAt,
  saver,
  companyOwner,
  opportunities,
}: DemoContext) {
  const raise = (
    who: Actor,
    input: Row,
    day: number,
    submitDay: number,
  ): Promise<Row> =>
    service.mutate(who, async (prepared, q) => {
      const save = saver(prepared, q);
      const record = await save('approvals', input, day);
      // Demo data starts no AI review (Actor.quiet).
      await service.approvalAction(
        { ...prepared, quiet: true },
        toText(record.id),
        'submit',
        '',
        q,
      );
      await q
        .updateTable('crmApprovals')
        .set({ submittedAt: at(submitDay, 11), updatedAt: at(submitDay, 11) })
        .where('id', '=', record.id)
        .execute();
      await historyAt(q, at(submitDay, 11));
      return record;
    });
  const discountApproval = await raise(
    companyOwner(0),
    {
      name: text.approvals.discount.name,
      opportunityId: opportunities[0].id,
      topic: 'discount',
      approverId: owner.id,
      description: text.approvals.discount.description,
    },
    -1,
    -1,
  );
  const paymentTerms = await raise(
    companyOwner(1),
    {
      name: text.approvals.paymentTerms.name,
      opportunityId: opportunities[1].id,
      topic: 'paymentTerms',
      approverId: owner.id,
      description: text.approvals.paymentTerms.description,
    },
    -6,
    -6,
  );
  await service.mutate(owner, async (prepared, q) => {
    await service.approvalAction(
      { ...prepared, quiet: true },
      toText(paymentTerms.id),
      'approve',
      text.approvals.paymentTerms.comment,
      q,
    );
    await q
      .updateTable('crmApprovals')
      .set({ decidedAt: at(-5, 15), updatedAt: at(-5, 15) })
      .where('id', '=', paymentTerms.id)
      .execute();
    await historyAt(q, at(-5, 15));
  });
  const contractApproval = await raise(
    managerActor,
    {
      name: text.approvals.contractTerms.name,
      opportunityId: opportunities[3].id,
      topic: 'contractTerms',
      approverId: owner.id,
      description: text.approvals.contractTerms.description,
    },
    -2,
    -2,
  );
  await raise(
    owner,
    {
      name: text.approvals.commitment.name,
      opportunityId: opportunities[24].id,
      topic: 'commitment',
      approverId: managerActor.id,
      description: text.approvals.commitment.description,
    },
    -1,
    -1,
  );
  // One of the importer's still a draft, on their Li Auto deal at proposal:
  // the overview's approvals to submit.
  await service.mutate(owner, (prepared, q) =>
    saver(prepared, q)(
      'approvals',
      {
        name: text.approvals.draftDiscount.name,
        opportunityId: opportunities[40].id,
        topic: 'discount',
        approverId: managerActor.id,
        description: text.approvals.draftDiscount.description,
      },
      -1,
    ),
  );

  return { raise, discountApproval, paymentTerms, contractApproval };
}

// The importing administrator's own projects, at real companies
// (projects-*.ts): SF Express's new lead, H World's deal at proposal (a
// converted lead, a discount out for approval, tomorrow's review), GAC's
// deal in negotiation (an approved payment term, an overdue task) and New
// Hope, won, with an expansion. The AI's work on them is written as its
// cards keep it, below, so the import needs no model.

async function populateProjects({
  service,
  text,
  project,
  owner,
  at,
  track,
  historyAt,
  saver,
  progress,
}: DemoContext) {
  // A comment written straight into the record's timeline, its id returned.
  const commentIn =
    (q: QueryAdapter) =>
    async (
      entity: 'leads' | 'opportunities' | 'companies',
      recordId: unknown,
      authorId: unknown,
      heading: string,
      body: string,
      day: number,
      hour: number,
    ): Promise<string> => {
      const id = randomUUID();
      await q
        .insertInto('crmHistory')
        .values({
          id,
          entity,
          recordId: toText(recordId),
          actorId: toText(authorId),
          action: 'comment',
          changes: JSON.stringify({
            // The heading as a line of its own, not bold: a comment is
            // what a person writes, without formatting.
            text: heading ? `${heading}\n\n${body}` : body,
          }),
          createdAt: at(day, hour),
        })
        .execute();
      return id;
    };
  await progress(45);
  type ProjectCompany = typeof project.hworld.company;
  type ProjectPerson = (typeof project.hworld.people)[number];
  return service.mutate(owner, async (prepared, q) => {
    const save = saver(prepared, q);
    const comment = commentIn(q);
    const company = async (
      about: ProjectCompany,
      industry: string,
      city: DemoCity,
      source: string,
      day: number,
    ): Promise<Row> =>
      save(
        'companies',
        {
          name: about.name,
          ownerId: owner.id,
          industry,
          city: text.cities[city],
          state: provinceOf[city],
          country: 'CN',
          status: 'qualified',
          source,
          employees: '5000+',
          type: 'direct',
          website: about.website,
          linkedin: about.linkedin ?? null,
          address: about.address,
          description: about.description,
        },
        day,
      );
    const contact = async (
      person: ProjectPerson,
      employer: Row,
      domain: string,
      gender: string,
      primary: boolean,
      n: number,
      day: number,
    ): Promise<Row> =>
      save(
        'contacts',
        {
          name: person.name,
          ownerId: owner.id,
          companyId: employer.id,
          jobTitle: person.jobTitle,
          gender,
          source: employer.source,
          email: `${person.mailbox}@${domain}.example`,
          phone: phone(n),
          employed: true,
          primary,
          linkedin: primary ? demoProfile(person.mailbox) : null,
        },
        day,
      );
    // A deal created on a day and moved stage by stage to the one it holds.
    const deal = async (
      input: Row,
      stage: string,
      created: number,
      changed: number,
      // A deal a conversion opened, filled in and moved on from there.
      id?: string,
    ): Promise<Row> => {
      let record = await save('opportunities', input, created, id);
      const progression = ['won', 'lost', 'paused'].includes(stage)
        ? ['qualification', 'proposal', stage]
        : stages.slice(1, stages.indexOf(stage) + 1);
      for (let i = 0; i < progression.length; i++)
        record = await save(
          'opportunities',
          { stage: progression[i] },
          Math.round(
            created + ((changed - created) * (i + 1)) / progression.length,
          ),
          toText(record.id),
        );
      return record;
    };
    const task = async (
      name: string,
      links: Row,
      day: number,
      hour: number,
      status = 'open',
      result: string | null = null,
      description = text.taskDescription,
    ): Promise<Row> =>
      save(
        'tasks',
        {
          name,
          ...links,
          ownerId: owner.id,
          dueAt: at(day, hour),
          status,
          description,
          result,
        },
        Math.min(day - 2, -1),
      );

    // SF Express: a new lead from yesterday, followed up by the AI at once.
    const sf = await save(
      'leads',
      {
        name: project.sf.person.name,
        company: project.sf.company,
        status: 'new',
        source: 'website',
        ownerId: owner.id,
        email: `${project.sf.person.mailbox}@${project.sf.domain}.example`,
        phone: phone(60),
        jobTitle: project.sf.person.jobTitle,
        gender: 'male',
        country: 'CN',
        state: provinceOf.shenzhen,
        city: text.cities.shenzhen,
        message: project.sf.message,
      },
      -1,
    );

    // H World: a lead from the expo, converted, now a deal at proposal.
    const hworld = await company(
      project.hworld.company,
      'hospitality',
      'shanghai',
      'exhibition',
      -40,
    );
    const hworldPeople = [
      await contact(
        project.hworld.people[0],
        hworld,
        project.hworld.company.domain,
        'male',
        true,
        61,
        -40,
      ),
      await contact(
        project.hworld.people[1],
        hworld,
        project.hworld.company.domain,
        'male',
        false,
        62,
        -30,
      ),
    ];
    let hworldLead = await save(
      'leads',
      {
        name: project.hworld.people[0].name,
        company: project.hworld.company.name,
        status: 'working',
        source: 'exhibition',
        ownerId: owner.id,
        email: `${project.hworld.people[0].mailbox}@${project.hworld.company.domain}.example`,
        phone: phone(61),
        jobTitle: project.hworld.people[0].jobTitle,
        gender: 'male',
        country: 'CN',
        state: provinceOf.shanghai,
        city: text.cities.shanghai,
        industry: 'hospitality',
        message: project.hworld.message,
      },
      -42,
    );
    await task(
      project.hworld.leadTask.name,
      { leadId: hworldLead.id },
      -40,
      10,
      'completed',
      project.hworld.leadTask.result,
    );
    await comment(
      'leads',
      hworldLead.id,
      owner.id,
      project.hworld.discovery.heading,
      project.hworld.discovery.body,
      -36,
      10,
    );
    // Converted with its deal, as a person converting it would: the deal
    // the conversion opens is the one taken on to proposal below, and the
    // lead's task is given the company and the deal with it.
    hworldLead = await convertLead(
      service,
      prepared,
      toText(hworldLead.id),
      {
        companyId: hworld.id,
        contactId: hworldPeople[0].id,
        createOpportunity: true,
        opportunityName: project.hworld.deal,
      },
      q,
    );
    const hworldDealId = toText(hworldLead.convertedOpportunityId);
    track(
      'opportunities',
      await service.get(prepared, 'opportunities', hworldDealId, q),
    );
    await q
      .updateTable('crmLeads')
      .set({ convertedAt: at(-33), updatedAt: at(-33) })
      .where('id', '=', hworldLead.id)
      .execute();
    await q
      .updateTable('crmOpportunities')
      .set({ createdAt: at(-33), updatedAt: at(-33) })
      .where('id', '=', hworldDealId)
      .execute();
    await q
      .updateTable('crmTasks')
      .set({ updatedAt: at(-33) })
      .where('leadId', '=', hworldLead.id)
      .execute();
    await historyAt(q, at(-33));
    const hworldDeal = await deal(
      {
        name: project.hworld.deal,
        ownerId: owner.id,
        companyId: hworld.id,
        amount: 680000,
        currency: 'CNY',
        source: 'exhibition',
        businessType: 'newBusiness',
        expectedCloseAt: at(25, 17),
        description: project.hworld.company.description,
        contacts: [
          { contactId: hworldPeople[0].id, role: 'decisionMaker' },
          { contactId: hworldPeople[1].id, role: 'evaluator' },
        ],
      },
      'proposal',
      -33,
      -2,
      hworldDealId,
    );
    const hworldLinks = {
      companyId: hworld.id,
      opportunityId: hworldDeal.id,
    };
    await comment(
      'opportunities',
      hworldDeal.id,
      owner.id,
      project.hworld.poc.heading,
      project.hworld.poc.body,
      -6,
      14,
    );
    const quoteSent = await task(
      project.hworld.quoteSent.heading,
      hworldLinks,
      -2,
      15,
      'completed',
      project.hworld.quoteSent.body,
    );
    const review = await task(
      project.hworld.review,
      hworldLinks,
      1,
      10,
      'open',
      null,
      project.hworld.reviewDescription,
    );

    // GAC: in negotiation, the contract under review.
    const gac = await company(
      project.gac.company,
      'automotive',
      'guangzhou',
      'partner',
      -75,
    );
    const gacPeople = [
      await contact(
        project.gac.people[0],
        gac,
        project.gac.company.domain,
        'male',
        true,
        63,
        -72,
      ),
      await contact(
        project.gac.people[1],
        gac,
        project.gac.company.domain,
        'female',
        false,
        64,
        -20,
      ),
    ];
    const gacDeal = await deal(
      {
        name: project.gac.deal,
        ownerId: owner.id,
        companyId: gac.id,
        amount: 1200000,
        currency: 'CNY',
        source: 'partner',
        businessType: 'newBusiness',
        expectedCloseAt: at(12, 17),
        description: project.gac.company.description,
        contacts: [
          { contactId: gacPeople[0].id, role: 'decisionMaker' },
          { contactId: gacPeople[1].id, role: 'influencer' },
        ],
      },
      'negotiation',
      -60,
      -10,
    );
    const gacLinks = { companyId: gac.id, opportunityId: gacDeal.id };
    const alignment = await task(
      project.gac.alignment.heading,
      gacLinks,
      -9,
      14,
      'completed',
      project.gac.alignment.body,
    );
    await comment(
      'opportunities',
      gacDeal.id,
      owner.id,
      project.gac.legal.heading,
      project.gac.legal.body,
      -4,
      11,
    );
    const gacNote = await comment(
      'opportunities',
      gacDeal.id,
      owner.id,
      '',
      project.gac.note,
      -3,
      17,
    );
    await task(project.gac.signing, gacLinks, -1, 16);
    await task(project.gac.followLegal, gacLinks, 0, 15);

    // New Hope: won, live, and an extension the AI advised pausing.
    const newHope = await company(
      project.newHope.company,
      'agriculture',
      'chengdu',
      'customerReferral',
      -120,
    );
    const newHopePeople = [
      await contact(
        project.newHope.people[0],
        newHope,
        project.newHope.company.domain,
        'female',
        true,
        65,
        -118,
      ),
      await contact(
        project.newHope.people[1],
        newHope,
        project.newHope.company.domain,
        'male',
        false,
        66,
        -110,
      ),
    ];
    const newHopeContacts = [
      { contactId: newHopePeople[0].id, role: 'decisionMaker' },
      { contactId: newHopePeople[1].id, role: 'champion' },
    ];
    const newHopeDeal = await deal(
      {
        name: project.newHope.deal,
        ownerId: owner.id,
        companyId: newHope.id,
        amount: 360000,
        currency: 'CNY',
        source: 'customerReferral',
        businessType: 'newBusiness',
        expectedCloseAt: at(-20, 17),
        description: project.newHope.company.description,
        contacts: newHopeContacts,
      },
      'won',
      -110,
      -20,
    );
    await comment(
      'opportunities',
      newHopeDeal.id,
      owner.id,
      project.newHope.kickoff.heading,
      project.newHope.kickoff.body,
      -18,
      10,
    );
    await comment(
      'companies',
      newHope.id,
      owner.id,
      project.newHope.training.heading,
      project.newHope.training.body,
      -12,
      15,
    );
    const expansion = await deal(
      {
        name: project.newHope.expansion,
        ownerId: owner.id,
        companyId: newHope.id,
        amount: 150000,
        currency: 'CNY',
        source: 'customerReferral',
        businessType: 'expansion',
        expectedCloseAt: at(60, 17),
        description: project.newHope.company.description,
        contacts: newHopeContacts,
      },
      'qualification',
      -8,
      -7,
    );
    await task(
      project.newHope.interview,
      { companyId: newHope.id, opportunityId: expansion.id },
      3,
      10,
    );
    return {
      sf,
      hworldLead,
      hworld,
      hworldDeal,
      hworldPeople,
      quoteSent,
      review,
      gac,
      gacDeal,
      gacPeople,
      gacNote,
      alignment,
      newHope,
      newHopeDeal,
      newHopePeople,
      expansion,
    };
  });
}

async function submitProjectApprovals(
  { service, owner, managerActor, at, historyAt, project }: DemoContext,
  projects: Projects,
  raise: Approvals['raise'],
) {
  // The importer's approvals go to the manager: H World's discount waits on
  // them; GAC's payment terms, which the AI's follow-up proposed, they
  // approved.
  await raise(
    owner,
    {
      name: project.hworld.approval.name,
      opportunityId: projects.hworldDeal.id,
      topic: 'discount',
      approverId: managerActor.id,
      description: project.hworld.approval.description,
    },
    -1,
    -1,
  );
  const gacApproval = await raise(
    owner,
    {
      name: project.gac.approval.name,
      opportunityId: projects.gacDeal.id,
      topic: 'paymentTerms',
      approverId: managerActor.id,
      description: project.gac.approval.description,
    },
    -10,
    -10,
  );
  await service.mutate(managerActor, async (prepared, q) => {
    await service.approvalAction(
      { ...prepared, quiet: true },
      toText(gacApproval.id),
      'approve',
      project.gac.approval.comment,
      q,
    );
    await q
      .updateTable('crmApprovals')
      .set({ decidedAt: at(-8, 16), updatedAt: at(-8, 16) })
      .where('id', '=', gacApproval.id)
      .execute();
    await historyAt(q, at(-8, 16));
  });

  return gacApproval;
}

// The AI's work, as its cards keep it (crmHistory, action `ai`): waiting
// on the importer, a new lead's follow-up, H World's deal and tomorrow's
// review prepared, and two approvals reviewed for them to decide; handled,
// H World's lead converted, GAC's follow-up accepted, New Hope's extension
// ignored and an approval decided as the review advised. Written straight
// in, so nothing runs a model; the agents' pages count them as runs.

async function populateAiRuns(
  {
    query,
    text,
    owner,
    at,
    opportunities,
    leads,
    project,
    calendarDay,
  }: DemoContext,
  projects: Projects,
  { discountApproval, contractApproval, paymentTerms }: Approvals,
  gacApproval: Row,
) {
  const ai = project.ai;
  const aiEntry = async (
    entity: 'leads' | 'opportunities' | 'tasks' | 'approvals',
    record: Row,
    status: 'pending' | 'accepted' | 'dismissed',
    createdAt: string,
    entry: Row,
  ): Promise<void> => {
    await query
      .insertInto('crmHistory')
      .values({
        id: randomUUID(),
        entity,
        recordId: toText(record.id),
        actorId: owner.id,
        action: 'ai',
        source: 'ai',
        aiStatus: status,
        ai: JSON.stringify({
          kind: EVALUATION,
          startedAt: createdAt,
          ...entry,
        }),
        changes: JSON.stringify({}),
        createdAt,
      })
      .execute();
  };
  const decided = (day: number, hour: number): Row => ({
    decidedById: owner.id,
    decidedAt: at(day, hour),
  });
  await aiEntry('leads', projects.sf, 'pending', at(-1, 10, 6), {
    trigger: 'created',
    researchedAt: at(-1, 10, 6),
    result: ai.sfLead,
  });
  await aiEntry('leads', projects.hworldLead, 'accepted', at(-34, 9), {
    researchedAt: at(-34, 9),
    result: ai.hworldLead,
    ...decided(-33, 10),
  });
  // Run after Chen Lu's last WhatsApp messages went quiet (the SLA he asked
  // for, the remote presentation), as a customer's reply starts one.
  await aiEntry(
    'opportunities',
    projects.hworldDeal,
    'pending',
    at(-1, 21, 40),
    {
      trigger: 'customerReplied',
      result: ai.hworldDeal,
    },
  );
  await aiEntry('tasks', projects.review, 'pending', at(-1, 18), {
    result: ai.hworldPrep,
  });
  await aiEntry('opportunities', projects.gacDeal, 'accepted', at(-11, 9), {
    trigger: 'customerReplied',
    result: ai.gacDeal,
    taskId: toText(projects.alignment.id),
    submittedApprovals: [{ index: 0, id: toText(gacApproval.id) }],
    ...decided(-10, 10),
  });
  await aiEntry('opportunities', projects.expansion, 'dismissed', at(-6, 9), {
    trigger: 'opened',
    result: ai.newHopeExpansion,
    ...decided(-5, 10),
  });
  await aiEntry('approvals', discountApproval, 'pending', at(-1, 11, 6), {
    result: ai.reviewDiscount,
  });
  await aiEntry('approvals', contractApproval, 'pending', at(-2, 11, 6), {
    result: ai.reviewContract,
  });
  await aiEntry('approvals', paymentTerms, 'accepted', at(-6, 11, 6), {
    result: ai.reviewPayment,
    decision: 'approve',
    comment: ai.reviewPayment.comment,
    ...decided(-5, 15),
  });

  // The team's AI work over the weeks before (demo-content/ai-runs-*.ts):
  // what the agents answered when run on these records, recorded as their
  // cards keep them, so the Agents page, the records' timelines and their
  // owners' inboxes show the AI at work. The dates the answers name are
  // days from today; a decided card was decided by its record's owner a
  // couple of hours later, and a waiting one (a task prepared this morning)
  // waits on its owner, never on the importer. Each is its owner's, as a
  // trigger runs for the record's owner.
  const runs = text.aiRuns;
  const runDate = (day: number): Date =>
    new Date(Date.parse(`${calendarDay}T00:00:00Z`) + day * 86400000);
  const dated = <T>(value: T): T =>
    JSON.parse(
      JSON.stringify(value).replace(
        /\{\{(date|iso):(-?\d+)\}\}/gu,
        (_match, kind: string, offset: string) => {
          const day = runDate(Number(offset));
          return kind === 'iso'
            ? day.toISOString().slice(0, 10)
            : runs.formatDay(day.getUTCMonth() + 1, day.getUTCDate());
        },
      ),
    ) as T;
  const ownerOf = async (
    table: 'crmLeads' | 'crmOpportunities' | 'crmTasks',
    id: string,
  ): Promise<string> =>
    toText(
      (
        await query
          .selectFrom(table)
          .select('ownerId')
          .where('id', '=', id)
          .executeTakeFirst()
      )?.ownerId,
    );
  const teamRun = async (
    entity: 'leads' | 'opportunities' | 'tasks',
    recordId: string,
    ownerId: string,
    run: {
      day: number;
      hour: number;
      minute: number;
      status: 'pending' | 'accepted' | 'dismissed' | 'failed';
    },
    entry: Row,
  ): Promise<void> => {
    const createdAt = at(run.day, run.hour, run.minute);
    // Decided two hours on, or the next morning after a late run.
    const decidedAt =
      run.hour + 2 < 20 ? at(run.day, run.hour + 2) : at(run.day + 1, 9, 20);
    await query
      .insertInto('crmHistory')
      .values({
        id: randomUUID(),
        entity,
        recordId,
        actorId: ownerId,
        action: 'ai',
        source: 'ai',
        aiStatus: run.status,
        ai: JSON.stringify({
          kind: EVALUATION,
          startedAt: createdAt,
          ...entry,
          ...(run.status === 'accepted' || run.status === 'dismissed'
            ? { decidedById: ownerId, decidedAt }
            : {}),
        }),
        changes: JSON.stringify({}),
        createdAt,
      })
      .execute();
  };
  for (const run of runs.leads) {
    const id = toText(leads[run.index].id);
    await teamRun('leads', id, await ownerOf('crmLeads', id), run, {
      trigger: run.trigger,
      result: dated(run.result),
    });
  }
  for (const run of runs.opportunities) {
    const id = toText(opportunities[run.index].id);
    await teamRun(
      'opportunities',
      id,
      await ownerOf('crmOpportunities', id),
      run,
      { trigger: run.trigger, result: dated(run.result) },
    );
  }
  for (const run of runs.tasks) {
    const record =
      run.record === 'leads' ? leads[run.index] : opportunities[run.index];
    const task = (
      await query
        .selectFrom('crmTasks')
        .select('id')
        .where(
          run.record === 'leads' ? 'leadId' : 'opportunityId',
          '=',
          toText(record.id),
        )
        .orderBy('dueAt', 'asc')
        .orderBy('id', 'asc')
        .execute()
    )[run.nth];
    if (!task) continue;
    const id = toText(task.id);
    await teamRun('tasks', id, await ownerOf('crmTasks', id), run, {
      result: dated(run.result),
    });
  }
  // A few runs the model did not answer in time, as a run that timed out
  // is kept: a lead's when its company changed, a deal's after a task.
  for (const [entity, index, day, trigger] of [
    ['leads', 9, -15, 'companyChanged'],
    ['opportunities', 28, -10, 'taskDone'],
  ] as const) {
    const id = toText(
      entity === 'leads' ? leads[index].id : opportunities[index].id,
    );
    await teamRun(
      entity,
      id,
      await ownerOf(entity === 'leads' ? 'crmLeads' : 'crmOpportunities', id),
      { day, hour: 14, minute: 10, status: 'failed' },
      { trigger, error: 'timedOut' },
    );
  }
}

// The companies' signals (company-signals.ts), with their timeline lines,
// as a check would have left them: real, neutral events a search found
// on them, with their real sources and dates. Each company's signals of
// one day came from one daily check, logged as the check logs it
// (crmSignalChecks, which the Agents page's Company signals counts as
// its runs) and remembered as the company's last check.

async function populateSignals(
  { query, at, companies_, project }: DemoContext,
  projects: Projects,
) {
  const checks = new Map<string, string>();
  for (const signal of project.signals) {
    const companyId = toText(
      typeof signal.company === 'number'
        ? companies_[signal.company]?.id
        : projects[signal.company].id,
    );
    const createdAt = at(-signal.foundDaysAgo, 9, 30);
    const occurredOn = signal.occurredOn;
    const id = randomUUID();
    const runId = randomUUID();
    const checkKey = `${companyId} ${createdAt}`;
    let checkId = checks.get(checkKey);
    if (!checkId) {
      checkId = randomUUID();
      checks.set(checkKey, checkId);
      const found = project.signals.filter(
        (other) =>
          other.company === signal.company &&
          other.foundDaysAgo === signal.foundDaysAgo,
      ).length;
      await query
        .insertInto('crmSignalChecks')
        .values({
          id: checkId,
          companyId,
          trigger: 'daily',
          actorId: null,
          status: 'found',
          found,
          followUps: 0,
          error: null,
          createdAt,
        })
        .execute();
      const company = await query
        .selectFrom('crmCompanies')
        .select('signalsCheckedAt')
        .where('id', '=', companyId)
        .executeTakeFirst();
      const last = company?.signalsCheckedAt
        ? toText(company.signalsCheckedAt)
        : '';
      if (!last || Date.parse(last) < Date.parse(createdAt))
        await query
          .updateTable('crmCompanies')
          .set({ signalsCheckedAt: createdAt })
          .where('id', '=', companyId)
          .execute();
    }
    await query
      .insertInto('crmSignals')
      .values({
        id,
        companyId,
        type: signal.type,
        title: signal.title,
        summary: signal.summary,
        occurredOn,
        sources: JSON.stringify(signal.sources),
        eventKey: eventKey(signal.type, occurredOn, signal.title),
        status: signal.status,
        runId,
        checkId,
        decidedById: null,
        decidedAt: null,
        createdAt,
        updatedAt: createdAt,
      })
      .execute();
    await query
      .insertInto('crmHistory')
      .values({
        id: runId,
        entity: 'companies',
        recordId: companyId,
        actorId: 'system',
        action: 'signal',
        source: 'ai',
        toValue: signal.type,
        changes: JSON.stringify({
          signalId: id,
          type: signal.type,
          title: signal.title,
          occurredOn,
          source: signal.sources[0] ?? null,
        }),
        createdAt,
      })
      .execute();
  }

  // The other checks of the past month, as the daily pass makes them: each
  // company it watches (one with an open deal, or switched on) looked at
  // once a week, on a day of its own, most finding nothing new and two
  // whose search timed out. None falls within a week after a check that
  // found something, the weekly round that check took, and each
  // company's last check is remembered, so the pass picks up from there.
  const dealCompanies = new Set(
    (
      await query
        .selectFrom('crmOpportunities')
        .select('companyId')
        .where('stage', 'not in', ['won', 'lost'])
        .where('companyId', 'is not', null)
        .execute()
    ).map((row) => toText(row.companyId)),
  );
  const watchedCompanies = (
    await query
      .selectFrom('crmCompanies')
      .select(['id', 'signalsWatched', 'signalsCheckedAt'])
      .orderBy('createdAt', 'asc')
      .orderBy('id', 'asc')
      .execute()
  ).filter((row) => row.signalsWatched || dealCompanies.has(toText(row.id)));
  const foundOn = new Map<string, number[]>();
  for (const signal of project.signals) {
    const companyId = toText(
      typeof signal.company === 'number'
        ? companies_[signal.company]?.id
        : projects[signal.company].id,
    );
    foundOn.set(companyId, [
      ...(foundOn.get(companyId) ?? []),
      -signal.foundDaysAgo,
    ]);
  }
  let weekly = 0;
  for (const [place, company] of watchedCompanies.entries()) {
    const companyId = toText(company.id);
    const found = foundOn.get(companyId) ?? [];
    let last = company.signalsCheckedAt ? toText(company.signalsCheckedAt) : '';
    for (let day = -1 - (place % 7); day >= -30; day -= 7) {
      if (found.some((other) => Math.abs(day - other) < 7)) continue;
      weekly += 1;
      // The 5th and the 17th timed out, as a slow search does.
      const failed = weekly === 5 || weekly === 17;
      const createdAt = at(day, 8, 5 + (place % 50));
      await query
        .insertInto('crmSignalChecks')
        .values({
          id: randomUUID(),
          companyId,
          trigger: 'daily',
          actorId: null,
          status: failed ? 'failed' : 'nothing',
          found: 0,
          followUps: 0,
          error: failed ? 'The operation was aborted due to timeout' : null,
          createdAt,
        })
        .execute();
      if (!last || Date.parse(last) < Date.parse(createdAt)) last = createdAt;
    }
    if (last)
      await query
        .updateTable('crmCompanies')
        .set({ signalsCheckedAt: last })
        .where('id', '=', companyId)
        .execute();
  }
}

async function populateMail(
  {
    query,
    actor,
    language,
    text,
    options,
    userIds,
    at,
    contacts,
    opportunities,
    leads,
    manifest,
    progress,
  }: DemoContext,
  projects: Projects,
  mailboxes?: DemoMailboxes,
) {
  setDemoMailLanguage(language);
  // The demo mailboxes: the messages first, which the plugin reads as soon
  // as a mailbox connects, then a mailbox for each demo account and the
  // importer, holding the conversations of the records they own.
  if (mailboxes) {
    const people = await query
      .selectFrom('user')
      .select(['id', 'username', 'email', 'name'])
      .where('id', 'in', [actor.id, ...Object.values(userIds)])
      .execute();
    // Every demo mailbox is at the demo's own domain, the importer's too:
    // a demo mailbox sends only to the demo's addresses, and one at the
    // importer's real address would collide with their real mailbox.
    const mailboxOf = (id: string, name?: string): DemoMailbox => {
      const person = people.find((p) => toText(p.id) === id);
      const username = toText(person?.username ?? '') || id;
      return {
        address: `${username.toLowerCase()}@demo.example`,
        name: name ?? (toText(person?.name ?? '') || username),
      };
    };
    const seatName = (seat: DemoSeat): string => text.accounts[seat].name;
    const seat = (key: DemoSeat): DemoMailbox =>
      mailboxOf(userIds[key], seatName(key));
    const own = mailboxOf(actor.id);
    const demoSeats = {
      manager: {
        ...seat('manager'),
        address: `${text.accounts.manager.username}@demo.example`,
      },
      secondManager: {
        ...seat('secondManager'),
        address: `${text.accounts.secondManager.username}@demo.example`,
      },
      firstSeller: {
        ...seat('firstSeller'),
        address: `${text.accounts.firstSeller.username}@demo.example`,
      },
      secondSeller: {
        ...seat('secondSeller'),
        address: `${text.accounts.secondSeller.username}@demo.example`,
      },
    };
    const ownerBox = (id: string): DemoMailbox =>
      id === actor.id
        ? own
        : (Object.entries(userIds)
            .map(([key, value]) =>
              value === id ? demoSeats[key as DemoSeat] : undefined,
            )
            .find(Boolean) ?? own);
    const money = (amount: number): string =>
      new Intl.NumberFormat(language, {
        style: 'currency',
        currency: 'CNY',
        maximumFractionDigits: 0,
      }).format(amount);
    const person = (row: Row): DemoMailbox => ({
      address: toText(row.email).toLowerCase(),
      name: toText(row.name),
    });
    // A deal's conversation with one of its company's contacts.
    const aboutDeal = (
      topic: DemoMailTopic,
      d: number,
      contact: 0 | 1,
      lastDay: number,
    ): DemoConversation => {
      const a = deals[d][0];
      return {
        topic,
        owner: ownerBox(toText(opportunities[d].ownerId)),
        other: person(contacts[a][contact]),
        company: text.companies[a].name,
        deal: text.deals[d],
        amount: money(deals[d][1]),
        lastDay,
      };
    };
    const aboutLead = (
      topic: DemoMailTopic,
      i: number,
      lastDay: number,
    ): DemoConversation => ({
      topic,
      owner: ownerBox(toText(leads[i].ownerId)),
      other: person(leads[i]),
      company: toText(leads[i].company),
      lastDay,
    });
    // The importer's projects' threads, each with one of the deal's
    // people; SF Express's lead is new and has none.
    const aboutProject = (): DemoConversation[] =>
      (
        [
          [
            'quotation',
            projects.hworldDeal,
            projects.hworldPeople[0],
            680000,
            2,
          ],
          [
            'securityReview',
            projects.hworldDeal,
            projects.hworldPeople[1],
            680000,
            5,
          ],
          [
            'contractClause',
            projects.gacDeal,
            projects.gacPeople[0],
            1200000,
            3,
          ],
          [
            'onboarding',
            projects.newHopeDeal,
            projects.newHopePeople[0],
            360000,
            16,
          ],
          [
            'invoice',
            projects.newHopeDeal,
            projects.newHopePeople[0],
            360000,
            12,
          ],
          // GAC's legal manager on the contract's data security clause.
          ['dataSecurity', projects.gacDeal, projects.gacPeople[1], 1200000, 3],
          // New Hope's project manager, the expansion's interview ahead.
          [
            'interviewPrep',
            projects.expansion,
            projects.newHopePeople[1],
            150000,
            6,
          ],
        ] as const
      ).map(([topic, deal, contact, amount, lastDay]) => ({
        topic,
        owner: own,
        other: person(contact),
        company: toText(
          [projects.hworld, projects.gac, projects.newHope].find(
            (company) => company.id === deal.companyId,
          )?.name,
        ),
        deal: toText(deal.name),
        amount: money(amount),
        lastDay,
      }));
    // Between two people of the team, both keeping a copy.
    const between = (
      topic: DemoMailTopic,
      from: DemoMailbox,
      to: DemoMailbox,
      lastDay: number,
      about: Partial<DemoConversation> = {},
    ): DemoConversation => ({
      topic,
      owner: from,
      other: to,
      internal: true,
      lastDay,
      ...about,
    });
    const dealOf = (d: number): Partial<DemoConversation> => ({
      company: text.companies[deals[d][0]].name,
      deal: text.deals[d],
      amount: money(deals[d][1]),
    });
    // The mail every salesperson gets that concerns no record.
    const everyday = [own, ...Object.values(demoSeats)].flatMap(
      (mailbox): DemoConversation[] =>
        (
          [
            ['newsletter', 'newsletter', 3],
            ['eventInvite', 'events', 6],
            ['release', 'product', 4],
            ['officeNotice', 'office', 2],
          ] as const
        ).map(([topic, sender, lastDay]) => ({
          topic,
          owner: mailbox,
          other: text.mailSenders[sender],
          lastDay,
        })),
    );
    // A customer's last message is at least two days old, so none reads as
    // a reply just received (which would start an AI follow-up), and only
    // working, nurtured and invalid leads have mail (mail would turn a new
    // one working). The closed deals' mail is dated around their closing.
    const conversations: DemoConversation[] = [
      // The open deals, a thread each and the busiest two.
      aboutDeal('quotation', 0, 0, 2),
      aboutDeal('deploymentRequirements', 0, 1, 5),
      aboutDeal('contractClause', 1, 0, 1),
      aboutDeal('vendorOnboarding', 1, 1, 3),
      aboutDeal('discount', 2, 0, 3),
      aboutDeal('securityReview', 2, 1, 6),
      aboutDeal('trialFeedback', 3, 1, 4),
      aboutDeal('clientProject', 28, 0, 3),
      aboutDeal('needsRecap', 4, 0, 2),
      aboutDeal('budgetPaused', 7, 0, 8),
      aboutDeal('discovery', 24, 0, 3),
      aboutDeal('introduction', 25, 1, 1),
      aboutDeal('requirementCall', 26, 0, 2),
      aboutDeal('questionnaire', 27, 0, 4),
      aboutDeal('pocSetup', 28, 1, 6),
      aboutDeal('proposalFollowUp', 29, 0, 5),
      // Won and lost.
      aboutDeal('onboarding', 5, 0, 15),
      aboutDeal('supportQuestion', 5, 1, 6),
      aboutDeal('reconciliation', 22, 1, 5),
      aboutDeal('kickoff', 6, 0, 1),
      aboutDeal('invoice', 6, 0, 2),
      aboutDeal('declined', 8, 0, 21),
      aboutDeal('renewalDeclined', 9, 0, 4),
      aboutDeal('acceptance', 16, 0, 93),
      aboutDeal('tenderWon', 17, 0, 86),
      aboutDeal('requirementGap', 20, 0, 61),
      aboutDeal('goLiveCheck', 22, 0, 30),
      aboutDeal('competitorChosen', 23, 0, 35),
      // The second round's companies: their open deals, then three won.
      aboutDeal('quotation', 30, 0, 3),
      // The deal left to drift: the customer's last word, over two weeks
      // back.
      aboutDeal('securityReview', DRIFTING_DEAL, 1, 17),
      aboutDeal('quotation', 33, 0, 6),
      aboutDeal('contractClause', 36, 0, 2),
      // Bank of Chengdu's last word before its deal was paused, over the
      // companies' stale days back: the overview's quiet company.
      aboutDeal('budgetPaused', 38, 0, 16),
      aboutDeal('quotation', 40, 0, 4),
      aboutDeal('deploymentRequirements', 40, 1, 8),
      aboutDeal('trialFeedback', 42, 1, 5),
      aboutDeal('deploymentRequirements', 44, 1, 4),
      aboutDeal('securityReview', 45, 0, 6),
      aboutDeal('quotation', 49, 0, 5),
      aboutDeal('trialFeedback', 50, 1, 7),
      aboutDeal('contractClause', 53, 0, 3),
      aboutDeal('meeting', 35, 1, 2),
      aboutDeal('meeting', 39, 0, 1),
      aboutDeal('meeting', 48, 1, 2),
      aboutDeal('meeting', 54, 0, 1),
      aboutDeal('onboarding', 37, 0, 127),
      aboutDeal('onboarding', 47, 0, 57),
      aboutDeal('invoice', 51, 0, 72),
      aboutDeal('onboarding', 58, 0, 47),
      // The leads.
      aboutLead('leadMigration', 5, 2),
      aboutLead('firstReply', 6, 2),
      aboutLead('meeting', 7, 3),
      aboutLead('pricing', 8, 9),
      aboutLead('nurtureCheckIn', 9, 20),
      aboutLead('nurtureCase', 10, 25),
      aboutLead('jobSeeker', 11, 10),
      aboutLead('bounce', 12, 12),
      aboutLead('leadTechnical', 13, 2),
      aboutLead('leadBudget', 15, 2),
      // The second round's leads.
      aboutLead('meeting', 16, 2),
      aboutLead('pricing', 19, 16),
      aboutLead('meeting', 21, 4),
      aboutLead('leadBudget', 23, 3),
      aboutLead('nurtureCheckIn', 24, 20),
      aboutLead('firstReply', 26, 3),
      aboutLead('pricing', 28, 15),
      aboutLead('meeting', 29, 6),
      aboutLead('pricing', 32, 12),
      aboutLead('firstReply', 34, 5),
      aboutLead('meeting', 36, 4),
      aboutLead('nurtureCheckIn', 37, 24),
      // The importer's projects.
      ...aboutProject(),
      // Between colleagues.
      between('internal', demoSeats.secondManager, demoSeats.manager, 2, {
        deal: text.deals[3],
      }),
      between(
        'discountPrep',
        ownerBox(toText(opportunities[2].ownerId)),
        demoSeats.manager,
        3,
        dealOf(2),
      ),
      between(
        'forecast',
        demoSeats.manager,
        ownerBox(toText(opportunities[1].ownerId)),
        1,
        dealOf(1),
      ),
      between(
        'handover',
        ownerBox(toText(leads[7].ownerId)),
        ownerBox(toText(leads[13].ownerId)),
        2,
        { company: toText(leads[7].company) },
      ),
      ...everyday,
    ].filter(
      // A conversation with oneself, should two parts fall to one person.
      (conversation) =>
        conversation.owner.address !== conversation.other.address,
    );
    // A store an interrupted removal left behind gives way to this one.
    await query
      .deleteFrom('crmSettings')
      .where('id', '=', DEMO_MAIL_ROW)
      .execute();
    await query
      .insertInto('crmSettings')
      .values({
        id: DEMO_MAIL_ROW,
        value: JSON.stringify(buildDemoMail(text, conversations, at)),
        updatedAt: new Date(),
      })
      .execute();
    const owners: [string, DemoMailbox][] = [
      [actor.id, own],
      ...(Object.entries(userIds) as [DemoSeat, string][]).map(
        ([key, id]): [string, DemoMailbox] => [id, demoSeats[key]],
      ),
    ];
    manifest.mailAccounts = [];
    for (const [index, [userId, mailbox]] of owners.entries()) {
      const accountId = await mailboxes
        .connect(userId, mailbox)
        .catch((error: unknown) => {
          if (options.strict) throw error;
          return undefined;
        });
      if (accountId) manifest.mailAccounts.push({ userId, accountId });
      // The mailboxes take the longest, the plugin copying each one's mail.
      await progress(70 + Math.round(((index + 1) / owners.length) * 20));
    }
  }
}

async function populateNotifications(
  {
    query,
    service,
    actor,
    text,
    options,
    owner,
    managerActor,
    started,
    timeZone,
    at,
    track,
    poolNotices,
    manifest,
    project,
  }: DemoContext,
  projects: Projects,
) {
  // The import runs quietly (populateDemo): a demo inbox full of "assigned
  // to you" would drown what the demo is meant to show; the past month's
  // notifications are sent and dated afterwards (tellTeam). What the importer is
  // told of, as it happens now, the manager writing: a comment on H World's
  // deal that @-mentions them, a reply to their own comment on GAC's, and a
  // task on New Hope given to them, each sent to their inbox at once.
  await service.aloud(() => tellImporter());
  async function tellImporter(): Promise<void> {
    const ownName =
      toText(
        (
          await query
            .selectFrom('user')
            .select(['name', 'username'])
            .where('id', '=', actor.id)
            .executeTakeFirst()
        )?.name ?? '',
      ) || actor.id;
    await service.addComment(
      managerActor,
      'opportunities',
      toText(projects.hworldDeal.id),
      project.hworld.mention.replace('{{name}}', ownName),
      [actor.id],
    );
    await service.addComment(
      managerActor,
      'opportunities',
      toText(projects.gacDeal.id),
      project.gac.reply,
      [],
      projects.gacNote,
    );
    await service.mutate(managerActor, async (prepared, q) => {
      track(
        'tasks',
        await service.save(
          prepared,
          'tasks',
          {
            name: project.newHope.renewal,
            companyId: projects.newHope.id,
            opportunityId: projects.newHopeDeal.id,
            ownerId: owner.id,
            dueAt: at(4, 10),
            status: 'open',
            description: text.taskDescription,
          },
          undefined,
          q,
        ),
      );
    });
  }

  // The team's month of notifications (since 2026-12-03): what the inbox
  // told each of them over the past weeks, drawn from what the dataset
  // holds, as the CRM sends it: a task about to start, a reply to a comment
  // of theirs, an approval submitted to them or decided on theirs, a signal
  // on a company they sell to, a new lead or deal given to them. Sent
  // through the CRM's own delivery, with the live sends' kinds and keys (so
  // the reminder pass sends none of them again), then dated when it
  // happened: those since yesterday unread, the rest read a few hours
  // after. Without the in-app plugin, or in tests, none is sent.
  const deliver = service.deliver;
  if (deliver && options.inbox) await tellTeam(deliver, options.inbox);
  async function tellTeam(
    send: (message: CrmMessage) => Promise<boolean>,
    inbox: DemoInbox,
  ): Promise<void> {
    const iso = (value: unknown): string =>
      value instanceof Date ? value.toISOString() : toText(value);
    const later = (value: string, minutes: number): string =>
      new Date(Date.parse(value) + minutes * 60000).toISOString();
    const ids = (entity: string): string[] =>
      manifest.records.filter((r) => r.entity === entity).map((r) => r.id);
    const since = at(-30, 0);
    // Before the import began: what tellImporter sends now is not of them.
    const until = started;
    const notices: { message: CrmMessage; at: string }[] = [];
    const tell = (when: string, message: CrmMessage): void => {
      if (message.recipientId && when >= since && when < until)
        notices.push({ message, at: when });
    };
    const inList = async (
      entity: string,
      read: (chunk: string[]) => Promise<Row[]>,
    ): Promise<Row[]> => {
      const all = ids(entity);
      const rows: Row[] = [];
      for (let start = 0; start < all.length; start += 400)
        rows.push(...(await read(all.slice(start, start + 400))));
      return rows;
    };

    // The lead pool's warnings and recalls (stagePool).
    for (const { at: when, message } of poolNotices) tell(when, message);

    // A task with an hour, reminded of before it starts.
    const reminder = (await service.settings()).taskReminderMinutes;
    for (const task of await inList('tasks', (chunk) =>
      query
        .selectFrom('crmTasks')
        .select(['id', 'ownerId', 'dueAt', 'internalParticipants'])
        .where('id', 'in', chunk)
        .execute(),
    )) {
      const dueAt = iso(task.dueAt);
      if (!dueAt || isEndOfDay(new Date(dueAt), timeZone)) continue;
      for (const user of new Set([
        toText(task.ownerId),
        ...array(task.internalParticipants).map(toText),
      ]))
        tell(later(dueAt, -reminder), {
          entity: 'tasks',
          recordId: toText(task.id),
          recipientId: user,
          event: 'starting',
          key: `task:${toText(task.id)}:${dueAt}:${user}`,
        });
    }

    // A reply, to whoever wrote the comment it answers.
    const recordIds = manifest.records.map((r) => r.id);
    const replies: Row[] = [];
    for (let start = 0; start < recordIds.length; start += 400)
      replies.push(
        ...(await query
          .selectFrom('crmHistory')
          .select([
            'id',
            'entity',
            'recordId',
            'actorId',
            'replyToId',
            'createdAt',
          ])
          .where('action', '=', 'comment')
          .where('replyToId', 'is not', null)
          .where('recordId', 'in', recordIds.slice(start, start + 400))
          .execute()),
      );
    for (const reply of replies) {
      const answered = await query
        .selectFrom('crmHistory')
        .select('actorId')
        .where('id', '=', toText(reply.replyToId))
        .executeTakeFirst();
      const recipientId = toText(answered?.actorId);
      if (!recipientId || recipientId === toText(reply.actorId)) continue;
      const entity = toText(reply.entity) as Entity;
      tell(iso(reply.createdAt), {
        entity,
        recordId: toText(reply.recordId),
        recipientId,
        event: 'replied',
        key: `record-notification:${entity}:${toText(reply.recordId)}:replied:${recipientId}:${toText(reply.id)}`,
        commentId: toText(reply.id),
      });
    }

    // An approval, submitted to its approver, then decided for its applicant.
    for (const approval of await inList('approvals', (chunk) =>
      query
        .selectFrom('crmApprovals')
        .select([
          'id',
          'ownerId',
          'approverId',
          'status',
          'submittedAt',
          'decidedAt',
        ])
        .where('id', 'in', chunk)
        .execute(),
    )) {
      const id = toText(approval.id);
      const submitted = iso(approval.submittedAt);
      if (submitted && toText(approval.approverId) !== toText(approval.ownerId))
        tell(submitted, {
          entity: 'approvals',
          recordId: id,
          recipientId: toText(approval.approverId),
          event: 'pending',
          key: `approval-notification:${id}:pending:${submitted}`,
        });
      const decided = iso(approval.decidedAt);
      const event = toText(approval.status);
      if (decided && ['approved', 'rejected'].includes(event))
        tell(decided, {
          entity: 'approvals',
          recordId: id,
          recipientId: toText(approval.ownerId),
          event,
          key: `approval-notification:${id}:${event}:${decided}`,
        });
    }

    // A signal, to the company's owner and its open deals' owners.
    for (const signal of await inList('companies', (chunk) =>
      query
        .selectFrom('crmSignals')
        .select(['id', 'companyId', 'createdAt'])
        .where('companyId', 'in', chunk)
        .execute(),
    )) {
      const companyId = toText(signal.companyId);
      const people = new Set<string>();
      const company = await query
        .selectFrom('crmCompanies')
        .select('ownerId')
        .where('id', '=', companyId)
        .executeTakeFirst();
      if (company?.ownerId) people.add(toText(company.ownerId));
      for (const deal of await query
        .selectFrom('crmOpportunities')
        .select('ownerId')
        .where('companyId', '=', companyId)
        .where('stage', 'not in', ['won', 'lost'])
        .execute())
        if (deal.ownerId) people.add(toText(deal.ownerId));
      for (const recipientId of people)
        tell(iso(signal.createdAt), {
          entity: 'companies',
          recordId: companyId,
          recipientId,
          event: 'signal',
          key: `signal:${toText(signal.id)}:${recipientId}`,
        });
    }

    // A new lead or deal the importer's team was given: the sellers' and
    // the manager's, never the importer's own.
    for (const entity of ['leads', 'opportunities'] as const)
      for (const record of await inList(entity, (chunk) =>
        query
          .selectFrom(definitions[entity].table)
          .select(['id', 'ownerId', 'createdAt'])
          .where('id', 'in', chunk)
          .execute(),
      )) {
        const recipientId = toText(record.ownerId);
        if (recipientId === actor.id) continue;
        const created = iso(record.createdAt);
        tell(later(created, 5), {
          entity,
          recordId: toText(record.id),
          recipientId,
          event: 'assigned',
          key: `record-notification:${entity}:${toText(record.id)}:assigned:${recipientId}:${created}`,
        });
      }

    // Oldest first, as they came; read a few hours after, but for those
    // since yesterday.
    notices.sort((a, b) => a.at.localeCompare(b.at));
    const fresh = at(-1, 0);
    const sent: { key: string; at: string; readAt: string | null }[] = [];
    for (const [index, { message, at: when }] of notices.entries())
      if (await send(message)) {
        const readAt = later(when, 60 + (index % 5) * 75);
        sent.push({
          key: message.key,
          at: when,
          readAt: when >= fresh || readAt >= until ? null : readAt,
        });
      }
    await inbox.backdate(sent);
  }
}

// The importer's conversations with the assistant about their projects,
// each a few minutes long, over the last days; H World's the latest, so
// it heads the list and the demo site's ✨ opens it.

async function populateChats(
  { actor, at, manifest, project }: DemoContext,
  projects: Projects,
  chats?: DemoChats,
) {
  if (chats) {
    manifest.chats = [];
    const when: readonly [number, number][] = [
      [-1, 18],
      [-2, 9.5],
      [-1, 11],
      [-1, 17],
    ];
    for (const [index, chat] of project.chats.entries()) {
      const [day, hour] = when[index] ?? [-1, 9];
      const about = [projects.hworldDeal, null, projects.gacDeal, projects.sf][
        index
      ];
      const kind = about === projects.sf ? 'leads' : 'opportunities';
      const id = await chats
        .create(actor.id, {
          title: chat.title,
          ...(about
            ? {
                context: {
                  kind,
                  id: toText(about.id),
                  title: toText(about.name),
                  path: `/${kind}/${toText(about.id)}`,
                },
              }
            : {}),
          messages: chat.messages.map((message, place) => ({
            ...message,
            at: at(day, hour, place * 2),
          })),
        })
        .catch(() => undefined);
      if (id) manifest.chats.push(id);
    }
  }
}

// A dedicated Demo Mode clear removes all business rows, including visitor additions.
// Its importer stays outside that dataset, so undo only the role this import granted.
export async function restoreDemoImporter(service: CrmService, value: unknown) {
  const manifest = parseManifest(value);
  if (!manifest?.importerManager || !manifest.ownerId) return;
  await service.authz.permissionSets.replaceSubjectAssignments({
    subject: { type: 'user', id: manifest.ownerId },
    managedPermissionSets: [roleKey('sales-manager')],
    permissionSets: [],
  });
}

// A failed or abandoned sample import shares its database with real records.
// Only the manifest's own artifacts can be taken back here.
export async function cleanupDemoArtifacts(
  service: CrmService,
  manifest: Manifest | undefined,
  mailboxes?: DemoMailboxes,
  chats?: DemoChats,
  whatsapp?: WhatsAppService,
) {
  setDemoMailLanguage(undefined);
  if (manifest) {
    await restoreDemoImporter(service, manifest);
    if (mailboxes)
      for (const { userId, accountId } of manifest.mailAccounts ?? [])
        await mailboxes.remove(userId, accountId).catch(() => undefined);
    if (chats && manifest.chats?.length)
      await chats.remove(manifest.chats).catch(() => undefined);
    await deleteRecords(service, manifest);
    await removeDemoCustomFields(service.database);
    if (manifest.whatsapp?.fileIds?.length)
      await whatsapp?.removeDemoFiles(manifest.whatsapp.fileIds);
  }
  await service.database
    .query()
    .deleteFrom('crmSettings')
    .where('id', 'in', [DEMO_MARKER, DEMO_MAIL_ROW])
    .execute();
}

// Deletes the rows a manifest records, with their history and queued
// messages, in dependency order: a failed import's own, and in the tests,
// a finished one's.
async function deleteRecords(
  service: CrmService,
  manifest: Manifest,
): Promise<void> {
  const byEntity = new Map<string, string[]>();
  for (const record of manifest.records) {
    const list = byEntity.get(record.entity) ?? [];
    list.push(record.id);
    byEntity.set(record.entity, list);
  }
  const all = manifest.records.map((r) => r.id);
  await service.database.transaction(async ({ query: q }) => {
    if (all.length) {
      await q.deleteFrom('crmHistory').where('recordId', 'in', all).execute();
    }
    // The companies' signals (company-signals.ts) go with them.
    const companies = byEntity.get('companies') ?? [];
    if (companies.length)
      await q
        .deleteFrom('crmSignals')
        .where('companyId', 'in', companies)
        .execute();
    if (companies.length)
      await q
        .deleteFrom('crmSignalChecks')
        .where('companyId', 'in', companies)
        .execute();
    // The approvals' lifecycle log (server/lifecycles/approvals.ts) goes
    // with them, and so do the rule each froze and the rule each move ran
    // under (keyed by the library's identities, under the CRM's scope).
    const approvals = byEntity.get('approvals') ?? [];
    if (approvals.length) {
      await q
        .deleteFrom('lifecycleParameterSnapshots')
        .where(
          'id',
          'in',
          approvals.map((id) =>
            parameterIdentity(LIFECYCLE_PARAMETER_SCOPE, 'approvals', id),
          ),
        )
        .execute();
      await q
        .deleteFrom('lifecycleParameterUsages')
        .where(
          'recordKey',
          'in',
          approvals.map((id) =>
            parameterIdentity(LIFECYCLE_PARAMETER_SCOPE, 'approvals', id),
          ),
        )
        .execute();
      await q
        .deleteFrom('lifecycleEffectRuns')
        .where('lifecycle', '=', 'approvals')
        .where('recordId', 'in', approvals)
        .execute();
      await q
        .deleteFrom('lifecycleTransitions')
        .where('lifecycle', '=', 'approvals')
        .where('recordId', 'in', approvals)
        .execute();
    }
    for (const [entity, table] of [
      ['tasks', 'crmTasks'],
      ['approvals', 'crmApprovals'],
      // Money received goes before the documents it pays, and documents
      // before the companies, contacts and deals they name.
      ['payments', 'crmPayments'],
      ['salesDocuments', 'crmSalesDocuments'],
      ['products', 'crmProducts'],
      ['exchangeRates', 'crmExchangeRates'],
      ['opportunities', 'crmOpportunities'],
      ['contacts', 'crmContacts'],
      ['leads', 'crmLeads'],
      ['companies', 'crmCompanies'],
    ] as const) {
      const ids = byEntity.get(entity) ?? [];
      if (ids.length)
        await q.deleteFrom(table).where('id', 'in', ids).execute();
    }
    if (manifest.whatsapp) await removeDemoWhatsApp(q, manifest.whatsapp);
    // A WhatsApp customer someone linked to a demo lead or contact is
    // unlinked again, its record gone.
    for (const [entity, column] of [
      ['leads', 'leadId'],
      ['contacts', 'contactId'],
    ] as const) {
      const ids = byEntity.get(entity) ?? [];
      if (ids.length)
        await q
          .updateTable('crmWaContacts')
          .set({
            state: 'unlinked',
            leadId: null,
            contactId: null,
            matchedBy: null,
            updatedAt: new Date().toISOString(),
          })
          .where(column, 'in', ids)
          .execute();
    }
  });
}
