import { quote } from '#components/crm/punctuation';
import { toText } from '../api.js';
import { type ReactElement } from 'react';
import { useDetailTab } from '../record-drawer.js';
import { Mail } from 'lucide-react';
import { Button } from '#components/ui/button';
import {
  useCrmText,
  useMetadata,
  localDate,
  relativeTime,
  type Data,
  type CrmRecord,
} from '../api.js';
import { focusSignal } from '../signal-focus.js';
import { SignalTypeTag } from '../signal-type-tag.js';
import { RecordLink } from '../common.js';
import { DEFAULT_TIME_ZONE } from '../../../../server/providers/crm/zone-time.js';
import { HistoryChanges } from './changes.js';
import { CommentExcerpt } from './comments.js';
import { taskState } from './event-data.js';

// One of the record's tasks on its timeline, after who did it: what
// became of it ("planned", "completed", "cancelled", "moved", "edited",
// "deleted"), its type and name (opening it, unless it is gone), and when
// it is, what changed, or, done, what came of it.
// One of a deal's approvals on the deal's timeline: submitted, approved,
// rejected or withdrawn, the approval by name, and the decision comment
// after a decision.
export function ApprovalEvent({ event }: { event: Data }): ReactElement {
  const { text } = useCrmText();
  const approval = (event.approval ?? {}) as Data;
  const to = toText(event.toValue);
  const comment =
    ['approved', 'rejected'].includes(to) && approval.status === to
      ? toText(approval.decisionComment ?? '')
      : '';
  return (
    <>
      <span className='shrink-0 text-muted-foreground'>
        {text(`feed.approval.${to}`, { defaultValue: to })}
      </span>
      <span className='shrink-0 text-muted-foreground'>
        {text('feed.approval.noun')}
      </span>
      <span className='min-w-0 shrink'>
        <RecordLink
          entity='approvals'
          record={{ id: toText(approval.id), name: toText(approval.name) }}
        />
      </span>
      {comment ? (
        <span
          className='min-w-0 truncate text-muted-foreground'
          title={comment}
        >
          {comment}
        </span>
      ) : null}
    </>
  );
}

// A mail conversation with the record's people (mail-timeline.ts), after
// the mailbox owner's name: its subject, how many messages, and, when the
// customer wrote last, who. The messages stay in the owner's mailbox: the
// owner opens the conversation on the Mail tab, everyone else reads this line.
// A company signal the AI found on the web (company-signals.ts): its kind,
// what happened and its first source, on one line; the Signals tab holds
// the rest.
export function SignalEvent({ event }: { event: Data }): ReactElement {
  const { text } = useCrmText();
  const [, setTab] = useDetailTab();
  const signal = (event.changes ?? {}) as Data;
  return (
    <span className='flex min-w-0 items-center gap-1.5'>
      <span className='shrink-0 text-muted-foreground'>
        {text('signals.feed')}
      </span>
      <SignalTypeTag type={toText(signal.type)} className='shrink-0' />
      {/* Its sources, often several, are on the company's Signals tab:
          one named here (Baidu) read as if it were the only one. */}
      {/* Its title opens the company's whole list of signals, with its
          sources (the address `signals`, which the Signals card opens). */}
      <Button
        variant='link'
        onClick={() => {
          focusSignal(toText(signal.signalId));
          setTab('signals');
        }}
        className='block h-auto min-w-0 truncate border-0 p-0 text-left font-normal text-foreground'
      >
        {toText(signal.title)}
      </Button>
    </span>
  );
}

