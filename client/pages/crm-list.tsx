import {
  useCalendarSelection,
  shiftMonth,
} from '#components/crm/calendar-selection';
// Static, not lazy: rendered inside the form the moment a tab switch
// opens it, where a lazy one would leave nothing on screen while it loads.
import { CaptureTabs } from '../components/crm/capture-shell.js';
import { isDemoReadOnlyError } from '#lib/demo-mode';
import { AiStateTag } from '../components/crm/ai-state-tag.js';
import { DEFAULT_TIME_ZONE } from '../../server/providers/crm/zone-time.js';
import {
  PAGE_SIZE,
  useCrmScopeKey,
  useRefresh,
} from '../components/crm/api.js';
import { recordTitle } from '../components/crm/lookups.js';
import {
  fieldLabelKey,
  money,
  toText,
  writableField,
} from '../components/crm/api.js';
import {
  Fragment,
  lazy,
  startTransition,
  Suspense,
  useEffect,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';
import {
  RecordDrawerContext,
  useRecordDrawerState,
} from '../components/crm/record-drawer.js';
import { useLocation, useNavigate } from 'react-router';
import { useTranslation } from '@nocobase/i18n/client';
import { type FilterDimension, FilterMenu } from '#components/filter-menu';
import { useUrlSearch } from '#hooks/use-url-search';
import { openOnRowClick } from '../components/crm/row-open.js';
import { MonthPicker } from '../components/crm/month-picker.js';
import {
  useQuery,
  useQueryClient,
  type InfiniteData,
} from '@tanstack/react-query';
import {
  Plus,
  Download,
  Upload,
  LayoutList,
  Columns3,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { Button } from '#components/ui/button';
import { Tabs, TabsList, TabsTrigger } from '#components/ui/tabs';
import { KindTag } from '../components/crm/kind-tag.js';
import { StatusBadge } from '#components/status-badge';
import {
  Table,
  TableBody,
  TableCell,
  TableHeader,
  TableRow,
} from '#components/ui/table';
import {
  customColumn,
  customFieldsOf,
  mayReadCustomFields,
  withCustomColumns,
} from '../components/crm/custom-field-values.js';
import {
  useCrmApi,
  useCrmText,
  useMetadata,
  type Entity,
  type CrmRecord,
  type ListData,
  type Data,
  type BaseTotal,
  type StatisticsData,
  useCrmQuery,
} from '../components/crm/api.js';
import {
  CrmFrame,
  ErrorNotice,
  Loading,
  RecordLink,
  Status,
  Value,
} from '../components/crm/common.js';
import { BaseAmount } from '../components/crm/base-amount.js';
import { downloadCsv } from '../components/crm/csv.js';
import { SortableHead } from '../components/crm/sortable-head.js';
import {
  CrmListFeedback,
  ListFeedbackActions,
} from '../components/crm/list-feedback.js';
import { queryListState } from '../components/crm/list-state.js';
import { TaskList } from '../components/crm/task-list.js';
import { ClaimButton } from '../components/crm/lead-pool.js';
import { canClaim, inPool } from '../components/crm/lead-pool-rules.js';
import { TaskCalendar } from '../components/crm/task-calendar.js';
import { RecordBoard } from '../components/crm/record-board.js';

// The list renders these editors only when a person opens one.
const OpportunityCaptureDialog = lazy(async () => ({
  default: (await import('../components/crm/opportunity-capture.js'))
    .OpportunityCaptureDialog,
}));

const CompanyCaptureDialog = lazy(async () => ({
  default: (await import('../components/crm/company-capture.js'))
    .CompanyCaptureDialog,
}));

const RecordForm = lazy(async () => ({
  default: (await import('../components/crm/form.js')).RecordForm,
}));

const ReasonDialog = lazy(async () => ({
  default: (await import('../components/crm/reasons.js')).ReasonDialog,
}));

const ImportDialog = lazy(async () => ({
  default: (await import('../components/crm/import-export.js')).ImportDialog,
}));

const LeadCaptureDialog = lazy(async () => ({
  default: (await import('../components/crm/lead-capture.js'))
    .LeadCaptureDialog,
}));

// A list's column header; its band, height and padding are every table's
// (client/styles.css), as the template draws them.
const HEAD = 'text-sm';

// The choices of whose records a list page shows (the header's segmented
// control); objects not listed have none.
// Leads also have the lead pool: the open leads nobody owns, for anyone who
// sells to claim (lead-pool.tsx).
type Scope = 'all' | 'mine' | 'involved' | 'pool';

const scopes: Partial<Record<string, readonly Scope[]>> = {
  leads: ['all', 'mine', 'pool'],
  opportunities: ['all', 'mine'],
  companies: ['all', 'mine'],
  contacts: ['all', 'mine'],
  // An approval is mine whether I asked for it or decide it, a task
  // whether I own it or take part in it.
  approvals: ['all', 'involved'],
  tasks: ['all', 'involved'],
};

// The filter a card on the overview or the reports opens is named as that
// card is, where the metric's own name differs: the same leads are "New
// leads" on the card and in the filter, and each object's stalled records
// are named for the object.
const METRIC_TITLES: Partial<Record<string, string>> = {
  'leads.uncontacted': 'uncontactedCard',
  'leads.stale': 'staleLeads',
  'leads.pool': 'pooledLeads',
  'leads.newThisMonth': 'newLeads',
  'companies.stale': 'staleCompanies',
  'opportunities.stale': 'staleOpportunities',
};

// The records a list opens over itself (those its rows, cards and tasks link
// to, never the row's own), in the detail page's drawer; its code loads only when a record is first
// opened, and stays mounted after, so closing animates.
const RecordDrawer = lazy(() =>
  import('./crm-detail.js').then((module) => ({
    default: module.RecordDrawer,
  })),
);

function DrawerHost({ children }: { children: ReactNode }): ReactElement {
  const drawer = useRecordDrawerState();
  const [loaded, setLoaded] = useState(false);
  if (drawer.opened && !loaded) setLoaded(true);
  return (
    <RecordDrawerContext.Provider
      value={{ open: drawer.open, close: drawer.close, inDrawer: false }}
    >
      {children}
      {loaded && (
        <Suspense fallback={null}>
          <RecordDrawer
            target={drawer.opened}
            open={drawer.open}
            close={drawer.close}
          />
        </Suspense>
      )}
    </RecordDrawerContext.Provider>
  );
}

export default function CrmListPage(): ReactElement {
  const location = useLocation();
  // The path's first segment: on the way to a record page this component
  // can render once more with the new location, and the last segment would
  // then be an id.
  const entity = location.pathname.split('/').filter(Boolean)[0] as Entity;
  return (
    // Its filters live in the address (?search=, ?status=, ?ownerId=…), so
    // a link, a reload or Back opens the list as it was left.
    <EntityList key={entity} entity={entity} />
  );
}

function useListMetric(entity: Entity, param: (name: string) => string) {
  // A workspace card opens the list already filtered to its members: the
  // statistics endpoint names them when the page opens with a metric. The
  // global search's found records come in as one, named by the AI (`title`).
  const foundIds = param('ids');
  const metricKey = param('metric');
  const members = useCrmQuery<StatisticsData>(
    `${toText(entity)}/statistics?`,
    Boolean(metricKey) && !foundIds,
  );
  const metricIds = metricKey ? members.data?.members?.[metricKey] : undefined;
  const metricBase = metricKey ? members.data?.base?.[metricKey] : undefined;
  const activeMetric:
    | { key: string; ids: string[]; title?: string; base?: BaseTotal }
    | undefined = foundIds
    ? {
        key: 'found',
        ids: foundIds.split(',').filter(Boolean),
        // Plain text from the address, cut as the search cuts it.
        title: param('found').slice(0, 60),
      }
    : metricKey && metricIds
      ? { key: metricKey, ids: metricIds, base: metricBase }
      : undefined;
  // Opened from a card, the records wait for the card's members: read
  // before, they would show unfiltered for a moment. A card the statistics
  // do not name, or that fail, leaves the records unfiltered as before.
  const metricPending = Boolean(metricKey) && !foundIds && members.isPending;
  return { activeMetric, metricPending };
}

function EntityList({ entity }: { entity: Entity }): ReactElement {
  const navigate = useNavigate();
  const { text, language } = useCrmText();
  const { t } = useTranslation();
  const { data: meta, error: metadataError } = useMetadata();
  const api = useCrmApi();
  const scopeKey = useCrmScopeKey();
  // The list's filters, kept in the address: the keyword (?search=, which
  // the global search's "All N" opens with), the menu's conditions, and a
  // statistic card's records (?metric=) or the global search's found ones
  // (?ids=a,b&found=title). A value the list does not offer is ignored.
  const {
    searchParams,
    search,
    inputProps: keywordInput,
    updateParams,
    clear,
  } = useUrlSearch({ param: 'search' });
  const param = (name: string): string => searchParams.get(name) ?? '';
  // Whose records: everyone's or the ones I own; for tasks also the ones
  // I take part in, for approvals the ones I decide.
  // The task and approval lists open on the reader's own (a task owned
  // or taken part in, an approval asked for or decided); every other list
  // on everyone's.
  const [scope, setScope] = useState<Scope>(
    entity === 'tasks' || entity === 'approvals' ? 'involved' : 'all',
  );
  // The task list's tab: what is to do, or what is done or cancelled.
  // Leads and opportunities are worked as funnels, so they open on the
  // board; the rest, tasks too (the calendar beside the list), on the list.
  const [view, setView] = useState(
    ['leads', 'opportunities'].includes(entity) ? 'board' : 'list',
  );
  const [page, setPage] = useState(1);
  // The column the list is sorted by, from a header click; unset, the server
  // lists the newest first.
  const [sort, setSort] = useState<{
    key: string;
    direction: 'asc' | 'desc';
  }>();
  // Unfiltered on purpose: the title shows how many leads exist, not how
  // many match the current filters. One row is enough to learn the total.
  const totals = useQuery({
    enabled: scopeKey[1] !== 'anonymous',
    queryKey: [...scopeKey, `${toText(entity)}?pageSize=1`],
    queryFn: () => api<ListData>(`${toText(entity)}?pageSize=1`),
  });
  const { activeMetric, metricPending } = useListMetric(entity, param);
  const [month, setMonth] = useState(() =>
    new Date().toISOString().slice(0, 7),
  );
  const selection = useCalendarSelection();
  // Today's date in the business timezone, the key the calendar cells use.
  // Read once on mount: a page open across midnight is rare enough.
  // oxlint-disable-next-line react/hook-use-state -- Keep the initial value for this mount.
  const [now] = useState(() => new Date());
  const today = new Intl.DateTimeFormat('en-CA', {
    timeZone: meta?.settings.timeZone ?? DEFAULT_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
  const [form, setForm] = useState<{ id?: string; input: Data }>();
  // New lead with the AI first, when the assistant is on (lead-capture.tsx).
  const [capturing, setCapturing] = useState(false);
  // Either entry's dialog open, the other's code loads, so switching tabs
  // shows it at once.
  useEffect(() => {
    if (capturing) void import('../components/crm/form.js');
  }, [capturing]);
  useEffect(() => {
    if (form && !form.id && entity === 'leads')
      void import('../components/crm/lead-capture.js');
    if (form && !form.id && entity === 'opportunities')
      void import('../components/crm/opportunity-capture.js');
    if (form && !form.id && entity === 'companies')
      void import('../components/crm/company-capture.js');
  }, [form, entity]);
  // The pasted text survives a switch to the form and back; closing either
  // dialog drops it.
  const [draft, setDraft] = useState('');
  // New company with the AI: the name and what was added, kept likewise.
  const [companyDraft, setCompanyDraft] = useState({ name: '', note: '' });
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState<unknown>();
  const refresh = useRefresh();
  // A card dropped on a closing status waits here until its reason is given;
  // the server refuses the status without one, and rightly so.
  const [invalidating, setInvalidating] = useState<{
    record: CrmRecord;
    stage: string;
  }>();
  const [moving, setMoving] = useState(false);
  // The card that just landed in a column, marked for a moment so the eye
  // finds it among the others; the mark clears on its own.
  const [landed, setLanded] = useState<string>();
  useEffect(() => {
    if (!landed) return;
    const timer = setTimeout(() => setLanded(undefined), 2000);
    return () => clearTimeout(timer);
  }, [landed]);
  const client = useQueryClient();
  const definition = meta?.definitions[entity];
  const selectedFilters = () => {
    const users = meta?.users ?? [];
    const hasField = (key: string): boolean =>
      Boolean(definition?.fields.some((f) => f.key === key));
    const offered = (name: string, values: readonly string[]): string => {
      const value = param(name);
      return values.includes(value) ? value : '';
    };
    const status = offered('status', definition?.statuses ?? []);
    const ownerId = offered(
      'ownerId',
      users.map((u) => u.id),
    );
    const participantId =
      entity === 'tasks'
        ? offered(
            'participantId',
            users.filter((u) => !u.disabled).map((u) => u.id),
          )
        : '';
    const topicOptions =
      definition?.fields.find((f) => f.key === 'topic')?.options ?? [];
    const topic = entity === 'approvals' ? offered('topic', topicOptions) : '';
    const approverId =
      entity === 'approvals'
        ? offered(
            'approverId',
            users.filter((u) => u.canApprove).map((u) => u.id),
          )
        : '';
    const employed = hasField('employed')
      ? offered('employed', ['true', 'false'])
      : '';
    const sourceOptions = meta?.settings.options.source ?? [];
    const source = hasField('source') ? offered('source', sourceOptions) : '';
    // The select custom fields, each a condition under its own key; sent
    // together as one `custom` filter (custom-fields.tsx).
    const customSelects = mayReadCustomFields(meta, entity)
      ? customFieldsOf(meta, entity).filter((f) => f.type === 'select')
      : [];
    const customChosen = Object.fromEntries(
      customSelects
        .map((f): [string, string] => [f.key, offered(f.key, f.options ?? [])])
        .filter(([, value]) => value),
    );
    const custom = Object.keys(customChosen).length
      ? JSON.stringify(customChosen)
      : '';
    const filtering = Boolean(
      search ||
      custom ||
      status ||
      ownerId ||
      source ||
      employed ||
      topic ||
      approverId ||
      participantId,
    );
    return {
      users,
      hasField,
      status,
      ownerId,
      participantId,
      topicOptions,
      topic,
      approverId,
      employed,
      sourceOptions,
      source,
      customSelects,
      customChosen,
      custom,
      filtering,
    };
  };
  const {
    users,
    hasField,
    status,
    ownerId,
    participantId,
    topicOptions,
    topic,
    approverId,
    employed,
    sourceOptions,
    source,
    customSelects,
    customChosen,
    custom,
    filtering,
  } = selectedFilters();
  // A changed condition starts again from the first page.
  const filterKey = [
    search,
    status,
    ownerId,
    source,
    employed,
    topic,
    approverId,
    participantId,
    custom,
    activeMetric?.key,
  ].join('|');
  const [pagedKey, setPagedKey] = useState(filterKey);
  if (pagedKey !== filterKey) {
    setPagedKey(filterKey);
    setPage(1);
  }
  const setFilter = (name: string, value: string | null): void =>
    updateParams((next) => {
      if (value) next.set(name, value);
      else next.delete(name);
    });
  // A drop moves the card between the two columns' cached pages at once,
  // so it lands where it was dropped before the server has answered; the
  // refresh afterwards makes the columns exact, and a failure reloads them.
  const moveInCache = (record: CrmRecord, stage: string): void => {
    const statusField = definition?.statusField;
    if (!statusField) return;
    const prefix = [...scopeKey, `${toText(entity)}/board`];
    const columns = client.getQueriesData<InfiniteData<ListData>>({
      queryKey: prefix,
    });
    const from = toText(record[statusField]);
    const full =
      columns
        .flatMap(([, data]) => data?.pages.flatMap((p) => p.data) ?? [])
        .find((r) => r.id === record.id) ?? record;
    for (const [queryKey, data] of columns) {
      if (!data) continue;
      const column = toText(queryKey[prefix.length]);
      if (column === from)
        client.setQueryData<InfiniteData<ListData>>(queryKey, {
          ...data,
          pages: data.pages.map((p) => ({
            ...p,
            data: p.data.filter((r) => r.id !== record.id),
            meta: { ...p.meta, total: Math.max(0, p.meta.total - 1) },
          })),
        });
      else if (column === stage)
        client.setQueryData<InfiniteData<ListData>>(queryKey, {
          ...data,
          pages: data.pages.map((p, i) => ({
            ...p,
            data:
              i === 0 ? [{ ...full, [statusField]: stage }, ...p.data] : p.data,
            meta: { ...p.meta, total: p.meta.total + 1 },
          })),
        });
    }
  };
  const move = async (record: CrmRecord, patch: Data): Promise<void> => {
    setMoving(true);
    setError(undefined);
    const stage = definition?.statusField
      ? patch[definition.statusField]
      : undefined;
    if (typeof stage === 'string') {
      moveInCache(record, stage);
      setLanded(toText(record.id));
    }
    try {
      await api(`${toText(entity)}/${toText(record.id)}`, 'PATCH', patch);
      setInvalidating(undefined);
      await refresh();
    } catch (e) {
      // Demo Mode reports its refusal itself: the reason dialog closes.
      if (isDemoReadOnlyError(e)) setInvalidating(undefined);
      setError(e);
      await refresh();
    } finally {
      setMoving(false);
    }
  };
  // A choice this object does not offer (the page kept from another
  // object's) reads as everyone's.
  const listRequests = () => {
    const whose = scopes[entity]?.includes(scope) ? scope : 'all';
    const params = new URLSearchParams({
      q: search,
      status,
      ownerId: whose === 'mine' ? toText(meta?.userId) : ownerId,
      source,
      employed,
      topic,
      approverId,
      participantId: entity === 'tasks' ? participantId : '',
      involvedId: whose === 'involved' ? toText(meta?.userId) : '',
      pool: whose === 'pool' ? 'true' : '',
      page: toText(page),
      pageSize: String(PAGE_SIZE),
    });
    if (activeMetric) params.set('ids', activeMetric.ids.join(','));
    if (custom) params.set('custom', custom);
    // Each board column pages its own status through the list endpoint, so it
    // takes the filters without page, size or status.
    const columnParams = new URLSearchParams(params);
    for (const key of ['page', 'pageSize', 'status']) columnParams.delete(key);
    const listParams = new URLSearchParams(params);
    if (sort)
      listParams.set(
        'orderBy',
        sort.direction === 'desc' ? `-${sort.key}` : sort.key,
      );
    // Tasks, unsorted by the reader, come soonest first, those with no time
    // last.
    else if (entity === 'tasks') listParams.set('orderBy', 'dueAt');
    // The pool, the latest to arrive first.
    else if (whose === 'pool') listParams.set('orderBy', '-pooledAt');
    const path = `${toText(entity)}?${listParams.toString()}`;
    return { whose, params, columnParams, path };
  };
  const { whose, params, columnParams, path } = listRequests();
  const query = useQuery({
    queryKey: [...scopeKey, path],
    queryFn: () => api<ListData>(path),
    // Only the list reads it: the board's columns and the calendar read
    // their own, and the task list its sections (TaskList).
    enabled:
      Boolean(definition) &&
      view === 'list' &&
      entity !== 'tasks' &&
      !metricPending,
    // While the AI works on a row here, look again every few seconds.
    refetchInterval: (q) =>
      Object.values(q.state.data?.meta.ai ?? {}).includes('running')
        ? 5000
        : false,
  });
  // The calendar reads one month from the server, by when tasks
  // happen, with the same filters as the list. The range is widened by a
  // day either side so every business timezone's month is covered; the
  // cells only draw the days they own. Pages are read until the month is
  // complete: a month's tasks are bounded, and a cell needs them all
  // to say how many it hides.
  const monthStart = Date.UTC(
    Number(month.slice(0, 4)),
    Number(month.slice(5)) - 1,
    1,
  );
  const monthEnd = Date.UTC(
    Number(month.slice(0, 4)),
    Number(month.slice(5)),
    1,
  );
  const calendarParams = new URLSearchParams(params);
  for (const key of ['page', 'pageSize']) calendarParams.delete(key);
  calendarParams.set('dueFrom', new Date(monthStart - 86400000).toISOString());
  calendarParams.set('dueTo', new Date(monthEnd + 86400000).toISOString());
  // The list's largest page; a month of more than 5,000 tasks shows its
  // first 5,000.
  calendarParams.set('pageSize', '100');
  const calendarPath = `${toText(entity)}?${calendarParams.toString()}`;
  const calendar = useQuery({
    queryKey: [...scopeKey, calendarPath],
    queryFn: async () => {
      const all: CrmRecord[] = [];
      for (let page = 1; page <= 50; page++) {
        const result = await api<ListData>(
          `${calendarPath}&page=${toText(page)}`,
        );
        all.push(...result.data);
        if (result.meta.page * result.meta.pageSize >= result.meta.total) break;
      }
      return all;
    },
    enabled: Boolean(definition) && view === 'calendar' && !metricPending,
  });
  // The list and the calendar as the template's list feedback reads them
  // (components/crm/list-feedback.tsx): a statistic chip, or another choice
  // of whose records than the page opens on, narrows them as a filter does.
  const defaultScope: Scope =
    entity === 'tasks' || entity === 'approvals' ? 'involved' : 'all';
  const narrowed = filtering || Boolean(activeMetric) || whose !== defaultScope;
  const listState = queryListState(
    query,
    query.data?.data.length ?? 0,
    narrowed,
  );
  const calendarState = queryListState(
    calendar,
    calendar.data?.length ?? 0,
    narrowed,
  );
  const monthTitle = new Intl.DateTimeFormat(language, {
    year: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  }).format(
    new Date(
      Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)) - 1, 1),
    ),
  );
  const listPresentation = () => {
    const writable = Boolean(meta?.permissions[entity]?.create);
    // New with the AI: the assistant on and the form capture switched on,
    // and for this form (its page under Agents).
    const capture = meta?.agents?.capture;
    const captureOffered =
      meta?.assistant === true &&
      capture?.enabled !== false &&
      capture?.triggers[toText(entity)] !== false;
    // The names the records link to: the list's, or on the board its
    // columns' (the list is not read there).
    const lookup: Record<string, string> =
      view === 'board'
        ? Object.fromEntries(
            client
              .getQueriesData<InfiniteData<ListData>>({
                queryKey: [...scopeKey, `${toText(entity)}/board`],
              })
              .flatMap(([, data]) => data?.pages ?? [])
              .flatMap((p) => Object.entries(p.meta.titles ?? {})),
          )
        : (query.data?.meta.titles ?? {});
    const read = meta?.permissions[entity]?.read;
    // A lead's name cell carries "name / company", so the company column would
    // repeat it.
    let columns =
      definition?.columns.filter(
        (key) =>
          read &&
          (read.fields === '*' || read.fields.includes(key)) &&
          !(entity === 'leads' && key === 'company') &&
          // A document's total is drawn with its currency, so the
          // currency's own column would repeat it; a product's unit price
          // and a payment's amount likewise.
          !(
            (entity === 'salesDocuments' ||
              entity === 'payments' ||
              entity === 'products') &&
            key === 'currency'
          ),
      ) ?? [];
    // A product's stock is part of what the catalogue shows, even from a
    // server whose columns do not list it yet; a reader allowed the field
    // sees it, as they see the others.
    if (
      entity === 'products' &&
      read &&
      (read.fields === '*' || read.fields.includes('stockQuantity')) &&
      !columns.includes('stockQuantity')
    )
      columns = [...columns, 'stockQuantity'];
    return { writable, captureOffered, lookup, columns, read };
  };
  const { writable, captureOffered, lookup, columns, read } =
    listPresentation();
  // A header click sorts by its column: numbers and dates start from the
  // largest and latest, the rest from A; a second click reverses it and a
  // third returns to the default order.
  const firstDirection = (key: string): 'asc' | 'desc' => {
    const type = definition?.fields.find((field) => field.key === key)?.type;
    return type === 'number' ||
      type === 'date' ||
      type === 'datetime' ||
      (!type && key.endsWith('At'))
      ? 'desc'
      : 'asc';
  };
  const sortBy = (key: string): void => {
    const first = firstDirection(key);
    setSort(
      sort?.key !== key
        ? { key, direction: first }
        : sort.direction === first
          ? { key, direction: first === 'asc' ? 'desc' : 'asc' }
          : undefined,
    );
    setPage(1);
  };
  const newButton = (
    <>
      {writable && (
        <Button
          variant='contrast'
          onClick={() =>
            // A new lead, opportunity or company starts with the AI while
            // the assistant is on and the form capture switched on; the
            // form is a tab away.
            (entity === 'leads' ||
              entity === 'opportunities' ||
              entity === 'companies') &&
            captureOffered
              ? setCapturing(true)
              : setForm({ input: {} })
          }
        >
          <Plus />
          {text('newRecord', { entity: text(`entity.${toText(entity)}`) })}
        </Button>
      )}
    </>
  );
  // Clear filters: every condition and the statistic card's records gone,
  // whose records back to what the page opens on, the sorting kept.
  const clearFilters = (): void => {
    clear((next) => {
      for (const name of [
        'status',
        'ownerId',
        'source',
        'employed',
        'topic',
        'approverId',
        'participantId',
        'metric',
        'ids',
        'found',
        ...customSelects.map((f) => f.key),
      ])
        next.delete(name);
    });
    setScope(defaultScope);
  };
  if (metadataError)
    return (
      <CrmFrame title={text(`entities.${toText(entity)}`)}>
        <ErrorNotice error={metadataError} />
      </CrmFrame>
    );
  if (!meta || !definition) return <Loading />;
  // The view switch, the task scope, the search toggle and the CSV
  // actions sit in the header beside the create button, not on a row of
  // their own.
  const views: [string, typeof LayoutList][] = [
    ['list', LayoutList],
    ...(['leads', 'companies', 'opportunities'].includes(entity)
      ? [['board', Columns3] as [string, typeof LayoutList]]
      : []),
    ...(entity === 'tasks'
      ? [['calendar', CalendarDays] as [string, typeof LayoutList]]
      : []),
  ];
  const feedbackQuery =
    view === 'calendar'
      ? { state: calendarState, query: calendar }
      : view === 'list' && entity !== 'tasks'
        ? { state: listState, query }
        : undefined;
  const buildFilters = () => {
    const people = (list: typeof users) =>
      list.map((u) => ({ value: u.id, label: u.name }));
    const personSearch = { placeholder: t('listToolbar.searchPeople') };
    const ownerLabel = toText(
      text(entity === 'approvals' ? 'fields.applicant' : 'owner'),
    );
    // The menu's conditions, those this object has; a statistic card's or the
    // global search's records show as a chip of their own.
    const filterDimensions: FilterDimension[] = [
      ...(activeMetric
        ? [
            {
              key: 'metric',
              label: toText(text('showing')),
              options: [],
              value: activeMetric.key,
              valueLabel: toText(
                activeMetric.title !== undefined
                  ? text('globalSearch.foundChip', {
                      title: activeMetric.title,
                    })
                  : text(
                      METRIC_TITLES[`${toText(entity)}.${activeMetric.key}`] ??
                        activeMetric.key,
                    ),
              ),
              onChange: () =>
                updateParams((next) => {
                  for (const name of ['metric', 'ids', 'found'])
                    next.delete(name);
                }),
              chipOnly: true,
            },
          ]
        : []),
      ...(definition.statuses.length
        ? [
            {
              key: 'status',
              label: toText(text('fields.status')),
              options: definition.statuses.map((v) => ({
                value: v,
                label: toText(text(`options.${toText(v)}`)),
              })),
              value: status || null,
              onChange: (value: string | null) => setFilter('status', value),
            },
          ]
        : []),
      {
        key: 'ownerId',
        label: ownerLabel,
        options: people(users),
        value: ownerId || null,
        onChange: (value) => setFilter('ownerId', value),
        search: personSearch,
      },
      ...(entity === 'tasks'
        ? [
            {
              key: 'participantId',
              label: toText(text('fields.internalParticipants')),
              options: people(users.filter((u) => !u.disabled)),
              value: participantId || null,
              onChange: (value: string | null) =>
                setFilter('participantId', value),
              search: personSearch,
            },
          ]
        : []),
      ...(entity === 'approvals'
        ? [
            {
              key: 'topic',
              label: toText(text('fields.topic')),
              options: topicOptions.map((v) => ({
                value: v,
                label: toText(text(`options.${toText(v)}`)),
              })),
              value: topic || null,
              onChange: (value: string | null) => setFilter('topic', value),
            },
            {
              key: 'approverId',
              label: toText(text('fields.approverId')),
              options: people(users.filter((u) => u.canApprove)),
              value: approverId || null,
              onChange: (value: string | null) =>
                setFilter('approverId', value),
              search: personSearch,
            },
          ]
        : []),
      ...(hasField('employed')
        ? [
            {
              key: 'employed',
              label: toText(text('fields.employed')),
              options: [
                { value: 'true', label: toText(text('yes')) },
                { value: 'false', label: toText(text('no')) },
              ],
              value: employed || null,
              onChange: (value: string | null) => setFilter('employed', value),
            },
          ]
        : []),
      // The select custom fields, their choices as written.
      ...customSelects.map((f) => ({
        key: f.key,
        label: f.label,
        options: (f.options ?? []).map((o) => ({ value: o, label: o })),
        value: customChosen[f.key] || null,
        onChange: (value: string | null) => setFilter(f.key, value),
      })),
      ...(hasField('source')
        ? [
            {
              key: 'source',
              label: toText(text('fields.source')),
              options: sourceOptions.map((v) => ({
                value: v,
                label: toText(
                  text(`options.${toText(v)}`, { defaultValue: v }),
                ),
              })),
              value: source || null,
              onChange: (value: string | null) => setFilter('source', value),
            },
          ]
        : []),
    ];
    return filterDimensions;
  };
  const toolbar = () => (
    <>
      {/* The calendar's month, left of the view switch: its own stepper
          rather than <input type="month">, whose native control speaks the
          browser's language, not the app's. On a phone the calendar card
          carries its own. */}
      {entity === 'tasks' && view === 'calendar' && (
        <div className='hidden items-center gap-1 lg:flex'>
          <Button
            variant='ghost'
            size='icon-sm'
            aria-label={text('previousMonth')}
            onClick={() => setMonth(shiftMonth(month, -1))}
          >
            <ChevronLeft />
          </Button>
          {/* The month opens a picker of months, this month among them. */}
          <MonthPicker
            month={month}
            current={today.slice(0, 7)}
            title={monthTitle}
            onChange={setMonth}
          />
          <Button
            variant='ghost'
            size='icon-sm'
            aria-label={text('nextMonth')}
            onClick={() => setMonth(shiftMonth(month, 1))}
          >
            <ChevronRight />
          </Button>
        </div>
      )}
      {/* Whose records: everyone's or the ones I own, and the tasks I take
          part in or the approvals I ask for or decide, for every view alike. */}
      {scopes[entity] && (
        <Tabs
          value={whose}
          onValueChange={(next) => {
            setScope(next as Scope);
            setPage(1);
          }}
        >
          <TabsList aria-label={text('listScope')}>
            {scopes[entity].map((value) => (
              <TabsTrigger key={value} value={value}>
                {text(
                  value === 'all'
                    ? 'team'
                    : value === 'pool'
                      ? 'pool.tab'
                      : value,
                )}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
      )}
      {/* A switch with one position says nothing: an object with only the
          list (contacts, approvals) shows none. */}
      {views.length > 1 && (
        // The same segmented control as the task list's tabs, icons alone,
        // each named for screen readers and on hover.
        <Tabs value={view} onValueChange={(next) => setView(String(next))}>
          <TabsList>
            {views.map(([name, Icon]) => (
              <TabsTrigger
                key={name}
                value={name}
                className='px-2'
                aria-label={text(name)}
                title={text(name)}
              >
                <Icon />
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
      )}
      {/* Retry a list or month that failed, or clear filters that leave
          nothing; the task list and the board's columns offer their own. */}
      {feedbackQuery && !metricPending && (
        <ListFeedbackActions
          state={feedbackQuery.state}
          onClear={clearFilters}
          onRetry={() => void feedbackQuery.query.refetch()}
          busy={feedbackQuery.query.isFetching}
        />
      )}
      {/* Tasks are not imported or exported. */}
      {entity !== 'tasks' && (
        <div className='flex gap-2'>
          {writable && (
            <Button
              variant='ghost'
              size='icon'
              aria-label={text('import')}
              title={text('import')}
              onClick={() => setImporting(true)}
            >
              <Upload />
            </Button>
          )}
          {/* Export is a manager's action; the server refuses it otherwise. */}
          {meta?.export && (
            <Button
              variant='ghost'
              size='icon'
              aria-label={text('export')}
              title={text('export')}
              onClick={() => {
                void (async () => {
                  try {
                    const response = await api<{ data: CrmRecord[] }>(
                      `${toText(entity)}/export?${params.toString()}`,
                    );
                    const ownColumns =
                      definition?.fields.map((f) => f.key) ?? [];
                    // A field the server fills in or keeps has nothing to
                    // export as a client's column.
                    const exportFields =
                      definition?.fields.filter(writableField) ?? [];
                    // The custom fields after the CRM's own, each under its
                    // label (custom-fields.tsx).
                    const custom = mayReadCustomFields(meta, entity)
                      ? customFieldsOf(meta, entity)
                      : [];
                    downloadCsv(
                      `${toText(entity)}.csv`,
                      [
                        ...exportFields
                          .map((f) => f.key)
                          .filter(
                            (key) =>
                              read &&
                              (read.fields === '*' ||
                                read.fields.includes(key)),
                          ),
                        ...custom.map((f) => customColumn(f, ownColumns)),
                      ],
                      response.data.map((r) =>
                        withCustomColumns(r, custom, ownColumns),
                      ),
                    );
                  } catch (e) {
                    setError(e);
                  }
                })();
              }}
            >
              <Download />
            </Button>
          )}
        </div>
      )}
    </>
  );

  const renderTable = () => (
    // Its rows, or in their place the list's feedback (loading, nothing
    // yet, no results, denied, failed), the create button staying in the
    // header.
    <CrmListFeedback state={listState} empty={text('emptyDescription')}>
      {query.data && (
        <>
          {/* A list's table in the template's frame, as the task list's is;
                the records its rows link to open in a drawer over it. */}
          <DrawerHost>
            <div className='overflow-hidden rounded-lg border'>
              <Table>
                {/* A quiet header: small muted words on the hover grey. */}
                <TableHeader>
                  <TableRow className='border-border hover:bg-transparent'>
                    {columns.map((key) => {
                      const title =
                        key === 'name' && entity === 'leads'
                          ? text('leadTitle')
                          : text(fieldLabelKey(entity, toText(key)));
                      return (
                        <SortableHead
                          className={HEAD}
                          key={key}
                          title={title}
                          direction={sort?.key === key && sort.direction}
                          onClick={() => sortBy(key)}
                        />
                      );
                    })}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {query.data.data.map((record) => (
                    <Fragment key={record.id}>
                      {/* Ruled as the card is framed. */}
                      {/* Its empty space opens the record too. */}
                      <TableRow
                        className='cursor-pointer border-border'
                        onClick={openOnRowClick(
                          `/${entity}/${toText(record.id)}`,
                          (path) => void navigate(path),
                        )}
                      >
                        {columns.map((key) => (
                          <TableCell
                            // Every value, the name included, is cut with an
                            // ellipsis, so a cell never runs over the next one,
                            // which on a phone put two columns' text on top of
                            // each other.
                            className='max-w-72 truncate'
                            key={key}
                          >
                            {key === 'name' ||
                            (entity === 'salesDocuments' && key === 'number') ? (
                              <span className='flex min-w-0 flex-col items-start gap-1'>
                                {/* The row's own record: its page, outside
                                    the drawer the records it links to open
                                    in. */}
                                <RecordDrawerContext.Provider value={undefined}>
                                  <RecordLink
                                    entity={entity}
                                    record={{
                                      id: record.id,
                                      // A contact's company is its own column
                                      // here, so the link is the bare name.
                                      name:
                                        entity === 'contacts'
                                          ? toText(record.name)
                                          : recordTitle(entity, record, lookup),
                                    }}
                                  />
                                </RecordDrawerContext.Provider>
                                {/* Under the name: the AI at work on the
                                  row, or its suggestion waiting, as on
                                  the board. */}
                                <AiRowMark
                                  state={
                                    query.data.meta.ai?.[toText(record.id)]
                                  }
                                  review={entity === 'approvals'}
                                />
                              </span>
                            ) : entity === 'approvals' && key === 'topic' ? (
                              record[key] ? (
                                <KindTag value={record[key]} />
                              ) : (
                                '—'
                              )
                            ) : key === 'status' &&
                              entity === 'approvals' &&
                              record.status === 'pending' &&
                              record.approverId === meta?.userId ? (
                              // The reader's own queue, marked as on the page.
                              <span className='flex flex-wrap items-center gap-2'>
                                <Status value={record.status} />
                                <StatusBadge tone='info'>
                                  {text('yourDecision')}
                                </StatusBadge>
                              </span>
                            ) : key === 'ownerId' &&
                              entity === 'leads' &&
                              inPool(record) ? (
                              // No owner, and the claim.
                              <span className='flex items-center gap-2'>
                                <span className='text-muted-foreground'>
                                  {text('pool.unassigned')}
                                </span>
                                {canClaim(meta) && (
                                  <ClaimButton
                                    leadId={toText(record.id)}
                                    size='xs'
                                  />
                                )}
                              </span>
                            ) : entity === 'salesDocuments' &&
                              key === 'total' ? (
                              // The amount in the document's currency, as
                              // its page reads it.
                              <span className='tabular-nums'>
                                {money(record.total, toText(record.currency), language)}
                              </span>
                            ) : entity === 'products' &&
                              key === 'unitPrice' ? (
                              // The price with its currency, in one column.
                              <span className='tabular-nums'>
                                {money(record.unitPrice, toText(record.currency), language)}
                              </span>
                            ) : (
                              <Value
                                record={record}
                                field={
                                  definition.fields.find(
                                    (f) => f.key === key,
                                  ) ?? {
                                    key,
                                  }
                                }
                                lookup={lookup}
                              />
                            )}
                          </TableCell>
                        ))}
                      </TableRow>
                    </Fragment>
                  ))}
                </TableBody>
              </Table>
            </div>
          </DrawerHost>
          <div className='flex items-center justify-between text-sm text-muted-foreground'>
            <span>
              {text('page', {
                page,
                pages: Math.max(
                  1,
                  Math.ceil(query.data.meta.total / PAGE_SIZE),
                ),
              })}
            </span>
            <div className='flex gap-2'>
              <Button
                variant='outline'
                disabled={page === 1}
                onClick={() => setPage(page - 1)}
              >
                {text('previous')}
              </Button>
              <Button
                variant='outline'
                disabled={page * PAGE_SIZE >= query.data.meta.total}
                onClick={() => setPage(page + 1)}
              >
                {text('next')}
              </Button>
            </div>
          </div>
        </>
      )}
    </CrmListFeedback>
  );
  const listDialogs = () => (
    <>
      <Suspense fallback={null}>
        {capturing && entity === 'opportunities' && (
          <OpportunityCaptureDialog
            draft={draft}
            onDraft={setDraft}
            onClose={() => {
              setCapturing(false);
              setDraft('');
            }}
            onForm={() =>
              // A transition: the AI's dialog stays until the form's code
              // has loaded, rather than nothing showing in between.
              startTransition(() => {
                setCapturing(false);
                setForm({ input: {} });
              })
            }
          />
        )}
        {capturing && entity === 'companies' && (
          <CompanyCaptureDialog
            draft={companyDraft}
            onDraft={setCompanyDraft}
            onClose={() => {
              setCapturing(false);
              setCompanyDraft({ name: '', note: '' });
            }}
            onForm={() =>
              startTransition(() => {
                setCapturing(false);
                // The name typed carries over into the form.
                setForm({
                  input: companyDraft.name.trim()
                    ? { name: companyDraft.name.trim() }
                    : {},
                });
              })
            }
          />
        )}
        {capturing && entity === 'leads' && (
          <LeadCaptureDialog
            draft={draft}
            onDraft={setDraft}
            onClose={() => {
              setCapturing(false);
              setDraft('');
            }}
            onForm={() =>
              // A transition: the AI's dialog stays until the form's code
              // has loaded, rather than nothing showing in between.
              startTransition(() => {
                setCapturing(false);
                setForm({ input: {} });
              })
            }
          />
        )}
        {form && (
          <RecordForm
            entity={entity}
            initial={form.input}
            id={form.id}
            titles={lookup}
            tabs={
              (entity === 'leads' ||
                entity === 'opportunities' ||
                entity === 'companies') &&
              !form.id &&
              captureOffered
                ? // Switching to the AI's entry leaves this form: unsaved
                  // input is asked about first, as on closing it.
                  (leave: (then: () => void) => void) => (
                    <CaptureTabs
                      current='form'
                      onSwitch={() =>
                        leave(() =>
                          startTransition(() => {
                            setForm(undefined);
                            setCapturing(true);
                          }),
                        )
                      }
                    />
                  )
                : undefined
            }
            onClose={() => {
              setForm(undefined);
              setDraft('');
              setCompanyDraft({ name: '', note: '' });
            }}
            andThen={
              entity === 'approvals'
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
        {importing && (
          <ImportDialog entity={entity} onClose={() => setImporting(false)} />
        )}
        {invalidating && definition && (
          <ReasonDialog
            entity={entity}
            stage={invalidating.stage}
            title={recordTitle(entity, invalidating.record, lookup)}
            busy={moving}
            error={error}
            onCancel={() => {
              setError(undefined);
              setInvalidating(undefined);
            }}
            onConfirm={(reasons) =>
              void move(invalidating.record, {
                [definition.statusField!]: invalidating.stage,
                ...reasons,
              })
            }
          />
        )}
      </Suspense>
    </>
  );
  const renderView = () =>
    metricPending ? (
      // Every view waits for the card's members (metricPending) as
      // loading: what an earlier visit left in the cache is unfiltered.
      <CrmListFeedback state='loading' />
    ) : entity === 'tasks' && view === 'list' ? (
      // Tasks read as a to-do list, not a table; the records they concern
      // open in a drawer over it.
      <DrawerHost>
        <TaskList
          params={params}
          status={status}
          filtered={narrowed}
          onClear={clearFilters}
        />
      </DrawerHost>
    ) : view === 'list' ? (
      renderTable()
    ) : view === 'board' ? (
      <DrawerHost>
        <RecordBoard
          entity={entity}
          meta={meta}
          columnParams={columnParams}
          metricPending={metricPending}
          landed={landed}
          move={move}
          onReason={(record, stage) => {
            setError(undefined);
            setInvalidating({ record, stage });
          }}
        />
      </DrawerHost>
    ) : (
      <TaskCalendar
        filtered={calendar.data ?? []}
        entity={entity}
        meta={meta}
        month={month}
        today={today}
        calendarState={calendarState}
        setMonth={setMonth}
        monthTitle={monthTitle}
        selection={selection}
      />
    );
  return (
    <CrmFrame
      // The board takes the viewport height with each column scrolling on
      // its own, so its horizontal scrollbar stays in view at the bottom
      // rather than below a page-long column.
      fill={view === 'board'}
      // The lead total sits beside the title rather than as a metric card:
      // it is context, not something to act on. Tasks show it too, besides
      // each tab's count.
      title={
        totals.data?.meta.total !== undefined ? (
          <>
            {text(`entities.${toText(entity)}`)}
            <span className='ml-2 align-middle text-base font-normal text-muted-foreground tabular-nums'>
              {toText(totals.data.meta.total)}
            </span>
          </>
        ) : (
          text(`entities.${toText(entity)}`)
        )
      }
      // No line under the heading: the menu and the records say what the page holds.
      actions={
        <>
          {toolbar()}
          {/* The filters, then the primary action on the right. The keyword
              is a filter of this list, apart from the global search (⌘K). */}
          <FilterMenu
            dimensions={buildFilters()}
            keyword={{
              applied: search,
              inputProps: keywordInput,
              onClear: () => clear(),
              placeholder: toText(
                text('filterIn', { list: text(`entities.${toText(entity)}`) }),
              ),
            }}
            onClear={clearFilters}
            slashOpens
          />
          {/* How many records the conditions leave. */}
          {narrowed &&
          view === 'list' &&
          entity !== 'tasks' &&
          !metricPending &&
          query.data ? (
            <span className='text-sm text-muted-foreground tabular-nums'>
              {text('matchCount', { count: query.data.meta.total })}
            </span>
          ) : null}
          {/* What the applied statistic card comes to in the base currency,
              when the statistics have a figure for it. */}
          {activeMetric?.base ? (
            <BaseAmount total={activeMetric.base} className='text-sm' />
          ) : null}
          {newButton}
        </>
      }
      // No list page carries the generic assistant button: the global entry
      // and the record pages' own shortcuts cover it.
    >
      {/* Shown in the reason dialog while it is open, not twice. */}
      {invalidating ? null : <ErrorNotice error={error} />}
      {renderView()}
      {listDialogs()}
    </CrmFrame>
  );
}

// The AI's state on a list row: following the record up (or, on an
// approval, writing its review), or its suggestion waiting.
function AiRowMark({
  state,
  review,
}: {
  state: 'running' | 'pending' | undefined;
  review: boolean;
}): ReactElement | null {
  return (
    <AiStateTag
      state={state}
      work={review ? 'review' : 'followUp'}
      className='shrink-0'
    />
  );
}
