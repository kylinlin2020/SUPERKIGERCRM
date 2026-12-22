import { resolveAppRuntime } from '@nocobase/app-client/runtime';
import { expect, it } from 'vitest';
import appRuntime from '../../client/runtime.js';

// The assistant's header button, its dock and its panel read one chat state:
// the one the Agents plugin holds around the application layout. Since
// template 2.0.0-beta.7 the plugin provides it there even with its own panel
// off, so the CRM's panel is drawn inside the layout
// (client/layouts/app-layout.tsx) and mounts no chat state of its own: a
// second one, around the application, left the header button hiding the dock
// with the panel never opening.

it('keeps the chat state around the layout, where the panel is drawn', async () => {
  const runtime = await resolveAppRuntime(appRuntime);
  const agents = runtime.layoutExtensions?.find(
    (extension) => extension.name === 'agents',
  );
  expect(agents?.provider).toBeDefined();
  // The plugin's own panel stays off; the CRM's takes its place.
  expect(agents?.aside).toBeUndefined();
  expect(runtime.reactProviders.map((provider) => provider.name)).not.toContain(
    'crm-agent-chat',
  );
  const panel = await import('../../client/components/crm/agent-chat/panel.js');
  expect(Object.keys(panel)).toEqual(['AgentPanel']);
});
