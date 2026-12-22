import type { ServiceResolver } from '@nocobase/service-provider';
import { z } from 'zod';
import {
  isAiLanguage,
  languageNames,
  type AiLanguage,
} from '../../locales/crm-ai/languages.js';
import { askOnce, jsonIn, modelFailure } from './ai-model.js';
import { CrmError, object, toText } from './schema.js';

// Drafting a reply to a customer's mail, for the mail editor: one model call
// carrying the message, its subject and what the salesperson asked for, no
// record read or written. The model is the Form capture agent's (the CRM's
// interactive text work, whose model a person waits on), as the
// translation's is, and the call is recorded as its use.

// The most a customer message or conversation may hold, and the subject and
// instruction may: a letter or a thread, not a document; one instruction,
// not a briefing.
export const MAIL_DRAFT_TEXT_LIMIT = 12_000;
export const MAIL_DRAFT_SUBJECT_LIMIT = 500;
export const MAIL_DRAFT_INSTRUCTION_LIMIT = 1_000;
// The model is given a minute: a reply is written in seconds, and a request
// must not hold a connection longer than a person would wait.
export const MAIL_DRAFT_TIMEOUT_MS = 60_000;
// The most the reply may take: no draft the CRM writes is longer than the
// longest message it reads. A longer one is refused rather than cut, since a
// mail meant to be sent must not end mid-sentence.
export const MAIL_DRAFT_REPLY_LIMIT = MAIL_DRAFT_TEXT_LIMIT;

export interface MailDraft {
  subject: string;
  text: string;
}

export interface MailDraftInput {
  text: string;
  subject?: string;
  instruction?: string;
  language?: AiLanguage;
}

// The drafter's instructions: a reply the salesperson sends as it is, and
// nothing the material does not support.
const DRAFTER =
  'You are a sales assistant in a CRM team. You draft a reply to a customer that the salesperson can send as it is, and you never invent what you were not told.';

function draftPrompt(input: MailDraftInput): string {
  const lines = [
    'Draft a reply to the customer message or conversation below.',
    'Rules:',
    '- Write a reply ready to send: greet the customer, answer what can be answered, and close politely.',
    '- Invent no price, delivery date, promise or fact: say only what the message or the notes below give.',
    '- What is not certain is worded as waiting for confirmation, politely ("We will confirm this and get back to you"), never as a commitment.',
    "- Close with a neutral sign-off; do not invent the sender's name.",
    '- Write no note to the salesperson, and never mention AI or a draft.',
    '- Answer with one JSON object only, no other text: {"subject": "...", "text": "..."}.',
    '- "subject" is the reply\'s subject, at most ' +
      MAIL_DRAFT_SUBJECT_LIMIT +
      ' characters, and "text" is the whole reply with its greeting and sign-off, at most ' +
      MAIL_DRAFT_REPLY_LIMIT +
      ' characters.',
    input.language
      ? '- Write the reply in ' + languageNames[input.language] + '.'
      : '- Write the reply in the language the customer wrote in.',
  ];
  if (input.subject) lines.push('', 'Customer subject', input.subject);
  lines.push('', 'Customer message', input.text);
  if (input.instruction)
    lines.push('', 'What the salesperson asked for', input.instruction);
  return lines.join('\n');
}

// The message and the optional subject, instruction and language, from a
// request body: 1 to 12000 characters of message, the others within their
// limits, the language one of the interface's twelve.
export function mailDraftInput(body: unknown): MailDraftInput {
  const input = object(body);
  const text = toText(input.text ?? '');
  if (!text.trim()) throw new CrmError('required', 400, 'text');
  if (text.length > MAIL_DRAFT_TEXT_LIMIT)
    throw new CrmError('invalidInput', 400, 'text');
  const optional = (
    field: 'subject' | 'instruction',
    limit: number,
  ): string | undefined => {
    if (input[field] === undefined) return undefined;
    const value = toText(input[field]).trim();
    if (value.length > limit) throw new CrmError('invalidInput', 400, field);
    return value || undefined;
  };
  const subject = optional('subject', MAIL_DRAFT_SUBJECT_LIMIT);
  const instruction = optional('instruction', MAIL_DRAFT_INSTRUCTION_LIMIT);
  const language =
    input.language === undefined ? undefined : toText(input.language);
  if (language !== undefined && !isAiLanguage(language))
    throw new CrmError('invalidInput', 400, 'language');
  return {
    text,
    ...(subject === undefined ? {} : { subject }),
    ...(instruction === undefined ? {} : { instruction }),
    ...(language === undefined ? {} : { language }),
  };
}

// What a reply must hold: both fields, not blank, within their lengths.
const Draft = z.object({
  subject: z.string().trim().min(1).max(MAIL_DRAFT_SUBJECT_LIMIT),
  text: z.string().trim().min(1).max(MAIL_DRAFT_REPLY_LIMIT),
});

// The draft, or null when no model is set up (the route answers 503). A
// model that fails is the CRM's error as any other model call's
// (modelFailure), and a reply that is no usable JSON draft is the drafting
// failing (502, which the client words).
export async function draftMail(
  container: ServiceResolver,
  body: unknown,
): Promise<MailDraft | null> {
  const input = mailDraftInput(body);
  let answer: string | null;
  try {
    answer = await askOnce(container, {
      work: 'capture',
      system: DRAFTER,
      prompt: draftPrompt(input),
      signal: AbortSignal.timeout(MAIL_DRAFT_TIMEOUT_MS),
    });
  } catch (error) {
    throw modelFailure(error, 'mailDraftFailed');
  }
  if (answer === null) return null;
  const draft = Draft.safeParse(jsonIn(answer));
  if (!draft.success) throw new CrmError('mailDraftFailed', 502);
  return draft.data;
}
