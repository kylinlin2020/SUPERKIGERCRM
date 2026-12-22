import { Row } from '../evaluation-row.js';
import { Fragment, type ReactElement, type ReactNode } from 'react';
import { Check, TriangleAlert } from 'lucide-react';
import { RecordLink } from '../common.js';
import {
  money,
  toText,
  useCrmQuery,
  useCrmText,
  useMetadata,
  useRecord,
  type CrmRecord,
} from '../api.js';
import { deferred } from '../deferred.js';
import { type Verdict } from './types.js';

const ConvertDialog = deferred(
  async () => (await import('../conversion.js')).ConvertDialog,
);

// The conversion dialog for an accepted conversion proposal, once the lead
// is read, with the proposed opportunity filled in.
export function ConvertFromVerdict({
  leadId,
  opportunity,
  onClose,
  onConverted,
}: {
  leadId: string;
  opportunity: Verdict['opportunity'];
  onClose: () => void;
  onConverted: () => Promise<unknown>;
}): ReactElement | null {
  const { data } = useRecord('leads', leadId);
  if (!data?.record) return null;
  return (
    <ConvertDialog
      lead={data.record}
      initial={
        opportunity
          ? {
              opportunityName: opportunity.name,
              amount: opportunity.amount,
              currency: opportunity.currency ?? null,
            }
          : undefined
      }
      onClose={onClose}
      onConverted={onConverted}
    />
  );
}

// What accepting a conversion would create, as the conversion dialog will
// start: the one matching company linked, else a new one from the lead's
// company, and likewise the contact at it; the proposed opportunity; and
// what the duplicate check found, so an empty check reads as done. The
// dialog confirms it all before anything is saved.
export function ConversionPlan({
  leadId,
  verdict,
}: {
  leadId: string;
  verdict: Verdict;
}): ReactElement {
  const { text, language } = useCrmText();
  const { data: meta } = useMetadata();
  const lead = useRecord('leads', leadId).data?.record;
  const preview = useCrmQuery<{
    companies: CrmRecord[];
    contacts: CrmRecord[];
    opportunities: CrmRecord[];
    titles: Record<string, string>;
  }>(`leads/${leadId}/previewConversion`);
  const zh = language.startsWith('zh');
  const quoted = (value: unknown): string =>
    zh ? `「${toText(value)}」` : `“${toText(value)}”`;
  const titles = preview.data?.titles ?? {};
  const companies = preview.data?.companies ?? [];
  const company = companies.length === 1 ? companies[0] : undefined;
  const contacts = (preview.data?.contacts ?? []).filter(
    (c) => !company || c.companyId === company.id,
  );
  const contact = company && contacts.length === 1 ? contacts[0] : undefined;
  const deals = preview.data?.opportunities ?? [];
  const links = (
    entity: 'companies' | 'contacts' | 'opportunities',
    records: CrmRecord[],
  ): ReactNode =>
    records.map((record, index) => (
      <Fragment key={toText(record.id)}>
        {index > 0 && (zh ? '、' : ', ')}
        <RecordLink
          entity={entity}
          record={{
            id: toText(record.id),
            name: titles[toText(record.id)] ?? toText(record.name),
          }}
        />
      </Fragment>
    ));
  const possible = (
    entity: 'companies' | 'contacts',
    records: CrmRecord[],
  ): ReactNode =>
    records.length > 0 && (
      <span className='block text-xs text-warning'>
        {text('evaluation.conversion.possible')} {links(entity, records)}
      </span>
    );
  const create = (value: unknown): ReactNode => (
    <>
      {text('evaluation.conversion.create')}
      {zh ? '' : ' '}
      {quoted(value)}
    </>
  );
  const link = (
    entity: 'companies' | 'contacts',
    record: CrmRecord,
  ): ReactNode => (
    <span className='inline-flex max-w-full min-w-0 items-center gap-1'>
      {text('evaluation.conversion.link')} {links(entity, [record])}
    </span>
  );
  return (
    <>
      <Row label={text('evaluation.conversion.company')}>
        {company ? link('companies', company) : create(lead?.company)}
        {!company && possible('companies', companies)}
      </Row>
      <Row label={text('evaluation.conversion.contact')}>
        {contact ? link('contacts', contact) : create(lead?.name)}
        {!contact && possible('contacts', contacts)}
      </Row>
      {verdict.opportunity && (
        <Row label={text('evaluation.opportunity')}>
          {verdict.opportunity.name}
          {/* In the currency the conversion starts the deal in. */}
          {verdict.opportunity.amount !== null
            ? ` · ${money(
                verdict.opportunity.amount,
                verdict.opportunity.currency ?? meta?.settings.currency,
                language,
              )}`
            : ''}
          {deals.length > 0 && (
            <span className='flex items-start gap-1 text-xs text-warning'>
              <TriangleAlert className='mt-0.5 size-3 shrink-0' />
              <span>
                {text('evaluation.conversion.openDeals')}{' '}
                {links('opportunities', deals)}
              </span>
            </span>
          )}
        </Row>
      )}
      {preview.data &&
        !companies.length &&
        !preview.data.contacts.length &&
        !deals.length && (
          <Row label={text('evaluation.conversion.duplicates')}>
            <span className='inline-flex items-center gap-1'>
              <Check className='size-3.5 text-success' />
              {text('evaluation.conversion.noDuplicates')}
            </span>
          </Row>
        )}
      <dd className='col-span-2 text-xs text-muted-foreground'>
        {text('evaluation.conversion.confirm')}
      </dd>
    </>
  );
}
