import { useState, type ReactElement } from 'react';
import { Switch } from '#components/ui/switch';
import { toText, useCrmApi, useCrmText, useRefresh } from './api.js';
import type { AgentName } from './agent-kinds.js';
import { useFollowDailySchedule } from './schedules.js';

// A work agent's switch as a whole, beside its tag on its card at /agents
// and in its page's heading, for whoever manages the settings (the route
// checks it too): off, none of its triggers starts it, though a person may
// still run it by hand. Each trigger's own switch is on its page. Its daily
// trigger's scheduler task is paused with it and enabled again with it
// while that trigger is on (useFollowDailySchedule).
export function AgentSwitch({
  agent,
  checked,
  onError,
  label = 'agents.runsOnItsOwn',
}: {
  // The form capture's too, which no trigger starts: off, the new
  // record dialogs open on their form.
  agent: AgentName | 'capture';
  checked: boolean;
  onError: (error: unknown) => void;
  // What it switches, for screen readers.
  label?: string;
}): ReactElement {
  const { text } = useCrmText();
  const api = useCrmApi();
  const refresh = useRefresh();
  const followSchedule = useFollowDailySchedule();
  const [saving, setSaving] = useState(false);
  const turn = async (enabled: boolean): Promise<void> => {
    setSaving(true);
    onError(undefined);
    try {
      const answer = await api<{
        data: Record<
          string,
          { enabled: boolean; triggers: Record<string, boolean> } | undefined
        >;
      }>(`aiAgents/${agent}/switches`, 'PUT', { enabled });
      await followSchedule(agent, answer.data[agent]);
      await refresh();
    } catch (cause) {
      onError(cause);
    } finally {
      setSaving(false);
    }
  };
  return (
    <Switch
      aria-label={toText(text(label))}
      checked={checked}
      disabled={saving}
      onCheckedChange={(next) => void turn(next)}
    />
  );
}
