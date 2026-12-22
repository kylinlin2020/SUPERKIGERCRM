import type { LifecycleDescription } from '@nocobase/lifecycle';
import { z } from 'zod';
import type { AgentSwitches } from '../../providers/crm/agents.js';
import { AGENDA_PAGE } from '../../providers/crm/dashboard.js';
import type { PlaceMatch } from '../../providers/crm/geography.js';
import { aiLanguages } from '../../locales/crm-ai/languages.js';
import { LONG_TEXT_LIMIT } from '../../providers/crm/limits.js';
import {
  CUSTOM_FIELD_LIMIT,
  CUSTOM_OPTION_LIMIT,
  customFieldEntities,
  customFieldTypes,
} from '../../providers/crm/custom-fields.js';
import {
  documentProfileLimits,
  type CrmSettings,
} from '../../providers/crm/schema.js';
import type { ApproverRuleView as ServiceApproverRuleView } from '../../providers/crm/service.js';
import { BaseTotal, JsonObject, PageQuery, TitlesShape } from './common.js';
import { AiEntry } from './operations.js';

// The workspace's own routes: what the pages start from, the settings, the
// overview and reports, the inbox's AI suggestions, the AI
// agents, attachments, the mail timeline and search.

// The seller's and its bank's details a sales document prints, as
// document-profile.ts keeps them.
const DocumentProfileShape = {
  companyName: z.string().max(documentProfileLimits.companyName),
  companyAddress: z.string().max(documentProfileLimits.companyAddress),
  companyPhone: z.string().max(documentProfileLimits.companyPhone),
  companyEmail: z.string().max(documentProfileLimits.companyEmail),
  bankName: z.string().max(documentProfileLimits.bankName),
  bankAccountName: z.string().max(documentProfileLimits.bankAccountName),
  bankAccountNumber: z.string().max(documentProfileLimits.bankAccountNumber),
  bankSwift: z.string().max(documentProfileLimits.bankSwift),
};
const DocumentProfile = z
  .object(DocumentProfileShape)
  .meta({ ref: 'CrmDocumentProfile' });
// A save may change some of the details and keep the others.
const DocumentProfileInput = z
  .object(DocumentProfileShape)
  .partial()
  .strict()
  .meta({ ref: 'CrmDocumentProfileInput' });

const SettingsShape = {
  currency: z.string().meta({ description: 'A three-letter ISO code.' }),
  baseCurrency: z.string().meta({
    description: 'The base currency the exchange rates are against.',
  }),
  exchangeRates: z.record(z.string(), z.number()).meta({
    description: 'Exchange rates against the base currency, by ISO code.',
  }),
  timeZone: z.string().meta({ description: 'An IANA time zone.' }),
  taskReminderMinutes: z.number().int(),
  closeReminderDays: z.number().int(),
  uncontactedDays: z.number().int(),
  leadStaleDays: z.number().int(),
  leadPoolRecall: z.boolean().meta({
    description:
      'Whether a stalled lead returns to the lead pool each day, its owner told the day before.',
  }),
  staleDays: z.number().int(),
  nurtureReviewDays: z.number().int(),
  aiLanguage: z.enum(aiLanguages),
  assistantDock: z.boolean().meta({
    description: "Whether pages show the assistant's ask box at their bottom.",
  }),
  notifyApprovals: z.boolean(),
  notifyRecordChanges: z.boolean(),
  notifyComments: z.boolean(),
  notifyTaskReminders: z.boolean(),
  businessGuidance: z.string().max(LONG_TEXT_LIMIT).meta({
    description:
      'The business guidance the AI works from, in Markdown; empty for the shipped one.',
  }),
  documentProfile: DocumentProfile.meta({
    description:
      "The seller's and its bank's details a sales document prints; every field is optional content, empty when not set.",
  }),
};

export const SystemSettings: z.ZodType<CrmSettings> = z
  .object({
    ...SettingsShape,
    aiLanguage: z.string(),
    options: z
      .record(z.string(), z.array(z.string()))
      .meta({ description: 'The option lists of the select fields.' }),
  })
  .meta({ ref: 'CrmSystemSettings' });

