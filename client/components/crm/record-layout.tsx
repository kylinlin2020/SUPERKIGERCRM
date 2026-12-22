import { TabRow } from './tab-row.js';
import { tabClass } from './tab-class.js';
import { stepsToPageBefore, useNoteHistoryEntry } from './page-history.js';
import { toText } from './api.js';
import {
  useEffect,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
  type UIEvent,
} from 'react';
import { useTranslation } from '@nocobase/i18n/client';
import { useLocation, useNavigate } from 'react-router';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '#components/ui/tooltip';
import { useRecordDrawer } from './record-drawer.js';
import { ArrowLeft, type LucideIcon } from 'lucide-react';
import { Button } from '#components/ui/button';
import { useCrmText, sentence, type Entity } from './api.js';
import { CrmFrame } from './common.js';
import { useColleaguesMail } from './colleagues-mail.js';
import { useMailSetup, useRecordMessages } from './mail.js';
import type { MailTarget } from '../../../server/providers/crm/mail-target.js';

// A record page laid out as the lead's: no header, the record's heading in a
// band over its particulars on the left and the tabs in the same band over
// the rest. The lead and the task pages share it.
export function DetailColumns({
  entity,
  heading,
  actions,
  more,
  status,
  tabBar,
  notice,
  intro,
  left,
  right,
  children,
}: {
  // The kind of record, named over the heading on a phone.
  entity: Entity;
  heading: ReactNode;
  // Everything the reader can do with the record, on a row under the
  // heading.
  actions: ReactNode;
  // The rarer things (deleting), in a menu at the end of the heading's
  // line, so a record with nothing else leaves no row for it.
  more?: ReactNode;
  // Where the AI's latest work on the record stands, at the head of the
  // actions at the top right.
  status?: ReactNode;
  tabBar: ReactNode;
  notice: ReactNode;
  // What the record says of itself, under the heading atop the tab column
  // (a lead's original message).
  intro?: ReactNode;
  left: ReactNode;
  right: ReactNode;
  // The page's dialogs.
  children?: ReactNode;
}): ReactElement {
  // In the drawer the page is already on the popover's white, with its own
  // padding: nothing to reach past.
  const drawer = useRecordDrawer();
  const inDrawer = drawer?.inDrawer ?? false;
  // The inbox's pane draws the left column alone.
  const bare = drawer?.bare ?? false;
  // The left column's sides: the page's room, and a drawer's narrower
  // room, whose own padding already sets it off.
  const sidePad = inDrawer
    ? '@3xl:pr-5 @3xl:pl-4'
    : '@3xl:pr-12 @3xl:pl-10 md:@3xl:pr-16 md:@3xl:pl-16';
  // Side by side, the intro folds away once the tab's content is scrolled
  // down and comes back at its top, as if it had scrolled away with it.
  // Apart, so the content's own height change cannot undo it: it folds past
  // 40px down, and only where the content is long enough to stay scrolled
  // once the intro's room is added; it returns at the very top.
  const [introAway, setIntroAway] = useState(false);
  const introRef = useRef<HTMLDivElement>(null);
  // The tab bar's height, as `--crm-tabs-h` on the tab column, where the
  // timeline's comment box sticks right under it when stacked: the bar
  // wraps and its type differs by screen, so no fixed offset meets it, and
  // a gap between them lets the scrolling entries show through.
  const tabColumnRef = useRef<HTMLElement>(null);
  const tabBarRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const bar = tabBarRef.current;
    const column = tabColumnRef.current;
    if (!bar || !column || typeof ResizeObserver === 'undefined') return;
    const measure = (): void =>
      column.style.setProperty(
        '--crm-tabs-h',
        `${String(bar.getBoundingClientRect().height)}px`,
      );
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(bar);
    return () => observer.disconnect();
  }, []);
  const scrollTab = (event: UIEvent<HTMLElement>): void => {
    const box = event.currentTarget;
    if (box.scrollTop <= 0) setIntroAway(false);
    else if (
      box.scrollTop > 40 &&
      box.scrollHeight - box.clientHeight >
        (introRef.current?.offsetHeight ?? 0) + 40
    )
      setIntroAway(true);
  };
  return (
    <CrmFrame
      // The page is the window's height; side by side its two columns scroll
      // each on their own below the header, the rule between them running to
      // the bottom. CrmFrame draws no header: the record's own is below.
      fill
    >
      {notice}
      {/* Container query, not a viewport one: opening the AI panel narrows this
          area without changing the viewport, and a viewport breakpoint would
          keep both columns in a box too small for them. */}
      <div className='@container min-h-0 flex-1'>
        {/* Out to the screen's edges, stacked or side by side, on the page's
            own background: the block reaches past the frame's padding and
            the parts inside give it back. */}
        <div
          className={`flex h-full flex-col @3xl:-mx-4 ${
            inDrawer ? '-mx-2' : 'md:@3xl:-mx-8 -mx-4 md:-mx-8'
          }`}
        >
          {/* Stacked, the header, the particulars and the tabs scroll as one;
              side by side, the header stays and each column scrolls. */}
          <div
            // In a drawer or the inbox's pane, stacked, 8px each side given
            // back by the block's margin: room for an inline editor that
            // reaches past the text (-mx-2), which the column's scrolling
            // would otherwise cut, leaving its top and bottom lines alone.
            className={`flex min-h-0 flex-1 flex-col overflow-y-auto pb-36 @3xl:overflow-hidden @3xl:pb-0 ${
              inDrawer ? 'px-2 @3xl:px-0' : 'px-4 md:px-8 @3xl:px-0'
            }`}
          >
            <div
              className={`grid gap-6 @3xl:min-h-0 @3xl:flex-1 @3xl:grid-rows-[auto_minmax(0,1fr)] @3xl:gap-0 ${
                bare
                  ? '@3xl:grid-cols-[minmax(0,1fr)]'
                  : '@3xl:grid-cols-[minmax(0,1fr)_22rem] md:@3xl:grid-cols-[minmax(0,1fr)_23rem]'
              }`}
            >
              {/* The record's header over the left column, the particulars
                    beside it reaching to the top: the heading, and under it,
                    from the left, the AI's latest suggestion and the actions,
                    in a drawer and on a phone alike. Stacked, it comes first. */}
              {/* In a drawer the frame's own padding already sets it off from
                  the drawer's bar, so the header adds none above. */}
              <header
                className={`@3xl:col-start-1 @3xl:row-start-1 ${
                  intro ? '@3xl:pb-2' : '@3xl:pb-3'
                } ${sidePad} ${inDrawer ? 'pt-0' : 'pt-5 @3xl:pt-4'}`}
              >
                <DetailKind entity={entity} />
                <div className='grid gap-2'>
                  <div className='flex items-start gap-2'>
                    {/* The way back to the page before, ahead of the
                        heading, at every width; not in a drawer, which
                        closes, nor in the inbox's pane. */}
                    {!inDrawer && !bare ? <DetailBack entity={entity} /> : null}
                    {/* Scrolled down with the intro, a long heading
                        keeps one line, cut with an ellipsis, so the
                        content gets the room; at the top it is whole. The
                        heading itself is clamped, its padding turned into
                        margin, since the clip falls at the padding's edge
                        and the next line would show through it. */}
                    <div
                      className={`min-w-0 flex-1 ${
                        introAway
                          ? '@3xl:[&>[role=heading]]:my-1.5 @3xl:[&>[role=heading]]:line-clamp-1 @3xl:[&>[role=heading]]:py-0'
                          : ''
                      }`}
                    >
                      {heading}
                    </div>
                    {/* Not in the inbox's pane (bare), which handles the
                        AI's card and opens the full page for the rest. */}
                    {more && !bare ? (
                      <div className='shrink-0'>{more}</div>
                    ) : null}
                  </div>
                  {/* The AI's latest suggestion leads the actions, as what
                      to do next; it draws nothing before the first. */}
                  {actions || status ? (
                    <div className='flex flex-wrap items-center gap-2 empty:hidden'>
                      {status}
                      {actions}
                    </div>
                  ) : null}
                </div>
              </header>
              {/* Stacked, what the record says of itself comes under its
                  header, before the particulars. */}
              {intro ? (
                <div className='min-w-0 @3xl:hidden'>{intro}</div>
              ) : null}

              {/* The timeline and the other tabs on the left, taking the
                  room, the particulars in a narrow column on the right.
                  Stacked, the particulars come first after the header (a
                  phone number before the history): the source order, which
                  side by side the grid's placement turns round. */}
              {/* The particulars as a stack of cards, one per group
                  (InfoGroup), with whatever leads them (a lead's duplicates)
                  above; side by side the stack scrolls on its own, ending in
                  6rem of room so its last row scrolls above the assistant's
                  dock. The rows keep 8px of their own on each side for an
                  inline editor's hover fill. */}
              {bare ? null : (
                <section
                  className={`flex min-w-0 flex-col gap-3 @3xl:col-start-2 @3xl:row-span-2 @3xl:row-start-1 @3xl:overflow-y-auto @3xl:pb-24 ${
                    inDrawer ? '@3xl:mr-4' : '@3xl:mr-2 @3xl:pt-4 md:@3xl:mr-3'
                  }`}
                >
                  {left}
                </section>
              )}
              {/* The tabs head the left column: stacked, they stay in view as
                  the page scrolls; side by side, their content scrolls below
                  them. */}
              {/* Side by side only the tab's content scrolls, its scrollbar
                  beside it alone; the tabs stay, and the intro folds away as
                  the content scrolls down (a long intro, unfolded, scrolls
                  within a part of the column of its own). Stacked, the page
                  scrolls and the tabs stick to its top. */}
              <section
                ref={tabColumnRef}
                className='flex min-w-0 flex-col @3xl:col-start-1 @3xl:row-start-2 @3xl:min-h-0 @3xl:overflow-hidden'
              >
                {intro ? (
                  <div
                    // Side by side only; stacked it is drawn under the
                    // header instead, above the particulars.
                    className={`hidden shrink-0 transition-[grid-template-rows,opacity] duration-200 ease-out @3xl:grid ${
                      introAway
                        ? '@3xl:grid-rows-[0fr] @3xl:opacity-0'
                        : 'grid-rows-[1fr]'
                    }`}
                  >
                    <div className='min-h-0 overflow-hidden'>
                      <div
                        ref={introRef}
                        // Its 4px at the top (taken off the header's) keep a
                        // long text's editor's focus ring inside the box,
                        // which clips at its edge.
                        className={`pb-7 @3xl:max-h-[40vh] @3xl:overflow-y-auto @3xl:pt-1 @3xl:[scrollbar-gutter:stable] ${sidePad}`}
                      >
                        {intro}
                      </div>
                    </div>
                  </div>
                ) : null}
                {/* The gap under the tabs is the bar's own, on the page's
                    background, so content scrolling up passes under it
                    rather than meeting the tabs' edge. */}
                {/* Side by side it keeps the room of the content's scrollbar
                    too (none where scrollbars lie over the page), so the
                    tabs' rule ends where the content does. */}
                <div
                  ref={tabBarRef}
                  className={`sticky top-0 z-10 flex shrink-0 flex-wrap items-center bg-background pt-1 pb-4 @3xl:overflow-hidden @3xl:[scrollbar-gutter:stable] @3xl:pt-0 ${sidePad}`}
                >
                  {tabBar}
                </div>
                {/* The tab's content, which alone scrolls side by side; its
                    foot keeps room for the assistant's box over the page,
                    open as well as closed, so the last entry scrolls clear of
                    it, and its scrollbar's room is kept whether or not a tab
                    scrolls, so switching tabs never re-wraps it. The
                    WhatsApp tab, whose messages scroll inside its card,
                    keeps room for the closed box alone. */}
                <div
                  className={`min-w-0 @3xl:min-h-0 @3xl:flex-1 @3xl:overflow-y-auto @3xl:[scrollbar-gutter:stable] @3xl:pb-36 @3xl:has-[[data-slot=record-whatsapp]]:pb-20 ${sidePad}`}
                  onScroll={scrollTab}
                >
                  {right}
                </div>
              </section>
            </div>
          </div>
        </div>
      </div>
      {children}
    </CrmFrame>
  );
}

