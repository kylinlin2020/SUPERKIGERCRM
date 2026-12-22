import type { I18nRuntime } from '@nocobase/i18n';
import type { Row } from '@nocobase/db';
import type { ServiceContainer } from '@nocobase/service-provider';
import {
  notificationKindRegistryToken,
  type NotificationI18nText,
  type NotificationKindDefinition,
} from '@nocobase/app-plugin-notification/server';

import { notificationLocales } from '../../locales/crm-notifications/index.js';
import {
  crmNotificationContent,
  crmNotificationLabels,
} from './notification-content.js';
import { toText, type Entity } from './schema.js';
import { titleOf } from './titles.js';

// The CRM's notifications as notification kinds of the Notification plugin
// (System settings › Messages › Notifications › Kinds, and each person's
// Personal settings › Notifications), one kind per message the CRM sends
// (service.ts sendMessage, through CrmProvider's deliver, which calls
// notify() with the kind of the message's event). Each kind renders, in the
// recipient's language, through the builder the preview uses
// (notification-content.ts): the record's kind and its name come in the
// send's data; the preview renders synthetic records only and reads no
// record, user or setting. The in-app channel is required, so the inbox stays
// complete; no other channel is offered. A change to a message, its trigger
// or its recipients is made here.
//
// Not in the directory:
// - `whatsapp` and `whatsappNew`: nothing queues them since 2026-10-16; the
//   rows queued before in the former outbox are not sent any more.
// - The Users plugin's invitation mail registers itself (`users.invitation`).
// - The Authentication plugin's password reset mail: the plugin's own
//   builder or callback, not enumerable here (the template's directory does
//   not register it either).
// - Mail a confirmed AI plan sends (plans/engine.ts sendMail), mail written in
//   the Mail plugin and WhatsApp replies: authored per message by a person or
//   the AI, not a system template.

const CONTRIBUTOR = 'crm';

// The kinds' category, name, trigger and recipients as the inbox and the
// Notification plugin's settings pages show them: by key, in the reader's
// language, from the CRM's client copy (`admin.notificationTemplates` in
// client/locales/crm, in every language), the English here the fallback.
const CATEGORY_KEYS: Readonly<Record<string, string>> = {
  records: 'records',
  tasks: 'tasks',
  comments: 'comments',
  'company-signals': 'signals',
  approvals: 'approvals',
};
const worded = (path: string, defaultValue: string): NotificationI18nText => ({
  ns: 'crm',
  key: `crm.admin.notificationTemplates.${path}`,
  defaultValue,
});
// `crm.record-assigned` → `recordAssigned`.
const itemKey = (id: string): string =>
  id
    .replace(/^crm\./, '')
    .replace(/-([a-z])/g, (_, letter: string) => letter.toUpperCase());

const LANGUAGE_POLICY =
  "Each recipient's own language, as they chose it in their settings, otherwise the application's default language. The interface language of whoever caused the message does not change it; the preview language chooses which of these is shown.";

// What every message is held to besides its own switch (sendMessage and
// CrmProvider's deliver).
const ALWAYS =
  'Never sent to the person who made the change, for a record that no longer exists, or to a disabled account; sent only while the recipient may still read the record, and once per message.';

const switchRule = (label: string): string =>
  `Sent while Settings → General → Reminders → ${label} is on (the default). ${ALWAYS}`;

const NAME = {
  name: 'name',
  description:
    'The record as the pages name it: a lead or a contact "name / company", an opportunity "company / name", anything else its name. The body is this alone; the inbox links it to the record.',
};
const OBJECT_VARIABLES = [
  {
    name: 'entity',
    description:
      'The kind of record, by its own name in the recipient language (Lead, Opportunity, Company, Contact, Task, Approval).',
  },
  {
    name: 'record',
    description:
      'The kind of record inside a sentence ("a lead"), for the languages whose title needs it.',
  },
  NAME,
];

// Synthetic records only, named the way titleOf names real ones.
const EXAMPLE_COMPANY_ID = 'example-company';
const EXAMPLE_COMPANIES = { [EXAMPLE_COMPANY_ID]: 'Example Trading Co.' };
const samples = {
  lead: {
    entity: 'leads',
    record: { name: 'Avery Sample', company: 'Example Trading Co.' },
  },
  task: { entity: 'tasks', record: { name: 'Sample kickoff call' } },
  opportunity: {
    entity: 'opportunities',
    record: { name: 'Sample renewal', companyId: EXAMPLE_COMPANY_ID },
  },
  contact: {
    entity: 'contacts',
    record: { name: 'Jordan Example', companyId: EXAMPLE_COMPANY_ID },
  },
  company: { entity: 'companies', record: { name: 'Example Trading Co.' } },
  approval: {
    entity: 'approvals',
    record: { name: 'Sample discount request' },
  },
} satisfies Record<string, { entity: Entity; record: Row }>;

