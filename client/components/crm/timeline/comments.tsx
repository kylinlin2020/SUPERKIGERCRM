import { CONTROL_FOCUS } from '#components/crm/focus';
import { scrollWithinView } from '../scroll-within-view.js';
import { toText } from '../api.js';
import { MentionTextarea } from '../mention-textarea.js';
import { markdownMentions, mentionsIn, withMentions } from '../mentions.js';
import { markdownLine } from '../line-breaks.js';
import {
  Fragment,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactElement,
} from 'react';
import { flash } from '../flash.js';
import { Ellipsis, PencilLine, Reply, Send, Trash2 } from 'lucide-react';
import { Button, buttonVariants } from '#components/ui/button';
import { FoldingText } from '../long-text-field.js';
import { Spinner } from '#components/ui/spinner';
import { LONG_TEXT_LIMIT } from '../../../../server/providers/crm/limits.js';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '#components/ui/dialog';
import {
  useCrmApi,
  useCrmText,
  useMetadata,
  useRefresh,
  localDate,
  relativeTime,
  type Entity,
  type Data,
} from '../api.js';
import { ErrorNotice } from '../common.js';
import { AttachButton, CommentFiles } from '../comment-files.js';
import { useCommentUploads } from '../comment-uploads.js';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '#components/ui/dropdown-menu';
import { ConfirmDialog } from '../confirm-dialog.js';
import { commentGone, commentText, commentFilesOf } from './comment-data.js';

