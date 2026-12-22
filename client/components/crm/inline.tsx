import { fieldEditor, inputType } from './field-editor.js';
import { localDay } from './local-day.js';
import { PencilLine } from 'lucide-react';
import { isDemoReadOnlyError } from '#lib/demo-mode';
import {
  LONG_TEXT_LIMIT,
  TEXT_LIMIT,
  lengthLimit,
} from '../../../server/providers/crm/limits.js';
import { LengthHint } from './length-hint.js';
import { useEffect, useRef, useState, type ReactElement } from 'react';
import { Input } from '#components/ui/input';
import { Textarea } from '#components/ui/textarea';
import { Choice } from './choice.js';
import { fieldChoices } from './field-choices.js';
import { LIGHT_FOCUS } from './focus.js';
import { RecordMultiPicker, RecordPicker } from './record-picker.js';
import { CountryChoice, SubdivisionChoice } from './geography.js';
import { Value } from './common.js';
import { FoldingText, LongTextField } from './long-text-field.js';
import {
  arrayValues,
  errorCode,
  inSentence,
  toText,
  useCrmApi,
  useCrmText,
  useMetadata,
  useRefresh,
  type CrmRecord,
  type Entity,
  type Field,
} from './api.js';
import { deferred } from './deferred.js';

const MultiChoice = deferred(
  async () => (await import('./multi-choice.js')).MultiChoice,
);
const InlineDate = deferred(
  async () => (await import('./inline-date.js')).InlineDate,
);
const DateTimeInput = deferred(
  async () => (await import('./datetime-input.js')).DateTimeInput,
);
const TaskTimeField = deferred(
  async () => (await import('./task-time-field.js')).TaskTimeField,
);

// Values that live in a popup list save the moment one is picked; typed values
// save when the field loses focus, which is what "click elsewhere" means here.
const picker = [
  'select',
  'relation',
  'boolean',
  'country',
  'subdivision',
  'multi',
];

// Sizes a textarea to its content where CSS field-sizing is unavailable.
const fitHeight = (element: HTMLTextAreaElement | null): void => {
  if (!element || CSS.supports('field-sizing', 'content')) return;
  element.style.height = 'auto';
  element.style.height = `${String(element.scrollHeight)}px`;
};

