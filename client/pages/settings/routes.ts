import {
  defineSystemSettingsRoutes,
  type AppClientRouteContribution,
} from '@nocobase/app-client/plugins';
import { demoModeRoutes } from '@nocobase/app-plugin-demo-mode/client';
import {
  PackageOpen,
  SlidersHorizontal,
  TextCursorInput,
  Workflow,
} from 'lucide-react';

/**
 * The CRM's settings pages, declared with `defineSystemSettingsRoutes()` (template 2.0.0-beta.7), so each is mounted
 * under `/settings` and placed in a category of the settings menu by `parent`. Each keeps the route name, the
 * /settings/... address and the grant it had, so stored grants, links and bookmarks still work.
 *
 * Application changes: the CRM's own category, Business configuration, comes first (`settingsBusiness`, before the
 * built-in Accounts and permissions), as General led the tabs Settings had before. Users, Roles and permissions, API
 * keys, Notifications and Schedules are the plugins' own pages since this upgrade, in the built-in categories; the
 * CRM's Users list replaces the plugin's list page alone (`client/runtime.ts`), adding Invite, Reset password and
 * Delete.
 */

// Only the dedicated deployment registers the plugin's management page. An
// ordinary installation has no demo data page: it gets the sample data once
// when started with sample data enabled (server/providers/sample-data.ts).
const demoEnvironmentRoutes = demoModeRoutes([
  {
    parent: 'settingsBusiness',
    name: 'settings-demo-data',
    path: '/demo-data',
    auth: 'required',
    authz: {
      resource: { type: 'settings', id: 'demoMode.data' },
      action: 'read',
    },
    navigation: {
      title: 'crm.navigation.demoData',
      description: 'crm.settingsCards.demoEnvironment',
      icon: PackageOpen,
    },
    componentLoader: () => import('./demo-environment.js'),
  },
]);

const settingsRoutes: AppClientRouteContribution = defineSystemSettingsRoutes([
  {
    // Application change: the CRM's own category, ahead of the built-in
    // Accounts and permissions (100).
    name: 'settingsBusiness',
    category: true,
    navigation: { title: 'settings.categories.business', order: 50 },
    children: [],
  },
  {
    parent: 'settingsBusiness',
    name: 'crm-settings',
    // /settings/crm until 2026-12-03, which leads here (below).
    path: '/general',
    auth: 'required',
    authz: {
      resource: { type: 'settings', id: 'crm' },
      action: 'manage',
    },
    navigation: {
      title: 'crm.navigation.general',
      description: 'crm.settingsCards.general',
      icon: SlidersHorizontal,
    },
    componentLoader: () => import('../crm-settings.js'),
  },
  {
    // The administrator's own fields on companies and contacts; the
    // administrators', as General is.
    parent: 'settingsBusiness',
    name: 'settings-custom-fields',
    path: '/custom-fields',
    auth: 'required',
    authz: {
      resource: { type: 'settings', id: 'crm' },
      action: 'manage',
    },
    navigation: {
      title: 'crm.navigation.customFields',
      description: 'crm.settingsCards.customFields',
      icon: TextCursorInput,
    },
    componentLoader: () => import('./custom-fields.js'),
  },
  {
    // General's former address, kept for bookmarks, with no menu entry.
    parent: 'settingsBusiness',
    name: 'crm-settings-moved',
    path: '/crm',
    auth: 'required',
    authz: {
      resource: { type: 'settings', id: 'crm' },
      action: 'manage',
    },
    componentLoader: () => import('./general-moved.js'),
  },
  {
    // How an approval moves, read only; the administrators', as General is.
    parent: 'settingsBusiness',
    name: 'settings-approval-flow',
    path: '/approval-flow',
    auth: 'required',
    authz: {
      resource: { type: 'settings', id: 'crm' },
      action: 'manage',
    },
    navigation: {
      title: 'crm.navigation.approvalFlow',
      description: 'crm.settingsCards.approvalFlow',
      icon: Workflow,
    },
    componentLoader: () => import('./approval-flow/index.js'),
  },
  // Last: a trial's, rarely opened once the CRM is in use.
  ...demoEnvironmentRoutes,
]);

export default settingsRoutes;
