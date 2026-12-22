import { createUuid } from '@nocobase/app-client';
import {
  useState,
  type Dispatch,
  type ReactElement,
  type SetStateAction,
} from 'react';
import { Link } from 'react-router';
import { Sparkles } from 'lucide-react';
import { StatusBadge } from '#components/status-badge';
import { Button } from '#components/ui/button';
import { Checkbox } from '#components/ui/checkbox';
import { FollowUpOption } from './follow-up-option.js';
import { DialogDescription, DialogFooter } from '#components/ui/dialog';
import {
  CaptureAdjustSidebar,
  CaptureDialogShell,
  CaptureFilledNotice,
  CapturePasteStep,
  DuplicateLinks,
  type Turn,
} from './capture-shell.js';
import { Spinner } from '#components/ui/spinner';
import { ErrorNotice } from './common.js';
import { MergeDialog } from './lead-merge.js';
import { Choice, RecordForm } from './form.js';
import {
  toText,
  useCrmApi,
  useCrmText,
  useMetadata,
  useRefresh,
  writableField,
  type Data,
  type Metadata,
} from './api.js';
import { captureLabels } from './capture-labels.js';

// What the server's lead capture returns for one person in the text
// (server/providers/crm/lead-capture.ts). An adjustment returns every field
// the AI writes, null for one it cleared, and the key of the lead it revised.
export interface CapturedLead {
  ref?: string;
  input: Data;
  uncertain: string[];
  // What the CRM may already hold (lead-merge.ts, findDuplicates): a lead
  // of the same person, which the new one may be merged into
  // (`mergeable`), or of the same company, a contact, a company.
  duplicates: {
    entity: string;
    id: string;
    name: string;
    matched?: string[];
    mergeable?: boolean;
  }[];
}

// The fields the AI writes, sent back as they stand when the user asks it to
// adjust them.
const AI_FIELDS = [
  'name',
  'company',
  'jobTitle',
  'phone',
  'email',
  'linkedin',
  'website',
  'country',
  'state',
  'city',
  'address',
  'message',
  'companyDescription',
  'industry',
  'employees',
  'source',
  'ownerId',
];
const SELLER_ROLES = ['sales-representative', 'sales-manager'];

// The lead form's labels, for AI organise to name its fields by.
const leadLabels = (
  meta: Metadata | undefined,
  text: (key: string, options?: Record<string, unknown>) => string,
): Record<string, string> =>
  captureLabels(
    'leads',
    AI_FIELDS,
    meta?.definitions.leads.fields ?? [],
    meta?.settings.options ?? {},
    text,
  );

// One lead in the review.
interface ReviewRow {
  // The client's key, also the ref an adjustment returns it under.
  key: string;
  input: Data;
  uncertain: string[];
  duplicates: CapturedLead['duplicates'];
  // Fields the AI's last adjustment changed.
  changed: string[];
  // Who set the owner and the source: the AI, the user on this lead, or the
  // "for all" setting, which fills only what neither of the others set.
  origin: Record<string, 'ai' | 'user' | 'all'>;
  selected: boolean;
  createdId: string;
  // Merged into a lead the CRM already held instead of being created,
  // which `createdId` then names.
  merged?: boolean;
  error?: unknown;
  // Bumped when the review replaces the values, so the form remounts with
  // them; the form's own edits come back through its onChange.
  revision: number;
}

const isEmpty = (value: unknown): boolean =>
  value === undefined || value === null || value === '';

function toRow(lead: CapturedLead, owner: string | undefined): ReviewRow {
  const input = Object.fromEntries(
    Object.entries(lead.input).filter(([, value]) => value !== null),
  );
  return {
    key: createUuid(),
    input: { ...(owner ? { ownerId: owner } : {}), ...input },
    uncertain: lead.uncertain,
    duplicates: lead.duplicates,
    changed: [],
    origin: {
      ...(input.source ? { source: 'ai' } : {}),
      ...(input.ownerId ? { ownerId: 'ai' } : {}),
    },
    selected: true,
    createdId: '',
    revision: 0,
  };
}

