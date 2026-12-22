import { FORM_FOCUS } from '#components/crm/focus';
import type { ReactElement, ReactNode } from 'react';
import { Sparkles } from 'lucide-react';
import { StatusBadge } from '#components/status-badge';
import { Spinner } from '#components/ui/spinner';
import { Textarea } from '#components/ui/textarea';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '#components/ui/tooltip';
import { localDate, toText, useCrmText, useMetadata } from './api.js';
import { AiStatusWord } from './ai-status-word.js';
import { ReviseButton } from './ai-buttons.js';
import { DEFAULT_TIME_ZONE } from '../../../server/providers/crm/zone-time.js';

// What the AI's suggestion cards share: a lead's or a deal's follow-up
// (lead-evaluation.tsx, evaluation-status.tsx), an approval's review
// (approval-review.tsx) and a task's preparation (task-preparation.tsx).
// Each has a chip atop its record saying where the latest stands, a card
// in the record's timeline with a sentence to redo it, and a badge on the
// timeline's line. The chip reads the latest with useLatestAiWork
// (ai-work-query.ts).

// The card in the timeline, on its own white whether waiting or decided,
// its inputs ringed when focused as the CRM's forms are.
export function AiWorkCard({
  children,
}: {
  children: ReactNode;
}): ReactElement {
  return (
    <section
      className={`@container grid grid-cols-[minmax(0,1fr)] gap-3 rounded-xl border border-border bg-card p-4 text-sm shadow-xs ${FORM_FOCUS}`}
    >
      {children}
    </section>
  );
}

// The chip atop a record: whose it is and where the latest stands, opening
// it in the timeline; its hover says more (`hint`), ending in where it
// stands (`standing`) and what a click does. Asking again (`again`) sits at
// its end.
export function AiWorkStatusChip({
  status,
  name,
  runningName,
  label,
  hint,
  standing,
  again,
  wide = false,
  className = '',
  onOpen,
}: {
  status: string;
  // The agent's name, and the words for it while it works.
  name: ReactNode;
  runningName: ReactNode;
  // What a screen reader hears for the chip.
  label: string;
  hint?: ReactNode;
  standing: string;
  again?: ReactNode;
  // Across its row, as atop a record's particulars.
  wide?: boolean;
  className?: string;
  onOpen: () => void;
}): ReactElement {
  const { text, language } = useCrmText();
  // On the AI's tint whatever it stands at, its dot saying where; at work,
  // the AI's state tag's words, as on a list's row (ai-state-tag.tsx).
  const live = status === 'running';
  return (
    <div
      className={`${wide ? 'flex w-full min-w-0 flex-1' : 'inline-flex max-w-full'} h-7 items-center rounded-lg border border-transparent bg-primary/10 text-sm dark:bg-primary/20 ${live ? 'text-primary' : ''} ${className}`}
    >
      <Tooltip>
        <TooltipTrigger
          render={
            <button
              type='button'
              onClick={onOpen}
              aria-label={label}
              className={`flex h-full min-w-0 items-center gap-1.5 rounded-l-lg px-2 transition-colors ${
                again ? '' : 'rounded-r-lg'
              } hover:bg-primary/15 ${wide ? 'flex-1' : ''}`}
            />
          }
        >
          {live ? (
            <Spinner className='size-3.5 text-primary' />
          ) : (
            <Sparkles className='size-3.5 text-primary' />
          )}
          <span className='min-w-0 truncate font-medium text-primary'>
            {live ? runningName : name}
          </span>
          {live ? null : <AiStatusWord status={status} />}
        </TooltipTrigger>
        <TooltipContent
          side='bottom'
          align='start'
          className='max-w-80 flex-col items-start gap-1'
        >
          {hint}
          {/* Where it stands, and what a click does, on one line. */}
          <p className='opacity-80'>
            {standing}
            {language.startsWith('zh') ? '，' : ' · '}
            {text('evaluation.chipHint')}
          </p>
        </TooltipContent>
      </Tooltip>
      {again}
    </div>
  );
}

// Redoing the card in a sentence: the words, one line to start and
// growing, with the button that sends them at their right. Enter sends,
// Shift+Enter starts a new line; without a model the row stays, its button
// greyed.
export function AiReviseForm({
  value,
  onChange,
  placeholder,
  asks,
  busy,
  revising,
  onRevise,
  className = '',
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  // A model to ask (the workspace's `assistant`).
  asks: boolean;
  busy: boolean;
  revising: boolean;
  onRevise: () => void;
  className?: string;
}): ReactElement {
  const { text } = useCrmText();
  const send = (): void => {
    if (asks && value.trim()) onRevise();
  };
  return (
    <form
      className={`flex min-w-0 items-end gap-2 ${className}`}
      onSubmit={(event) => {
        event.preventDefault();
        send();
      }}
    >
      <Textarea
        value={value}
        maxLength={1000}
        rows={1}
        placeholder={placeholder}
        aria-label={toText(text('evaluation.revise'))}
        disabled={busy}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (
            event.key === 'Enter' &&
            !event.shiftKey &&
            !event.nativeEvent.isComposing
          ) {
            event.preventDefault();
            send();
          }
        }}
        // One line as tall as a small button (h-7), whatever the theme's
        // scale: its padding is what the line and border leave of that
        // height. More lines grow it.
        className='max-h-40 min-h-7 resize-none bg-background py-[calc((var(--spacing)*7-1lh-2px)/2)]'
      />
      <ReviseButton
        asks={asks}
        busy={busy}
        revising={revising}
        empty={!value.trim()}
      />
    </form>
  );
}

// Where one stands on its line in the timeline: waiting on the AI's tint,
// done in green, the rest muted; who decided it and when on hover.
export function AiFeedStatusBadge({
  status,
  ai,
  children,
}: {
  status: string;
  ai: { decidedById?: string; decidedAt?: string };
  children: ReactNode;
}): ReactElement {
  const { data: meta } = useMetadata();
  const { language } = useCrmText();
  return (
    <StatusBadge
      tone={
        status === 'pending'
          ? 'ai'
          : status === 'accepted'
            ? 'success'
            : 'muted'
      }
      title={
        (status === 'accepted' || status === 'dismissed') && ai.decidedAt
          ? `${meta?.users.find((u) => u.id === ai.decidedById)?.name ?? ''} · ${localDate(ai.decidedAt, language, meta?.settings.timeZone ?? DEFAULT_TIME_ZONE)}`
          : undefined
      }
    >
      {children}
    </StatusBadge>
  );
}