// What the Bank of China sync wrote (boc-rates.ts): when it fetched, how
// many rates it added to the history or updated there, the currencies it
// found no rate for, and the rates themselves.
export const ExchangeRateSync = z
  .object({
    fetchedAt: z.string().meta({
      description: 'When the rates were fetched, as an instant.',
    }),
    created: z.number().int().meta({
      description: 'The currencies added to the history for the day.',
    }),
    updated: z.number().int().meta({
      description: 'The currencies whose record of the day was updated.',
    }),
    skipped: z.array(z.string()).meta({
      description:
        'The currencies left without a rate: the bank quoted none for it, or none for the base currency.',
    }),
    rates: z.record(z.string(), z.number()).meta({
      description: 'The rates saved against the base currency, by ISO code.',
    }),
  })
  .meta({ ref: 'CrmExchangeRateSync' });

// Every setting may be sent; one left out keeps its value. The seller's
// profile is the one object sent whole or in part: a field left out keeps
// its value.
export const UpdateSystemSettingsInput = z
  .strictObject({
    ...(Object.fromEntries(
      Object.entries(SettingsShape).map(([key, schema]) => [
        key,
        schema.optional(),
      ]),
    ) as {
      [K in keyof typeof SettingsShape]: z.ZodOptional<
        (typeof SettingsShape)[K]
      >;
    }),
    documentProfile: DocumentProfileInput.optional(),
  })
  .meta({ ref: 'CrmSystemSettingsInput' });

const AgentSwitch = z.object({
  enabled: z.boolean(),
  triggers: z.record(z.string(), z.boolean()),
});
export const AgentSwitchesSchema: z.ZodType<AgentSwitches> = z
  .object({
    leads: AgentSwitch,
    opportunities: AgentSwitch,
    approvals: AgentSwitch,
    tasks: AgentSwitch,
    // The company signals' check (company-signals.ts).
    signals: AgentSwitch,
    // The form capture, its triggers none.
    capture: AgentSwitch,
  })
  .meta({ ref: 'CrmAgentSwitches' });

const Permission = z.union([
  z.literal(false),
  z.object({
    fields: z.union([z.array(z.string()), z.literal('*')]),
    all: z.boolean().optional().meta({
      description: 'Whether the action reaches every record, not a scope.',
    }),
  }),
]);

// A custom field of companies or contacts (Settings → Custom fields).
const CustomField = z
  .object({
    key: z.string().meta({
      description:
        'Generated when the field is added (`cf_` and eight letters or digits) and never changed.',
    }),
    label: z.string(),
    type: z.enum(customFieldTypes),
    options: z.array(z.string()).max(CUSTOM_OPTION_LIMIT).optional().meta({
      description: 'The choices of a select or multi field.',
    }),
    required: z.boolean().optional().meta({
      description:
        'The record forms ask for it; an edit may not clear it. Records created by the CRM itself may leave it empty.',
    }),
    archived: z.boolean().optional().meta({
      description: 'Turned off: no longer shown or editable, its values kept.',
    }),
    deleted: z.boolean().optional().meta({
      description:
        'Deleted, its values cleared: shown nowhere, kept only so the history still names it. A save neither lists nor changes it.',
    }),
  })
  .meta({ ref: 'CrmCustomField' });
export const CustomFieldSettings = z
  .object({
    companies: z.array(CustomField).max(CUSTOM_FIELD_LIMIT),
    contacts: z.array(CustomField).max(CUSTOM_FIELD_LIMIT),
  })
  .meta({ ref: 'CrmCustomFieldSettings' });
export const UpdateCustomFieldsInput = z
  .strictObject({
    companies: z.array(z.unknown()).max(CUSTOM_FIELD_LIMIT).optional(),
    contacts: z.array(z.unknown()).max(CUSTOM_FIELD_LIMIT).optional(),
  })
  .meta({
    description:
      "Each object's whole list of custom fields not deleted, in order; an object left out keeps its own. A field keeps its key and type; it is turned off (`archived`) or deleted with its own request, never left out.",
  });

// One custom field, by its object and key.
export const CustomFieldParams = z.object({
  entity: z.enum(customFieldEntities),
  key: z.string().regex(/^cf_[a-z0-9]{8}$/),
});

export const CustomFieldUsage = z
  .object({
    count: z.number().int().meta({
      description: 'How many records hold a value of the field.',
    }),
  })
  .meta({ ref: 'CrmCustomFieldUsage' });

