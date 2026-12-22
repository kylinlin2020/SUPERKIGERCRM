import { Fragment, useMemo, useState, type ReactElement } from 'react';
import { usePageBreadcrumb, useApiClient } from '@nocobase/app-client';
import { useCan } from '@nocobase/app-plugin-authorization/client';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { Link, Navigate, useLocation } from 'react-router';
import {
  Ban,
  CircleCheck,
  CircleX,
  Clock3,
  Percent,
  Play,
  ScrollText,
} from 'lucide-react';
import { StatusBadge } from '#components/status-badge';
import { Button } from '../components/ui/button.js';
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '../components/ui/card.js';
import { Switch } from '../components/ui/switch.js';
import { AutoLoadMore } from '../components/crm/auto-load.js';
import {
  CrmFrame,
  ErrorNotice,
  Loading,
  Metric,
  RecordLink,
} from '../components/crm/common.js';
import { VerdictBadge } from '../components/crm/verdict-badge.js';
import { ENTITY_ICONS } from '../components/crm/entity-icons.js';
import { useRunningAgents } from '../components/crm/waiting-count.js';
import {
  relativeTime,
  toText,
  useCrmApi,
  useCrmQuery,
  useCrmScopeKey,
  useCrmText,
  useMetadata,
  useRefresh,
  type CrmRecord,
  type Data,
} from '../components/crm/api.js';
import { SkillDrawer } from '../components/crm/skill-drawer.js';
import { AgentSwitch } from '../components/crm/agent-switch.js';
import { useAgentText } from '@nocobase/app-plugin-agents/client/chat';
import {
  useWorkAgentNames,
  type Work,
} from '../components/crm/work-agent-name.js';
import { WorkAgentSetup } from '../components/crm/work-agent-setup.js';
import { DEFAULT_TIME_ZONE } from '../../server/providers/crm/zone-time.js';
import {
  DAILY_SCHEDULES,
  fetchSchedules,
  useFollowDailySchedule,
  useSchedulesKey,
} from '../components/crm/schedules.js';
import {
  AGENTS,
  CAPTURE_SLUG,
  SLUGS,
  type AgentName,
  type Overview,
} from '../components/crm/agent-kinds.js';
import {
  AgentsOverview,
  AssistantControls,
} from '../components/crm/agents-overview.js';
import { AssistantModelSetup } from '../components/crm/assistant-model-setup.js';
import {
  useAssistantDescription,
  useAssistantModelChoices,
  useAssistantName,
} from '../components/crm/agent-chat/ask.js';
import GuidancePage from './crm-guidance.js';

// The CRM's AI on one page, Agents in the menu (Agent work until
// 2026-12-02, Auto follow-up once). At /agents, a card each
// (components/crm/agents-overview.tsx): the assistant and the work agents
// (components/crm/agent-kinds.ts). A work agent's card opens its own page,
// /agents/<agent>, named as the agent (its name, the work's title while it
// has none; no avatar since 2026-12-03, the assistant alone having one),
// the header's trail leading back to the cards: what it does and the model
// it asks, when it runs (each trigger switched on or off by an
// administrator), how its runs fared over the last week or month or over
// all of them, and all its runs, newest first, each
// opening its record, automatic or asked for. Its tabs gave the agents until
// 2026-12-02; /agent-work/<agent> before leads nowhere now,
// /crm/agents/<agent> leads here.

// The daily trigger's switch here and its scheduler task's on the Schedules
// page are one: shown on only while both are, and switched here, the task
// follows (useFollowDailySchedule in components/crm/schedules.ts).

// The method skill each agent works by (ai/skills).
const SKILLS: Record<Work, string> = {
  leads: 'lead-follow-up',
  opportunities: 'opportunity-follow-up',
  approvals: 'approval-review',
  tasks: 'task-preparation',
  signals: 'company-signals',
  capture: 'form-capture',
};
const FRAME = 'border border-border shadow-xs ring-0';
// The forms the form capture fills, in its switches' order.
const CAPTURE_FORMS = ['leads', 'opportunities', 'companies'] as const;
// The runs a page of the list holds.
const RUNS_PAGE = 20;
const STATUSES = ['pending', 'accepted', 'dismissed', 'running', 'failed'];
// A company signals' check found news, found nothing new, or failed.
const CHECK_STATUSES = ['found', 'nothing', 'failed'];

