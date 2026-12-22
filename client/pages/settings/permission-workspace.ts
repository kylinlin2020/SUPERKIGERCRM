import type { PermissionWorkspaceSelection } from '@nocobase/app-plugin-authorization/client/settings';

/**
 * Configure this selection whenever the app adds a business feature. Give each action a localized description,
 * map each page's primary and related objects, and name additional scope slots with registered collection titles.
 * The authorization plugin reads it through its `workspace` option in `client/plugins.ts`; see
 * .agents/skills/nocobase-app-development/references/authorization.md for the role editor example.
 */

// The CRM's composites (server/providers/crm/resources.ts): each object's
// operations, with their record scopes.
const crmObjects = [
  'crm.leads',
  'crm.companies',
  'crm.contacts',
  'crm.opportunities',
  'crm.tasks',
  'crm.approvals',
  'crm.salesDocuments',
  'crm.payments',
  'crm.products',
  // The rates kept over time, a card of the General settings page: an
  // object of its own, written through the standard record API.
  'crm.exchangeRates',
].map((id) => ({
  type: 'composite',
  id,
  actions: ['view', 'create', 'edit', 'delete'],
}));

export const permissionWorkspaceSelection: PermissionWorkspaceSelection = {
  // Application change: the CRM's objects and its capabilities beyond one's
  // own records; the template's list starts empty. The CRM's settings pages
  // (`crm` manage) reach the role editor through their routes' grants.
  business: [
    ...crmObjects,
    {
      type: 'composite',
      id: 'crm.sales',
      actions: ['assign', 'approve', 'export', 'sendWhatsApp'],
    },
  ],
  // The products and payments pages (`crm-products` and `crm-payments`
  // in client/routes.ts) read their object; the association is for
  // reference, it grants nothing. The exchange rate history has no page of
  // its own: it is a card of `crm-settings`, whose route is gated by the
  // settings `crm` manage grant.
  pages: {
    'crm-products': { primary: ['crm.products'] },
    'crm-payments': { primary: ['crm.payments'] },
  },
};