// A comment's replies, under it at one level, oldest first, so the
// exchange reads in the order it took place, on a line as fine as the
// timeline's own between its icons: each on a line of its own as a comment
// reads (who, whom it answers, when, the text, folding when long), its
// author's edit and delete on its hover; the reply box at the thread's end,
// whichever it answers, opening anew for each (key). A long thread shows its
// first reply and its last, the ones between folded behind a line that
// unfolds them.
export function CommentThread({
  entity,
  recordId,
  comment,
  replyingTo,
  reveal,
  onReply,
  onDone,
  now,
  timeZone,
}: {
  entity: Entity;
  recordId: string;
  comment: Data;
  // What is being answered: the comment, or one of its replies.
  replyingTo?: string;
  // A reply the page was sent to (?focus=, a notification): shown, the
  // replies around it unfolded when it is among the folded ones.
  reveal?: string;
  onReply: (id: string) => void;
  onDone: () => void;
  now: number;
  timeZone: string;
}): ReactElement | null {
  const { text } = useCrmText();
  const { data: meta } = useMetadata();
  const [editing, setEditing] = useState<string>();
  const replies = (
    Array.isArray(comment.replies) ? comment.replies : []
  ) as Data[];
  const revealAt = replies.findIndex((reply) => toText(reply.id) === reveal);
  const [unfolded, setUnfolded] = useState(
    () => revealAt > 0 && revealAt < replies.length - 1,
  );
  // How many between the first and the last are folded away.
  const folded = unfolded || replies.length <= 3 ? 0 : replies.length - 2;
  const shown = folded ? [replies[0], replies[replies.length - 1]] : replies;
  const commentId = toText(comment.id);
  // Answering the comment or one of its replies.
  const answering =
    replyingTo !== undefined &&
    (replyingTo === commentId ||
      replies.some((reply) => toText(reply.id) === replyingTo));
  if (!replies.length && !answering) return null;
  const name = (id: unknown): string =>
    meta?.users.find((user) => user.id === id)?.name ?? '';
  // Brings the message a reply answers into view and lights it up for a
  // few seconds, unfolding the replies when it is among the folded ones.
  const point = (id: string): void => {
    const at = replies.findIndex((reply) => toText(reply.id) === id);
    if (folded && at > 0 && at < replies.length - 1) setUnfolded(true);
    requestAnimationFrame(() => {
      const nodes = document.querySelectorAll<HTMLElement>(
        `[data-comment="${CSS.escape(id)}"]`,
      );
      if (nodes[0]) scrollWithinView(nodes[0], { block: 'nearest' });
      flash(nodes);
    });
  };
  const box = (replyTo: string): ReactElement | null =>
    answering ? (
      <ReplyBox
        key={replyTo}
        entity={entity}
        recordId={recordId}
        replyTo={replyTo}
        onDone={onDone}
      />
    ) : null;
  return (
    // No gaps: each reply's top padding carries the line from the avatar
    // above to its own.
    <div className='grid'>
      {shown.map((reply, index) => {
        const replyId = toText(reply.id);
        return (
          <Fragment key={replyId}>
            {folded && index === 1 ? (
              <div className='relative pt-2 pl-8'>
                <ThreadLine />
                <Button
                  variant='link'
                  className='h-auto rounded-md border-0 px-0 py-0.5 text-xs text-muted-foreground underline-offset-auto hover:text-foreground'
                  onClick={() => setUnfolded(true)}
                >
                  {text('comments.moreReplies', { count: folded })}
                </Button>
              </div>
            ) : null}
            <div className='relative min-w-0 pt-2'>
              <ThreadLine part='above' />
              {index < shown.length - 1 || answering ? (
                <ThreadLine part='after' />
              ) : null}
              <div
                data-comment={replyId}
                // Lit across the comment's card, edge to edge.
                className='group/reply -mx-3 px-3'
              >
                <div className='flex min-h-[26px] items-center gap-2 text-sm'>
                  <CommentAvatar name={name(reply.actorId)} />
                  {/* Who wrote it, whom it answers (the comment's author,
                      or the reply's above it), and when. */}
                  <span className='flex min-w-0 flex-1 items-center gap-2 whitespace-nowrap'>
                    <span className='min-w-0 truncate'>
                      <span className='font-semibold'>
                        {name(reply.actorId)}
                      </span>{' '}
                      {/* Points out the message it answers. */}
                      {/* ui-component-exception: inside the author's truncated line, which a Button would clip with no
                          ellipsis (as a mail subject in the timeline) */}
                      <button
                        type='button'
                        className='text-muted-foreground hover:text-foreground hover:underline'
                        onClick={() =>
                          point(toText(reply.replyToId) || commentId)
                        }
                      >
                        {text('comments.replyTo', {
                          name: name(
                            (
                              replies.find(
                                (other) =>
                                  toText(other.id) === toText(reply.replyToId),
                              ) ?? comment
                            ).actorId,
                          ),
                        })}
                      </button>
                    </span>
                    <CommentTime entry={reply} now={now} timeZone={timeZone} />
                  </span>
                  <CommentActions
                    id={replyId}
                    onReply={() => onReply(replyId)}
                    onEdit={
                      reply.actorId === meta?.userId && !commentGone(reply)
                        ? () => setEditing(replyId)
                        : undefined
                    }
                  />
                </div>
                {editing === replyId ? (
                  <CommentEditor
                    comment={reply}
                    onDone={() => setEditing(undefined)}
                  />
                ) : commentGone(reply) ? (
                  <div className='pl-8 text-sm text-muted-foreground'>
                    {text('comments.deleted')}
                  </div>
                ) : (
                  <div className='pl-8 text-sm'>
                    {commentText(reply) ? (
                      <FoldingText
                        value={markdownMentions(
                          commentText(reply),
                          (reply.changes as Data | undefined)?.mentions,
                          meta?.users ?? [],
                        )}
                      />
                    ) : null}
                    <PostedCommentFiles
                      comment={reply}
                      own={reply.actorId === meta?.userId}
                    />
                  </div>
                )}
              </div>
            </div>
          </Fragment>
        );
      })}
      {answering ? (
        <div className='relative pt-2'>
          <ThreadLine part='box' />
          {box(replyingTo ?? commentId)}
        </div>
      ) : null}
    </div>
  );
}

// A comment's or a reply's author by their initials, above the thread's
// line. Every avatar's initials are the account menu's proportion of its
// circle (12px in 34px, 0.353), written against the circle's own size so a
// preset's spacing keeps it.
export function CommentAvatar({
  name,
  className = '',
}: {
  name: string;
  className?: string;
}): ReactElement {
  return (
    <span
      aria-hidden
      className={`relative grid size-6 shrink-0 place-items-center rounded-full bg-muted text-[length:calc(var(--spacing)*6*0.353)] font-medium text-muted-foreground ${className}`}
    >
      {initials(name)}
    </span>
  );
}