export default function AgentsPage(): ReactElement {
  const { pathname } = useLocation();
  const { text } = useCrmText();
  const { data: meta } = useMetadata();
  const slug = /\/agents\/([^/]+)\/?$/u.exec(pathname)?.[1];
  if (slug === 'signals') return <Navigate replace to='/agents/companies' />;
  if (!slug)
    return (
      <CrmFrame
        title={text('navigation.agentWork')}
        description={text('agents.overview.description')}
        // The business guidance every agent works by, a page of its own
        // and no agent, so a button of the page's rather than a card (a
        // menu entry until 2026-12-02), for whoever manages the settings.
        actions={
          meta?.settingsAccess === true ? (
            <Button
              variant='outline'
              nativeButton={false}
              render={<Link to='/agents/guidance' />}
            >
              <ScrollText data-icon='inline-start' />
              {text('navigation.guidance')}
            </Button>
          ) : undefined
        }
      >
        <AgentsOverview />
      </CrmFrame>
    );
  // The business guidance every agent works by (/guidance until
  // 2026-12-02, which leads here), for whoever manages the settings.
  if (slug === 'guidance') return <Guidance />;
  // The form capture, which no trigger starts: its setup alone.
  if (slug === CAPTURE_SLUG) return <CapturePage />;
  // The assistant: its switch and the models its conversations offer.
  if (slug === 'assistant') return <AssistantPage />;
  const agent = AGENTS.find((name) => SLUGS[name] === slug);
  // An address naming no agent leads to the cards.
  if (!agent) return <Navigate replace to='/agents' />;
  // A new agent starts from the top, its own filters.
  return <AgentPage key={agent} agent={agent} />;
}

// The business guidance under the Agents page, the trail back to its
// cards; anyone else is led to them, as the card is theirs alone. The
// settings it is saved with check the same access on the server.
function Guidance(): ReactElement {
  const { text } = useCrmText();
  const { data: meta } = useMetadata();
  const parent = text('navigation.agentWork');
  const title = text('navigation.guidance');
  const levels = useMemo(
    () => [{ label: parent, to: '/agents' }, { label: title }],
    [parent, title],
  );
  usePageBreadcrumb(levels);
  if (meta && meta.settingsAccess !== true)
    return <Navigate replace to='/agents' />;
  return <GuidancePage />;
}

// An agent's own page: its name heading it, on or off and its runs under
// way beside it, and the trail back to the cards, kept while it loads.
function AgentPage({ agent }: { agent: AgentName }): ReactElement {
  const { text, language } = useCrmText();
  const agentText = useAgentText();
  const { data: meta } = useMetadata();
  const running = useRunningAgents()[agent] ?? 0;
  const agentName = useWorkAgentNames()(agent);
  const name = agentName ?? text(`agents.${agent}.title`);
  const parent = text('navigation.agentWork');
  const levels = useMemo(
    () => [{ label: parent, to: '/agents' }, { label: name }],
    [parent, name],
  );
  usePageBreadcrumb(levels);
  const enabled = meta?.agents?.[agent]?.enabled;
  // Its switch as a whole's failure.
  const [switchError, setSwitchError] = useState<unknown>();
  const admin = meta?.settingsAccess === true;
  // What it does, under its name: its agent's description, as the Agents
  // page shows it (an administrator's own words once they edit it), else
  // the work's; then who decides on what it finds, as it only suggests. One
  // paragraph, with no space between sentences in Chinese or Japanese (a
  // card of its own until 2026-12-02).
  const own = meta?.workAgentNames?.[agent];
  const description =
    (own &&
      agentText.description({
        description: own.description ?? null,
        descriptionText: own.descriptionText ?? null,
      })) ||
    text(`agentWork.${agent}`);
  const decides = text(
    agent === 'tasks'
      ? 'agents.decidesTasks'
      : agent === 'signals'
        ? 'agents.decidesSignals'
        : 'agents.decides',
  );
  return (
    <CrmFrame
      back='/agents'
      description={`${description}${/^(zh|ja)/.test(language) ? '' : ' '}${decides}`}
      wideDescription
      title={
        <span className='flex w-full flex-wrap items-center gap-2'>
          {name}
          {enabled === undefined ? null : (
            <StatusBadge tone={enabled ? 'success' : 'muted'}>
              {text(enabled ? 'agents.enabledTag' : 'agents.off')}
            </StatusBadge>
          )}
          {running > 0 ? (
            <span className='inline-flex items-center gap-1 text-xs text-primary tabular-nums'>
              <span className='size-1.5 animate-pulse rounded-full bg-primary' />
              {text('agents.runningHint', { count: running })}
            </span>
          ) : null}
          {/* Its switch as a whole, for whoever manages the settings, at
              the heading's far right (beside its tag until 2026-12-02). */}
          {admin && enabled !== undefined ? (
            <span className='ml-auto flex items-center'>
              <AgentSwitch
                agent={agent}
                checked={enabled}
                onError={setSwitchError}
              />
            </span>
          ) : null}
        </span>
      }
    >
      <ErrorNotice error={switchError} />
      <AgentView agent={agent} />
    </CrmFrame>
  );
}