// The leads after an adjustment: each revised lead takes the AI's values and
// is marked where they changed, one the AI left out is dropped (unless it was
// already created), and one it added joins at the end.
function merge(
  rows: readonly ReviewRow[],
  leads: readonly CapturedLead[],
  owner: string | undefined,
): ReviewRow[] {
  const byRef = new Map(
    leads.flatMap((lead) => (lead.ref ? [[lead.ref, lead] as const] : [])),
  );
  const kept = rows.flatMap((row): ReviewRow[] => {
    if (row.createdId) return [row];
    const lead = byRef.get(row.key);
    if (!lead) return [];
    const input = { ...row.input };
    const changed: string[] = [];
    for (const [key, value] of Object.entries(lead.input)) {
      if ((value ?? null) === (input[key] ?? null)) continue;
      changed.push(key);
      if (value === null) delete input[key];
      else input[key] = value;
    }
    return [
      {
        ...row,
        input,
        uncertain: lead.uncertain,
        duplicates: lead.duplicates,
        changed,
        origin: {
          ...row.origin,
          ...Object.fromEntries(
            changed
              .filter((key) => key === 'ownerId' || key === 'source')
              .map((key) => [key, 'ai' as const]),
          ),
        },
        revision: changed.length ? row.revision + 1 : row.revision,
      },
    ];
  });
  const added = leads
    .filter((lead) => !lead.ref)
    .map((lead) => {
      const row = toRow(lead, owner);
      return {
        ...row,
        changed: Object.keys(row.input).filter((key) => key !== 'ownerId'),
      };
    });
  return [...kept, ...added];
}

