import type { Metadata } from './api.js';
import { fieldEditor, inputType } from './field-editor.js';
import { InlineDate } from './inline-date.js';
import { localDay } from './local-day.js';
import { Choice } from './choice.js';
import {
  LONG_TEXT_LIMIT,
  lengthLimit,
} from '../../../server/providers/crm/limits.js';
import { LengthHint } from './length-hint.js';
import { DateTimeInput } from './datetime-input.js';
import { RecordMultiPicker, RecordPicker } from './record-picker.js';
import { FileDropZone } from './attachments.js';
import { CommentFiles } from './comment-files.js';
import { ConfirmDialog } from './confirm-dialog.js';
import { editsAll, errorCode, fieldLabelKey, toText } from './api.js';
import {
  customChoices,
  customFieldAsField,
  customFieldsOf,
} from './custom-field-values.js';
import { fieldChoices } from './field-choices.js';
import { useKeyboardFit } from './keyboard-fit.js';
import { scrollWithinView } from './scroll-within-view.js';
import {
  DiscardQuestion,
  DiscardScope,
  FORM_SUBMIT_EVENT,
} from '../discard-guard.js';
import { CountryChoice, SubdivisionChoice } from './geography.js';
import {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactElement,
  type ReactNode,
} from 'react';
import { StatusBadge } from '#components/status-badge';
import { ChevronDown, ChevronUp, Paperclip, User } from 'lucide-react';
import { TaskSearchChip } from './task-quick.js';
import { ApprovalChips } from './approval-quick.js';
import { TaskLinkChips } from './task-links.js';
import { TaskTimeField } from './task-time-field.js';
import { Button } from '#components/ui/button';
import { Input } from '#components/ui/input';
import { Textarea } from '#components/ui/textarea';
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
  arrayValues,
  writableField,
  type Entity,
  type CrmRecord,
  type Data,
  type Field,
} from './api.js';
import { ErrorNotice, Loading } from './common.js';
import { FollowUpOption } from './follow-up-option.js';
import { LIGHT_FOCUS } from './focus.js';
import { MultiChoice } from './multi-choice.js';
import { ContactRows } from './contact-rows.js';
export { MultiChoice } from './multi-choice.js';

export { Choice };

// A new lead's fields that wait behind "More": the person's LinkedIn, the
// company's particulars and attachments, usually filled later or by research.
// Where a More group's button stands among a form's fields.
const MORE_PREFIX = 'more:';

// A new lead's less-needed fields, in two groups under More: the
// company's and the contact's (each with its custom fields).
const LEAD_MORE_CONTACT = ['linkedin'];
const LEAD_MORE_COMPANY = [
  'employees',
  'currency',
  'annualRevenue',
  'industry',
  'website',
  'country',
  'state',
  'city',
  'address',
  'companyDescription',
];

// The message under a field, named by its input through aria-describedby.
const problemId = (key: string): string => `crm-field-${key}-problem`;

// The server's own test of an address (service.ts), so the form says so
// under the field before a round trip ends in the same refusal.
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Tells the DiscardScope around a form that its save runs or has ended, as
// FeedbackForm does; a form already gone has no one left to tell.
function announce(form: HTMLFormElement, phase: 'start' | 'end'): void {
  if (form.isConnected)
    form.dispatchEvent(
      new CustomEvent(FORM_SUBMIT_EVENT, { bubbles: true, detail: { phase } }),
    );
}

// What shows a field: its own input, or the first control in its block (a
// picker's trigger, a chip).
function fieldControl(root: ParentNode, key: string): HTMLElement | null {
  const own = root.querySelector<HTMLElement>(`#crm-field-${key}`);
  if (own && own.matches('input, textarea, button, [role="combobox"]'))
    return own;
  return (
    root
      .querySelector(`[data-field="${key}"]`)
      ?.querySelector<HTMLElement>(
        'input:not([type="hidden"]):not([disabled]), textarea:not([disabled]), button:not([disabled]), [role="combobox"]',
      ) ?? own
  );
}

const empty = (value: unknown): boolean =>
  value === undefined ||
  value === null ||
  (typeof value === 'string' && value.trim() === '') ||
  (Array.isArray(value) && value.length === 0);

// The same values as far as the user can tell: an emptied field is as
// unfilled as one never touched.
function sameValues(a: Data, b: Data): boolean {
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].every(
    (key) =>
      (empty(a[key]) && empty(b[key])) ||
      JSON.stringify(a[key]) === JSON.stringify(b[key]),
  );
}

