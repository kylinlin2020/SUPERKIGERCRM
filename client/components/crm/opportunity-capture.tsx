import { createUuid } from '@nocobase/app-client';
import { useRef, useState, type ReactElement } from 'react';
import { useNavigate } from 'react-router';
import { Button } from '#components/ui/button';
import { DialogFooter } from '#components/ui/dialog';
import { Spinner } from '#components/ui/spinner';
import { ErrorNotice } from './common.js';
import { RecordForm } from './form.js';
import { FollowUpOption } from './follow-up-option.js';
import {
  CaptureAdjustSidebar,
  CaptureDialogShell,
  CaptureFilledNotice,
  CapturePasteStep,
  DuplicateLinks,
  type Turn,
} from './capture-shell.js';
import {
  toText,
  useCrmApi,
  useCrmText,
  useMetadata,
  useRefresh,
  type CrmRecord,
  type Data,
} from './api.js';
import { captureLabels } from './capture-labels.js';

// "New opportunity" with the AI (server/providers/crm/opportunity-capture.ts),
// as "new lead" is (lead-capture.tsx): paste what you have — a customer's
// email about buying more, a renewal, a tender notice — and the AI fills the
// opportunity form; the company is matched by the server, the people the
// text names are matched to the company's contacts, and those not found may
// be created with the opportunity. The company's open deals are shown, so
// the same business is not opened twice. Picking another company matches
// again. Nothing is saved until the salesperson creates it.

interface Person {
  name: string;
  jobTitle: string | null;
  phone: string | null;
  email: string | null;
  role: string;
  contactId: string | null;
  contactName?: string;
}
interface CapturedDeal {
  input: Data;
  company: string | null;
  companies: { id: string; name: string }[];
  people: Person[];
  duplicates: { id: string; name: string; stage: string }[];
  uncertain: string[];
}
const rowsOf = (value: unknown): Data[] =>
  Array.isArray(value) ? (value as Data[]) : [];
const SELLER_ROLES = ['sales-representative', 'sales-manager'];
// What the form keeps of the opportunity; the rest of what the AI returns
// is for the review.
const FIELDS = [
  'name',
  'companyId',
  'ownerId',
  'stage',
  'amount',
  'currency',
  'expectedCloseAt',
  'source',
  'businessType',
  'contacts',
  'description',
];

