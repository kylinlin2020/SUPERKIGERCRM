import { isDemoReadOnlyError } from '#lib/demo-mode';
import { CustomFieldRows } from '#components/crm/custom-fields';
import { MoneyField } from '../components/crm/money-field.js';
import { fieldLabelKey, toText } from '../components/crm/api.js';
import { useState, type ReactElement } from 'react';
import {
  Link,
  Outlet,
  useLocation,
  useNavigate,
  useParams,
} from 'react-router';
import { Sheet, SheetContent, SheetTitle } from '#components/ui/sheet';
import { recordOf } from '../components/crm/record-route.js';
import {
  RecordDrawerContext,
  useRecordDrawer,
  resolveTab,
  useDetailTab,
  useRecordDrawerState,
  type RecordDrawerApi,
} from '../components/crm/record-drawer.js';
import {
  ArrowRightLeft,
  Ellipsis,
  History,
  Mail,
  Maximize2,
  MessageCircle,
  Paperclip,
  Plus,
  SquareCheckBig,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import { Button, buttonVariants } from '#components/ui/button';
import { useFollowUpRequest } from '../components/crm/follow-up-request.js';
import { LocationField } from '../components/crm/location-field.js';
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
  useCrmQuery,
  MoreVersion,
  useMore,
  useCrmText,
  useMetadata,
  useRefresh,
  rows,
  arrayValues,
  errorCode,
  type Entity,
  type Data,
  type Detail,
  type Field,
  type CrmRecord,
} from '../components/crm/api.js';
import {
  CrmFrame,
  Loading,
  ErrorNotice,
  RecordLink,
  Status,
} from '../components/crm/common.js';
import {
  EvaluateButton,
  EvaluationStatus,
} from '../components/crm/evaluation-status.js';
import {
  ClaimButton,
  PoolTag,
  ReleaseDialog,
} from '../components/crm/lead-pool.js';
import {
  canClaim,
  canRelease,
  inPool,
} from '../components/crm/lead-pool-rules.js';
import { UploadZone } from '../components/crm/attachments.js';
import { useCommentFileList } from '../components/crm/comment-uploads.js';
import EntityDetail from './crm-entity-detail.js';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from '#components/ui/dropdown-menu';
import { InlineField } from '../components/crm/inline.js';
import { useAnnounceRecord } from '../components/crm/current-record.js';
import { useRecordBreadcrumb } from '../components/crm/record-breadcrumb.js';
import { emailsOf, useMailSetup } from '../components/crm/mail.js';
import { deferred } from '../components/crm/deferred.js';
import {
  InfoRow,
  WebsiteField,
  Copyable,
  InfoGroup,
  RecordTimes,
} from '../components/crm/record-info.js';
import {
  DetailTabBar,
  MailCount,
  AfterSlash,
  DetailColumns,
  TabHeading,
} from '../components/crm/record-layout.js';
import { RecordAttachments } from '../components/crm/record-attachments.js';
import { HistoryFeed } from '../components/crm/timeline/history-feed.js';

const RecordWhatsAppPanel = deferred(
  async () =>
    (await import('../components/crm/whatsapp/record-tab.js'))
      .RecordWhatsAppPanel,
);

const TaskCards = deferred(
  async () => (await import('../components/crm/task-list.js')).TaskCards,
);

const RecordForm = deferred(
  async () => (await import('../components/crm/form.js')).RecordForm,
);

const ConvertDialog = deferred(
  async () => (await import('../components/crm/conversion.js')).ConvertDialog,
);

const LeadDuplicates = deferred(
  async () => (await import('../components/crm/lead-merge.js')).LeadDuplicates,
);

const RecordMailPanel = deferred(
  async () =>
    (await import('../components/crm/record-mail.js')).RecordMailPanel,
);

const drawerEntities: Entity[] = [
  'leads',
  'companies',
  'contacts',
  'opportunities',
  'tasks',
  'approvals',
  'salesDocuments',
  'payments',
  'products',
];

