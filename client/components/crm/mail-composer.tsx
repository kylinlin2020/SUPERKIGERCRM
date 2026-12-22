import { ApiClientError, useToaster } from '@nocobase/app-client';
import {
  useMailClient,
  type MailSubmissionLogView,
} from '@nocobase/app-plugin-mail/client';
import { useQueryClient } from '@tanstack/react-query';
import { Sparkles } from 'lucide-react';
import {
  useCallback,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';
import { Button } from '#components/ui/button';
import { Input } from '#components/ui/input';
import { Spinner } from '#components/ui/spinner';
import { Textarea } from '#components/ui/textarea';
import { useMailSetup } from './mail.js';
import { toText, useCrmApi, useCrmText } from './api.js';
import {
  EMPTY_MAIL_COMPOSER,
  MailWorkspaceComposer,
  type MailComposerRequest,
  type MailComposerState,
} from '@nocobase/app-plugin-mail/client/components';
import { useTranslation } from '@nocobase/i18n/client';

/* eslint-disable react-refresh/only-export-components -- the composer hook and the AI draft editor share one module */

// The plugin's composer, opened over the page, and what to do once the
// provider has accepted a message: `onSent` gets the submission as the plugin
// recorded it (subject, recipients, text).
export function useMailComposer(): {
  readonly available: boolean;
  readonly compose: (
    value: Partial<MailComposerState>,
    onSent?: (sent: MailSubmissionLogView | undefined) => Promise<void> | void,
  ) => void;
  readonly composer: ReactNode;
} {
  const mail = useMailClient();
  const toaster = useToaster();
  const queryClient = useQueryClient();
  const { t } = useTranslation('@nocobase/app-plugin-mail');
  const { text } = useCrmText();
  const { accounts, providers, senders } = useMailSetup();
  const [open, setOpen] = useState<{
    request: MailComposerRequest;
    onSent?: (sent: MailSubmissionLogView | undefined) => Promise<void> | void;
  }>();
  const compose = useCallback(
    (
      value: Partial<MailComposerState>,
      onSent?: (
        sent: MailSubmissionLogView | undefined,
      ) => Promise<void> | void,
    ) => {
      const account = senders[0];
      if (!account) return;
      setOpen({
        request: {
          accountId: account.id,
          value: { ...EMPTY_MAIL_COMPOSER, ...value },
          attachments: [],
        },
        onSent,
      });
    },
    [senders],
  );
  const composer = open ? (
    <MailWorkspaceComposer
      request={open.request}
      accounts={accounts}
      providers={providers}
      onSelectAccount={(accountId) =>
        setOpen((current) =>
          current
            ? { ...current, request: { ...current.request, accountId } }
            : current,
        )
      }
      onClose={() => setOpen(undefined)}
      onComplete={(result, rejected) => {
        const onSent = open.onSent;
        setOpen(undefined);
        void queryClient.invalidateQueries({ queryKey: ['mail'] });
        if (result === 'accepted' || result === 'partial') {
          void (async () => {
            try {
              const latest = await mail.listSubmissionsPage({
                page: 1,
                pageSize: 1,
              });
              await onSent?.(latest.items[0]);
              toaster.show({
                type: result === 'partial' ? 'warning' : 'success',
                title: toText(text('mail.sent')),
                description:
                  result === 'partial'
                    ? toText(
                        text('mail.partial', {
                          recipients: (rejected ?? []).join(', '),
                        }),
                      )
                    : onSent
                      ? toText(text('mail.logged'))
                      : undefined,
              });
            } catch (cause) {
              toaster.show({
                type: 'error',
                title: toText(text('mail.sent')),
                description: toText(text('mail.logFailed')),
              });
              console.error(cause);
            }
          })();
        } else if (result === 'unknown' || result === 'failed')
          toaster.show({
            type: 'error',
            title: toText(text(`mail.${result}`)),
          });
        else if (result === 'draft')
          toaster.show({
            type: 'info',
            title: t('workspace.draftSaved', { defaultValue: 'Draft saved.' }),
          });
        else if (result === 'scheduled')
          toaster.show({
            type: 'info',
            title: t('workspace.scheduledSaved', {
              defaultValue: 'Scheduled.',
            }),
          });
      }}
    />
  ) : null;
  return { available: senders.length > 0, compose, composer };
}

// What the AI drafts from: the mail being answered, or the subject and text
// already in the editor, and what the draft should say.
export interface MailDraftContext {
  readonly text?: string;
  readonly subject?: string;
  // What the draft should do, when the caller has something in mind (answer
  // this message, shorten it): the model is asked in English.
  readonly instruction?: string;
  // The language to write in, when the caller knows the customer's; left
  // out, the reply follows the message's own.
  readonly language?: string;
}

// The AI's draft: the subject and the message, which the person checks and
// changes before using them.
export interface MailDraft {
  readonly subject: string;
  readonly text: string;
}

// Whether a failure is the AI having no model to ask: the draft endpoint's
// 503 (AI_UNAVAILABLE), which the editor says apart from other failures.
export function aiUnavailable(cause: unknown): boolean {
  return (
    cause instanceof ApiClientError &&
    (cause.status === 503 || cause.reason === 'AI_UNAVAILABLE')
  );
}

// The AI's draft of a mail, in a subject and a message field: Draft asks
// POST /mail/draft for one from what the fields hold (seeded, by a caller
// that has it, with the mail being answered), the person changes it as they
// like, and Use draft hands it to the mail composer. It never sends
// anything itself.
export function AiDraftEditor({
  context,
  onUse,
  onClose,
}: {
  readonly context?: MailDraftContext;
  // The draft as edited, taken to the composer.
  readonly onUse: (draft: MailDraft) => void;
  readonly onClose: () => void;
}): ReactElement {
  const { text: words } = useCrmText();
  const api = useCrmApi();
  const [subject, setSubject] = useState(context?.subject ?? '');
  const [body, setBody] = useState(context?.text ?? '');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<'failed' | 'unavailable'>();
  // Another mail to answer (or another context) starts the fields afresh;
  // the fields' own edits do not change the context, so they are kept.
  const contextKey = `${context?.subject ?? ''}\u0000${context?.text ?? ''}`;
  const [seeded, setSeeded] = useState(contextKey);
  if (contextKey !== seeded) {
    setSeeded(contextKey);
    setSubject(context?.subject ?? '');
    setBody(context?.text ?? '');
    setFailed(undefined);
  }
  // Nothing to draft from: the endpoint needs the message text (the
  // subject alone is no message).
  const empty = !body.trim();
  const draft = async (): Promise<void> => {
    if (busy || empty) return;
    setBusy(true);
    setFailed(undefined);
    try {
      const answer = await api<{ data: MailDraft }>('mail/draft', 'POST', {
        text: body.trim(),
        ...(subject.trim() ? { subject: subject.trim() } : {}),
        ...(context?.instruction ? { instruction: context.instruction } : {}),
        // Left out, the reply follows the language of the message being
        // answered, which is the customer's.
        ...(context?.language ? { language: context.language } : {}),
      });
      setSubject(answer.data.subject);
      setBody(answer.data.text);
    } catch (cause) {
      setFailed(aiUnavailable(cause) ? 'unavailable' : 'failed');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className='grid gap-2 rounded-xl border border-border bg-card p-3 shadow-xs'>
      <div className='flex items-center gap-1.5'>
        <Sparkles aria-hidden className='size-4 text-primary' />
        <p className='text-sm font-medium'>{words('mail.aiDraft')}</p>
      </div>
      <p className='text-xs text-muted-foreground'>
        {words('mail.aiDraftHint')}
      </p>
      <Input
        value={subject}
        disabled={busy}
        placeholder={words('emailStep.subject')}
        aria-label={words('emailStep.subject')}
        onChange={(event) => setSubject(event.target.value)}
      />
      <Textarea
        value={body}
        rows={5}
        disabled={busy}
        className='resize-none leading-relaxed'
        placeholder={words('emailStep.body')}
        aria-label={words('emailStep.body')}
        onChange={(event) => setBody(event.target.value)}
      />
      {failed ? (
        <p role='alert' className='text-xs text-destructive'>
          {words(
            failed === 'unavailable' ? 'mail.aiUnavailable' : 'mail.aiFailed',
          )}
        </p>
      ) : null}
      <div className='flex flex-wrap items-center justify-end gap-2'>
        <Button
          type='button'
          size='sm'
          variant='ghost'
          disabled={busy}
          onClick={onClose}
        >
          {words('cancel')}
        </Button>
        <Button
          type='button'
          size='sm'
          variant='outline'
          disabled={busy || empty}
          onClick={() => onUse({ subject, text: body })}
        >
          {words('mail.aiUseDraft')}
        </Button>
        <Button
          type='button'
          size='sm'
          disabled={busy || empty}
          onClick={() => void draft()}
        >
          {busy ? <Spinner /> : <Sparkles />}
          {words(busy ? 'mail.aiDrafting' : 'mail.aiDraft')}
        </Button>
      </div>
    </div>
  );
}
