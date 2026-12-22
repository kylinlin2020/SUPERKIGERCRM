import { type ReactElement } from 'react';
import { Check } from 'lucide-react';
import { Checkbox } from '#components/ui/checkbox';
import { StatusBadge } from '#components/status-badge';
import { RecordLink } from '../common.js';
import { KindTag } from '../kind-tag.js';
import { markdownLine } from '../line-breaks.js';
import { Choice } from '../choice.js';
import { localDate, money, useCrmText, useMetadata } from '../api.js';
import { approverChoices } from '../approver-choices.js';
import { type EvaluationEntry, type DealVerdict } from './types.js';

// The approvals the AI would request before the customer is promised what
// needs them: each kept to start with and sent to a sales manager, both
// changeable; submitted with the accept, then marked.
// The customer's people the follow-up gives a part in the deal: each a role
// to set or change, a contact to add to the deal, or a person to create as
// the company's contact, with what shows it; ticked ones are written with
// the accept.
export function DealContacts({
  entry,
  contacts,
  editable,
  off,
  onToggle,
}: {
  entry: EvaluationEntry;
  contacts: NonNullable<DealVerdict['contacts']>;
  editable: boolean;
  off: ReadonlySet<number>;
  onToggle: (off: ReadonlySet<number>) => void;
}): ReactElement {
  const { text } = useCrmText();
  const kept = new Set((entry.ai.keptContacts ?? []).map((k) => k.index));
  const role = (value: string): string =>
    text(`options.${value}`, { defaultValue: value });
  return (
    <div className='grid gap-1.5 rounded-lg border border-border bg-background/60 p-3'>
      <p className='font-medium'>{text('evaluation.deal.contacts')}</p>
      {contacts.map((person, index) => (
        <label
          key={`${person.contactId ?? person.name}-${String(index)}`}
          className='flex items-start gap-2'
        >
          {editable ? (
            <Checkbox
              className='mt-0.5'
              aria-label={person.contactName ?? person.name}
              checked={!off.has(index)}
              onCheckedChange={(on) => {
                const next = new Set(off);
                if (on) next.delete(index);
                else next.add(index);
                onToggle(next);
              }}
            />
          ) : kept.has(index) ? (
            <Check className='mt-0.5 size-4 shrink-0 text-success' />
          ) : (
            <span className='size-4 shrink-0' />
          )}
          <span className='min-w-0'>
            <span className='flex flex-wrap items-center gap-x-2 gap-y-1'>
              <span className='font-medium'>
                {person.contactName ?? person.name}
              </span>
              {!person.contactId ? (
                <StatusBadge tone='ai'>
                  {text('evaluation.deal.newContact')}
                </StatusBadge>
              ) : person.currentRole === null ? (
                <StatusBadge tone='muted'>
                  {text('evaluation.deal.addContact')}
                </StatusBadge>
              ) : null}
              <span>
                {person.currentRole !== null && (
                  <>
                    <span className='text-muted-foreground line-through'>
                      {role(person.currentRole)}
                    </span>
                    <span className='mx-1 text-muted-foreground'>→</span>
                  </>
                )}
                <span className='font-medium'>{role(person.role)}</span>
              </span>
            </span>
            {/* What the follow-up knows of a person to create, and why. */}
            <span className='block text-xs text-muted-foreground'>
              {[
                !person.contactId ? person.jobTitle : null,
                !person.contactId ? person.phone : null,
                !person.contactId ? person.email : null,
                person.reason,
              ]
                .filter(Boolean)
                .join(' · ')}
            </span>
          </span>
        </label>
      ))}
    </div>
  );
}

// The deal's commercial terms, each with where it stands against the
// approvals: within the standards, approved (by which), awaiting approval,
// or needing it.
export function DealTerms({
  terms,
}: {
  terms: NonNullable<DealVerdict['terms']>;
}): ReactElement {
  const { text } = useCrmText();
  const tone = {
    standard: 'muted',
    approved: 'success',
    pending: 'statusInfo',
    rejected: 'warning',
    needed: 'warning',
  } as const;
  return (
    <div className='grid gap-1.5 rounded-lg border border-border bg-background/60 p-3'>
      <p className='font-medium'>{text('evaluation.deal.terms')}</p>
      {terms.map((term) => (
        <div
          key={`${term.topic}-${term.term}`}
          className='flex flex-wrap items-center gap-2'
        >
          <KindTag value={term.topic} />
          <span className='min-w-0'>{term.term}</span>
          <StatusBadge tone={tone[term.status]}>
            {text(`evaluation.deal.termStatus.${term.status}`)}
          </StatusBadge>
          {term.approval && (
            <span className='text-xs text-muted-foreground'>
              {term.approval}
            </span>
          )}
        </div>
      ))}
    </div>
  );
}

