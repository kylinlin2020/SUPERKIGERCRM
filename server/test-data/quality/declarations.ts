import { scanConditions } from './conditions.js';
// Operations without a business action (including sign-in alone). Put specific
// exceptions before a broader plugin prefix. These describe access, never grant it.
export const declarations = [
  // The caller gate includes colleagues for everyone, but CrmService.users checks lead access.
  { on: ['GET /api/colleagues'], action: 'crm.leads/view' },
  { on: ['GET /api/whatsapp/numbers'], action: 'page:crm-whatsapp/access' },
  { on: ['DELETE /api/leads/{leadId}'], action: 'crm.leads/delete' },
  { on: ['GET /api/leads/export'], action: 'crm.sales/export' },
  { on: ['POST /api/leads/import'], action: 'crm.leads/create' },
  {
    on: [
      'GET /api/leads/{leadId}/comments/attachments',
      'GET /api/leads/{leadId}/whatsappMessages',
    ],
    action: 'crm.leads/view',
  },
  { on: ['POST /api/leads/capture'], action: 'crm.leads/create' },
  {
    on: [
      'POST /api/leads/{leadId}/evaluations/{entryId}/decide',
      'POST /api/leads/{leadId}/evaluations/{entryId}/enrich',
      'POST /api/leads/{leadId}/proposeMerge',
      'POST /api/leads/{leadId}/merge',
    ],
    action: 'crm.leads/edit',
  },
  { on: ['DELETE /api/companies/{companyId}'], action: 'crm.companies/delete' },
  { on: ['GET /api/companies/export'], action: 'crm.sales/export' },
  { on: ['POST /api/companies/import'], action: 'crm.companies/create' },
  {
    on: [
      'GET /api/companies/{companyId}/comments/attachments',
      'GET /api/companies/{companyId}/whatsappMessages',
      'GET /api/companies/{companyId}/signals',
    ],
    action: 'crm.companies/view',
  },
  { on: ['POST /api/companies/capture'], action: 'crm.companies/create' },
  {
    on: [
      'PUT /api/companies/{companyId}/signals/watch',
      'POST /api/companies/{companyId}/signals/check',
    ],
    action: 'crm.companies/edit',
  },
  { on: ['DELETE /api/contacts/{contactId}'], action: 'crm.contacts/delete' },
  { on: ['GET /api/contacts/export'], action: 'crm.sales/export' },
  { on: ['POST /api/contacts/import'], action: 'crm.contacts/create' },
  {
    on: [
      'GET /api/contacts/{contactId}/comments/attachments',
      'GET /api/contacts/{contactId}/whatsappMessages',
    ],
    action: 'crm.contacts/view',
  },
  {
    on: ['DELETE /api/opportunities/{opportunityId}'],
    action: 'crm.opportunities/delete',
  },
  { on: ['GET /api/opportunities/export'], action: 'crm.sales/export' },
  {
    on: ['POST /api/opportunities/import'],
    action: 'crm.opportunities/create',
  },
  {
    on: [
      'GET /api/opportunities/{opportunityId}/comments/attachments',
      'GET /api/opportunities/{opportunityId}/whatsappMessages',
    ],
    action: 'crm.opportunities/view',
  },
  {
    on: ['POST /api/opportunities/capture'],
    action: 'crm.opportunities/create',
  },
  {
    on: [
      'POST /api/opportunities/{opportunityId}/evaluations/{entryId}/decide',
      'POST /api/opportunities/{opportunityId}/evaluations/{entryId}/enrich',
    ],
    action: 'crm.opportunities/edit',
  },
  { on: ['DELETE /api/tasks/{taskId}'], action: 'crm.tasks/delete' },
  {
    on: ['GET /api/tasks/{taskId}/comments/attachments'],
    action: 'crm.tasks/view',
  },
  {
    on: [
      'POST /api/tasks/{taskId}/preparations/{entryId}/decide',
      'POST /api/tasks/{taskId}/organiseFeedback',
    ],
    action: 'crm.tasks/edit',
  },
  {
    on: ['DELETE /api/approvals/{approvalId}'],
    action: 'crm.approvals/delete',
  },
  { on: ['GET /api/approvals/export'], action: 'crm.sales/export' },
  { on: ['POST /api/approvals/import'], action: 'crm.approvals/create' },
  {
    on: ['GET /api/approvals/{approvalId}/comments/attachments'],
    action: 'crm.approvals/view',
  },
  {
    on: ['POST /api/opportunities/matchCompany'],
    access: 'signed-in',
    reason:
      "A lookup that changes nothing: it lists contacts and opportunities through the caller's own read scope (opportunity-capture.ts matchCompany)",
  },
  {
    on: [
      'POST /api/approvals/{approvalId}/approve',
      'POST /api/approvals/{approvalId}/reject',
      'POST /api/approvals/{approvalId}/reviews/{entryId}/decide',
    ],
    action: 'crm.sales/approve',
  },
  {
    on: ['PATCH /api/comments/{commentId}', 'DELETE /api/comments/{commentId}'],
    action: 'crm.comments/create',
  },
  { on: ['PATCH /api/signals/{signalId}'], action: 'crm.companies/edit' },
  { on: ['GET /api/dashboard/{list}'], action: 'crm.search/view' },
  {
    on: [
      '/api/whatsapp/connection',
      '/api/whatsapp/numbers*',
      '/api/whatsapp/health*',
      'DELETE /api/whatsapp/conversations/{conversationId}',
    ],
    action: 'settings:crm/manage',
  },
  {
    on: ['POST /api/whatsapp/conversations/{conversationId}/messages'],
    action: 'crm.sales/sendWhatsApp',
  },
  { on: ['/api/whatsapp/conversations*'], action: 'page:crm-whatsapp/access' },
  {
    on: [
      'GET /api/systemSettings',
      'GET /api/approverRule',
      'GET /api/approvalLifecycle',
      'PUT /api/systemSettings',
      'PUT /api/approverRule',
      'PUT /api/aiAgents/*',
      'GET /api/aiAgents/{agent}/setup',
      'GET /api/aiAgents/assistant/models',
      'PUT /api/customFields',
      'GET /api/customFields/{entity}/{key}/usage',
      'DELETE /api/customFields/{entity}/{key}',
    ],
    action: 'settings:crm/manage',
  },
  // The custom fields of the objects the caller may read (an agent's).
  { on: ['GET /api/customFields'], action: 'crm.search/view' },
  {
    on: [
      'GET /api/aiAgents/*',
      'GET /api/workspace',
      'GET /api/geography/*',
      'GET /api/attachments',
      'POST /api/attachments/upload',
    ],
    action: 'crm.workspace/use',
  },
  {
    on: [
      'GET /api/notices',
      'GET /api/decisions/count',
      'GET /api/attachments/{attachmentId}/content',
      '/api/searchAnswers/*',
      '/api/plans/*',
      'POST /api/mailTimeline/sync',
    ],
    access: 'own',
    reason:
      'Each caller reaches only their own notices, decisions, uploads, search answers and plans',
  },
  {
    on: [
      'GET /api/healthz',
      'GET /api/authentication/capabilities',
      'GET /api/i18n/locales',
      'GET /api/demoMode/status',
      'GET /api/demoMode/accounts',
      'POST /api/demoMode/accounts/signInDefault',
      'POST /api/demoMode/accounts/{username}/signIn',
      'POST /api/users/invitations/lookup',
      'POST /api/users/invitations/accept',
    ],
    access: 'public',
    reason:
      'Read before sign-in (health, locales, sign-in capabilities, Demo Mode quick sign-in which is off, invitation links)',
  },
  { on: ['/api/demoMode/*'], action: 'settings:demo-mode/manage' },
  {
    on: ['/api/agents/runners/registrationTokens'],
    access: 'own',
    reason:
      'Any signed-in person creates and lists their own personal runtime registration tokens (Agents plugin runners.md)',
  },
  {
    on: ['/api/agents/runners/register'],
    access: 'external',
    reason:
      'Runner protocol: needs a one-time registration token from a real runner install',
  },
  {
    on: ['GET /api/authentication/settings'],
    action: 'settings:authentication.settings/read',
  },
  {
    on: ['GET /api/authentication/providers'],
    access: 'signed-in',
    reason: 'Providers a signed-in person can link',
  },
  {
    on: ['POST /api/auth/sign-out'],
    access: 'signed-in',
    reason:
      "Ends the caller's own session; sent only by its dedicated disposable identity",
  },
  {
    on: [
      'GET /api/auth/get-session',
      'POST /api/auth/get-session',
      'GET /api/auth/ok',
      'POST /api/auth/is-username-available',
      'POST /api/auth/sign-in/email',
      'POST /api/auth/sign-in/username',
    ],
    access: 'public',
    reason: 'Better Auth documents these probes without credentials.',
  },
  {
    on: [
      'GET /api/auth/list-sessions',
      'GET /api/auth/list-accounts',
      'GET /api/auth/api-key/list',
      'GET /api/auth/api-key/get',
      'POST /api/auth/api-key/update',
      'POST /api/auth/api-key/delete',
      'POST /api/auth/verify-password',
      'POST /api/auth/change-password',
      'POST /api/auth/revoke-sessions',
      'POST /api/auth/revoke-other-sessions',
    ],
    access: 'signed-in',
    reason:
      'Session and account operations apply only to the caller. Invalidating writes use disposable sessions.',
  },
  {
    on: ['/api/auth/*'],
    access: 'external',
    reason:
      "Better Auth's sign-in, session and account protocol: calling it ends or changes the scanning identities' sessions and accounts",
  },
  {
    on: ['/api/users/me/*'],
    access: 'own',
    reason: "A person's own preferences",
  },
  {
    on: [
      'GET /api/users',
      'GET /api/users/{userId}',
      'GET /api/users/options',
      'GET /api/users/invitations',
    ],
    action: 'user/read',
  },
  { on: ['/api/users/*', 'POST /api/users'], action: 'user/manage' },
  {
    on: ['GET /api/authorization/*'],
    action: 'settings:authorization.permission-sets/read',
  },
  {
    on: ['/api/authorization/*'],
    action: 'settings:authorization.permission-sets/manage',
  },
  { on: ['/api/databaseExplorer/*'], action: 'page:database-explorer/access' },
  {
    on: ['/api/apiKeys/members*', '/api/apiKeys/rules', '/api/systemApiKeys*'],
    action: 'settings:apiKeys/manage',
  },
  {
    on: ['/api/apiKeys*'],
    access: 'own',
    reason: "Each person's own API keys",
  },
  {
    on: ['/api/notifications/preferences'],
    access: 'own',
    reason: "A person's own notification preferences",
  },
  { on: ['/api/notifications/*'], action: 'settings:notification/manage' },
  {
    on: ['/api/notificationInApp/*'],
    access: 'own',
    reason: "A person's own in-app messages",
  },
  { on: ['GET /api/scheduler/*'], action: 'settings:scheduler.schedules/read' },
  { on: ['/api/scheduler/*'], action: 'settings:scheduler.schedules/manage' },
  { on: ['/api/file/*'], action: 'settings:file-storage/manage' },
  {
    on: ['GET /api/foundation/plugins'],
    action: 'settings:foundation.plugins/read',
  },
  {
    on: ['GET /api/cli/manifest'],
    access: 'signed-in',
    reason: 'The command manifest a signed-in caller may run',
  },
  {
    on: ['GET /api/mail/accounts/{accountId}/messages/{messageId}/original'],
    action: 'page:mail.workspace/access',
  },
  {
    on: [
      '/api/agents/conversations*',
      '/api/agents/conversationAttention',
      '/api/agents/chatPreferences',
      '/api/agents/chatAttachments*',
      '/api/agents/runRequests*',
      '/api/agents/runs*',
    ],
    access: 'own',
    reason:
      "A person's own assistant conversations, attachments, preferences and runs",
  },
  {
    on: [
      'GET /api/agents/chatAgents',
      'GET /api/agents/agentNames',
      'GET /api/agents/vocabulary',
      'GET /api/agents/chatSettings',
    ],
    action: 'crm.workspace/use',
  },
  {
    on: ['/api/agents/dist/*'],
    access: 'signed-in',
    reason: 'CLI and runner downloads any signed-in person may fetch',
  },
  {
    on: ['GET /api/agents/runAgents'],
    access: 'own',
    reason: 'Only runs the caller can see on the selected subject.',
  },
  { on: ['/api/agents*'], action: 'settings:agents/manage' },
];
export const conditions = [
  ...scanConditions,
  {
    on: [
      'PUT /api/whatsapp/numbers/{numberId}',
      'DELETE /api/whatsapp/numbers/{numberId}',
      'POST /api/whatsapp/numbers/{numberId}/check',
    ],
    reason:
      'The demo number returns 404 even for administrators. Successful updates, deletions and checks cannot be verified without a real number, which could contact Meta.',
    errors: [{ status: 404 }],
  },
  {
    on: ['/api/demoMode/*'],
    reason:
      'Demo Mode is off on this isolated instance; its configuration and data routes answer 404',
    errors: [{ status: 404 }],
  },
];