export function RecordForm({
  entity,
  initial = {},
  id,
  onClose,
  onSaved,
  saveLabel,
  onSubmit,
  andThen,
  titles,
  review,
  notice,
  tabs,
  changed,
  embedded,
}: {
  entity: Entity;
  initial?: Data;
  id?: string;
  onClose: () => void;
  onSaved?: (record: CrmRecord) => void;
  saveLabel?: string;
  onSubmit?: (input: Data) => Promise<void>;
  // A second submit button: save, then run this on the saved record (an
  // approval's "save and submit"). If the follow-up fails the dialog stays
  // open on the now-existing record, so a retry updates it rather than
  // creating it again.
  andThen?: { label: string; run: (record: CrmRecord) => Promise<void> };
  // Names the opening page already resolved, so preset relations show at once.
  titles?: Record<string, string>;
  // Fields the AI filled but was unsure of (lead capture): marked for a check.
  review?: readonly string[];
  // Shown above the fields: what filled the form and what it may repeat.
  // Given as a function, it is told which required fields are still empty.
  notice?: ReactNode | ((unfilled: readonly string[]) => ReactNode);
  // Under the title: the switch back to entering the lead with the AI.
  // Given as a function, it is handed `leave`: a switch away from the form
  // runs through it, so unsaved input is asked about first.
  tabs?: ReactNode | ((leave: (then: () => void) => void) => ReactNode);
  // Fields the AI's last adjustment changed (lead capture): marked so.
  changed?: readonly string[];
  // Rendered inside another dialog: fields only, each change reported.
  embedded?: { onChange: (input: Data) => void };
}): ReactElement {
  const { data: meta } = useMetadata();
  const api = useCrmApi();
  const refresh = useRefresh();
  const { text, language } = useCrmText();
  // The administrator's own fields (custom-fields.tsx), edited under their
  // keys beside the CRM's fields and sent together as `customFields`.
  const custom = customFieldsOf(meta, entity);
  const customByKey = new Map(custom.map((f) => [f.key, f]));
  // A field's name: the CRM's translation, or a custom field's own label.
  const labelOf = (key: string): string =>
    customByKey.get(key)?.label ?? toText(text(fieldLabelKey(entity, key)));
  const [error, setError] = useState<unknown>();
  // What is wrong with a field, said under it in the interface language
  // (guideline V1): a required field left empty, an address that is not
  // one, or what the server refused about it. The inputs carry no native
  // `required`, and the form is `noValidate`, so no browser bubble shows.
  const [problems, setProblems] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  // A new lead's follow-up by the AI, at once unless unticked.
  const [followUp, setFollowUp] = useState(true);
  // The bare names of records picked in this form, for the deal name a new
  // opportunity takes from its company.
  const pickedNamesRef = useRef<Record<string, string>>({});
  // The record once created here, so a retry after a failed follow-up
  // updates it instead of creating a second one.
  const [createdId, setCreatedId] = useState<string>();
  // Which submit button fired: read inside the submit handler, so a ref
  // rather than state that would not have settled yet.
  const thenRef = useRef(false);
  const recordId = id ?? createdId;
  // No default for source: it is required, and a silent "other" would let
  // it pass unchosen and pollute the source statistics.
  const [input, setInput] = useState<Data>(() => ({
    // The current user, when they sell; an administrator picks an owner.
    ownerId: meta?.users.some(
      (u) =>
        u.id === meta.userId &&
        u.roles.some((r) =>
          ['sales-representative', 'sales-manager'].includes(r),
        ),
    )
      ? meta.userId
      : undefined,
    ...(entity === 'leads'
      ? { status: 'new' }
      : entity === 'companies'
        ? { status: 'prospect', currency: meta?.settings.currency ?? 'USD' }
        : entity === 'contacts'
          ? { gender: 'unknown' }
          : entity === 'opportunities'
            ? {
                stage: 'contact',
                currency: meta?.settings.currency ?? 'USD',
              }
            : entity === 'tasks'
              ? // A task needs only what to do; when it is due, who takes
                // part and what it concerns are added when they matter.
                { status: 'open' }
              : entity === 'salesDocuments'
                ? // A document starts a quotation draft in the company's
                  // currency; its number comes on save.
                  {
                    kind: 'quotation',
                    status: 'draft',
                    currency: meta?.settings.currency ?? 'USD',
                  }
                : entity === 'payments'
                  ? // A receipt starts in the company's currency; from a
                    // document's page it starts in that document's.
                    { currency: meta?.settings.currency ?? 'USD' }
                  : {}),
    ...initial,
    // A record's custom values, one under each field's key.
    ...(initial.customFields && typeof initial.customFields === 'object'
      ? (initial.customFields as Data)
      : {}),
  }));
  // Several fields at once (a chip's picks), each change answering what was
  // said about that field.
  const setMany = (changes: Data): void => {
    setProblems((current) =>
      Object.fromEntries(
        Object.entries(current).filter(([key]) => !(key in changes)),
      ),
    );
    setInput((current) => ({ ...current, ...changes }));
  };
  const set = (key: string, value: unknown): void => {
    // Changing a field answers what was said about it.
    setProblems((current) => {
      if (!(key in current)) return current;
      const { [key]: _answered, ...rest } = current;
      return rest;
    });
    setInput((current) => ({
      ...current,
      [key]: value,
      ...(key === 'companyId'
        ? {
            contacts: [],
            opportunityId: null,
            ...(entity === 'opportunities' && !id && !current.name && value
              ? {
                  name: text('opportunityName', {
                    name: pickedNamesRef.current[toText(value)] ?? '',
                  }),
                }
              : {}),
          }
        : {}),
    }));
  };
  // The embedding page keeps the values: every change is reported to it,
  // through whichever callback the page passed last.
  const report = useEffectEvent((next: Data) => embedded?.onChange(next));
  useEffect(() => {
    report(input);
  }, [input]);
  const formFields = () => {
    const definitions = meta?.definitions[entity];
    const writable = meta?.permissions[entity][id ? 'update' : 'create'];
    const listed =
      definitions?.fields.filter(
        (f) =>
          // A field the server fills in (readOnly) or keeps (serverOwned)
          // is never asked for: a document's number, received amount and
          // payment status, a payment's receipt. A detail page still shows
          // their values.
          writableField(f) &&
          // An approval's applicant is whoever raises it; the server sets it.
          !(entity === 'approvals' && f.key === 'ownerId') &&
          // A new lead is always new: its status moves with the work (its first
          // task makes it working), so creating one does not ask for it.
          !(entity === 'leads' && !id && f.key === 'status') &&
          !(
            entity === 'tasks' &&
            !id &&
            initial.leadId &&
            ['companyId', 'opportunityId'].includes(f.key)
          ) &&
          !(
            entity === 'tasks' &&
            !id &&
            initial.companyId &&
            f.key === 'leadId'
          ) &&
          // A reason field exists only for the status it explains; hidden
          // otherwise, so a new record's form does not open with it.
          !(f.key === 'invalidReason' && input.status !== 'invalid') &&
          !(f.key === 'churnReason' && input.status !== 'churned') &&
          !(f.key === 'lostReason' && input.stage !== 'lost') &&
          !(
            ['pauseReason', 'resumeAt'].includes(f.key) &&
            input.stage !== 'paused'
          ) &&
          // A document's lines, its totals and its exchange rate are the
          // server's: the lines are edited on its page, and the amounts
          // recomputed from them on every save (sales-documents.ts).
          !(
            entity === 'salesDocuments' &&
            ['items', 'subtotal', 'total', 'exchangeRate'].includes(f.key)
          ) &&
          // A result is what came of it; an open task has none yet, and a
          // new task is open.
          !(
            entity === 'tasks' &&
            f.key === 'result' &&
            input.status === 'open'
          ) &&
          !(entity === 'tasks' && !id && f.key === 'status') &&
          writable &&
          (writable.fields === '*' || writable.fields.includes(f.key)),
      ) ?? [];
    // A new lead from someone who may assign records may go straight to the
    // lead pool: its owner is optional, the empty choice reads "Unassigned",
    // and the server keeps it ownerless (lead-pool.ts). An edit keeps the
    // owner required: giving a lead back asks why, through "Release to pool".
    const ownerOptional = entity === 'leads' && !id && Boolean(meta?.assign);
    const own = ownerOptional
      ? listed.map((f) => (f.key === 'ownerId' ? { ...f, required: false } : f))
      : listed;
    // A task's description says what its title means, so it comes right under
    // the title.
    // The custom fields last, where the reader may write them.
    const customFields =
      writable &&
      (writable.fields === '*' || writable.fields.includes('customFields'))
        ? custom.map(customFieldAsField)
        : [];
    const fields =
      entity === 'tasks'
        ? [
            ...own.filter((f) => f.key === 'name'),
            ...own.filter((f) => f.key === 'description'),
            ...own.filter((f) => f.key !== 'name' && f.key !== 'description'),
          ]
        : [...own, ...customFields];
    return { fields, ownerOptional };
  };
  const { fields, ownerOptional } = formFields();
  // A form the AI filled (review given) highlights the required fields it
  // could not fill, until they are filled.
  // A new lead opens with the fields a salesperson fills first; the rest
  // wait behind "More" unless they already hold a value (the AI filled
  // them, or the user did), or the AI marked or changed them.
  // The More groups opened (a new lead's: 'company', 'contact').
  const [openMore, setOpenMore] = useState<string[]>([]);
  // A new task opens quick, laid out like Clarify's task dialog: a title and
  // a description over chips (task-quick.tsx); so does a new approval, its
  // chips the topic, the deal and the approver (approval-quick.tsx).
  // Editing keeps the whole form.
  const quick =
    (entity === 'tasks' || entity === 'approvals') &&
    !id &&
    !embedded &&
    !onSubmit;
  // The quick form's description grows with what is written, and the dialog
  // with it, up to half the screen; past that it scrolls.
  const descriptionRef = useRef<HTMLTextAreaElement>(null);
  const descriptionText = toText(input.description ?? '');
  useLayoutEffect(() => {
    const box = descriptionRef.current;
    if (!box) return;
    const limit = Math.round(window.innerHeight / 2);
    box.style.height = 'auto';
    box.style.height = `${String(Math.min(box.scrollHeight, limit))}px`;
    // A scrollbar only once it has stopped growing.
    box.style.overflowY = box.scrollHeight > limit ? 'auto' : 'hidden';
  }, [descriptionText]);
  // The names of records picked here, for the chips' labels.
  const [pickedNames, setPickedNames] = useState<Record<string, string>>({});
  // Files dropped or pasted into a new task's description, or picked with
  // its paperclip, go up as the task's attachments.
  const fileInputRef = useRef<HTMLInputElement>(null);
  // Files held over the dialog: the whole of it takes them, and says so.
  const [dropping, setDropping] = useState(false);
  // A file taken off the form: at once on a record not yet saved; on a
  // saved one, confirmed first, as on its Attachments tab.
  const [removing, setRemoving] = useState<{ key: string; id: string }>();
  const dropFile = (key: string, fileId: string): void =>
    set(
      key,
      arrayValues(input[key]).filter((value) => toText(value) !== fileId),
    );
  const removeFile = (key: string, fileId: string): void => {
    if (id) setRemoving({ key, id: fileId });
    else dropFile(key, fileId);
  };
  const removeConfirm = removing ? (
    <ConfirmDialog
      title={toText(text('removeFileTitle'))}
      description={text('removeFileHint')}
      busy={false}
      confirmLabel={toText(text('remove'))}
      onCancel={() => setRemoving(undefined)}
      onConfirm={() => {
        dropFile(removing.key, removing.id);
        setRemoving(undefined);
      }}
    />
  ) : null;
  const uploadFiles = (picked: File[]): void => {
    if (!picked.length || busy) return;
    void (async () => {
      setBusy(true);
      setError(undefined);
      const body = new FormData();
      picked.forEach((file) => body.append('file', file));
      try {
        const result = await api<{ data: { id: string }[] }>(
          `attachments/upload?entity=${toText(entity)}`,
          'POST',
          body,
        );
        const ids = result.data.map((uploaded) => toText(uploaded.id));
        setInput((current) => ({
          ...current,
          attachments: [
            ...arrayValues(current.attachments).map(toText),
            ...ids,
          ],
        }));
      } catch (cause) {
        setError(cause);
      } finally {
        setBusy(false);
      }
    })();
  };

  // oxlint-disable-next-line react/hook-use-state -- Keep the initial value for this mount.
  const [filledAtOpen] = useState(
    () =>
      new Set(
        Object.keys(initial).filter(
          (key) =>
            initial[key] !== undefined &&
            initial[key] !== null &&
            initial[key] !== '' &&
            !(Array.isArray(initial[key]) && !initial[key].length),
        ),
      ),
  );
  // A new lead's form starts short: its less-needed fields, and the
  // contact's and company's custom ones, wait in two More groups.
  const moreGroups: { key: string; keys: string[] }[] =
    entity === 'leads' && !id
      ? [
          {
            key: 'company',
            keys: [
              ...LEAD_MORE_COMPANY,
              ...customFieldsOf(meta, entity, { from: 'companies' }).map(
                (f) => f.key,
              ),
            ],
          },
          {
            key: 'contact',
            keys: [
              ...LEAD_MORE_CONTACT,
              ...customFieldsOf(meta, entity, { from: 'contacts' }).map(
                (f) => f.key,
              ),
            ],
          },
        ]
      : [];
  const groupOf = (f: Field) => moreGroups.find((g) => g.keys.includes(f.key));
  // The fields a group holds, open or not, listed after its button: never
  // a required one, nor one the form opened with or the AI filled.
  const behindMore = (f: Field): boolean =>
    Boolean(groupOf(f)) &&
    !f.required &&
    !filledAtOpen.has(f.key) &&
    !review?.includes(f.key) &&
    !changed?.includes(f.key);
  // Hidden while its group is closed, unless something was typed into it.
  const tucked = (f: Field): boolean =>
    behindMore(f) &&
    !openMore.includes(groupOf(f)?.key ?? '') &&
    (input[f.key] === undefined ||
      input[f.key] === null ||
      input[f.key] === '' ||
      (Array.isArray(input[f.key]) && !(input[f.key] as unknown[]).length));
  const unfilled = review
    ? fields
        .filter(
          (f) =>
            f.required &&
            (input[f.key] === undefined ||
              input[f.key] === null ||
              input[f.key] === ''),
        )
        .map((f) => f.key)
    : [];
  const names = titles ?? {};
  const choices = (field: Field): { value: string; label: string }[] => {
    const own = customByKey.get(field.key);
    return own ? customChoices(own) : fieldChoices(entity, field, meta, text);
  };
  const fieldInput = (field: Field): ReactElement => {
    const editor = fieldEditor(entity, field);
    const value = input[field.key];
    const label = labelOf(toText(field.key));
    const common = {
      id: `crm-field-${toText(field.key)}`,
      'aria-label': label,
    };
    const marked = {
      'aria-invalid': problems[field.key] ? true : undefined,
      'aria-describedby': problems[field.key]
        ? problemId(field.key)
        : undefined,
    };
    // A yes / no is picked as any other choice, its label above it, so it
    // lines up with the fields beside it. A new record's starts unpicked:
    // a required one (a contact's employment) must be picked, and one left
    // unpicked is not sent (a contact is then not the primary one).
    if (field.type === 'boolean')
      return (
        <Choice
          label={label}
          value={value === true ? 'true' : value === false ? 'false' : ''}
          onChange={(v) => set(field.key, v === '' ? undefined : v === 'true')}
          choices={[
            { value: 'true', label: toText(text('yes')) },
            { value: 'false', label: toText(text('no')) },
          ]}
        />
      );
    if (field.type === 'country')
      return (
        <CountryChoice
          label={label}
          value={toText(value ?? '')}
          codes={field.options ?? []}
          onChange={(v) => {
            set(field.key, v || null);
            // A subdivision only means something under its own country.
            set('state', null);
          }}
        />
      );
    if (field.type === 'subdivision')
      return (
        <SubdivisionChoice
          label={label}
          value={toText(value ?? '')}
          country={toText(input.country ?? '')}
          onChange={(v) => set(field.key, v || null)}
        />
      );
    const recordPicker = (target: Entity) => {
      return (
        <RecordPicker
          entity={target}
          label={label}
          value={toText(value ?? '')}
          titles={titles}
          filter={{
            ...(['contacts', 'opportunities'].includes(target) &&
            input.companyId
              ? { companyId: toText(input.companyId) }
              : {}),
            // An approval is raised for a deal its applicant may edit, which
            // for a salesperson means their own: the picker offers only
            // those rather than letting the server refuse the pick.
            ...(entity === 'approvals' &&
            field.key === 'opportunityId' &&
            meta &&
            !editsAll(meta, 'opportunities')
              ? { ownerId: meta.userId }
              : {}),
          }}
          excludeStatus={target === 'leads' ? 'converted' : undefined}
          onChange={(v, picked) => {
            if (picked) {
              pickedNamesRef.current[v] = toText(picked.name);
              setPickedNames((known) => ({
                ...known,
                [v]: toText(picked.name),
              }));
            }
            set(field.key, v || null);
          }}
          // A record opened from its parent's page keeps that parent; one
          // the AI organised (an embedded capture form) took its parent
          // from a match the person may correct.
          disabled={
            !id &&
            !embedded &&
            ['leadId', 'companyId', 'opportunityId'].includes(field.key) &&
            Boolean(initial[field.key])
          }
        />
      );
    };
    // A related record is searched for, a page at a time. Contacts and deals
    // are looked for within the chosen company; a converted lead is not
    // offered, since its work has moved on to what it became.
    if (editor.kind === 'record') return recordPicker(editor.target);
    if (editor.kind === 'records')
      return (
        <RecordMultiPicker
          entity={editor.target}
          label={label}
          value={arrayValues(value).map(toText)}
          names={titles}
          filter={
            input.companyId ? { companyId: toText(input.companyId) } : undefined
          }
          onChange={(v) => set(field.key, v)}
        />
      );
    if (editor.kind === 'choice')
      return (
        <Choice
          label={label}
          value={toText(value ?? '')}
          onChange={(v) => set(field.key, v || null)}
          choices={choices(field)}
          // A currency stands inside its amount's field, as wide as its code.
          compact={field.key === 'currency'}
          emptyLabel={
            ownerOptional && field.key === 'ownerId'
              ? toText(text('pool.unassigned'))
              : undefined
          }
          disabled={
            (field.key === 'ownerId' && !meta?.assign) ||
            (!id &&
              ['leadId', 'companyId', 'opportunityId'].includes(field.key) &&
              Boolean(initial[field.key]))
          }
        />
      );
    if (field.type === 'textarea')
      return (
        <div>
          <Textarea
            {...common}
            {...marked}
            value={toText(value ?? '')}
            rows={4}
            maxLength={LONG_TEXT_LIMIT}
            onChange={(e) => set(field.key, e.target.value)}
          />
          <LengthHint length={toText(value ?? '').length} language={language} />
        </div>
      );
    if (field.type === 'multi')
      return (
        <MultiChoice
          label={label}
          value={arrayValues(value).map(toText)}
          choices={choices(field)}
          onChange={(v) => set(field.key, v)}
        />
      );

    if (editor.kind === 'contacts')
      return (
        <ContactRows
          value={value}
          companyId={input.companyId}
          titles={titles}
          onChange={(items) => set(field.key, items)}
        />
      );
    if (field.type === 'files')
      return (
        <div className='space-y-2'>
          {/* The same drop zone and file rows as a record's attachments
              tab; what lands here joins the form value and is saved with
              the record. */}
          <FileDropZone
            entity={entity}
            busy={busy}
            setBusy={setBusy}
            onError={setError}
            onUploaded={(ids) =>
              set(field.key, [...arrayValues(value).map(toText), ...ids])
            }
          />
          {/* The drop zone above already says there is nothing yet; the
              list appears with the first file. */}
          {arrayValues(value).length > 0 && (
            <CommentFiles
              className=''
              ids={arrayValues(value).map(toText)}
              onRemove={(fileId) => removeFile(field.key, fileId)}
            />
          )}
        </div>
      );
    // A task's time: a day, and a time of day and an end when it is at an
    // hour; "date only" and the end are set through it, not drawn apart.
    if (editor.kind === 'taskTime')
      return (
        <TaskTimeField
          id={common.id}
          value={{
            dueAt: input.dueAt,
          }}
          onChange={(time) => setMany({ ...time })}
        />
      );
    // Entered on the laptop's clock; the dialog names that timezone.
    if (editor.kind === 'datetime')
      return (
        <DateTimeInput
          id={common.id}
          label={label}
          value={toText(value ?? '')}
          invalid={Boolean(problems[field.key])}
          describedBy={problems[field.key] ? problemId(field.key) : undefined}
          onChange={(v) => set(field.key, v)}
        />
      );
    // A day, picked from a calendar as a task's time is (DatePicker), not a
    // native date input, whose look and format follow the browser.
    if (editor.kind === 'date') {
      const raw = toText(value ?? '');

      const day = localDay(
        (raw.includes('T') ? new Date(raw).toISOString() : raw).slice(0, 10),
      );
      return (
        <InlineDate
          {...common}
          className='w-full'
          value={day}
          language={language}
          placeholder={text('taskTime.pickDate')}
          onPick={(picked) => set(field.key, picked || null)}
        />
      );
    }
    const display = toText(value ?? '');
    const typed = field.type !== 'number';
    return (
      <div>
        <Input
          {...common}
          {...marked}
          type={inputType(field)}
          value={display}
          maxLength={lengthLimit(field.type)}
          min={field.type === 'number' ? 0 : undefined}
          step={field.type === 'number' ? '0.01' : undefined}
          onChange={(e) =>
            set(
              field.key,
              field.type === 'number'
                ? e.target.value === ''
                  ? null
                  : Number(e.target.value)
                : e.target.value,
            )
          }
        />
        {typed && (
          <LengthHint
            length={display.length}
            language={language}
            max={lengthLimit(field.type)}
          />
        )}
      </div>
    );
  };
  const renderGrid = () => (
    <>
      {/* Three fields a row, two or one where the form is narrow: sized by
          the form's own width, which beside the lead capture's panels is
          less than the dialog's. Long text, lists and files take the whole
          row. One column is held to the form's width (grid-cols-1), so a
          long line in it, as More's list of fields, cannot widen it. */}
      {/* Its fields show their focus as the record pages' inline fields
          do. */}
      <div className={`@container ${LIGHT_FOCUS}`}>
        <div className='grid grid-cols-1 gap-x-4 gap-y-3 @xl:grid-cols-2 @2xl:grid-cols-3'>
          {[
            ...fields.filter((f) => !behindMore(f)),
            ...moreGroups.flatMap((group): Field[] => [
              { key: `${MORE_PREFIX}${group.key}`, type: 'text' },
              ...fields.filter((f) => behindMore(f) && groupOf(f) === group),
            ]),
          ].map((field) => {
            // A group's button (Fewer once open) before the fields it
            // opens, so it stays where it was.
            if (field.key.startsWith(MORE_PREFIX))
              return moreToggle(field.key.slice(MORE_PREFIX.length));
            if (tucked(field)) return null;
            // An opportunity's amount and currency are one thing: one
            // field labelled Amount, the currency picker leading the
            // number; a company's annual revenue (a lead's too) the same.
            const moneyKey =
              entity === 'opportunities' || entity === 'payments'
                ? 'amount'
                : entity === 'companies' || entity === 'leads'
                  ? 'annualRevenue'
                  : undefined;
            const pairedCurrency =
              moneyKey && field.key === moneyKey
                ? fields.find((f) => f.key === 'currency')
                : undefined;
            if (
              moneyKey &&
              field.key === 'currency' &&
              fields.some((f) => f.key === moneyKey)
            )
              return null;
            const block = (f: Field, lead?: Field): ReactElement => (
              <div
                data-field={f.key}
                className={
                  unfilled.includes(f.key) ||
                  (lead && unfilled.includes(lead.key))
                    ? '-m-1.5 space-y-1.5 rounded-lg bg-warning/10 p-1.5 ring-1 ring-warning/40 dark:bg-warning/20'
                    : 'space-y-1.5'
                }
              >
                {/* A row of its own, so the block's spacing holds under a
                    tag as it does under plain text. */}
                <label
                  htmlFor={`crm-field-${toText(f.key)}`}
                  className='flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-medium'
                >
                  <span>
                    {labelOf(toText(f.key))}
                    {f.required && (
                      <span className='ml-1 text-destructive'>*</span>
                    )}
                  </span>
                  {(review?.includes(f.key) ||
                    (lead && review?.includes(lead.key))) && (
                    <StatusBadge tone='warning'>
                      {text('leadCapture.check')}
                    </StatusBadge>
                  )}
                  {(changed?.includes(f.key) ||
                    (lead && changed?.includes(lead.key))) && (
                    <StatusBadge tone='ai'>
                      {text('leadCapture.aiChanged')}
                    </StatusBadge>
                  )}
                </label>
                {lead ? (
                  <div className='flex gap-2'>
                    <div className='shrink-0' data-field={lead.key}>
                      {fieldInput(lead)}
                    </div>
                    <div className='min-w-0 flex-1'>{fieldInput(f)}</div>
                  </div>
                ) : (
                  fieldInput(f)
                )}
                {f.type === 'relation' &&
                  Boolean(input[f.key]) &&
                  names[toText(input[f.key])] && (
                    <span className='sr-only'>
                      {names[toText(input[f.key])]}
                    </span>
                  )}
                {[lead, f].map((one) =>
                  one && problems[one.key] ? (
                    <p
                      key={one.key}
                      id={problemId(one.key)}
                      className='text-sm text-destructive'
                    >
                      {problems[one.key]}
                    </p>
                  ) : null,
                )}
              </div>
            );
            if (pairedCurrency)
              return <div key={field.key}>{block(field, pairedCurrency)}</div>;
            return (
              <div
                key={field.key}
                className={
                  ['textarea', 'contacts', 'files'].includes(field.type) ||
                  // People picked, their names a row of chips; a choice of
                  // a few words (a custom multi field) keeps one column,
                  // its chips wrapping inside it.
                  (field.type === 'multi' && field.relation === 'users') ||
                  // What to do reads as one line across the form.
                  (entity === 'tasks' && field.key === 'name')
                    ? 'col-span-full'
                    : // A day, its time of day and an end, side by side.
                      entity === 'tasks' && field.key === 'dueAt'
                      ? 'col-span-full @2xl:col-span-2'
                      : ''
                }
              >
                {block(field)}
              </div>
            );
          })}
        </div>
      </div>
    </>
  );
  const moreToggle = (group: string): ReactElement | null => {
    const held = fields.filter(
      (f) => behindMore(f) && groupOf(f)?.key === group,
    );
    const open = openMore.includes(group);
    if (!held.length || (!open && !held.some(tucked))) return null;
    return (
      <div key={`${MORE_PREFIX}${group}`} className='col-span-full'>
        <Button
          type='button'
          variant='ghost'
          size='sm'
          className='-ml-2.5 text-muted-foreground'
          aria-expanded={open}
          onClick={() =>
            setOpenMore((shown) =>
              open ? shown.filter((g) => g !== group) : [...shown, group],
            )
          }
        >
          {open ? <ChevronUp /> : <ChevronDown />}
          {text(`moreGroups.${group}.${open ? 'fewer' : 'more'}`)}
        </Button>
      </div>
    );
  };
  // What the user would lose by closing: the values as they stand against
  // those the form opened with.
  // oxlint-disable-next-line react/hook-use-state -- Keep the values the form opened with for this mount.
  const [opened] = useState(input);
  // Unticking the AI's follow-up is a choice made here too.
  const unsaved = !sameValues(opened, input) || !followUp;
  const unsavedRef = useRef(unsaved);
  useLayoutEffect(() => {
    unsavedRef.current = unsaved;
  });
  // Cancel, ×, Esc, the backdrop and switching to the AI's entry ask before
  // throwing input away (guideline T3.9); leaving by navigation asks
  // through the DiscardScope around the form. A running save is never
  // interrupted. `leaving` holds what to do once the user discards.
  const [leaving, setLeaving] = useState<() => void>();
  const leave = (then: () => void): void => {
    if (busy) return;
    if (unsaved) setLeaving(() => then);
    else then();
  };
  const close = (): void => leave(onClose);
  const bodyRef = useRef<HTMLDivElement>(null);
  const discardQuestion = (
    <DiscardQuestion
      open={Boolean(leaving)}
      onKeep={() => setLeaving(undefined)}
      onDiscard={() => {
        const then = leaving;
        setLeaving(undefined);
        then?.();
      }}
    />
  );
  // The fields' scrolling body, so a field typed in stays in sight above a
  // phone's keyboard.
  const [scrollBody, setScrollBody] = useState<HTMLDivElement | null>(null);
  const keyboardFit = useKeyboardFit(scrollBody);
  // Each problem is tied to the control that shows the field, whatever it
  // is: an input names its message itself, a picker's trigger is told here.
  // After a refused Save, the first field to fix takes the focus, and its
  // label and message are scrolled into view (on a phone, Save is far below
  // them).
  const focusRef = useRef<string>(undefined);
  useLayoutEffect(() => {
    const root = bodyRef.current;
    if (!root) return;
    root
      .querySelectorAll<HTMLElement>('[data-problem-linked]')
      .forEach((control) => {
        const key = control.dataset.problemLinked ?? '';
        if (problems[key]) return;
        control.removeAttribute('aria-invalid');
        control.removeAttribute('aria-describedby');
        delete control.dataset.problemLinked;
      });
    for (const key of Object.keys(problems)) {
      const control = fieldControl(root, key);
      if (!control || control.id === `crm-field-${key}`) continue;
      control.setAttribute('aria-invalid', 'true');
      control.setAttribute('aria-describedby', problemId(key));
      control.dataset.problemLinked = key;
    }
    const first = focusRef.current;
    focusRef.current = undefined;
    if (!first) return;
    const control = fieldControl(root, first);
    control?.focus({ preventScroll: true });
    const shown =
      root.querySelector<HTMLElement>(`[data-field="${first}"]`) ?? control;
    if (shown) scrollWithinView(shown, { block: 'nearest', behavior: 'auto' });
  }, [problems]);
  // Each field's problem, in the interface language, before any request.
  const check = (form: HTMLFormElement | null): Record<string, string> => {
    const found: Record<string, string> = {};
    for (const f of fields) {
      if (tucked(f)) continue;
      const value = input[f.key];
      const element = form?.querySelector(`#crm-field-${f.key}`);
      // Text a number field cannot read ("123e") leaves its value empty
      // while the field still shows it: never saved as nothing.
      if (element instanceof HTMLInputElement && element.validity.badInput)
        found[f.key] = toText(text('invalidNumber'));
      else if (f.required && empty(value))
        found[f.key] = toText(text('requiredField'));
      else if (
        f.type === 'email' &&
        !empty(value) &&
        !EMAIL.test(toText(value).trim())
      )
        found[f.key] = toText(text('invalidEmail'));
      else if (f.type === 'number' && typeof value === 'number' && value < 0)
        found[f.key] = toText(text('nonNegative'));
      else {
        // Text a field could not read (a half-typed time) says so itself.
        if (element instanceof HTMLInputElement && element.validity.customError)
          found[f.key] = element.validationMessage;
      }
    }
    return found;
  };
  const submit = (e: FormEvent<HTMLFormElement>): void => {
    const form = e.currentTarget;
    void (async () => {
      e.preventDefault();
      setError(undefined);
      const found = check(form);
      setProblems(found);
      const first = fields.find((f) => found[f.key]);
      if (first) {
        // Focused once its message shows (the effect below).
        focusRef.current = first.key;
        return;
      }
      setBusy(true);
      // The save's own navigation (to the record it opened) is not leaving
      // unsaved input behind.
      announce(form, 'start');
      const entries = fields
        .map((f): [string, unknown] => [f.key, input[f.key]])
        .filter(([, v]) => v !== undefined);
      // The custom fields go as one change, an empty one clearing its value.
      const customEntries = fields
        .filter((f) => customByKey.has(f.key))
        .map((f): [string, unknown] => [
          f.key,
          empty(input[f.key]) ? null : input[f.key],
        ]);
      const payload: Data = Object.fromEntries(
        entries.filter(([key]) => !customByKey.has(key)),
      );
      if (customEntries.length)
        payload.customFields = Object.fromEntries(customEntries);
      try {
        if (onSubmit) await onSubmit(payload);
        else {
          const response = await api<{ data: CrmRecord }>(
            recordId
              ? `${toText(entity)}/${toText(recordId)}`
              : (entity === 'leads' || entity === 'opportunities') && !followUp
                ? `${entity}?followUp=false`
                : entity,
            recordId ? 'PATCH' : 'POST',
            payload,
          );
          if (!recordId) setCreatedId(toText(response.data.id));
          if (thenRef.current && andThen) await andThen.run(response.data);
          await refresh();
          onClose();
          onSaved?.(response.data);
          return;
        }
        await refresh();
        onClose();
      } catch (err) {
        // A refusal about one field shown on this form is said under it.
        const { code, field: refused } = errorCode(err);
        // A custom field is refused as `customFields.<key>`.
        const field = refused?.startsWith('customFields.')
          ? refused.slice('customFields.'.length)
          : refused;
        if (field && fields.some((f) => f.key === field && !tucked(f)))
          setProblems({
            [field]: toText(
              text(code === 'required' ? 'requiredField' : `errors.${code}`, {
                defaultValue: toText(text('errors.invalidInput')),
              }),
            ),
          });
        else setError(err);
      } finally {
        setBusy(false);
        announce(form, 'end');
      }
    })();
  };
  // Inside the lead capture review: the fields alone, their values reported
  // as they change, no dialog, no buttons.
  if (embedded)
    return (
      <div className='space-y-4'>
        {typeof notice === 'function' ? notice(unfilled) : notice}
        {renderGrid()}
      </div>
    );
  const quickForm = (meta: Metadata) => {
    const field = (key: string): Field | undefined =>
      fields.find((f) => f.key === key);
    const owner = meta.users.find((u) => u.id === input.ownerId)?.name;
    const title = field('name');
    const description = field('description');
    const ownerField = field('ownerId');
    const topicField = field('topic');
    // What the save needs: a title, and for an approval its topic and deal.
    const complete =
      Boolean(toText(input.name ?? '').trim()) &&
      (entity !== 'approvals' ||
        (Boolean(input.topic) && Boolean(input.opportunityId)));
    return (
      <Dialog
        open
        onOpenChange={(open) => {
          if (!open) close();
        }}
      >
        <DialogContent
          showCloseButton={false}
          className='max-h-[90svh] overflow-y-auto sm:max-w-xl'
          onDragEnter={(e) => {
            if (!e.dataTransfer.types.includes('Files')) return;
            e.preventDefault();
            setDropping(true);
          }}
          onDragOver={(e) => {
            if (e.dataTransfer.types.includes('Files')) e.preventDefault();
          }}
          onDragLeave={(e) => {
            // Left the dialog, not one of its children.
            if (!e.currentTarget.contains(e.relatedTarget as Node | null))
              setDropping(false);
          }}
          onDrop={(e) => {
            setDropping(false);
            if (!e.dataTransfer.files.length) return;
            e.preventDefault();
            uploadFiles([...e.dataTransfer.files]);
          }}
        >
          {/* Over the whole dialog while files are held over it. */}
          {dropping ? (
            <div className='pointer-events-none absolute inset-1 z-10 flex items-center justify-center gap-2 rounded-[calc(var(--radius-xl)-4px)] border-2 border-dashed border-ring bg-background/90 text-sm text-muted-foreground'>
              <Paperclip className='size-4' />
              {text('taskQuick.dropToAttach')}
            </div>
          ) : null}
          {/* Named for screen readers; the record's own title leads. */}
          <DialogHeader className='sr-only'>
            <DialogTitle>
              {entity === 'approvals'
                ? text('newApproval')
                : text('newRecord', { entity: text('entity.tasks') })}
            </DialogTitle>
          </DialogHeader>
          <DiscardScope containerRef={bodyRef} dirty={() => unsavedRef.current}>
            <div ref={bodyRef}>
              <form noValidate onSubmit={submit} className='space-y-4'>
                <ErrorNotice error={error} />
                <div className='space-y-1'>
                  <input
                    autoFocus
                    id='crm-field-name'
                    aria-invalid={problems.name ? true : undefined}
                    aria-describedby={
                      problems.name ? problemId('name') : undefined
                    }
                    aria-label={toText(text(fieldLabelKey(entity, 'name')))}
                    placeholder={toText(
                      text(
                        entity === 'approvals'
                          ? 'approvalQuick.titlePlaceholder'
                          : 'taskQuick.titlePlaceholder',
                      ),
                    )}
                    maxLength={title ? lengthLimit(title.type) : undefined}
                    className='w-full bg-transparent text-base font-medium outline-none placeholder:text-muted-foreground'
                    value={toText(input.name ?? '')}
                    onChange={(e) => set('name', e.target.value)}
                  />
                  {problems.name ? (
                    <p
                      id={problemId('name')}
                      className='text-sm text-destructive'
                    >
                      {problems.name}
                    </p>
                  ) : null}
                  <textarea
                    onPaste={(e) => {
                      if (!e.clipboardData.files.length) return;
                      e.preventDefault();
                      uploadFiles([...e.clipboardData.files]);
                    }}
                    aria-label={toText(
                      text(fieldLabelKey(entity, 'description')),
                    )}
                    placeholder={toText(
                      text(
                        entity === 'approvals'
                          ? 'approvalQuick.descriptionPlaceholder'
                          : 'taskQuick.descriptionPlaceholder',
                      ),
                    )}
                    maxLength={
                      description ? lengthLimit(description.type) : undefined
                    }
                    ref={descriptionRef}
                    rows={3}
                    className='w-full resize-none bg-transparent text-sm outline-none placeholder:text-muted-foreground'
                    value={toText(input.description ?? '')}
                    onChange={(e) => set('description', e.target.value)}
                  />
                  {/* As a comment's and the Attachments tab's files. */}
                  {arrayValues(input.attachments).length > 0 && (
                    <CommentFiles
                      ids={arrayValues(input.attachments).map(toText)}
                      onRemove={(fileId) => removeFile('attachments', fileId)}
                    />
                  )}
                </div>
                <div className='flex flex-wrap items-center gap-1.5'>
                  {entity === 'approvals' ? (
                    <ApprovalChips
                      input={input}
                      names={{ ...names, ...pickedNames }}
                      options={topicField ? choices(topicField) : []}
                      locked={Boolean(initial.opportunityId)}
                      onChange={(changes) => setMany(changes)}
                    />
                  ) : (
                    <>
                      <TaskTimeField
                        size='sm'
                        value={{
                          dueAt: input.dueAt,
                        }}
                        onChange={(time) => setMany({ ...time })}
                      />
                      {ownerField && entity === 'tasks' && (
                        <span data-field='ownerId' className='contents'>
                          <TaskSearchChip
                            icon={<User />}
                            label={
                              owner ?? text(fieldLabelKey(entity, 'ownerId'))
                            }
                            empty={!owner}
                            placeholder={toText(text('taskQuick.searchPeople'))}
                            groups={[
                              {
                                key: 'users',
                                options: choices(ownerField).map((c) => ({
                                  id: c.value,
                                  label: c.label,
                                })),
                              },
                            ]}
                            selected={new Set([toText(input.ownerId ?? '')])}
                            limit={8}
                            onPick={(_group, option) =>
                              set('ownerId', option.id)
                            }
                          />
                        </span>
                      )}
                      <TaskLinkChips
                        input={input}
                        names={{ ...names, ...pickedNames }}
                        onChange={(changes) => setMany(changes)}
                      />
                    </>
                  )}
                  <input
                    ref={fileInputRef}
                    type='file'
                    multiple
                    hidden
                    onChange={(e) => {
                      uploadFiles([...(e.target.files ?? [])]);
                      e.target.value = '';
                    }}
                  />
                  <Button
                    type='button'
                    variant='ghost'
                    size='icon-sm'
                    className='text-muted-foreground'
                    aria-label={toText(text('taskQuick.attach'))}
                    title={toText(text('taskQuick.attach'))}
                    disabled={busy}
                    onClick={() => fileInputRef.current?.click()}
                  >
                    <Paperclip />
                  </Button>
                </div>
                {/* Under the chips: what is wrong with a field a chip sets
                    (who takes the task, its time, the deal), or one the
                    server refused, named with its message. */}
                {Object.keys(problems).filter((key) => key !== 'name').length >
                0 ? (
                  <div className='space-y-1'>
                    {Object.entries(problems)
                      .filter(([key]) => key !== 'name')
                      .map(([key, message]) => (
                        <p
                          key={key}
                          id={problemId(key)}
                          className='text-sm text-destructive'
                        >
                          {labelOf(key)}: {message}
                        </p>
                      ))}
                  </div>
                ) : null}
                <DialogFooter>
                  <Button
                    type='button'
                    variant='outline'
                    disabled={busy}
                    onClick={close}
                  >
                    {text('cancel')}
                  </Button>
                  {entity === 'approvals' ? (
                    <>
                      {/* Saved as a draft, or saved and submitted to its
                      approver at once. */}
                      <Button
                        type='submit'
                        variant={andThen ? 'outline' : 'default'}
                        disabled={busy || !complete}
                        onClick={() => {
                          thenRef.current = false;
                        }}
                      >
                        {busy
                          ? text('saving')
                          : text('approvalQuick.saveDraft')}
                      </Button>
                      {andThen && (
                        <Button
                          type='submit'
                          variant='contrast'
                          disabled={busy || !complete || !input.approverId}
                          title={
                            input.approverId
                              ? undefined
                              : toText(text('approvalQuick.approverFirst'))
                          }
                          onClick={() => {
                            thenRef.current = true;
                          }}
                        >
                          {busy ? text('saving') : text('approvalQuick.submit')}
                        </Button>
                      )}
                    </>
                  ) : (
                    <Button type='submit' disabled={busy || !complete}>
                      {busy ? text('saving') : text('taskQuick.add')}
                    </Button>
                  )}
                </DialogFooter>
              </form>
            </div>
          </DiscardScope>
          {removeConfirm}
          {discardQuestion}
        </DialogContent>
      </Dialog>
    );
  };
  if (quick && meta) return quickForm(meta);
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      {/* The fields scroll between a header and a save bar that stay in
          place, so Save is always within reach, on a phone too and above
          its keyboard (mobile.md M6.5), as in a RouteDialog. */}
      <DialogContent
        showCloseButton={false}
        className='flex max-h-[calc(100dvh-2rem)] flex-col gap-0 overflow-hidden p-0 sm:max-w-4xl'
        style={keyboardFit}
      >
        <DialogHeader className='shrink-0 px-6 pt-6 pb-4'>
          <div className='flex flex-wrap items-center gap-x-4 gap-y-2'>
            <DialogTitle>
              {text(id ? 'editRecord' : 'newRecord', {
                entity: text(`entity.${toText(entity)}`),
              })}
            </DialogTitle>
            {typeof tabs === 'function' ? tabs(leave) : tabs}
          </div>
          {/* The required fields carry their asterisk; only a task's
              times need a word on how they are read. */}
          {entity === 'tasks' && (
            <DialogDescription>
              {text('localTimeHint', {
                zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
              })}
            </DialogDescription>
          )}
        </DialogHeader>
        {!meta ? (
          <div className='px-6 pb-6'>
            <Loading />
          </div>
        ) : (
          <DiscardScope containerRef={bodyRef} dirty={() => unsavedRef.current}>
            <div ref={bodyRef} className='flex min-h-0 flex-1 flex-col'>
              <form
                noValidate
                onSubmit={submit}
                className='flex min-h-0 flex-1 flex-col'
              >
                <div
                  ref={setScrollBody}
                  className='min-h-0 flex-1 space-y-4 overflow-y-auto px-6 pb-6'
                >
                  <ErrorNotice error={error} />
                  {typeof notice === 'function' ? notice(unfilled) : notice}
                  {renderGrid()}
                </div>
                <DialogFooter className='mx-0 mb-0 shrink-0'>
                  {/* A new lead or opportunity: whether the AI follows it up at
                  once. Not a lead left unassigned, which goes to the pool
                  and waits for whoever claims it. */}
                  {(entity === 'opportunities' ||
                    (entity === 'leads' && Boolean(input.ownerId))) &&
                  !recordId &&
                  !onSubmit ? (
                    <FollowUpOption
                      checked={followUp}
                      onChange={setFollowUp}
                      disabled={busy}
                      {...(entity === 'opportunities'
                        ? {
                            label: 'dealFollowUpNow',
                            agent: 'opportunities' as const,
                            trigger: 'opened',
                          }
                        : { agent: 'leads' as const, trigger: 'created' })}
                    />
                  ) : null}
                  <Button
                    type='button'
                    variant='outline'
                    disabled={busy}
                    onClick={close}
                  >
                    {text('cancel')}
                  </Button>
                  <Button
                    type='submit'
                    variant={andThen ? 'outline' : 'default'}
                    disabled={busy}
                    onClick={() => {
                      thenRef.current = false;
                    }}
                  >
                    {busy ? text('saving') : (saveLabel ?? text('save'))}
                  </Button>
                  {andThen && (
                    <Button
                      type='submit'
                      disabled={busy}
                      onClick={() => {
                        thenRef.current = true;
                      }}
                    >
                      {busy ? text('saving') : andThen.label}
                    </Button>
                  )}
                </DialogFooter>
              </form>
            </div>
          </DiscardScope>
        )}
        {removeConfirm}
        {discardQuestion}
      </DialogContent>
    </Dialog>
  );
}