// "New lead" when the assistant is available: paste what you have and the AI
// organises it into one lead per person, which the review below shows for
// checking, completing, adjusting with the AI and creating. "Fill in a form"
// opens the empty lead form instead.
export function LeadCaptureDialog({
  draft,
  onDraft,
  onClose,
  onForm,
}: {
  // What was pasted, kept by the page while the user switches to the form
  // and back.
  draft: string;
  onDraft: (draft: string) => void;
  onClose: () => void;
  onForm: () => void;
}): ReactElement {
  const { text } = useCrmText();
  const api = useCrmApi();
  const { data: meta } = useMetadata();
  const pasted = draft;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  const [rows, setRows] = useState<ReviewRow[]>();
  // The text the current leads were organised from, and how many times it
  // has been organised: the review starts afresh with each round.
  const [organised, setOrganised] = useState('');
  const [round, setRound] = useState(0);
  // A new lead's owner is the reader when they sell, as in the lead form.
  const defaultOwner = meta?.users.some(
    (u) =>
      u.id === meta.userId && u.roles.some((r) => SELLER_ROLES.includes(r)),
  )
    ? meta.userId
    : undefined;

  const organise = async (): Promise<void> => {
    if (!pasted.trim() || busy) return;
    setBusy(true);
    setError(undefined);
    try {
      const { data } = await api<{ data: { leads: CapturedLead[] } }>(
        'leads/capture',
        'POST',
        { text: pasted, labels: leadLabels(meta, text) },
      );
      if (!data.leads.length) setError({ code: 'captureNothing' });
      else {
        // Organising again replaces the leads not yet created; those
        // already created stay listed as such.
        setRows((current) => [
          ...(current ?? []).filter((row) => row.createdId),
          ...data.leads.map((lead) => toRow(lead, defaultOwner)),
        ]);
        setOrganised(pasted);
        setRound((n) => n + 1);
      }
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <CaptureDialogShell
      entity='leads'
      busy={busy}
      width={
        !rows
          ? 'sm:max-w-4xl'
          : rows.length > 1
            ? 'sm:max-w-7xl'
            : 'sm:max-w-6xl'
      }
      onClose={onClose}
      onForm={onForm}
    >
      {rows ? (
        <CaptureReview
          key={round}
          rows={rows}
          setRows={setRows}
          pasted={pasted}
          onDraft={onDraft}
          changedText={pasted.trim() !== '' && pasted !== organised}
          organiseError={error}
          onOrganise={() => void organise()}
          defaultOwner={defaultOwner}
          busy={busy}
          setBusy={setBusy}
          onDone={onClose}
        />
      ) : (
        <CapturePasteStep
          value={pasted}
          onChange={onDraft}
          placeholder={text('leadCapture.placeholder')}
          busy={busy}
          error={error}
          onOrganise={() => void organise()}
          onCancel={onClose}
        />
      )}
    </CaptureDialogShell>
  );
}

// The leads the AI found, one lead form each. With several, a list on the
// left says which are ready, which still lack a required field, which need a
// check or may repeat a record, and the owner and source can be set for all
// at once; each lead keeps its own owner. Below, the user tells the AI what
// to change. Creating takes the checked leads that are complete; the rest
// stay here until they are.
function CaptureReview({
  rows,
  setRows,
  pasted,
  defaultOwner,
  busy,
  setBusy,
  onDraft,
  changedText,
  organiseError,
  onOrganise,
  onDone,
}: {
  rows: ReviewRow[];
  setRows: Dispatch<SetStateAction<ReviewRow[] | undefined>>;
  pasted: string;
  defaultOwner: string | undefined;
  busy: boolean;
  setBusy: (busy: boolean) => void;
  // The text is edited in place; once it differs from what the leads were
  // organised from, it can be organised again.
  onDraft: (draft: string) => void;
  changedText: boolean;
  organiseError: unknown;
  onOrganise: () => void;
  onDone: () => void;
}): ReactElement {
  const { text } = useCrmText();
  const api = useCrmApi();
  const refresh = useRefresh();
  const { data: meta } = useMetadata();
  // Whether the AI follows the created leads up at once.
  const [followUp, setFollowUp] = useState(true);
  const [current, setCurrent] = useState(rows[0]?.key);
  const [working, setWorking] = useState<'adjust' | 'create'>();
  const [turns, setTurns] = useState<Turn[]>([]);
  const [instruction, setInstruction] = useState('');
  const [adjustError, setAdjustError] = useState<unknown>();
  const [forAll, setForAll] = useState({ ownerId: '', source: '' });
  const fields = meta?.definitions.leads.fields ?? [];
  // Required on a new lead; its status is always "new".
  const required = fields
    .filter((f) => f.required && writableField(f) && f.key !== 'status')
    .map((f) => f.key);
  const missing = (row: ReviewRow): string[] =>
    required.filter((key) => isEmpty(row.input[key]));
  const sellers = (meta?.users ?? []).filter(
    (u) => !u.disabled && u.roles.some((r) => SELLER_ROLES.includes(r)),
  );
  const sources = (meta?.settings.options.source ?? []).map((v) => ({
    value: v,
    label: text(`options.${toText(v)}`, { defaultValue: v }),
  }));
  const update = (key: string, change: (row: ReviewRow) => ReviewRow): void =>
    setRows((all) => all?.map((row) => (row.key === key ? change(row) : row)));
  const active = rows.find((row) => row.key === current) ?? rows[0];
  const open = rows.filter((row) => row.selected && !row.createdId);
  const ready = open.filter((row) => !missing(row).length);
  const pending = open.length - ready.length;
  const many = rows.length > 1;

  const applyToAll = (key: 'ownerId' | 'source', value: string): void => {
    setForAll((all) => ({ ...all, [key]: value }));
    if (!value) return;
    setRows((all) =>
      all?.map((row) =>
        row.createdId ||
        row.origin[key] === 'ai' ||
        row.origin[key] === 'user' ||
        row.input[key] === value
          ? row
          : {
              ...row,
              input: { ...row.input, [key]: value },
              origin: { ...row.origin, [key]: 'all' },
              revision: row.revision + 1,
            },
      ),
    );
  };

  const adjust = async (): Promise<void> => {
    const said = instruction.trim();
    if (!said || busy) return;
    setBusy(true);
    setWorking('adjust');
    setAdjustError(undefined);
    try {
      const { data } = await api<{
        data: { leads: CapturedLead[]; reply?: string };
      }>('leads/capture', 'POST', {
        text: pasted,
        instruction: said,
        labels: leadLabels(meta, text),
        leads: rows
          .filter((row) => !row.createdId)
          .map((row) => ({
            ref: row.key,
            ...Object.fromEntries(
              AI_FIELDS.map((key) => [key, toText(row.input[key] ?? '')]),
            ),
          })),
      });
      setRows((all) => merge(all ?? [], data.leads, defaultOwner));
      setTurns((all) => [
        ...all,
        { id: createUuid(), from: 'user', text: said },
        ...(data.reply
          ? [{ id: createUuid(), from: 'ai' as const, text: data.reply }]
          : []),
      ]);
      setInstruction('');
    } catch (e) {
      setAdjustError(e);
    } finally {
      setBusy(false);
      setWorking(undefined);
    }
  };

  const create = async (): Promise<void> => {
    setBusy(true);
    setWorking('create');
    const keys = new Set(fields.map((f) => f.key));
    let next = rows;
    for (const row of ready) {
      try {
        // Created as the AI's proposal the user checked (the feed marks it).
        const { data } = await api<{ data: { id: string } }>(
          `leads?via=capture${followUp ? '' : '&followUp=false'}`,
          'POST',
          Object.fromEntries(
            Object.entries(row.input).filter(
              ([key, value]) => keys.has(key) && value !== undefined,
            ),
          ),
        );
        next = next.map((r) =>
          r.key === row.key
            ? { ...r, createdId: toText(data.id), error: undefined }
            : r,
        );
      } catch (e) {
        next = next.map((r) => (r.key === row.key ? { ...r, error: e } : r));
      }
      setRows(next);
    }
    await refresh();
    setBusy(false);
    setWorking(undefined);
    if (next.every((row) => !row.selected || row.createdId)) onDone();
    else
      setCurrent(
        next.find((row) => row.selected && !row.createdId)?.key ?? current,
      );
  };

  // A lead merged into one the CRM already held instead of being created:
  // the merge dialog for what the review holds and that lead.
  const [merging, setMerging] = useState<{
    rowKey: string;
    leadId: string;
    input: Data;
  }>();
  const keys = new Set(fields.map((f) => f.key));
  const mergeDialog = merging ? (
    <MergeDialog
      leadId={merging.leadId}
      input={merging.input}
      // Closed without merging, the lead is still to create or merge.
      onClose={() => setMerging(undefined)}
      onMerged={(keptId) => {
        update(merging.rowKey, (r) => ({
          ...r,
          createdId: keptId,
          merged: true,
          error: undefined,
        }));
        setMerging(undefined);
        void refresh();
      }}
    />
  ) : null;

  if (!active)
    return (
      <div className='grid gap-4'>
        <DialogDescription>{text('leadCapture.noneLeft')}</DialogDescription>
        <ErrorNotice error={organiseError} />
        <DialogFooter>
          <Button variant='outline' disabled={busy} onClick={onDone}>
            {text('cancel')}
          </Button>
          <Button
            className='bg-primary text-primary-foreground hover:bg-primary/90'
            disabled={busy}
            onClick={onOrganise}
          >
            {busy ? <Spinner /> : <Sparkles />}
            {text('leadCapture.reorganise')}
          </Button>
        </DialogFooter>
      </div>
    );

  return (
    <div className='grid gap-4'>
      {mergeDialog}
      {many && (
        <div className='flex flex-wrap items-center gap-2'>
          <DialogDescription className='mr-auto'>
            {text('leadCapture.found', { count: rows.length })}
          </DialogDescription>
          <span className='text-sm text-muted-foreground'>
            {text('leadCapture.forAll')}
          </span>
          <div className='w-44'>
            <Choice
              label={text('fields.ownerId')}
              emptyLabel={text('fields.ownerId')}
              value={forAll.ownerId}
              onChange={(v) => applyToAll('ownerId', v)}
              disabled={!meta?.assign || busy}
              choices={sellers.map((u) => ({ value: u.id, label: u.name }))}
            />
          </div>
          <div className='w-44'>
            <Choice
              label={text('fields.source')}
              emptyLabel={text('fields.source')}
              value={forAll.source}
              onChange={(v) => applyToAll('source', v)}
              disabled={busy}
              choices={sources}
            />
          </div>
        </div>
      )}
      <div
        className={`grid items-start gap-4 ${
          many
            ? 'md:grid-cols-[14rem_minmax(0,1fr)] lg:grid-cols-[14rem_minmax(0,1fr)_20rem]'
            : 'lg:grid-cols-[minmax(0,1fr)_22rem]'
        }`}
      >
        {many && (
          <ul className='grid gap-2'>
            {rows.map((row) => {
              const lacking = missing(row).length;
              const owner = meta?.users.find(
                (u) => u.id === row.input.ownerId,
              )?.name;
              return (
                <li
                  key={row.key}
                  className={`flex items-start gap-2 rounded-lg border p-2 ${
                    row.key === active.key
                      ? 'border-primary/60 bg-primary/5'
                      : 'hover:bg-hover'
                  }`}
                >
                  <Checkbox
                    className='mt-0.5'
                    aria-label={toText(row.input.name ?? row.input.company)}
                    checked={row.selected}
                    disabled={Boolean(row.createdId) || busy}
                    onCheckedChange={(v) =>
                      update(row.key, (r) => ({ ...r, selected: Boolean(v) }))
                    }
                  />
                  <button
                    type='button'
                    className='grid min-w-0 flex-1 gap-1 text-left text-sm'
                    onClick={() => setCurrent(row.key)}
                  >
                    <span className='truncate font-medium'>
                      {toText(row.input.name ?? '') ||
                        toText(row.input.company ?? '')}
                    </span>
                    <span className='truncate text-xs text-muted-foreground'>
                      {[
                        toText(row.input.company ?? ''),
                        owner ?? text('leadCapture.unassigned'),
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                    <span className='flex flex-wrap gap-1'>
                      {row.createdId ? (
                        <StatusBadge tone='success'>
                          {text(
                            row.merged
                              ? 'leadCapture.merged'
                              : 'leadCapture.created',
                          )}
                        </StatusBadge>
                      ) : (
                        <>
                          {Boolean(row.error) && (
                            <StatusBadge tone='destructive'>
                              {text('leadCapture.createFailed')}
                            </StatusBadge>
                          )}
                          {lacking > 0 && (
                            <StatusBadge tone='destructive'>
                              {text('leadCapture.missing', { count: lacking })}
                            </StatusBadge>
                          )}
                          {row.uncertain.length > 0 && (
                            <StatusBadge tone='warning'>
                              {text('leadCapture.checkCount', {
                                count: row.uncertain.length,
                              })}
                            </StatusBadge>
                          )}
                          {row.duplicates.length > 0 && (
                            <StatusBadge tone='warning'>
                              {text('leadCapture.duplicate')}
                            </StatusBadge>
                          )}
                          {row.changed.length > 0 && (
                            <StatusBadge tone='ai'>
                              {text('leadCapture.aiChanged')}
                            </StatusBadge>
                          )}
                        </>
                      )}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        <div className='min-w-0'>
          {active.createdId ? (
            <div className='grid place-items-center gap-2 rounded-lg border p-8 text-sm'>
              <StatusBadge tone='success'>
                {text(
                  active.merged ? 'leadCapture.merged' : 'leadCapture.created',
                )}
              </StatusBadge>
              <Link
                to={`/leads/${active.createdId}`}
                target='_blank'
                className='text-primary hover:underline'
              >
                {text('leadCapture.openRecord')}
              </Link>
            </div>
          ) : (
            <>
              <ErrorNotice error={active.error} />
              <RecordForm
                key={`${active.key}-${String(active.revision)}`}
                entity='leads'
                initial={active.input}
                review={active.uncertain}
                changed={active.changed}
                notice={(unfilled) => (
                  <CaptureNotice
                    lead={active}
                    unfilled={unfilled}
                    // Merged as it stands, not created: what it lacks to be
                    // created does not matter.
                    onMerge={(leadId) =>
                      setMerging({
                        rowKey: active.key,
                        leadId,
                        input: Object.fromEntries(
                          Object.entries(active.input).filter(
                            ([key, value]) =>
                              keys.has(key) && value !== undefined,
                          ),
                        ),
                      })
                    }
                    mergeBlocked={busy}
                  />
                )}
                embedded={{
                  onChange: (next) =>
                    update(active.key, (row) => ({
                      ...row,
                      input: next,
                      origin: {
                        ...row.origin,
                        ...Object.fromEntries(
                          (['ownerId', 'source'] as const)
                            .filter((key) => next[key] !== row.input[key])
                            .map((key) => [key, 'user' as const]),
                        ),
                      },
                    })),
                }}
                onClose={() => undefined}
              />
            </>
          )}
        </div>
        {/* The text beside the leads and the conversation that adjusts
            them. */}
        <CaptureAdjustSidebar
          className={`lg:sticky lg:top-0 ${
            many ? 'md:col-span-2 lg:col-span-1' : ''
          }`}
          busy={busy}
          pasted={pasted}
          onDraft={onDraft}
          changedText={changedText}
          reorganiseHint='leadCapture.reorganiseHint'
          reorganising={busy && !working}
          organiseError={organiseError}
          onOrganise={onOrganise}
          turns={turns}
          instruction={instruction}
          onInstruction={setInstruction}
          adjusting={working === 'adjust'}
          adjustError={adjustError}
          onAdjust={() => void adjust()}
        />
      </div>
      <DialogFooter>
        <FollowUpOption
          checked={followUp}
          onChange={setFollowUp}
          disabled={busy}
          agent='leads'
          trigger='created'
        />
        <Button variant='outline' disabled={busy} onClick={onDone}>
          {text('cancel')}
        </Button>
        <Button disabled={busy || !ready.length} onClick={() => void create()}>
          {working === 'create' && <Spinner />}
          {many && !ready.length && pending
            ? text('leadCapture.pendingCount', { count: pending })
            : many
              ? `${text('leadCapture.createCount', { count: ready.length })}${
                  pending
                    ? ` · ${text('leadCapture.pendingCount', { count: pending })}`
                    : ''
                }`
              : text('leadCapture.createOne')}
        </Button>
      </DialogFooter>
    </div>
  );
}

// The notice atop a lead's form: where the values came from, which required
// fields are still empty, and what the CRM may already hold.
export function CaptureNotice({
  lead,
  unfilled,
  onMerge,
  mergeBlocked = false,
}: {
  lead: Pick<CapturedLead, 'duplicates'>;
  // Required fields still empty, highlighted in the form below.
  unfilled: readonly string[];
  // Merging the lead into one the CRM holds of the same person, where the
  // review offers it.
  onMerge?: (leadId: string) => void;
  // Not while the review is busy.
  mergeBlocked?: boolean;
}): ReactElement {
  const { text, language } = useCrmText();
  return (
    <CaptureFilledNotice
      entity='leads'
      filled='leadCapture.filledNotice'
      unfilled={unfilled}
    >
      <DuplicateLinks
        label='leadCapture.duplicates'
        items={lead.duplicates}
        href={(d) => `/${d.entity}/${d.id}`}
        name={(d) => `${text(`entity.${d.entity}`)} ${d.name}`}
        extra={(d) => (
          <>
            {d.entity !== 'companies' && (
              <span>
                {/* Why it is listed: the same person, or only the same
                    company, which is not merged. */}
                {language.startsWith('zh') ? '' : ' '}
                {text(
                  d.matched?.[0] === 'company'
                    ? 'leadCapture.sameCompany'
                    : 'leadCapture.samePerson',
                )}
              </span>
            )}
            {d.entity === 'leads' && d.mergeable && onMerge ? (
              <Button
                type='button'
                size='xs'
                variant='outline'
                className='ml-1.5 align-baseline text-foreground'
                disabled={mergeBlocked}
                onClick={() => onMerge(d.id)}
              >
                {text('leadCapture.mergeInto')}
              </Button>
            ) : null}
          </>
        )}
      />
    </CaptureFilledNotice>
  );
}
