import { collapseEdits } from './edits.js';
import {
  taskState,
  eventIcons,
  poolEvents,
  contactsOnly,
  filesOnly,
  moves,
} from './event-data.js';
import { commentText, commentGone, commentFilesOf } from './comment-data.js';
import { quote } from '#components/crm/punctuation';
import { scrollWithinView } from '../scroll-within-view.js';
import { type PrepEntry } from '../task-preparation.js';
import { fieldLabelKey, toText } from '../api.js';
import { AutoLoadMore } from '../auto-load.js';
import { markdownMentions } from '../mentions.js';
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactElement,
} from 'react';
import { useSearchParams } from 'react-router';
import { flash, REFOCUS_EVENT } from '../flash.js';
import { useRecordDrawer } from '../record-drawer.js';
import {
  ListChecks,
  Paperclip,
  PencilLine,
  SquareCheckBig,
  UserRound,
} from 'lucide-react';
import { FoldingText } from '../long-text-field.js';
import { Spinner } from '#components/ui/spinner';
import { StatusBadge } from '#components/status-badge';
import {
  useCrmQuery,
  useMore,
  useCrmText,
  useMetadata,
  useRefresh,
  localDate,
  relativeTime,
  arrayValues,
  type Entity,
  type Data,
  type CrmRecord,
} from '../api.js';
import { type Work } from '../work-agent-name.js';
import { AgentWords } from '../work-agent.js';
import { EvaluationFeedEntry } from '../evaluation-status.js';
import { type ReviewEntry } from '../approval-review.js';
import { DEFAULT_TIME_ZONE } from '../../../../server/providers/crm/zone-time.js';
import { deferred } from '../deferred.js';
import type { EvaluationEntry } from '../lead-evaluation.js';
import { HistoryChanges, FoldToggle } from './changes.js';
import {
  CommentComposer,
  ThreadLine,
  CommentAvatar,
  CommentTime,
  CommentActions,
  CommentEditor,
  PostedCommentFiles,
  CommentThread,
} from './comments.js';
import {
  EarlierMail,
  TaskEvent,
  ApprovalEvent,
  MailEvent,
  WhatsAppEvent,
  SignalEvent,
  MergedLead,
  PoolEvent,
} from './events.js';

// The records whose AI entries an agent of their own writes: a lead's and a
// deal's follow-ups, an approval's review, a task's preparation.
const AI_WORKS: readonly Work[] = [
  'leads',
  'opportunities',
  'approvals',
  'tasks',
];

const VerdictPanel = deferred(
  async () => (await import('../lead-evaluation.js')).VerdictPanel,
);

const PrepFeedEntry = deferred(
  async () => (await import('../task-preparation.js')).PrepFeedEntry,
);

const PrepPanel = deferred(
  async () => (await import('../task-preparation.js')).PrepPanel,
);

const ReviewFeedEntry = deferred(
  async () => (await import('../approval-review.js')).ReviewFeedEntry,
);

const ReviewPanel = deferred(
  async () => (await import('../approval-review.js')).ReviewPanel,
);

