import type { Metadata } from '#components/crm/api';
import type { ListState } from '#components/crm/list-state';
import {
  isEndOfDay,
  DEFAULT_TIME_ZONE,
} from '../../../server/providers/crm/zone-time.js';
import { toText } from './api.js';
import { type ReactElement } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  User,
  Clock,
  Ban,
  CircleCheck,
} from 'lucide-react';
import { Button } from '#components/ui/button';
import { useCrmText, type Entity, type CrmRecord, localTime } from './api.js';
import { RecordLink } from './common.js';
import { CrmListFeedback } from './list-feedback.js';
import { listStateShowsData } from './list-state.js';
import { useCalendarSelection, shiftMonth } from './calendar-selection.js';

// A calendar cell lists this many before asking to show the rest.
const CALENDAR_DAY_LIMIT = 5;

export function TaskCalendar({
  filtered,
  meta,
  month,
  today,
  calendarState,
  setMonth,
  monthTitle,
  selection,
  entity,
}: {
  filtered: CrmRecord[];
  meta: Metadata;
  month: string;
  today: string;
  calendarState: ListState;
  setMonth: (month: string) => void;
  monthTitle: string;
  selection: ReturnType<typeof useCalendarSelection>;
  entity: Entity;
}): ReactElement {
  const {
    expandedDays,
    setExpandedDays,
    pickedDay,
    setPickedDay,
    swipeStartRef,
  } = selection;
  const { text, language } = useCrmText();
  if (
    calendarState !== 'empty' &&
    calendarState !== 'no-results' &&
    !listStateShowsData(calendarState)
  )
    return <CrmListFeedback state={calendarState} />;
  const calendarTimeZone = meta?.settings.timeZone ?? DEFAULT_TIME_ZONE;
  // The month's tasks by the day they start on in the business time
  // zone, morning first, the way a day is read.
  const byDay = new Map<string, CrmRecord[]>();
  for (const r of [...filtered].sort((a, b) =>
    toText(a.dueAt).localeCompare(toText(b.dueAt)),
  )) {
    if (!r.dueAt) continue;
    const day = new Intl.DateTimeFormat('en-CA', {
      timeZone: calendarTimeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date(toText(r.dueAt)));
    byDay.set(day, [...(byDay.get(day) ?? []), r]);
  }
  const monthDays = Array.from(
    {
      length: new Date(
        Number(month.slice(0, 4)),
        Number(month.slice(5)),
        0,
      ).getDate(),
    },
    (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`,
  );
  // Whole weeks for a phone's month: the days before the 1st and after the
  // last come from the neighbouring months, drawn faint.
  const calendarWeeks = (() => {
    const first = Date.UTC(
      Number(month.slice(0, 4)),
      Number(month.slice(5)) - 1,
      1,
    );
    const lead = new Date(first).getUTCDay();
    const cells = Math.ceil((lead + monthDays.length) / 7) * 7;
    return Array.from({ length: cells }, (_, i) => {
      const day = new Date(first + (i - lead) * 86400000)
        .toISOString()
        .slice(0, 10);
      return { day, inMonth: day.startsWith(month) };
    });
  })();
  const shownDay = pickedDay?.startsWith(month)
    ? pickedDay
    : today.startsWith(month)
      ? today
      : `${month}-01`;
  // A task on the calendar: its title, then the clock time and owner,
  // the way the workspace's agenda cards read; the date is the cell's or the
  // heading's; under a phone's month it is a full-size card.
  const calendarCard = (r: CrmRecord, large = false): ReactElement => (
    <div
      key={r.id}
      // The whole card opens the task: its link stretched over it, and it
      // shades under the pointer.
      className={`relative cursor-pointer rounded-lg [&_a]:after:absolute [&_a]:after:inset-0 [&_a]:after:content-[''] ${toText(
        large
          ? 'border border-border bg-card p-3 text-sm shadow-xs transition-[translate,box-shadow,background-color] duration-200 ease-out hover:-translate-y-0.5 hover:bg-hover hover:shadow-md motion-reduce:transition-none motion-reduce:hover:translate-y-0'
          : // On the hover grey, in the white of the month's grid.
            'bg-hover p-2 text-xs transition-colors hover:bg-muted',
      )} ${
        // Done or cancelled: struck through and faded, marked by its kind,
        // so what is still to do stands out on the day.
        r.status && r.status !== 'open' ? 'opacity-60' : ''
      }`}
    >
      <span
        className={`flex min-w-0 items-center gap-1 ${toText(
          r.status && r.status !== 'open'
            ? 'text-muted-foreground line-through'
            : '',
        )}`}
      >
        {r.status === 'completed' && (
          <CircleCheck className='size-3 shrink-0 text-success' />
        )}
        {r.status === 'cancelled' && <Ban className='size-3 shrink-0' />}
        <RecordLink entity={entity} record={r} />
      </span>
      {/* The time and the owner, a line each. */}
      <p className='mt-1 flex flex-col gap-0.5 text-xs text-muted-foreground'>
        {/* A task due on a date alone has no time to show. */}
        {!isEndOfDay(new Date(toText(r.dueAt)), calendarTimeZone) && (
          <span className='inline-flex items-center gap-1 tabular-nums'>
            <Clock className='size-3 shrink-0' />
            {localTime(r.dueAt, calendarTimeZone)}
          </span>
        )}
        <span className='inline-flex min-w-0 items-center gap-1'>
          <User className='size-3 shrink-0' />
          <span className='truncate'>
            {meta?.users.find((u) => u.id === r.ownerId)?.name}
          </span>
        </span>
      </p>
    </div>
  );

  return (
    <section className='space-y-4'>
      {calendarState === 'refresh-failed' && (
        <CrmListFeedback state={calendarState} />
      )}
      {/* The month grid needs about 110px a day, which a phone or a tablet
              beside the sidebar does not have: below 1024px the month is a
              grid of dates, and the tasks of the date picked show under
              it. */}
      <div className='space-y-4 lg:hidden'>
        <div
          className='rounded-xl border border-border bg-card p-3 shadow-xs'
          // A sideways swipe turns the month, the way a phone's own
          // calendar does.
          onTouchStart={(event) => {
            swipeStartRef.current = event.touches[0]?.clientX;
          }}
          onTouchEnd={(event) => {
            const from = swipeStartRef.current;
            const to = event.changedTouches[0]?.clientX;
            swipeStartRef.current = undefined;
            if (from === undefined || to === undefined) return;
            if (Math.abs(to - from) > 60)
              setMonth(shiftMonth(month, to < from ? 1 : -1));
          }}
        >
          <div className='mb-2 flex items-center gap-1 px-1'>
            <span className='flex-1 text-base font-semibold tabular-nums'>
              {monthTitle}
            </span>
            {!today.startsWith(month) && (
              <Button
                variant='ghost'
                size='sm'
                className='h-7 text-xs'
                onClick={() => {
                  setMonth(today.slice(0, 7));
                  setPickedDay(today);
                }}
              >
                {text('todayButton')}
              </Button>
            )}
            <Button
              variant='ghost'
              size='icon-sm'
              aria-label={text('previousMonth')}
              onClick={() => setMonth(shiftMonth(month, -1))}
            >
              <ChevronLeft />
            </Button>
            <Button
              variant='ghost'
              size='icon-sm'
              aria-label={text('nextMonth')}
              onClick={() => setMonth(shiftMonth(month, 1))}
            >
              <ChevronRight />
            </Button>
          </div>
          <div className='grid grid-cols-7 text-center'>
            {Array.from({ length: 7 }, (_, i) => (
              <div
                key={`weekday-${String(i)}`}
                className={`pb-1 text-xs font-medium ${toText(
                  i === 0 || i === 6
                    ? 'text-muted-foreground/60'
                    : 'text-muted-foreground',
                )}`}
              >
                {new Intl.DateTimeFormat(language, {
                  weekday: 'narrow',
                  timeZone: 'UTC',
                }).format(new Date(Date.UTC(2026, 8, 6 + i)))}
              </div>
            ))}
            {calendarWeeks.map(({ day, inMonth }) => {
              const count = inMonth ? (byDay.get(day)?.length ?? 0) : 0;
              const isToday = day === today;
              const picked = inMonth && day === shownDay;
              const weekday = new Date(`${day}T00:00:00Z`).getUTCDay();
              const quiet =
                !picked &&
                !isToday &&
                (day < today || weekday === 0 || weekday === 6);
              return (
                <Button
                  key={day}
                  variant='ghost'
                  aria-pressed={picked}
                  aria-current={isToday ? 'date' : undefined}
                  aria-label={`${day}${count ? ` · ${String(count)}` : ''}`}
                  className='h-12 flex-col gap-0.5 p-0 hover:bg-transparent'
                  onClick={() => {
                    // A neighbouring month's day turns to that month.
                    if (!inMonth) setMonth(day.slice(0, 7));
                    setPickedDay(day);
                  }}
                >
                  <span
                    className={`flex size-9 items-center justify-center rounded-full text-sm tabular-nums transition-colors ${toText(
                      picked
                        ? 'bg-primary font-semibold text-primary-foreground'
                        : isToday
                          ? 'font-semibold text-foreground ring-1 ring-foreground/40'
                          : !inMonth
                            ? 'text-muted-foreground/35'
                            : quiet
                              ? 'text-muted-foreground'
                              : 'text-foreground',
                    )}`}
                  >
                    {Number(day.slice(8))}
                  </span>
                  {/* Up to three dots for how busy the day is, kept in
                          place on days without, so the rows stay level. */}
                  <span aria-hidden className='flex h-1 gap-0.5'>
                    {Array.from({ length: Math.min(count, 3) }, (_, i) => (
                      <span
                        key={i}
                        className={`size-1 rounded-full ${toText(
                          'bg-primary/50',
                        )}`}
                      />
                    ))}
                  </span>
                </Button>
              );
            })}
          </div>
        </div>
        <div className='space-y-2'>
          <p className='flex items-baseline gap-2 px-1 text-sm font-medium tabular-nums'>
            {shownDay}
            <span className='text-muted-foreground'>
              {new Intl.DateTimeFormat(language, {
                weekday: 'short',
                timeZone: 'UTC',
              }).format(new Date(`${shownDay}T00:00:00Z`))}
            </span>
            {(byDay.get(shownDay) ?? []).length > 0 && (
              <span className='ml-auto text-xs font-normal text-muted-foreground'>
                {text('dayTotal', {
                  count: (byDay.get(shownDay) ?? []).length,
                })}
              </span>
            )}
          </p>
          {(byDay.get(shownDay) ?? []).length ? (
            (byDay.get(shownDay) ?? []).map((r) => calendarCard(r, true))
          ) : (
            <p className='rounded-lg border border-dashed p-4 text-center text-sm text-muted-foreground'>
              {text('noTasksOnDay')}
            </p>
          )}
        </div>
      </div>
      <div className='hidden gap-px overflow-hidden rounded-xl border border-border bg-border shadow-xs lg:grid lg:grid-cols-7'>
        {Array.from({ length: 7 }, (_, i) => (
          // The weekdays as a list's header reads: small muted words on
          // the hover grey.
          <div
            key={i + 1}
            className='hidden bg-hover px-3 py-2 text-sm font-medium text-muted-foreground lg:block'
          >
            {new Intl.DateTimeFormat(language, {
              weekday: 'short',
              timeZone: 'UTC',
            }).format(new Date(Date.UTC(2026, 8, 6 + i)))}
          </div>
        ))}
        {Array.from(
          {
            length: new Date(
              Number(month.slice(0, 4)),
              Number(month.slice(5)) - 1,
              1,
            ).getDay(),
          },
          (_, i) => (
            <div
              key={i + 100}
              aria-hidden
              className='hidden bg-muted lg:block'
            />
          ),
        )}
        {Array.from(
          {
            length: new Date(
              Number(month.slice(0, 4)),
              Number(month.slice(5)),
              0,
            ).getDate(),
          },
          (_, i) => {
            const day = `${toText(month)}-${toText(toText(i + 1).padStart(2, '0'))}`;
            const items = byDay.get(day) ?? [];
            const isToday = day === today;
            return (
              <div
                key={day}
                className='min-h-36 space-y-2 bg-card p-3'
                aria-current={isToday ? 'date' : undefined}
              >
                {/* Today is the date on a small dark pill, as calendars
                        mark it; the cell itself stays as every other. */}
                <p
                  className={`flex text-sm font-medium ${toText(
                    isToday ? '' : 'text-muted-foreground',
                  )}`}
                >
                  <span
                    className={
                      isToday
                        ? 'rounded-full bg-primary px-2 text-primary-foreground'
                        : ''
                    }
                  >
                    {new Intl.DateTimeFormat(language, {
                      month: 'numeric',
                      day: 'numeric',
                      timeZone: 'UTC',
                    }).format(new Date(`${day}T00:00:00Z`))}
                  </span>
                </p>
                {/* A cell shows a handful; a busy day reveals the rest
                        on demand rather than stretching the whole row. */}
                {(expandedDays.has(day)
                  ? items
                  : items.slice(0, CALENDAR_DAY_LIMIT)
                ).map((r) => calendarCard(r))}
                {!expandedDays.has(day) &&
                  items.length > CALENDAR_DAY_LIMIT && (
                    <Button
                      variant='ghost'
                      size='sm'
                      className='h-7 w-full text-xs'
                      onClick={() =>
                        setExpandedDays((all) => new Set(all).add(day))
                      }
                    >
                      {text('loadMore')}
                      <span className='ml-1 tabular-nums text-muted-foreground'>
                        {items.length - CALENDAR_DAY_LIMIT}
                      </span>
                    </Button>
                  )}
              </div>
            );
          },
        )}
      </div>
    </section>
  );
}