// One field of an object's definition (schema.ts's Field): the record
// pages draw it from this, and a form asks for it unless the server fills
// it in or owns it.
const FieldDefinition = z
  .object({
    key: z.string(),
    type: z.string().meta({
      description:
        'What it holds: text, textarea, email, url, number, date, datetime, select, boolean, relation, multi, contacts, files, json, country or subdivision.',
    }),
    required: z.boolean().optional(),
    options: z.array(z.string()).optional().meta({
      description: 'The values of a select, or the codes of a country.',
    }),
    relation: z.string().optional().meta({
      description: 'The object a relation points at, or users.',
    }),
    readOnly: z.boolean().optional().meta({
      description:
        'A form does not ask for it: the server fills it in, as a sales document number.',
    }),
    serverOwned: z.boolean().optional().meta({
      description:
        "The server keeps it, as a sales document's received amount and payment status or a payment's receipt: a form does not ask for it and a write setting it is refused.",
    }),
  })
  .meta({ ref: 'CrmFieldDefinition' });
const EntityDefinition = z
  .object({
    table: z.string(),
    fields: z.array(FieldDefinition),
    statusField: z.string().optional(),
    statuses: z.array(z.string()),
    columns: z.array(z.string()).meta({
      description: 'The fields its list shows.',
    }),
  })
  .meta({ ref: 'CrmEntityDefinition' });

export const Workspace = z
  .object({
    customFields: CustomFieldSettings.meta({
      description:
        'The custom fields of companies and contacts, turned-off ones included.',
    }),
    definitions: z.record(z.string(), EntityDefinition).meta({
      description:
        "Each object's fields, statuses and list columns; a field says when the server fills it in (readOnly) or keeps it (serverOwned).",
    }),
    probabilities: z.record(z.string(), z.number()).meta({
      description: "An opportunity stage's win probability.",
    }),
    permissions: z
      .record(z.string(), z.record(z.string(), Permission))
      .meta({ description: 'Per object and action, what the reader may do.' }),
    settings: SystemSettings,
    userId: z.string(),
    users: z.array(JsonObject).meta({
      description: 'The users the reader may pick, with their CRM roles.',
    }),
    export: z.boolean(),
    assign: z.boolean(),
    approve: z.boolean(),
    sendWhatsApp: z.boolean(),
    whatsapp: z.object({ configured: z.boolean() }),
    settingsAccess: z.boolean(),
    assistant: z.boolean().meta({
      description:
        "Whether the CRM's AI can answer: the Agents plugin has a model to ask.",
    }),
    chat: z.boolean().meta({
      description:
        'Whether the pages offer the assistant: the AI can answer and an administrator has not switched the assistant off.',
    }),
    assistantSwitch: z.boolean().meta({
      description:
        "Whether an administrator has left the assistant switched on, whether or not the CRM's AI can answer.",
    }),
    assistantModels: z.array(z.string()).meta({
      description:
        'The models a conversation with the assistant may answer with, as `service/model`, the one a new conversation starts on first.',
    }),
    agents: AgentSwitchesSchema,
    workAgentNames: z
      .record(
        z.string(),
        z.object({
          name: z.string(),
          nameText: z.object({ key: z.string(), ns: z.string() }).nullable(),
          description: z.string().nullable(),
          descriptionText: z
            .object({ key: z.string(), ns: z.string() })
            .nullable(),
          model: z
            .object({ modelService: z.string(), model: z.string() })
            .nullable(),
          skills: z.array(z.object({ id: z.string(), name: z.string() })),
        }),
      )
      .meta({
        description:
          "The CRM's work agents, by work: the name and description as written and the references translating them, the model it asks (null while there is no chat model) and the library skills its runs follow (its method skill with an empty id where the library lacks it), which the CRM names wherever that work is done.",
      }),
    methodSkills: z.record(z.string(), z.string()).meta({
      description:
        "The Agents plugin's library ids of the CRM's method skills, by skill name (lead-follow-up, opportunity-follow-up, approval-review, task-preparation, company-signals).",
    }),
  })
  .meta({ ref: 'CrmWorkspace' });