interface HistoryProps {
  entity: Entity;
  id: string;
  record: CrmRecord;
  initial: { data: Data[]; total: number } | undefined;
  names: Record<string, string>;
  statusKey?: string;
  // Whether the reader may act on a waiting AI verdict here (a lead's).
  editable?: boolean;
  recordName?: string;
  // The entry to scroll to and mark: one the page opened the timeline at,
  // or one the address names (?focus=, from "Waiting on me"). A new
  // `focusAt` asks for it again (the same entry, clicked once more).
  focusId?: string;
  focusAt?: number;
  // Opens a mail conversation on the Mail tab, for the mailbox's owner.
  onOpenMail?: (sourceKey: string) => void;
  // Opens the WhatsApp tab, where a day's messages are read.
  onOpenWhatsApp?: () => void;
}
function useTimeline({
  entity,
  id,
  record,
  initial,
  names,
  statusKey,
  editable = false,
  recordName,
  focusId,
  focusAt,
  onOpenMail,
  onOpenWhatsApp,
}: HistoryProps) {
  const { text, language } = useCrmText();
  const refresh = useRefresh();
  const [searchParams] = useSearchParams();
  const paneFocus = useRecordDrawer()?.focus;
  const focus = focusId ?? paneFocus ?? searchParams.get('focus') ?? undefined;
  // In the inbox's pane, its item picked again (refocus in flash.ts).
  const [refocused, setRefocused] = useState(0);
  useEffect(() => {
    if (!paneFocus) return;
    const again = (): void => setRefocused((count) => count + 1);
    window.addEventListener(REFOCUS_EVENT, again);
    return () => window.removeEventListener(REFOCUS_EVENT, again);
  }, [paneFocus]);
  const { data: meta } = useMetadata();
  // The evaluations opened into their records.
  const [opened, setOpened] = useState<ReadonlySet<string>>(() => new Set());
  // The entry the page was sent to opens on arrival and closes like any
  // other after that: closing it marks this arrival (the entry and when it
  // was asked for) closed, and a new arrival opens it again.
  const arrival = focus ? `${focus}:${toText(focusAt ?? '')}` : '';
  const [closedArrival, setClosedArrival] = useState('');
  // The entries the reader closed: a waiting AI card opens by itself until
  // closed.
  const [shut, setShut] = useState<ReadonlySet<string>>(() => new Set());
  const isOpen = (key: string, waiting = false): boolean =>
    !shut.has(key) &&
    (opened.has(key) ||
      waiting ||
      (key === focus && closedArrival !== arrival));
  // Opens or closes an entry: an AI entry's card, a save's fields.
  const toggle = (key: string, waiting = false): void => {
    const wasOpen = isOpen(key, waiting);
    if (wasOpen && key === focus) setClosedArrival(arrival);
    const change =
      (add: boolean) =>
      (previous: ReadonlySet<string>): ReadonlySet<string> => {
        const next = new Set(previous);
        if (add) next.add(key);
        else next.delete(key);
        return next;
      };
    setOpened(change(!wasOpen));
    setShut(change(wasOpen));
  };
  const timeZone = meta?.settings.timeZone ?? DEFAULT_TIME_ZONE;
  // The moment the entries' "how long ago" is counted from, moved on each
  // minute.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60000);
    return () => clearInterval(timer);
  }, []);
  const optionText = (value: unknown): string =>
    text(`options.${toText(value)}`, { defaultValue: toText(value) });
  const base = `${toText(entity)}/${toText(id)}/history`;
  const more = useMore<Data>(base, initial);
  // The records the AI follows up, whose waiting cards are handled here.
  const followed =
    entity === 'leads' || entity === 'opportunities' ? entity : undefined;
  // The newest AI evaluation shown (the feed comes newest first).
  const latestEvaluation = toText(
    more.records.find((event) => event.action === 'ai')?.id ?? '',
  );
  // Entries name attachments by id; one lookup turns them into filenames.
  const fileIds = [
    ...new Set(
      more.records
        .flatMap((event) =>
          arrayValues((event.changes as Data | undefined)?.attachments).map(
            toText,
          ),
        )
        .filter(Boolean),
    ),
  ];
  const { data: files } = useCrmQuery<{ id: string; filename: string }[]>(
    `attachments?ids=${encodeURIComponent(fileIds.join(','))}`,
    fileIds.length > 0,
  );
  const fileNames = Object.fromEntries(
    (files ?? []).map((file) => [file.id, file.filename]),
  );
  // Bring the entry asked for into view, and light it up, once it has
  // loaded: the pages
  // before it loaded first, and again on each ask. The entries above it
  // settle after it first lands (a comment measured whole or to its line,
  // files named, a card opened), which moves it; it is brought back twice
  // more as they do.
  // The entry it is, or, for a reply, the comment whose thread holds it.
  const focusEntry = focus
    ? more.records.find(
        (event) =>
          toText(event.id) === focus ||
          (Array.isArray(event.replies) &&
            (event.replies as Data[]).some(
              (reply) => toText(reply.id) === focus,
            )),
      )
    : undefined;
  const entryId = focusEntry ? toText(focusEntry.id) : undefined;
  // The AI's own work, lit in its tint.
  const focusTone =
    toText(focusEntry?.source) === 'ai' ? ('ai' as const) : undefined;
  const loaded = entryId !== undefined;
  useEffect(() => {
    if (!focus || !entryId) return;
    // Moved only when it is not already in sight: its first line showing,
    // not under the comment box, in the upper part of the screen. A page
    // already showing it stays still rather than shift by a little.
    // The entry, or a reply's own message in its thread, which may be
    // folded until the thread unfolds it (CommentThread's `reveal`).
    const target = (): HTMLElement | null => {
      const node = document.getElementById(`feed-${entryId}`);
      if (!node || focus === entryId) return node;
      return (
        node.querySelector<HTMLElement>(
          `[data-comment="${CSS.escape(focus)}"]`,
        ) ?? node
      );
    };
    const bring = (): void => {
      const node = target();
      if (!node) return;
      const { left, top } = node.getBoundingClientRect();
      const seen =
        top >= 0 &&
        top < window.innerHeight * 0.6 &&
        node.contains(document.elementFromPoint(left + 12, top + 12));
      // A reply into the middle of the view, its thread around it; an
      // entry to the top, under the comment box.
      if (!seen)
        scrollWithinView(node, {
          behavior: 'smooth',
          block: focus === entryId ? 'start' : 'center',
        });
    };
    bring();
    // Lit up once as it arrives, whether it moved or was already in sight:
    // a comment's or a reply's own message, as a reply's pointer lights it,
    // since its card's white would cover the entry's; any other entry whole.
    const node = document.getElementById(`feed-${entryId}`);
    const message = node?.querySelector(
      `[data-comment="${CSS.escape(focus)}"]`,
    );
    // An AI entry lit on its card alone, not its line.
    const card =
      focusTone === 'ai'
        ? node?.querySelector('[data-ai-card] > *')
        : undefined;
    if (node) flash([message ?? card ?? node], focusTone);
    const settled = window.setTimeout(bring, 400);
    const later = window.setTimeout(bring, 1200);
    return () => {
      window.clearTimeout(settled);
      window.clearTimeout(later);
    };
  }, [focus, entryId, focusTone, focusAt, refocused]);
  useEffect(() => {
    if (focus && !loaded && more.hasMore && !more.loading && !more.failed)
      void more.loadMore();
  }, [focus, loaded, more]);
  const allNames = { ...names, ...more.titles };
  // The comments read whole below their line (several lines, or too long for
  // it), and the one its author is editing.
  const [longNotes, setLongNotes] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const markLong = (key: string, long: boolean): void =>
    setLongNotes((previous) => {
      if (previous.has(key) === long) return previous;
      const next = new Set(previous);
      if (long) next.add(key);
      else next.delete(key);
      return next;
    });
  const [editingNote, setEditingNote] = useState<string>();
  // The comment or reply being answered.
  const [replyingTo, setReplyingTo] = useState<string>();
  // What a record's closing says, told under that entry: an approval's
  // decision comment, a task's result.
  const closed =
    entity === 'approvals'
      ? { field: 'decisionComment', statuses: ['approved', 'rejected'] }
      : entity === 'tasks'
        ? { field: 'result', statuses: ['completed', 'cancelled'] }
        : undefined;
  // The entry the record's own comment or result is read for when entries
  // did not keep theirs: its latest closing, else (a task created done) its
  // creation, once every entry has loaded.
  const closedOn = closed
    ? toText(
        (
          more.records.find(
            (event) =>
              event.action === 'status' &&
              closed.statuses.includes(toText(event.toValue)),
          ) ??
          (closed.statuses.includes(toText(record.status)) && !more.hasMore
            ? more.records.find((event) => event.action === 'created')
            : undefined)
        )?.id ?? '',
      )
    : '';
  // A comment's edits show on the comment itself, marked edited, not as entries.
  const shown = collapseEdits(
    more.records.filter((event) => event.action !== 'commentEdited'),
  );
  const closingDetails = (event: Data, key: string) => {
    const closing =
      (closed &&
        event.action === 'status' &&
        closed.statuses.includes(toText(event.toValue))) ||
      key === closedOn;
    const closingText =
      closed && closing
        ? toText(
            (event.changes as Data | undefined)?.[closed.field] ??
              (key === closedOn ? (record[closed.field] ?? '') : ''),
          ).trim()
        : '';
    const shownChanges =
      closed && closing
        ? Object.fromEntries(
            Object.entries((event.changes as Data | undefined) ?? {}).filter(
              ([field]) => field !== closed.field,
            ),
          )
        : event.changes;
    return { closingText, shownChanges };
  };
  return {
    more,
    entryId,
    context: {
      closingDetails,
      followed,
      entity,
      isOpen,
      replyingTo,
      shown,
      onOpenMail,
      now,
      timeZone,
      setReplyingTo,
      meta,
      setEditingNote,
      language,
      text,
      allNames,
      fileNames,
      record,
      statusKey,
      toggle,
      longNotes,
      markLong,
      onOpenWhatsApp,
      optionText,
      editingNote,
      id,
      refresh,
      recordName,
      editable,
      latestEvaluation,
      focus,
    },
  };
}