// The line through a thread's avatars, at their centre, the timeline's
// colour, drawn a piece per block so it follows whatever each one holds.
export function ThreadLine({
  part = 'through',
}: {
  // `below` an avatar on the block's first line (the comment's), `above`
  // and `after` a reply's avatar under its top padding, `through` a block
  // with none (the comment's text, the folded replies' button).
  // `box` above the reply box's avatar, in the middle of its taller line.
  part?: 'below' | 'above' | 'after' | 'through' | 'box';
}): ReactElement {
  // Clear of the avatar by 6px, as the timeline's line is of its icons:
  // the avatar's middle is 13px down its line, its half spacing * 3.
  const place = {
    below: 'top-[calc(13px+var(--spacing)*3+6px)] bottom-0',
    above: 'top-0 h-[calc(13px-var(--spacing)*1-6px)]',
    after: 'top-[calc(var(--spacing)*5+19px)] bottom-0',
    through: 'inset-y-0',
    box: 'top-0 h-[calc(var(--spacing)*3.5-6px)]',
  }[part];
  return (
    <span
      aria-hidden
      className={`absolute left-3 w-px -translate-x-1/2 bg-border/50 ${place}`}
    />
  );
}

// The box answering a comment, under its thread: @ mentions a colleague,
// ⌘/Ctrl+Enter or Reply posts, Escape or Cancel leaves it.
function ReplyBox({
  entity,
  recordId,
  replyTo,
  onDone,
}: {
  entity: Entity;
  recordId: string;
  replyTo: string;
  onDone: () => void;
}): ReactElement {
  const { text } = useCrmText();
  const { data: meta } = useMetadata();
  const api = useCrmApi();
  const refresh = useRefresh();
  // Empty: whom it answers is told as one who wrote in the thread, and the
  // reply says whom it answers; @ is for bringing someone else in.
  const [draft, setDraft] = useState('');
  const [mentions, setMentions] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  const uploads = useCommentUploads(entity, recordId);
  const ready =
    (draft.trim() || uploads.files.length > 0) && !uploads.uploading;
  const post = async (): Promise<void> => {
    if (!ready || busy) return;
    setBusy(true);
    setError(undefined);
    try {
      await api(`${toText(entity)}/${toText(recordId)}/comments`, 'POST', {
        text: draft,
        mentions: mentionsIn(draft, mentions, meta?.users ?? []),
        replyTo,
        ...(uploads.files.length ? { attachments: uploads.files } : {}),
      });
      await refresh();
      onDone();
    } catch (cause) {
      setError(cause);
    } finally {
      setBusy(false);
    }
  };
  const me = meta?.users.find((user) => user.id === meta.userId)?.name ?? '';
  // As the comment box, a size down: the writer's initials before it, in
  // the thread's avatar column, the paperclip at its end, and below it the
  // shortcut, Cancel and Reply.
  return (
    <div className='grid gap-2'>
      <div className='flex items-start gap-2'>
        <span className='flex h-9 shrink-0 items-center'>
          <CommentAvatar name={me} />
        </span>
        <div className='relative min-w-0 flex-1'>
          {/* ui-component-exception: the text's padding centres one line in the box at the avatar's height (9), which no spacing step gives */}
          <MentionTextarea
            autoFocus
            aria-label={text('comments.reply')}
            placeholder={text('comments.replyPlaceholder')}
            value={draft}
            maxLength={LONG_TEXT_LIMIT}
            rows={1}
            className={`max-h-[50vh] min-h-9 resize-none pr-10 text-sm py-[calc((--spacing(9)-1lh-2px)/2)] bg-card shadow-xs border-border ${CONTROL_FOCUS} data-dropping:border-ring data-dropping:ring-2 data-dropping:ring-ring/20 dark:bg-card`}
            onChange={setDraft}
            mentions={mentions}
            onMentionsChange={setMentions}
            {...uploads.dropProps}
            onKeyDown={(event) => {
              if (sendsOnEnter(event)) {
                event.preventDefault();
                void post();
              } else if (event.key === 'Escape') onDone();
            }}
          />
          <span className='absolute top-1 right-1.5'>
            <AttachButton onPick={uploads.add} busy={uploads.uploading} />
          </span>
        </div>
      </div>
      <div className='grid gap-2 pl-8'>
        <CommentUploads uploads={uploads} />
        <div className='flex items-center justify-end gap-2'>
          <span className='mr-1 text-xs text-muted-foreground'>
            {text('comments.shortcut')}
          </span>
          <Button size='sm' variant='ghost' disabled={busy} onClick={onDone}>
            {text('cancel')}
          </Button>
          <Button
            size='sm'
            disabled={busy || !ready}
            onClick={() => void post()}
          >
            <Send data-icon='inline-start' />
            {text('comments.reply')}
          </Button>
        </div>
        <ErrorNotice error={error ?? uploads.error} />
      </div>
    </div>
  );
}