// The approvals' lifecycle as the library describes it
// (server/lifecycles/approvals.ts): its states, which are final, and the
// transitions between them, which the settings' approval process page draws.
const names = z.array(z.string());
// A definition's own notes, kept as JSON.
const meta = z.record(z.string(), z.json());
export const ApprovalLifecycleView: z.ZodType<LifecycleDescription> = z
  .object({
    name: z.string(),
    // The process it is a version of, its version, and the approval field
    // naming the definition each approval follows.
    key: z.string(),
    version: z.number().int(),
    definitionField: z.string().optional(),
    initial: z.string(),
    initialStates: names,
    states: names,
    stateInfo: z.array(
      z.object({
        name: z.string(),
        title: z.string(),
        final: z.boolean(),
        meta,
      }),
    ),
    transitions: z.array(
      z.object({
        name: z.string(),
        title: z.string(),
        from: names,
        to: names,
        effects: names,
        accept: names,
        manual: z.boolean(),
        meta,
      }),
    ),
    continuations: z.array(
      z.object({
        effect: z.string(),
        onSuccess: z.string().optional(),
        onFailure: z.string().optional(),
      }),
    ),
    onEnter: z.record(z.string(), names),
    triggers: z.array(
      z.object({ name: z.string(), transition: z.string(), when: names }),
    ),
    // What an administrator may set on it: the approver rule.
    parameterConfiguration: z
      .object({
        groups: z.array(
          z.object({
            key: z.string(),
            title: z.string(),
            schemaVersion: z.number().int(),
            fields: z.record(
              z.string(),
              z.object({
                type: z.enum([
                  'number',
                  'string',
                  'boolean',
                  'object',
                  'reviewers',
                ]),
                title: z.string(),
                bindings: z
                  .array(
                    z.object({
                      state: z.string().optional(),
                      transition: z.string().optional(),
                    }),
                  )
                  .optional(),
                minimum: z.number().optional(),
                maximum: z.number().optional(),
              }),
            ),
          }),
        ),
      })
      .optional(),
  })
  .meta({ ref: 'CrmApprovalLifecycle' });

// Who may approve (Settings → Approval process): CRM roles and people, any
// one of which is enough.
const approverChoice = {
  roles: z
    .array(
      z.enum(['sales-representative', 'sales-manager', 'system-administrator']),
    )
    .max(3)
    .describe('CRM roles whose holders may approve.'),
  users: z
    .array(z.string().min(1).max(64))
    .max(97)
    .describe('Users who may approve, by id.'),
};
export const ApproverRuleView: z.ZodType<ServiceApproverRuleView> = z
  .object({
    ...approverChoice,
    revision: z
      .number()
      .int()
      .describe('The version of the rule; 0 while it is the default.'),
    updatedById: z
      .string()
      .nullable()
      .describe('Who saved this version; null for the default.'),
    updatedAt: z.string().nullable().describe('When this version was saved.'),
    approvers: z
      .array(z.string())
      .describe(
        'The users the rule names now: active and holding the approve capability.',
      ),
  })
  .meta({ ref: 'CrmApproverRule' });
export const UpdateApproverRuleInput = z
  .strictObject({
    ...approverChoice,
    revision: z
      .number()
      .int()
      .min(0)
      .describe(
        'The version the change was made from; a version saved meanwhile is a conflict (409).',
      ),
    requestId: z
      .string()
      .min(1)
      .max(100)
      .describe(
        'A new id for each save; sent again, the same save is not repeated.',
      ),
  })
  .meta({ ref: 'CrmApproverRuleInput' });

export const PlaceQuery = z.object({
  q: z
    .string()
    .max(100)
    .meta({ description: "A province's or a country's name." }),
});
export const Place: z.ZodType<PlaceMatch> = z
  .object({
    country: z.string(),
    state: z.string().nullable(),
    label: z.string(),
  })
  .meta({ ref: 'CrmPlace' });

export const SubdivisionQuery = z.object({
  country: z.string().meta({ description: 'An ISO 3166-1 alpha-2 code.' }),
});
export const Subdivision = z.object({
  value: z.string().meta({ description: 'Its ISO 3166-2 code.' }),
  label: z.string(),
});

export const SearchQuery = z.object({
  q: z.string().trim().min(1).max(100),
});
export const SearchGroup = z
  .object({
    entity: z.string(),
    total: z.number().int(),
    rows: z.array(JsonObject),
    ...TitlesShape,
  })
  .meta({ ref: 'CrmSearchGroup' });

export const ScopeQuery = z.object({
  scope: z.enum(['mine', 'team']).optional().meta({
    description:
      "The reader's own records, or the team's; their own by default.",
  }),
});

// One of the overview's lists, a page at a time.
export const AgendaParams = z.object({
  list: z.enum(['today', 'overdue', 'approvals']),
});
export const AgendaQuery = z.object({
  ...ScopeQuery.shape,
  page: PageQuery.shape.page,
  pageSize: z.coerce
    .number()
    .int()
    .min(1)
    .max(100)
    .default(AGENDA_PAGE)
    .meta({ description: 'Records per page, five by default.' }),
});

