import { useApiClient } from '@nocobase/app-client';
import { useCan } from '@nocobase/app-plugin-authorization/client';
import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useRef } from 'react';

import { useAdminQueryKey } from '../admin-hooks.js';

// The scheduler plugin's schedule, as `GET /api/scheduler/schedules` lists it
// (documented under the Scheduler tag of the API document), as far as Agent
// work reads it: whether a work agent's daily pass is switched on. The
// plugin's System settings › Schedules page (`/settings/automation/schedules`)
// manages them all; the CRM's own Scheduled tasks page, whose types these
// were, gave way to it with template 2.0.0-beta.7.
export type TargetState = 'ready' | 'disabled' | 'missing' | 'invalid';

export interface Schedule {
  readonly id: string;
  readonly key: string;
  readonly title: string;
  readonly description?: string;
  readonly cron: string;
  readonly timezone: string;
  readonly enabled: boolean;
  readonly lifecycleState: 'active' | 'inactive';
  readonly inactiveReason?: string;
  readonly runCount: number;
  readonly completedCount: number;
  readonly nextRunAt?: string;
  readonly lastRunAt?: string;
  readonly scheduleStatus: 'active' | 'paused';
  readonly targetState: TargetState;
  readonly targetSummary: {
    readonly targetLabel: string;
    readonly description?: string;
    readonly state?: TargetState;
  };
}

/** The schedules' query key, for whoever is signed in. */
export function useSchedulesKey(): readonly string[] {
  const base = useAdminQueryKey();
  return useMemo(() => [...base, 'schedules'], [base]);
}

// The scheduler task each work agent's daily pass runs as (CrmProvider).
export const DAILY_SCHEDULES: Readonly<Partial<Record<string, string>>> = {
  leads: 'crm.lead-signals',
  opportunities: 'crm.deal-signals',
  tasks: 'crm.task-preparation',
  signals: 'crm.company-signals',
};

/** Every schedule the Scheduler plugin lists, as its Schedules page reads them. */
export async function fetchSchedules(
  apiClient: ReturnType<typeof useApiClient>,
): Promise<{ data: Schedule[]; meta: { total: number } }> {
  return apiClient.request<{ data: Schedule[]; meta: { total: number } }>({
    path: 'scheduler/schedules',
    query: { pageSize: 100 },
  });
}

// An agent's switches as `PUT aiAgents/:agent/switches` answers them.
interface Switches {
  readonly enabled: boolean;
  readonly triggers: Readonly<Record<string, boolean>>;
}

/**
 * Keeps a work agent's daily scheduler task in step with the agent: enabled
 * while the agent and its daily trigger are on, paused otherwise (since
 * 2026-12-04). Before, switching either off left the task enabled with its
 * target disabled, and the Schedules page counted it among the tasks
 * needing attention. Only whoever may manage the schedules changes it; the
 * scheduler offers no server call for it, so the page that changed the
 * switch does.
 */
export function useFollowDailySchedule(): (
  agent: string,
  switches: Switches | undefined,
) => Promise<void> {
  const align = useAlignSchedules();
  return useCallback(
    async (agent, switches) => {
      if (switches) await align({ [agent]: switches });
    },
    [align],
  );
}

/**
 * Aligns every work agent's daily scheduler task with its switches once,
 * when the Agents page opens for whoever may manage the schedules (since
 * 2026-12-04): the tasks are enabled when the scheduler first registers
 * them, while the daily triggers are off until an administrator switches
 * them on, so a new installation would otherwise list them as needing
 * attention. A task paused or enabled by hand on the Schedules page is set
 * back to what its agent's switches say.
 */
export function useAlignDailySchedules(
  switches: Readonly<Record<string, Switches | undefined>> | undefined,
): void {
  const align = useAlignSchedules();
  // Once the permission is known: it loads after the page does.
  const { can } = useCan({
    resource: { type: 'settings', id: 'scheduler.schedules' },
    action: 'manage',
  });
  const done = useRef(false);
  useEffect(() => {
    if (done.current || !switches || !can) return;
    done.current = true;
    void align(switches).catch(() => {
      // The Schedules page shows the task as it is; nothing to tell here.
    });
  }, [align, can, switches]);
}

// Enables or pauses the daily tasks of the agents given, as their switches
// say, then reads the schedules again.
function useAlignSchedules(): (
  switches: Readonly<Record<string, Switches | undefined>>,
) => Promise<void> {
  const setSchedules = useSetSchedules();
  return useCallback(
    (switches) => {
      const wanted: Record<string, boolean> = {};
      for (const [agent, own] of Object.entries(switches)) {
        const key = DAILY_SCHEDULES[agent];
        if (key && own)
          wanted[key] = Boolean(own.enabled && own.triggers.daily !== false);
      }
      return setSchedules(wanted);
    },
    [setSchedules],
  );
}

// The lead pool's daily recall (lead-pool.ts), which follows the setting
// `leadPoolRecall` as an agent's daily task follows its switches: paused
// while the setting is off (the default), so the Schedules page does not
// count it among the tasks needing attention.
export const RECALL_SCHEDULE = 'crm.lead-pool-recall';

/**
 * Keeps the lead pool's recall task in step with its setting: once when the
 * settings page has loaded them, for whoever may manage the schedules, and
 * through the function it returns after each save.
 */
export function useFollowRecallSchedule(
  on: boolean | undefined,
): (on: boolean) => Promise<void> {
  const setSchedules = useSetSchedules();
  const { can } = useCan({
    resource: { type: 'settings', id: 'scheduler.schedules' },
    action: 'manage',
  });
  const done = useRef(false);
  useEffect(() => {
    if (done.current || on === undefined || !can) return;
    done.current = true;
    void setSchedules({ [RECALL_SCHEDULE]: on }).catch(() => {
      // The Schedules page shows the task as it is; nothing to tell here.
    });
  }, [can, on, setSchedules]);
  return useCallback(
    (next) => setSchedules({ [RECALL_SCHEDULE]: next }),
    [setSchedules],
  );
}

// Enables or pauses the scheduler tasks given by key, those not already so,
// then reads the schedules again; nothing for someone who may not manage
// them.
function useSetSchedules(): (
  wanted: Readonly<Record<string, boolean>>,
) => Promise<void> {
  const { can } = useCan({
    resource: { type: 'settings', id: 'scheduler.schedules' },
    action: 'manage',
  });
  const apiClient = useApiClient();
  const queryClient = useQueryClient();
  const schedulesKey = useSchedulesKey();
  return useCallback(
    async (wanted) => {
      const keys = Object.keys(wanted);
      if (!can || !keys.length) return;
      const schedules = (
        await queryClient.fetchQuery({
          queryKey: schedulesKey,
          queryFn: () => fetchSchedules(apiClient),
          staleTime: 0,
        })
      ).data;
      let changed = false;
      for (const key of keys) {
        const on = wanted[key];
        const schedule = schedules.find((row) => row.key === key);
        if (!schedule || schedule.enabled === on) continue;
        await apiClient.request({
          path: `scheduler/schedules/${encodeURIComponent(schedule.id)}/${on ? 'enable' : 'disable'}`,
          method: 'POST',
        });
        changed = true;
      }
      if (changed)
        await queryClient.invalidateQueries({ queryKey: schedulesKey });
    },
    [apiClient, can, queryClient, schedulesKey],
  );
}