// A name's initials, as the account menu draws them: the first letter of
// each of its first two words.
function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  return words.length
    ? words
        .slice(0, 2)
        .map((word) => word[0]?.toUpperCase() ?? '')
        .join('')
    : '?';
}

// Enter sends a comment or a reply, as the UI Library's comment composer
// does, and Shift+Enter breaks the line; never while an input method is
// composing (Enter there confirms the characters), and the mention list,
// when open, takes Enter first to pick a name.
function sendsOnEnter(event: KeyboardEvent<HTMLTextAreaElement>): boolean {
  return (
    event.key === 'Enter' &&
    !event.shiftKey &&
    !event.altKey &&
    !event.nativeEvent.isComposing &&
    event.keyCode !== 229
  );
}

// The comment box atop a record's timeline. Anyone who may read the record may
// add a comment, which everyone who may read it sees; Ctrl/⌘+Enter adds it.
export function CommentComposer({
  entity,
  id,
}: {
  entity: Entity;
  id: string;
}): ReactElement {
  const { text } = useCrmText();
  const { data: meta } = useMetadata();
  const api = useCrmApi();
  const refresh = useRefresh();
  const [draft, setDraft] = useState('');
  // The colleagues picked with @ while writing.
  const [mentions, setMentions] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  const uploads = useCommentUploads(entity, id);
  const ready =
    (draft.trim() || uploads.files.length > 0) && !uploads.uploading;
  const add = async (): Promise<void> => {
    if (!ready || busy) return;
    setBusy(true);
    setError(undefined);
    try {
      await api(`${toText(entity)}/${toText(id)}/comments`, 'POST', {
        text: draft,
        mentions: mentionsIn(draft, mentions, meta?.users ?? []),
        ...(uploads.files.length ? { attachments: uploads.files } : {}),
      });
      setDraft('');
      setMentions([]);
      uploads.clear();
      await refresh();
    } catch (cause) {
      setError(cause);
    } finally {
      setBusy(false);
    }
  };
  const me = meta?.users.find((user) => user.id === meta.userId)?.name ?? '';
  return (
    // Stays under the tabs as the timeline scrolls: stacked, right under
    // the sticky tab bar, whose height DetailColumns measures; side by side,
    // atop the tab's own scrolling content. On the page's background, its
    // gap below its own so entries pass under it.
    <div className='sticky top-[var(--crm-tabs-h,3.75rem)] z-[9] grid gap-2 bg-background pb-5 @3xl:top-0'>
      {/* The writer's avatar before the box, drawn as the account menu's:
          the first letter of each of the name's first two words, in its
          proportion (CommentAvatar). */}
      <div className='flex items-start gap-3'>
        <span
          aria-hidden
          className='grid size-10 shrink-0 place-items-center rounded-full bg-muted text-[length:calc(var(--spacing)*10*0.353)] font-medium text-muted-foreground'
        >
          {initials(me)}
        </span>
        {/* @ and a name mentions a colleague, who is told; files dropped
            or pasted into it are attached, as its paperclip picks them. */}
        <div className='relative min-w-0 flex-1'>
          {/* ui-component-exception: the text's padding centres one line in the box at the avatar's height (10), which no spacing step gives */}
          <MentionTextarea
            {...uploads.dropProps}
            aria-label={text('comments.label')}
            value={draft}
            mentions={mentions}
            onMentionsChange={setMentions}
            placeholder={text('comments.placeholder')}
            maxLength={LONG_TEXT_LIMIT}
            // One line until more is written, as tall as the avatar beside
            // it, then as tall as the text (the primitive sizes to its
            // content), up to half the screen; the line centred in that
            // height. White with the card's faint border and shadow, and a
            // soft ring when focused rather than the primitive's grey one.
            rows={1}
            className={`max-h-[50vh] min-h-10 resize-none pr-10 text-sm py-[calc((--spacing(10)-1lh-2px)/2)] bg-card shadow-xs border-border ${CONTROL_FOCUS} data-dropping:border-ring data-dropping:ring-2 data-dropping:ring-ring/20 dark:bg-card`}
            onChange={setDraft}
            onKeyDown={(event) => {
              if (sendsOnEnter(event)) {
                event.preventDefault();
                void add();
              }
            }}
          />
          {/* The paperclip at the box's end, on its first line. */}
          <span className='absolute top-[calc((--spacing(10)-var(--spacing)*7)/2)] right-1.5'>
            <AttachButton onPick={uploads.add} busy={uploads.uploading} />
          </span>
        </div>
      </div>
      <div className='pl-13'>
        <CommentUploads uploads={uploads} />
      </div>
      {draft.trim() || uploads.files.length ? (
        <div className='flex items-center justify-end gap-3'>
          <span className='text-xs text-muted-foreground'>
            {text('comments.shortcut')}
          </span>
          <Button
            size='sm'
            disabled={busy || !ready}
            onClick={() => void add()}
          >
            <Send data-icon='inline-start' />
            {text('comments.post')}
          </Button>
        </div>
      ) : null}
      <ErrorNotice error={error ?? uploads.error} />
    </div>
  );
}

