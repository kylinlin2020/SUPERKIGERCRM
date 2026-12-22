import type { ReactElement } from 'react';
import { useCrmText, useMetadata, localDate, toText } from './api.js';
import { useAgentWords } from './work-agent-name.js';
import { AgentWords } from './work-agent.js';
import { RerunButton, RunButton } from './ai-buttons.js';
import { statusKey } from './lead-pool-rules.js';
import { useVerdictLabel } from './verdict-label.js';
import { AiFeedStatusBadge, AiWorkStatusChip } from './ai-work.js';
import { useLatestAiWork } from './ai-work-query.js';
import { aiStateWords } from './ai-state-words.js';
import type { FollowUpRequest } from './follow-up-request.js';
import type { EvaluationEntry, FollowedEntity } from './lead-evaluation.js';

// Atop the lead's timeline, where the AI stands on the lead: evaluating it, a
// verdict waiting, or the latest verdict and what became of it. It opens the
// evaluation in the activity feed (`onOpen`, given the entry), where the
// verdict lives whole (HistoryFeed) and is handled.
export function EvaluationStatus({
  entity = 'leads',
  recordId,
  onOpen,
  request,
  wide = false,
}: {
  entity?: FollowedEntity;
  recordId: string;
  onOpen: (entryId: string) => void;
  // Asking the AI to follow the record up again, at the chip's end.
  request?: FollowUpRequest;
  // Across its row, as atop a record's particulars.
  wide?: boolean;
}): ReactElement | null {
  const { data: meta } = useMetadata();
  const { text, language } = useCrmText();
  const words = useAgentWords();
  const label = useVerdictLabel();
  // While the AI works, read again every few seconds; when it finishes,
  // the page (the lead's feed) catches up with it.
  const { data: entry } = useLatestAiWork<EvaluationEntry>(
    `${entity}/${recordId}/evaluations/latest`,
  );
  // Before the first evaluation it shows nothing (EvaluateButton asks
  // for one); after, it reports the latest and asks for another.
  // What the AI concluded shows with or without a model to ask now;
  // asking again is the request's (useFollowUpRequest), which needs one.
  if (!meta || !entry) return null;
  const verdict = entry.ai.result;
  const decided = entry.status === 'accepted' || entry.status === 'dismissed';
  // One chip, not a row of its own: what the AI concluded and where that
  // stands. It opens the evaluation in the timeline, where it is handled;
  // the details say more on hover.
  // Without a model it stays, greyed (ai-buttons.tsx).
  const again =
    request && (request.available || request.needsModel)
      ? entry.status !== 'running'
      : false;
  // Where it stands, in words: who decided it and when, once decided.
  const statusLine = toText(
    decided
      ? text('evaluation.decidedBy', {
          status: text(`evaluation.statuses.${entry.status}`),
          name:
            meta.users.find((u) => u.id === entry.ai.decidedById)?.name ?? '',
          time: localDate(entry.ai.decidedAt, language, meta.settings.timeZone),
        })
      : entry.status === 'failed'
        ? text('evaluation.failed')
        : text(`evaluation.statuses.${statusKey(entry.status, entry.ai)}`),
  );
  // As tall as the small buttons beside it (h-7), the main action's, and
  // in their type size.
  return (
    <AiWorkStatusChip
      status={entry.status}
      wide={wide}
      className='font-sans font-normal tracking-normal'
      onOpen={() => onOpen(entry.id)}
      label={[
        words(entity, 'name', 'evaluation.start'),
        verdict ? label(verdict) : '',
        statusLine,
      ]
        .filter(Boolean)
        .join(' · ')}
      name={
        <AgentWords
          inButton
          work={entity}
          wordKey='name'
          fallback='evaluation.start'
        />
      }
      runningName={text(aiStateWords.followUp.running)}
      standing={statusLine}
      hint={
        <>
          {verdict ? <p className='font-medium'>{label(verdict)}</p> : null}
          {verdict?.summary ? (
            <p className='line-clamp-3 opacity-90'>{verdict.summary}</p>
          ) : null}
        </>
      }
      // Following it up again, after where it stands.
      again={
        again && request ? (
          <RerunButton
            asks={request.available}
            busy={request.busy}
            onAsk={request.ask}
            why={
              request.blockedBy === 'pool'
                ? text('pool.followUpBlocked')
                : undefined
            }
            label={words(entity, 'rerun', 'evaluation.askAgain')}
            hint={
              <AgentWords
                inButton
                work={entity}
                wordKey='rerun'
                fallback='evaluation.askAgain'
              />
            }
          />
        ) : null
      }
    />
  );
}

// Asks the AI to follow the record up before it ever has: a button beside
// the record's heading. After, the latest suggestion's chip stands there
// and asks again at its end (EvaluationStatus); evaluating again while a
// verdict waits sets that verdict aside. No card offers it.
export function EvaluateButton({
  request,
}: {
  request: FollowUpRequest;
}): ReactElement | null {
  const { text } = useCrmText();
  if (!(request.available || request.needsModel) || request.asked) return null;
  // Shaped as the suggestion's chip it gives way to (EvaluationStatus).
  return (
    <RunButton
      asks={request.available}
      busy={request.busy}
      onAsk={request.ask}
      why={
        request.blockedBy === 'pool' ? text('pool.followUpBlocked') : undefined
      }
    >
      <AgentWords
        inButton
        work={request.entity}
        wordKey='run'
        fallback='evaluation.start'
      />
    </RunButton>
  );
}

// An AI entry's summary on its line in the activity feed: what the AI
// concluded and what became of it. Opened, the entry shows the evaluation's
// own card (VerdictPanel), read-only.
export function EvaluationFeedEntry({
  entry,
}: {
  entry: { aiStatus?: unknown; ai?: unknown };
}): ReactElement | null {
  const { text } = useCrmText();
  const label = useVerdictLabel();
  const ai = (entry.ai ?? {}) as EvaluationEntry['ai'];
  const status = toText(entry.aiStatus);
  // One line on the timeline: the verdict, cut if it must be, and its
  // status; who decided and when on hover, as the line has no room.
  return (
    <>
      {ai.result && (
        <span className='min-w-0 truncate'>{label(ai.result)}</span>
      )}
      <AiFeedStatusBadge status={status} ai={ai}>
        {text(`evaluation.statuses.${statusKey(status, ai)}`)}
      </AiFeedStatusBadge>
    </>
  );
}
