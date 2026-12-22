import type { Metadata } from '#components/crm/api';
import { useDragPan } from './drag-pan.js';
import { AiStateTag } from './ai-state-tag.js';
import { PAGE_SIZE, useCrmScopeKey } from './api.js';
import { recordTitle } from './lookups.js';
import { editsAll, toText } from './api.js';
import { useEffect, useState, type ReactElement } from 'react';
import { RecordDrawerContext } from './record-drawer.js';
import { useNavigate } from 'react-router';
import { openOnRowClick } from './row-open.js';
import { useInfiniteQuery } from '@tanstack/react-query';
import { Factory, CalendarClock, UserRound } from 'lucide-react';
import { Card, CardContent } from '#components/ui/card';
import {
  useCrmApi,
  useCrmText,
  type Entity,
  type CrmRecord,
  type ListData,
  type Data,
} from './api.js';
import { RecordLink, Status, Value } from './common.js';
import { reasonFor } from './reason-rules.js';
import { CrmListFeedback, ListFeedbackActions } from './list-feedback.js';
import { listStateShowsData, queryListState } from './list-state.js';
import { AutoLoadMore } from './auto-load.js';
import { inPool } from './lead-pool-rules.js';

// One board column, paging its own status through the list endpoint so the
// board never loads every record. The header count is the server's total for
// the column's filter, not the number of cards loaded so far.
function BoardColumn({
  entity,
  stage,
  params,
  enabled,
  droppable,
  onDrop,
  renderCard,
}: {
  entity: Entity;
  stage: string;
  params: URLSearchParams;
  // Held while the page waits for what filters it (a card's members).
  enabled: boolean;
  droppable: boolean;
  onDrop: (dragged: CrmRecord) => void;
  renderCard: (
    record: CrmRecord,
    titles: Record<string, string>,
    ai: 'running' | 'pending' | undefined,
  ) => ReactElement;
}): ReactElement {
  const api = useCrmApi();
  const scopeKey = useCrmScopeKey();
  const base = new URLSearchParams(params);
  base.set('status', stage);
  base.set('pageSize', String(PAGE_SIZE));
  // Most recently touched first: a card dropped here was just touched, so
  // it stays at the top where it landed, and a column reads as recent work.
  base.set('orderBy', '-updatedAt');
  const query = useInfiniteQuery({
    queryKey: [...scopeKey, `${toText(entity)}/board`, stage, base.toString()],
    queryFn: ({ pageParam }) => {
      const p = new URLSearchParams(base);
      p.set('page', String(pageParam));
      return api<ListData>(`${toText(entity)}?${p.toString()}`);
    },
    initialPageParam: 1,
    enabled,
    getNextPageParam: (last) =>
      last.meta.page * last.meta.pageSize < last.meta.total
        ? last.meta.page + 1
        : undefined,
    // While the AI works on a card here, look again every few seconds.
    refetchInterval: (q) =>
      q.state.data?.pages.some((p) =>
        Object.values(p.meta.ai ?? {}).includes('running'),
      )
        ? 5000
        : false,
  });
  const items = query.data?.pages.flatMap((p) => p.data) ?? [];
  const ai = (query.data?.pages ?? []).reduce<
    Record<string, 'running' | 'pending'>
  >((all, p) => ({ ...all, ...p.meta.ai }), {});
  const total = query.data?.pages[0]?.meta.total ?? 0;
  // The column's own read: loading, refused or failed it says so in place of
  // its cards, with a retry under the line; an empty column stays empty,
  // as a stage nothing has reached is part of the board.
  const state = queryListState(query, items.length, false);
  const titles = (query.data?.pages ?? []).reduce<Record<string, string>>(
    (all, p) => ({ ...all, ...p.meta.titles }),
    {},
  );
  // Whether a card is held over this column: counted, because entering a
  // child fires leave on the parent, and the highlight must not flicker.
  const [overCount, setOverCount] = useState(0);
  const over = droppable && overCount > 0;
  return (
    // The columns share the board's width, so a wide screen shows the board
    // whole with roomier cards; each keeps at least its former width (the
    // board scrolls sideways when they do not fit) and at most 24rem. A
    // column has no border of its own, only its tint; a card held over it
    // marks it as a focused field is marked (as the UI Library kanban does),
    // a half-strength line of the ring colour and a faint halo, drawn as a
    // shadow so the column does not shift when it appears.
    // ui-component-exception: a focus-ring outline drawn as a shadow (two rings), so the column does not shift when it shows
    <section
      className={`flex max-w-sm min-w-72 flex-1 basis-0 flex-col rounded-xl bg-muted/70 p-3 transition-shadow dark:bg-muted/40 dark:ring-1 dark:ring-border ${toText(
        over
          ? 'shadow-[0_0_0_1px_color-mix(in_oklch,var(--ring)_50%,transparent),0_0_0_3px_color-mix(in_oklch,var(--ring)_20%,transparent)]'
          : '',
      )}`}
      // A non-droppable column (converted, reached only through the
      // conversion flow) never calls preventDefault, so the cursor says no
      // before the user lets go instead of the drop silently doing nothing.
      onDragOver={
        droppable
          ? (e) => {
              e.preventDefault();
              e.dataTransfer.dropEffect = 'move';
            }
          : undefined
      }
      onDragEnter={droppable ? () => setOverCount((n) => n + 1) : undefined}
      onDragLeave={
        droppable ? () => setOverCount((n) => Math.max(0, n - 1)) : undefined
      }
      onDrop={(e) => {
        e.preventDefault();
        setOverCount(0);
        try {
          onDrop(
            JSON.parse(e.dataTransfer.getData('application/json')) as CrmRecord,
          );
        } catch {
          /* not one of our cards */
        }
      }}
    >
      <div className='mb-4 flex shrink-0 items-center justify-between'>
        <Status value={stage} />
        <span className='text-sm tabular-nums text-muted-foreground'>
          {total}
        </span>
      </div>
      {/* The cards scroll inside the column; the padding keeps a landed
          card's ring from being clipped at the edges, and lets the last card
          scroll above the assistant's dock (pb-24). */}
      <div className='-m-1 min-h-0 flex-1 space-y-2 overflow-y-auto p-1 pb-24'>
        {state !== 'empty' && state !== 'ready' && (
          <div className='flex flex-col items-center gap-2'>
            <CrmListFeedback state={state} />
            <ListFeedbackActions
              state={state}
              onRetry={() => void query.refetch()}
              busy={query.isFetching}
            />
          </div>
        )}
        {listStateShowsData(state) &&
          items.map((record) =>
            renderCard(record, titles, ai[toText(record.id)]),
          )}
        <AutoLoadMore
          hasMore={Boolean(query.hasNextPage)}
          loading={query.isFetchingNextPage}
          onLoad={() => void query.fetchNextPage()}
        />
      </div>
    </section>
  );
}