// The part of a record's heading after a slash ("name / company", "company /
// deal"). The heading flows as text and wraps wherever its line is full.
export function AfterSlash({
  children,
}: {
  children: ReactNode;
}): ReactElement {
  return (
    <>
      <span aria-hidden className='text-xl text-muted-foreground/60'>
        /
      </span>
      {children}
    </>
  );
}

// The way back to the page before, ahead of a record page's heading: back in
// the browser's history past this record's other tabs and the drawers
// opened meanwhile (page-history.ts), so it returns to the page the reader
// came from as it was; opened from a link, with nothing before it in this
// tab, the object's list instead.
function DetailBack({ entity }: { entity: Entity }): ReactElement {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  useNoteHistoryEntry();
  const label = toText(t('navigation.back'));
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            variant='ghost'
            size='icon'
            aria-label={label}
            // Level with the heading's first line, past its own padding:
            // the arrow's middle on the middle of the lowercase letters, as
            // the heading's pencil (inline.tsx), not of the capitals, which
            // reads high.
            className='mt-1.5 -ml-2 shrink-0 text-muted-foreground hover:text-foreground'
            onClick={() => {
              const steps =
                location.key === 'default'
                  ? null
                  : stepsToPageBefore(location.pathname);
              if (steps === null) void navigate(`/${toText(entity)}`);
              else void navigate(steps);
            }}
          />
        }
      >
        <ArrowLeft className='size-4' />
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

