import { isDeal, useVerdictLabel } from './verdict-label.js';
import { useRef, useState, type ReactElement, type ReactNode } from 'react';
import { AiFailure } from './ai-failure.js';
import { Check, Sparkles, X, Zap } from 'lucide-react';
import { StatusBadge } from '#components/status-badge';
import { Button } from '#components/ui/button';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '#components/ui/tooltip';
import { Spinner } from '#components/ui/spinner';
import { ErrorNotice } from './common.js';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '#components/ui/dialog';
import { useMailSetup } from './mail.js';
import {
  localDate,
  toText,
  useCrmApi,
  useCrmText,
  useMetadata,
  useRecord,
} from './api.js';
import { approverChoices } from './approver-choices.js';
import { useAgentWords } from './work-agent-name.js';
import { AgentWords } from './work-agent.js';
import { cardPin, recordPin } from './agent-chat/ask.js';
import { DiscussButton } from './agent-chat/discuss-button.js';
import { AiReviseForm, AiWorkCard } from './ai-work.js';
import {
  type FollowedEntity,
  type EvaluationEntry,
  type Plan,
} from './evaluation/types.js';
import {
  emailsNext,
  plansTask,
  carriedChanges,
} from './evaluation/planning.js';
import { VerdictList } from './evaluation/summary.js';
import { EmailHeading } from './evaluation/email.js';
import { ConversionPlan, ConvertFromVerdict } from './evaluation/conversion.js';
import {
  DealUpdates,
  DealTerms,
  DealContacts,
  ProposedApprovals,
} from './evaluation/deal.js';
import { PlannedTask } from './evaluation/planned-task.js';
import { Findings, WebResearch } from './evaluation/findings.js';
import { deferred } from './deferred.js';

const EmailStep = deferred(
  async () => (await import('./email-step.js')).EmailStep,
);

export { type Verdict } from './evaluation/types.js';
export { type DealVerdict } from './evaluation/types.js';
export { type AnyVerdict } from './evaluation/types.js';
export { type FollowedEntity } from './evaluation/types.js';
export { type EvaluationEntry } from './evaluation/types.js';
export { EmailHeading } from './evaluation/email.js';