function TimelineIcon({
  event,
  taskEvent,
  approvalEvent,
}: {
  event: Data;
  taskEvent: boolean;
  approvalEvent: boolean;
}): ReactElement {
  const className = `size-3.5 ${event.action === 'ai' || event.action === 'signal' ? 'text-primary' : 'text-muted-foreground'}`;
  if (taskEvent) return <SquareCheckBig className={className} />;
  if (approvalEvent) return <ListChecks className={className} />;
  if (contactsOnly(event)) return <UserRound className={className} />;
  if (filesOnly(event)) return <Paperclip className={className} />;
  const Icon = eventIcons[toText(event.action)] ?? PencilLine;
  return <Icon className={className} />;
}

function TimelineEntry({
  event,
  index,
  context,
}: {
  event: Data;
  index: number;
  context: ReturnType<typeof useTimeline>['context'];
}): ReactElement {
  const {
    closingDetails,
    followed,
    entity,
    isOpen,
    replyingTo,
    shown,
    onOpenMail,
    now,
    timeZone,
    setReplyingTo,
    meta,
    setEditingNote,
    language,
    text,
    allNames,
    fileNames,
    record,
    statusKey,
    toggle,
    longNotes,
    markLong,
    onOpenWhatsApp,
    optionText,
    editingNote,
    id,
    refresh,
    recordName,
    editable,
    latestEvaluation,
    focus,
  } = context;
  const key = toText(event.id);
  const ai = event.action === 'ai';
  // A comment: its text whole under its line, as it now reads,
  // marked edited. Its edits are not entries of their own
  // here; its removal says that it happened, without the
  // text.
  const comment = event.action === 'comment';
  // What closed it, read under its line as a comment's text
  // is and not among the changed fields: an approval's
  // decision comment, a task's result. An entry from before
  // the comment was kept on it takes the record's own for
  // the latest closing; a task created already done shows
  // its result on its creation.
  const { closingText, shownChanges } = closingDetails(event, key);
  const pending = ai && followed && event.aiStatus === 'pending';
  // An approval's AI review for its approver
  // (approval-review.tsx).
  const review = ai && entity === 'approvals';
  // A task's AI preparation for its owner
  // (task-preparation.tsx).
  const prep = ai && entity === 'tasks';
  // A waiting AI card starts open, to be handled; any other
  // starts closed, its line saying where it stands; the
  // entry the page was sent to opens on arrival.
  const waiting = ai && event.aiStatus === 'pending';
  const open = isOpen(key, waiting);
  // Files added or removed show the attachments' clip.
  // An entry of one of the record's tasks: planned,
  // done or called off, or moved.
  // (On a task's own timeline, its entries are its own.)
  const taskEvent =
    (event.entity === 'tasks' && entity !== 'tasks') ||
    event.action === 'taskDeleted';
  // One of a deal's approvals submitted, decided or
  // withdrawn.
  const approvalEvent = event.entity === 'approvals' && entity !== 'approvals';
  // Comments are cards, people talking set apart from the
  // activity around them.
  // A comment with replies joins its author's avatar to
  // theirs by one line.
  const replyIds = Array.isArray(event.replies)
    ? (event.replies as Data[]).map((reply) => toText(reply.id))
    : [];
  const threaded =
    comment &&
    (replyIds.length > 0 ||
      replyingTo === key ||
      (replyingTo !== undefined && replyIds.includes(replyingTo)));
  if (event.action === 'mailBefore')
    return (
      <EarlierMail
        event={event}
        last={index === shown.length - 1}
        onOpenMail={onOpenMail}
        now={now}
        timeZone={timeZone}
      />
    );
  const entryHeader = () => (
    <>
      <div className='group/comment relative flex min-h-[26px] items-center gap-3 text-sm'>
        {threaded ? <ThreadLine part='below' /> : null}
        {/* An entry is one line, never wrapped: what is
            long (a change's values, a comment's excerpt, a
            verdict) gives way instead, cut where the line
            ends. */}
        {/* Clipped at its end: on a narrow column (a
            drawer's) nothing runs into the time. */}
        <span className='flex min-w-0 flex-1 items-center gap-x-1.5 overflow-hidden whitespace-nowrap'>
          {author()}
          {activity()}
          {statusChange()}
          {changeSummary()}
        </span>
        {/* Reply for anyone; its author's edit and delete
            behind "…". */}
        {comment ? (
          <CommentActions
            id={key}
            onReply={() => setReplyingTo(key)}
            onEdit={
              event.actorId === meta?.userId && !commentGone(event)
                ? () => setEditingNote(key)
                : undefined
            }
          />
        ) : null}
        {comment ? null : (
          <time
            dateTime={toText(event.createdAt)}
            // How long ago, the full time on hover.
            title={localDate(event.createdAt, language, timeZone)}
            // On the entry's first line, however far the
            // line unfolds below it.
            className='shrink-0 self-start text-xs leading-[26px] text-muted-foreground/80 tabular-nums'
          >
            {relativeTime(event.createdAt, language, now, text('justNow'))}
          </time>
        )}
      </div>
    </>
  );
  const expandedChanges = () => (
    <>
      {/* A task's edit, unfolded likewise. */}
      {taskEvent && taskState(event) === 'edited' && (
        <HistoryChanges
          part='rows'
          open={open}
          entity='tasks'
          record={(event.task ?? {}) as CrmRecord}
          changes={event.changes}
          previous={event.previous}
          names={allNames}
          fileNames={fileNames}
        />
      )}
      {/* A save's fields, unfolded under the whole entry. */}
      {!ai &&
        !comment &&
        event.action !== 'created' &&
        !toText(event.action).startsWith('comment') &&
        event.action !== 'aiRevise' &&
        !taskEvent &&
        !approvalEvent && (
          <HistoryChanges
            part='rows'
            open={open}
            entity={entity}
            record={record}
            changes={shownChanges}
            previous={event.previous}
            movedField={event.fromValue ? statusKey : undefined}
            names={allNames}
            fileNames={fileNames}
          />
        )}
    </>
  );
  const author = () => (
    <>
      {/* A comment's author by their initials, as
          each reply's under it. */}
      {comment ? (
        <CommentAvatar
          name={meta?.users.find((u) => u.id === event.actorId)?.name ?? ''}
          className='mr-0.5'
        />
      ) : null}
      {/* Who: a person, or the agent doing the AI's
          own work (as it is named now, "<name> Agent",
          no avatar, as a person's is), else "AI", in
          bold. */}
      <span className='shrink-0 font-semibold text-foreground'>
        {event.action === 'whatsapp' ? (
          // The customer who wrote, not a user.
          toText((event.changes as Data | undefined)?.name ?? '')
        ) : event.action === 'signal' ? (
          <AgentWords work='signals' wordKey='name' fallback='feed.ai' bare />
        ) : event.action === 'recalled' ? (
          // The daily recall, the system's doing.
          text('pool.system')
        ) : ai ? (
          AI_WORKS.includes(entity as Work) ? (
            <AgentWords
              work={entity as Work}
              wordKey='name'
              fallback='feed.ai'
              bare
            />
          ) : (
            text('feed.ai')
          )
        ) : (
          meta?.users.find((u) => u.id === event.actorId)?.name
        )}
      </span>
      {/* A comment's time follows its author, its text
          below, as the UI Library's comment reads. */}
      {comment ? (
        <CommentTime entry={event} now={now} timeZone={timeZone} />
      ) : null}
    </>
  );
  const activityVerb = () => {
    if (ai) {
      const labels = review
        ? {
            running: 'feed.reviewing',
            failed: 'feed.reviewFailed',
            done: 'feed.reviewed',
          }
        : prep
          ? {
              running: 'feed.preparing',
              failed: 'feed.prepareFailed',
              done: 'feed.prepared',
            }
          : {
              running: 'feed.evaluating',
              failed: 'feed.evaluationFailed',
              done: 'feed.evaluated',
            };
      const state = event.aiStatus;
      return text(
        state === 'running' || state === 'failed' ? labels[state] : labels.done,
      );
    }
    if (filesOnly(event) || comment) return '';
    const action = toText(event.action);
    return text('feed.did.' + (moves.has(action) ? 'updated' : action), {
      defaultValue: text('events.' + action),
    });
  };
  const activity = () => {
    if (taskEvent)
      return (
        <TaskEvent
          event={event}
          open={open}
          onToggle={() => toggle(key, waiting)}
          names={allNames}
          fileNames={fileNames}
          resultLong={longNotes.has(key)}
          onResultLong={(long) => markLong(key, long)}
        />
      );
    if (approvalEvent) return <ApprovalEvent event={event} />;
    if (event.action === 'mail')
      return <MailEvent event={event} onOpen={onOpenMail} />;
    if (event.action === 'whatsapp')
      return <WhatsAppEvent event={event} onOpen={onOpenWhatsApp} />;
    if (event.action === 'signal') return <SignalEvent event={event} />;
    return (
      // Empty for files alone, whose "added" or
      // "removed" follows: hidden, so no gap doubles.
      // The verb gives way last, only once the values
      // have, so the tags after it stay in view on a
      // narrow column; clipped, not ellipsed, since a
      // squeeze of a fraction of a pixel would
      // otherwise end it in an ellipsis.
      <span className='min-w-0 shrink-[0.001] overflow-hidden text-clip text-muted-foreground empty:hidden'>
        {activityVerb()}
      </span>
    );
  };
  const statusChange = () => (
    <>
      {/* A status or stage move, drawn as the
          field changes below it are. */}
      {event.fromValue && statusKey && !taskEvent && !approvalEvent ? (
        // In Chinese the field's name follows the verb
        // with no space ("更新状态").
        <span
          className={`inline-flex items-baseline gap-1.5 ${
            language.startsWith('zh') ? '-ml-1.5' : ''
          }`}
        >
          <span className='text-muted-foreground'>
            {text(fieldLabelKey(entity, statusKey))}
          </span>
          {optionText(event.fromValue)}
          <span aria-hidden>→</span>
          {optionText(event.toValue)}
        </span>
      ) : null}
      {ai && event.aiStatus === 'running' ? (
        <Spinner className='size-3.5 shrink-0 text-primary' />
      ) : review && event.aiStatus !== 'failed' ? (
        <ReviewFeedEntry entry={event} />
      ) : prep && event.aiStatus !== 'failed' ? (
        <PrepFeedEntry entry={event} />
      ) : ai && event.aiStatus !== 'failed' ? (
        <EvaluationFeedEntry entry={event} />
      ) : null}
    </>
  );
  const changeSummary = () => (
    <>
      {/* A creation says only that it happened: the
          values it started with are the record's own
          first state. */}
      {!ai &&
        !comment &&
        event.action !== 'created' &&
        !toText(event.action).startsWith('comment') &&
        event.action !== 'aiRevise' &&
        event.action !== 'merged' &&
        event.action !== 'mail' &&
        event.action !== 'whatsapp' &&
        event.action !== 'signal' &&
        !poolEvents.has(toText(event.action)) &&
        !taskEvent &&
        !approvalEvent && (
          <HistoryChanges
            entity={entity}
            record={record}
            changes={shownChanges}
            previous={event.previous}
            movedField={event.fromValue ? statusKey : undefined}
            names={allNames}
            fileNames={fileNames}
            open={open}
            onToggle={() => toggle(key, waiting)}
          />
        )}
      {/* What the person asked the AI to change, in
          their words, cut where the line ends. */}
      {event.action === 'merged' ? (
        <MergedLead changes={event.changes} />
      ) : null}
      {poolEvents.has(toText(event.action)) ? (
        <PoolEvent event={event} />
      ) : null}
      {event.action === 'aiRevise' ? (
        <span className='min-w-0 truncate'>
          {quote(language, commentText(event).replace(/\s+/g, ' '))}
        </span>
      ) : null}
      {/* The AI's part in a person's change, last on the
          line: proposed
          in the chat or an evaluation, or, for a lead,
          organised from pasted text. */}
      {event.source === 'assistant' && (
        <StatusBadge tone='info'>{text('feed.aiProposed')}</StatusBadge>
      )}
      {event.source === 'capture' && (
        <StatusBadge tone='info'>{text('feed.aiCaptured')}</StatusBadge>
      )}
      {/* An AI card opens from its line (not while
          it runs: there is nothing to open). */}
      {ai && event.aiStatus !== 'running' && (
        <FoldToggle open={open} onToggle={() => toggle(key, waiting)} />
      )}
    </>
  );
  const messageBody = () => (
    <>
      {closingText ? (
        <div className='mt-0.5 text-sm'>
          <FoldingText value={closingText} />
        </div>
      ) : null}
      {/* A task's result too long for its line, whole
          below it as a comment's text is. */}
      {taskEvent &&
      longNotes.has(key) &&
      toText((event.task as Data | undefined)?.result) ? (
        <div className='mt-0.5 text-sm'>
          <FoldingText value={toText((event.task as Data).result)} />
        </div>
      ) : null}
      {comment && editingNote === key ? (
        <CommentEditor
          comment={event}
          onDone={() => setEditingNote(undefined)}
        />
      ) : comment && commentGone(event) ? (
        <div className='relative pt-0.5 pl-8 text-sm text-muted-foreground'>
          {threaded ? <ThreadLine /> : null}
          {text('comments.deleted')}
        </div>
      ) : comment && commentText(event) ? (
        // Under who wrote it, in line with the replies'
        // text.
        <div className='relative pt-0.5 pl-8 text-sm'>
          {threaded ? <ThreadLine /> : null}
          {/* As the original message: five lines fading
              out, a click unfolding them. */}
          <FoldingText
            value={markdownMentions(
              commentText(event),
              (event.changes as Data | undefined)?.mentions,
              meta?.users ?? [],
            )}
          />
        </div>
      ) : null}
      {/* Its files, under its text, in line with it. */}
      {comment &&
      editingNote !== key &&
      !commentGone(event) &&
      commentFilesOf(event).length ? (
        <div className='relative pl-8'>
          {threaded ? <ThreadLine /> : null}
          <PostedCommentFiles
            comment={event}
            own={event.actorId === meta?.userId}
          />
        </div>
      ) : null}
    </>
  );
  const evaluationCard = () => (
    <>
      {/* A waiting verdict is handled here once opened; any
          other evaluation is its record. */}
      {prep && open && event.aiStatus !== 'running' ? (
        <div data-ai-card className='mt-1'>
          <PrepPanel
            entry={
              {
                id: key,
                recordId: id,
                status: toText(event.aiStatus),
                createdAt: toText(event.createdAt),
                ai: event.ai,
              } as PrepEntry
            }
            task={record}
            onChanged={refresh}
            inFeed
          />
        </div>
      ) : review && open && event.aiStatus !== 'running' ? (
        <div data-ai-card className='mt-1'>
          <ReviewPanel
            entry={
              {
                id: key,
                recordId: id,
                status: toText(event.aiStatus),
                createdAt: toText(event.createdAt),
                ai: event.ai,
              } as ReviewEntry
            }
            approvalId={id}
            approvalName={recordName ?? ''}
            onChanged={refresh}
            inFeed
          />
        </div>
      ) : pending && open ? (
        <div data-ai-card className='mt-1'>
          <VerdictPanel
            entry={
              {
                id: key,
                status: 'pending',
                createdAt: toText(event.createdAt),
                ai: event.ai,
              } as EvaluationEntry
            }
            entity={followed}
            recordId={id}
            recordName={recordName}
            editable={editable}
            onChanged={refresh}
            inFeed
          />
        </div>
      ) : ai && open ? (
        <div data-ai-card className='mt-1'>
          {/* A decided evaluation opened: its own card,
              read-only, on a neutral ground. */}
          <VerdictPanel
            entry={
              {
                id: key,
                status: toText(event.aiStatus),
                createdAt: toText(event.createdAt),
                ai: event.ai,
              } as EvaluationEntry
            }
            entity={followed}
            recordId={id}
            recordName={recordName}
            // The lead's latest evaluation may be run again;
            // an earlier one is only its record.
            editable={editable && key === latestEvaluation}
            inFeed
            onChanged={refresh}
            full
          />
        </div>
      ) : null}
    </>
  );
  return (
    <li
      id={`feed-${key}`}
      className='group/entry relative flex scroll-mt-24 gap-3'
    >
      <div className='flex w-5 shrink-0 flex-col items-center'>
        <span className='flex h-[26px] items-center justify-center'>
          <TimelineIcon
            event={event}
            taskEvent={taskEvent}
            approvalEvent={approvalEvent}
          />
        </span>
        {index < shown.length - 1 && (
          <span className='min-h-3 w-px flex-1 bg-border/50' />
        )}
      </div>
      <div
        className={`min-w-0 flex-1 ${
          comment
            ? // A comment, with its replies, on a card of its
              // own: people talking, set apart from activity.
              'mb-3 rounded-xl border border-border bg-card px-3 py-2 shadow-xs'
            : // An entry the page was sent to is scrolled
              // to, not marked.
              'pb-3'
        }`}
      >
        {/* A comment's whole message, its line, its text
            and its files, as one block, as a reply's is: what
            a jump to it lights up, across the card. */}
        <div
          data-comment={comment ? key : undefined}
          // Lit to the card's edges: its sides and top, and
          // its foot too while no thread follows, the card's
          // corners (rounded-xl) carried over.
          className={
            comment
              ? threaded
                ? '-mx-3 -mt-2 rounded-t-xl px-3 pt-2'
                : '-mx-3 -my-2 rounded-xl px-3 py-2'
              : undefined
          }
        >
          {entryHeader()}
          {messageBody()}
        </div>
        {comment ? (
          <CommentThread
            entity={entity}
            recordId={id}
            comment={event}
            reveal={focus}
            replyingTo={replyingTo}
            onReply={setReplyingTo}
            onDone={() => setReplyingTo(undefined)}
            now={now}
            timeZone={timeZone}
          />
        ) : null}
        {evaluationCard()}
        {expandedChanges()}
      </div>
    </li>
  );
}
// A record's activity feed, the tab once called its change history: what
// people changed, what the AI proposed and someone confirmed (marked so), and
// the AI's own work such as a lead's evaluation, newest first, all of it or
// only the people's or the AI's. The first page of everything comes with the
// record; a filter asks the history endpoint for its own.
export function HistoryFeed(props: HistoryProps): ReactElement {
  const { more, entryId, context } = useTimeline(props);
  const { entity, id, shown, text } = context;
  return (
    <>
      {/* A comment is written here, atop the timeline, and reads
          whole in it: there is no Comments tab. */}
      <CommentComposer entity={entity} id={id} />
      {!shown.length ? (
        <p className='text-sm text-muted-foreground'>{text('feed.empty')}</p>
      ) : (
        // One list, newest first, each entry on a rail of icons, read as a
        // sentence — who, what they did (muted), what changed — with its
        // full date and time on the right; no month headings.
        <div className='grid grid-cols-[minmax(0,1fr)] gap-6'>
          <section
            key='timeline'
            className='grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4'
          >
            {/* The icons on no rail of their own, joined by a hairline
                from one entry to the next. */}
            <ol className='relative'>
              {shown.map((event, index) => (
                <TimelineEntry
                  key={toText(event.id)}
                  event={event}
                  index={index}
                  context={context}
                />
              ))}
            </ol>
          </section>
        </div>
      )}
      <AutoLoadMore
        hasMore={more.hasMore}
        loading={more.loading}
        onLoad={() => void more.loadMore()}
        failed={more.failed}
      />
      {/* Sent to an entry, room under the timeline for it to come to the
          top however few entries follow it; there is none otherwise. */}
      {entryId ? <FocusRoom entryId={`feed-${entryId}`} /> : null}
    </>
  );
}