export default function CrmDetailPage(): ReactElement {
  const params = useParams();
  const { pathname } = useLocation();
  const { opened, open, close } = useRecordDrawerState();
  // The kind is the route's own (one a kind, record-route.ts), read from the
  // path; the id is the route's parameter.
  const entity = recordOf(pathname)?.entity;
  const key = `${toText(entity)}/${toText(params.id)}`;
  // The route can render once more with empty params while it is being left
  // (after a delete); without both there is nothing to load.
  if (!entity || !params.id) return <></>;
  return (
    <RecordDrawerContext.Provider value={{ open, close, inDrawer: false }}>
      {entity === 'leads' ? (
        <LeadDetail key={key} id={params.id} />
      ) : (
        <EntityDetail key={key} entity={entity} id={params.id} />
      )}
      <RecordDrawer target={opened} open={open} close={close} />
      {/* The tab's child route (crm-record-tab) draws nothing; the page
          shows the tab its address names. */}
      <Outlet />
    </RecordDrawerContext.Provider>
  );
}

// A record's left column alone (its heading, actions and tabs, without the
// particulars), drawn as the drawer draws a record and opened on its
// timeline at `focus` when given: the inbox's pane, where an AI card is
// handled in its record's story and a notification's record is read. Links in it open the drawer of the page
// around it.
export function RecordPane({
  entity,
  id,
  focus,
}: {
  entity: Entity;
  id: string;
  focus?: string;
}): ReactElement {
  const page = useRecordDrawer();
  const noop = (): void => undefined;
  return (
    <RecordDrawerContext.Provider
      value={{
        open: page?.open ?? noop,
        close: page?.close ?? noop,
        inDrawer: true,
        bare: true,
        focus,
      }}
    >
      {entity === 'leads' ? (
        <LeadDetail id={id} />
      ) : (
        <EntityDetail entity={entity} id={id} />
      )}
    </RecordDrawerContext.Provider>
  );
}

// The drawer a detail page or the workspace opens records in: the same
// detail component as the full page, over the page the reader came from.
// Links inside it replace what it shows (the back button steps back through
// them), and the toolbar offers the full page.
export function RecordDrawer({
  target,
  open,
  close,
}: {
  target: string;
  open: RecordDrawerApi['open'];
  close: () => void;
}): ReactElement {
  const { text } = useCrmText();
  const [entity, id] = target.split('/') as [Entity, string | undefined];
  const valid = Boolean(id) && drawerEntities.includes(entity);
  return (
    <Sheet open={valid} onOpenChange={(next) => !next && close()}>
      <SheetContent
        side='right'
        showCloseButton={false}
        // The primitive sizes a right sheet with side-scoped classes, so the
        // wider drawer has to override them at the same specificity. Its body
        // is on the page's tint, so a record reads the same here as on its
        // page: the particulars' white card, the tabs on the tint; its bar
        // stays white.
        className='crm-record-drawer gap-0 overflow-y-auto bg-background p-0 data-[side=right]:w-full data-[side=right]:sm:max-w-none data-[side=right]:md:w-[72vw] data-[side=right]:lg:w-[64vw] data-[side=right]:xl:w-[56vw] data-[side=right]:2xl:max-w-[1100px]'
      >
        {valid && (
          <RecordDrawerContext.Provider value={{ open, close, inDrawer: true }}>
            <div className='sticky top-0 z-10 flex items-center gap-2 border-b bg-popover/95 px-4 py-2 backdrop-blur'>
              <SheetTitle className='flex-1 text-sm text-muted-foreground'>
                {text(`entities.${toText(entity)}`)}
              </SheetTitle>
              <Button
                variant='ghost'
                size='sm'
                nativeButton={false}
                render={<Link to={`/${toText(entity)}/${toText(id)}`} />}
              >
                <Maximize2 />
                {text('openFullPage')}
              </Button>
              <Button
                variant='ghost'
                size='icon-sm'
                aria-label={text('close')}
                onClick={close}
              >
                <X />
              </Button>
            </div>
            {entity === 'leads' ? (
              <LeadDetail key={target} id={toText(id)} />
            ) : (
              <EntityDetail key={target} entity={entity} id={toText(id)} />
            )}
          </RecordDrawerContext.Provider>
        )}
      </SheetContent>
    </Sheet>
  );
}

