import { isDemoReadOnlyError } from '#lib/demo-mode';
import { CustomFieldRows } from './custom-fields.js';
import { FieldIcon } from './field-icons.js';
import { recordTitle } from './lookups.js';
import { AutoLoadMore } from './auto-load.js';
import { useQuery } from '@tanstack/react-query';
import {
  PAGE_SIZE,
  money,
  toText,
  useCrmScopeKey,
  useMore,
  type ListData,
} from './api.js';
import { useState, type ReactElement, type ReactNode } from 'react';
import { Link } from 'react-router';
import { useRecordLink } from './record-drawer.js';
import { Plus, Star, X, ShieldCheck, User } from 'lucide-react';
import { KindTag } from './kind-tag.js';
import { LatestSignalRow } from './company-signals.js';
import { StatusBadge } from '#components/status-badge';
import { Button } from '#components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '#components/ui/dialog';
import {
  mayEditField,
  useCrmApi,
  useCrmQuery,
  useCrmText,
  useMetadata,
  useRefresh,
  fieldLabelKey,
  rows,
  type CrmRecord,
  type Data,
  type Entity,
  type Field,
} from './api.js';
import { ErrorNotice, RecordLink, Status, Value } from './common.js';
import { InlineField } from './inline.js';
import { LocationField } from './location-field.js';
import { MoneyField } from './money-field.js';
import { Choice } from './choice.js';
import { StageField } from './reasons.js';
import { TabHeading } from '#components/crm/record-layout';
import { InfoGroup, InfoRow, WebsiteField } from '#components/crm/record-info';
import { ConfirmDialog } from '#components/crm/confirm-dialog';

// A record's related people and records drawn as its Tasks tab draws its
// tasks: rows in one card, a faint rule between them.
export const CARD_LIST =
  'divide-y divide-border overflow-hidden rounded-xl border border-border bg-card shadow-xs';

export const CARD_EMPTY =
  'rounded-xl border border-dashed px-4 py-6 text-center text-sm text-muted-foreground';