const AgendaPage = z.object({
  data: z.array(JsonObject),
  total: z.number().int(),
  page: z.number().int(),
  pageSize: z.number().int(),
});
// The overview and the reports: today's work, what needs attention, this
// month's business and the analyses. The analyses are blocks of their own
// (reports.ts), each shaped for its chart.
export const Dashboard = z
  .object({
    scope: z.enum(['mine', 'team']),
    today: AgendaPage,
    overdue: AgendaPage,
    approvals: AgendaPage,
    attention: z.record(z.string(), z.number()),
    business: z.record(z.string(), z.number().nullable()),
    businessBase: z.record(z.string(), BaseTotal).optional().meta({
      description:
        "This month's money figures in the base currency, by the figure's name; business keeps its per-currency totals.",
    }),
    overall: z.record(z.string(), z.number().nullable()),
    ...TitlesShape,
  })
  .catchall(z.unknown())
  .meta({ ref: 'CrmDashboard' });

// The reader's own suggestions alone: a manager handles a colleague's from
// the record's page.
export const DecisionsQuery = z.object({
  ...PageQuery.shape,
  state: z.enum(['pending', 'all']).optional().meta({
    description: '`all` lists the decided ones too, after those waiting.',
  }),
});
// The in-app notifications the CRM sent the reader, by their ids, for the
// inbox's detail.
export const NoticesQuery = z.object({
  ids: z.string().meta({
    description: 'Notification ids, comma-separated; at most 200.',
  }),
});
export const Notice = z
  .object({
    notificationId: z.string(),
    source: z.literal('crm'),
    kind: z.literal('info'),
    type: z.string().meta({ description: 'What happened.' }),
    subject: z.object({
      type: z.string(),
      id: z.string(),
      label: z.null(),
    }),
    decisionKey: z.null(),
    data: JsonObject.meta({
      description:
        'The record, who did it and when, and for a mention or a reply the comment.',
    }),
    count: z.literal(1),
    resolvedAt: z.null(),
    outcome: z.null(),
  })
  .meta({ ref: 'CrmNotice' });

// An AI suggestion with the record it concerns.
export const Decision = AiEntry.extend({
  entity: z.enum(['leads', 'opportunities', 'approvals', 'tasks']),
  lead: JsonObject.optional(),
  opportunity: JsonObject.optional(),
  approval: JsonObject.optional(),
  task: JsonObject.optional(),
}).meta({ ref: 'CrmDecision' });
export const DecisionsMeta = z.object({
  page: z.number().int(),
  pageSize: z.number().int(),
  total: z.number().int(),
  pending: z.number().int().meta({ description: 'How many wait.' }),
});

export const AgentParams = z.object({
  agent: z.enum(['leads', 'opportunities', 'approvals', 'tasks', 'signals']),
});
// A work agent's setup and switches: the form capture's too, which has no
// runs of its own.
export const WorkAgentParams = z.object({
  agent: z.enum([
    'leads',
    'opportunities',
    'approvals',
    'tasks',
    'signals',
    'capture',
  ]),
});
const ModelRefSchema = z.object({
  modelService: z.string().min(1).max(200),
  model: z.string().min(1).max(200),
});
// How a work agent is set up (work-agents.ts): the model it asks and its
// instructions.
export const WorkAgentSetupInput = z.strictObject({
  model: ModelRefSchema.nullable().meta({
    description: 'The model the work asks; null for the default.',
  }),
  instructions: z.string().max(20_000).nullable().meta({
    description:
      'The instructions every run opens with; null or blank for the shipped ones.',
  }),
  skills: z
    .array(z.string().min(1).max(64))
    .max(50)
    .nullable()
    .optional()
    .meta({
      description:
        'The library skills its runs follow, by id, in order; null for its method skill, left out to keep them.',
    }),
});
const SkillChoice = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string(),
});
export const WorkAgentSetup = z
  .object({
    model: ModelRefSchema.nullable().meta({
      description: 'The model an administrator chose; null for the default.',
    }),
    effectiveModel: ModelRefSchema.nullable().meta({
      description:
        'The model the work asks now: the chosen one while an enabled service offers it, else the default; null while there is no chat model.',
    }),
    instructions: z.string().meta({
      description: 'The instructions every run opens with now.',
    }),
    defaultInstructions: z.string(),
    custom: z.boolean().meta({
      description: "Whether the instructions are an administrator's own.",
    }),
    skills: z.array(z.string()).meta({
      description:
        'The library skills its runs follow now, by id: the chosen ones, else its method skill.',
    }),
    defaultSkills: z.array(z.string()).meta({
      description:
        'Its method skill, the one the CRM ships, by id; empty while the library lacks it.',
    }),
    library: z.array(SkillChoice).meta({
      description: 'Every skill of the library, to choose from.',
    }),
  })
  .meta({ ref: 'CrmWorkAgentSetup' });