// One verdict with what can be done about it: the card in a lead's or a
// deal's timeline, and a row of the "Waiting on me" page, which names the
// record in `heading`. Following up again is not offered here but atop the
// record's timeline.
export function VerdictPanel({
  entity = 'leads',
  entry,
  recordId,
  recordName,
  editable,
  onChanged,
  heading,
  full,
  onRevised,
  inFeed = false,
}: {
  entity?: FollowedEntity;
  entry: EvaluationEntry;
  recordId: string;
  recordName?: string;
  editable: boolean;
  onChanged: () => Promise<unknown>;
  // The card that replaces this one when the person has it redone.
  onRevised?: (entry: EvaluationEntry) => void;
  heading?: ReactNode;
  // Everything the verdict says, not only its reason: while it waits, and
  // when a decided one is opened in the timeline.
  full?: boolean;
  // Opened from its line in a record's timeline, which already names it and
  // its verdict: the card leads with what started it instead.
  inFeed?: boolean;
}): ReactElement | null {
  const { data: meta } = useMetadata();
  const { text, language } = useCrmText();
  const words = useAgentWords();
  const api = useCrmApi();
  const label = useVerdictLabel();
  const [busy, setBusy] = useState<string>();
  const [error, setError] = useState<unknown>();
  // Converting is the person's own, in the conversion dialog with the
  // proposed opportunity; accepting is recorded once it is done.
  const [converting, setConverting] = useState(false);
  // Accepting a deal's card that submits approvals asks first.
  const [confirmingApprovals, setConfirmingApprovals] = useState(false);
  // While "accept all" runs (an email's send, then the accept), so it is
  // done once: a second click, or the dialog's buttons, wait for it. The
  // ref holds it within the click, before the state renders.
  const [accepting, setAccepting] = useState(false);
  const acceptingRef = useRef(false);
  // What the person wants changed on the card, for the AI to redo it.
  const [instruction, setInstruction] = useState('');
  // The web findings and a deal's proposed updates the person unticked;
  // the rest are ticked. Kept as what was left out, so a card drawn while
  // the AI still works ticks everything once its result arrives. Apart,
  // as a deal and its company share field names (a description, a
  // currency, a source). The findings are written on their own with
  // "Write picked", or with the accept (a lead's into the lead, a deal's
  // into its company); a deal's updates with the accept.
  const [findingsOff, setFindingsOff] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const [updatesOff, setUpdatesOff] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const pickedFindings = (entry.ai.result?.enrich ?? [])
    .map((f) => f.field)
    .filter((field) => !findingsOff.has(field));
  const pickedUpdates = (
    entry.ai.result && isDeal(entry.ai.result) ? entry.ai.result.updates : []
  )
    .map((f) => f.field)
    .filter((field) => !updatesOff.has(field));
  // What the accept still writes: the findings unless already written on
  // their own, and a deal's updates unless written ahead of a send that
  // then failed. Each is told by its own record: the company's findings
  // written leave the deal's fields of the same names to write.
  const unwrittenFindings = entry.ai.enrichedAt ? [] : pickedFindings;
  const writtenUpdates = entry.ai.updatedFields ?? [];
  const unwrittenUpdates = pickedUpdates.filter(
    (field) => !writtenUpdates.includes(field),
  );
  const unwrittenCount = unwrittenFindings.length + unwrittenUpdates.length;
  // The request's fields: a lead's findings; a deal's updates, with its
  // company's findings apart.
  const picks =
    entity === 'leads'
      ? { fields: unwrittenFindings }
      : { fields: unwrittenUpdates, companyFields: unwrittenFindings };
  const base = `${entity}/${recordId}`;
  // An email as the next step is changed and sent on the card (EmailStep),
  // which accepts it once sent; without a mailbox to send from, the draft is
  // copied instead and the card accepted as any other.
  const canMail = useMailSetup().senders.length > 0;
  // The email draft's send, which the card's "accept all" calls.
  const emailSendRef = useRef<((all: boolean) => Promise<void>) | null>(null);
  // The proposed approvals kept, all to start with, each with its approver
  // (a sales manager by default), submitted with the accept.
  const [approvalPicks, setApprovalPicks] = useState<
    Record<number, { on: boolean; approverId: string }>
  >({});
  // The proposed contacts left out (all kept to start with).
  const [contactsOff, setContactsOff] = useState<ReadonlySet<number>>(
    () => new Set(),
  );
  // The task accepting creates, as the person changes it here: only
  // what they changed, over what the verdict proposes.
  const [plan, setPlan] = useState<Partial<Plan>>({});
  // When the card was drawn, to tell a task overdue.
  // oxlint-disable-next-line react/hook-use-state -- Keep the initial value for this mount.
  const [now] = useState(() => Date.now());
  // The deal itself, for the currency its amounts are in.
  const { data: followedRecord } = useRecord(
    entity === 'opportunities' ? 'opportunities' : undefined,
    recordId,
  );
  // The planned task the step carries on, if any, as it is now.
  const { data: carriedOn } = useRecord(
    'tasks',
    entry.ai.result?.nextStep?.taskId || undefined,
  );
  if (!meta) return null;
  const act = async (
    name: string,
    call: () => Promise<unknown>,
  ): Promise<void> => {
    setBusy(name);
    setError(undefined);
    try {
      await call();
      await onChanged();
    } catch (e) {
      setError(e);
    } finally {
      setBusy(undefined);
    }
  };
  // Accepting writes the findings still ticked with it.
  const decide = (decision: 'accept' | 'dismiss'): Promise<void> =>
    act(decision, () =>
      api(`${base}/evaluations/${entry.id}/decide`, 'POST', {
        decision,
        ...(decision === 'accept'
          ? {
              ...picks,
              task: existing
                ? { mode: overdue ? 'report' : 'reschedule', ...plan }
                : plan,
              // Only a deal's card proposes contacts and approvals.
              ...(verdict && isDeal(verdict) && verdict.contacts?.length
                ? {
                    contacts: verdict.contacts
                      .map((_, index) => index)
                      .filter((index) => !contactsOff.has(index)),
                  }
                : {}),
              ...(verdict && isDeal(verdict) && verdict.approvals?.length
                ? {
                    approvals: verdict.approvals.flatMap((_, index) => {
                      const pick = approvalPicks[index];
                      if (pick && !pick.on) return [];
                      return [
                        {
                          index,
                          ...(pick?.approverId
                            ? { approverId: pick.approverId }
                            : {}),
                        },
                      ];
                    }),
                  }
                : {}),
            }
          : {}),
      }),
    );
  // An email card writes them before its message goes, so a send the
  // provider refuses keeps them; the accept that follows the send leaves
  // them be. The card then shows them written.
  const writeTicked = async (): Promise<void> => {
    if (!unwrittenCount) return;
    await api(`${base}/evaluations/${entry.id}/enrich`, 'POST', picks);
    await onChanged();
  };
  // A conversion writes them first: the lead is read-only once converted,
  // and the company it becomes takes the corrected particulars.
  const convert = (): Promise<void> =>
    act('accept', async () => {
      if (unwrittenCount)
        await api(`${base}/evaluations/${entry.id}/enrich`, 'POST', picks);
      setConverting(true);
    });
  // The whole card accepted: an email to send goes from its draft, as it
  // stands, the ticked fields written first, and accepts the card once
  // sent; a lead to convert opens the conversion; otherwise the accept.
  const acceptAll = async (): Promise<void> => {
    if (acceptingRef.current) return;
    acceptingRef.current = true;
    setAccepting(true);
    try {
      await (verdict && emailsNext(verdict) && canMail
        ? (emailSendRef.current?.(true) ?? Promise.resolve())
        : verdict?.recommendation === 'convert'
          ? convert()
          : decide('accept'));
    } finally {
      acceptingRef.current = false;
      setAccepting(false);
    }
  };
  // Accepting is under way: nothing else is decided meanwhile.
  const locked = accepting || busy === 'accept';
  // Redoes the card as asked: the AI writes a new one, which replaces this.
  const revise = (): Promise<void> =>
    act('revise', async () => {
      const result = await api<{ data: EvaluationEntry }>(
        `${base}/evaluate`,
        'POST',
        {
          revise: entry.id,
          instruction: instruction.trim(),
        },
      );
      setInstruction('');
      onRevised?.(result.data);
    });
  const verdict = entry.ai.result;
  // A waiting card the reader decides, whose accept plans a task.
  const planning =
    entry.status === 'pending' &&
    editable &&
    Boolean(verdict && plansTask(verdict));
  const existing = verdict?.nextStep?.taskId ? carriedOn?.record : undefined;
  const overdue = existing
    ? new Date(toText(existing.dueAt)).getTime() < now
    : false;
  // Done but its outcome not written yet: nothing to accept.
  // Telling what came of the task: by default when it is overdue, and
  // whenever the person says it was done.
  const reporting = Boolean(
    existing && (plan.mode ?? (overdue ? 'report' : 'reschedule')) === 'report',
  );
  // Carrying on a task that is ready as it is: accepting changes
  // nothing on it.
  const unchanged =
    existing && verdict && !reporting
      ? carriedChanges(existing, verdict, plan, overdue).none
      : false;
  // The approvals the accept would submit, as ticked, each with its
  // approver (someone other than the reader, unless no one else may
  // approve).
  const approvers = approverChoices(meta.users, meta.userId);
  const submitting = (
    verdict && isDeal(verdict) ? (verdict.approvals ?? []) : []
  ).flatMap((approval, index) => {
    const pick = approvalPicks[index];
    if (pick && !pick.on) return [];
    const approverId = pick?.approverId || approvers[0]?.id || '';
    return [
      {
        ...approval,
        approver: meta.users.find((u) => u.id === approverId)?.name ?? '—',
      },
    ];
  });
  const decider = meta.users.find((u) => u.id === entry.ai.decidedById)?.name;
  // What accepting all of it does, step by step, for its hover.
  const describeAcceptance = () => {
    if (!verdict) return [];
    const taskName =
      toText(plan.name ?? '').trim() ||
      toText(existing?.name ?? '') ||
      toText(verdict?.nextStep?.subject ?? '');
    const keptContacts = isDeal(verdict)
      ? (verdict.contacts?.length ?? 0) - contactsOff.size
      : 0;
    const taskAction = () => {
      const options = { name: taskName };
      if (!existing) return text('evaluation.will.plan', options);
      if (reporting) return text('evaluation.will.report', options);
      if (overdue) return text('evaluation.will.reschedule', options);
      return unchanged ? null : text('evaluation.will.update', options);
    };
    return [
      unwrittenCount > 0 &&
        text(
          entity === 'leads'
            ? 'evaluation.will.write'
            : 'evaluation.will.writeCompany',
          { count: unwrittenCount },
        ),
      emailsNext(verdict) &&
        (canMail
          ? text('evaluation.will.send', {
              subject: verdict.email?.subject ?? '',
            })
          : text('evaluation.will.sendYourself')),
      planning && taskAction(),
      verdict.recommendation === 'nurture' && text('evaluation.will.nurture'),
      verdict.recommendation === 'invalid' && text('evaluation.will.invalid'),
      verdict.recommendation === 'convert' && text('evaluation.will.convert'),
      isDeal(verdict) &&
        verdict.recommendation === 'advance' &&
        verdict.stage &&
        text('evaluation.will.stage', {
          stage: text(`options.${verdict.stage}`),
        }),
      verdict.recommendation === 'pause' && text('evaluation.will.pause'),
      verdict.recommendation === 'lose' && text('evaluation.will.lose'),
      keptContacts > 0 &&
        text('evaluation.will.contacts', { count: keptContacts }),
      submitting.length > 0 &&
        text('evaluation.will.approvals', { count: submitting.length }),
      text('evaluation.will.mark'),
    ].filter((step): step is string => Boolean(step));
  };

  // What started a follow-up the system began, said on the card.
  const startedBy = entry.ai.trigger
    ? entry.ai.decidedApprovals?.length
      ? text('evaluation.trigger.approvalsDecided', {
          approvals: entry.ai.decidedApprovals
            .map(
              (approval) =>
                `${approval.name} ${text(`options.${approval.status}`)}`,
            )
            .join(' · '),
        })
      : text(`evaluation.trigger.${entry.ai.trigger}`, {
          defaultValue: '',
          // Silent: the stale days as now set.
          days: meta.settings.leadStaleDays,
        })
    : '';
  const instructor = meta.users.find(
    (u) => u.id === entry.ai.instructedById,
  )?.name;
  const renderHeading = () => (
    <>
      {/* The heading, with asking and deciding at its top right; on a card
          too narrow for both (a phone), they take a row of their own under
          it, from the left, rather than hang at the right of a second row. */}
      {/* Empty in the timeline when nothing started it and nothing has
          been decided: the card then opens on its conclusion. */}
      <div className='flex flex-wrap items-center gap-2 empty:hidden'>
        {inFeed ? (
          startedBy ? (
            // Led by a spark: something set it going.
            <span className='flex min-w-0 flex-1 items-center gap-1.5 text-xs text-muted-foreground'>
              <Zap aria-hidden className='size-3 shrink-0' />
              {startedBy}
            </span>
          ) : null
        ) : (
          <>
            <Sparkles className='size-4 shrink-0 text-primary' />
            {heading ?? (
              <span className='shrink-0 font-medium'>
                <AgentWords
                  work={entity}
                  wordKey='suggestion'
                  fallback='evaluation.title'
                />
              </span>
            )}
            {verdict && (
              <StatusBadge tone={entry.status === 'pending' ? 'ai' : 'muted'}>
                {label(verdict)}
              </StatusBadge>
            )}
          </>
        )}
        {(entry.status === 'accepted' || entry.status === 'dismissed') && (
          <span className='text-xs text-muted-foreground'>
            {text('evaluation.decidedBy', {
              status: text(`evaluation.statuses.${entry.status}`),
              name: decider ?? '',
              time: localDate(
                entry.ai.decidedAt,
                language,
                meta.settings.timeZone,
              ),
            })}
          </span>
        )}
      </div>
      {/* A follow-up the system started says what started it. */}
      {!inFeed && startedBy ? (
        <p className='flex items-center gap-1.5 text-muted-foreground'>
          <Zap aria-hidden className='size-3.5 shrink-0' />
          {startedBy}
        </p>
      ) : null}
      {/* A card redone on someone's word says whose and what. */}
      {entry.ai.instruction && (
        <p className='text-muted-foreground'>
          {text('evaluation.instructionBy', {
            name: instructor ?? '',
            text: entry.ai.instruction,
          })}
        </p>
      )}
      {entry.status === 'running' && (
        <p className='flex items-center gap-2 text-muted-foreground'>
          <Spinner />
          {/* Not begun yet: waiting its turn behind other follow-ups. */}
          {!entry.ai.startedAt ? (
            text('evaluation.queued')
          ) : entry.ai.instruction ? (
            text('evaluation.revising')
          ) : (
            <AgentWords
              work={entity}
              wordKey='running.followUp'
              fallback='evaluation.running'
            />
          )}
        </p>
      )}
      {entry.status === 'failed' && (
        <AiFailure
          message={toText(text('evaluation.failed'))}
          error={entry.ai.error}
        />
      )}
    </>
  );
  const recommendation = () => (
    <>
      {/* The reason always; the rest while the verdict waits. */}
      {verdict && (
        <VerdictList
          verdict={verdict}
          full={full ?? entry.status === 'pending'}
          planned={planning}
          emailStep={
            verdict.email && emailsNext(verdict) ? (
              <EmailStep
                entity={entity}
                recordId={recordId}
                draft={verdict.email}
                editable={entry.status === 'pending' && editable}
                beforeSend={writeTicked}
                onSent={(all) =>
                  all
                    ? decide('accept')
                    : // The email alone: accepted as sent, nothing else
                      // written.
                      act('accept', () =>
                        api(`${base}/evaluations/${entry.id}/decide`, 'POST', {
                          decision: 'accept',
                        }),
                      )
                }
                sendRef={emailSendRef}
                heading={
                  <EmailHeading
                    // When the AI suggests sending it: today, or in so many
                    // days.
                    when={
                      verdict.nextStep
                        ? toText(
                            verdict.nextStep.inDays > 0
                              ? text('evaluation.inDays', {
                                  count: verdict.nextStep.inDays,
                                })
                              : text('evaluation.today'),
                          )
                        : undefined
                    }
                  />
                }
              />
            ) : undefined
          }
          conversion={
            entry.status === 'pending' &&
            verdict.recommendation === 'convert' ? (
              <ConversionPlan leadId={recordId} verdict={verdict} />
            ) : undefined
          }
        />
      )}
    </>
  );
  const dealProposals = () => (
    <>
      {/* A deal's amount or close date to change, ticked to be written
          with the accept. */}
      {verdict && isDeal(verdict) && verdict.updates.length > 0 && (
        <DealUpdates
          entry={entry}
          updates={verdict.updates}
          currency={toText(followedRecord?.record.currency) || undefined}
          editable={editable && entry.status === 'pending'}
          off={updatesOff}
          onToggle={setUpdatesOff}
        />
      )}
      {/* The terms on the table and where each stands, so what is still to
          be approved shows at a glance. */}
      {verdict && isDeal(verdict) && (verdict.terms?.length ?? 0) > 0 && (
        <DealTerms terms={verdict.terms ?? []} />
      )}
      {/* The customer's people and their parts, set with the accept. */}
      {verdict && isDeal(verdict) && (verdict.contacts?.length ?? 0) > 0 && (
        <DealContacts
          entry={entry}
          contacts={verdict.contacts ?? []}
          editable={editable && entry.status === 'pending'}
          off={contactsOff}
          onToggle={setContactsOff}
        />
      )}
      {/* Approvals to request first, submitted with the accept. */}
      {verdict && isDeal(verdict) && (verdict.approvals?.length ?? 0) > 0 && (
        <ProposedApprovals
          entry={entry}
          approvals={verdict.approvals ?? []}
          editable={editable && entry.status === 'pending'}
          picks={approvalPicks}
          onPick={setApprovalPicks}
        />
      )}
    </>
  );
  const taskAndResearch = () => (
    <>
      {/* What accepting will create, laid out and changeable. */}
      {planning && verdict && (
        <PlannedTask
          verdict={verdict}
          entity={entity}
          recordId={recordId}
          plan={plan}
          onPlan={setPlan}
          disabled={Boolean(busy)}
          existing={existing}
          overdue={overdue}
        />
      )}
      {/* What the web says about the company, to fill the lead (or the
          deal's company) with. */}
      {verdict && (verdict.enrich?.length ?? 0) > 0 && (
        <Findings
          entry={entry}
          entity={entity}
          recordId={recordId}
          // Still writable once the email alone was sent, accepting the
          // card without them.
          editable={
            editable &&
            (entry.status === 'pending' || entry.status === 'accepted')
          }
          onChanged={onChanged}
          off={findingsOff}
          onToggle={setFindingsOff}
        />
      )}
      {/* The web look-up behind it, folded: what it found and the pages. */}
      <WebResearch entry={entry} />
      <ErrorNotice error={error} />
    </>
  );
  const actions = () => (
    <>
      {/* Everything to do with it, at the card's foot where reading it
          ends: talking it over at the left; at the right dismissing it and
          accepting all of it, whose hover lists what that does. Its parts
          have their own actions where they are drawn: the email its send,
          the fields their writing. */}
      {entry.status === 'pending' && verdict && (
        <div className='grid gap-3 border-t border-border pt-3'>
          {/* First, redoing it in a sentence: the row stays without a model,
              its button greyed. */}
          {/* Redo the card in a sentence: another channel, another time,
              something the AI did not know. Questions that change nothing
              go to the chat ("Ask AI") instead. Without a model the row
              stays, its button greyed. */}
          {editable && (
            <AiReviseForm
              value={instruction}
              onChange={setInstruction}
              placeholder={toText(text('evaluation.revisePlaceholder'))}
              asks={Boolean(meta?.assistant)}
              busy={Boolean(busy)}
              revising={busy === 'revise'}
              onRevise={() => void revise()}
            />
          )}
          <div className='flex flex-wrap items-center justify-end gap-2'>
            {/* At its left: talking it over with the AI, a conversation of
              its own that changes nothing. */}
            <span className='mr-auto flex items-center gap-1'>
              <DiscussButton
                pins={[
                  recordPin(entity, recordId, recordName ?? ''),
                  cardPin(
                    entry.id,
                    `${words(entity, 'suggestion', 'evaluation.title')} · ${label(verdict)}`,
                  ),
                ]}
              />
            </span>
            {editable && (
              <>
                <Button
                  size='sm'
                  variant='ghost'
                  disabled={Boolean(busy) || accepting}
                  onClick={() => void decide('dismiss')}
                >
                  {busy === 'dismiss' ? <Spinner /> : <X />}
                  {text('evaluation.dismiss')}
                </Button>
                <Tooltip>
                  <TooltipTrigger
                    render={
                      <Button
                        size='sm'
                        className='bg-primary text-primary-foreground hover:bg-primary/90'
                        disabled={
                          Boolean(busy) ||
                          accepting ||
                          (reporting && !toText(plan.outcome).trim())
                        }
                        onClick={() =>
                          // Approvals to submit are confirmed first, before
                          // any email goes or anything is written.
                          submitting.length
                            ? setConfirmingApprovals(true)
                            : void acceptAll()
                        }
                      />
                    }
                  >
                    {locked ? <Spinner /> : <Check />}
                    {text('evaluation.acceptAll')}
                  </TooltipTrigger>
                  <TooltipContent className='max-w-80 flex-col items-start gap-1'>
                    <p className='font-medium'>
                      {text('evaluation.will.title')}
                    </p>
                    <ul className='list-disc space-y-0.5 pl-4'>
                      {describeAcceptance().map((step) => (
                        <li key={step}>{step}</li>
                      ))}
                    </ul>
                  </TooltipContent>
                </Tooltip>
              </>
            )}
          </div>
        </div>
      )}
    </>
  );
  const dialogs = () => (
    <>
      {converting && verdict && !isDeal(verdict) && (
        <ConvertFromVerdict
          leadId={recordId}
          opportunity={verdict.opportunity ?? null}
          onClose={() => setConverting(false)}
          onConverted={() =>
            api(`${base}/evaluations/${entry.id}/decide`, 'POST', {
              decision: 'accept',
            }).then(onChanged)
          }
        />
      )}
      {/* Submitting approvals notifies their approvers: said and confirmed
          before the accept goes. */}
      <Dialog
        open={confirmingApprovals}
        onOpenChange={(open) => {
          if (!open && !locked) setConfirmingApprovals(false);
        }}
      >
        <DialogContent className='sm:max-w-lg' showCloseButton={!locked}>
          <DialogHeader>
            <DialogTitle>
              {text('evaluation.deal.confirmTitle', {
                count: submitting.length,
              })}
            </DialogTitle>
            <DialogDescription>
              {text('evaluation.deal.confirmHint')}
            </DialogDescription>
          </DialogHeader>
          <ul className='grid gap-2 text-sm'>
            {submitting.map((approval) => (
              <li
                key={`${approval.topic}-${approval.name}`}
                className='flex items-center gap-2'
              >
                <StatusBadge tone='warning'>
                  {text(`options.${approval.topic}`, {
                    defaultValue: approval.topic,
                  })}
                </StatusBadge>
                <span className='min-w-0 flex-1 truncate'>{approval.name}</span>
                <span className='shrink-0 text-muted-foreground'>
                  {text('fields.approverId')}
                  {language.startsWith('zh') ? '：' : ': '}
                  {approval.approver}
                </span>
              </li>
            ))}
          </ul>
          <DialogFooter>
            <Button
              variant='outline'
              disabled={locked}
              onClick={() => setConfirmingApprovals(false)}
            >
              {text('cancel')}
            </Button>
            <Button
              className='bg-primary text-primary-foreground hover:bg-primary/90'
              disabled={locked}
              onClick={() =>
                void acceptAll().then(() => setConfirmingApprovals(false))
              }
            >
              {locked && <Spinner />}
              {text('evaluation.deal.confirmSubmit')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
  return (
    // On the card's own white, waiting or decided. Its fields show focus
    // as lightly as the inline editor does.
    <AiWorkCard>
      {renderHeading()}
      {recommendation()}
      {dealProposals()}
      {taskAndResearch()}
      {actions()}
      {dialogs()}
    </AiWorkCard>
  );
}
