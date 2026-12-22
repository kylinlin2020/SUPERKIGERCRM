import { resolveAppRuntime } from '@nocobase/app-client/runtime';
import type { AppClientRegisteredRoute } from '@nocobase/app-client/plugins';
import { describe, expect, it } from 'vitest';
import appRuntime from '../../client/runtime.js';
import { buildSettingsCatalog } from '../../client/routing/route-navigation.js';

// System settings since template 2.0.0-beta.7 (client/pages/settings/routes.ts,
// client/plugins.ts, client/route-overrides.ts, client/header-actions.ts):
// the CRM's own pages in its Business configuration category, first; Users,
// Roles and permissions, API keys, Notifications, Schedules and AI as the
// plugins' own pages, the CRM's former addresses of them redirected; and the
// CRM's own inbox, assistant and mailbox in place of the plugins'.

const flatten = (
  routes: readonly AppClientRegisteredRoute[],
): AppClientRegisteredRoute[] =>
  routes.flatMap((route) => [route, ...flatten(route.children ?? [])]);

const resolved = async () =>
  flatten((await resolveAppRuntime(appRuntime)).routes);

const byId = (routes: readonly AppClientRegisteredRoute[], id: string) => {
  const route = routes.find((candidate) => candidate.id === id);
  if (!route) throw new Error(`No route ${id}`);
  return route;
};

const manage = { resource: { type: 'settings', id: 'crm' }, action: 'manage' };

describe('System settings', () => {
  it("keeps the address, the route name and the grant of each of the CRM's settings pages, in its own category first", async () => {
    const runtime = await resolveAppRuntime(appRuntime);
    const routes = flatten(runtime.routes);
    expect(
      [
        'crm:crm-settings',
        'crm:settings-custom-fields',
        'crm:settings-approval-flow',
      ]
        .map((id) => byId(routes, id))
        .map((route) => [route.name, route.path, route.authz]),
    ).toEqual([
      ['crm-settings', '/settings/general', manage],
      ['settings-custom-fields', '/settings/custom-fields', manage],
      ['settings-approval-flow', '/settings/approval-flow', manage],
    ]);
    const catalog = buildSettingsCatalog(runtime.routes, new Set());
    expect(catalog[0]?.route.name).toBe('systemSettings.settingsBusiness');
    expect(catalog[0]?.modules.map(({ route }) => route.name)).toEqual([
      'crm-settings',
      'settings-custom-fields',
      'settings-approval-flow',
    ]);
  });

  it("offers the plugins' own administration pages at their addresses", async () => {
    const routes = await resolved();
    expect(
      [
        '@nocobase/app-plugin-users:settingsUsers',
        '@nocobase/app-plugin-authorization:settingsRoles',
        '@nocobase/app-plugin-api-keys:apiKeysSystem',
        '@nocobase/app-plugin-api-keys:apiKeysPersonal',
        '@nocobase/app-plugin-notification:notificationSettings',
        '@nocobase/app-plugin-scheduler:schedules',
        '@nocobase/app-plugin-agents:models',
        '@nocobase/app-plugin-agents:skills',
        '@nocobase/app-plugin-agents:usage',
        '@nocobase/app-plugin-mail:mailSettings',
        '@nocobase/app-plugin-mail:mailAccounts',
      ].map((id) => byId(routes, id).path),
    ).toEqual([
      '/settings/users',
      '/settings/roles',
      '/settings/api-keys',
      '/me/api-keys',
      '/settings/notifications',
      '/settings/automation/schedules',
      '/settings/models',
      '/settings/skills',
      '/settings/usage',
      '/settings/mail',
      '/me/mail',
    ]);
    // The Agents plugin's Agent and Runtimes pages, for agents that runners
    // report, are left out (client/runtime.ts).
    const ids = routes.map((route) => route.id);
    expect(ids).not.toContain('@nocobase/app-plugin-agents:agents');
    expect(ids).not.toContain('@nocobase/app-plugin-agents:runtimes');
    expect(
      routes
        .map((route) => route.path)
        .filter((path) => /^\/settings\/(agents|runtimes)(\/|$)/u.test(path)),
    ).toEqual([]);
    // Each address is one page's.
    const paths = routes
      .filter((route) => route.componentLoader)
      .map((route) => route.path);
    expect(paths.filter((path, i) => paths.indexOf(path) !== i)).toEqual([]);
  });

  it("draws the Users list and the AI pages the CRM's way, the plugins' routes otherwise", async () => {
    const routes = await resolved();
    const users = byId(routes, '@nocobase/app-plugin-users:settingsUsers');
    const crmUsers =
      await import('../../client/overrides/@nocobase/app-plugin-users/pages/users/users.js');
    expect((await users.componentLoader!()).default).toBe(crmUsers.default);
    // New user and Edit user stay the plugin's.
    const edit = byId(routes, '@nocobase/app-plugin-users:settingsUserEdit');
    expect((await edit.componentLoader!()).default).not.toBe(crmUsers.default);
    const models = byId(routes, '@nocobase/app-plugin-agents:models');
    const Page = (await models.componentLoader!()).default as {
      name: string;
    };
    expect(Page.name).toBe('CrmStyledPage');
  });
});

describe("the CRM's own inbox, assistant and mailbox", () => {
  it("keeps its routes in place of the plugins' and its own header buttons", async () => {
    const runtime = await resolveAppRuntime(appRuntime);
    const routes = flatten(runtime.routes);
    const ids = routes.map((route) => route.id);
    expect(byId(routes, 'crm:inbox').path).toBe('/inbox');
    expect(ids).not.toContain('@nocobase/app-plugin-notification-in-app:inbox');
    expect(
      ids.filter((id) =>
        id.startsWith('@nocobase/app-plugin-agents:agentChat'),
      ),
    ).toEqual([]);
    expect(ids).not.toContain('@nocobase/app-plugin-mail:mail');
    expect(byId(routes, 'crm:crm-mail').path).toBe('/mail');
    expect(runtime.headerActions.map(({ name }) => name)).toEqual([
      'crm-demo-mode',
      'crm-assistant',
    ]);
  });
});
