import defaultConfigs from './config/index.js';
import { createAppClientConfig } from '@nocobase/app-client';
import { defineAppRuntime } from '@nocobase/app-client/runtime';

import { headerActionOverrides, headerActions } from './header-actions.js';
import locales from './locales/index.js';
import ejectedPages from './overrides/index.js';
import plugins from './plugins.js';
import reactProviders from './react-providers.js';
import crmPageOverrides from './route-overrides.js';
import { createApplicationRoutes } from './routes.js';
import serviceProviders from './service-provider.js';

/**
 * Plugin pages the CRM leaves out (an application change, 2026-12-02). The Agents plugin's Agent and Runtimes pages
 * (System settings › AI) manage the agents that runners report, coding tools such as Claude Code on a machine of the
 * company's, and the runners themselves: the CRM's AI does not use them (its assistant and work agents are online
 * agents set up on the Agents page and Model services), and nothing else of the plugin needs them. The plugin has
 * no option to turn them off, hence the runtime's exclusion; its API and data stay as they were, and taking an id out
 * of this list brings its page back.
 */
const excludedRouteIds = [
  '@nocobase/app-plugin-agents:agents',
  '@nocobase/app-plugin-agents:runtimes',
];

const appRuntime = defineAppRuntime({
  packageName: 'crm',
  createAppConfig: createAppClientConfig,
  defaultConfigs,
  serviceProviders,
  locales,
  reactProviders,
  routes: () => createApplicationRoutes(),
  plugins,
  headerActions,
  headerActionOverrides,
  excludedRouteIds,
  // Plugin pages this application took over with `nocobase plugin eject` (the module is generated), then the CRM's
  // hand-written replacements (route-overrides.ts), which wrap a plugin's own page rather than copy it.
  routeComponentOverrides: [...ejectedPages, ...crmPageOverrides],
});

export default appRuntime;