export function InlineField({
  entity,
  record,
  field,
  editable: editableRecord,
  lookup = {},
  label,
  choices: choiceOverride,
  onSave,
  size = 'field',
  bare = false,
  plain = false,
  relationFilter,
  startOpen = false,
  onClose,
  placeholder,
  hint = false,
  longText = 'inline',
  named = false,
  emptyLabel,
}: {
  entity: Entity;
  record: CrmRecord;
  field: Field;
  editable: boolean;
  lookup?: Record<string, string>;
  label: string;
  choices?: { value: string; label: string }[];
  // What a related record is searched within (the contacts of one company).
  relationFilter?: Record<string, string | undefined>;
  // Lets a caller save several fields together when one alone would be
  // rejected — a lead going invalid must carry its reason in the same write.
  onSave?: (value: unknown) => Promise<void>;
  // "title" dresses the value as the page heading: same gestures, larger type.
  // A record's heading: `title` over a page, `heading` in a column.
  size?: 'field' | 'title' | 'heading';
  // Passed to Value: an amount shown without its currency sign.
  bare?: boolean;
  // Passed to Value: a status or stage as text rather than a badge.
  plain?: boolean;
  // Shown greyed in place of an empty value the reader may fill (a lead's
  // original message: "Edit the original message…").
  placeholder?: string;
  // An empty value the reader may fill prompts for it by its label, as
  // "Add Website" or, for one picked, "Choose Industry".
  hint?: boolean;
  // Opens straight into its editor (a text-like field another control
  // switched to: the website's pencil), and reports when editing ends.
  startOpen?: boolean;
  onClose?: () => void;
  // A long text in a narrow column (a record's particulars) previews three
  // lines and opens into a pop-up to read and edit (LongTextField); one with
  // room (a lead's original message) previews five and unfolds in place on
  // a click (`fold`, FoldingText), a double-click editing as ever.
  longText?: 'inline' | 'popover' | 'fold';
  // Folded, the text opens with the field's name, as a record's intro under
  // its heading does, where no label stands beside it.
  named?: boolean;
  // A pick's empty choice, where it means something ("Unassigned" for a
  // lead's owner) rather than "Select…".
  emptyLabel?: string;
}): ReactElement {
  const { text, language } = useCrmText();
  const { data: meta } = useMetadata();
  // The owner is changed only by someone who may assign records, as in the
  // record's form (form.tsx): the server refuses anyone else's choice.
  const editable =
    editableRecord && (field.key !== 'ownerId' || Boolean(meta?.assign));
  const api = useCrmApi();
  const refresh = useRefresh();
  const [editing, setEditing] = useState(startOpen);
  const [draft, setDraft] = useState(() =>
    startOpen ? toText(record[field.key]) : '',
  );
  // The draft as last picked, for a popup that saves as it closes in the
  // same event as the pick, before a render brings the state up to date.
  const draftRef = useRef(draft);
  // A multi field edits a list of ids; the chips toggle it, blur saves it.
  const [listDraft, setListDraft] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);
  // A portalled select popup takes focus out of this element, so blur alone
  // cannot tell "moved into the list" from "left the field".
  const popupOpenRef = useRef(false);

  // Editing over, the control that opened it takes the field back.
  const wasEditingRef = useRef(editing);
  useEffect(() => {
    if (wasEditingRef.current && !editing) onClose?.();
    wasEditingRef.current = editing;
  }, [editing, onClose]);
  useEffect(() => {
    if (editing)
      boxRef.current
        ?.querySelector<HTMLInputElement | HTMLTextAreaElement>(
          'input,textarea,button',
        )
        ?.focus();
  }, [editing]);

  // A date is edited as yyyy-mm-dd with no zone, so the stored ISO value is
  // cut down on open; a datetime keeps its ISO instant, which
  // DateTimeInput shows on the 24-hour clock and hands back as ISO.
  const toInputValue = (raw: unknown): string => {
    // SQLite hands booleans back as 1 / 0; the picker speaks "true" / "false".
    if (field.type === 'boolean') return raw ? 'true' : 'false';
    if (field.type !== 'date') return toText(raw);
    const parsed = raw ? new Date(toText(raw)) : undefined;
    if (!parsed || !Number.isFinite(+parsed)) return '';
    return parsed.toISOString().slice(0, 10);
  };

  // A demo refusal ends editing by restoring the record, without reporting a
  // successful save. LongTextField also owns a draft and handles this result.
  const save = async (raw: unknown): Promise<boolean | 'reverted'> => {
    const next =
      field.type === 'boolean'
        ? raw === 'true'
        : field.type === 'number' && raw !== ''
          ? Number(raw)
          : raw === ''
            ? null
            : raw;
    const same = Array.isArray(next)
      ? JSON.stringify(next) ===
        JSON.stringify(arrayValues(record[field.key]).map(toText))
      : field.type === 'boolean'
        ? next === Boolean(record[field.key])
        : // A date by its day: the stored instant (…T09:00:00Z) and the
          // edited yyyy-mm-dd name the same day when nothing was picked.
          field.type === 'date'
          ? toText(next ?? '') === toInputValue(record[field.key])
          : toText(next) === toText(record[field.key]);
    if (same) {
      setEditing(false);
      return true;
    }
    if (field.required && (next === null || next === undefined)) {
      setError(text('requiredField'));
      return false;
    }
    setSaving(true);
    try {
      if (onSave) await onSave(next);
      else {
        await api(`${toText(entity)}/${toText(record.id)}`, 'PATCH', {
          [field.key]: next,
          // A province only means something under its own country.
          ...(field.type === 'country' && 'state' in record
            ? { state: null }
            : {}),
        });
        await refresh();
      }
      setError('');
      setEditing(false);
      return true;
    } catch (cause) {
      if (isDemoReadOnlyError(cause)) {
        draftRef.current = toInputValue(record[field.key]);
        setDraft(draftRef.current);
        setListDraft(arrayValues(record[field.key]).map(toText));
        popupOpenRef.current = false;
        setError('');
        setEditing(false);
        return 'reverted';
      }
      // A reason this field has no words for still says the save failed.
      setError(
        text(`errors.${errorCode(cause).code}`, {
          defaultValue: text('errors.serverError'),
        }),
      );
      return false;
    } finally {
      setSaving(false);
    }
  };

  const titled = size !== 'field';
  // Spelled whole, as Tailwind finds its classes in the source.
  const titleSize = size === 'heading' ? 'text-xl' : 'text-2xl';
  const titleType =
    size === 'heading'
      ? 'font-heading text-xl font-semibold tracking-tight md:text-xl'
      : 'font-heading text-2xl font-semibold tracking-tight md:text-2xl';
  const readText = titled ? titleType : 'text-sm';
  if (longText === 'popover' && field.type === 'textarea' && !titled)
    return (
      <LongTextField
        value={toText(record[field.key])}
        label={label}
        editable={editable}
        placeholder={
          placeholder ??
          toText(text('emptyFill', { field: inSentence(label, language) }))
        }
        error={error}
        onSave={save}
      />
    );
  // A title's parts (a lead's name and company, a company and its deal)
  // flow as text, one run of words wrapping wherever the line is full, so
  // a title breaks inside a name rather than only between its parts. Its
  // padding and hover shading are drawn on each line it spans.
  if (!editable && titled)
    return (
      <span className={`box-decoration-clone px-2 py-1.5 ${readText}`}>
        <Value
          record={record}
          field={field}
          lookup={lookup}
          bare={bare}
          plain={plain}
        />
      </span>
    );
  const folding =
    longText === 'fold' &&
    field.type === 'textarea' &&
    !isBlank(record[field.key]);
  if (!editable)
    return (
      <div className={`px-2 py-1.5 ${readText}`}>
        {folding ? (
          <FoldingText
            value={toText(record[field.key])}
            lead={named ? toText(text('fieldLead', { label })) : undefined}
          />
        ) : (
          <Value
            record={record}
            field={field}
            lookup={lookup}
            bare={bare}
            plain={plain}
            wrap
          />
        )}
      </div>
    );

  const startEditing = (): void => {
    // A task's time and a date open with their calendar showing.
    if ((entity === 'tasks' && field.key === 'dueAt') || field.type === 'date')
      popupOpenRef.current = true;
    draftRef.current = toInputValue(record[field.key]);
    setDraft(draftRef.current);
    setListDraft(arrayValues(record[field.key]).map(toText));
    setEditing(true);
  };

  // A title's part is inline text (see above); any other value a block.
  const Tag = titled ? 'span' : 'div';
  const triggerView = () => {
    const trigger = (
      // Not a <button>: a single click has to leave the text selectable so a
      // value can be read and copied without ever entering edit mode. Editing is
      // a deliberate gesture — double-click, or Enter / F2 with focus. No
      // pencil: an icon at the end of the line ate the space long values need,
      // and hover shading already says the field is editable.
      <Tag
        role='button'
        tabIndex={0}
        aria-label={label}
        // What a row's pencil on hover opens (Copyable in crm-detail.tsx).
        data-edit-trigger=''
        // A title's ground, cloned on each line it wraps to, keeps within its
        // line: taller, the second line's ground lay over the first line's
        // words. A block's padding is its own.
        className={`${titled ? 'box-decoration-clone py-px' : 'w-full py-1.5'} cursor-text rounded-md px-2 text-left transition-colors select-text hover:bg-hover focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none ${readText}`}
        onDoubleClick={() => {
          // The double-click also selected the word under it; left alone, that
          // selection lands on the new value once the editor closes, so a
          // saved status reads as highlighted text.
          window.getSelection()?.removeAllRanges();
          startEditing();
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === 'F2') {
            event.preventDefault();
            startEditing();
          }
        }}
      >
        {(placeholder ?? hint) && editable && isBlank(record[field.key]) ? (
          <span data-placeholder className='text-muted-foreground'>
            {placeholder ??
              toText(
                text(PICKED.has(field.type) ? 'emptyChoose' : 'emptyFill', {
                  field: inSentence(label, language),
                }),
              )}
          </span>
        ) : folding ? (
          <FoldingText
            value={toText(record[field.key])}
            lead={named ? toText(text('fieldLead', { label })) : undefined}
          />
        ) : (
          <Value
            record={record}
            field={field}
            lookup={lookup}
            bare={bare}
            plain={plain}
            wrap={!titled}
          />
        )}
        {error ? (
          <span className='mt-1 block text-xs text-destructive'>{error}</span>
        ) : null}
      </Tag>
    );
    if (!titled) return trigger;
    // A title's part shows a pencil after its words on hover or focus, as
    // a record's particulars do on theirs: the words alone did not say the
    // heading can be changed. Shown only then, so the parts of a heading
    // ("name / company") keep their spacing.
    // The pencil's middle on the middle of the title's lowercase letters
    // (`align-middle`: the baseline plus half the x-height), measured in the
    // title's own type: the heading around it may be smaller (a lead's is
    // the body's), which put it a pixel low there.
    return (
      <span className={`group/title ${titleSize}`}>
        {trigger}
        <button
          type='button'
          tabIndex={-1}
          aria-label={toText(text('editValue'))}
          title={toText(text('editValue'))}
          onClick={startEditing}
          className='ml-0.5 hidden size-6 place-items-center rounded-md align-middle text-muted-foreground transition-colors group-focus-within/title:inline-grid group-hover/title:inline-grid hover:bg-hover hover:text-foreground'
        >
          <PencilLine aria-hidden className='size-3.5' />
        </button>
      </span>
    );
  };
  if (!editing) return triggerView();

  const choices = choiceOverride ?? fieldChoices(entity, field, meta, text);
  const editor = fieldEditor(entity, field);
  const control = (): ReactElement => {
    if (editor.kind === 'records')
      return (
        // Records are searched for, a page at a time, never listed whole.
        <RecordMultiPicker
          entity={editor.target}
          label={label}
          value={listDraft}
          names={lookup}
          filter={relationFilter}
          disabled={saving}
          onOpenChange={(open) => {
            popupOpenRef.current = open;
            if (!open) void save(listDraft);
          }}
          onChange={setListDraft}
        />
      );
    if (editor.kind === 'record')
      return (
        <RecordPicker
          entity={editor.target}
          label={label}
          value={draft}
          titles={lookup}
          filter={relationFilter}
          onOpenChange={(open) => {
            popupOpenRef.current = open;
            if (!open) setEditing(false);
          }}
          onChange={(v) => {
            setDraft(v);
            void save(v);
          }}
        />
      );
    if (editor.kind === 'multi')
      return (
        // Picks accumulate while the list is open; closing it saves the set.
        <MultiChoice
          label={label}
          value={listDraft}
          choices={choices}
          disabled={saving}
          onOpenChange={(open) => {
            popupOpenRef.current = open;
            if (!open) void save(listDraft);
          }}
          onChange={setListDraft}
        />
      );
    if (editor.kind === 'country')
      return (
        <CountryChoice
          label={label}
          value={draft}
          onOpenChange={(open) => {
            popupOpenRef.current = open;
            if (!open) setEditing(false);
          }}
          codes={field.options ?? []}
          onChange={(v) => {
            setDraft(v);
            void save(v);
          }}
        />
      );
    if (editor.kind === 'subdivision')
      return (
        <SubdivisionChoice
          label={label}
          value={draft}
          onOpenChange={(open) => {
            popupOpenRef.current = open;
            if (!open) setEditing(false);
          }}
          country={toText(record.country)}
          onChange={(v) => {
            setDraft(v);
            void save(v);
          }}
        />
      );
    if (editor.kind === 'choice' || editor.kind === 'boolean')
      return (
        <Choice
          below
          compact={field.key === 'currency'}
          label={label}
          value={draft}
          onOpenChange={(open) => {
            popupOpenRef.current = open;
            if (!open) setEditing(false);
          }}
          choices={choices}
          emptyLabel={emptyLabel}
          onChange={(v) => {
            setDraft(v);
            void save(v);
          }}
        />
      );
    if (editor.kind === 'textarea')
      return (
        <>
          <Textarea
            aria-label={label}
            rows={4}
            maxLength={LONG_TEXT_LIMIT}
            value={draft}
            disabled={saving}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                // Leaving the field only: not the drawer or dialog around it.
                event.stopPropagation();
                setEditing(false);
              }
            }}
          />
          <LengthHint length={draft.length} language={language} />
        </>
      );
    if (titled && editor.kind === 'text')
      return (
        // A title is one line of text that may be long: a textarea sized to
        // its content (field-sizing, with a height fallback for browsers
        // without it) widens with it and then wraps, while Enter still saves
        // and a pasted line break becomes a space.
        <Textarea
          aria-label={label}
          rows={1}
          maxLength={TEXT_LIMIT}
          // The title's own box: its padding (in the theme's spacing; 1px
          // above and below, `py-px` on the text) less the 1px border, and
          // its line height, so opening the editor moves no text and keeps
          // it level with the Back button beside it.
          className={`min-h-0 w-auto max-w-full min-w-24 resize-none overflow-hidden rounded-md px-[calc(--spacing(2)-1px)] py-0 ${titleType}`}
          value={draft}
          disabled={saving}
          ref={fitHeight}
          onChange={(event) => {
            setDraft(event.target.value.replace(/\s*\n\s*/g, ' '));
            fitHeight(event.target);
          }}
          onKeyDown={(event) => {
            // Enter while an input method composes picks a candidate, not
            // the value: it is not a save.
            if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
              event.preventDefault();
              void save(draft);
            }
            if (event.key === 'Escape') {
              event.stopPropagation();
              setEditing(false);
            }
          }}
        />
      );
    if (editor.kind === 'taskTime')
      return (
        // A task's time: a day, and a time of day or none (a day alone), as
        // the new task's form picks it; saved when its calendar closes.
        <TaskTimeField
          defaultOpen
          value={{ dueAt: draft || null }}
          onChange={(time) => {
            draftRef.current = time.dueAt ?? '';
            setDraft(draftRef.current);
          }}
          onOpenChange={(open) => {
            popupOpenRef.current = open;
            if (!open) void save(draftRef.current);
          }}
        />
      );
    if (editor.kind === 'date')
      return (
        // A day, picked from a calendar as a task's time and a record form's
        // date are (DatePicker), not a native date input; saved when the
        // calendar closes, the latest pick read from the ref, since the pick
        // and the close come in one event.
        <InlineDate
          defaultOpen
          aria-label={label}
          className='w-full'
          disabled={saving}
          value={localDay(draft)}
          language={language}
          placeholder={toText(text('taskTime.pickDate'))}
          onPick={(day) => {
            draftRef.current = day;
            setDraft(draftRef.current);
          }}
          // A date the record may leave empty is cleared under the calendar,
          // saved as the calendar closes, as a pick is.
          onClear={
            field.required
              ? undefined
              : () => {
                  draftRef.current = '';
                  setDraft('');
                }
          }
          clearLabel={toText(text('clearDate'))}
          onOpenChange={(open) => {
            popupOpenRef.current = open;
            if (!open) void save(draftRef.current);
          }}
        />
      );
    if (editor.kind === 'datetime')
      return (
        <DateTimeInput
          label={label}
          value={draft}
          disabled={saving}
          onChange={(v) => {
            draftRef.current = v ?? '';
            setDraft(draftRef.current);
          }}
          onOpenChange={(open) => {
            popupOpenRef.current = open;
            // Like the other popup pickers, closing the popup is done: what
            // was picked saves, and nothing picked returns to the read view.
            // The latest pick, not the value this render closed over: the
            // pick and the close come in one event.
            if (!open) void save(draftRef.current);
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.nativeEvent.isComposing)
              void save(draft);
            if (event.key === 'Escape') {
              event.stopPropagation();
              setEditing(false);
            }
          }}
        />
      );
    return (
      <Input
        aria-label={label}
        className={
          titled
            ? 'h-auto min-w-64 py-1 font-heading text-2xl font-semibold tracking-tight md:text-2xl'
            : undefined
        }
        type={inputType(field)}
        value={draft}
        maxLength={lengthLimit(field.type)}
        disabled={saving}
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && !event.nativeEvent.isComposing)
            void save(draft);
          if (event.key === 'Escape') {
            event.stopPropagation();
            setEditing(false);
          }
        }}
      />
    );
  };
  return (
    <div
      ref={boxRef}
      // A title's editor is as wide as its text, like the title it replaces,
      // and wraps only once it reaches the edge of the heading.
      // No ring of its own: the control inside shows the focus, as lightly
      // as the comment box does (the primitives' focus ring is meant for a
      // form, and doubled with a ring here it outweighed the value).
      className={`rounded-md ${LIGHT_FOCUS} ${titled ? 'min-w-0 max-w-full' : ''}`}
      // Saving on blur is the whole point, but focus moving between the parts of
      // one control (a select and its popup) must not count as leaving.
      onBlur={(event) => {
        if (saving || event.currentTarget.contains(event.relatedTarget)) return;
        // The date and time popups hold focus while open and save on close.
        if (
          (field.type === 'datetime' || field.type === 'date') &&
          popupOpenRef.current
        )
          return;
        // Nothing to save for a list: the value only changes by picking one, so
        // leaving without a pick simply returns to the read view.
        if (picker.includes(field.type)) {
          if (!popupOpenRef.current) setEditing(false);
          return;
        }
        void save(field.type === 'multi' ? listDraft : draft);
      }}
    >
      {control()}
      {/* One line of typed text: its count once it nears the limit. */}
      {!picker.includes(field.type) &&
        !['textarea', 'number', 'date', 'datetime', 'boolean'].includes(
          field.type,
        ) && (
          <div className='px-2'>
            <LengthHint
              length={draft.length}
              language={language}
              max={TEXT_LIMIT}
            />
          </div>
        )}
      {error ? <p className='px-2 text-xs text-destructive'>{error}</p> : null}
    </div>
  );
}

// Nothing to show: no value, an empty text or an empty list.
function isBlank(value: unknown): boolean {
  return (
    value === null ||
    value === undefined ||
    (typeof value === 'string' && value.trim() === '') ||
    (Array.isArray(value) && value.length === 0)
  );
}

// Fields whose value is picked rather than typed: their empty prompt says
// choose, the others add.
const PICKED = new Set<Field['type']>([
  'date',
  'datetime',
  'select',
  'boolean',
  'relation',
  'multi',
  'country',
  'subdivision',
  'contacts',
  'files',
]);