export function MailEvent({
  event,
  onOpen,
}: {
  event: Data;
  onOpen?: (sourceKey: string) => void;
}): ReactElement {
  const { text } = useCrmText();
  const { data: meta } = useMetadata();
  const mail = (event.changes ?? {}) as Data;
  const subject = toText(mail.subject) || toText(text('feed.mail.noSubject'));
  const own = onOpen && meta?.userId === toText(mail.ownerId);
  const writer = toText(mail.lastFromName) || toText(mail.lastFrom);
  // "1 message", not "1 messages".
  const messages = Number(mail.count) || 1;
  const count = toText(
    messages === 1
      ? text('feed.mail.countOne')
      : text('feed.mail.count', { count: messages }),
  );
  const last =
    mail.fromCustomer && writer
      ? toText(text('feed.mail.lastFrom', { name: writer }))
      : '';
  // One line that ends in an ellipsis where the column cuts it, the subject
  // first and the count and who wrote last after it, muted; the whole line
  // is in the hover title. Each part cut by itself ended the line in
  // fragments ("4.. 最.") instead.
  return (
    <>
      <span className='shrink-0 text-muted-foreground'>
        {text('feed.mail.exchanged')}
      </span>
      <span
        className='min-w-0 truncate'
        title={[subject, count, last].filter(Boolean).join(' · ')}
      >
        {own ? (
          // A span acting as the button, not a <button>: Chrome lays a button
          // out as one atomic box even when told to be inline, so a line cut
          // inside the subject was clipped with no ellipsis.
          // ui-component-exception: a mail subject inside a truncated line, which a Button would clip with no ellipsis
          <span
            role='button'
            tabIndex={0}
            className='cursor-pointer underline-offset-2 hover:underline focus-visible:underline focus-visible:outline-none'
            onClick={() => onOpen(toText(event.sourceKey))}
            onKeyDown={(keyEvent) => {
              if (keyEvent.key === 'Enter' || keyEvent.key === ' ') {
                keyEvent.preventDefault();
                onOpen(toText(event.sourceKey));
              }
            }}
          >
            {subject}
          </span>
        ) : (
          subject
        )}
        <span className='ml-2 text-muted-foreground'>{count}</span>
        {last ? (
          <span className='ml-2 text-muted-foreground'>{last}</span>
        ) : null}
      </span>
    </>
  );
}

// A customer's WhatsApp messages of a day on the record's people: how many,
// how many from the customer, and who wrote last; it opens the WhatsApp tab,
// where they are read.
export function WhatsAppEvent({
  event,
  onOpen,
}: {
  event: Data;
  onOpen?: () => void;
}): ReactElement {
  const { text, language } = useCrmText();
  // A stretch of conversation (whatsapp/service.ts, writeTimeline): its
  // counts, who wrote last, and its first and last days when they differ.
  const day = (event.changes ?? {}) as Data;
  const inbound = Number(day.inbound) || 0;
  const total = inbound + (Number(day.outbound) || 0);
  const { data: meta } = useMetadata();
  const date = (at: unknown) =>
    new Intl.DateTimeFormat(language, {
      timeZone: meta?.settings.timeZone ?? DEFAULT_TIME_ZONE,
      month: 'short',
      day: 'numeric',
    }).format(new Date(toText(at)));
  const span =
    day.from && day.to && date(day.from) !== date(day.to)
      ? `${date(day.from)} – ${date(day.to)}`
      : '';
  const summary = [
    toText(
      total === 1
        ? text('feed.whatsapp.countOne')
        : text('feed.whatsapp.count', { count: total }),
    ) +
      (inbound
        ? toText(text('feed.whatsapp.fromCustomer', { count: inbound }))
        : ''),
  ];
  const last = toText(
    text(
      day.lastFrom === 'team'
        ? 'feed.whatsapp.lastTeam'
        : 'feed.whatsapp.lastCustomer',
    ),
  );
  const line = (
    <>
      {summary[0]}
      <span className='ml-2 text-muted-foreground'>{last}</span>
      {span ? <span className='ml-2 text-muted-foreground'>{span}</span> : null}
    </>
  );
  return (
    <>
      <span className='shrink-0 text-muted-foreground'>
        {text('feed.whatsapp.exchanged')}
      </span>
      <span
        className='min-w-0 truncate'
        title={[summary[0], last, span].filter(Boolean).join(' · ')}
      >
        {onOpen ? (
          // ui-component-exception: a line inside a truncated summary, which a Button would clip with no ellipsis
          <span
            role='button'
            tabIndex={0}
            className='cursor-pointer underline-offset-2 hover:underline focus-visible:underline focus-visible:outline-none'
            onClick={onOpen}
            onKeyDown={(keyEvent) => {
              if (keyEvent.key === 'Enter' || keyEvent.key === ' ') {
                keyEvent.preventDefault();
                onOpen();
              }
            }}
          >
            {line}
          </span>
        ) : (
          line
        )}
      </span>
    </>
  );
}

