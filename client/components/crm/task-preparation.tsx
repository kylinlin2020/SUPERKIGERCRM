import { useState, type ReactElement } from 'react';
import { AiFailure } from './ai-failure.js';
import { Check, Sparkles, X, Zap } from 'lucide-react';
import { Button } from '#components/ui/button';
import { Spinner } from '#components/ui/spinner';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '#components/ui/tooltip';
import { ErrorNotice } from './common.js';
import { Row } from './evaluation-row.js';
import {
  AiFeedStatusBadge,
  AiReviseForm,
  AiWorkCard,
  AiWorkStatusChip,
} from './ai-work.js';
import { useLatestAiWork } from './ai-work-query.js';
import { aiStateWords } from './ai-state-words.js';
import { doesTask } from '../../../server/providers/crm/task-participants.js';
import {
  localDate,
  toText,
  useCrmApi,
  useCrmText,
  useMetadata,
  useRefresh,
  type CrmRecord,
} from './api.js';
import { useAgentWords } from './work-agent-name.js';
import { AgentWords } from './work-agent.js';
import { cardPin, recordPin } from './agent-chat/ask.js';
import { DiscussButton } from './agent-chat/discuss-button.js';
import { RerunButton, RunButton } from './ai-buttons.js';

// The AI's preparation of a task for its owner
// (server/providers/crm/task-preparation.ts): what the task should achieve,
// where things stand, who is on the other side, recent news about the
// company, the questions to ask, what to bring, the risks and the points to
// cover. It changes nothing; whoever may edit the task may write its points
// into the task's description. On the task's timeline, for the people doing
// the task alone: its owner and its participants.

export interface TaskPreparation {
  summary: string;
  brief: string;
  people: { name: string; note: string }[];
  company: string | null;
  questions: string[];
  bring: string[];
  risks: string[];
  agenda: string[];
}
export interface PrepEntry {
  id: string;
  recordId: string;
  status:
    'running' | 'pending' | 'accepted' | 'dismissed' | 'failed' | 'superseded';
  createdAt: string;
  ai: {
    result?: TaskPreparation;
    error?: string;
    trigger?: string;
    decidedById?: string;
    decidedAt?: string;
    revises?: string;
    instruction?: string;
    instructedById?: string;
    startedAt?: string;
  };
}

