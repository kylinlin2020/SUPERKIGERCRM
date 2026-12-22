import { z } from 'zod';
import type {
  PlanStepView,
  PlanView,
} from '../../providers/crm/plans/engine.js';
import { PLAN_STATUSES } from '../../providers/crm/plans/engine.js';
import { entities } from '../../providers/crm/schema.js';
import { JsonObject, PageQuery } from './common.js';
import { ConvertLeadInput } from './operations.js';
import { InputSchemas } from './records.js';

// Plans an agent proposes and a person confirms (plans/engine.ts). A step's
// parameters are those of the command it stands for, so the fields an agent
// reads in a command's help are the ones it writes into a plan.

// A model's streamed text now and then arrives with a character broken in
// two, a U+FFFD in its place (seen with DeepSeek's Chinese): the plan's
// own words are refused then, so the agent writes them again rather than
// the card showing the broken glyph.
const UNBROKEN = 'Holds a broken character (U+FFFD); write the text again.';
const unbroken = (text: string): boolean => !text.includes('\uFFFD');

const ref = z.string().max(40).optional().meta({
  description:
    "A name later steps use in place of the id of the record this step creates; `$1`, `$2` … (the step's place) work too.",
});
const id = (what: string) =>
  z.string().meta({
    description: `The ${what}'s id, or \`$n\` for one an earlier step creates.`,
  });
const followUp = z.boolean().optional().meta({
  description:
    'Whether the AI follows the record up once the step is carried out; true by default.',
});
const entity = z.enum(entities);

const createStep = z.strictObject({
  op: z.literal('record.create'),
  ref,
  params: z.union(
    entities.map((name) =>
      z.strictObject({
        entity: z.literal(name),
        values: InputSchemas[name],
        followUp,
      }),
    ) as unknown as [z.ZodObject, z.ZodObject, ...z.ZodObject[]],
  ),
});
const updateStep = z.strictObject({
  op: z.literal('record.update'),
  ref,
  params: z.union(
    entities.map((name) =>
      z.strictObject({
        entity: z.literal(name),
        id: id('record'),
        values: InputSchemas[name],
      }),
    ) as unknown as [z.ZodObject, z.ZodObject, ...z.ZodObject[]],
  ),
});
const convertStep = z.strictObject({
  op: z.literal('lead.convert'),
  ref,
  params: z.strictObject({
    leadId: id('lead'),
    conversion: ConvertLeadInput.omit({ followUp: true }),
    followUp,
  }),
});
// The lead pool (lead-pool.ts): taking a lead nobody owns, and giving one
// back with a reason.
const claimStep = z.strictObject({
  op: z.literal('lead.claim'),
  ref,
  params: z.strictObject({ leadId: id('lead') }),
});
const releaseStep = z.strictObject({
  op: z.literal('lead.release'),
  ref,
  params: z.strictObject({
    leadId: id('lead'),
    reason: z.string().trim().min(1).max(500).refine(unbroken, UNBROKEN).meta({
      description:
        'Why the lead goes back to the pool; whoever claims it next reads it.',
    }),
  }),
});
const commentStep = z.strictObject({
  op: z.literal('comment.create'),
  ref,
  params: z.strictObject({
    entity,
    id: id('record'),
    text: z.string().min(1).meta({ description: 'The comment, in Markdown.' }),
    mentions: z
      .array(z.string())
      .optional()
      .meta({ description: 'User ids the comment @-mentions.' }),
  }),
});
const outcomeStep = z.strictObject({
  op: z.literal('task.recordOutcome'),
  ref,
  params: z.strictObject({
    taskId: id('task'),
    outcome: z.string().optional().meta({ description: 'What came of it.' }),
    followUp,
  }),
});
const approvalStep = (op: 'approval.submit' | 'approval.withdraw') =>
  z.strictObject({
    op: z.literal(op),
    ref,
    params: z.strictObject({
      approvalId: id('approval'),
      comment: z.string().optional(),
    }),
  });

const approvalDecideStep = z.strictObject({
  op: z.literal('approval.decide'),
  ref,
  params: z.strictObject({
    approvalId: id('approval'),
    decision: z.enum(['approve', 'reject']),
    comment: z.string().max(10000).optional().meta({
      description: 'The decision comment, which the applicant reads.',
    }),
  }),
});
const suggestionStep = z.strictObject({
  op: z.literal('suggestion.decide'),
  ref,
  params: z.strictObject({
    entity: z.enum(['leads', 'opportunities', 'tasks']).meta({
      description:
        "A lead's or a deal's follow-up, or a task's preparation (an approval's review is decided with `approval.decide`).",
    }),
    recordId: id('record'),
    entryId: z.string().optional().meta({
      description:
        "The suggestion's id; left out, the record's newest one waiting.",
    }),
    decision: z.enum(['accept', 'dismiss']).meta({
      description:
        'Accepting takes what the card proposes as it stands (every update, finding, approval and contact ticked; the next task as proposed); dismissing sets it aside.',
    }),
  }),
});
const address = z.email().max(320);
const mailStep = z.strictObject({
  op: z.literal('mail.send'),
  ref,
  params: z.strictObject({
    to: z.array(address).min(1).max(50),
    cc: z.array(address).max(50).optional(),
    subject: z.string().trim().min(1).max(998),
    text: z.string().trim().min(1).max(100000).meta({
      description: 'The body, in plain text.',
    }),
    entity: entity.optional().meta({
      description: 'The record the email concerns, shown on the card.',
    }),
    recordId: id('record').optional(),
    accountId: z.string().optional().meta({
      description:
        "The person's mailbox to send from; left out, their first that sends.",
    }),
    salesDocumentIds: z
      .array(id('sales document'))
      .max(5)
      .optional()
      .meta({
        description:
          'Sales documents (quotations, proforma invoices, packing lists) sent along as PDFs, at most 5, each one the person may read. A document that cannot be read, drawn or uploaded fails the email, and nothing is sent.',
      }),
  }),
});