export function RecordBoard({
  entity,
  columnParams,
  meta,
  metricPending,
  landed,
  onReason,
  move,
}: {
  entity: Entity;
  columnParams: URLSearchParams;
  meta: Metadata;
  metricPending: boolean;
  landed?: string;
  onReason: (record: CrmRecord, stage: string) => void;
  move: (record: CrmRecord, patch: Data) => Promise<void>;
}): ReactElement {
  const { text } = useCrmText();
  const navigate = useNavigate();
  const definition = meta.definitions[entity];
  // The card being dragged, dimmed in its column while it is in the air.
  const [dragging, setDragging] = useState<string>();
  // The board moved sideways by dragging its empty space.
  const boardPan = useDragPan();
  useEffect(() => {
    const done = (): void => setDragging(undefined);
    window.addEventListener('dragend', done);
    window.addEventListener('drop', done);
    return () => {
      window.removeEventListener('dragend', done);
      window.removeEventListener('drop', done);
    };
  }, []);

  const canDrag = (record: CrmRecord) =>
    record.status !== 'converted' &&
    (editsAll(meta, entity) || record.ownerId === meta.userId);
  return (
    <div
      className='scroll-shown -mx-1 -mt-1 flex min-h-0 flex-1 cursor-grab gap-3 overflow-x-auto px-1 pt-1 pb-2 data-[panning]:cursor-grabbing data-[panning]:select-none'
      {...boardPan}
      onPointerCancel={boardPan.onPointerUp}
    >
      {definition?.statuses.map((stage) => (
        <BoardColumn
          key={stage}
          entity={entity}
          stage={stage}
          params={columnParams}
          enabled={!metricPending}
          droppable={stage !== 'converted'}
          onDrop={(dragged) => {
            // The card is about to be re-rendered in another column, so
            // its own dragend never reaches the element that started the
            // drag; the drop is where the dimming ends.
            setDragging(undefined);

            if (!canDrag(dragged) || dragged[definition.statusField!] === stage)
              return;
            if (reasonFor(entity, stage)) onReason(dragged, stage);
            else void move(dragged, { [definition.statusField!]: stage });
          }}
          renderCard={(record, titles, ai) => (
            <Card
              key={record.id}
              // Framed as the UI Library kanban's card: rounded-lg, a
              // faint ring and the lightest shadow, its spacing 3 units;
              // under the pointer it lifts as the template's cards do, on
              // the hover grey with a firmer shadow, and its empty space
              // opens the record as a list row's does.
              className={`relative cursor-pointer gap-0 rounded-lg shadow-xs ring-1 ring-foreground/5 dark:ring-border [--card-spacing:--spacing(3)] transition-[opacity,translate,box-shadow,background-color] duration-700 hover:-translate-y-0.5 hover:bg-hover hover:shadow-md hover:duration-150 motion-reduce:hover:translate-y-0 ${toText(
                dragging === record.id ? 'opacity-40' : '',
              )} ${toText(
                landed === record.id
                  ? 'bg-primary/15 ring-2 ring-primary/60'
                  : '',
              )} ${toText(canDrag(record) ? 'active:cursor-grabbing' : '')}`}
              data-board-card=''
              onClick={openOnRowClick(
                `/${entity}/${toText(record.id)}`,
                (path) => void navigate(path),
              )}

              draggable={canDrag(record)}
              onDragEnd={() => setDragging(undefined)}
              // The card carries what the drop needs, since the target
              // column does not hold the source column's records.
              onDragStart={(e) => {
                e.dataTransfer.effectAllowed = 'move';
                setDragging(toText(record.id));
                e.dataTransfer.setData(
                  'application/json',
                  JSON.stringify({
                    id: record.id,
                    name: record.name,
                    company: record.company,
                    ownerId: record.ownerId,
                    status: record.status,
                    [definition.statusField!]: record[definition.statusField!],
                  }),
                );
              }}
            >
              {/* A pooled lead: a thick bar in the primary along
                      the card's top, so the column shows at a glance which
                      of its leads nobody has. */}
              {entity === 'leads' && inPool(record) && (
                <span
                  aria-hidden
                  className='absolute inset-x-0 top-0 h-[2.5px] bg-primary'
                />
              )}
              <CardContent className='space-y-1.5 px-4'>
                {/* The card's own record: its page. */}
                <RecordDrawerContext.Provider value={undefined}>
                  <RecordLink
                    entity={entity}
                    record={{
                      id: record.id,
                      name: recordTitle(entity, record, titles),
                    }}
                    lines={2}
                  />
                </RecordDrawerContext.Provider>
                {/* The AI at work on the lead, or its verdict waiting
                        on a decision (on the lead's page and Waiting on me). */}
                <AiStateTag state={ai} work='followUp' />
                <div className='space-y-0.5 text-sm text-muted-foreground'>
                  {/* One particular a line, each led by its field's icon
                          on the detail pages, so the card reads without
                          headings. */}
                  <p className='flex items-center gap-1.5'>
                    <UserRound className='size-3.5 shrink-0' />
                    <span className='truncate'>
                      {entity === 'leads' && inPool(record)
                        ? text('pool.unassigned')
                        : meta?.users.find((u) => u.id === record.ownerId)
                            ?.name}
                    </span>
                  </p>
                  {entity === 'companies' && Boolean(record.industry) && (
                    <p className='flex items-center gap-1.5'>
                      <Factory className='size-3.5 shrink-0' />
                      <span className='truncate'>
                        <Value
                          record={record}
                          field={{ key: 'industry', type: 'select' }}
                        />
                      </span>
                    </p>
                  )}
                  {/* When it last changed, under the detail pages'
                          icon for it. */}
                  <p className='flex items-center gap-1.5 tabular-nums'>
                    <CalendarClock className='size-3.5 shrink-0' />
                    <Value
                      record={record}
                      field={{ key: 'updatedAt', type: 'datetime' }}
                    />
                  </p>
                </div>
              </CardContent>
            </Card>
          )}
        />
      ))}
    </div>
  );
}
