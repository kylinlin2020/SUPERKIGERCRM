import { copyText } from '@nocobase/app-client';
import { linkOf, toText } from './api.js';
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '#components/ui/tooltip';
import { Check, ChevronDown, Copy, PencilLine } from 'lucide-react';
import { Button } from '#components/ui/button';
import { FieldIcon } from './field-icons.js';
import {
  useCrmText,
  useMetadata,
  localDate,
  type Entity,
  type CrmRecord,
} from './api.js';
import { InlineField } from './inline.js';
import { DEFAULT_TIME_ZONE } from '../../../server/providers/crm/zone-time.js';

// The fields where clicking the value opens a link instead of editing it:
// the website and the LinkedIn address. Double-clicking the row (beside the
// link text) or Enter / F2 with focus opens the editor, the same gesture as
// every other field.
export function WebsiteField({
  entity = 'leads',
  field = 'website',
  record,
  editable,
  label,
  onSave,
}: {
  entity?: Entity;
  // The website, the LinkedIn address, or a custom link field's key
  // (custom-fields.tsx), shown as LinkedIn's is: its address without the
  // scheme.
  field?: string;
  record: CrmRecord;
  editable: boolean;
  label: string;
  // Saves it instead of the record's own field (a custom field's value).
  onSave?: (value: unknown) => Promise<void>;
}): ReactElement {
  const { text } = useCrmText();
  const [editing, setEditing] = useState(false);
  const url = toText(record[field]);
  const href = linkOf(url);
  // The site by its domain alone, as a person names it, and a LinkedIn
  // address from its start without the scheme and "www."
  // ("linkedin.com/in/jane-doe"), its name decoded; the whole address on
  // hover.
  const host = (() => {
    try {
      const link = new URL(href ?? '');
      const site = link.host.replace(/^www\./, '');
      if (field === 'website') return site;
      let path = link.pathname.replace(/\/+$/, '');
      try {
        path = decodeURIComponent(path);
      } catch {
        // A malformed escape is shown as written.
      }
      return `${site}${path}`;
    } catch {
      return url;
    }
  })();
  if (editing || !href)
    return (
      <InlineField
        entity={entity}
        record={record}
        field={{ key: field, type: 'url' }}
        onSave={onSave}
        editable={editable}
        label={label}
        hint
        startOpen={editing}
        onClose={() => setEditing(false)}
      />
    );
  return (
    // A particular's row opens its editor on a double-click, F2 or Enter, as every particular does, and holds
    // the link and the edit button itself.
    // ui-component-exception: a particular's row holding its own link and buttons, which a Button cannot contain
    <div
      role={editable ? 'button' : undefined}
      tabIndex={editable ? 0 : undefined}
      aria-label={editable ? label : undefined}
      className={`group/site relative flex items-center rounded-md px-2 py-1.5 ${toText(
        editable
          ? 'cursor-text transition-colors hover:bg-hover focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none'
          : '',
      )}`}
      onDoubleClick={editable ? () => setEditing(true) : undefined}
      onKeyDown={(event) => {
        if (editable && (event.key === 'Enter' || event.key === 'F2')) {
          event.preventDefault();
          setEditing(true);
        }
      }}
    >
      {/* The link is inline, so the rest of the row stays a plain surface a
          double-click can land on without opening the site. */}
      {/* A chip on a grey fill, unlike any other value: the domain in the
          value's own weight, cut with an ellipsis when it must be, and the
          arrow of a link that opens elsewhere. */}
      <a
        // Its padding taken back from the line, so the row is as tall as
        // any other.
        className='-my-0.5 inline-flex min-w-0 items-center gap-1 rounded-md bg-muted px-1.5 py-0.5 text-sm text-foreground transition-colors hover:bg-hover'
        href={href}
        target='_blank'
        rel='noopener noreferrer'
        title={url}
        data-copy={url}
        aria-label={`${toText(label)}: ${toText(text(field === 'linkedin' ? 'openLinkedin' : field === 'website' ? 'openWebsite' : 'openLink'))}`}
        onDoubleClick={(e) => e.stopPropagation()}
      >
        <span className='min-w-0 truncate'>{host}</span>
      </a>
      {/* A long address leaves no row to double-click beside it: the pencil,
          shown on hover over the end of the row (taking no room from the
          address, which fields need), opens the editor in one click; it
          sits left of the copy button the row shows at its right
          (InfoRow), drawn as it is. */}
      {editable && (
        <Button
          variant='ghost'
          size='icon-xs'
          className={`absolute right-8 hidden group-focus-within/site:grid group-hover/site:grid ${ROW_ACTION}`}
          aria-label={`${toText(text('edit'))} ${toText(label)}`}
          onClick={() => setEditing(true)}
          onDoubleClick={(e) => e.stopPropagation()}
        >
          <PencilLine aria-hidden className='size-3.5' />
        </Button>
      )}
    </div>
  );
}