function AgentView({ agent }: { agent: AgentName }): ReactElement {
  const { text, language } = useCrmText();
  const { data: meta } = useMetadata();
  const api = useCrmApi();
  const refresh = useRefresh();
  const [period, setPeriod] = useState<'week' | 'month' | 'all'>('week');
  const [status, setStatus] = useState('');
  // Whether the list reached its end once, from when the pages after the
  // first are read.
  const [more, setMore] = useState(false);
  const [error, setError] = useState<unknown>();
  const [saving, setSaving] = useState(false);
  // oxlint-disable-next-line react/hook-use-state -- Keep the initial value for this mount.
  const [now] = useState(() => Date.now());
  // The first page, with the switches and the figures; the pages after it,
  // RUNS_PAGE runs each, read one at a time as the list reaches its end and
  // put after it, however many there are.
  const path = `aiAgents/${agent}?pageSize=${String(RUNS_PAGE)}${status ? `&status=${status}` : ''}`;
  const query = useCrmQuery<Overview>(path);
  const data = query.data;
  const scopeKey = useCrmScopeKey();
  const later = useInfiniteQuery({
    queryKey: [...scopeKey, path, 'later'],
    queryFn: ({ pageParam }) =>
      api<{ data: Overview }>(`${path}&page=${String(pageParam)}`).then(
        (answer) => answer.data,
      ),
    initialPageParam: 2,
    getNextPageParam: (last) =>
      last.page * last.pageSize < last.total ? last.page + 1 : undefined,
    enabled: more && Boolean(data),
  });
  // A run that moved to a later page while the list was read shows once.
  const runs = useMemo(() => {
    const seen = new Set<string>();
    return [
      ...(data?.runs ?? []),
      ...(later.data?.pages.flatMap((page) => page.runs) ?? []),
    ].filter((run) => {
      const id = toText(run.id);
      if (seen.has(id)) return false;
      seen.add(id);
      return true;
    });
  }, [data, later.data]);
  const admin = meta?.settingsAccess === true;
  // The skills it works by, each shown in a drawer over the page
  // (skill-drawer.tsx) for whoever may read the skill library, which
  // agentsGetSkill checks.
  const { can: canSkills } = useCan({
    resource: { type: 'settings', id: 'agents.skills' },
    action: 'read',
  });
  const [openSkill, setOpenSkill] = useState<string | null>(null);
  const agentName = useWorkAgentNames()(agent);
  const zone = meta?.settings.timeZone ?? DEFAULT_TIME_ZONE;
  // Switching a pass on or off is the Scheduler plugin's `manage` of its
  // settings item, which its API checks (since template 2.0.0-beta.7; the
  // page grant of the same id before).
  const { can: canSchedules } = useCan({
    resource: { type: 'settings', id: 'scheduler.schedules' },
    action: 'manage',
  });
  const apiClient = useApiClient();
  const schedulesKey = useSchedulesKey();
  const scheduleKey = DAILY_SCHEDULES[agent];
  // The schedules the Scheduler plugin lists; its Schedules page reads them
  // too.
  const schedules = useQuery({
    queryKey: schedulesKey,
    queryFn: () => fetchSchedules(apiClient),
    retry: false,
    enabled: Boolean(scheduleKey && canSchedules),
  });
  const schedule = canSchedules
    ? schedules.data?.data.find((row) => row.key === scheduleKey)
    : undefined;
  const followSchedule = useFollowDailySchedule();
  const save = async (input: Data): Promise<void> => {
    setSaving(true);
    setError(undefined);
    try {
      const answer = await api<{
        data: Record<
          string,
          { enabled: boolean; triggers: Record<string, boolean> } | undefined
        >;
      }>(`aiAgents/${agent}/switches`, 'PUT', input);
      // The daily pass's scheduler task follows the agent and its daily
      // trigger, when either is what changed.
      const triggers = input.triggers as Record<string, unknown> | undefined;
      if (input.enabled !== undefined || triggers?.daily !== undefined)
        await followSchedule(agent, answer.data[agent]);
      await refresh();
    } catch (cause) {
      setError(cause);
    } finally {
      setSaving(false);
    }
  };
  if (!data)
    return query.error ? <ErrorNotice error={query.error} /> : <Loading />;
  const stats = data[period];
  const enabled = data.switches.enabled;
  const percent = (value: unknown): string =>
    value == null ? '—' : `${toText(Math.round(Number(value) * 100))}%`;
  const signals = agent === 'signals';
  // The kind of record its runs are on: the company research's, companies.
  const recordEntity = signals ? 'companies' : agent;
  const RecordIcon = ENTITY_ICONS[recordEntity];
  // What waits on a decision now, however long ago it ran.
  const waiting = signals ? 0 : Number(data.all.pending ?? 0);
  // A metric's name: the signals' own (checks, seen, dismissed, new), else
  // the runs' and cards'.
  const statLabel = (key: string, fallback: string): string =>
    signals ? text(`agents.signals.stats.${key}`) : text(fallback);
  const triggerLabel = (trigger: string): string =>
    trigger === 'asked' || trigger === 'revised'
      ? text(`agents.started.${trigger}`)
      : text(`agents.triggers.${trigger}.label`, { defaultValue: trigger });
  // Whoever manages the settings sets up its model, skills and
  // instructions above its triggers.
  const setUp = admin && Boolean(agentName);
  // Its figures over the period chosen.
  const figures = (
    <section className='space-y-3'>
      <div className='flex items-center justify-between gap-3'>
        {/* Headed as the Settings card is: a heading of the page's, not
            a muted label. */}
        <h2 className='font-heading text-base leading-snug font-medium'>
          {text('agents.statsTitle')}
        </h2>
        <div className='flex rounded-lg border p-0.5'>
          {(['week', 'month', 'all'] as const).map((value) => (
            <Button
              key={value}
              size='xs'
              variant={period === value ? 'secondary' : 'ghost'}
              onClick={() => setPeriod(value)}
            >
              {text(
                value === 'week'
                  ? 'agents.lastWeek'
                  : value === 'month'
                    ? 'agents.lastMonth'
                    : 'agents.all',
              )}
            </Button>
          ))}
        </div>
      </div>
      {/* All five across once the page has the room, by its own width,
            what waits on a decision being no figure of a period but the run
            list's Waiting, with its count; the company research's Worth
            acting on went on 2026-12-02, counting nearly what Signals found
            does. */}
      <div className='@container'>
        <div className='grid grid-cols-2 gap-4 @lg:grid-cols-3 @2xl:grid-cols-5'>
          <Metric
            title={statLabel('runs', 'agents.runs')}
            icon={Play}
            value={Number(stats.runs ?? 0)}
          />
          <Metric
            title={statLabel('accepted', 'agents.statuses.accepted')}
            icon={CircleCheck}
            value={Number(stats.accepted ?? 0)}
          />
          <Metric
            title={statLabel('dismissed', 'agents.statuses.dismissed')}
            icon={CircleX}
            value={Number(stats.dismissed ?? 0)}
          />
          <Metric
            title={statLabel('failed', 'agents.statuses.failed')}
            icon={Ban}
            value={Number(stats.failed ?? 0)}
          />
          <Metric
            title={statLabel('acceptance', 'agents.acceptance')}
            icon={Percent}
            value={percent(stats.acceptance)}
          />
        </div>
      </div>
    </section>
  );
  return (
    <>
      <ErrorNotice error={error} />
      <SkillDrawer skillId={openSkill} onClose={() => setOpenSkill(null)} />
      {/* One above the other, under what it does: its settings, its figures
          and its runs, whose list loads on as it scrolls. */}
      <div className='grid gap-6'>
        {/* Its settings together: its model, skills and instructions, kept
            by their Save, for whoever manages the settings; beside them,
            once there is the room, its triggers, each switched at once. */}
        <Card className={FRAME}>
          <CardHeader>
            <CardTitle className='text-base'>
              {text('agents.setup.title')}
            </CardTitle>
          </CardHeader>
          <CardContent
            className={
              setUp ? 'grid gap-6 lg:grid-cols-2 lg:gap-0' : 'space-y-4'
            }
          >
            {setUp ? (
              <div className='min-w-0 lg:pr-6'>
                <WorkAgentSetup
                  agent={agent}
                  onOpenSkill={canSkills ? setOpenSkill : undefined}
                />
              </div>
            ) : null}
            {/* The model it asks first and the skills it follows, for
                whoever manages no settings, who sees no fields setting
                them. */}
            {setUp ? null : (
              <SetupSummary
                agent={agent}
                onOpenSkill={canSkills ? setOpenSkill : undefined}
              />
            )}
            {/* The agent as a whole is switched in the page's heading:
                  off, none of these starts it and their switches wait. */}
            <div
              className={`min-w-0 space-y-3 ${
                setUp
                  ? 'border-t border-border pt-6 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-6'
                  : ''
              }`}
            >
              {/* Its triggers, and under their heading that a person can
                  run it by hand whatever is switched off (under the list
                  until 2026-12-02). */}
              <div className='space-y-1'>
                <h3 className='text-sm font-medium'>
                  {text('agents.triggersTitle')}
                </h3>
                <p className='text-sm text-muted-foreground'>
                  {agentName && !signals
                    ? text(
                        agent === 'tasks'
                          ? 'agents.manualNoteTasksAgent'
                          : 'agents.manualNoteAgent',
                        { agent: agentName },
                      )
                    : text(
                        agent === 'tasks'
                          ? 'agents.manualNoteTasks'
                          : signals
                            ? 'agents.manualNoteSignals'
                            : 'agents.manualNote',
                      )}
                  {admin ? '' : ` ${text('agents.adminOnly')}`}
                </p>
              </div>
              <ul className='divide-y divide-border'>
                {data.triggers.map((trigger) => (
                  <li
                    key={trigger}
                    className={`flex items-start justify-between gap-4 py-2.5 first:pt-0 ${
                      enabled ? '' : 'opacity-60'
                    }`}
                  >
                    <div className='min-w-0 space-y-0.5'>
                      <p className='text-sm font-medium'>
                        {triggerLabel(trigger)}
                      </p>
                      {/* As large as the fields' descriptions beside them. */}
                      <p className='text-sm text-muted-foreground'>
                        {signals
                          ? text('agents.triggers.dailySignals.hint', { zone })
                          : text(`agents.triggers.${trigger}.hint`, { zone })}
                        {trigger === 'daily' && !signals
                          ? ` ${text(
                              agent === 'leads'
                                ? 'agents.triggers.dailyLeads.hint'
                                : agent === 'opportunities'
                                  ? 'agents.triggers.dailyOpportunities.hint'
                                  : 'agents.triggers.dailyTasks.hint',
                            )}`
                          : ''}
                        {trigger === 'daily' && schedule
                          ? ` ${text('agents.triggers.dailySchedule', {
                              title: schedule.title,
                            })}`
                          : ''}
                      </p>
                    </div>
                    <Switch
                      checked={
                        data.switches.triggers[trigger] !== false &&
                        (trigger !== 'daily' || !schedule || schedule.enabled)
                      }
                      disabled={!admin || saving || !enabled}
                      onCheckedChange={(on) =>
                        void (trigger === 'daily'
                          ? save({ triggers: { daily: on } })
                          : save({ triggers: { [trigger]: on } }))
                      }
                      aria-label={triggerLabel(trigger)}
                    />
                  </li>
                ))}
              </ul>
            </div>
          </CardContent>
        </Card>
        {figures}
        <section className='min-w-0 space-y-3'>
          <div className='flex flex-wrap items-center justify-between gap-3'>
            <div>
              <h2 className='font-heading text-base leading-snug font-medium'>
                {text('agents.runsTitle')}
                <span className='ml-2 text-muted-foreground tabular-nums'>
                  {data.total}
                </span>
              </h2>
            </div>
            <div className='flex flex-wrap rounded-lg border p-0.5'>
              {['', ...(signals ? CHECK_STATUSES : STATUSES)].map((value) => (
                <Button
                  key={value || 'all'}
                  size='xs'
                  variant={status === value ? 'secondary' : 'ghost'}
                  onClick={() => {
                    setStatus(value);
                    setMore(false);
                  }}
                >
                  {text(value ? `agents.statuses.${value}` : 'agents.all')}
                  {value === 'pending' && waiting > 0 ? (
                    <span className='font-semibold text-primary tabular-nums'>
                      {waiting}
                    </span>
                  ) : null}
                </Button>
              ))}
            </div>
          </div>
          {runs.length ? (
            <ul className='divide-y divide-border overflow-hidden rounded-xl border border-border bg-card shadow-xs'>
              {runs.map((run) => (
                <li
                  key={toText(run.id)}
                  className='grid gap-1 px-4 py-3 text-sm @container md:grid-cols-[minmax(0,1fr)_auto] md:items-center md:gap-4'
                >
                  <div className='min-w-0 space-y-1'>
                    <div className='flex min-w-0 items-center gap-2'>
                      {/* The kind of record it ran on, as the inbox and the
                        search draw it. */}
                      <RecordIcon
                        aria-hidden
                        className='size-4 shrink-0 text-muted-foreground'
                      />
                      <span className='min-w-0 truncate font-medium'>
                        <RecordLink
                          entity={recordEntity}
                          record={
                            {
                              id: run.recordId,
                              name: run.name,
                            } as unknown as CrmRecord
                          }
                        />
                      </span>
                    </div>
                    <p className='flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground'>
                      {run.recommendation ? (
                        agent === 'approvals' ? (
                          <StatusBadge
                            tone={run.status === 'pending' ? 'info' : 'muted'}
                          >
                            {text(
                              `approvalReview.recommendations.${toText(run.recommendation)}`,
                            )}
                          </StatusBadge>
                        ) : (
                          <VerdictBadge
                            verdict={run as never}
                            pending={run.status === 'pending'}
                          />
                        )
                      ) : null}
                      {run.summary ? (
                        <span className='min-w-0 truncate'>
                          {toText(run.summary)}
                        </span>
                      ) : null}
                    </p>
                  </div>
                  <div className='flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground md:justify-end'>
                    <span>{triggerLabel(toText(run.trigger))}</span>
                    <StatusBadge
                      tone={
                        run.status === 'accepted'
                          ? 'success'
                          : run.status === 'failed'
                            ? 'warning'
                            : run.status === 'pending' ||
                                run.status === 'running' ||
                                run.status === 'found'
                              ? 'info'
                              : 'muted'
                      }
                    >
                      {text(`agents.statuses.${toText(run.status)}`)}
                    </StatusBadge>
                    <span
                      className='inline-flex items-center gap-1 tabular-nums'
                      title={new Date(toText(run.createdAt)).toLocaleString(
                        language,
                      )}
                    >
                      <Clock3 className='size-3' />
                      {relativeTime(
                        run.createdAt,
                        language,
                        now,
                        text('justNow'),
                      )}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className='rounded-xl border border-dashed px-4 py-8 text-center text-sm text-muted-foreground'>
              {text('agents.noRuns')}
            </p>
          )}
          <AutoLoadMore
            hasMore={
              runs.length < data.total && (!more || later.hasNextPage !== false)
            }
            loading={query.isFetching || later.isFetching}
            onLoad={() => {
              if (!more) setMore(true);
              else void later.fetchNextPage();
            }}
          />
        </section>
      </div>
    </>
  );
}

// What a work agent's runs follow, for whoever manages no settings, who
// sees no fields setting them: the model it asks first, as its Agents page
// lists it, and the skills by their names in the library, each opened in a
// drawer for whoever may read the library.
function SetupSummary({
  agent,
  onOpenSkill,
}: {
  agent: Work;
  onOpenSkill?: (id: string) => void;
}): ReactElement {
  const { text } = useCrmText();
  const { data: meta } = useMetadata();
  const [skillBefore = '', skillAfter = ''] = String(
    text('agents.skill', { skill: '\u0000' }),
  ).split('\u0000');
  const own = meta?.workAgentNames?.[agent];
  const model = own?.model;
  // Without its agent (no Agents plugin), the method skill the CRM ships.
  const skills = own?.skills ?? [
    { id: meta?.methodSkills?.[SKILLS[agent]] ?? '', name: SKILLS[agent] },
  ];
  return (
    <div className='space-y-1 text-xs text-muted-foreground'>
      {own ? (
        <p>
          {model
            ? text('agents.model', {
                model: `${model.modelService} · ${model.model}`,
              })
            : text('agents.defaultModel')}
        </p>
      ) : null}
      {skills.length ? (
        <p>
          {skillBefore}
          {skills.map((skill, index) => (
            <Fragment key={skill.id || skill.name}>
              {index ? ', ' : null}
              {skill.id && onOpenSkill ? (
                <Button
                  variant='link'
                  className='h-auto border-0 p-0 font-mono text-xs font-normal text-muted-foreground hover:text-foreground'
                  onClick={() => onOpenSkill(skill.id)}
                >
                  {skill.name}
                </Button>
              ) : (
                <span className='font-mono'>{skill.name}</span>
              )}
            </Fragment>
          ))}
          {skillAfter}
        </p>
      ) : (
        <p>{text('agents.noSkill')}</p>
      )}
    </div>
  );
}

// The form capture's page (/agents/forms): its name heading it, on while
// switched on and the CRM's AI can run, its switch at the heading's far
// right for whoever manages the settings (off, New lead, New opportunity
// and New company open on their form; it fills a form when a person asks
// there, so it has no runs of its own), what it does, and its setup: the
// model a person waits on in those dialogs, its skills (form-capture by
// default) and its instructions; beside them, where a work agent's
// triggers are, the forms it fills, each switched at once (its switches'
// triggers, server/providers/crm/agents.ts).
function CapturePage(): ReactElement {
  const { text } = useCrmText();
  const agentText = useAgentText();
  const { data: meta } = useMetadata();
  const admin = meta?.settingsAccess === true;
  const agentName = useWorkAgentNames()('capture');
  const name = agentName ?? text('agentWork.names.capture');
  const parent = text('navigation.agentWork');
  const levels = useMemo(
    () => [{ label: parent, to: '/agents' }, { label: name }],
    [parent, name],
  );
  usePageBreadcrumb(levels);
  const { can: canSkills } = useCan({
    resource: { type: 'settings', id: 'agents.skills' },
    action: 'read',
  });
  const [openSkill, setOpenSkill] = useState<string | null>(null);
  const own = meta?.workAgentNames?.capture;
  const description =
    (own &&
      agentText.description({
        description: own.description ?? null,
        descriptionText: own.descriptionText ?? null,
      })) ||
    text('agentWork.capture');
  const switches = meta?.agents?.capture;
  const enabled = switches?.enabled !== false;
  const [switchError, setSwitchError] = useState<unknown>();
  const setUp = admin && Boolean(agentName);
  const api = useCrmApi();
  const refresh = useRefresh();
  const [saving, setSaving] = useState(false);
  const switchForm = async (form: string, next: boolean): Promise<void> => {
    setSaving(true);
    setSwitchError(undefined);
    try {
      await api('aiAgents/capture/switches', 'PUT', {
        triggers: { [form]: next },
      });
      await refresh();
    } catch (cause) {
      setSwitchError(cause);
    } finally {
      setSaving(false);
    }
  };
  return (
    <CrmFrame
      back='/agents'
      description={description}
      wideDescription
      title={
        <span className='flex w-full flex-wrap items-center gap-2'>
          {name}
          {meta ? (
            <StatusBadge tone={enabled ? 'success' : 'muted'}>
              {text(enabled ? 'agents.enabledTag' : 'agents.off')}
            </StatusBadge>
          ) : null}
          {admin && meta ? (
            <span className='ml-auto flex items-center'>
              <AgentSwitch
                agent='capture'
                checked={enabled}
                onError={setSwitchError}
                label='agents.overview.allowCapture'
              />
            </span>
          ) : null}
        </span>
      }
    >
      <ErrorNotice error={switchError} />
      <SkillDrawer skillId={openSkill} onClose={() => setOpenSkill(null)} />
      <Card className={FRAME}>
        <CardHeader>
          <CardTitle className='text-base'>
            {text('agents.setup.title')}
          </CardTitle>
        </CardHeader>
        <CardContent
          className={setUp ? 'grid gap-6 lg:grid-cols-2 lg:gap-0' : 'space-y-4'}
        >
          {setUp ? (
            <div className='min-w-0 lg:pr-6'>
              <WorkAgentSetup
                agent='capture'
                onOpenSkill={canSkills ? setOpenSkill : undefined}
              />
            </div>
          ) : (
            <SetupSummary
              agent='capture'
              onOpenSkill={canSkills ? setOpenSkill : undefined}
            />
          )}
          {/* The forms it fills, as a work agent's triggers are listed. */}
          <div
            className={`min-w-0 space-y-3 ${
              setUp
                ? 'border-t border-border pt-6 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-6'
                : ''
            }`}
          >
            <div className='space-y-1'>
              <h3 className='text-sm font-medium'>
                {text('agents.capture.formsTitle')}
              </h3>
              <p className='text-sm text-muted-foreground'>
                {text('agents.capture.formsNote')}
                {admin ? '' : ` ${text('agents.adminOnly')}`}
              </p>
            </div>
            <ul className='divide-y divide-border'>
              {CAPTURE_FORMS.map((form) => (
                <li
                  key={form}
                  className={`flex items-start justify-between gap-4 py-2.5 first:pt-0 ${
                    enabled ? '' : 'opacity-60'
                  }`}
                >
                  <div className='min-w-0 space-y-0.5'>
                    <p className='text-sm font-medium'>
                      {text(`agents.capture.forms.${form}.label`)}
                    </p>
                    <p className='text-sm text-muted-foreground'>
                      {text(`agents.capture.forms.${form}.hint`)}
                    </p>
                  </div>
                  <Switch
                    checked={switches?.triggers[form] !== false}
                    disabled={!admin || saving || !enabled}
                    onCheckedChange={(next) => void switchForm(form, next)}
                    aria-label={toText(
                      text(`agents.capture.forms.${form}.label`),
                    )}
                  />
                </li>
              ))}
            </ul>
          </div>
        </CardContent>
      </Card>
    </CrmFrame>
  );
}

// The assistant's page (/agents/assistant): its switch and tag, and the
// models its conversations may answer with (assistant-model-setup.tsx),
// which whoever manages the settings chooses; anyone else reads them, the
// default first.
function AssistantPage(): ReactElement {
  const { text } = useCrmText();
  const { data: meta } = useMetadata();
  const admin = meta?.settingsAccess === true;
  const name = useAssistantName();
  const description = useAssistantDescription();
  const models = useAssistantModelChoices();
  const [error, setError] = useState<unknown>();
  const parent = text('navigation.agentWork');
  const levels = useMemo(
    () => [{ label: parent, to: '/agents' }, { label: name }],
    [parent, name],
  );
  usePageBreadcrumb(levels);
  return (
    <CrmFrame
      back='/agents'
      description={description}
      wideDescription
      title={
        <span className='flex w-full flex-wrap items-center gap-2'>
          {name}
          {meta ? (
            <span className='ml-auto flex items-center gap-2'>
              <AssistantControls onError={setError} />
            </span>
          ) : null}
        </span>
      }
    >
      <ErrorNotice error={error} />
      <Card className={FRAME}>
        <CardHeader>
          <CardTitle className='text-base'>
            {text('agents.setup.title')}
          </CardTitle>
        </CardHeader>
        <CardContent>
          {admin ? (
            <AssistantModelSetup />
          ) : (
            <div className='space-y-2 text-sm'>
              <p className='font-medium'>{text('agents.setup.chatModels')}</p>
              <ul className='space-y-1 text-muted-foreground'>
                {models.map((model, index) => (
                  <li key={`${model.modelService}/${model.model}`}>
                    {model.serviceTitle} · {model.modelLabel}
                    {index === 0
                      ? ` (${toText(text('agents.setup.startModel'))})`
                      : ''}
                  </li>
                ))}
              </ul>
              <p className='text-muted-foreground'>
                {text('agents.adminOnly')}
              </p>
            </div>
          )}
        </CardContent>
      </Card>
    </CrmFrame>
  );
}
