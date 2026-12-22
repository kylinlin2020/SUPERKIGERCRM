import {
  defineAppRoutes,
  type AppClientRouteContribution,
} from '@nocobase/app-client/plugins';
import type { AppClientRoutePageDefinition } from '@nocobase/app-client/plugins';
import {
  Bot,
  Building2,
  Banknote,
  ChartLine,
  FileText,
  UserRound,
  Handshake,
  LayoutDashboard,
  Inbox,
  ListChecks,
  Mail,
  Package,
  Radar,
  SquareCheckBig,
} from 'lucide-react';

import { WhatsAppLogo } from '#components/crm/whatsapp/logo';
import databaseExplorerRoutes from './pages/settings/database-explorer/routes.js';
import settingsRoutes from './pages/settings/routes.js';
import settingsShellRoutes from './pages/settings/shell-routes.js';
import personalSettingsRoutes from './pages/me/routes.js';
import { RECORD_ENTITIES } from '#components/crm/record-route';

// Navigation is read from these declarations, and the sidebar follows their
// order: the workspace and what to do first, then the AI team, the records
// with the reports, and mail. A group without a path is menu-only; the sidebar renders it as a
// headed section. Detail pages carry no navigation entry and select the
// nearest visible ancestor, which keeps an object highlighted on its records.
//
// Every page states its check: a page left without one is hidden from all but
// root. The page id is the route name, which the permission sets' page grants
// name (crmPages in server/providers/crm/resources.ts); renaming one means
// migrating those grants.
const page = (name: string) =>
  ({
    resource: { type: 'page', id: name },
    action: 'access',
  }) as const;

// The /crm addresses' segments below /crm, each a level of its own.
const LEGACY_DEPTH = 5;
function legacySegments(level: number): AppClientRoutePageDefinition[] {
  if (level > LEGACY_DEPTH) return [];
  return [
    {
      name: `crm-legacy-redirect-${String(level)}`,
      path: `:segment${String(level)}`,
      componentLoader: () => import('./pages/crm-legacy-redirect.js'),
      children: legacySegments(level + 1),
    },
  ];
}

