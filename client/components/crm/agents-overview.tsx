import { useState, type ReactElement } from 'react';
import { useAgentText } from '@nocobase/app-plugin-agents/client/chat';
import { Link } from 'react-router';
import { BrainCircuit, Clock3 } from 'lucide-react';
import {
  Alert,
  AlertAction,
  AlertDescription,
  AlertTitle,
} from '#components/ui/alert';
import { StatusBadge } from '#components/status-badge';
import { Button } from '#components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '#components/ui/card';
import { Switch } from '#components/ui/switch';
import {
  relativeTime,
  toText,
  useCrmApi,
  useCrmQuery,
  useCrmText,
  useMetadata,
  useRefresh,
} from './api.js';
import { ErrorNotice } from './common.js';
import {
  useAssistantDescription,
  useAssistantModelChoices,
  useAssistantName,
} from './agent-chat/ask.js';
import {
  AGENTS,
  CAPTURE_SLUG,
  SLUGS,
  type AgentName,
  type Overview,
} from './agent-kinds.js';
import { AgentSwitch } from './agent-switch.js';
import { useAlignDailySchedules } from './schedules.js';
import { useRunningAgents } from './waiting-count.js';
import { useWorkAgentNames } from './work-agent-name.js';
import { AssistantAvatar } from './assistant-avatar.js';

// The Agents page without an agent chosen (/agents): every AI of the CRM on
// one page, a card each, the same size: under Ask, the assistant; under
// Works in the background, the work agents, which start on their own or
// when asked: whether each runs, how it fared over the last 30 days and
// when it last ran. A work agent's card opens its page (/agents/<agent>),
// where its triggers are set up and its runs are listed.

const FRAME = 'border border-border shadow-xs ring-0';
// Both groups' cards in the same columns, the assistant's as wide as one.
const GRID = 'grid gap-4 sm:grid-cols-2 xl:grid-cols-3';

export function AgentsOverview(): ReactElement {
  const { text } = useCrmText();
  const { data: meta } = useMetadata();
  // The daily tasks set as the agents' switches say, once a visit.
  useAlignDailySchedules(meta?.agents);
  return (
    <>
      {meta && meta.assistant !== true ? <NoModelBanner /> : null}
      {/* Shown with no model set up too (since 2026-12-04). */}
      <section className='space-y-3'>
        <h2 className='text-sm font-medium text-muted-foreground'>
          {text('agents.overview.chatTitle')}
        </h2>
        <div className={GRID}>
          <AssistantCard />
        </div>
      </section>
      <section className='space-y-3'>
        <h2 className='text-sm font-medium text-muted-foreground'>
          {text('agents.overview.workTitle')}
        </h2>
        <div className={GRID}>
          {AGENTS.map((agent) => (
            <AgentCard key={agent} agent={agent} />
          ))}
          <CaptureCard />
        </div>
      </section>
    </>
  );
}

// Over the cards while no AI model is set up (the metadata's `assistant`
// off): one banner for every agent, whose cards keep their switches' state;
// whoever manages the settings is led to the model services.
function NoModelBanner(): ReactElement {
  const { text } = useCrmText();
  const { data: meta } = useMetadata();
  // In the status warning tone, apart from the white cards below it.
  return (
    <Alert className='border-(--status-warning)/25 bg-(--status-warning-background) *:[svg]:text-(--status-warning)'>
      <BrainCircuit />
      <AlertTitle>{text('agentChat.offline.noModel')}</AlertTitle>
      <AlertDescription>{text('agents.overview.noModelHint')}</AlertDescription>
      {meta?.settingsAccess === true ? (
        <AlertAction>
          <Button
            variant='outline'
            size='sm'
            render={<Link to='/settings/models' />}
            nativeButton={false}
          >
            {text('agentChat.manageAgents')}
          </Button>
        </AlertAction>
      ) : null}
    </Alert>
  );
}