// Over a stacked record page (a phone, a narrow window), where the header's
// breadcrumb is gone: what kind of record this is. The drawer has its own
// bar with the kind, so it shows none.
function DetailKind({ entity }: { entity: Entity }): ReactElement | null {
  const { text } = useCrmText();
  if (useRecordDrawer()?.inDrawer) return null;
  return (
    <p className='mb-1 text-sm text-muted-foreground @3xl:hidden'>
      {sentence(text(`entity.${toText(entity)}`))}
    </p>
  );
}

// The line heading a record's tab, as the Mail tab's does: what the tab
// lists on the left, the way to add one (when there is one) on the right.
export function TabHeading({
  scope,
  children,
}: {
  scope: string;
  children?: ReactNode;
}): ReactElement {
  return (
    <div className='flex items-center gap-2'>
      <p className='min-w-0 flex-1 truncate text-xs text-muted-foreground'>
        {scope}
      </p>
      {children}
    </div>
  );
}

// The tabs of a DetailColumns page, marked by a line on the rule under them:
// side by side in the band across both columns, stacked above their content.
// A tab without a count shows none.
export function DetailTabBar({
  tabs,
  active,
  onSelect,
}: {
  tabs: readonly {
    name: string;
    label: string;
    icon: LucideIcon;
    // How many it holds (tasks, attachments), or what counts them (the
    // mail's MailCount); none on the others.
    count?: ReactNode;
  }[];
  active: string;
  onSelect: (name: string) => void;
}): ReactElement {
  const { text } = useCrmText();
  return (
    // Underlined tabs on a thin rule that sets them off from the content
    // below: the open tab in the foreground over a 2px line of it, the
    // others muted until hovered; a count in muted figures where a tab has
    // one. The first tab's text lines up with the heading and the content.
    // One line, scrolling sideways when they do not fit (TabRow); a phone
    // leaves out the icons, which most often makes them fit.
    <TabRow selected={active} tabCount={tabs.length}>
      {tabs.map(({ name, label, icon: Icon, count }) => {
        const selected = name === active;
        return (
          // The record page's own tab strip: counts beside the labels, the line under the current tab, scrolling on
          // a phone (.agents/rules/crm-record-pages.md).
          // ui-component-exception: the record page's tab strip, which the Tabs primitive does not draw
          <button
            key={name}
            type='button'
            role='tab'
            aria-selected={selected}
            onClick={() => onSelect(name)}
            className={tabClass(selected)}
          >
            <Icon className='size-4 max-md:hidden' />
            {text(label)}
            {typeof count === 'number' ? <TabCount value={count} /> : count}
          </button>
        );
      })}
    </TabRow>
  );
}

// A tab's count: plain muted figures after its label.
function TabCount({ value }: { value: number }): ReactElement {
  return (
    <span className='text-xs text-muted-foreground tabular-nums'>{value}</span>
  );
}

// The Mail tab's count: the conversations with the record in the reader's
// own mailboxes, from the same query the tab lists them with, once the
// record has loaded and the reader has a mailbox connected.
export function MailCount({
  target,
  record,
}: {
  target: MailTarget;
  // The record whose tab it is: its conversations in colleagues' mailboxes
  // count too, as the tab lists them (useColleaguesMail).
  record?: { entity: Entity; id: string };
}): ReactElement | null {
  const setup = useMailSetup();
  const { data, fetchStatus } = useRecordMessages(
    target,
    setup.accounts.length > 0,
  );
  const colleagues = useColleaguesMail(record)?.length ?? 0;
  // Nothing to look for (no address, no mailbox) is none: 0, as the other
  // tabs say; while it is being looked up, no number yet.
  if (data) return <TabCount value={data.length + colleagues} />;
  return fetchStatus === 'idle' ? <TabCount value={colleagues} /> : null;
}