// A group of a record's particulars (the lead's, the task's): a heading
// that folds the group away and opens it again, as Clarify's do (each
// group's fold remembered in the browser, by its heading), then its rows.
export function InfoGroup({
  title,
  children,
}: {
  // None for what leads the page by itself (a task's description), which
  // does not fold.
  title?: string;
  children: ReactNode;
}): ReactElement {
  const storageKey = title ? `nococrm:info-group:${title}` : '';
  const [folded, setFolded] = useState(() => {
    if (!storageKey) return false;
    try {
      return localStorage.getItem(storageKey) === '1';
    } catch {
      return false;
    }
  });
  const toggle = (): void => {
    const next = !folded;
    setFolded(next);
    try {
      if (next) localStorage.setItem(storageKey, '1');
      else localStorage.removeItem(storageKey);
    } catch {
      // A browser that keeps nothing folds for this visit only.
    }
  };
  // A card of its own, white on the page's tint with a faint border and
  // the lightest shadow, set 0.75rem from the group above it.
  return (
    <section
      className={`rounded-xl border border-border bg-card px-2 shadow-xs ${
        folded ? 'py-1.5' : 'py-3'
      }`}
    >
      {title && (
        <h3 className={folded ? '' : 'pb-1.5'}>
          <Button
            variant='ghost'
            aria-expanded={!folded}
            onClick={toggle}
            className='group/fold h-auto w-full justify-start gap-1.5 rounded-md px-2 py-0.5 text-left aria-expanded:bg-transparent'
          >
            <span className='min-w-0 flex-1 truncate'>{title}</span>
            <ChevronDown
              aria-hidden
              className={`size-4 shrink-0 text-muted-foreground transition-transform ${
                folded ? '-rotate-90' : ''
              }`}
            />
          </Button>
        </h3>
      )}
      {folded ? null : <dl>{children}</dl>}
    </section>
  );
}

// A small action a particular's row shows on hover (copy; a website's
// edit): its icon muted on the card's white, with no border, a faint fill
// under the pointer, centred on the row's first line (the value's 1.5 of
// padding and half a line, less half its own 6).
const ROW_ACTION =
  'top-[calc(var(--spacing)*1.5+0.5lh-var(--spacing)*3)] size-6 place-items-center rounded-md bg-card text-muted-foreground transition-colors hover:bg-hover hover:text-foreground';