// The mail from before the record existed (historyOf's `mailBefore`): one
// line at the end of the timeline saying how many conversations there were,
// the count opening the Mail tab, which lists them whole, rather than a list
// of its own that a narrow column cuts.
export function EarlierMail({
  event,
  last,
  onOpenMail,
  now,
  timeZone,
}: {
  event: Data;
  last: boolean;
  onOpenMail?: (sourceKey: string) => void;
  now: number;
  timeZone: string;
}): ReactElement {
  const { text, language } = useCrmText();
  const count = Number((event.changes as Data | undefined)?.count) || 0;
  const label =
    count === 1
      ? text('feed.mail.conversationsOne')
      : text('feed.mail.conversations', { count });
  return (
    <li
      id={`feed-${toText(event.id)}`}
      className='relative flex scroll-mt-24 gap-3'
    >
      <div className='flex w-5 shrink-0 flex-col items-center'>
        <span className='flex h-[26px] items-center justify-center'>
          <Mail className='size-3.5 text-muted-foreground' />
        </span>
        {!last && <span className='min-h-3 w-px flex-1 bg-border/50' />}
      </div>
      <div className='min-w-0 flex-1 pb-3'>
        <div className='flex min-h-[26px] items-center gap-3 text-sm'>
          <span className='flex min-w-0 flex-1 items-center gap-x-1.5 overflow-hidden whitespace-nowrap'>
            <span className='min-w-0 truncate text-muted-foreground'>
              {text('feed.mail.before')}
            </span>
            {onOpenMail ? (
              <Button
                variant='link'
                className='h-auto shrink-0 border-0 p-0 text-muted-foreground underline-offset-2 hover:text-foreground'
                onClick={() => onOpenMail('')}
              >
                {label}
              </Button>
            ) : (
              <span className='shrink-0 font-medium text-muted-foreground'>
                {label}
              </span>
            )}
          </span>
          <time
            dateTime={toText(event.createdAt)}
            title={localDate(event.createdAt, language, timeZone)}
            className='shrink-0 self-start text-xs leading-[26px] text-muted-foreground/80 tabular-nums'
          >
            {relativeTime(event.createdAt, language, now, text('justNow'))}
          </time>
        </div>
      </div>
    </li>
  );
}