export function PrepPanel({
  entry,
  task,
  onChanged,
  inFeed = false,
}: {
  entry: PrepEntry;
  task: CrmRecord;
  onChanged: () => Promise<unknown>;
  // Opened from its line in the task's timeline, which already names it:
  // the card leaves its own heading out, as a follow-up's card does there.
  inFeed?: boolean;
}): ReactElement | null {
  const { data: meta } = useMetadata();
  const { text, language } = useCrmText();
  const words = useAgentWords();
  const api = useCrmApi();
  const prep = entry.ai.result;
  const [busy, setBusy] = useState<'accept' | 'dismiss' | 'revise'>();
  const [instruction, setInstruction] = useState('');
  const [error, setError] = useState<unknown>();
  if (!meta) return null;
  const taskId = toText(task.id);
  // The task's people's to act on, while it waits and the task is open;
  // writing it in also needs the right to edit the task, which the server
  // checks.
  const deciding =
    entry.status === 'pending' &&
    doesTask(task, meta.userId) &&
    task.status === 'open';
  const decide = (decision: 'accept' | 'dismiss'): void => {
    setBusy(decision);
    setError(undefined);
    api(`tasks/${taskId}/preparations/${entry.id}/decide`, 'POST', {
      decision,
    })
      .then(() => onChanged())
      .catch(setError)
      .finally(() => setBusy(undefined));
  };
  const revise = (): void => {
    setBusy('revise');
    setError(undefined);
    api(`tasks/${taskId}/prepare`, 'POST', {
      revise: entry.id,
      instruction: instruction.trim(),
    })
      .then(async () => {
        setInstruction('');
        await onChanged();
      })
      .catch(setError)
      .finally(() => setBusy(undefined));
  };
  const nameOf = (id: unknown): string =>
    meta.users.find((u) => u.id === toText(id))?.name ?? '';
  const list = (items: string[], ordered = false) => {
    if (!items.length) return null;
    const Tag = ordered ? 'ol' : 'ul';
    return (
      <Tag
        className={`${ordered ? 'list-decimal' : 'list-disc'} space-y-0.5 pl-5`}
      >
        {items.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </Tag>
    );
  };
  // What writing it into the task does, on the button's hover.
  const willDo = prep
    ? [
        prep.agenda.length || prep.bring.length
          ? text('taskPrep.will.prep')
          : null,
        prep.questions.length ? text('taskPrep.will.questions') : null,
        text('taskPrep.will.keep'),
        text('evaluation.will.mark'),
      ].filter((step): step is string => Boolean(step))
    : [];
  return (
    <AiWorkCard>
      {/* The heading and who decided it; in the timeline, whose line names
          it, what started it instead, the card otherwise opening on its
          conclusion. */}
      <div className='flex flex-wrap items-center gap-2 empty:hidden'>
        {inFeed ? (
          entry.ai.trigger ? (
            <span className='flex min-w-0 flex-1 items-center gap-1.5 text-xs text-muted-foreground'>
              <Zap aria-hidden className='size-3 shrink-0' />
              {text(`taskPrep.trigger.${entry.ai.trigger}`, {
                defaultValue: '',
              })}
            </span>
          ) : null
        ) : (
          <>
            <Sparkles className='size-4 shrink-0 text-primary' />
            <span className='shrink-0 font-medium'>
              <AgentWords
                work='tasks'
                wordKey='preparation'
                fallback='taskPrep.ask'
              />
            </span>
          </>
        )}
        {(entry.status === 'accepted' || entry.status === 'dismissed') && (
          <span className='text-xs text-muted-foreground'>
            {text('evaluation.decidedBy', {
              status: text(
                entry.status === 'accepted'
                  ? 'taskPrep.written'
                  : 'evaluation.statuses.dismissed',
              ),
              name: nameOf(entry.ai.decidedById),
              time: localDate(
                entry.ai.decidedAt,
                language,
                meta.settings.timeZone,
              ),
            })}
          </span>
        )}
      </div>
      {entry.ai.instruction && (
        <p className='text-muted-foreground'>
          {text('evaluation.instructionBy', {
            name: nameOf(entry.ai.instructedById),
            text: entry.ai.instruction,
          })}
        </p>
      )}
      {entry.status === 'running' && (
        <p className='flex items-center gap-2 text-muted-foreground'>
          <Spinner />
          {!entry.ai.startedAt ? (
            text('evaluation.queued')
          ) : entry.ai.instruction ? (
            text('evaluation.revising')
          ) : (
            <AgentWords
              work='tasks'
              wordKey='running.prep'
              fallback='taskPrep.running'
            />
          )}
        </p>
      )}
      {entry.status === 'failed' && (
        <AiFailure
          message={toText(text('taskPrep.failed'))}
          error={entry.ai.error}
        />
      )}
      {/* What it is for leads as a sentence, then where things stand. */}
      {prep && (
        <p className='leading-relaxed font-medium text-foreground'>
          {prep.summary}
        </p>
      )}
      {prep?.brief ? (
        <p className='leading-relaxed text-foreground/90'>{prep.brief}</p>
      ) : null}
      {prep && (
        <dl className='grid grid-cols-[max-content_minmax(0,1fr)] gap-x-3 gap-y-2'>
          {prep.agenda.length > 0 && (
            <Row label={text('taskPrep.agenda')}>{list(prep.agenda, true)}</Row>
          )}
          {prep.questions.length > 0 && (
            <Row label={text('taskPrep.questions')}>{list(prep.questions)}</Row>
          )}
          {prep.people.length > 0 && (
            <Row label={text('taskPrep.people')}>
              <ul className='space-y-0.5'>
                {prep.people.map((person) => (
                  <li key={person.name}>
                    <span className='font-medium'>{person.name}</span>
                    {person.note ? (
                      <span className='text-muted-foreground'>
                        {language.startsWith('zh') ? '：' : ': '}
                        {person.note}
                      </span>
                    ) : null}
                  </li>
                ))}
              </ul>
            </Row>
          )}
          {prep.bring.length > 0 && (
            <Row label={text('taskPrep.bring')}>{list(prep.bring)}</Row>
          )}
          {prep.risks.length > 0 && (
            <Row label={text('taskPrep.risks')}>{list(prep.risks)}</Row>
          )}
          {prep.company ? (
            <Row label={text('taskPrep.company')}>
              <span className='break-words whitespace-pre-line'>
                {prep.company}
              </span>
            </Row>
          ) : null}
        </dl>
      )}
      <ErrorNotice error={error} />
      {/* Everything to do with it, at the card's foot as on a follow-up's
          card: redoing it in a sentence; then talking it over at the left
          and, at the right, setting it aside or writing it into the task,
          whose hover says what that does. */}
      {entry.status === 'pending' && prep && (
        <div className='grid gap-3 border-t border-border pt-3'>
          {deciding && (
            <AiReviseForm
              value={instruction}
              onChange={setInstruction}
              placeholder={toText(text('taskPrep.revisePlaceholder'))}
              asks={Boolean(meta.assistant)}
              busy={Boolean(busy)}
              revising={busy === 'revise'}
              onRevise={revise}
            />
          )}
          <div className='flex flex-wrap items-center justify-end gap-2'>
            <span className='mr-auto flex items-center gap-1'>
              <DiscussButton
                pins={[
                  recordPin('tasks', taskId, toText(task.name)),
                  cardPin(
                    entry.id,
                    `${words('tasks', 'preparation', 'taskPrep.ask')} · ${toText(task.name)}`,
                  ),
                ]}
              />
            </span>
            {deciding && (
              <>
                <Button
                  size='sm'
                  variant='ghost'
                  disabled={Boolean(busy)}
                  onClick={() => decide('dismiss')}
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
                        disabled={Boolean(busy)}
                        onClick={() => decide('accept')}
                      />
                    }
                  >
                    {busy === 'accept' ? <Spinner /> : <Check />}
                    {text('taskPrep.accept')}
                  </TooltipTrigger>
                  <TooltipContent className='max-w-80 flex-col items-start gap-1'>
                    <p className='font-medium'>{text('taskPrep.will.title')}</p>
                    <ul className='list-disc space-y-0.5 pl-4'>
                      {willDo.map((step) => (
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
    </AiWorkCard>
  );
}

// Atop a task's particulars, for its owner and participants: the newest
// preparation on one
// chip, as a lead's follow-up reads (EvaluationStatus), opening it in the
// timeline, then asking again; before the first, a button that asks.
export function PrepStatus({
  task,
  onOpen,
}: {
  task: CrmRecord;
  onOpen: (entryId: string) => void;
}): ReactElement | null {
  const { data: meta } = useMetadata();
  const { text } = useCrmText();
  const words = useAgentWords();
  const api = useCrmApi();
  const refresh = useRefresh();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  const taskId = toText(task.id);
  const mine = Boolean(meta && doesTask(task, meta.userId));
  const { data: entry } = useLatestAiWork<PrepEntry>(
    `tasks/${taskId}/preparations/latest`,
    mine,
  );
  if (!meta || !mine) return null;
  // Only an open task with a record to prepare from is theirs to ask
  // about, and asking needs a model.
  const preparable =
    task.status === 'open' &&
    Boolean(task.leadId || task.companyId || task.opportunityId);
  const mayAsk = meta.assistant === true && preparable;
  // Preparable but no model to ask: the buttons stay, greyed
  // (ai-buttons.tsx).
  const needsModel = meta.assistant !== true && preparable;
  if (!entry && !mayAsk && !needsModel && !error) return null;
  const ask = (): void => {
    setBusy(true);
    setError(undefined);
    api(`tasks/${taskId}/prepare`, 'POST', {})
      .then(() => refresh())
      .catch(setError)
      .finally(() => setBusy(false));
  };
  const again = (mayAsk || needsModel) && entry?.status !== 'running';
  const standing =
    entry?.status === 'running'
      ? text('taskPrep.working')
      : entry?.status === 'accepted'
        ? text('taskPrep.written')
        : text(`evaluation.statuses.${toText(entry?.status)}`);
  const prep = entry?.ai.result;
  return (
    <div className='flex flex-wrap items-center gap-1'>
      {entry ? (
        <AiWorkStatusChip
          status={toText(entry.status)}
          onOpen={() => onOpen(entry.id)}
          label={[words('tasks', 'name', 'taskPrep.ask'), standing]
            .filter(Boolean)
            .join(' · ')}
          name={
            <AgentWords
              inButton
              work='tasks'
              wordKey='name'
              fallback='taskPrep.ask'
            />
          }
          runningName={text(aiStateWords.prep.running)}
          standing={toText(standing)}
          hint={
            prep?.summary ? (
              <p className='line-clamp-3 font-medium'>{prep.summary}</p>
            ) : null
          }
          again={
            again ? (
              <RerunButton
                asks={mayAsk}
                busy={busy}
                onAsk={ask}
                label={words('tasks', 'rerun', 'taskPrep.again')}
                hint={
                  <AgentWords
                    inButton
                    work='tasks'
                    wordKey='rerun'
                    fallback='taskPrep.again'
                  />
                }
              />
            ) : null
          }
        />
      ) : (
        // Shaped as a lead's first follow-up button (EvaluateButton).
        <RunButton asks={mayAsk} busy={busy} onAsk={ask}>
          <AgentWords
            inButton
            work='tasks'
            wordKey='run'
            fallback='taskPrep.ask'
          />
        </RunButton>
      )}
      <ErrorNotice error={error} />
    </div>
  );
}

// A preparation's line on the task's timeline: where it stands, as a
// follow-up's line shows its status, who decided it and when on hover.
export function PrepFeedEntry({
  entry,
}: {
  entry: { aiStatus?: unknown; ai?: unknown };
}): ReactElement {
  const { text } = useCrmText();
  const ai = (entry.ai ?? {}) as PrepEntry['ai'];
  const status = toText(entry.aiStatus);
  return (
    <AiFeedStatusBadge status={status} ai={ai}>
      {text(
        status === 'accepted'
          ? 'taskPrep.written'
          : `evaluation.statuses.${status}`,
      )}
    </AiFeedStatusBadge>
  );
}