// The assistant (agent-chat/ask.ts): its name and description as the
// Agents plugin keeps them, whether it can answer now (On, as a work
// agent's tag reads, or why not), and its switch beside that tag, which
// whoever manages the settings turns (server/providers/crm/agents.ts,
// saveAssistantSwitch). Its name opens its page (/agents/assistant), where
// the models its conversations may answer with are chosen; the card names
// how many and the default, each conversation picking among them. It offers
// no conversation: the header's button and the dock do. Off, it reads Off;
// the work agents run on.
function AssistantCard(): ReactElement {
  const { text } = useCrmText();
  const [error, setError] = useState<unknown>();
  const name = useAssistantName();
  const description = useAssistantDescription();
  const models = useAssistantModelChoices();
  return (
    <Card
      className={`${FRAME} relative h-full transition-colors hover:border-primary/40 has-[a:focus-visible]:ring-2 has-[a:focus-visible]:ring-ring`}
    >
      <CardHeader>
        <CardTitle className='flex items-center gap-2 text-base'>
          {/* Round, as its conversations draw it. */}
          <AssistantAvatar size='sm' />
          {/* Its name opens its page (its models), the whole card
              answering a click, the switch apart. */}
          <Link
            to='/agents/assistant'
            className='min-w-0 truncate after:absolute after:inset-0 after:rounded-xl focus-visible:outline-none'
          >
            {name}
          </Link>
          <span className='relative z-10 ml-auto flex min-w-0 items-center gap-2'>
            <AssistantControls onError={setError} />
          </span>
        </CardTitle>
      </CardHeader>
      <CardContent className='flex h-full flex-col gap-3 text-sm'>
        <p className='text-muted-foreground'>{description}</p>
        <div className='relative z-10'>
          <ErrorNotice error={error} />
        </div>
        {/* The models its conversations may answer with, the default
            named (its page sets them). */}
        {models.length ? (
          <div className='mt-auto border-t border-border pt-3 text-xs text-muted-foreground'>
            {text('agents.setup.modelsSummary', {
              count: models.length,
              model: `${models[0].serviceTitle} · ${models[0].modelLabel}`,
            })}
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}

// The assistant's switch, for whoever manages the settings, left of its tag
// (On, Off, or why it cannot answer once a model is set up), on its card and
// its page; the switch
// named for screen readers alone.
export function AssistantControls({
  onError,
}: {
  onError: (error: unknown) => void;
}): ReactElement {
  const { text } = useCrmText();
  const { data: meta } = useMetadata();
  const api = useCrmApi();
  const refresh = useRefresh();
  const [saving, setSaving] = useState(false);
  // Its own switch, apart from whether a model can answer (an older server
  // sends only `chat`).
  const on = meta?.assistantSwitch ?? meta?.chat === true;
  const admin = meta?.settingsAccess === true;
  const turn = async (enabled: boolean): Promise<void> => {
    setSaving(true);
    onError(undefined);
    try {
      await api('aiAgents/assistant/switch', 'PUT', { enabled });
      await refresh();
    } catch (cause) {
      onError(cause);
    } finally {
      setSaving(false);
    }
  };
  return (
    <>
      {admin ? (
        <Switch
          aria-label={toText(text('agents.overview.allowChat'))}
          checked={on}
          disabled={saving}
          onCheckedChange={(next) => void turn(next)}
        />
      ) : null}
      {!on ? (
        <StatusBadge className='shrink-0' tone='muted'>
          {text('agents.off')}
        </StatusBadge>
      ) : (
        // On as its switch says, whether or not a model can answer: the
        // page's banner says why nothing answers (NoModelBanner), never
        // the card.
        <StatusBadge className='shrink-0' tone='success'>
          {text('agents.enabledTag')}
        </StatusBadge>
      )}
    </>
  );
}

// A work agent's card: on, on but started by hand only (every trigger
// switched off), or off, as its switches say, whether or not a model is set
// up (the page's banner says so, NoModelBanner), with its switch beside that
// tag for whoever manages the settings (agent-switch.tsx); its figures of the last 30 days (the
// company research's three, the others' runs and acceptance) and when it
// last ran, on one line; its runs under way. Its name opens its page, the
// whole card answering a click, the switch apart. Its triggers are listed on
// its page alone; the daily trigger reads as its switch here, whether or not
// its scheduler task is paused, which its page shows to whoever may see it.
function AgentCard({ agent }: { agent: AgentName }): ReactElement {
  const { text, language } = useCrmText();
  const { data: meta } = useMetadata();
  const admin = meta?.settingsAccess === true;
  const [error, setError] = useState<unknown>();
  const agentText = useAgentText();
  const nameOf = useWorkAgentNames();
  const running = useRunningAgents()[agent] ?? 0;
  // oxlint-disable-next-line react/hook-use-state -- Keep the initial value for this mount.
  const [now] = useState(() => Date.now());
  const { data } = useCrmQuery<Overview>(`aiAgents/${agent}?pageSize=1`);
  const name = nameOf(agent) ?? text(`agents.${agent}.title`);
  const own = meta?.workAgentNames?.[agent];
  const description =
    (own &&
      agentText.description({
        description: own.description ?? null,
        descriptionText: own.descriptionText ?? null,
      })) ||
    text(`agentWork.${agent}`);
  const signals = agent === 'signals';
  const enabled = data?.switches.enabled ?? meta?.agents?.[agent]?.enabled;
  const on = (trigger: string): boolean =>
    data?.switches.triggers[trigger] !== false;
  const automatic = Boolean(enabled && data?.triggers.some(on));
  const month = data?.month ?? {};
  const last = data?.runs[0]?.createdAt;
  const figures: [string, string, boolean][] = signals
    ? [
        [text('agents.signals.stats.runs'), toText(month.runs ?? 0), false],
        [
          text('agents.signals.stats.accepted'),
          toText(month.accepted ?? 0),
          false,
        ],
      ]
    : [
        [text('agents.runs'), toText(month.runs ?? 0), false],
        [
          text('agents.acceptance'),
          month.acceptance == null
            ? '—'
            : `${toText(Math.round(Number(month.acceptance) * 100))}%`,
          false,
        ],
      ];
  return (
    <Card
      className={`${FRAME} relative h-full transition-colors hover:border-primary/40 has-[a:focus-visible]:ring-2 has-[a:focus-visible]:ring-ring`}
    >
      <CardHeader>
        <CardTitle className='flex items-center gap-2 text-base'>
          <Link
            to={`/agents/${SLUGS[agent]}`}
            className='min-w-0 truncate after:absolute after:inset-0 after:rounded-xl focus-visible:outline-none'
          >
            {name}
          </Link>
          {running > 0 ? (
            <span
              className='inline-flex items-center gap-1 text-xs font-normal text-primary tabular-nums'
              title={text('agents.runningHint', { count: running })}
            >
              <span className='size-1.5 animate-pulse rounded-full bg-primary' />
              {running}
            </span>
          ) : null}
          {enabled === undefined ? null : (
            <span className='relative z-10 ml-auto flex shrink-0 items-center gap-2'>
              {admin ? (
                <AgentSwitch
                  agent={agent}
                  checked={enabled}
                  onError={setError}
                />
              ) : null}
              <StatusBadge tone={automatic ? 'success' : 'muted'}>
                {text(
                  !enabled
                    ? 'agents.off'
                    : automatic
                      ? 'agents.enabledTag'
                      : 'agents.overview.manualOnly',
                )}
              </StatusBadge>
            </span>
          )}
        </CardTitle>
      </CardHeader>
      <CardContent className='flex h-full flex-col gap-3 text-sm'>
        <p className='line-clamp-2 text-muted-foreground'>{description}</p>
        <div className='relative z-10'>
          <ErrorNotice error={error} />
        </div>
        {/* The figures of the last 30 days and when it last ran, one line. */}
        <div className='mt-auto flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t border-border pt-3 text-xs text-muted-foreground'>
          <span className='flex flex-wrap items-center gap-x-2 gap-y-1'>
            <span>{text('agents.lastMonth')}</span>
            {/* The period set apart from its figures. */}
            <span aria-hidden className='h-3 w-px bg-border' />
            {figures.map(([label, value, attention]) => (
              <span key={label} className='whitespace-nowrap'>
                {label}{' '}
                <span
                  className={`font-medium tabular-nums ${
                    attention ? 'text-primary' : 'text-foreground'
                  }`}
                >
                  {data ? value : '—'}
                </span>
              </span>
            ))}
          </span>
          <span
            className='flex items-center gap-1 whitespace-nowrap'
            title={
              last
                ? text('agents.overview.lastRun', {
                    time: relativeTime(last, language, now, text('justNow')),
                  })
                : undefined
            }
          >
            <Clock3 className='size-3 shrink-0' aria-hidden />
            {last
              ? relativeTime(last, language, now, text('justNow'))
              : text('agents.overview.neverRun')}
          </span>
        </div>
      </CardContent>
    </Card>
  );
}

// The form capture's card, last: on while switched on (with no model set up
// too, which the page's banner says), as it fills a form whenever a person asks, in New lead, New
// opportunity and New company, its switch beside that tag for whoever
// manages the settings (off, those dialogs open on their form); with no
// figures or runs of its own, where the work agents' cards have them, it
// names those dialogs. Its name opens its page, its setup.
function CaptureCard(): ReactElement {
  const { text } = useCrmText();
  const { data: meta } = useMetadata();
  const admin = meta?.settingsAccess === true;
  const [error, setError] = useState<unknown>();
  const switches = meta?.agents?.capture;
  const enabled = switches?.enabled !== false;
  // On for some form at least (its page switches each).
  const someForm =
    !switches || Object.values(switches.triggers).some((form) => form);
  const agentText = useAgentText();
  const name =
    useWorkAgentNames()('capture') ?? text('agentWork.names.capture');
  const own = meta?.workAgentNames?.capture;
  const description =
    (own &&
      agentText.description({
        description: own.description ?? null,
        descriptionText: own.descriptionText ?? null,
      })) ||
    text('agentWork.capture');
  const on = enabled && someForm;
  return (
    <Card
      className={`${FRAME} relative h-full transition-colors hover:border-primary/40 has-[a:focus-visible]:ring-2 has-[a:focus-visible]:ring-ring`}
    >
      <CardHeader>
        <CardTitle className='flex items-center gap-2 text-base'>
          <Link
            to={`/agents/${CAPTURE_SLUG}`}
            className='min-w-0 truncate after:absolute after:inset-0 after:rounded-xl focus-visible:outline-none'
          >
            {name}
          </Link>
          {meta ? (
            <span className='relative z-10 ml-auto flex shrink-0 items-center gap-2'>
              {admin ? (
                <AgentSwitch
                  agent='capture'
                  checked={enabled}
                  onError={setError}
                  label='agents.overview.allowCapture'
                />
              ) : null}
              <StatusBadge tone={on ? 'success' : 'muted'}>
                {text(on ? 'agents.enabledTag' : 'agents.off')}
              </StatusBadge>
            </span>
          ) : null}
        </CardTitle>
      </CardHeader>
      <CardContent className='flex h-full flex-col gap-3 text-sm'>
        <p className='line-clamp-2 text-muted-foreground'>{description}</p>
        <div className='relative z-10'>
          <ErrorNotice error={error} />
        </div>
        <div className='mt-auto border-t border-border pt-3 text-xs text-muted-foreground'>
          {text('agents.overview.captureWhere')}
        </div>
      </CardContent>
    </Card>
  );
}