export function TaskEvent({
  event,
  open,
  onToggle,
  names,
  fileNames,
  resultLong = false,
  onResultLong,
}: {
  event: Data;
  open: boolean;
  onToggle: () => void;
  names: Record<string, string>;
  fileNames: Record<string, string>;
  // Whether a completed task's result is too long for the line, which the
  // timeline then shows whole below it, as a comment's text.
  resultLong?: boolean;
  onResultLong?: (long: boolean) => void;
}): ReactElement {
  const { text, language } = useCrmText();
  const { data: meta } = useMetadata();
  const changes = (event.changes ?? {}) as Data;
  // A deleted one is known by what its record kept of it.
  const task = (
    event.action === 'taskDeleted'
      ? { ...changes, id: changes.taskId }
      : (event.task ?? {})
  ) as Data;
  const zone = meta?.settings.timeZone ?? DEFAULT_TIME_ZONE;
  const verb = taskState(event);
  // Short (no year), beside the entry's own time on the right.
  const when = (at: unknown): string => {
    const date = new Date(toText(at));
    return Number.isFinite(+date)
      ? new Intl.DateTimeFormat(language, {
          timeZone: zone,
          month: '2-digit',
          day: '2-digit',
          hour: '2-digit',
          minute: '2-digit',
          hour12: false,
        }).format(date)
      : '';
  };
  return (
    <>
      {/* What was done to the task, in one phrase ("planned the task"),
          whatever its type: the name says what it is. */}
      <span className='shrink-0 text-muted-foreground'>
        {text(`feed.task.${verb}`, { defaultValue: verb })}
      </span>
      {/* A long name is cut short, whole on hover; one deleted is no
          longer a link. On an edit the change comes first, the name taking
          at most two fifths of the line. */}
      <span
        className={`min-w-0 shrink ${verb === 'edited' ? 'max-w-[40%]' : ''}`}
      >
        {verb === 'deleted' ? (
          <span
            className='block truncate font-medium'
            title={toText(task.name)}
          >
            {toText(task.name)}
          </span>
        ) : (
          <RecordLink
            entity='tasks'
            record={{ id: toText(task.id), name: toText(task.name) }}
          />
        )}
      </span>
      {/* What an edit changed, as a record's own edits read. */}
      {verb === 'edited' ? (
        <HistoryChanges
          entity='tasks'
          record={task as CrmRecord}
          changes={event.changes}
          previous={event.previous}
          names={names}
          fileNames={fileNames}
          open={open}
          onToggle={onToggle}
        />
      ) : null}
      {/* When it is, as planned or moved; for one done, its outcome. */}
      {verb === 'moved' ? (
        // The new time, which is what a move says; planning one says only
        // that it was planned. Always whole; the name gives way.
        changes.dueAt ? (
          <span className='shrink-0 text-muted-foreground tabular-nums'>
            {text('feed.task.to', { time: when(changes.dueAt) })}
          </span>
        ) : null
      ) : toText(event.toValue) === 'completed' && task.result ? (
        // Only the room the name leaves, so a long result never cuts the
        // name: one that fits reads on the line, as a comment's text does; one
        // of several lines, or longer than the line, reads whole below it.
        <>
          {resultLong ? null : (
            <span aria-hidden className='shrink-0 text-muted-foreground'>
              ·
            </span>
          )}
          <CommentExcerpt
            value={toText(task.result)}
            long={resultLong}
            onLong={(long) => onResultLong?.(long)}
          />
        </>
      ) : null}
    </>
  );
}

// A merge on the kept lead's timeline: the lead merged in, as it was, and
// what came over with it (server/providers/crm/lead-merge.ts).
export function MergedLead({ changes }: { changes?: unknown }): ReactElement {
  const { text } = useCrmText();
  const values = (changes ?? {}) as Data;
  const lead = (values.lead ?? {}) as Data;
  const tasks = Number(values.tasks ?? 0);
  const comments = Number(values.comments ?? 0);
  return (
    <>
      <span className='min-w-0 truncate'>
        {[lead.name, lead.company].filter(Boolean).map(toText).join(' / ')}
      </span>
      {tasks || comments ? (
        <span className='shrink-0 text-xs text-muted-foreground'>
          {text('feed.mergedMoved', { tasks, comments })}
        </span>
      ) : null}
    </>
  );
}

// A lead pool entry's particulars after its verb: whose lead it was when
// someone else gave it back, and why; for the daily recall, how long it had
// been quiet.
export function PoolEvent({ event }: { event: Data }): ReactElement | null {
  const { text, language } = useCrmText();
  const { data: meta } = useMetadata();
  const changes = (event.changes as Data | undefined) ?? {};
  const owner = meta?.users.find((u) => u.id === changes.ownerId)?.name;
  if (event.action === 'recalled')
    return (
      <span className='min-w-0 truncate text-muted-foreground'>
        {text('pool.recalledWhy', { days: Number(changes.days ?? 0) })}
      </span>
    );
  if (event.action !== 'released') return null;
  return (
    <span className='min-w-0 truncate'>
      {owner && changes.ownerId !== event.actorId ? (
        <span className='mr-1.5 text-muted-foreground'>
          {text('pool.releasedFrom', { name: owner })}
        </span>
      ) : null}
      {quote(language, toText(changes.reason).replace(/\s+/g, ' '))}
    </span>
  );
}
