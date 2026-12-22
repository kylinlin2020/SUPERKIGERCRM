import {
  defineClientRouteComponentOverrides,
  type AppClientRouteComponentLoader,
  type AppClientRouteComponentOverrideDefinition,
} from '@nocobase/app-client/plugins';
import {
  modelsRoute,
  skillsRoute,
  usageRoute,
} from '@nocobase/app-plugin-agents/client/routes';

/**
 * Pages of the plugins the application draws its own way; the routes, their paths, grants and navigation stay the
 * plugins'. Application changes (template 2.0.0-beta.7, when these pages became the plugins' own):
 *
 * - The Agents plugin's System settings › AI pages in the CRM's look (components/crm/plugin-page.tsx), as they were
 *   when the CRM routed them in its menu: the plugin's component, loaded as the plugin declares it, wrapped.
 *
 * User management's list, which adds Invite, Reset password, Delete and the pending invitations, is a copy ejected
 * from the Users plugin since template 2.0.0-beta.13 (overrides/@nocobase/app-plugin-users/pages/users/users.tsx),
 * registered by overrides/index.ts.
 */
const crmStyled =
  (loader: AppClientRouteComponentLoader): AppClientRouteComponentLoader =>
  async () => {
    const [{ default: Page }, { withCrmStyle }] = await Promise.all([
      loader(),
      import('./components/crm/plugin-page.js'),
    ]);
    return { default: withCrmStyle(Page) };
  };

// The Agent and Runtimes pages are left out (excludedRouteIds in runtime.ts).
const agentPages = [
  ['models', modelsRoute],
  ['skills', skillsRoute],
  ['usage', usageRoute],
] as const;

const routeComponentOverrides: readonly AppClientRouteComponentOverrideDefinition[] =
  defineClientRouteComponentOverrides([
    ...agentPages.map(([name, route]) => ({
      routeId: `@nocobase/app-plugin-agents:${name}`,
      componentLoader: crmStyled(route.componentLoader),
    })),
  ]);

export default routeComponentOverrides;
