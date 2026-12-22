import defaultAccess from '@nocobase/app-plugin-authz-default-access/client';
import sharingRules from '@nocobase/app-plugin-authz-sharing-rules/client';
import restrictionRules from '@nocobase/app-plugin-authz-restriction-rules/client';
import {
  defineClientPlugin,
  defineClientPlugins,
  type AppClientPlugins,
} from '@nocobase/app-client/plugins';
import auditLocales from '@nocobase/audit/locales';
import apiKeys from '@nocobase/app-plugin-api-keys/client';
import authentication from '@nocobase/app-plugin-authentication/client';
import authorization from '@nocobase/app-plugin-authorization/client';
import { pagePermissionTitles } from './pages/settings/page-permission-titles.js';
import { permissionPageCatalog } from './pages/settings/permission-catalog.js';
import { permissionWorkspaceSelection } from './pages/settings/permission-workspace.js';
import databaseExplorer from '@nocobase/app-plugin-database-explorer/client';
import users from '@nocobase/app-plugin-users/client';
import notificationInApp from '@nocobase/app-plugin-notification-in-app/client';
import i18n from '@nocobase/app-plugin-i18n/client';
import notification from '@nocobase/app-plugin-notification/client';
import scheduler from '@nocobase/app-plugin-scheduler/client';
import file from '@nocobase/app-plugin-file/client';
import mail from '@nocobase/app-plugin-mail/client';
import agents from '@nocobase/app-plugin-agents/client';
import foundation from '@nocobase/app-plugin-foundation/client';
import demoMode from '@nocobase/app-plugin-demo-mode/client';
import knowledge from '@nocobase/app-plugin-knowledge/client';
import webPush from '@nocobase/app-plugin-notification-web-push/client';

const auditLabels = defineClientPlugin({
  packageName: '@nocobase/audit',
  locales: auditLocales,
});

// Array order is contribution order. A plugin is enabled by appearing in this
// list; removing its entry and its import disables it.
const clientPlugins: AppClientPlugins = defineClientPlugins([
  authentication(),
  // The Roles and permissions pages list this application's pages and business objects.
  authorization({
    pageCatalog: permissionPageCatalog,
    workspace: permissionWorkspaceSelection,
    pageTitles: pagePermissionTitles,
  }),
  defaultAccess(),
  sharingRules(),
  restrictionRules(),
  databaseExplorer(),
  users(),
  apiKeys(),
  i18n(),
  auditLabels(),
  // Application change: the CRM's /inbox route (client/routes.ts) renders the
  // plugin's inbox page with the CRM's AI suggestions and notices, under its
  // menu entry with the count beside it, so the plugin's own route and header
  // button are left out.
  notificationInApp({ inboxRoute: false, headerButton: false }),
  notification(),
  webPush(),
  file(),
  scheduler(),
  // Application change: the CRM's mailbox pages (/mail, /mail/accounts in
  // client/routes.ts) take the place of the plugin's Mail and Team mail
  // workspace; its personal Mail accounts and System settings › Mail stay.
  mail({ workspaceRoutes: false }),
  // Application change: the CRM's own assistant (Sales Expert, its panel and
  // header button) and conversation pages (/agent-chat) take the place of the
  // plugin's ✦, panel and /chat pages; System settings › AI and Personal
  // settings › Agent stay. The plugin still holds the chat's state around the
  // layout, where the CRM's panel, button and dock read it; `chatPath` gives
  // its links to a conversation the CRM's page.
  agents({
    headerAction: false,
    panel: false,
    chatRoutes: false,
    chatPath: '/agent-chat',
  }),
  knowledge(),
  foundation(),
  demoMode(),
]);

export default clientPlugins;