const whatsappStep = z.strictObject({
  op: z.literal('whatsapp.send'),
  ref,
  params: z.strictObject({
    conversationId: z.string().min(1).meta({
      description:
        "The WhatsApp conversation's id, as the person reads it in the conversation or a link to it carries.",
    }),
    text: z.string().trim().min(1).max(4096).meta({
      description:
        'The message, in plain text (WhatsApp takes no Markdown), which the customer reads. One conversation, never the same message to many.',
    }),
    entity: entity.optional().meta({
      description: 'The record the message concerns, shown on the card.',
    }),
    recordId: id('record').optional(),
  }),
});

export const PlanStepInput = z
  .discriminatedUnion('op', [
    createStep,
    updateStep,
    convertStep,
    claimStep,
    releaseStep,
    commentStep,
    outcomeStep,
    approvalStep('approval.submit'),
    approvalStep('approval.withdraw'),
    approvalDecideStep,
    suggestionStep,
    mailStep,
    whatsappStep,
  ])
  .meta({ ref: 'CrmPlanStepInput' });

export const CreatePlanInput = z.strictObject({
  title: z.string().trim().min(1).max(255).refine(unbroken, UNBROKEN).meta({
    description: 'What the plan does, in a line the person reads on its card.',
  }),
  summary: z.string().max(5000).refine(unbroken, UNBROKEN).optional().meta({
    description: 'Why, in a few sentences, with what it is based on.',
  }),
  steps: z.array(PlanStepInput).min(1).max(50).meta({
    description: 'Carried out in this order, all or none.',
  }),
});

export const PlanParams = z.object({ planId: z.string() });

export const PlansQuery = z.object({
  ...PageQuery.shape,
  status: z.enum(PLAN_STATUSES).optional(),
  target: z.string().optional().meta({
    description: 'Only plans touching this record, as `<object>:<id>`.',
  }),
  conversationId: z.string().optional(),
});

export const DecidePlanInput = z.strictObject({
  revision: z.number().int().meta({
    description: 'The revision decided on, as last read.',
  }),
  skip: z.array(z.number().int().min(1)).optional().meta({
    description: 'Steps, by their place, the person left out.',
  }),
  retry: z.array(z.number().int().min(1)).optional().meta({
    description:
      'Steps, by their place, of a plan already carried out whose email failed or whose delivery is unknown, to send again; what they uploaded before is reused. Nothing else runs a second time.',
  }),
});

export const VoidPlanInput = z.strictObject({
  revision: z.number().int(),
});

export const RevisePlanStepParams = z.object({
  planId: z.string(),
  position: z.coerce.number().int().min(1),
});

export const RevisePlanStepInput = z.strictObject({
  revision: z.number().int().meta({
    description: 'The revision changed, as last read.',
  }),
  values: JsonObject.meta({
    description:
      'The fields of the record the step creates or updates to change, laid over the values it holds.',
  }),
});

const StepView: z.ZodType<PlanStepView> = z.object({
  id: z.string(),
  position: z.number().int(),
  op: z.string(),
  ref: z.string().nullable(),
  params: JsonObject,
  check: z
    .object({
      entity: z.string(),
      id: z.string().nullable(),
      name: z.string(),
      changes: z.array(
        z.object({ field: z.string(), from: z.unknown(), to: z.unknown() }),
      ),
      updatedAt: z.string().nullable().optional(),
      mail: z
        .object({
          from: z.string(),
          to: z.array(z.string()),
          cc: z.array(z.string()),
          subject: z.string(),
          text: z.string(),
          salesDocumentIds: z.array(z.string()).optional(),
          attachments: z
            .array(
              z.object({
                id: z.string(),
                name: z.string(),
                fileName: z.string(),
              }),
            )
            .optional()
            .meta({
              description:
                'The sales documents sent along, named by their number and the PDF file name.',
            }),
        })
        .optional()
        .meta({ description: 'The email a `mail.send` step sends, whole.' }),
      whatsapp: z
        .object({
          conversationId: z.string(),
          to: z
            .string()
            .describe('The customer, as the conversation names them.'),
          phone: z.string().nullable(),
          from: z.string().describe('The company number it goes from.'),
          text: z.string(),
        })
        .optional()
        .meta({
          description: 'The WhatsApp message a `whatsapp.send` step sends.',
        }),
    })
    .nullable()
    .meta({ description: 'What the rehearsal found the step would do.' }),
  status: z.enum(['pending', 'done', 'failed', 'unknown', 'removed']),
  result: JsonObject.nullable(),
}) as unknown as z.ZodType<PlanStepView>;

export const PlanSchema: z.ZodType<PlanView> = z
  .object({
    id: z.string(),
    title: z.string(),
    summary: z.string().nullable(),
    status: z.enum(PLAN_STATUSES),
    revision: z.number().int(),
    proposerUserId: z.string(),
    agentId: z.string().nullable(),
    agentName: z.string().nullable(),
    runId: z.string().nullable(),
    conversationId: z.string().nullable(),
    deciderUserId: z.string().nullable(),
    decidedAt: z.string().nullable(),
    failure: JsonObject.nullable(),
    expiresAt: z.string(),
    createdAt: z.string(),
    steps: z.array(StepView),
    titles: z.record(z.string(), z.string()).meta({
      description:
        'The records the steps’ values name, by id, titled as the reader may read them.',
    }),
  })
  .meta({ ref: 'CrmPlan' });