// A completed task's result on its entry's line. It tells the timeline
// whether it is long (several lines, or wider than the line), which then
// shows it whole below and keeps this in place, unseen, to measure the line
// again as it widens or narrows.
export function CommentExcerpt({
  value,
  long,
  onLong,
  mentions,
}: {
  value: string;
  // The colleagues the comment mentions, picked out in bold.
  mentions?: unknown;
  long: boolean;
  onLong: (long: boolean) => void;
}): ReactElement {
  const { data: meta } = useMetadata();
  const ref = useRef<HTMLSpanElement>(null);
  const reportRef = useRef(onLong);
  useEffect(() => {
    reportRef.current = onLong;
  });
  const lines = value.trim().includes('\n');
  useLayoutEffect(() => {
    const node = ref.current;
    if (!node) return;
    const measure = (): void =>
      reportRef.current(lines || node.scrollWidth > node.clientWidth + 1);
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, [value, lines]);
  return (
    <span
      ref={ref}
      aria-hidden={long || undefined}
      className={`min-w-0 flex-1 truncate ${long ? 'invisible' : ''}`}
    >
      {withMentions(markdownLine(value), mentions, meta?.users ?? [])}
    </span>
  );
}

// When a comment or a reply was written, right after its author's name as
// in the UI Library's comment header, how long ago with the full time on
// hover, and whether it was edited since.
export function CommentTime({
  entry,
  now,
  timeZone,
}: {
  entry: { createdAt?: unknown; editedAt?: unknown; changes?: unknown };
  now: number;
  timeZone: string;
}): ReactElement {
  const { text, language } = useCrmText();
  return (
    <>
      <time
        dateTime={toText(entry.createdAt)}
        title={localDate(entry.createdAt, language, timeZone)}
        className='shrink-0 text-xs text-muted-foreground tabular-nums'
      >
        {relativeTime(entry.createdAt, language, now, text('justNow'))}
      </time>
      {entry.editedAt && !commentGone(entry) ? (
        <span
          className='shrink-0 text-xs text-muted-foreground'
          title={localDate(entry.editedAt, language, timeZone)}
        >
          {text('comments.edited')}
        </span>
      ) : null}
    </>
  );
}

// Reply, and its author's edit and delete behind "…", at the end of a
// comment's or a reply's line; delete asks once more.
export function CommentActions({
  id,
  onEdit,
  onReply,
}: {
  id: string;
  // Its author's edit and delete; absent for anyone else, and for a deleted
  // comment's place.
  onEdit?: () => void;
  // Answering it, which anyone who reads the record may.
  onReply?: () => void;
}): ReactElement {
  const { text } = useCrmText();
  const api = useCrmApi();
  const refresh = useRefresh();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  // At the line's end, as the UI Library's comment header: Reply as words,
  // the author's edit and delete behind "…".
  return (
    <span className='ml-auto flex h-[26px] shrink-0 items-center gap-0.5 self-start'>
      {onReply ? (
        <Button
          size='xs'
          variant='ghost'
          className='text-muted-foreground'
          onClick={onReply}
        >
          <Reply data-icon='inline-start' />
          {text('comments.reply')}
        </Button>
      ) : null}
      {onEdit ? (
        <DropdownMenu>
          <DropdownMenuTrigger
            aria-label={text('moreActions')}
            className={buttonVariants({
              size: 'icon-xs',
              variant: 'ghost',
              className: 'text-muted-foreground',
            })}
          >
            <Ellipsis />
          </DropdownMenuTrigger>
          <DropdownMenuContent align='end' className='w-max min-w-32'>
            <DropdownMenuItem onClick={onEdit}>
              <PencilLine />
              {text('edit')}
            </DropdownMenuItem>
            <DropdownMenuItem
              variant='destructive'
              onClick={() => setConfirming(true)}
            >
              <Trash2 />
              {text('delete')}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      ) : null}
      {confirming ? (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open && !busy) {
              setConfirming(false);
              setError(undefined);
            }
          }}
        >
          <DialogContent showCloseButton={false}>
            <DialogHeader>
              <DialogTitle>{text('comments.deleteTitle')}</DialogTitle>
              <DialogDescription>
                {text('comments.deleteHint')}
              </DialogDescription>
            </DialogHeader>
            <ErrorNotice error={error} />
            <DialogFooter>
              <Button
                variant='outline'
                disabled={busy}
                onClick={() => setConfirming(false)}
              >
                {text('cancel')}
              </Button>
              <Button
                variant='destructive'
                disabled={busy}
                onClick={() => {
                  setBusy(true);
                  setError(undefined);
                  void api(`comments/${toText(id)}`, 'DELETE')
                    .then(() => {
                      setConfirming(false);
                      return refresh();
                    })
                    .catch(setError)
                    .finally(() => setBusy(false));
                }}
              >
                {busy ? <Spinner data-icon='inline-start' /> : null}
                {text('delete')}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      ) : null}
    </span>
  );
}