interface Scenario {
  readonly event: string;
  readonly id: string;
  readonly category: string;
  // The stable key the inbox filters by, kept when the category's name changes.
  readonly categoryKey: string;
  readonly name: string;
  readonly trigger: string;
  readonly recipients: string;
  readonly businessRule: string;
  readonly sample: { entity: Entity; record: Row };
}

const scenarios: readonly Scenario[] = [
  {
    event: 'assigned',
    id: 'crm.record-assigned',
    category: 'Records',
    categoryKey: 'records',
    name: 'Record assigned',
    trigger:
      'A lead, opportunity, company, contact, task or approval is saved with a different owner than before, a new record created for someone else included.',
    recipients: 'The new owner.',
    businessRule: switchRule('Record change notifications'),
    sample: samples.lead,
  },
  {
    event: 'poolSoon',
    id: 'crm.lead-pool-soon',
    category: 'Records',
    categoryKey: 'records',
    name: 'Lead returns to the pool tomorrow',
    trigger:
      "The daily lead pool recall finds a lead that will have stalled by its next pass: no contact for the stalled leads' days and nothing planned. A contact or a planned task that day keeps it.",
    recipients: "The lead's owner.",
    businessRule: `Sent while Settings → General → Defaults → Stalled leads return to the lead pool is on (off by default) and Record change notifications is on. Once each time the lead goes quiet. ${ALWAYS}`,
    sample: samples.lead,
  },
  {
    event: 'pooled',
    id: 'crm.lead-pooled',
    category: 'Records',
    categoryKey: 'records',
    name: 'Lead returned to the pool',
    trigger:
      'The daily lead pool recall takes back a stalled lead, or someone who may assign records gives a lead back to the pool.',
    recipients: 'The owner the lead had.',
    businessRule: `${switchRule('Record change notifications')} Once each time the lead enters the pool.`,
    sample: samples.lead,
  },
  {
    event: 'invited',
    id: 'crm.task-invited',
    category: 'Tasks',
    categoryKey: 'tasks',
    name: 'Added to a task',
    trigger: "A person is added to a task's internal participants.",
    recipients: 'Each internal participant added.',
    businessRule: switchRule('Record change notifications'),
    sample: samples.task,
  },
  {
    event: 'removed',
    id: 'crm.task-removed',
    category: 'Tasks',
    categoryKey: 'tasks',
    name: 'Removed from a task',
    trigger: "A person is removed from a task's internal participants.",
    recipients: 'Each internal participant removed.',
    businessRule: switchRule('Record change notifications'),
    sample: samples.task,
  },
  {
    event: 'cancelled',
    id: 'crm.task-cancelled',
    category: 'Tasks',
    categoryKey: 'tasks',
    name: 'Task cancelled',
    trigger: 'A task is saved as cancelled.',
    recipients:
      'Each internal participant who stays on the task (the owner is not told).',
    businessRule: switchRule('Record change notifications'),
    sample: samples.task,
  },
  {
    event: 'rescheduled',
    id: 'crm.task-rescheduled',
    category: 'Tasks',
    categoryKey: 'tasks',
    name: 'Task rescheduled',
    trigger: 'A task that is not cancelled is saved with a different time.',
    recipients:
      'Each internal participant who stays on the task (the owner is not told).',
    businessRule: switchRule('Record change notifications'),
    sample: samples.task,
  },
  {
    event: 'starting',
    id: 'crm.task-starting',
    category: 'Tasks',
    categoryKey: 'tasks',
    name: 'Task coming up',
    trigger:
      'The reminder pass, every half minute, finds an open task with a time (not a date alone) starting within the lead time set under Reminders.',
    recipients: 'The task owner and each internal participant.',
    businessRule: `${switchRule('Task reminders')} Once per task, start time and person.`,
    sample: samples.task,
  },
  {
    event: 'mentioned',
    id: 'crm.comment-mentioned',
    category: 'Comments',
    categoryKey: 'comments',
    name: 'Mentioned in a comment',
    trigger:
      'A comment on a record @-mentions a colleague, when it is written or when an edit adds the mention.',
    recipients: 'Each active colleague the comment newly mentions.',
    businessRule: `${switchRule('Comment notifications')} Once per comment and person.`,
    sample: samples.opportunity,
  },
  {
    event: 'replied',
    id: 'crm.comment-replied',
    category: 'Comments',
    categoryKey: 'comments',
    name: 'Reply in a comment thread',
    trigger: 'Someone replies to a comment, or to a reply, on a record.',
    recipients:
      'Everyone who has written in the thread, except those the reply mentions, who are told of the mention instead.',
    businessRule: `${switchRule('Comment notifications')} Once per reply and person.`,
    sample: samples.contact,
  },
  {
    event: 'signal',
    id: 'crm.company-signal',
    category: 'Company signals',
    categoryKey: 'company-signals',
    name: 'Company news',
    trigger:
      "The company signals check records news the AI's web search found about a company.",
    recipients: "The company's owner and the owners of its open opportunities.",
    businessRule: `${switchRule('Record change notifications')} Once per signal and person; opens the company's signals.`,
    sample: samples.company,
  },
  {
    event: 'pending',
    id: 'crm.approval-pending',
    category: 'Approvals',
    categoryKey: 'approvals',
    name: 'Approval requested',
    trigger: 'An approval request is submitted.',
    recipients: 'The approver.',
    businessRule: switchRule('Approval notifications'),
    sample: samples.approval,
  },
  {
    event: 'withdrawn',
    id: 'crm.approval-withdrawn',
    category: 'Approvals',
    categoryKey: 'approvals',
    name: 'Approval request withdrawn',
    trigger: 'The applicant withdraws a submitted approval request.',
    recipients: 'The approver.',
    businessRule: switchRule('Approval notifications'),
    sample: samples.approval,
  },
  {
    event: 'approved',
    id: 'crm.approval-approved',
    category: 'Approvals',
    categoryKey: 'approvals',
    name: 'Approval request approved',
    trigger: 'The approver approves a request.',
    recipients: 'The applicant (the request owner).',
    businessRule: switchRule('Approval notifications'),
    sample: samples.approval,
  },
  {
    event: 'rejected',
    id: 'crm.approval-rejected',
    category: 'Approvals',
    categoryKey: 'approvals',
    name: 'Approval request rejected',
    trigger: 'The approver rejects a request.',
    recipients: 'The applicant (the request owner).',
    businessRule: switchRule('Approval notifications'),
    sample: samples.approval,
  },
];