// The lead's particulars in groups, each under its heading (its original
// message heads the tab column instead): how the lead stands (after owner and status), the
// person, their company. Name and
// company head the page as well and lead their groups here too, so the
// column reads whole on its own. When it came and last changed close the
// column as a group of their own.
const leadGroups = [
  ['general', ['source']],
  ['contact', ['name', 'gender', 'jobTitle', 'phone', 'email', 'linkedin']],
  [
    'company',
    [
      'company',
      'website',
      'industry',
      'employees',
      'annualRevenue',
      'location',
      'companyDescription',
    ],
  ],
] as const;

type LeadField = (typeof leadGroups)[number][1][number];

// Under the Company heading its fields drop the word: "Name", not "Company
// name". The region's three parts and the street address share one row,
// the location.
const groupLabels: Partial<Record<LeadField, string>> = {
  location: 'location',
  company: 'fields.companyName',
  companyDescription: 'fields.companyIntro',
};

function LeadDetail({ id }: { id: string }): ReactElement {
  const {
    data: detail,
    error: loadError,
    isLoading,
    dataUpdatedAt: detailReadAt,
  } = useCrmQuery<Detail>(`leads/${toText(id)}`);
  const commentFiles = useCommentFileList('leads', id);
  const { data: meta } = useMetadata();
  const api = useCrmApi();
  const refresh = useRefresh();
  const navigate = useNavigate();
  const drawer = useRecordDrawer();
  const { text } = useCrmText();
  const mailSetup = useMailSetup();
  const [tabSlug, setTab] = useDetailTab();
  const tab =
    resolveTab(tabSlug, [
      'historyTab',
      'tasks',
      ...(mailSetup.can ? ['mail'] : []),
      ...(meta?.whatsapp?.configured ? ['whatsapp'] : []),
      'attachments',
    ]) ?? 'historyTab';
  // The tasks and the history arrive one page each with the lead;
  // these grow them from the list and history endpoints.
  const moreTasks = useMore(
    `tasks?leadId=${toText(id)}&orderBy=dueAt`,
    detail?.related.tasks
      ? {
          data: rows(detail.related.tasks) as CrmRecord[],
          total:
            detail.relatedTotals?.tasks ?? rows(detail.related.tasks).length,
          version: detailReadAt,
        }
      : undefined,
  );
  const [uploading, setUploading] = useState(false);
  // The form to open, with the names of the records it starts linked to.
  const [form, setForm] = useState<{
    entity: Entity;
    initial: Data;
    titles?: Record<string, string>;
  }>();
  // The timeline entry the page was asked to show (a waiting evaluation).
  // `at` tells a repeated click from the last one, so it scrolls again.
  const [focus, setFocus] = useState<{ id: string; at: number }>();
  // The conversation a timeline mail entry opens on the Mail tab.
  const [mailFocus, setMailFocus] = useState<string>();
  const [convert, setConvert] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState<unknown>();
  const [busy, setBusy] = useState(false);
  // The lead's title, for the assistant: a question asked from the dock on
  // this page starts its conversation from the lead (current-record.ts); not
  // from the drawer, whose backdrop covers the dock.
  const contextName = detail
    ? `${toText(detail.record.name)}${detail.record.company ? ` / ${toText(detail.record.company)}` : ''}`
    : undefined;
  useAnnounceRecord(
    detail && !drawer?.inDrawer
      ? { entity: 'leads', recordId: id, name: contextName }
      : undefined,
  );
  useRecordBreadcrumb('leads', !drawer?.inDrawer);
  // Asking the AI to follow the lead up, while it is open and the reader
  // may edit it: a button before the first suggestion, then in "More".
  const followUp = useFollowUpRequest(
    'leads',
    id,
    setError,
    Boolean(detail?.permissions.edit && detail.record.status !== 'converted'),
    // In the lead pool, nobody's for the AI to work as: once claimed.
    inPool(detail?.record),
  );
  // Giving the lead back to the lead pool, its reason asked first.
  const [releasing, setReleasing] = useState(false);
  if (isLoading || !meta) return <Loading />;
  if (!detail)
    return (
      <CrmFrame title={text('entities.leads')}>
        <ErrorNotice error={loadError} />
      </CrmFrame>
    );
  const record = detail.record;
  const definition = meta.definitions.leads;
  const editable = detail.permissions.edit;
  // Names for everything this page links to, resolved by the server with
  // the record itself.
  const names = {
    ...detail.titles,
    ...moreTasks.titles,
  };
  const field = (key: string): Field =>
    definition.fields.find((f) => f.key === key) ?? { key, type: 'text' };
  // The attachments tab's count, de-duplicated as the tab lists them.
  const attachmentCount = new Set([
    ...arrayValues(record.attachments).map(toText),
    ...rows(detail.related.tasks).flatMap((task) =>
      arrayValues(task.attachments).map(toText),
    ),
    ...commentFiles.map((file) => file.fileId),
  ]).size;
  // Soonest first, in the server's order so pages join.
  const tasks = moreTasks.records;
  const converted = record.status === 'converted';
  const patch = async (values: Data): Promise<void> => {
    await api(`leads/${toText(id)}`, 'PATCH', values);
    await refresh();
  };
  // Deleting the lead takes its lead-only tasks with it; ones that also
  // hang off a company or opportunity survive, so the confirmation can state
  // both outcomes without asking the server first.
  const cascadedTasks = tasks.filter(
    (task) => !task.companyId && !task.opportunityId,
  );
  const keptTasks = tasks.filter(
    (task) => task.companyId ?? task.opportunityId,
  );
  const inline = (key: string): ReactElement => (
    <InlineField
      entity='leads'
      record={record}
      field={field(key)}
      editable={editable}
      lookup={names}
      // As its row names it (the introduction under the Company heading),
      // which the pop-up a long text opens into is titled with too.
      label={text(groupLabels[key as LeadField] ?? fieldLabelKey('leads', key))}
      hint
      // A long text previews here and opens beside the column.
      longText='popover'
    />
  );
  const fieldRow = (key: LeadField): ReactElement => (
    <InfoRow
      key={key}
      field={key}
      label={text(groupLabels[key] ?? fieldLabelKey('leads', key))}
    >
      {key === 'location' ? (
        <LocationField
          entity='leads'
          record={record}
          editable={editable}
          label={text('location')}
          countries={field('country').options ?? []}
        />
      ) : key === 'website' || key === 'linkedin' ? (
        <WebsiteField
          field={key}
          record={record}
          editable={editable}
          label={text(`fields.${key}`)}
        />
      ) : key === 'annualRevenue' ? (
        <MoneyField
          entity='leads'
          record={record}
          amountKey='annualRevenue'
          editable={editable}
          label={text('fields.annualRevenue')}
          placeholder={toText(text('amountPlaceholder'))}
        />
      ) : (
        inline(key)
      )}
    </InfoRow>
  );
  // The timeline first, where the lead opens, without a count; the tasks,
  // mail and attachments with theirs. The tasks' icon is their menu
  // entry's.
  const tabBar = (
    <DetailTabBar
      active={tab}
      onSelect={setTab}
      tabs={[
        { name: 'historyTab', label: 'historyTab', icon: History },
        {
          name: 'tasks',
          label: 'entities.tasks',
          icon: SquareCheckBig,
          count: moreTasks.total,
        },
        // The reader's own mail with the lead, for whoever has mail.
        ...(mailSetup.can
          ? [
              {
                name: 'mail',
                label: 'mail.tab',
                icon: Mail,
                count: (
                  <MailCount
                    target={{ addresses: emailsOf([record]) }}
                    record={{ entity: 'leads', id: toText(record.id) }}
                  />
                ),
              },
            ]
          : []),
        // The lead's WhatsApp messages, once the company's number is
        // connected (components/crm/whatsapp/record-tab.tsx).
        ...(meta?.whatsapp?.configured
          ? [{ name: 'whatsapp', label: 'whatsapp.tab', icon: MessageCircle }]
          : []),
        // Attachments last, as on every record.
        {
          name: 'attachments',
          label: 'fields.attachments',
          icon: Paperclip,
          count: attachmentCount,
        },
      ]}
    />
  );
  // "name / company", both edited in place: the page's heading, atop the
  // particulars (a <div> with the heading role, since the editors bring block
  // elements an <h1> may not hold).
  const heading = (
    <div role='heading' aria-level={1} className='-ml-2 py-1.5'>
      <InlineField
        entity='leads'
        record={record}
        field={field('name')}
        editable={editable}
        label={text(fieldLabelKey('leads', 'name'))}
        size='heading'
      />
      <AfterSlash>
        <InlineField
          entity='leads'
          record={record}
          field={field('company')}
          editable={editable}
          label={text(fieldLabelKey('leads', 'company'))}
          size='heading'
        />
      </AfterSlash>
    </div>
  );
  // Everything the reader can do with the lead, right of its heading:
  // asking the AI to follow it up, converting it (the main action, last
  // before "More"), and the rarer deleting in "More" (opening to the right
  // edge's left).
  const pooled = inPool(record);
  const leadActions = pooled ? (
    // In the lead pool: said beside the heading, and claimed from here.
    // Nothing else is done with it until someone has claimed it: following
    // it up and converting it are its owner's.
    <>
      <PoolTag />
      {canClaim(meta) && <ClaimButton leadId={toText(id)} variant='contrast' />}
    </>
  ) : (
    <>
      <EvaluateButton request={followUp} />
      {editable && (
        <Button size='sm' variant='contrast' onClick={() => setConvert(true)}>
          <ArrowRightLeft />
          {text('convertShort')}
        </Button>
      )}
    </>
  );
  // Giving it back to the pool and deleting, in a "More" menu at the end
  // of the heading's line.
  const releasable = canRelease(meta, record);
  const leadMore = (detail.permissions.delete || releasable) && (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={text('moreActions')}
        className={buttonVariants({
          size: 'icon-sm',
          variant: 'ghost',
        })}
      >
        <Ellipsis />
      </DropdownMenuTrigger>
      {/* As wide as its longest item: the trigger is a small icon. */}
      <DropdownMenuContent align='end' className='w-max'>
        {releasable && (
          <DropdownMenuItem onClick={() => setReleasing(true)}>
            <Undo2 />
            {text('pool.release')}
          </DropdownMenuItem>
        )}
        {detail.permissions.delete && (
          <DropdownMenuItem
            variant='destructive'
            onClick={() => setConfirmDelete(true)}
          >
            <Trash2 />
            {text('deleteRecord', { entity: text('entity.leads') })}
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
  // Atop the particulars, where the AI's latest follow-up stands, which
  // opens it in the timeline. Not while the lead is in the pool: the
  // follow-up was its former owner's, and the next is the claimer's (its
  // entries stay on the timeline).
  const leadStatus = pooled ? null : (
    <EvaluationStatus
      recordId={id}
      request={followUp}
      onOpen={(entryId) => {
        setFocus({ id: entryId, at: Date.now() });
        setTab('historyTab');
      }}
    />
  );
  const particulars = () => (
    <>
      {/* Open leads that repeat this one, each to merge. */}
      <LeadDuplicates
        lead={record}
        onMerged={(keptId) => {
          // This lead merged away: on to the one kept, before the
          // refresh refetches a lead that no longer exists.
          if (keptId !== toText(id)) {
            if (drawer?.inDrawer) drawer.close();
            else void navigate(`/leads/${keptId}`);
          }
          void refresh();
        }}
      />
      <div className='grid gap-3'>
        {/* Who has the lead and where it stands head the next group. */}
        <InfoGroup title={text('leadGroups.general')}>
          <InfoRow field='ownerId' label={text('fields.ownerId')}>
            {/* Nobody's (the header says it is in the pool): whoever may
                    assign records chooses the owner, as any empty field
                    asks for its value; anyone else reads "Unassigned". */}
            {pooled && !(editable && meta.assign) ? (
              // In the row's padding and type, as a value read only is.
              <span className='block px-2 py-1.5 text-sm text-muted-foreground'>
                {text('pool.unassigned')}
              </span>
            ) : meta.assign && (releasable || pooled) ? (
              // Someone who may assign records picks "Unassigned" to
              // give an open lead back to the pool: through the same
              // dialog as "Release to pool", which asks why and tells
              // its owner, not a quiet edit. A pooled lead's empty
              // owner reads the same.
              <InlineField
                entity='leads'
                record={record}
                field={{ ...field('ownerId'), required: false }}
                editable={editable}
                lookup={names}
                label={text('fields.ownerId')}
                hint
                emptyLabel={toText(text('pool.unassigned'))}
                onSave={async (value) => {
                  if (value == null) setReleasing(true);
                  else await patch({ ownerId: value });
                }}
              />
            ) : (
              inline('ownerId')
            )}
          </InfoRow>
          <InfoRow field='status' label={text('fields.status')}>
            <LeadStatusField
              record={record}
              editable={editable}
              statuses={(field('status').options ?? []).map((value) => ({
                value,
                label: text(`options.${toText(value)}`, {
                  defaultValue: value,
                }),
              }))}
              reasons={(
                meta.settings.options.invalidReason ??
                field('invalidReason').options ??
                []
              ).map((value) => ({
                value,
                label: text(`options.${toText(value)}`, {
                  defaultValue: value,
                }),
              }))}
              onSave={patch}
            />
          </InfoRow>
          {converted && (
            <>
              {(
                [
                  ['companies', 'convertedCompanyId'],
                  ['contacts', 'convertedContactId'],
                  ['opportunities', 'convertedOpportunityId'],
                ] as const
              ).map(([e, key]) => (
                <InfoRow key={key} field={key} label={text(`fields.${key}`)}>
                  {/* An empty one is shown rather than dropped: "no
                              opportunity" is itself worth seeing. */}
                  <div className='px-2 py-1.5'>
                    {record[key] ? (
                      <RecordLink
                        lines='all'
                        entity={e}
                        record={{
                          id: toText(record[key]),
                          name:
                            names[toText(record[key])] ?? text(`entities.${e}`),
                        }}
                      />
                    ) : (
                      <span data-placeholder className='text-muted-foreground'>
                        —
                      </span>
                    )}
                  </div>
                </InfoRow>
              ))}
            </>
          )}
          {leadGroups[0][1].map(fieldRow)}
          <RecordTimes record={record} />
        </InfoGroup>
        {leadGroups.slice(1).map(([group, keys]) => (
          <InfoGroup key={group} title={text(`leadGroups.${group}`)}>
            {/* The contact's and the company's own fields, which the
                conversion carries to each; the company's before its
                introduction, as on a company's page. */}
            {keys.filter((key) => key !== 'companyDescription').map(fieldRow)}
            <CustomFieldRows
              entity='leads'
              from={group === 'contact' ? 'contacts' : 'companies'}
              record={record}
              editable={editable}
              patch={patch}
            />
            {(keys as readonly LeadField[]).includes('companyDescription') &&
              fieldRow('companyDescription')}
          </InfoGroup>
        ))}
      </div>
    </>
  );
  const tabContent = () => {
    if (tab === 'tasks')
      return (
        <div className='space-y-3'>
          {/* A converted lead rejects a new task server-side, so it
                  offers none. */}
          <TabHeading
            scope={text('tabScope.tasks', {
              entity: text('entity.leads'),
            })}
          >
            {!converted && Boolean(meta.permissions.tasks.create) && (
              <Button
                variant='contrast'
                onClick={() =>
                  setForm({
                    entity: 'tasks',
                    initial: { leadId: id },
                    // The lead's name, so its chip names it.
                    titles: { ...names, [id]: contextName ?? '' },
                  })
                }
              >
                <Plus />
                {text('newTask')}
              </Button>
            )}
          </TabHeading>
          {/* Drawn as the task list draws them. */}
          <TaskCards
            rows={tasks}
            titles={{ ...names, ...moreTasks.titles }}
            hasMore={moreTasks.hasMore}
            loading={moreTasks.loading}
            onLoad={() => void moreTasks.loadMore()}
            failed={moreTasks.failed}
            emptyText={text('noTasks')}
            recordId={id}
          />
        </div>
      );
    if (tab === 'mail')
      return (
        <RecordMailPanel
          target={{ addresses: emailsOf([record]) }}
          focus={mailFocus}
          record={{ entity: 'leads', id: toText(record.id) }}
        />
      );
    if (tab === 'whatsapp')
      return <RecordWhatsAppPanel entity='leads' id={toText(record.id)} />;
    if (tab === 'attachments')
      return (
        <RecordAttachments
          entity='leads'
          record={record}
          tasks={tasks}
          editable={editable}
          onError={setError}
          uploader={
            editable ? (
              <UploadZone
                entity='leads'
                record={record}
                busy={uploading}
                setBusy={setUploading}
                onError={setError}
              />
            ) : undefined
          }
        />
      );
    return (
      <HistoryFeed
        entity='leads'
        id={id}
        record={record}
        initial={{
          data: detail.history,
          total: detail.historyTotal ?? detail.history.length,
        }}
        names={names}
        statusKey='status'
        editable={editable && record.status !== 'converted'}
        recordName={contextName}
        focusId={focus?.id}
        focusAt={focus?.at}
        onOpenMail={
          mailSetup.can
            ? (sourceKey) => {
                setMailFocus(sourceKey);
                setTab('mail');
              }
            : undefined
        }
        onOpenWhatsApp={
          meta?.whatsapp?.configured ? () => setTab('whatsapp') : undefined
        }
      />
    );
  };
  const dialogs = () => (
    <>
      {form && <RecordForm {...form} onClose={() => setForm(undefined)} />}
      {releasing && (
        <ReleaseDialog
          leadId={toText(id)}
          name={toText(contextName)}
          onClose={() => setReleasing(false)}
        />
      )}
      {convert && (
        <ConvertDialog lead={record} onClose={() => setConvert(false)} />
      )}
      {confirmDelete && (
        <Dialog
          open
          onOpenChange={(v) => {
            if (!v && !busy) setConfirmDelete(false);
          }}
        >
          <DialogContent showCloseButton={false}>
            <DialogHeader>
              <DialogTitle>
                {text('deleteRecordTitle', {
                  entity: text('entity.leads'),
                  name: `${toText(record.name)}${record.company ? ` / ${toText(record.company)}` : ''}`,
                })}
              </DialogTitle>
              {/* Not the shared hint: it tells the reader to unlink related
                  records first, which is no longer how leads behave. */}
              <DialogDescription>{text('deleteLeadHint')}</DialogDescription>
              {cascadedTasks.length > 0 && (
                <p className='text-sm text-destructive'>
                  {text('deleteLeadTasks', {
                    count: cascadedTasks.length,
                  })}
                </p>
              )}
              {keptTasks.length > 0 && (
                <p className='text-sm text-muted-foreground'>
                  {text('deleteLeadKeptTasks', {
                    count: keptTasks.length,
                  })}
                </p>
              )}
            </DialogHeader>
            <ErrorNotice error={error} />
            <DialogFooter>
              <Button
                variant='outline'
                disabled={busy}
                onClick={() => setConfirmDelete(false)}
              >
                {text('cancel')}
              </Button>
              <Button
                variant='destructive'
                disabled={busy}
                onClick={() => {
                  void (async () => {
                    setBusy(true);
                    setError(undefined);
                    try {
                      await api(`leads/${toText(id)}`, 'DELETE');
                      // Leave first: refreshing while still on the page
                      // refetches the record that no longer exists.
                      if (drawer?.inDrawer) drawer.close();
                      else void navigate('/leads');
                      void refresh();
                    } catch (e) {
                      setError(e);
                    } finally {
                      setBusy(false);
                    }
                  })();
                }}
              >
                {busy ? text('saving') : text('confirm')}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </>
  );
  return (
    // The lists under it start afresh each time the lead is read again.
    <MoreVersion.Provider value={detailReadAt}>
      <DetailColumns
        entity='leads'
        heading={heading}
        actions={leadActions}
        more={leadMore}
        status={leadStatus}
        tabBar={tabBar}
        notice={<ErrorNotice error={error ?? loadError} />}
        // What the lead wrote first, under the heading with no heading of its
        // own, its first words the field's name, as a task's description
        // leads its page.
        // Its inline editor keeps 8px of its own on each side for the hover
        // fill; pulled out by them, the text lines up with the heading.
        // Empty, it offers itself to whoever may write it, and is left out
        // for anyone else.
        intro={
          editable || toText(record.message).trim() ? (
            <div className='-mx-2 min-w-0 text-sm'>
              <Copyable>
                <InlineField
                  entity='leads'
                  record={record}
                  field={field('message')}
                  editable={editable}
                  lookup={names}
                  label={text(fieldLabelKey('leads', 'message'))}
                  placeholder={toText(text('messagePlaceholder'))}
                  // Five lines unfolding in place on a click, opening with
                  // the field's name.
                  longText='fold'
                  named
                />
              </Copyable>
            </div>
          ) : undefined
        }
        left={<>{particulars()}</>}
        right={<div>{tabContent()}</div>}
      >
        {dialogs()}
      </DetailColumns>
    </MoreVersion.Provider>
  );
}

// Status and its invalid reason are one decision: the server refuses an invalid
// lead without a reason, so picking "invalid" cascades straight into the reason
// list and only that choice commits both fields.
function LeadStatusField({
  record,
  editable,
  statuses,
  reasons,
  onSave,
}: {
  record: CrmRecord;
  editable: boolean;
  statuses: { value: string; label: string }[];
  reasons: { value: string; label: string }[];
  onSave: (values: Data) => Promise<void>;
}): ReactElement {
  const { text } = useCrmText();
  const [error, setError] = useState('');
  const commit = async (values: Data): Promise<void> => {
    try {
      await onSave(values);
      setError('');
    } catch (cause) {
      setError(
        isDemoReadOnlyError(cause)
          ? ''
          : text(`errors.${errorCode(cause).code}`, { defaultValue: '' }),
      );
    }
  };
  const trigger = (
    <span className='flex items-center gap-2'>
      <Status value={record.status} />
      {record.status === 'invalid' && record.invalidReason ? (
        <span className='text-sm text-muted-foreground'>
          {text(`options.${toText(record.invalidReason)}`, {
            defaultValue: toText(record.invalidReason),
          })}
        </span>
      ) : null}
      {error ? <span className='text-xs text-destructive'>{error}</span> : null}
    </span>
  );
  if (!editable) return <div className='px-2 py-1.5'>{trigger}</div>;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={text('fields.status')}
        // What the row's pencil opens (Copyable).
        data-edit-trigger=''
        className='flex w-full items-center rounded-md px-2 py-1.5 text-left transition-colors hover:bg-hover'
      >
        {trigger}
      </DropdownMenuTrigger>
      <DropdownMenuContent align='start'>
        {statuses
          .filter((option) => option.value !== 'invalid')
          .map((option) => (
            <DropdownMenuItem
              key={option.value}
              onClick={() =>
                void commit({ status: option.value, invalidReason: null })
              }
            >
              {option.label}
            </DropdownMenuItem>
          ))}
        {/* A submenu rather than a replacement list: the statuses stay on screen,
            and no reason can be skipped because only its items commit. */}
        <DropdownMenuSub>
          <DropdownMenuSubTrigger>
            {statuses.find((option) => option.value === 'invalid')?.label ??
              text('options.invalid')}
          </DropdownMenuSubTrigger>
          <DropdownMenuSubContent>
            {reasons.map((reason) => (
              <DropdownMenuItem
                key={reason.value}
                onClick={() =>
                  void commit({
                    status: 'invalid',
                    invalidReason: reason.value,
                  })
                }
              >
                {reason.label}
              </DropdownMenuItem>
            ))}
          </DropdownMenuSubContent>
        </DropdownMenuSub>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