// A value a button on hover copies as it reads (a particular, a lead's
// original message): not while it is empty (a placeholder or a dash,
// marked data-placeholder) or being edited. One the reader may edit (its
// InlineField marked data-edit-trigger) shows a pencil left of it too,
// opening the editor in one click as a double-click does; a website's row
// draws its own.
export function Copyable({ children }: { children: ReactNode }): ReactElement {
  const { text } = useCrmText();
  const valueRef = useRef<HTMLDivElement>(null);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 1500);
    return () => clearTimeout(timer);
  }, [copied]);
  const copy = (): void => {
    const element = valueRef.current;
    // What the value says to copy (a website's whole address, where it
    // reads as its domain), else it as it reads (innerText keeps its line
    // breaks), else its text.
    const value = (
      element?.querySelector('[data-copy]')?.getAttribute('data-copy') ??
      element?.innerText ??
      element?.textContent ??
      ''
    ).trim();
    if (!value) return;
    void copyText(value)
      .then((copied) => {
        if (copied) setCopied(true);
      })
      .catch(() => undefined);
  };
  // A menu's button opens on a click; an inline value, which a click only
  // selects in, and a pop-up's trigger open on Enter.
  const edit = (): void => {
    const trigger = valueRef.current?.querySelector<HTMLElement>(
      '[data-edit-trigger]',
    );
    if (!trigger) return;
    trigger.focus();
    if (trigger instanceof HTMLButtonElement) trigger.click();
    else
      trigger.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }),
      );
  };
  return (
    <div className='group/row relative min-w-0'>
      <div ref={valueRef}>{children}</div>
      <Button
        variant='ghost'
        size='icon-xs'
        aria-label={toText(text('editValue'))}
        title={toText(text('editValue'))}
        onClick={edit}
        onDoubleClick={(event) => event.stopPropagation()}
        className={`absolute right-8 hidden group-has-[[data-edit-trigger]]/row:group-focus-within/row:grid group-has-[[data-edit-trigger]]/row:group-hover/row:grid group-has-[input]/row:hidden! group-has-[textarea]/row:hidden! ${ROW_ACTION}`}
      >
        <PencilLine aria-hidden className='size-3.5' />
      </Button>
      <Button
        variant='ghost'
        size='icon-xs'
        aria-label={toText(text(copied ? 'copiedValue' : 'copyValue'))}
        title={toText(text(copied ? 'copiedValue' : 'copyValue'))}
        onClick={copy}
        className={`absolute right-1 hidden group-focus-within/row:grid group-hover/row:grid group-has-[[data-placeholder]]/row:hidden! group-has-[input]/row:hidden! group-has-[textarea]/row:hidden! ${ROW_ACTION}`}
      >
        {copied ? (
          <Check aria-hidden className='size-3.5' />
        ) : (
          <Copy aria-hidden className='size-3.5' />
        )}
      </Button>
    </div>
  );
}

// A row of a record's particulars: the field's icon and label, then the
// value (an inline editor, a status, a time), copied from a button on
// hover (Copyable).
// A particular's label on one line: cut where its column ends, and then
// shown whole in a tooltip; a label that fits has none.
function RowLabel({ label }: { label: string }): ReactElement {
  const ref = useRef<HTMLSpanElement>(null);
  const [cut, setCut] = useState(false);
  useLayoutEffect(() => {
    const node = ref.current;
    if (!node) return;
    if (typeof ResizeObserver === 'undefined') return;
    // Observing calls back at once, then whenever the column resizes.
    const observer = new ResizeObserver(() =>
      setCut(node.scrollWidth > node.clientWidth + 1),
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [label]);
  return (
    <Tooltip disabled={!cut}>
      <TooltipTrigger
        render={<span ref={ref} className='min-w-0 truncate leading-snug' />}
      >
        {label}
      </TooltipTrigger>
      <TooltipContent side='top' align='start'>
        {label}
      </TooltipContent>
    </Tooltip>
  );
}

export function InfoRow({
  label,
  field,
  fieldType,
  children,
}: {
  label: string;
  // The field it shows, for its icon (components/crm/field-icons.tsx).
  field: string;
  // A custom field's type, for its icon instead of its key's.
  fieldType?: string;
  children: ReactNode;
}): ReactElement {
  return (
    // The label on one line, cut with an ellipsis where its column ends
    // (whole in a tooltip then), so every row keeps one height.
    <div className='grid grid-cols-[7.5rem_minmax(0,1fr)] items-start gap-2'>
      <dt className='flex min-w-0 items-center gap-1.5 px-2 py-1.5 text-sm text-muted-foreground'>
        <FieldIcon field={field} type={fieldType} />
        <RowLabel label={label} />
      </dt>
      <dd className='min-w-0 text-sm'>
        <Copyable>{children}</Copyable>
      </dd>
    </div>
  );
}

// When the record was created and last changed, read only, closing its
// first group of particulars; the timeline tells what happened in between.
export function RecordTimes({ record }: { record: CrmRecord }): ReactElement {
  const { text, language } = useCrmText();
  const { data: meta } = useMetadata();
  const timeZone = meta?.settings.timeZone ?? DEFAULT_TIME_ZONE;
  return (
    <>
      {(['createdAt', 'updatedAt'] as const).map((key) => (
        <InfoRow key={key} field={key} label={text(`fields.${key}`)}>
          <div className='px-2 py-1.5 text-sm tabular-nums'>
            {localDate(record[key], language, timeZone)}
          </div>
        </InfoRow>
      ))}
    </>
  );
}
