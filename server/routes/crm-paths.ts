import { entities } from '../providers/crm/schema.js';

// The paths these routes own, which the guard (context.ts) is installed on.
export const WORKSPACE_PATHS = [
  'workspace',
  'systemSettings',
  'customFields',
  'approvalLifecycle',
  'approverRule',
  'geography',
  'search',
  'dashboard',
  'decisions',
  'notices',
  'aiAgents',
  'attachments',
  'mail/draft',
  'mailTimeline',
  'colleagues',
  'searchAnswers',
  'duplicateCheck',
  'translate',
];

// Shared by route authorization and the plugin's external-effects guard.
// Every entity's whole family is guarded, so a record's own operations
// under it (the sales documents' printable page,
// /salesDocuments/:salesDocumentId/print, and their shipping,
// /salesDocuments/:salesDocumentId/ship) need no path of their own.
export const CRM_PATHS = [
  ...entities,
  'comments',
  'plans',
  'signals',
  'whatsapp',
  ...WORKSPACE_PATHS,
];