export function RelatedList({
  entity,
  from,
  records: firstPage,
  total,
  base,
  titles,
  onCreate,
  empty,
}: {
  entity: Entity;
  // The kind of the record whose tab it is, which its heading names.
  from: Entity;
  // The first page, with the server's total and the path for the rest.
  records: CrmRecord[];
  total?: number;
  base: string;
  titles: Record<string, string>;
  onCreate?: () => void;
  // The line when there is none yet: each tab may say its own.
  empty?: string;
}): ReactElement {
  const { text, language } = useCrmText();
  const { data: meta } = useMetadata();
  const more = useMore(base, {
    data: firstPage,
    total: total ?? firstPage.length,
  });
  const records = more.records;
  const names = { ...titles, ...more.titles };
  // Each related object shows the columns that say something about it: a
  // contact has no status, an opportunity has a stage and an amount.
  const columns: readonly string[] =
    entity === 'contacts'
      ? ['name', 'jobTitle', 'phone', 'email']
      : entity === 'opportunities'
        ? ['name', 'stage', 'amount', 'ownerId']
        : entity === 'approvals'
          ? ['name', 'topic', 'status', 'ownerId', 'updatedAt']
          : entity === 'salesDocuments'
            ? ['name', 'kind', 'status', 'total', 'updatedAt']
            : entity === 'payments'
              ? ['name', 'amount', 'method', 'receivedAt']
              : ['name', 'status', 'ownerId', 'updatedAt'];
  const fieldDef = (key: string): Field =>
    meta?.definitions[entity].fields.find((f) => f.key === key) ?? {
      key,
      type: 'text',
    };
  // Contacts read in the order one would call them: the primary contact
  // first, people who have left last, marked inline rather than as columns.
  // Booleans arrive as 0/1 from SQLite, so both are read by truthiness.
  const left = (r: CrmRecord): boolean =>
    r.employed === false || r.employed === 0;
  // Contacts split in two: current people (primary first) in the main list,
  // people who have left in a second, dimmer list beneath it.
  const ordered =
    entity === 'contacts'
      ? records
          .filter((r) => !left(r))
          .sort(
            (a, b) => Number(Boolean(b.primary)) - Number(Boolean(a.primary)),
          )
      : records;
  const departed = entity === 'contacts' ? records.filter(left) : [];
  return (
    <div className='space-y-3'>
      <TabHeading
        scope={text(`tabScope.${entity}`, {
          entity: text(`entity.${from}`),
        })}
      >
        {onCreate && (
          <Button variant='contrast' onClick={onCreate}>
            <Plus />
            {text('newRecord', { entity: text(`entity.${toText(entity)}`) })}
          </Button>
        )}
      </TabHeading>
      {!records.length ? (
        <p className={CARD_EMPTY}>{text(empty ?? 'noRecords')}</p>
      ) : (
        <>
          {entity === 'contacts' ? contactList(ordered) : recordList(ordered)}
          <AutoLoadMore
            hasMore={more.hasMore}
            loading={more.loading}
            onLoad={() => void more.loadMore()}
            failed={more.failed}
          />
          {departed.length > 0 && (
            <div className='space-y-3 pt-1'>
              <h4 className='text-xs font-medium text-muted-foreground'>
                {text('leftCompany')}
                <span className='ml-1 tabular-nums'>{departed.length}</span>
              </h4>
              <div className='text-muted-foreground'>
                {contactList(departed)}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
  // Contacts open in the drawer the way tasks do, so a phone number or
  // a job title is corrected without leaving the company.
  function contactList(list: CrmRecord[]): ReactElement {
    return (
      <ul className={CARD_LIST}>
        {list.map((r) => (
          <ContactItem
            key={r.id}
            contact={r}
            leading={!left(r) && <PrimaryStar contact={r} siblings={records} />}
          />
        ))}
      </ul>
    );
  }
  // Any other related record (a company's deals, its leads) as a row of
  // its name and, muted beside it, the columns that say something about it.
  function recordList(list: CrmRecord[]): ReactElement {
    const filled = (r: CrmRecord, key: string): boolean =>
      r[key] !== null && r[key] !== undefined && r[key] !== '';
    // Its state (and a document's kind) as a tag beside the name; the rest
    // muted under it.
    const tagged = (key: string): boolean =>
      key === 'stage' ||
      key === 'status' ||
      (entity === 'salesDocuments' && key === 'kind');
    return (
      <ul className={CARD_LIST}>
        {list.map((r) => (
          <RelatedItem
            key={r.id}
            entity={entity}
            record={r}
            // Its own name: the record whose tab it is goes without saying.
            title={toText(r.name) || recordTitle(entity, r, names)}
            tag={columns
              .filter((key) => tagged(key) && filled(r, key))
              .map((key) =>
                key === 'kind' ? (
                  <KindTag key={key} value={r[key]} />
                ) : (
                  <Value
                    key={key}
                    record={r}
                    field={fieldDef(key)}
                    lookup={names}
                  />
                ),
              )}
            details={columns
              .filter((key) => key !== 'name' && !tagged(key) && filled(r, key))
              .map((key) => (
                // The owner led by the particulars' own icon for it; a
                // document's total with its currency, as its list shows it.
                <span key={key} className='flex items-center gap-1 tabular-nums'>
                  {key === 'ownerId' ? <FieldIcon field={key} /> : null}
                  {key === 'total' ? (
                    money(r[key], toText(r.currency), language)
                  ) : (
                    <Value record={r} field={fieldDef(key)} lookup={names} />
                  )}
                </span>
              ))}
          />
        ))}
      </ul>
    );
  }
}

// A related list of a kind the record's detail read does not carry (a deal's
// sales documents, a company's sales documents and payments): its first page
// read from the list endpoint narrowed to the record, then grown page by page
// by RelatedList's own list. A record links them through one option of the
// list (opportunityId, companyId, contactId), which the server filters on.
export function ReferenceList({
  entity,
  from,
  reference,
  id,
  onCreate,
  empty,
}: {
  entity: Entity;
  from: Entity;
  // The list option narrowing it to the record.
  reference: 'opportunityId' | 'companyId' | 'contactId';
  id: string;
  onCreate?: () => void;
  empty?: string;
}): ReactElement {
  const { text } = useCrmText();
  const api = useCrmApi();
  const scopeKey = useCrmScopeKey();
  const base = `${entity}?${reference}=${encodeURIComponent(id)}`;
  const path = `${base}&pageSize=${String(PAGE_SIZE)}`;
  const first = useQuery({
    queryKey: [...scopeKey, path],
    queryFn: () => api<ListData>(path),
    staleTime: 15000,
  });
  // The heading alone while the first page is on its way, or failed: with
  // records, RelatedList draws it.
  if (!first.data)
    return (
      <div className='space-y-3'>
        <TabHeading
          scope={text(`tabScope.${entity}`, {
            entity: text(`entity.${from}`),
          })}
        />
        {first.isPending ? (
          <p className={CARD_EMPTY}>{text('loading')}</p>
        ) : (
          <ErrorNotice error={first.error} />
        )}
      </div>
    );
  return (
    <RelatedList
      entity={entity}
      from={from}
      records={first.data.data}
      total={first.data.meta.total}
      base={base}
      titles={first.data.meta.titles}
      onCreate={onCreate}
      empty={empty}
    />
  );
}

// A related record's row: its name and state, what else says something
// about it muted at the row's end; the whole row opens it, in the page's
// drawer or its full page, as a contact's row does.
function RelatedItem({
  entity,
  record,
  title,
  tag,
  details,
}: {
  entity: Entity;
  record: CrmRecord;
  title: string;
  tag: ReactNode;
  details: ReactNode[];
}): ReactElement {
  const link = useRecordLink(entity, toText(record.id));
  return (
    <li className='@container'>
      {/* One line: the name and its state, and what else there is, muted,
          at the row's end; the name gives way first. Where that leaves it no
          room (a phone, a drawer) it takes lines of its own, with the rest
          under it; the row's own width decides, not the screen's. */}
      <Link
        className='flex min-w-0 flex-col gap-1.5 px-4 py-3 transition-colors hover:bg-hover @xl:flex-row @xl:items-center @xl:gap-3'
        {...link}
      >
        <span className='flex min-w-0 flex-wrap items-center gap-2 @xl:flex-nowrap'>
          <span
            className='line-clamp-2 basis-full text-sm font-medium @xl:line-clamp-1 @xl:basis-auto'
            title={title}
          >
            {title}
          </span>
          {tag}
        </span>
        {details.length ? (
          <span className='flex shrink-0 flex-wrap gap-x-3 gap-y-1 text-xs whitespace-nowrap text-muted-foreground tabular-nums @xl:ml-auto'>
            {details}
          </span>
        ) : null}
      </Link>
    </li>
  );
}

// A contact's or a deal's company, a card of its own under the record's:
// the record's company field, then what the company is, read only (it is
// edited on its own page), when the reader may read it.
export function CompanyCard({
  id,
  picker,
  standing = [],
  title,
  signals = false,
}: {
  id?: string;
  // A deal's: the company's latest signal as a row of its own, the company
  // page's Signals card being where the rest are.
  signals?: boolean;
  // Its heading where "Company" is not what the record calls it (a task's
  // linked company).
  title?: string;
  // The record's own company field, which picks or changes it; without
  // one (an approval's, whose company is its deal's), the company's name
  // opening it.
  picker?: ReactElement;
  // The record's own rows about the company (a contact's job title there),
  // shown once it has one.
  standing?: ReactElement[];
}): ReactElement | null {
  const { text } = useCrmText();
  const { data: meta } = useMetadata();
  // The list's rows (the query gives its data alone): this one company,
  // through the reader's own access.
  const { data } = useCrmQuery<CrmRecord[]>(
    `companies?ids=${encodeURIComponent(id ?? '')}`,
    Boolean(id),
  );
  const company = id ? data?.[0] : undefined;
  if (!company || !meta)
    return picker ? (
      <InfoGroup title={title ?? text('contactGroups.company')}>
        {picker}
        {id ? standing : null}
      </InfoGroup>
    ) : null;
  const fieldOf = (key: string): Field =>
    meta.definitions.companies.fields.find((f) => f.key === key) ?? {
      key,
      type: 'text',
    };
  const may = (key: string): boolean =>
    mayEditField(meta, 'companies', company, key);
  const field = (key: string): ReactElement => (
    <RelatedField key={key} entity='companies' record={company} field={key} />
  );
  return (
    <InfoGroup title={title ?? text('contactGroups.company')}>
      {picker ?? (
        <InfoRow field='companyId' label={text('fields.companyName')}>
          <div className='px-2 py-1.5 text-sm'>
            <RecordLink
              entity='companies'
              record={{ id: toText(company.id), name: toText(company.name) }}
            />
          </div>
        </InfoRow>
      )}
      {standing}
      {/* In the company page's order: its status, then its profile, and
          last its introduction; each changed here as on the company's own
          page by whoever may change the company. */}
      {field('status')}
      <InfoRow field='website' label={text('fields.website')}>
        <WebsiteField
          entity='companies'
          record={company}
          editable={may('website')}
          label={text('fields.website')}
        />
      </InfoRow>
      <InfoRow field='linkedin' label={text('fields.linkedin')}>
        <WebsiteField
          entity='companies'
          field='linkedin'
          record={company}
          editable={may('linkedin')}
          label={text('fields.linkedin')}
        />
      </InfoRow>
      {['industry', 'employees'].map(field)}
      <InfoRow field='annualRevenue' label={text('fields.annualRevenue')}>
        <MoneyField
          entity='companies'
          record={company}
          amountKey='annualRevenue'
          editable={may('annualRevenue')}
          label={text('fields.annualRevenue')}
          placeholder={toText(text('amountPlaceholder'))}
        />
      </InfoRow>
      <InfoRow field='location' label={text('location')}>
        <LocationField
          entity='companies'
          record={company}
          editable={may('country')}
          label={text('location')}
          countries={fieldOf('country').options ?? []}
        />
      </InfoRow>
      {signals && (
        <LatestSignalRow
          companyId={toText(company.id)}
          companyName={toText(company.name)}
        />
      )}
      {/* The administrator's own fields, as the company's Profile ends. */}
      <CustomFieldRows entity='companies' record={company} editable />
      {field('description')}
    </InfoGroup>
  );
}

// One field of a record shown beside another (the company, deal and lead
// cards): changed in place, as on that record's own page, by whoever may
// change it (mayEditField); read only otherwise.
function RelatedField({
  entity,
  record,
  field: key,
}: {
  entity: Entity;
  record: CrmRecord;
  field: string;
}): ReactElement {
  const { text } = useCrmText();
  const { data: meta } = useMetadata();
  const label = text(fieldLabelKey(entity, key));
  return (
    <InfoRow field={key} label={label}>
      <InlineField
        entity={entity}
        record={record}
        field={
          meta?.definitions[entity].fields.find((f) => f.key === key) ?? {
            key,
            type: 'text',
          }
        }
        editable={mayEditField(meta, entity, record, key)}
        label={label}
        hint
        // A long text previews here and opens beside the column.
        longText='popover'
      />
    </InfoRow>
  );
}

// A task's lead, a card of its own under the task's: the task's lead
// field, then where the lead stands and how to reach its person, read only,
// when the reader may read it.
export function LeadCard({
  id,
  picker,
}: {
  id: string;
  // The task's own lead field, which picks or changes it.
  picker: ReactElement;
}): ReactElement {
  const { text } = useCrmText();
  const { data: meta } = useMetadata();
  const { data } = useCrmQuery<CrmRecord[]>(
    `leads?ids=${encodeURIComponent(id)}`,
  );
  const lead = data?.[0];
  return (
    <InfoGroup title={text('taskGroups.lead')}>
      {picker}
      {lead && meta ? (
        <>
          {/* Where it stands, read only: a lead's status moves by its own
              rules (a reason to close it, a conversion) on its page. */}
          <InfoRow
            field='status'
            label={text(fieldLabelKey('leads', 'status'))}
          >
            <div className='px-2 py-1.5 text-sm'>
              <Value
                record={lead}
                field={
                  meta.definitions.leads.fields.find(
                    (f) => f.key === 'status',
                  ) ?? { key: 'status', type: 'text' }
                }
              />
            </div>
          </InfoRow>
          {/* Its company is in its name already ("Person / Company"); what
              the lead said, last, read whole beside the column. */}
          {['phone', 'email', 'ownerId', 'message'].map((key) => (
            <RelatedField key={key} entity='leads' record={lead} field={key} />
          ))}
        </>
      ) : null}
    </InfoGroup>
  );
}

// An approval's deal, a card of its own under the approval's: the
// approval's deal field, then where the deal stands, read only, when the
// reader may read it; then the deal's company, in a card of its own.
export function DealCard({
  id,
  picker,
  title,
  companyTitle,
}: {
  id?: string;
  // Its heading where "Opportunity" is not what the record calls it (a
  // task's linked deal).
  title?: string;
  // Likewise its company card's (a task's linked company).
  companyTitle?: string;
  // The approval's own deal field, which picks or changes it.
  picker: ReactElement;
}): ReactElement {
  const { text } = useCrmText();
  const { data: meta } = useMetadata();
  const { data } = useCrmQuery<CrmRecord[]>(
    `opportunities?ids=${encodeURIComponent(id ?? '')}`,
    Boolean(id),
  );
  const deal = id ? data?.[0] : undefined;
  const api = useCrmApi();
  const refresh = useRefresh();
  return (
    <>
      <InfoGroup title={title ?? text('approvalGroups.deal')}>
        {picker}
        {deal && meta ? (
          <>
            {/* Each changed here as on the deal's own page by whoever may
                change the deal: its stage clearing the outcomes' fields as
                there, its amount with its currency. */}
            <InfoRow field='stage' label={text('fields.stage')}>
              <StageField
                entity='opportunities'
                record={deal}
                field='stage'
                editable={mayEditField(meta, 'opportunities', deal, 'stage')}
                title={toText(deal.name)}
                onSave={async (values) => {
                  await api(`opportunities/${toText(deal.id)}`, 'PATCH', {
                    lostReason: null,
                    pauseReason: null,
                    resumeAt: null,
                    ...values,
                  });
                  await refresh();
                }}
              />
            </InfoRow>
            <RelatedField
              entity='opportunities'
              record={deal}
              field='businessType'
            />
            <InfoRow field='amount' label={text('fields.amount')}>
              <MoneyField
                entity='opportunities'
                record={deal}
                amountKey='amount'
                editable={mayEditField(meta, 'opportunities', deal, 'amount')}
                label={text('fields.amount')}
                placeholder={toText(text('amountPlaceholder'))}
              />
            </InfoRow>
            {['expectedCloseAt', 'ownerId', 'description'].map((key) => (
              <RelatedField
                key={key}
                entity='opportunities'
                record={deal}
                field={key}
              />
            ))}
          </>
        ) : null}
      </InfoGroup>
      {/* The deal's company, as a contact's page shows its own. */}
      {deal?.companyId ? (
        <CompanyCard id={toText(deal.companyId)} title={companyTitle} />
      ) : null}
    </>
  );
}

// One contact on a record's contacts tab: a row that opens the contact in
// the page's drawer (its full page on a phone or in a new tab), where its
// fields are edited, the way a task does in the tasks tab. The
// star and the opportunity's role and remove control sit beside the link
// rather than inside it, so using them does not also open the contact.
function ContactItem({
  contact,
  leading,
  trailing,
}: {
  contact: CrmRecord;
  // What sits before the name (the company page's primary star) and at the
  // row's end (the opportunity page's role and remove control).
  leading?: ReactNode;
  trailing?: ReactNode;
}): ReactElement {
  const contactLink = useRecordLink('contacts', toText(contact.id));
  const summary = ['jobTitle', 'phone', 'email']
    .map((key) => toText(contact[key]))
    .filter(Boolean);
  return (
    <li>
      {/* The shading covers the star too, so the row reads as one unit. */}
      <div className='flex items-center gap-2.5 px-4 transition-colors hover:bg-hover'>
        {leading ? (
          <span className='flex shrink-0 items-center'>{leading}</span>
        ) : null}
        <Link className='min-w-0 flex-1 py-3 text-left' {...contactLink}>
          {/* One line: the name, then what else there is, muted, cut
              where the row ends (whole on hover). */}
          <span className='flex min-w-0 items-baseline gap-3'>
            <span className='flex max-w-[60%] shrink-0 items-center gap-1'>
              <span
                className='truncate text-sm font-medium'
                title={toText(contact.name)}
              >
                {toText(contact.name)}
              </span>
            </span>
            {summary.length ? (
              <span
                className='min-w-0 truncate text-xs text-muted-foreground tabular-nums'
                title={summary.join('  ')}
              >
                {summary.map((value, index) => (
                  <span key={value} className={index ? 'ml-3' : undefined}>
                    {value}
                  </span>
                ))}
              </span>
            ) : null}
          </span>
        </Link>
        {trailing ? (
          <span className='flex shrink-0 items-center justify-center'>
            {trailing}
          </span>
        ) : null}
      </div>
    </li>
  );
}

// The people on an opportunity and their roles. Rows edit in place — the
// role is a dropdown, a row can be removed after confirming — and a new row
// is added from the company's contacts not yet listed.
const contactRoles = [
  'decisionMaker',
  'champion',
  'evaluator',
  'influencer',
  'user',
  'blocker',
  'other',
];

export function OpportunityContacts({
  record,
  editable,
  contacts: firstPage,
  contactsTotal,
  names,
  onSave,
  onCreate,
}: {
  record: CrmRecord;
  editable: boolean;
  // The company's contacts, the first page read with the deal: who can be
  // on it. The rest come on request.
  contacts: CrmRecord[];
  contactsTotal?: number;
  names: Record<string, string>;
  onSave: (values: Data) => Promise<void>;
  onCreate?: () => void;
}): ReactElement {
  const { text } = useCrmText();
  const more = useMore(
    record.companyId
      ? `contacts?companyId=${toText(record.companyId)}`
      : undefined,
    { data: firstPage, total: contactsTotal ?? firstPage.length },
  );
  const contacts = more.records;
  const [removing, setRemoving] = useState<string>();
  // Joining asks for the role first: a person on a deal without one is a
  // record that says nothing.
  const [joining, setJoining] = useState<CrmRecord>();
  const [joinRole, setJoinRole] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  const list = rows(record.contacts as unknown[]).map((c) => ({
    contactId: toText(c.contactId),
    role: toText(c.role || 'other'),
  }));
  const contactsOf = contacts.filter((c) => c.companyId === record.companyId);
  const nameOf = (id: string): string =>
    toText(contactsOf.find((c) => c.id === id)?.name) ||
    names[id] ||
    text('entities.contacts');
  const candidates = contactsOf.filter(
    (c) =>
      !list.some((item) => item.contactId === c.id) &&
      c.employed !== false &&
      c.employed !== 0,
  );
  const roleChoices = contactRoles.map((v) => ({
    value: v,
    label: text(`options.${v}`),
  }));
  const commit = async (next: typeof list): Promise<void> => {
    setBusy(true);
    setError(undefined);
    try {
      await onSave({ contacts: next });
      setRemoving(undefined);
      setJoining(undefined);
      setJoinRole('');
    } catch (cause) {
      setError(cause);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className='space-y-4'>
      <ErrorNotice error={error} />
      <TabHeading scope={text('tabScope.dealContacts')}>
        {onCreate && (
          <Button variant='contrast' onClick={onCreate}>
            <Plus />
            {text('newRecord', { entity: text('entity.contacts') })}
          </Button>
        )}
      </TabHeading>
      <div className='space-y-2'>
        <h4 className='text-xs font-medium text-muted-foreground'>
          {text('onThisOpportunity')}
          <span className='ml-1 tabular-nums'>{list.length}</span>
        </h4>
        {!list.length ? (
          <p className={CARD_EMPTY}>{text('noContacts')}</p>
        ) : (
          // The same expandable rows as the company's contacts tab, with the
          // role (and a remove control) where that tab has its star.
          <ul className={CARD_LIST}>
            {list.map((item) => {
              // A contact the lookup lacks (not readable) still gets a row,
              // with only its name.
              const contact: CrmRecord = contactsOf.find(
                (c) => c.id === item.contactId,
              ) ?? {
                id: item.contactId,
                name: nameOf(item.contactId),
                ownerId: '',
                createdById: '',
                createdAt: '',
                updatedAt: '',
              };
              return (
                <ContactItem
                  key={item.contactId}
                  contact={contact}
                  leading={
                    <PrimaryStar contact={contact} siblings={contactsOf} />
                  }
                  trailing={
                    <span className='flex items-center gap-1'>
                      <span className='flex'>
                        {editable ? (
                          <Choice
                            variant='tag'
                            label={text('fields.role')}
                            value={item.role}
                            disabled={busy}
                            choices={roleChoices}
                            onChange={(v) =>
                              void commit(
                                list.map((c) =>
                                  c.contactId === item.contactId
                                    ? { ...c, role: v }
                                    : c,
                                ),
                              )
                            }
                          />
                        ) : item.role ? (
                          <StatusBadge tone='muted'>
                            {text(`options.${item.role}`)}
                          </StatusBadge>
                        ) : null}
                      </span>
                      {editable && (
                        <Button
                          size='icon-sm'
                          variant='ghost'
                          className='text-muted-foreground hover:text-destructive'
                          aria-label={`${toText(text('remove'))} ${nameOf(item.contactId)}`}
                          disabled={busy}
                          onClick={() => setRemoving(item.contactId)}
                        >
                          <X />
                        </Button>
                      )}
                    </span>
                  }
                />
              );
            })}
          </ul>
        )}
      </div>
      {/* The company's other people: one click brings any of them onto the
          deal, with a role to set afterwards. Those who have left are not
          offered. */}
      <div className='space-y-2 pt-2'>
        <h4 className='text-xs font-medium text-muted-foreground'>
          {text('otherCompanyContacts')}
          <span className='ml-1 tabular-nums'>
            {candidates.length + (more.total - contacts.length)}
          </span>
        </h4>
        {!candidates.length && !more.hasMore ? (
          <p className={CARD_EMPTY}>{text('noContacts')}</p>
        ) : (
          <ul className={CARD_LIST}>
            {candidates.map((c) => (
              <ContactItem
                key={c.id}
                contact={c}
                leading={<PrimaryStar contact={c} siblings={contactsOf} />}
                trailing={
                  editable ? (
                    <Button
                      size='sm'
                      variant='outline'
                      disabled={busy}
                      onClick={() => setJoining(c)}
                    >
                      <Plus />
                      {text('addToOpportunity')}
                    </Button>
                  ) : null
                }
              />
            ))}
          </ul>
        )}
        <AutoLoadMore
          hasMore={more.hasMore}
          loading={more.loading}
          onLoad={() => void more.loadMore()}
          failed={more.failed}
        />
      </div>
      {joining && (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open && !busy) setJoining(undefined);
          }}
        >
          <DialogContent showCloseButton={false} className='sm:max-w-sm'>
            <DialogHeader>
              <DialogTitle>
                {text('joinOpportunityTitle', { name: toText(joining.name) })}
              </DialogTitle>
              <DialogDescription>
                {text('joinOpportunityHint')}
              </DialogDescription>
            </DialogHeader>
            <div className='grid gap-1.5 text-sm'>
              {text('fields.role')}
              <Choice
                label={text('fields.role')}
                value={joinRole}
                choices={roleChoices}
                onChange={setJoinRole}
              />
            </div>
            <DialogFooter>
              <Button
                variant='outline'
                disabled={busy}
                onClick={() => setJoining(undefined)}
              >
                {text('cancel')}
              </Button>
              <Button
                disabled={busy || !joinRole}
                onClick={() =>
                  void commit([
                    ...list,
                    { contactId: toText(joining.id), role: joinRole },
                  ])
                }
              >
                {busy ? text('saving') : text('confirm')}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
      {removing && (
        <ConfirmDialog
          title={text('removeContactTitle', { name: nameOf(removing) })}
          description={text('removeContactHint')}
          busy={busy}
          onCancel={() => setRemoving(undefined)}
          onConfirm={() =>
            void commit(list.filter((c) => c.contactId !== removing))
          }
        />
      )}
    </div>
  );
}

// The primary-contact star beside a contact's name: filled on the primary,
// outlined on the others, a click (with confirmation) moves it. The server
// clears the previous primary, so only one is ever lit. Read-only, and only
// shown when lit, for users who cannot edit contacts.
function PrimaryStar({
  contact,
  siblings,
}: {
  contact: CrmRecord;
  // The company's contacts, to name the primary being replaced.
  siblings: CrmRecord[];
}): ReactElement | null {
  const { text } = useCrmText();
  const { data: meta } = useMetadata();
  const api = useCrmApi();
  const refresh = useRefresh();
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  const canStar = Boolean(meta?.permissions.contacts.update);
  const currentPrimary = siblings.find((r) => r.primary && r.id !== contact.id);
  const toggle = async (): Promise<void> => {
    setBusy(true);
    setError(undefined);
    try {
      await api(`contacts/${toText(contact.id)}`, 'PATCH', {
        primary: !contact.primary,
      });
      await refresh();
      setAsking(false);
    } catch (cause) {
      // Demo Mode reports its refusal itself; any other stays in the
      // dialog, to try again or cancel.
      if (isDemoReadOnlyError(cause)) setAsking(false);
      else setError(cause);
    } finally {
      setBusy(false);
    }
  };
  if (!canStar)
    return contact.primary ? (
      <Star
        className='m-1 size-3.5 fill-primary text-primary'
        aria-label={text('companyPrimary')}
      >
        <title>{text('companyPrimary')}</title>
      </Star>
    ) : null;
  return (
    <>
      <Button
        variant='ghost'
        size='icon-xs'
        title={text(contact.primary ? 'companyPrimary' : 'setPrimary')}
        aria-label={text(contact.primary ? 'unsetPrimary' : 'setPrimary')}
        aria-pressed={Boolean(contact.primary)}
        className='size-auto rounded-sm p-1 text-muted-foreground/50 hover:bg-transparent hover:text-primary'
        onClick={() => setAsking(true)}
      >
        <Star
          className={
            contact.primary ? 'size-3.5 fill-primary text-primary' : 'size-3.5'
          }
        />
      </Button>
      {asking && (
        <ConfirmDialog
          title={text(
            contact.primary ? 'unsetPrimaryTitle' : 'setPrimaryTitle',
          )}
          description={
            contact.primary
              ? text('unsetPrimaryDetail', { name: toText(contact.name) })
              : currentPrimary
                ? text('replacePrimaryDetail', {
                    name: toText(contact.name),
                    previous: toText(currentPrimary.name),
                  })
                : text('setPrimaryDetail', { name: toText(contact.name) })
          }
          busy={busy}
          error={error}
          onCancel={() => {
            setError(undefined);
            setAsking(false);
          }}
          onConfirm={() => void toggle()}
        />
      )}
    </>
  );
}

// One approval on an opportunity's approvals tab: a timeline entry that
// opens the approval in the page's drawer, the way a task does, where
// it is edited and decided.
export function ApprovalItem({ approval }: { approval: Data }): ReactElement {
  const { text } = useCrmText();
  const approvalLink = useRecordLink('approvals', toText(approval.id));
  const { data: meta } = useMetadata();
  const status = toText(approval.status);
  const mine = Boolean(meta && approval.approverId === meta.userId);
  const nameOf = (id: unknown): string =>
    meta?.users.find((u) => u.id === toText(id))?.name ?? '';
  const name = toText(approval.name);
  // One line, as a related deal's row: its topic, name and status, whose
  // side the reader is on, and who asks and who decides, muted at the
  // row's end, each by an icon (the label on hover). Where that leaves the
  // name no room (a phone, a drawer) it takes lines of its own, with the
  // rest under it; the row's own width decides, not the screen's.
  return (
    <li className='@container'>
      <Link
        className='flex min-w-0 flex-col gap-1.5 px-4 py-3 transition-colors hover:bg-hover @xl:flex-row @xl:items-center @xl:gap-3'
        {...approvalLink}
      >
        <span className='flex min-w-0 flex-wrap items-center gap-2 @xl:flex-nowrap'>
          <KindTag value={approval.topic} />
          <span
            className='order-first line-clamp-2 basis-full text-sm font-medium @xl:order-none @xl:line-clamp-1 @xl:basis-auto'
            title={name}
          >
            {name}
          </span>
          <Status value={approval.status} />
          {/* Which side of the request the reader is on: it is theirs to
              decide, or theirs to wait for. */}
          {mine && (
            <StatusBadge tone={status === 'pending' ? 'info' : 'neutral'}>
              {text(status === 'pending' ? 'yourDecision' : 'youApprove')}
            </StatusBadge>
          )}
        </span>
        <span className='flex shrink-0 flex-wrap gap-x-3 gap-y-1 text-xs whitespace-nowrap text-muted-foreground @xl:ml-auto'>
          {(
            [
              ['fields.applicant', approval.ownerId, User],
              ['fields.approverId', approval.approverId, ShieldCheck],
            ] as const
          ).map(([label, id, Icon]) =>
            id ? (
              <span
                key={label}
                className='flex items-center gap-1'
                title={toText(text(label))}
              >
                <Icon
                  className='size-3.5 shrink-0'
                  aria-label={toText(text(label))}
                />
                {nameOf(id)}
              </span>
            ) : null,
          )}
        </span>
      </Link>
    </li>
  );
}