// A comment changed in place by its author, under its line.
export function CommentEditor({
  comment,
  onDone,
}: {
  comment: Data;
  onDone: () => void;
}): ReactElement {
  const { text } = useCrmText();
  const api = useCrmApi();
  const refresh = useRefresh();
  const { data: meta } = useMetadata();
  const [draft, setDraft] = useState(() => commentText(comment));
  const [mentions, setMentions] = useState<string[]>(() => {
    const kept = (comment.changes as Data | undefined)?.mentions;
    return Array.isArray(kept) ? kept.map(toText) : [];
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  // Its files as they stand, to take some away or add more.
  const uploads = useCommentUploads(
    toText(comment.entity) as Entity,
    toText(comment.recordId),
    commentFilesOf(comment),
  );
  const ready =
    (draft.trim() || uploads.files.length > 0) && !uploads.uploading;
  return (
    <div className='mt-1 grid gap-2'>
      {/* ui-component-exception: the text's padding centres one line in the box at a button's height (10), which no spacing step gives */}
      <MentionTextarea
        {...uploads.dropProps}
        autoFocus
        aria-label={text('comments.label')}
        value={draft}
        maxLength={LONG_TEXT_LIMIT}
        className={`max-h-[50vh] min-h-10 resize-none text-sm py-[calc((--spacing(10)-1lh-2px)/2)] bg-card shadow-xs border-border ${CONTROL_FOCUS} data-dropping:border-ring data-dropping:ring-2 data-dropping:ring-ring/20 dark:bg-card`}
        onChange={setDraft}
        mentions={mentions}
        onMentionsChange={setMentions}
      />
      <CommentUploads uploads={uploads} />
      <div className='flex items-center gap-2'>
        <AttachButton onPick={uploads.add} busy={uploads.uploading} />
        <Button size='sm' variant='ghost' className='ml-auto' onClick={onDone}>
          {text('cancel')}
        </Button>
        <Button
          size='sm'
          disabled={busy || !ready}
          onClick={() => {
            setBusy(true);
            setError(undefined);
            api(`comments/${toText(comment.id)}`, 'PATCH', {
              text: draft,
              mentions: mentionsIn(draft, mentions, meta?.users ?? []),
              attachments: uploads.files,
            })
              .then(() => refresh())
              .then(onDone)
              .catch(setError)
              .finally(() => setBusy(false));
          }}
        >
          {text('save')}
        </Button>
      </div>
      <ErrorNotice error={error ?? uploads.error} />
    </div>
  );
}

// A posted comment's files under it; its author removes one from its card,
// once confirmed, as a record's attachment is removed: the comment keeps its
// text and mentions, or, when the file is all it holds, it is deleted, which
// the question says.
export function PostedCommentFiles({
  comment,
  own,
}: {
  comment: Data;
  own: boolean;
}): ReactElement {
  const { text } = useCrmText();
  const api = useCrmApi();
  const refresh = useRefresh();
  const [pending, setPending] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  const files = commentFilesOf(comment);
  const only = files.length === 1 && !commentText(comment).trim();
  const id = toText(comment.id);
  const remove = (): void => {
    setBusy(true);
    setError(undefined);
    const mentions = (comment.changes as Data | undefined)?.mentions;
    (only
      ? api(`comments/${id}`, 'DELETE')
      : api(`comments/${id}`, 'PATCH', {
          text: commentText(comment),
          mentions: Array.isArray(mentions) ? mentions.map(toText) : [],
          attachments: files.filter((file) => file !== pending),
        })
    )
      .then(() => refresh())
      .then(() => setPending(''))
      .catch(setError)
      .finally(() => setBusy(false));
  };
  return (
    <>
      <CommentFiles ids={files} onRemove={own ? setPending : undefined} />
      {pending ? (
        <ConfirmDialog
          title={text('removeFileTitle')}
          description={
            only
              ? text('comments.lastFileRemovesComment')
              : text('removeFileHint')
          }
          busy={busy}
          onCancel={() => setPending('')}
          onConfirm={remove}
        />
      ) : null}
      <ErrorNotice error={error} />
    </>
  );
}

// The files a box holds while it is written, each to take away again once
// confirmed, as a record's attachment is, and a word while more are on
// their way up.
function CommentUploads({
  uploads,
}: {
  uploads: ReturnType<typeof useCommentUploads>;
}): ReactElement | null {
  const { text } = useCrmText();
  const [pending, setPending] = useState('');
  if (!uploads.files.length && !uploads.uploading) return null;
  return (
    <div>
      <CommentFiles ids={uploads.files} onRemove={setPending} />
      {uploads.uploading ? (
        <p className='mt-1 text-xs text-muted-foreground'>
          {text('comments.uploading')}
        </p>
      ) : null}
      {pending ? (
        <ConfirmDialog
          title={text('removeFileTitle')}
          description={text('removeFileHint')}
          busy={false}
          onCancel={() => setPending('')}
          onConfirm={() => {
            uploads.remove(pending);
            setPending('');
          }}
        />
      ) : null}
    </div>
  );
}