export function ProposedApprovals({
  entry,
  approvals,
  editable,
  picks,
  onPick,
}: {
  entry: EvaluationEntry;
  approvals: NonNullable<DealVerdict['approvals']>;
  editable: boolean;
  picks: Record<number, { on: boolean; approverId: string }>;
  onPick: (picks: Record<number, { on: boolean; approverId: string }>) => void;
}): ReactElement | null {
  const { data: meta } = useMetadata();
  const { text } = useCrmText();
  if (!meta) return null;
  const approvers = approverChoices(meta.users, meta.userId);
  const submitted = new Map(
    (entry.ai.submittedApprovals ?? []).map((s) => [s.index, s.id]),
  );
  const pick = (index: number) => ({
    on: picks[index]?.on ?? true,
    approverId: picks[index]?.approverId || (approvers[0]?.id ?? ''),
  });
  return (
    <div className='grid gap-2 rounded-lg border border-border bg-background/60 p-3'>
      <p className='font-medium'>
        {text('evaluation.deal.approvals')}
        {editable && (
          <span className='ml-2 text-xs font-normal text-muted-foreground'>
            {text('evaluation.deal.approvalsHint')}
          </span>
        )}
      </p>
      {approvals.map((approval, index) => {
        const current = pick(index);
        const id = submitted.get(index);
        return (
          <div
            key={`${approval.topic}-${approval.name}`}
            className='flex items-start gap-2'
          >
            {editable ? (
              <Checkbox
                className='mt-0.5'
                aria-label={approval.name}
                checked={current.on}
                onCheckedChange={(value) =>
                  onPick({
                    ...picks,
                    [index]: { ...current, on: value === true },
                  })
                }
              />
            ) : id ? (
              <Check className='mt-0.5 size-4 shrink-0 text-success' />
            ) : (
              <span className='size-4 shrink-0' />
            )}
            <div className='grid min-w-0 flex-1 gap-1'>
              <div className='flex flex-wrap items-center gap-x-2 gap-y-1'>
                <StatusBadge tone='warning'>
                  {text(`options.${approval.topic}`, {
                    defaultValue: approval.topic,
                  })}
                </StatusBadge>
                {id ? (
                  <RecordLink
                    entity='approvals'
                    record={{ id, name: approval.name }}
                  />
                ) : (
                  <span className='font-medium'>{approval.name}</span>
                )}
                {editable && current.on && (
                  <span className='ml-auto flex shrink-0 items-center gap-1 text-xs whitespace-nowrap text-muted-foreground'>
                    {text('fields.approverId')}
                    <Choice
                      value={current.approverId}
                      onChange={(value) =>
                        onPick({
                          ...picks,
                          [index]: { ...current, approverId: value },
                        })
                      }
                      choices={approvers.map((u) => ({
                        value: u.id,
                        label: u.name,
                      }))}
                      label={text('fields.approverId')}
                      variant='inline'
                      compact
                    />
                  </span>
                )}
              </div>
              <p className='text-xs whitespace-pre-wrap text-muted-foreground'>
                {approval.description}
              </p>
            </div>
          </div>
        );
      })}
    </div>
  );
}

// A deal's amount or expected close date the AI would change, each with
// why and what it holds now: ticked to start with, written with the accept;
// once decided, those written are marked.
export function DealUpdates({
  entry,
  updates,
  currency,
  editable,
  off,
  onToggle,
}: {
  entry: EvaluationEntry;
  updates: DealVerdict['updates'];
  // The deal's currency, which an amount is in.
  currency?: string;
  editable: boolean;
  // The updates unticked; the rest are written with the accept.
  off: ReadonlySet<string>;
  onToggle: (off: ReadonlySet<string>) => void;
}): ReactElement | null {
  const { data: meta } = useMetadata();
  const { text, language } = useCrmText();
  if (!meta) return null;
  // The new currency when the card changes it too, for the amount.
  const newCurrency = updates.find((u) => u.field === 'currency')?.value;
  const shown = (
    field: string,
    value: string | null,
    side: 'current' | 'value' = 'value',
  ): string =>
    value === null
      ? '—'
      : field === 'amount'
        ? money(
            value,
            (side === 'value' ? newCurrency : undefined) ??
              currency ??
              meta.settings.currency,
            language,
          )
        : field === 'expectedCloseAt'
          ? localDate(value, language, meta.settings.timeZone, false)
          : field === 'businessType' || field === 'source'
            ? text(`options.${value}`, { defaultValue: value })
            : field === 'description'
              ? markdownLine(value)
              : value;
  const written = new Set(entry.ai.updatedFields ?? []);
  return (
    <div className='grid gap-1.5 rounded-lg border border-border bg-background/60 p-3'>
      <p className='font-medium'>{text('evaluation.deal.updates')}</p>
      {updates.map((update) => (
        <label key={update.field} className='flex items-start gap-2'>
          {editable ? (
            <Checkbox
              className='mt-0.5'
              checked={!off.has(update.field)}
              onCheckedChange={(value) => {
                const next = new Set(off);
                if (value) next.delete(update.field);
                else next.add(update.field);
                onToggle(next);
              }}
            />
          ) : written.has(update.field) ? (
            <Check className='mt-0.5 size-4 shrink-0 text-success' />
          ) : (
            <span className='size-4 shrink-0' />
          )}
          <span className='min-w-0'>
            <span className='text-muted-foreground'>
              {text(`fields.${update.field}`)}
              {language.startsWith('zh') ? '：' : ': '}
            </span>
            {shown(update.field, update.current, 'current')}
            <span className='mx-1 text-muted-foreground'>→</span>
            <span className='font-medium'>
              {shown(update.field, update.value)}
            </span>
            <span className='block text-xs text-muted-foreground'>
              {update.reason}
            </span>
          </span>
        </label>
      ))}
    </div>
  );
}
