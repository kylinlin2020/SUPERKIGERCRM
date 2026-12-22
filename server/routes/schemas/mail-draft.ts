import { z } from 'zod';
import { aiLanguages } from '../../locales/crm-ai/languages.js';
import {
  MAIL_DRAFT_INSTRUCTION_LIMIT,
  MAIL_DRAFT_SUBJECT_LIMIT,
  MAIL_DRAFT_TEXT_LIMIT,
  type MailDraft,
} from '../../providers/crm/mail-draft.js';

// The AI mail draft route: the customer message or conversation, and what
// the salesperson wants the reply to say, in which language.

export const MailDraftInput = z
  .strictObject({
    text: z.string().min(1).max(MAIL_DRAFT_TEXT_LIMIT).meta({
      description:
        'The customer message or conversation to reply to, 1 to 12000 characters.',
    }),
    subject: z
      .string()
      .max(MAIL_DRAFT_SUBJECT_LIMIT)
      .optional()
      .meta({ description: "The customer's subject, at most 500 characters." }),
    instruction: z.string().max(MAIL_DRAFT_INSTRUCTION_LIMIT).optional().meta({
      description:
        'What the salesperson wants of the reply (tone, points to make), at most 1000 characters.',
    }),
    language: z.enum(aiLanguages).optional().meta({
      description:
        "The language to write in, one of the interface's twelve; left out, the reply follows the customer's message.",
    }),
  })
  .meta({ ref: 'CrmMailDraftInput' });

export const MailDraftSchema: z.ZodType<MailDraft> = z
  .object({
    subject: z.string().meta({ description: "The reply's subject." }),
    text: z.string().meta({
      description: 'The reply, with its greeting and sign-off.',
    }),
  })
  .meta({ ref: 'CrmMailDraft' });
