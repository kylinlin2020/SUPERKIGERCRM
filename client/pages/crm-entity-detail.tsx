import { listSeparator } from '#components/crm/punctuation';
import { CustomFieldRows } from '#components/crm/custom-fields';
import { type WhatsAppEntity } from '../components/crm/whatsapp/record-tab.js';
import { recordTitle } from '../components/crm/lookups.js';
import { AutoLoadMore } from '../components/crm/auto-load.js';
import { MoreVersion, toText, useMore } from '../components/crm/api.js';
import { useState, type ReactElement, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router';
import { resolveAppUrl } from '@nocobase/app-client';
import {
  resolveTab,
  useDetailTab,
  useRecordDrawer,
  useRecordLink,
} from '../components/crm/record-drawer.js';
import {
  UserRound,
  History,
  Mail,
  MessageCircle,
  Paperclip,
  Plus,
  Trash2,
  Handshake,
  ListChecks,
  Radar,
  Ellipsis,
  X,
  type LucideIcon,
  SquareCheckBig,
  Check,
  Printer,
  Download,
  FileText,
  Banknote,
} from 'lucide-react';
import {
  SignalsCard,
  SignalsStatus,
  WatchButton,
} from '../components/crm/company-signals.js';
import { StatusBadge } from '#components/status-badge';
import { Button, buttonVariants } from '#components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '#components/ui/dropdown-menu';
import {
  useCrmApi,
  useCrmQuery,
  useCrmText,
  useMetadata,
  useRefresh,
  fieldLabelKey,
  rows,
  type CrmRecord,
  type Data,
  type Detail,
  type Entity,
  type Field,
} from '../components/crm/api.js';
import {
  CrmFrame,
  ErrorNotice,
  Loading,
  RecordLink,
  Status,
} from '../components/crm/common.js';
import { InlineField } from '../components/crm/inline.js';
import { useAnnounceRecord } from '../components/crm/current-record.js';
import { useRecordBreadcrumb } from '../components/crm/record-breadcrumb.js';
import {
  EvaluateButton,
  EvaluationStatus,
} from '../components/crm/evaluation-status.js';
import { useFollowUpRequest } from '../components/crm/follow-up-request.js';
import { LocationField } from '../components/crm/location-field.js';
import { MoneyField } from '../components/crm/money-field.js';
import { StageField } from '../components/crm/reasons.js';
import {
  AfterSlash,
  DetailColumns,
  DetailTabBar,
  MailCount,
  TabHeading,
} from '#components/crm/record-layout';
import {
  Copyable,
  InfoGroup,
  InfoRow,
  RecordTimes,
  WebsiteField,
} from '#components/crm/record-info';
import { ConfirmDialog } from '#components/crm/confirm-dialog';
import {
  SalesDocumentApproval,
  SalesDocumentConvert,
  SalesDocumentItems,
  SalesDocumentShipment,
} from '../components/crm/sales-document.js';
import {
  PaymentReceipt,
  SalesDocumentPayments,
} from '../components/crm/payment.js';
import { ConvertedAmount } from '../components/crm/base-amount.js';
import { KindTag } from '../components/crm/kind-tag.js';
import { HistoryFeed } from '#components/crm/timeline/history-feed';
import { RecordAttachments } from '#components/crm/record-attachments';
import { UploadZone } from '../components/crm/attachments.js';
import { useCommentFileList } from '../components/crm/comment-uploads.js';
import { emailsOf, useMailSetup } from '../components/crm/mail.js';
import {
  domainOf,
  type MailTarget,
} from '../../server/providers/crm/mail-target.js';
import { deferred } from '../components/crm/deferred.js';
import {
  OpportunityContacts,
  CARD_EMPTY,
  CARD_LIST,
  ApprovalItem,
  RelatedList,
  ReferenceList,
  DealCard,
  CompanyCard,
  LeadCard,
} from '../components/crm/related-records.js';

const RecordWhatsAppPanel = deferred(
  async () =>
    (await import('../components/crm/whatsapp/record-tab.js'))
      .RecordWhatsAppPanel,
);

const TaskCards = deferred(
  async () => (await import('../components/crm/task-list.js')).TaskCards,
);

const ReviewStatus = deferred(
  async () =>
    (await import('../components/crm/approval-review.js')).ReviewStatus,
);

const PrepStatus = deferred(
  async () =>
    (await import('../components/crm/task-preparation.js')).PrepStatus,
);

const RecordForm = deferred(
  async () => (await import('../components/crm/form.js')).RecordForm,
);

const ApprovalActions = deferred(
  async () =>
    (await import('../components/crm/approval-actions.js')).ApprovalActions,
);

const RecordOutcomeDialog = deferred(
  async () =>
    (await import('../components/crm/outcome.js')).RecordOutcomeDialog,
);

const RecordMailPanel = deferred(
  async () =>
    (await import('../components/crm/record-mail.js')).RecordMailPanel,
);

// The company a contact or a deal belongs to, in the title line.
function CompanyCrumb({
  id,
  name,
}: {
  id: string;
  name: string;
}): ReactElement {
  const link = useRecordLink('companies', id);
  return (
    <Link
      className='box-decoration-clone px-2 underline-offset-4 hover:underline'
      {...link}
    >
      {name}
    </Link>
  );
}

interface DetailProps {
  entity: Entity;
  id: string;
}

function useDetailLayout({ entity, id }: DetailProps) {
  const {
    data: detail,
    error: loadError,
    isLoading,
    dataUpdatedAt: detailReadAt,
  } = useCrmQuery<Detail>(`${toText(entity)}/${toText(id)}`);
  const commentFiles = useCommentFileList(entity, id);
  const { data: meta } = useMetadata();
  const mailSetup = useMailSetup();
  // The objects whose people mail is exchanged with.
  const mailEntity = ['companies', 'contacts', 'opportunities'].includes(
    entity,
  );
  const api = useCrmApi();
  const refresh = useRefresh();
  const navigate = useNavigate();
  const drawer = useRecordDrawer();
  const { text, language } = useCrmText();
  // The tab the address names (…/contacts), resolved once the page knows
  // which tabs it shows; an address naming another opens the first.
  const [tabSlug, setTab] = useDetailTab();
  // The conversation a timeline mail entry opens on the Mail tab.
  const [mailFocus, setMailFocus] = useState<string>();
  // The AI entry the timeline was opened at (a deal's latest follow-up).
  const [focus, setFocus] = useState<{ id: string; at: number }>();
  // The related lists and the history arrive one page each with the
  // record; these grow them from the list and history endpoints.
  const linkParam =
    entity === 'leads'
      ? `leadId=${toText(id)}`
      : entity === 'companies'
        ? `companyId=${toText(id)}`
        : entity === 'contacts'
          ? `contactId=${toText(id)}`
          : entity === 'opportunities'
            ? `opportunityId=${toText(id)}`
            : '';
  const firstPage = (name: Entity) =>
    detail?.related[name]
      ? {
          data: rows(detail.related[name]) as CrmRecord[],
          total:
            detail.relatedTotals?.[name] ?? rows(detail.related[name]).length,
          version: detailReadAt,
        }
      : undefined;
  const moreTasks = useMore(
    `tasks?${linkParam}&orderBy=dueAt`,
    firstPage('tasks'),
  );
  const moreApprovals = useMore(
    `approvals?opportunityId=${toText(id)}`,
    firstPage('approvals'),
  );
  const [uploading, setUploading] = useState(false);
  // The form to open, with the names of the records it starts linked to.
  const [form, setForm] = useState<{
    entity: Entity;
    initial: Data;
    titles?: Record<string, string>;
  }>();
  const [confirmDelete, setConfirmDelete] = useState(false);
  // A planned task's outcome being recorded.
  const [recording, setRecording] = useState(false);
  // Cancelling an open task, once confirmed.
  const [cancelling, setCancelling] = useState(false);
  const [cancelBusy, setCancelBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  // A deal's company change waiting for the user to confirm it takes the
  // deal's contacts off (see changeCompany below).
  const [companyMove, setCompanyMove] = useState<{
    companyId: unknown;
    resolve: () => void;
    reject: (cause: unknown) => void;
  }>();
  const [moving, setMoving] = useState(false);
  const [busy, setBusy] = useState(false);
  // The record's title, for the assistant: a question asked from the dock on
  // this page starts its conversation from the record (current-record.ts);
  // not from the drawer, whose backdrop covers the dock.
  const contextName = detail
    ? recordTitle(entity, detail.record, detail.titles)
    : undefined;
  useAnnounceRecord(
    detail && !drawer?.inDrawer
      ? { entity, recordId: id, name: contextName }
      : undefined,
  );
  useRecordBreadcrumb(entity, !drawer?.inDrawer);
  // Asking the AI to follow an open deal up, for whoever may edit it: a
  // button before the first suggestion, then in "More".
  const followUp = useFollowUpRequest(
    'opportunities',
    id,
    setError,
    entity === 'opportunities' &&
      Boolean(detail?.permissions.edit) &&
      !['won', 'lost'].includes(toText(detail?.record.stage)),
  );
  if (isLoading || !meta) return { fallback: <Loading /> };
  if (!detail)
    return {
      fallback: (
        <CrmFrame title={text(`entities.${toText(entity)}`)}>
          <ErrorNotice error={loadError} />
        </CrmFrame>
      ),
    };
  const record = detail.record;
  const definition = meta.definitions[entity];
  const editable = detail.permissions.edit;
  // Names for everything this page links to, resolved by the server with
  // the record: composed titles for links, bare names for people listed
  // under their own company.
  const names = {
    ...detail.titles,
    ...moreTasks.titles,
    ...moreApprovals.titles,
  };
  const bareNames = detail.names;
  const title = recordTitle(entity, record, names);
  const field = (key: string): Field =>
    definition.fields.find((f) => f.key === key) ?? { key, type: 'text' };
  const patch = async (values: Data): Promise<void> => {
    await api(`${toText(entity)}/${toText(id)}`, 'PATCH', values);
    await refresh();
  };
  // Moving a deal to another company takes its contacts off it: they are
  // the old company's people. The move is confirmed first, naming them, and
  // saved with the empty list in one request. A deal with tasks goes
  // straight to the server, which refuses the move and says why.
  const dealContacts =
    entity === 'opportunities' && Array.isArray(record.contacts)
      ? (record.contacts as { contactId?: unknown }[])
      : [];
  const changeCompany = (companyId: unknown): Promise<void> =>
    dealContacts.length && !moreTasks.total
      ? new Promise((resolve, reject) => {
          setCompanyMove({ companyId, resolve, reject });
        })
      : patch({ companyId });
  const confirmCompanyMove = async (): Promise<void> => {
    if (!companyMove) return;
    setMoving(true);
    try {
      await patch({ companyId: companyMove.companyId, contacts: [] });
      companyMove.resolve();
    } catch (cause) {
      companyMove.reject(cause);
    } finally {
      setMoving(false);
      setCompanyMove(undefined);
    }
  };
  const inline = (key: string): ReactElement => (
    <InlineField
      entity={entity}
      record={record}
      field={field(key)}
      editable={editable}
      lookup={names}
      relationFilter={
        record.companyId ? { companyId: toText(record.companyId) } : undefined
      }
      label={text(fieldLabelKey(entity, key))}
      hint
      // A long text previews here and opens beside the column.
      longText='popover'
      onSave={
        entity === 'opportunities' && key === 'companyId'
          ? changeCompany
          : undefined
      }
    />
  );
  const convertedFrom = rows(detail.related.leads) as CrmRecord[];
  // Newest first, in the server's order, so pages join up.
  const approvals = moreApprovals.records;
  const tasks = moreTasks.records;
  const linkedOpportunities = rows(detail.related.opportunities);
  // A contact has no attachments field of its own: its tab only gathers the
  // files on the tasks and opportunities it takes part in.
  const hasOwnFiles = definition.fields.some((f) => f.key === 'attachments');
  const attachmentCount = new Set([
    ...rows(record.attachments as unknown[]).map(toText),
    ...tasks.flatMap((a) => rows(a.attachments as unknown[]).map(toText)),
    ...linkedOpportunities.flatMap((o) =>
      rows(o.attachments as unknown[]).map(toText),
    ),
    ...approvals.flatMap((a) => rows(a.attachments as unknown[]).map(toText)),
    ...commentFiles.map((file) => file.fileId),
  ]).size;
  const statusKey = definition.statusField;
  const currentStatus = statusKey ? toText(record[statusKey]) : '';
  // A won or lost deal: nothing left for the AI to follow up.
  const closedDeal =
    entity === 'opportunities' &&
    (currentStatus === 'won' || currentStatus === 'lost');
  // Whether the reader may read an object, as the workspace reports it: a
  // tab listing another object is offered only then.
  const mayRead = (name: Entity): boolean =>
    Boolean(meta.permissions[name]?.read);
  const recordTabs = () => {
    // Which related lists this object has, beyond tasks.
    const relatedTabs = (
      entity === 'companies'
        ? (['contacts', 'opportunities'] as const)
        : entity === 'contacts'
          ? (['opportunities'] as const)
          : entity === 'opportunities'
            ? (['approvals'] as const)
            : ([] as const)
    ).filter((name) => detail.related[name] !== undefined);
    // The timeline first, where the record opens: what happened to it,
    // people's changes and the AI's work alike.
    // A tab's count is left out where the page has not read it yet (a
    // reference list arrives only when its tab opens).
    const tabs: [string, string, number?][] = [
      [
        'historyTab',
        'historyTab',
        detail.historyTotal ?? detail.history.length,
      ],
      // A contact has no tasks of its own: a task concerns a lead, an
      // company or a deal. Nor has a sales document.
      ...(entity !== 'tasks' &&
      entity !== 'approvals' &&
      entity !== 'contacts' &&
      entity !== 'salesDocuments' &&
      entity !== 'payments' &&
      entity !== 'products'
        ? [
            ['tasks', 'entities.tasks', moreTasks.total] as [
              string,
              string,
              number,
            ],
          ]
        : []),
      // The reader's own mail with the record, for whoever has mail, right after
      // the tasks (first after the timeline on a contact, which has none).
      ...(mailSetup.can && mailEntity
        ? [['mail', 'mail.tab', 0] as [string, string, number]]
        : []),
      // Its people's WhatsApp messages, once the company's number is
      // connected (components/crm/whatsapp/record-tab.tsx).
      ...(meta?.whatsapp?.configured && mailEntity
        ? [['whatsapp', 'whatsapp.tab', 0] as [string, string, number]]
        : []),
      // The opportunity's own contact list with roles, a tab like its others.
      ...(entity === 'opportunities'
        ? [
            [
              'opportunityContacts',
              'entities.contacts',
              rows(record.contacts).length,
            ] as [string, string, number],
          ]
        : []),
      ...relatedTabs.map(
        (name) =>
          [
            name,
            `entities.${name}`,
            detail.relatedTotals?.[name] ?? rows(detail.related[name]).length,
          ] as [string, string, number],
      ),
      // What was written for it and what it paid, read from their own lists,
      // narrowed to the record (ReferenceList): the record's detail read
      // carries neither. Only for a reader who may read them, as a related
      // list is only shown when the server could read it.
      ...(mayRead('salesDocuments') &&
      (entity === 'opportunities' ||
        entity === 'companies' ||
        entity === 'contacts')
        ? [['salesDocuments', 'entities.salesDocuments'] as [string, string]]
        : []),
      ...(mayRead('payments') && entity === 'companies'
        ? [['payments', 'entities.payments'] as [string, string]]
        : []),
      // Attachments last, on every record that has them, and on a contact
      // once its comments carry files. A contact keeps no
      // files of its own; the ones it appears in are read from the task or
      // opportunity that holds them.
      ...(hasOwnFiles || commentFiles.length
        ? [
            ['attachments', 'fields.attachments', attachmentCount] as [
              string,
              string,
              number,
            ],
          ]
        : []),
    ];
    return tabs;
  };
  const tabs = recordTabs();
  const activeTab =
    resolveTab(
      tabSlug,
      tabs.map(([name]) => name),
    ) ?? tabs[0][0];
  const deletionImpact = () => {
    const blockerEntries = Object.entries(detail.blockers ?? {}).filter(
      ([, n]) => Number(n) > 0,
    ) as [Entity, number][];
    // A company's tasks go the way a lead's do: those anchored only here
    // are deleted with it, those also on a lead or opportunity are kept and
    // unlinked. The dialog states both counts so nothing is a surprise.
    const cascades = entity === 'companies' || entity === 'opportunities';
    const otherAnchors = (a: Data): boolean =>
      entity === 'companies'
        ? Boolean(a.leadId || a.opportunityId)
        : Boolean(a.leadId || a.companyId);
    const cascadedTasks = cascades ? tasks.filter((a) => !otherAnchors(a)) : [];
    const keptTasks = cascades ? tasks.filter(otherAnchors) : [];
    return { blockerEntries, cascadedTasks, keptTasks };
  };
  const { blockerEntries, cascadedTasks, keptTasks } = deletionImpact();
  const relatedRecords = () => {
    const relatedInput: Data =
      entity === 'companies'
        ? { companyId: id }
        : entity === 'contacts'
          ? {
              companyId: record.companyId,
              contacts: [{ contactId: id, role: 'other' }],
            }
          : entity === 'opportunities'
            ? { companyId: record.companyId, opportunityId: id }
            : {};
    // Where the Mail tab looks: a contact's address; a company's domain and
    // its contacts' addresses; a deal's contacts' addresses (or, while it
    // names none, its company's people). What is sent from the tab is logged
    // as a task linked as one created here is.
    const relatedContacts = rows(detail.related.contacts);
    const dealContactIds = new Set(
      rows(record.contacts).map((row) => toText(row.contactId)),
    );
    const mailTarget: MailTarget =
      entity === 'companies'
        ? {
            addresses: emailsOf(relatedContacts),
            domain: domainOf(record.website),
          }
        : entity === 'opportunities'
          ? {
              addresses: emailsOf(
                dealContactIds.size
                  ? relatedContacts.filter((c) =>
                      dealContactIds.has(toText(c.id)),
                    )
                  : relatedContacts,
              ),
            }
          : { addresses: emailsOf([record]) };
    return { relatedInput, dealContactIds, mailTarget };
  };
  const { relatedInput, dealContactIds, mailTarget } = relatedRecords();
  // What the active tab shows, in the right column.
  // Atop the particulars, where the AI stands on the record, opening it in
  // the timeline:
  // a deal's latest follow-up, or an approval's review for its approver
  // (approval-review.tsx), which advises only; the decision stays with the
  // approver.
  const renderStatus = () =>
    entity === 'opportunities' ? (
      <EvaluationStatus
        entity='opportunities'
        recordId={id}
        request={followUp}
        onOpen={(entryId) => {
          setFocus({ id: entryId, at: Date.now() });
          setTab('historyTab');
        }}
      />
    ) : entity === 'approvals' ? (
      <ReviewStatus
        approvalId={id}
        onOpen={(entryId) => {
          setFocus({ id: entryId, at: Date.now() });
          setTab('historyTab');
        }}
      />
    ) : entity === 'companies' ? (
      // A company's signals, the Company signals agent's (company-signals.tsx).
      <SignalsStatus companyId={id} companyName={toText(record.name)} />
    ) : entity === 'tasks' ? (
      // A task's preparation for its owner (task-preparation.tsx).
      <PrepStatus
        task={record}
        onOpen={(entryId) => {
          setFocus({ id: entryId, at: Date.now() });
          setTab('historyTab');
        }}
      />
    ) : undefined;

  const historyTabContent = () => {
    return (
      <HistoryFeed
        entity={entity}
        id={id}
        record={record}
        initial={{
          data: detail.history,
          total: detail.historyTotal ?? detail.history.length,
        }}
        names={names}
        statusKey={statusKey}
        // A deal's AI follow-up is decided in its timeline, as a
        // lead's: by whoever may edit it, while it is open.
        editable={entity === 'opportunities' && editable && !closedDeal}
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
          meta?.whatsapp?.configured && mailEntity
            ? () => setTab('whatsapp')
            : undefined
        }
      />
    );
  };
  const tasksContent = () => {
    return (
      <div className='space-y-3'>
        <TabHeading
          scope={text('tabScope.tasks', {
            entity: text(`entity.${toText(entity)}`),
          })}
        >
          {entity !== 'tasks' && Boolean(meta.permissions.tasks.create) && (
            <Button
              variant='contrast'
              onClick={() =>
                setForm({
                  entity: 'tasks',
                  initial: relatedInput,
                  // The record's name and its company's, so the record
                  // chip names what the task starts linked to.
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
  };
  const approvalsContent = () => {
    return (
      <div className='space-y-3'>
        <TabHeading
          scope={text('tabScope.approvals', {
            entity: text('entity.opportunities'),
          })}
        >
          {editable && Boolean(meta.permissions.approvals.create) && (
            <Button
              variant='contrast'
              onClick={() =>
                setForm({
                  entity: 'approvals',
                  initial: { opportunityId: id },
                  // The deal's own name for its chip, as a new task's.
                  titles: { ...names, [id]: contextName ?? '' },
                })
              }
            >
              <Plus />
              {text('newApproval')}
            </Button>
          )}
        </TabHeading>
        {!approvals.length ? (
          <p className={CARD_EMPTY}>{text('noRecords')}</p>
        ) : (
          <>
            <ul className={CARD_LIST}>
              {approvals.map((approval) => (
                <ApprovalItem key={toText(approval.id)} approval={approval} />
              ))}
            </ul>
            <AutoLoadMore
              hasMore={moreApprovals.hasMore}
              loading={moreApprovals.loading}
              onLoad={() => void moreApprovals.loadMore()}
              failed={moreApprovals.failed}
            />
          </>
        )}
      </div>
    );
  };
  const mailContent = () => {
    return (
      <RecordMailPanel
        target={mailTarget}
        focus={mailFocus}
        record={{ entity, id: toText(record.id) }}
        scope={
          entity === 'companies'
            ? { kind: 'company', name: toText(record.name) }
            : entity === 'opportunities'
              ? {
                  kind: 'opportunity',
                  fromCompany: dealContactIds.size === 0,
                }
              : undefined
        }
      />
    );
  };
  const renderTab = (): ReactElement => {
    if (activeTab === 'whatsapp')
      return (
        <RecordWhatsAppPanel
          entity={entity as WhatsAppEntity}
          id={toText(record.id)}
        />
      );
    if (activeTab === 'mail') return mailContent();
    if (activeTab === 'opportunityContacts')
      return (
        <OpportunityContacts
          record={record}
          editable={editable}
          contacts={rows(detail.related.contacts) as CrmRecord[]}
          contactsTotal={detail.relatedTotals?.contacts}
          names={bareNames}
          onSave={patch}
          // A new person is created at the company, not on the deal:
          // they then appear under "other contacts" to be added.
          onCreate={
            meta.permissions.contacts.create
              ? () =>
                  setForm({
                    entity: 'contacts',
                    initial: { companyId: record.companyId },
                  })
              : undefined
          }
        />
      );
    if (activeTab === 'approvals') return approvalsContent();
    if (activeTab === 'tasks') return tasksContent();
    // The documents written for it (a deal's, a company's, a person's) and
    // the money a company received: lists of their own, narrowed to the
    // record.
    if (activeTab === 'salesDocuments')
      return (
        <ReferenceList
          entity='salesDocuments'
          from={entity}
          reference={
            entity === 'opportunities'
              ? 'opportunityId'
              : entity === 'contacts'
                ? 'contactId'
                : 'companyId'
          }
          id={toText(record.id)}
          empty='noSalesDocuments'
          onCreate={
            meta.permissions.salesDocuments?.create
              ? () =>
                  setForm({
                    entity: 'salesDocuments',
                    initial:
                      entity === 'opportunities'
                        ? { opportunityId: id }
                        : entity === 'contacts'
                          ? { contactId: id, companyId: record.companyId }
                          : { companyId: id },
                  })
              : undefined
          }
        />
      );
    if (activeTab === 'payments')
      return (
        <ReferenceList
          entity='payments'
          from={entity}
          reference='companyId'
          id={toText(record.id)}
          empty='noPayments'
          onCreate={
            meta.permissions.payments?.create
              ? () =>
                  setForm({
                    entity: 'payments',
                    initial: { companyId: id },
                  })
              : undefined
          }
        />
      );
    if (activeTab === 'attachments')
      return (
        <RecordAttachments
          entity={entity}
          record={record}
          tasks={tasks}
          opportunities={linkedOpportunities}
          approvals={approvals}
          editable={editable}
          onError={setError}
          uploader={
            editable && hasOwnFiles ? (
              <UploadZone
                entity={entity}
                record={record}
                busy={uploading}
                setBusy={setUploading}
                onError={setError}
              />
            ) : undefined
          }
        />
      );
    if (activeTab === 'historyTab') return historyTabContent();
    return (
      // A related list: name, status, owner, updated — with a create
      // button where this object can start one of them.
      <RelatedList
        entity={activeTab as Entity}
        from={entity}
        records={rows(detail.related[activeTab as Entity]) as CrmRecord[]}
        total={detail.relatedTotals?.[activeTab as Entity]}
        base={`${activeTab}?${linkParam}`}
        titles={names}
        onCreate={
          activeTab !== 'leads' && meta.permissions[activeTab as Entity]?.create
            ? () =>
                setForm({
                  entity: activeTab as Entity,
                  initial: relatedInput,
                })
            : undefined
        }
      />
    );
  };
  // The page's dialogs.
  const deleteDialog = () => (
    <>
      {confirmDelete && (
        <ConfirmDialog
          title={text('deleteRecordTitle', {
            entity: text(`entity.${toText(entity)}`),
            name: title,
          })}
          description={
            blockerEntries.length ? (
              // Blocked: say what is in the way, each linking to its tab,
              // instead of a generic hint and a failed request.
              <span className='block space-y-2'>
                <span className='block'>
                  {text(
                    entity === 'opportunities'
                      ? 'deleteOpportunityBlocked'
                      : 'deleteBlocked',
                  )}
                </span>
                {blockerEntries.map(([child, n]) => {
                  // Name the records where the page already has them; fall
                  // back to the count alone when it does not.
                  const items = rows(detail.related[child]) as CrmRecord[];
                  const shownItems = items.slice(0, 5);
                  return (
                    <span key={child} className='block text-sm'>
                      <span className='text-foreground'>
                        {text(`entities.${child}`)}
                        {language.startsWith('zh')
                          ? '（' + n + '）：'
                          : ' (' + n + '): '}
                      </span>
                      {shownItems.length
                        ? shownItems.map((r, i) => (
                            <span key={r.id}>
                              {i > 0 && listSeparator(language)}
                              <RecordLink
                                entity={child}
                                record={{
                                  id: r.id,
                                  name: recordTitle(child, r, names),
                                }}
                              />
                            </span>
                          ))
                        : null}
                      {/* The leads have no tab of their own (they are listed in
                          the converted-from row), so their rest is a count. */}
                      {n > shownItems.length && child === 'leads' && (
                        <span className='ml-1 text-muted-foreground'>
                          {text('andMore', { count: n - shownItems.length })}
                        </span>
                      )}
                      {n > shownItems.length && child !== 'leads' && (
                        <Button
                          variant='link'
                          className='ml-1 h-auto border-0 p-0 font-normal underline-offset-auto'
                          onClick={() => {
                            setConfirmDelete(false);
                            setTab(child);
                          }}
                        >
                          {text('andMore', { count: n - shownItems.length })}
                        </Button>
                      )}
                    </span>
                  );
                })}
              </span>
            ) : (
              <span className='block space-y-1'>
                <span className='block'>
                  {text(
                    entity === 'contacts'
                      ? 'deleteContactHint'
                      : entity === 'approvals'
                        ? ['draft', 'withdrawn'].includes(toText(record.status))
                          ? 'deleteApprovalHint'
                          : 'deleteDecidedApprovalHint'
                        : entity === 'tasks'
                          ? 'deleteTaskHint'
                          : 'deleteHint',
                  )}
                </span>
                {cascadedTasks.length > 0 && (
                  <span className='block text-destructive'>
                    {text('deleteCompanyTasks', {
                      count: cascadedTasks.length,
                      entity: text(`entity.${toText(entity)}`),
                    })}
                  </span>
                )}
                {Object.entries(detail.unlinks ?? {})
                  .filter(([, n]) => Number(n) > 0)
                  .map(([child, n]) => (
                    <span key={child} className='block'>
                      {text('deleteContactUnlinks', {
                        count: n,
                        entity: text(`entities.${child}`),
                      })}
                    </span>
                  ))}
                {keptTasks.length > 0 && (
                  <span className='block'>
                    {text('deleteCompanyKeptTasks', {
                      count: keptTasks.length,
                      entity: text(`entity.${toText(entity)}`),
                    })}
                  </span>
                )}
              </span>
            )
          }
          busy={busy}
          confirmDisabled={blockerEntries.length > 0}
          onCancel={() => setConfirmDelete(false)}
          onConfirm={() => {
            void (async () => {
              setBusy(true);
              setError(undefined);
              try {
                await api(`${toText(entity)}/${toText(id)}`, 'DELETE');
                // Leave first: refreshing while still on the page refetches
                // the record that no longer exists.
                if (drawer?.inDrawer) drawer.close();
                else void navigate(`/${toText(entity)}`);
                void refresh();
              } catch (e) {
                setError(e);
                setConfirmDelete(false);
              } finally {
                setBusy(false);
              }
            })();
          }}
        />
      )}
    </>
  );
  const renderDialogs = () => (
    <>
      {form && (
        <RecordForm
          {...form}
          onClose={() => setForm(undefined)}
          // An approval raised here shows up in this page's approvals tab;
          // a task in its tasks tab. Other new records are opened.
          onSaved={(r) => {
            if (
              !['tasks', 'approvals', 'payments'].includes(form.entity) &&
              form.entity !== entity
            ) {
              if (drawer) drawer.open(form.entity, toText(r.id));
              else void navigate(`/${toText(form.entity)}/${toText(r.id)}`);
            }
          }}
          andThen={
            form.entity === 'approvals'
              ? {
                  label: text('saveAndSubmit'),
                  run: async (r) => {
                    await api(`approvals/${toText(r.id)}/submit`, 'POST', {
                      comment: '',
                    });
                  },
                }
              : undefined
          }
        />
      )}
      {companyMove && (
        <ConfirmDialog
          title={text('changeCompanyTitle')}
          description={text('changeCompanyContacts', {
            names: dealContacts
              .map((c) => {
                const contactId = toText(c.contactId ?? '');
                return bareNames[contactId] ?? names[contactId] ?? contactId;
              })
              .join(listSeparator(language)),
          })}
          busy={moving}
          onCancel={() => {
            companyMove.resolve();
            setCompanyMove(undefined);
          }}
          onConfirm={() => void confirmCompanyMove()}
        />
      )}
      {recording && (
        <RecordOutcomeDialog
          task={record}
          onClose={() => setRecording(false)}
        />
      )}
      {cancelling && (
        <ConfirmDialog
          title={text('cancelTaskTitle')}
          description={text('cancelTaskDescription')}
          confirmLabel={toText(text('cancelTask'))}
          busy={cancelBusy}
          onCancel={() => setCancelling(false)}
          onConfirm={() => {
            setCancelBusy(true);
            patch({ status: 'cancelled' })
              .then(() => setCancelling(false))
              .catch(setError)
              .finally(() => setCancelBusy(false));
          }}
        />
      )}
      {deleteDialog()}
    </>
  );
  // Every object's page is laid out as the lead's (DetailColumns): the
  // record's heading across the page with its actions at the right, its
  // particulars in groups on the left, the tabs atop the right column.
  const row = (key: string): ReactElement => (
    <InfoRow key={key} field={key} label={text(fieldLabelKey(entity, key))}>
      {inline(key)}
    </InfoRow>
  );
  // The LinkedIn address, opened by a click as the website is.
  const linkedinRow = (
    <InfoRow field='linkedin' label={text('fields.linkedin')}>
      <WebsiteField
        entity={entity}
        field='linkedin'
        record={record}
        editable={editable}
        label={text('fields.linkedin')}
      />
    </InfoRow>
  );
  // A linked record's own field atop its card, under the card's heading:
  // its name.
  const linkRow = (key: string): ReactElement => (
    <InfoRow field={key} label={text('fields.name')}>
      {inline(key)}
    </InfoRow>
  );
  // Country, state, city and street address on one row, the location.
  const locationRow = (
    <InfoRow key='location' field='location' label={text('location')}>
      <LocationField
        entity={entity}
        record={record}
        editable={editable}
        label={text('location')}
        countries={field('country').options ?? []}
      />
    </InfoRow>
  );
  // The leads the record came from, each opening in the drawer: the one
  // place they show on a company, whose deletion they block.
  const convertedRow =
    convertedFrom.length > 0 ? (
      <InfoRow
        key='convertedFrom'
        field='convertedFrom'
        label={text('convertedFrom')}
      >
        <div className='flex min-w-0 flex-col gap-1 px-2 py-1.5'>
          {convertedFrom.map((lead) => (
            <RecordLink
              key={lead.id}
              lines='all'
              entity='leads'
              record={{ id: lead.id, name: recordTitle('leads', lead, names) }}
            />
          ))}
        </div>
      </InfoRow>
    ) : null;
  const companyCrumb = record.companyId ? (
    <CompanyCrumb
      id={toText(record.companyId)}
      name={names[toText(record.companyId)] ?? text('entities.companies')}
    />
  ) : null;
  // The name, edited in place, with what goes before or after it (a deal's
  // company, a contact's). A <div> with the heading role, since the editor
  // brings block elements an <h1> may not hold. Its negative margin is on
  // the left only, lining the text up with the fields: one on the right
  // would overflow the stacked column and make it scroll sideways.
  const name = (
    <InlineField
      entity={entity}
      record={record}
      field={field('name')}
      editable={editable}
      label={text(fieldLabelKey(entity, 'name'))}
      size='heading'
    />
  );
  const headingOf = (before?: ReactNode, after?: ReactNode): ReactElement => (
    <div
      role='heading'
      aria-level={1}
      className='-ml-2 py-1.5 font-heading text-xl font-semibold tracking-tight'
    >
      {before ? (
        <>
          {before}
          <AfterSlash>{name}</AfterSlash>
        </>
      ) : (
        name
      )}
      {after ? <AfterSlash>{after}</AfterSlash> : null}
    </div>
  );
  // The rarer deleting, in a "More" menu at the end of the heading's
  // line (DetailColumns' `more`).
  const moreMenu = detail.permissions.delete ? (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={text('moreActions')}
        className={`${buttonVariants({ size: 'icon-sm', variant: 'ghost' })} text-muted-foreground`}
      >
        <Ellipsis />
      </DropdownMenuTrigger>
      {/* As wide as its longest item: the trigger is a small icon. */}
      <DropdownMenuContent align='end' className='w-max'>
        <DropdownMenuItem
          variant='destructive'
          onClick={() => setConfirmDelete(true)}
        >
          <Trash2 />
          {text('deleteRecord', {
            entity: text(`entity.${toText(entity)}`),
          })}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  ) : null;
  // The buttons, right of the heading; where the AI's latest work on the
  // record stands, under it, when it has any.
  type Actions = { buttons: ReactNode; status?: ReactNode };
  const actionsOf = (buttons: ReactNode, status?: ReactNode): Actions => ({
    buttons,
    status,
  });
  // Each object's tab carries its icon in the menu (client/routes.ts).
  const tabIcons: Record<string, LucideIcon> = {
    historyTab: History,
    tasks: SquareCheckBig,
    opportunityContacts: UserRound,
    contacts: UserRound,
    leads: Radar,
    opportunities: Handshake,
    approvals: ListChecks,
    salesDocuments: FileText,
    payments: Banknote,
    attachments: Paperclip,
    mail: Mail,
    whatsapp: MessageCircle,
  };
  // The timeline without a count, as on the lead page: its entries only grow.
  const tabBar = (
    <DetailTabBar
      active={activeTab}
      onSelect={setTab}
      // Every tab counts what it holds but the timeline, which only grows.
      tabs={tabs.map(([name, label, count]) => ({
        name,
        label,
        icon: tabIcons[name] ?? History,
        count:
          name === 'mail' ? (
            <MailCount
              target={mailTarget}
              record={{ entity, id: toText(record.id) }}
            />
          ) : name === 'historyTab' || name === 'whatsapp' ? undefined : (
            count
          ),
      }))}
    />
  );
  // What a deal or a company is, under its heading as a lead's original
  // message: no heading, its first words the field's name, five lines
  // unfolding on a click, the editor's own 8px pulled out so the text lines up. Empty, it
  // offers itself to whoever may write it.
  const descriptionIntro = (placeholderKey: string): ReactNode =>
    editable || toText(record.description).trim() ? (
      <div className='-mx-2 min-w-0 text-sm'>
        <Copyable>
          <InlineField
            entity={entity}
            record={record}
            field={field('description')}
            editable={editable}
            lookup={names}
            label={text(fieldLabelKey(entity, 'description'))}
            placeholder={toText(text(placeholderKey))}
            longText='fold'
            named
          />
        </Copyable>
      </div>
    ) : undefined;
  const page = (
    heading: ReactNode,
    actions: Actions,
    left: ReactNode,
    // What the record says of itself, under its heading atop the tabs (a
    // deal's description, as a lead's original message).
    intro?: ReactNode,
  ): ReactElement => (
    // The lists under it start afresh each time the record is read again.
    <MoreVersion.Provider value={detailReadAt}>
      <DetailColumns
        entity={entity}
        heading={heading}
        actions={actions.buttons}
        status={renderStatus()}
        tabBar={tabBar}
        notice={<ErrorNotice error={error ?? loadError} />}
        intro={intro}
        more={moreMenu}
        left={left}
        right={renderTab()}
      >
        {renderDialogs()}
      </DetailColumns>
    </MoreVersion.Provider>
  );

  return {
    layout: {
      page,
      headingOf,
      actionsOf,
      currentStatus,
      editable,
      setRecording,
      text,
      language,
      setCancelling,
      row,
      statusKey,
      entity,
      record,
      title,
      patch,
      linkRow,
      field,
      names,
      descriptionIntro,
      companyCrumb,
      followUp,
      convertedRow,
      inline,
      id,
      linkedinRow,
      locationRow,
      tabSlug,
      setTab,
      setForm,
      meta,
    },
  };
}

type DetailLayout = NonNullable<ReturnType<typeof useDetailLayout>['layout']>;

function TaskDetail({
  page,
  headingOf,
  actionsOf,
  currentStatus,
  editable,
  setRecording,
  text,
  setCancelling,
  row,
  statusKey,
  entity,
  record,
  title,
  patch,
  linkRow,
  field,
  names,
  descriptionIntro,
}: DetailLayout): ReactElement {
  return page(
    headingOf(),
    actionsOf(
      <>
        {/* An open task: done, with what came of it if anything (and
              its record followed up anew), in one step. */}
        {currentStatus === 'open' && editable && (
          <>
            <Button
              size='sm'
              variant='contrast'
              onClick={() => setRecording(true)}
            >
              <Check />
              {text('completeTask')}
            </Button>
            {/* Not to be done after all: cancelled, after a word on
                  who hears of it. */}
            <Button
              size='sm'
              variant='outline'
              onClick={() => setCancelling(true)}
            >
              <X />
              {text('cancelTask')}
            </Button>
          </>
        )}
      </>,
    ),
    <>
      {/* Who has it and who takes part, where it stands, and when. */}
      <InfoGroup title={text('companyGroups.general')}>
        {row('ownerId')}
        {row('internalParticipants')}
        {statusKey && (
          <InfoRow field={statusKey} label={text(`fields.${statusKey}`)}>
            <StageField
              entity={entity}
              record={record}
              field={statusKey}
              editable={editable}
              title={title}
              onSave={patch}
              // Done, from open or from cancelled, goes through the same
              // dialog as the button: what came of it is written then,
              // and the AI follows up with it.
              instead={{ completed: () => setRecording(true) }}
            />
          </InfoRow>
        )}
        {/* When it is, if it is. */}
        {row('dueAt')}
        <RecordTimes record={record} />
      </InfoGroup>
      {/* The record it concerns, a card of its own as an approval's
            deal is, picked there: a deal (with its company's card), a
            company or a lead; none yet, the three to pick from. */}
      {record.opportunityId ? (
        <DealCard
          id={toText(record.opportunityId)}
          picker={linkRow('opportunityId')}
          title={toText(text('taskGroups.deal'))}
          companyTitle={toText(text('taskGroups.company'))}
        />
      ) : record.companyId ? (
        <CompanyCard
          id={toText(record.companyId)}
          picker={linkRow('companyId')}
          title={toText(text('taskGroups.company'))}
        />
      ) : null}
      {/* A converted lead's task, which its conversion gave the company
            and the deal, keeps the lead too: its card after theirs, the
            link read only, since a task takes a lead or a company. */}
      {(record.opportunityId || record.companyId) && record.leadId ? (
        <LeadCard
          id={toText(record.leadId)}
          picker={
            <InfoRow field='leadId' label={text('fields.name')}>
              <InlineField
                entity={entity}
                record={record}
                field={field('leadId')}
                editable={false}
                lookup={names}
                label={text(fieldLabelKey(entity, 'leadId'))}
              />
            </InfoRow>
          }
        />
      ) : record.opportunityId || record.companyId ? null : record.leadId ? (
        <LeadCard id={toText(record.leadId)} picker={linkRow('leadId')} />
      ) : (
        <InfoGroup title={text('taskGroups.linked')}>
          {['leadId', 'companyId', 'opportunityId'].map(row)}
        </InfoGroup>
      )}
    </>,
    // What it is, under its heading; what came of it is told in the
    // timeline, under the entry that completed it.
    descriptionIntro('taskDescriptionPlaceholder'),
  );
}

function OpportunityDetail({
  record,
  page,
  headingOf,
  companyCrumb,
  actionsOf,
  followUp,
  text,
  row,
  entity,
  editable,
  title,
  patch,
  convertedRow,
  inline,
  descriptionIntro,
}: DetailLayout): ReactElement {
  const stage = toText(record.stage);
  return page(
    headingOf(companyCrumb),
    actionsOf(
      <>
        <EvaluateButton request={followUp} />
      </>,
    ),
    <>
      {/* Two cards, as a contact's page has: the deal (who has it,
            where it stands and what kind it is, what it is worth and when
            it should close, how it came), then its company. */}
      <InfoGroup title={text('companyGroups.general')}>
        {row('ownerId')}
        <InfoRow field='stage' label={text('fields.stage')}>
          <StageField
            entity={entity}
            record={record}
            field='stage'
            editable={editable}
            title={title}
            // Every move clears both outcomes' fields first, as the
            // stepper did: a deal moved between lost and paused keeps no
            // stale reason or resume date.
            onSave={(values) =>
              patch({
                lostReason: null,
                pauseReason: null,
                resumeAt: null,
                ...values,
              })
            }
          />
        </InfoRow>
        {stage === 'paused' && row('resumeAt')}
        {/* What kind of business it is, right under where it stands;
            then what it is worth and when it should close or ship, the
            trade terms it is quoted under, and how it came. */}
        {row('businessType')}
        <InfoRow field='amount' label={text('fields.amount')}>
          {/* One value, its currency and number edited together in a
                pop-up, as a location is. */}
          <MoneyField
            entity={entity}
            record={record}
            amountKey='amount'
            editable={editable}
            label={text('fields.amount')}
            placeholder={toText(text('amountPlaceholder'))}
          />
          {/* Under it, the same amount in the company's base currency at
                the saved exchange rates; nothing without a rate for it. */}
          <ConvertedAmount
            amount={record.amount}
            currency={record.currency}
            className='block px-2 pb-1 text-xs'
          />
        </InfoRow>
        {row('expectedCloseAt')}
        {row('expectedShipDate')}
        {['incoterms', 'paymentTerms'].map(row)}
        {row('source')}
        {convertedRow}
        <RecordTimes record={record} />
      </InfoGroup>
      <CompanyCard
        signals
        id={record.companyId ? toText(record.companyId) : undefined}
        picker={
          <InfoRow field='companyId' label={text('fields.companyName')}>
            {inline('companyId')}
          </InfoRow>
        }
      />
    </>,
    descriptionIntro('dealDescriptionPlaceholder'),
  );
}

function CompanyDetail({
  page,
  headingOf,
  actionsOf,
  id,
  text,
  row,
  statusKey,
  entity,
  record,
  editable,
  title,
  patch,
  currentStatus,
  linkedinRow,
  locationRow,
  convertedRow,
  tabSlug,
  setTab,
  descriptionIntro,
}: DetailLayout): ReactElement {
  return page(
    headingOf(),
    // Watching it has its signals checked every week.
    actionsOf(<WatchButton companyId={id} />),
    <>
      {/* Who has it and where it stands (a churned company's reason
            beside its status). */}
      <InfoGroup title={text('companyGroups.general')}>
        {row('ownerId')}
        {statusKey && (
          <InfoRow field={statusKey} label={text(`fields.${statusKey}`)}>
            <StageField
              entity={entity}
              record={record}
              field={statusKey}
              editable={editable}
              title={title}
              onSave={patch}
            />
          </InfoRow>
        )}
        {/* The reason stays editable while the company is churned. */}
        {currentStatus === 'churned' && row('churnReason')}
        {['type', 'source'].map(row)}
        <RecordTimes record={record} />
      </InfoGroup>
      <InfoGroup title={text('companyGroups.company')}>
        <InfoRow field='website' label={text('fields.website')}>
          <WebsiteField
            entity={entity}
            record={record}
            editable={editable}
            label={text('fields.website')}
          />
        </InfoRow>
        {linkedinRow}
        {['industry', 'employees'].map(row)}
        <InfoRow field='annualRevenue' label={text('fields.annualRevenue')}>
          {/* One value, its currency and number edited together in a
                pop-up, as a location is. */}
          <MoneyField
            entity={entity}
            record={record}
            amountKey='annualRevenue'
            editable={editable}
            label={text('fields.annualRevenue')}
            placeholder={toText(text('amountPlaceholder'))}
          />
        </InfoRow>
        {locationRow}
        {convertedRow}
        {/* The administrator's own fields (custom-fields.tsx). */}
        <CustomFieldRows
          entity={entity}
          record={record}
          editable={editable}
          patch={patch}
        />
      </InfoGroup>
      {/* What the AI found on the web that happened to it, under its
            profile rather than a tab of its own (company-signals.tsx); a
            signal's notice, which opens /signals, opens the whole list. */}
      <SignalsCard
        companyId={id}
        companyName={toText(record.name)}
        openAll={tabSlug === 'signals'}
        onCloseAll={() => setTab('historyTab')}
      />
    </>,
    descriptionIntro('companyDescriptionPlaceholder'),
  );
}

function ContactDetail({
  page,
  headingOf,
  companyCrumb,
  actionsOf,
  text,
  row,
  convertedRow,
  record,
  linkedinRow,
  inline,
  entity,
  editable,
  patch,
}: DetailLayout): ReactElement {
  return page(
    headingOf(undefined, companyCrumb),
    actionsOf(null),
    <>
      {/* Three cards: the record, the person (their gender and how to
            reach them), and their company, with their part in it. */}
      <InfoGroup title={text('companyGroups.general')}>
        {['ownerId', 'source'].map(row)}
        {convertedRow}
        <RecordTimes record={record} />
      </InfoGroup>
      <InfoGroup title={text('contactGroups.reach')}>
        {['gender', 'phone', 'email'].map(row)}
        {linkedinRow}
        {/* The administrator's own fields (custom-fields.tsx). */}
        <CustomFieldRows
          entity={entity}
          record={record}
          editable={editable}
          patch={patch}
        />
      </InfoGroup>
      {/* The company is picked in its own card, which then reads what
            the company is. */}
      <CompanyCard
        id={record.companyId ? toText(record.companyId) : undefined}
        picker={
          <InfoRow field='companyId' label={text('fields.companyName')}>
            {inline('companyId')}
          </InfoRow>
        }
        // The person's place there: their job, whether they are its
        // primary contact and still there.
        standing={['jobTitle', 'primary', 'employed'].map(row)}
      />
    </>,
  );
}

function ApprovalDetail({
  record,
  meta,
  page,
  headingOf,
  actionsOf,
  names,
  text,
  row,
  statusKey,
  currentStatus,
  inline,
  descriptionIntro,
}: DetailLayout): ReactElement {
  // An approval (leads have LeadDetail). Its status moves only through its
  // actions, so it is shown rather than edited.
  const approver = record.approverId === meta.userId;
  return page(
    headingOf(),
    actionsOf(
      <>
        <ApprovalActions approval={record} names={names} />
      </>,
    ),
    <>
      <InfoGroup title={text('companyGroups.general')}>
        {row('ownerId')}
        {statusKey && (
          <InfoRow field={statusKey} label={text(`fields.${statusKey}`)}>
            {/* The marker says which side of it the approver is on. */}
            <span className='flex flex-wrap items-center gap-2 px-2 py-1.5'>
              <Status value={currentStatus} />
              {approver && (
                <StatusBadge
                  tone={currentStatus === 'pending' ? 'info' : 'neutral'}
                >
                  {text(
                    currentStatus === 'pending' ? 'yourDecision' : 'youApprove',
                  )}
                </StatusBadge>
              )}
            </span>
          </InfoRow>
        )}
        {['topic', 'approverId'].map(row)}
        <RecordTimes record={record} />
      </InfoGroup>
      {/* The deal it is asked about, a card of its own as a contact's
          company is: picked there, then where the deal stands. */}
      <DealCard
        id={record.opportunityId ? toText(record.opportunityId) : undefined}
        picker={
          <InfoRow field='opportunityId' label={text('fields.name')}>
            {inline('opportunityId')}
          </InfoRow>
        }
      />
    </>,
    // What is asked, under its heading, as a deal's description is.
    descriptionIntro('approvalDescriptionPlaceholder'),
  );
}

function SalesDocumentDetail({
  record,
  page,
  text,
  language,
  row,
  editable,
  patch,
  title,
  setForm,
  names,
}: DetailLayout): ReactElement {
  // Its number is its name, given by the server and never typed; the kind
  // stands beside it. Everything else is edited in place among the
  // particulars, and the lines by their own editor.
  const heading = (
    <div
      role='heading'
      aria-level={1}
      className='-ml-2 flex min-w-0 flex-wrap items-center gap-2 py-1.5'
    >
      <span className='px-2 font-heading text-xl font-semibold tracking-tight'>
        {title}
      </span>
      <KindTag value={record.kind} />
    </div>
  );
  // The printable page and its PDF are written in every language the
  // interface offers: ask for the one the reader is using.
  const printLang = language;
  const printPath = `/api/salesDocuments/${toText(record.id)}/print`;
  const printHref = resolveAppUrl(`${printPath}?lang=${printLang}`);
  const pdfHref = resolveAppUrl(`${printPath}.pdf?lang=${printLang}`);
  // The document it was made from, opening in the drawer: one link, not a
  // tree of the documents made from each other.
  const originId = toText(record.originDocumentId);
  const originRow = originId ? (
    <InfoRow field='originDocumentId' label={text('fields.originDocumentId')}>
      <div className='min-w-0 px-2 py-1.5'>
        <RecordLink
          entity='salesDocuments'
          lines='all'
          record={{
            id: originId,
            name: names[originId] ?? text('entities.salesDocuments'),
          }}
        />
      </div>
    </InfoRow>
  ) : null;
  return page(
    heading,
    {
      // What it may become, then the document in a new tab, as the browser
      // prints it (A4), or as a PDF to download.
      buttons: (
        <>
          <SalesDocumentConvert document={record} />
          <a
            className={buttonVariants({ size: 'sm', variant: 'outline' })}
            href={printHref}
            target='_blank'
            rel='noopener noreferrer'
          >
            <Printer />
            {text('salesDocument.print')}
          </a>
          <a
            className={buttonVariants({ size: 'sm', variant: 'outline' })}
            href={pdfHref}
            target='_blank'
            rel='noopener noreferrer'
          >
            <Download />
            {text('salesDocument.downloadPdf')}
          </a>
        </>
      ),
    },
    <>
      <InfoGroup title={text('companyGroups.general')}>
        {[
          'kind',
          'status',
          'ownerId',
          'opportunityId',
          'companyId',
          'contactId',
          'currency',
          'exchangeRate',
          'validUntil',
          'discountAmount',
          'taxAmount',
          'notes',
          'terms',
        ].map(row)}
        {originRow}
        <RecordTimes record={record} />
      </InfoGroup>
      {/* The approval it was submitted for, the latest one's state, and the
          button that submits it while none waits. */}
      <SalesDocumentApproval document={record} />
      {/* Where and how it ships: the ports, the vessel, the bill of lading,
          the container, the marks and the origin country, each edited in
          place. The origin country is a certificate of origin's own, but a
          value is shown on any document that has one. */}
      <InfoGroup title={text('salesDocument.shipping')}>
        {[
          'portOfLoading',
          'portOfDestination',
          'vessel',
          'blNumber',
          'containerNo',
          'shippingMarks',
          'originCountry',
        ].map(row)}
      </InfoGroup>
      {/* Shipping it: a delivery note's stock is deducted once, and when is
          kept by the server. */}
      <SalesDocumentShipment document={record} editable={editable} />
      {/* The lines and their totals; saving them sends the lines alone. */}
      <SalesDocumentItems
        record={record}
        editable={editable}
        onSave={(items) => patch({ items })}
      />
      {/* What was received against it and what is still outstanding; a
          receipt added here starts tied to the document, in its currency. */}
      <SalesDocumentPayments
        document={record}
        editable={editable}
        onAdd={() =>
          setForm({
            entity: 'payments',
            initial: {
              salesDocumentId: toText(record.id),
              currency: toText(record.currency),
            },
            titles: { [toText(record.id)]: title },
          })
        }
      />
    </>,
  );
}

function ProductDetail({
  record,
  page,
  headingOf,
  actionsOf,
  text,
  row,
  descriptionIntro,
}: DetailLayout): ReactElement {
  // A catalogue entry: its code and how it is sold (unit, price, currency),
  // its HS code for customs, its specification, and whether it is still
  // offered. Its name heads the page; its description is the page's intro.
  return page(
    headingOf(),
    actionsOf(null),
    <>
      <InfoGroup title={text('companyGroups.general')}>
        {[
          'sku',
          'unit',
          'currency',
          'unitPrice',
          'stockQuantity',
          'hsCode',
          'spec',
          'active',
        ].map(row)}
        <RecordTimes record={record} />
      </InfoGroup>
    </>,
    descriptionIntro('productDescriptionPlaceholder'),
  );
}

function PaymentDetail({
  record,
  page,
  headingOf,
  actionsOf,
  text,
  row,
  entity,
  editable,
  names,
  meta,
}: DetailLayout): ReactElement {
  // A receipt: what came in, in its currency, how and when it was received,
  // the document or company it settles, its reference and notes. The files
  // it carries are on its Attachments tab, as on every record that has them.
  return page(
    headingOf(),
    actionsOf(null),
    <>
      <InfoGroup title={text('companyGroups.general')}>
        <InfoRow field='amount' label={text('fields.amount')}>
          {/* One value, its currency and number edited together in a
              pop-up, as a deal's amount is. */}
          <MoneyField
            entity={entity}
            record={record}
            amountKey='amount'
            editable={editable}
            label={text('fields.amount')}
            placeholder={toText(text('amountPlaceholder'))}
          />
        </InfoRow>
        {[
          'method',
          'receivedAt',
          'salesDocumentId',
          'companyId',
          'reference',
          'notes',
        ].map(row)}
        <RecordTimes record={record} />
      </InfoGroup>
      {/* The receipt sales document of what came in: issued here once,
          then linked, never made twice. */}
      <PaymentReceipt
        payment={record}
        names={names}
        canIssue={
          editable && Boolean(meta.permissions.salesDocuments?.create)
        }
      />
    </>,
  );
}

export default function EntityDetail(props: DetailProps): ReactElement {
  const { layout, fallback } = useDetailLayout(props);
  if (!layout) return fallback;
  switch (props.entity) {
    case 'tasks':
      return <TaskDetail {...layout} />;
    case 'opportunities':
      return <OpportunityDetail {...layout} />;
    case 'companies':
      return <CompanyDetail {...layout} />;
    case 'contacts':
      return <ContactDetail {...layout} />;
    case 'salesDocuments':
      return <SalesDocumentDetail {...layout} />;
    case 'payments':
      return <PaymentDetail {...layout} />;
    case 'products':
      return <ProductDetail {...layout} />;
    default:
      return <ApprovalDetail {...layout} />;
  }
}