export const AgentQuery = z.object({
  ...PageQuery.shape,
  trigger: z.string().optional(),
  status: z.string().optional(),
});
const RunStats = z
  .object({
    runs: z.number().int(),
    acceptance: z.number().nullable(),
  })
  .catchall(z.number());
export const AgentOverview = z
  .object({
    agent: z.string(),
    switches: AgentSwitch,
    triggers: z.array(z.string()),
    week: RunStats,
    month: RunStats,
    all: RunStats.meta({
      description: 'All its runs; `pending` is what waits on a decision now.',
    }),
    total: z.number().int(),
    page: z.number().int(),
    pageSize: z.number().int(),
    runs: z.array(
      z.object({
        id: z.string(),
        recordId: z.string(),
        name: z.string(),
        ownerId: z.unknown(),
        createdAt: z.string(),
        trigger: z.string(),
        status: z.string(),
        recommendation: z.unknown(),
        grade: z.unknown(),
        summary: z.unknown(),
      }),
    ),
  })
  .meta({ ref: 'CrmAgentOverview' });
const AssistantModelSettingShape = {
  models: z.array(z.string().min(1).max(400)).max(200).meta({
    description:
      'The models picked, as `service/model`; empty for every chat model of the enabled services.',
  }),
  defaultModel: z.string().min(1).max(400).nullable().meta({
    description:
      'The one a new conversation starts on, among those picked; null for the first.',
  }),
};
export const AssistantModelSettingInput = z
  .strictObject(AssistantModelSettingShape)
  .meta({ ref: 'CrmAssistantModelSettingInput' });
export const AssistantModelSetting = z
  .object({
    ...AssistantModelSettingShape,
    offered: z.array(z.string()).meta({
      description:
        'The models a conversation is offered now, the one it starts on first.',
    }),
  })
  .meta({ ref: 'CrmAssistantModelSetting' });
export const AssistantSwitch = z
  .strictObject({
    enabled: z.boolean().meta({
      description: 'Whether people may talk to the assistant.',
    }),
  })
  .meta({ ref: 'CrmAssistantSwitch' });
export const AgentSwitchInput = z.strictObject({
  enabled: z.boolean().optional(),
  triggers: z
    .record(z.string(), z.boolean())
    .optional()
    .meta({ description: 'The triggers to change; the others keep theirs.' }),
});

export const UploadQuery = z.object({
  entity: z
    .enum([
      'leads',
      'companies',
      'contacts',
      'opportunities',
      'tasks',
      'approvals',
    ])
    .optional()
    .meta({
      description: 'The kind of record the files are for; leads by default.',
    }),
  recordId: z.string().optional().meta({
    description:
      "For a comment's files: the record commented on, which the reader need only read.",
  }),
});
export const UploadedAttachment = z.object({
  id: z.string(),
  filename: z.string(),
  contentUrl: z.string(),
});

export const AttachmentsQuery = z.object({
  ids: z.string().meta({ description: 'Comma-separated, at most 100.' }),
});
export const Attachment = z
  .object({
    id: z.string(),
    filename: z.string(),
    createdAt: z.string(),
    mimeType: z.string().nullable(),
    size: z.number().nullable(),
    url: z.string().meta({ description: 'Where its content is read.' }),
  })
  .meta({ ref: 'CrmAttachment' });
export const AttachmentParams = z.object({ attachmentId: z.string() });
export const ContentQuery = z.object({
  inline: z.enum(['1']).optional().meta({
    description:
      'Shown in the browser rather than downloaded, for the types a browser renders safely itself.',
  }),
});

export const ColleaguesQuery = z.object({
  q: z.string().max(100).optional().meta({
    description: 'Part of a name or a username.',
  }),
});
export const Colleague = z
  .object({
    id: z.string(),
    name: z.string(),
    roles: z.array(z.string()).meta({
      description:
        'CRM roles: sales-representative and sales-manager may own records; root administers.',
    }),
    canApprove: z.boolean(),
    current: z.boolean().optional(),
  })
  .meta({ ref: 'CrmColleague' });