export function OpportunityCaptureDialog({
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
  const refresh = useRefresh();
  const navigate = useNavigate();
  const { data: meta } = useMetadata();
  const pasted = draft;
  const [busy, setBusy] = useState<'organise' | 'adjust' | 'create'>();
  const [error, setError] = useState<unknown>();
  const [deal, setDeal] = useState<CapturedDeal>();
  // The form's values as they stand, and a key that remounts the form when
  // the AI or the matching replaces them.
  const [input, setInput] = useState<Data>({});
  const [revision, setRevision] = useState(0);
  const [changed, setChanged] = useState<string[]>([]);
  const [organised, setOrganised] = useState('');
  const [turns, setTurns] = useState<Turn[]>([]);
  const [instruction, setInstruction] = useState('');
  const [followUp, setFollowUp] = useState(true);
  // Counts the company matches asked for (onChange): only the latest is
  // taken.
  const matchRef = useRef(0);
  // The form's values as they stand now, for an answer that arrives later.
  const inputRef = useRef<Data>({});
  const definitions = meta?.definitions.opportunities.fields ?? [];
  // The form's labels, for AI organise to name its fields by; the company
  // it names by name, as the form's company field.
  const labels = captureLabels(
    'opportunities',
    [...FIELDS.filter((key) => key !== 'companyId'), 'company'],
    definitions,
    meta?.settings.options ?? {},
    text,
    { company: 'companyId' },
  );
  const required = definitions
    .filter((f) => f.required && FIELDS.includes(f.key))
    .map((f) => f.key);
  const missing = required.filter(
    (key) =>
      input[key] === undefined || input[key] === null || input[key] === '',
  );
  // A new deal's owner is the reader when they sell, as in the form.
  const defaults: Data = {
    stage: 'contact',
    currency: meta?.settings.currency ?? 'USD',
    ...(meta?.users.some(
      (u) =>
        u.id === meta.userId && u.roles.some((r) => SELLER_ROLES.includes(r)),
    )
      ? { ownerId: meta.userId }
      : {}),
  };
  const titles: Record<string, string> = {
    ...Object.fromEntries(
      (deal?.companies ?? []).map((a) => [a.id, a.name] as const),
    ),
    ...Object.fromEntries(
      (deal?.people ?? [])
        .filter((p) => p.contactId)
        .map((p) => [p.contactId!, p.contactName ?? p.name] as const),
    ),
  };
  const take = (next: CapturedDeal, base: Data, adjusting: boolean): void => {
    // An adjustment returns every field, null where cleared.
    const values = Object.fromEntries(
      Object.entries(next.input).filter(([, v]) => v !== null),
    );
    const merged: Data = adjusting
      ? Object.fromEntries(
          Object.entries({ ...base, ...next.input }).filter(
            ([, v]) => v !== null,
          ),
        )
      : { ...defaults, ...values };
    setChanged(
      adjusting
        ? Object.keys(next.input).filter(
            (key) =>
              JSON.stringify(next.input[key] ?? null) !==
              JSON.stringify(base[key] ?? null),
          )
        : [],
    );
    // A company match still on its way belongs to the values replaced.
    matchRef.current += 1;
    setDeal(next);
    setInput(merged);
    inputRef.current = merged;
    setRevision((n) => n + 1);
  };

  const organise = async (): Promise<void> => {
    if (!pasted.trim() || busy) return;
    setBusy('organise');
    setError(undefined);
    try {
      const { data } = await api<{ data: { deal: CapturedDeal } }>(
        'opportunities/capture',
        'POST',
        { text: pasted, labels },
      );
      take(data.deal, {}, false);
      setOrganised(pasted);
      setTurns([]);
    } catch (e) {
      setError(e);
    } finally {
      setBusy(undefined);
    }
  };

  const adjust = async (): Promise<void> => {
    const said = instruction.trim();
    if (!said || busy || !deal) return;
    setBusy('adjust');
    setError(undefined);
    try {
      const { data } = await api<{
        data: { deal: CapturedDeal; reply?: string };
      }>('opportunities/capture', 'POST', {
        text: pasted,
        instruction: said,
        labels,
        // The contacts as rows: the server names them for the AI.
        deal: Object.fromEntries(
          FIELDS.map((key) => [key, input[key] ?? null]),
        ),
        companyId: input.companyId ?? '',
      });
      take(data.deal, input, true);
      setTurns((all) => [
        ...all,
        { id: createUuid(), from: 'user', text: said },
        ...(data.reply
          ? [{ id: createUuid(), from: 'ai' as const, text: data.reply }]
          : []),
      ]);
      setInstruction('');
    } catch (e) {
      setError(e);
    } finally {
      setBusy(undefined);
    }
  };

  // Another company picked: its open deals, and the contacts matched again.
  // A person the text named is looked for among the new company's contacts
  // (or becomes new there); a contact picked by hand belongs to the old one.
  // Only the answer for the company picked last is taken, and it replaces
  // only the contacts, and only while they stand as they were sent: contacts
  // added or changed while it was asked for are the person's, and stay.
  const onChange = (next: Data): void => {
    const company = toText(next.companyId ?? '');
    if (deal && company !== toText(input.companyId ?? '')) {
      setInput(next);
      inputRef.current = next;
      const asked = ++matchRef.current;
      const sent = JSON.stringify(rowsOf(next.contacts));
      const people = rowsOf(next.contacts).flatMap((row): Data[] => {
        if (row.person) return [row];
        const named = deal.people.find(
          (p) => p.contactId && p.contactId === toText(row.contactId ?? ''),
        );
        return named ? [{ ...named, role: row.role, contactId: null }] : [];
      });
      void api<{
        data: {
          people: Person[];
          contacts: Data[];
          duplicates: CapturedDeal['duplicates'];
        };
      }>('opportunities/matchCompany', 'POST', {
        companyId: company,
        people,
      })
        .then(({ data }) => {
          if (matchRef.current !== asked) return;
          setDeal((current) =>
            current
              ? {
                  ...current,
                  people: data.people,
                  duplicates: data.duplicates,
                }
              : current,
          );
          const now = inputRef.current;
          if (JSON.stringify(rowsOf(now.contacts)) !== sent) return;
          const matched = { ...now, contacts: data.contacts };
          inputRef.current = matched;
          setInput(matched);
          setRevision((n) => n + 1);
        })
        .catch((e: unknown) => {
          if (matchRef.current === asked) setError(e);
        });
      return;
    }
    setInput(next);
    inputRef.current = next;
  };

  // The contacts created for the new people, by the company and the person
  // they were created from: creating again after a failure (the
  // opportunity refused) reuses them rather than create them twice.
  const createdRef = useRef(new Map<string, string>());
  const create = async (): Promise<void> => {
    if (!deal || missing.length || busy) return;
    setBusy('create');
    setError(undefined);
    try {
      // The new people in the list, created as the company's contacts
      // first; rows left without a contact are dropped.
      const contacts: Data[] = [];
      for (const row of rowsOf(input.contacts)) {
        if (row.person) {
          const person = row.person as Data;
          const contact = {
            name: person.name,
            companyId: input.companyId,
            ...(person.jobTitle ? { jobTitle: person.jobTitle } : {}),
            ...(person.phone ? { phone: person.phone } : {}),
            ...(person.email ? { email: person.email } : {}),
          };
          const key = JSON.stringify(contact);
          let id = createdRef.current.get(key);
          if (!id) {
            const { data } = await api<{ data: CrmRecord }>(
              'contacts',
              'POST',
              {
                ...contact,
                ...(input.ownerId ? { ownerId: input.ownerId } : {}),
              },
            );
            id = toText(data.id);
            createdRef.current.set(key, id);
          }
          contacts.push({ contactId: id, role: row.role });
        } else if (toText(row.contactId ?? ''))
          contacts.push({ contactId: row.contactId, role: row.role });
      }
      const payload = Object.fromEntries(
        FIELDS.filter(
          (key) =>
            input[key] !== undefined &&
            input[key] !== null &&
            input[key] !== '',
        ).map((key) => [key, key === 'contacts' ? contacts : input[key]]),
      );
      const { data } = await api<{ data: CrmRecord }>(
        `opportunities?via=capture${followUp ? '' : '&followUp=false'}`,
        'POST',
        { ...payload, contacts },
      );
      await refresh();
      onClose();
      void navigate(`/opportunities/${toText(data.id)}`);
    } catch (e) {
      setError(e);
      setBusy(undefined);
    }
  };

  return (
    <CaptureDialogShell
      entity='opportunities'
      busy={Boolean(busy)}
      width={deal ? 'sm:max-w-6xl' : 'sm:max-w-4xl'}
      onClose={onClose}
      onForm={onForm}
    >
      {!deal ? (
        <CapturePasteStep
          value={pasted}
          onChange={onDraft}
          placeholder={text('dealCapture.placeholder')}
          busy={Boolean(busy)}
          error={error}
          onOrganise={() => void organise()}
          onCancel={onClose}
        />
      ) : (
        <div className='grid gap-4'>
          <div className='grid gap-4 md:grid-cols-[minmax(0,1fr)_20rem] md:items-start'>
            <div className='grid min-w-0 gap-3'>
              <RecordForm
                key={revision}
                entity='opportunities'
                initial={input}
                titles={titles}
                review={deal.uncertain}
                changed={changed}
                notice={(unfilled) => (
                  <CaptureFilledNotice
                    entity='opportunities'
                    filled='leadCapture.filledNotice'
                    unfilled={unfilled}
                  >
                    {/* The company: found by the company the text names,
                        or to be picked (or created first). */}
                    {deal.company && !input.companyId && (
                      <p className='text-warning'>
                        {text(
                          deal.companies.length
                            ? 'dealCapture.severalCompanies'
                            : 'dealCapture.noCompany',
                          { company: deal.company },
                        )}
                      </p>
                    )}
                    <DuplicateLinks
                      label='dealCapture.duplicates'
                      items={deal.duplicates}
                      href={(d) => `/opportunities/${d.id}`}
                      extra={(d) => (
                        <>
                          {' '}
                          <span className='text-muted-foreground'>
                            {text(`options.${d.stage}`)}
                          </span>
                        </>
                      )}
                    />
                  </CaptureFilledNotice>
                )}
                embedded={{ onChange }}
                onClose={() => undefined}
              />
            </div>
            {/* The text beside the form, and the conversation that adjusts
                it, as in the lead capture. */}
            <CaptureAdjustSidebar
              className='md:sticky md:top-0'
              busy={Boolean(busy)}
              pasted={pasted}
              onDraft={onDraft}
              changedText={pasted.trim() !== '' && pasted !== organised}
              reorganiseHint='dealCapture.reorganiseHint'
              reorganising={busy === 'organise'}
              onOrganise={() => void organise()}
              turns={turns}
              instruction={instruction}
              onInstruction={setInstruction}
              adjusting={busy === 'adjust'}
              onAdjust={() => void adjust()}
            />
          </div>
          <ErrorNotice error={error} />
          <DialogFooter>
            <FollowUpOption
              checked={followUp}
              onChange={setFollowUp}
              disabled={Boolean(busy)}
              label='dealFollowUpNow'
              agent='opportunities'
              trigger='opened'
            />
            <Button
              variant='outline'
              disabled={Boolean(busy)}
              onClick={onClose}
            >
              {text('cancel')}
            </Button>
            <Button
              disabled={Boolean(busy) || missing.length > 0}
              onClick={() => void create()}
            >
              {busy === 'create' && <Spinner />}
              {text('dealCapture.create')}
            </Button>
          </DialogFooter>
        </div>
      )}
    </CaptureDialogShell>
  );
}