// The room under a timeline sent to an entry: just what the entry needs to
// come to the top of what scrolls it, under its scroll margin, and none once
// the entries after it fill the view, so the pane cannot scroll on into
// blank space (as a fixed 70vh did in the inbox, whose pane is always sent to
// a card). Measured again as the entries settle and the view resizes.
function FocusRoom({ entryId }: { entryId: string }): ReactElement {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const spacer = ref.current;
    if (!spacer) return;
    // Every column around it that may scroll: the one that does is the
    // shortest, since an unconstrained one grows with what it holds, the
    // room included, and would measure itself taller on every pass.
    const scrollers: HTMLElement[] = [];
    for (let node = spacer.parentElement; node; node = node.parentElement) {
      const { overflowY } = getComputedStyle(node);
      if (overflowY === 'auto' || overflowY === 'scroll') scrollers.push(node);
    }
    const measure = (): void => {
      const entry = document.getElementById(entryId);
      if (!entry) return;
      const view = Math.min(
        window.innerHeight,
        ...scrollers.map((node) => node.clientHeight),
      );
      const margin = parseFloat(getComputedStyle(entry).scrollMarginTop) || 0;
      // From the entry's top to the end of what scrolls, whatever the
      // scroll: to the room, then the padding under it (a record column's
      // room for the assistant's box) up to the column that scrolls.
      let tail = 0;
      for (let node = spacer.parentElement; node; node = node.parentElement) {
        tail += parseFloat(getComputedStyle(node).paddingBottom) || 0;
        if (node.clientHeight === view) break;
      }
      const below =
        spacer.getBoundingClientRect().top -
        entry.getBoundingClientRect().top +
        tail;
      // Set on the element: its own height moves neither the entry nor its
      // top, so measuring again finds the same.
      spacer.style.height = `${Math.max(0, Math.ceil(view - margin - below))}px`;
    };
    measure();
    const observer = new ResizeObserver(measure);
    if (spacer.parentElement) observer.observe(spacer.parentElement);
    for (const node of scrollers) observer.observe(node);
    window.addEventListener('resize', measure);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [entryId]);
  return <div ref={ref} aria-hidden />;
}