// The registered ids, for the tests and documentation.
export const crmNotificationTemplateIds: readonly string[] = scenarios.map(
  (scenario) => scenario.id,
);

// The kind a message of this event is sent as, and back: the inbox reads the
// event of a notification from its kind (notices.ts).
export const crmNotificationKindOf = (event: string): string | undefined =>
  scenarios.find((scenario) => scenario.event === event)?.id;
export const crmNotificationEventOf = (kind: string): string | undefined =>
  scenarios.find((scenario) => scenario.id === kind)?.event;

// Registers every kind; returns the release to call at shutdown, or nothing
// when the Notification plugin is not installed.
export function registerCrmNotificationTemplates(input: {
  container: ServiceContainer;
  i18n: I18nRuntime;
}): (() => void) | undefined {
  const { container, i18n } = input;
  if (!container.has(notificationKindRegistryToken)) return undefined;
  const registry = container.resolve(notificationKindRegistryToken);
  const locales = Object.keys(notificationLocales);
  const translate = async (locale: string) => {
    // The application's own locale modules.
    await i18n.ensureLocaleLoaded(locale);
    return i18n.getFixedT('crm-notifications', locale);
  };
  const definition = (scenario: Scenario): NotificationKindDefinition => ({
    id: scenario.id,
    contributor: CONTRIBUTOR,
    category: worded(
      `categories.${CATEGORY_KEYS[scenario.categoryKey] ?? scenario.categoryKey}`,
      scenario.category,
    ),
    categoryKey: scenario.categoryKey,
    name: worded(`items.${itemKey(scenario.id)}.name`, scenario.name),
    trigger: worded(`items.${itemKey(scenario.id)}.trigger`, scenario.trigger),
    recipients: worded(
      `items.${itemKey(scenario.id)}.recipients`,
      scenario.recipients,
    ),
    businessRule: scenario.businessRule,
    locales,
    languagePolicy: LANGUAGE_POLICY,
    variables: OBJECT_VARIABLES,
    channels: { 'in-app': 'required' },
    // A send's data: the record's kind (`leads`…) and its name as the pages
    // name it (CrmProvider's deliver).
    content: async ({ locale, data }) => {
      const t = await translate(locale);
      const entity = toText(data.entity);
      return crmNotificationContent(
        t,
        scenario.event,
        crmNotificationLabels(t, entity),
        toText(data.name),
      );
    },
    render: async (locale, example) => {
      const t = await translate(locale);
      const { entity, record } = scenario.sample;
      return example === 'definition'
        ? crmNotificationContent(
            t,
            scenario.event,
            { entity: '{{entity}}', record: '{{record}}' },
            '{{name}}',
          )
        : crmNotificationContent(
            t,
            scenario.event,
            crmNotificationLabels(t, entity),
            titleOf(entity, record, EXAMPLE_COMPANIES),
          );
    },
  });
  const releases = scenarios.map((scenario) =>
    registry.register(definition(scenario)),
  );
  return () => {
    for (const release of releases) release();
  };
}