const appRoutes: AppClientRouteContribution = defineAppRoutes([
  {
    auth: 'required',
    authz: page('home'),
    componentLoader: () => import('./pages/crm-dashboard.js'),
    name: 'home',
    navigation: { title: 'navigation.home', icon: LayoutDashboard },
    path: '/',
  },
  // What to do, right under the overview: the AI's suggestions waiting on
  // the reader, the tasks and the approvals. Application change: the
  // template reaches the inbox from a header button and declares it without
  // navigation; here it leads the menu instead, with the AI's suggestions in
  // its To do view (client/components/crm/inbox-decisions.tsx). The plugin's
  // API answers each person's own messages only, and the suggestions are
  // gated by the crm-decisions page grant, so the page needs no check of its
  // own.
  {
    authz: 'skip',
    auth: 'required',
    componentLoader: () => import('./pages/inbox.js'),
    name: 'inbox',
    path: '/inbox',
    navigation: { title: 'crm.navigation.inbox', icon: Inbox },
  },
  ...[
    ['tasks', SquareCheckBig],
    ['approvals', ListChecks],
  ].map(([entity, icon]) => ({
    name: `crm-${String(entity)}`,
    path: `/${String(entity)}`,
    auth: 'required' as const,
    authz: page(`crm-${String(entity)}`),
    navigation: {
      title: `crm.entities.${String(entity)}`,
      icon: icon as typeof Radar,
    },
    componentLoader: () => import('./pages/crm-list.js'),
  })),
  // The records: leads and deals, then the companies and their people.
  {
    name: 'crm-records',
    navigation: { title: 'crm.navigation.records' },
    children: [
      ...[
        ['leads', Radar],
        ['opportunities', Handshake],
        ['companies', Building2],
        ['contacts', UserRound],
        // Quotations and proforma invoices, numbered documents of a deal.
        // Their address is the object's own name, as every record list's
        // is: links and notices are built from the entity name.
        ['salesDocuments', FileText],
        // What customers paid against those documents.
        ['payments', Banknote],
        // The product catalogue the documents' lines are picked from.
        ['products', Package],
      ].map(([entity, icon]) => ({
        name: `crm-${String(entity)}`,
        path: `/${String(entity)}`,
        auth: 'required' as const,
        authz: page(`crm-${String(entity)}`),
        navigation: {
          title: `crm.entities.${String(entity)}`,
          icon: icon as typeof Radar,
        },
        componentLoader: () => import('./pages/crm-list.js'),
      })),
      // How the business is going, read from the records above: the
      // analyses taken out of the overview, which keeps today's work.
      {
        auth: 'required',
        authz: page('crm-reports'),
        componentLoader: () => import('./pages/crm-reports.js'),
        name: 'crm-reports',
        navigation: { title: 'crm.navigation.reports', icon: ChartLine },
        path: '/reports',
      },
    ],
  },
  // Communication: the channels the team talks to customers through, the
  // mailbox and WhatsApp (Integrations until 2026-12-03). The Mail plugin's workspace, and the page that connects
  // mailboxes, reached from its header with no entry of its own. Both check
  // the plugin's own page grant, `mail.workspace`, which its API checks too,
  // so the menu shows them to exactly those whose mail requests the server
  // answers.
  {
    name: 'crm-communication',
    navigation: { title: 'crm.navigation.communication' },
    children: [
      {
        name: 'crm-mail',
        path: '/mail',
        auth: 'required',
        authz: page('mail.workspace'),
        navigation: { title: 'crm.navigation.mailbox', icon: Mail },
        componentLoader: () => import('./pages/crm-mail/index.js'),
      },
      // Reached from the Mailbox page's header, with no entry of its own;
      // the menu keeps Mailbox marked while it is shown.
      {
        name: 'crm-mail-accounts',
        path: '/mail/accounts',
        auth: 'required',
        authz: page('mail.workspace'),
        componentLoader: () => import('./pages/crm-mail/accounts.js'),
      },
      // The company's WhatsApp number (pages/crm-whatsapp/): its
      // conversations, one open beside the list at its own address, which
      // its link and new-lead dialogs stack on. The page grant is the one
      // its API checks (server/routes/whatsapp.ts).
      {
        name: 'crm-whatsapp',
        path: '/whatsapp',
        auth: 'required',
        authz: page('crm-whatsapp'),
        navigation: { title: 'crm.navigation.whatsapp', icon: WhatsAppLogo },
        componentLoader: () => import('./pages/crm-whatsapp/index.js'),
        children: [
          {
            name: 'crm-whatsapp-conversation',
            path: ':conversationId',
            componentLoader: () =>
              import('./pages/crm-whatsapp/conversation.js'),
            children: [
              {
                name: 'crm-whatsapp-link',
                path: 'link',
                componentLoader: () => import('./pages/crm-whatsapp/link.js'),
              },
              {
                name: 'crm-whatsapp-new-lead',
                path: 'new-lead',
                componentLoader: () =>
                  import('./pages/crm-whatsapp/new-lead.js'),
              },
            ],
          },
        ],
      },
      // The numbers' connection, webhook and status, reached from the
      // WhatsApp page's header as the mail accounts are from the mailbox's,
      // with no entry of its own (the menu keeps WhatsApp marked); the CRM
      // settings' administrators', as its API checks.
      {
        name: 'crm-whatsapp-connection',
        path: '/whatsapp/connection',
        auth: 'required',
        authz: {
          resource: { type: 'settings', id: 'crm' },
          action: 'manage',
        },
        componentLoader: () => import('./pages/crm-whatsapp/connection.js'),
        // A number added or changed in a dialog over the page.
        children: [
          {
            name: 'crm-whatsapp-number-new',
            path: 'numbers/new',
            componentLoader: () => import('./pages/crm-whatsapp/number.js'),
          },
          {
            name: 'crm-whatsapp-number',
            path: 'numbers/:numberId',
            componentLoader: () => import('./pages/crm-whatsapp/number.js'),
          },
        ],
      },
    ],
  },
  // AI (the Agent team until 2026-12-02), after Integrations: the person's
  // conversations and the agents (Agents, the business guidance among them
  // since 2026-12-02). The
  // Agents plugin's own pages are System settings › AI.
  // Conversations leads them: the person's own talks with the CRM's agent,
  // the assistant panel's full-page view, in place of the list the sidebar
  // once kept under the menu. The open conversation, or "new", is the
  // child's segment; the page draws it, as a record page draws its tab
  // (pages/crm-record-tab.tsx renders nothing).
  {
    name: 'crm-agent-group',
    navigation: { title: 'crm.navigation.agentsGroup' },
    children: [
      {
        name: 'crm-agent-chat',
        path: '/agent-chat',
        auth: 'required',
        authz: page('crm-agent-chat'),
        // No menu entry: the overview lists the latest conversations and
        // leads here through View all; the header still names the page.
        breadcrumb: { title: 'crm.navigation.conversations' },
        componentLoader: () => import('./pages/crm-agent-chat/index.js'),
        children: [
          {
            name: 'crm-agent-chat-conversation',
            path: ':conversationId',
            componentLoader: () => import('./pages/crm-record-tab.js'),
          },
        ],
      },
      // Agents: the work agents on one page, a tab each, their switches and
      // their runs, /agents/<agent> naming the tab (the page draws it, as a
      // record page draws its own; pages/crm-record-tab.tsx renders
      // nothing), and /agents opening on the first. Agent work at
      // /agent-work until 2026-12-02 (nothing leads from there), Auto
      // follow-up at /crm/agents before, which leads here; its route and page
      // grant keep the name `crm-agents`, which stored grants name.
      {
        name: 'crm-agents',
        path: '/agents',
        auth: 'required',
        authz: page('crm-agents'),
        navigation: { title: 'crm.navigation.agentWork', icon: Bot },
        componentLoader: () => import('./pages/crm-agents.js'),
        children: [
          {
            name: 'crm-agents-tab',
            path: ':agent',
            componentLoader: () => import('./pages/crm-record-tab.js'),
          },
        ],
      },
      // The business guidance the AI works from (pages/crm-guidance.tsx),
      // which the settings page once kept as a tab, then this menu entry
      // until 2026-12-02; the Agents page draws it now, at
      // /agents/guidance, and its card leads there. Its former address
      // leads there too, still checking what the settings it is saved with
      // check.
      {
        name: 'crm-guidance',
        path: '/guidance',
        auth: 'required',
        authz: {
          resource: { type: 'settings', id: 'crm' },
          action: 'manage',
        },
        componentLoader: () => import('./pages/crm-guidance-moved.js'),
      },
    ],
  },
  // A record's page, one route a kind (a single /:entity/:id would take
  // /settings/users and the like for records); a tab has an address of its
  // own (/companies/<id>/contacts), read by useDetailTab, the page drawing
  // it (pages/crm-record-tab.tsx). record-route.ts reads the kind and id
  // from the address.
  ...RECORD_ENTITIES.map((entity) => ({
    name: `crm-record-${entity}`,
    path: `/${entity}/:id`,
    auth: 'required' as const,
    authz: page('crm-record'),
    componentLoader: () => import('./pages/crm-detail.js'),
    children: [
      {
        name: `crm-record-${entity}-tab`,
        path: ':tab',
        componentLoader: () => import('./pages/crm-record-tab.js'),
      },
    ],
  })),
  // The pages' addresses from when they sat under /crm, and older names
  // (accounts, Auto follow-up), lead to theirs now: /crm and a segment a
  // level below it, as deep as the deepest page (/crm/whatsapp/connection/
  // numbers/<id>), the routes taking no wildcard.
  {
    name: 'crm-legacy-redirect',
    path: '/crm',
    auth: 'required',
    authz: 'skip',
    componentLoader: () => import('./pages/crm-legacy-redirect.js'),
    children: legacySegments(1),
  },
  // Waiting on me became the inbox's AI suggestions: its old address, from
  // links and bookmarks, opens them there. The route keeps the page grant
  // that shows them.
  {
    name: 'crm-decisions',
    path: '/crm/decisions',
    auth: 'required',
    authz: page('crm-decisions'),
    componentLoader: () => import('./pages/crm-decisions.js'),
  },
  {
    auth: 'guest',
    authz: 'skip',
    componentLoader: () => import('./pages/auth/login.js'),
    name: 'login',
    path: '/login',
  },
  {
    auth: 'guest',
    authz: 'skip',
    componentLoader: () => import('./pages/auth/forgot-password.js'),
    name: 'forgot-password',
    path: '/forgot-password',
  },
  {
    auth: 'guest',
    authz: 'skip',
    componentLoader: () => import('./pages/auth/reset-password.js'),
    name: 'reset-password',
    path: '/reset-password',
  },
  {
    // Where a command line's sign-in sends the person to approve it (`pages/auth/device.tsx`). Optional rather than
    // required so it renders outside the shell, like the sign-in pages; the page sends a guest to sign in and back.
    auth: 'optional',
    authz: 'skip',
    componentLoader: () => import('./pages/auth/device.js'),
    name: 'device',
    path: '/device',
  },
]);

// System settings: one entry at the bottom of the menu opening the settings
// menu by category (pages/settings/shell-routes.ts), the CRM's settings pages
// in its Business configuration category (pages/settings/routes.ts), the
// template's Database Explorer, and the plugins' own pages (Users, Roles and
// permissions, API keys, Notifications, Schedules, AI, Mail, Plugins);
// personal settings at /me, from the account menu (pages/me/routes.ts).
export function createApplicationRoutes(): readonly AppClientRouteContribution[] {
  return [
    appRoutes,
    settingsShellRoutes,
    settingsRoutes,
    personalSettingsRoutes,
    databaseExplorerRoutes,
  ];
}

const routes: readonly AppClientRouteContribution[] = createApplicationRoutes();

export default routes;
