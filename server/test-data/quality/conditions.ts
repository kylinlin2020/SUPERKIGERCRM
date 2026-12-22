// Keep conditions separate from access declarations. A missing input or
// credential is reported by Studio before HTTP, even when a condition
// explains it. No condition turns an unverified operation into a pass.
export const scanConditions = [
  {
    on: ['POST /api/auth/sign-out'],
    reason:
      'Better Auth clears cookies even without a session and returns success. The API document requires a session, so Studio reports the anonymous 200 for review.',
    errors: [{ status: 200 }],
  },
  {
    on: ['POST /api/auth/get-session'],
    reason:
      'Better Auth only accepts POST when deferred session refresh is enabled. This installation reads the session with GET.',
    errors: [{ status: 405 }],
  },
  {
    on: [
      'GET /api/auth/device',
      'POST /api/auth/device/approve',
      'POST /api/auth/device/code',
      'POST /api/auth/device/deny',
      'POST /api/auth/device/token',
    ],
    reason:
      'The device flow requires a live pairing code and a second client to complete or deny the exchange.',
    errors: [{ status: 401 }],
  },
  {
    on: [
      'GET /api/auth/account-info',
      'POST /api/auth/get-access-token',
      'POST /api/auth/refresh-token',
      'POST /api/auth/unlink-account',
    ],
    reason:
      'No third-party account or OAuth tokens are connected to the local password users.',
    errors: [{ status: 401 }],
  },
  {
    on: ['POST /api/auth/api-key/create'],
    reason:
      'This Better Auth endpoint issues a live key with the caller’s permissions. The scan uses disabled keys and does not mint an unrestricted credential.',
    errors: [{ status: 403 }],
  },
  {
    on: ['POST /api/auth/sign-up/email'],
    reason:
      'The application disables public sign-up. Test account creation uses administrator invitations.',
    errors: [{ status: 403 }],
  },
  {
    on: [
      'POST /api/auth/change-email',
      'POST /api/auth/request-password-reset',
      'POST /api/auth/reset-password',
      'POST /api/auth/send-verification-email',
    ],
    reason:
      'These flows require an email challenge or a delivered one-time link. Outbound mail is disabled.',
    errors: [{ status: 400 }],
  },
  {
    on: [
      'POST /api/auth/delete-user',
      'POST /api/auth/revoke-session',
      'POST /api/auth/update-session',
      'POST /api/auth/update-user',
    ],
    reason:
      'Changing or deleting a scan identity or revoking its live token would invalidate later controls. No dedicated account or session token is bound to this operation.',
    errors: [{ status: 401 }],
  },
  {
    on: ['POST /api/agents/runners/register'],
    reason:
      'Registration requires a single-use installation token from a real runner.',
    errors: [{ status: 401 }],
  },
  {
    on: [
      'GET /api/agents/runners/jobs/{jobId}/status',
      'GET /api/agents/runners/runs/{runId}/mounts/{name}',
      'GET /api/agents/runners/runs/{runId}/skills/{slug}',
      'GET /api/agents/runners/runs/{runId}/status',
      'POST /api/agents/runners/claim',
      'POST /api/agents/runners/diagnostics/{requestId}',
      'POST /api/agents/runners/heartbeat',
      'POST /api/agents/runners/jobs/{jobId}/cancelAck',
      'POST /api/agents/runners/jobs/{jobId}/complete',
      'POST /api/agents/runners/jobs/{jobId}/events',
      'POST /api/agents/runners/jobs/{jobId}/fail',
      'POST /api/agents/runners/jobs/{jobId}/lease',
      'POST /api/agents/runners/jobs/{jobId}/start',
      'POST /api/agents/runners/runs/{runId}/cancelAck',
      'POST /api/agents/runners/runs/{runId}/complete',
      'POST /api/agents/runners/runs/{runId}/events',
      'POST /api/agents/runners/runs/{runId}/fail',
      'POST /api/agents/runners/runs/{runId}/gitCredentials',
      'POST /api/agents/runners/runs/{runId}/lease',
      'POST /api/agents/runners/runs/{runId}/npmCredentials',
      'POST /api/agents/runners/runs/{runId}/start',
      'POST /api/agents/runners/workspaces',
    ],
    reason:
      'The offline runner has no runner key, leased job, or live run. Only the runner protocol accepts these calls.',
    errors: [{ status: 401 }],
  },
  {
    on: [
      'GET /api/agents/runs/current',
      'GET /api/agents/runs/current/context',
      'PATCH /api/agents/runs/current/conversation',
      'POST /api/agents/runs/current/conversation/askOwner',
    ],
    reason:
      'Only the current run token is accepted. No agent runs during isolated seeding.',
    errors: [{ status: 401 }],
  },
  {
    on: [
      'GET /api/agents/runRequests/{requestId}',
      'GET /api/agents/runs/{runId}',
      'GET /api/agents/runs/{runId}/brief',
      'GET /api/agents/runs/{runId}/events',
      'POST /api/agents/runRequests/{requestId}/confirm',
      'POST /api/agents/runRequests/{requestId}/reject',
      'POST /api/agents/runRequests/{requestId}/runAsMe',
      'POST /api/agents/runRequests/{requestId}/withdraw',
      'POST /api/agents/runs/{runId}/cancel',
      'POST /api/agents/runs/{runId}/retry',
    ],
    reason:
      'A genuine run or pending execution request needs an execution subject and a configured agent. The seed leaves runs, requests, and workers idle.',
    errors: [{ status: 404 }],
  },
  {
    on: ['GET /api/agents/available'],
    reason:
      'All six users are app members with roster access. There is no signed-in nonmember for the negative control.',
    errors: [{ status: 403 }],
  },
  {
    on: ['GET /api/agents/chatAttachments/{attachmentId}/content'],
    reason:
      'The documented agents.runs/self action belongs to a run. The uploader can read the file with a session but no test user holds the run action.',
    errors: [{ status: 403 }],
  },
  {
    on: [
      'GET /api/agents/dist/products/{product}/targets/{target}',
      'GET /api/agents/dist/products/{product}/versions/{version}/files/{file}',
    ],
    reason:
      'The distribution service has no published CLI or runner release, platform target, or downloadable archive on this test server.',
    errors: [{ status: 404 }],
  },
  {
    on: ['POST /api/agents/skills/import'],
    reason:
      'Import requires the hash of a ZIP uploaded to the skill blob store. The scanner cannot pass the upload response into this write.',
    errors: [{ status: 400 }],
  },
  {
    on: [
      'DELETE /api/agents/services/{serviceName}',
      'PATCH /api/agents/services/{serviceName}',
    ],
    reason:
      'The seed refuses existing model service rows. The name allocated when a service is created cannot be passed to subsequent writes.',
    errors: [{ status: 404 }],
  },
  {
    on: [
      'POST /api/agents/chatAgents',
      'POST /api/agents/checkConnection',
      'POST /api/agents/discoverModels',
      'PUT /api/aiAgents/assistant/models',
    ],
    reason:
      'No enabled chat model, provider key, or reachable model endpoint is configured for the isolated server.',
    errors: [{ status: 400 }],
  },
  {
    on: [
      'GET /api/apiKeys/objects/{business}',
      'GET /api/apiKeys/scopeObjects/{group}',
    ],
    reason:
      'CRM registers neither an API key object source nor a legacy scope group. The composite records endpoint is tested separately.',
    errors: [{ status: 404 }],
  },
  {
    on: [
      'DELETE /api/authorization/defaultAccess/{key}',
      'DELETE /api/authorization/permissionSets/{key}',
      'DELETE /api/users/{userId}',
      'PATCH /api/authorization/defaultAccess/{key}',
      'PATCH /api/authorization/permissionSets/{key}',
      'PATCH /api/users/{userId}',
      'POST /api/authorization/defaultAccess',
      'POST /api/authorization/permissionSets',
      'POST /api/users',
      'POST /api/users/{userId}/disable',
      'POST /api/users/{userId}/enable',
      'POST /api/users/{userId}/resetPassword',
      'POST /api/users/{userId}/revokeSessions',
      'PUT /api/users/{userId}/roleScopes/{scope}',
    ],
    reason:
      'These standard writes require a fresh Idempotency-Key header. The scanner sends no submission key and a static key cannot be shared across callers.',
    errors: [{ status: 400, message: 'Idempotency-Key' }],
  },
  {
    on: [
      'PATCH /api/approvals/{approvalId}',
      'POST /api/approvals/{approvalId}/submit',
      'POST /api/approvals/{approvalId}/withdraw',
    ],
    reason:
      'Only the applicant may change the approval. Other editors receive APPROVAL_LOCKED (HTTP 400), which is not a permission denial the scanner can verify.',
    errors: [{ status: 400, reason: 'APPROVAL_LOCKED' }],
  },
  {
    on: [
      'POST /api/companies/{companyId}/signals/check',
      'POST /api/companies/{companyId}/signals/request',
      'POST /api/companies/capture',
      'POST /api/companies/lookUp',
    ],
    reason:
      'Company research and signals need web search and a configured model. Neither service is connected.',
    errors: [{ status: 400, reason: 'SIGNALS_UNAVAILABLE' }],
  },
  {
    on: [
      'POST /api/approvals/{approvalId}/review',
      'POST /api/leads/{leadId}/evaluate',
      'POST /api/leads/capture',
      'POST /api/opportunities/{opportunityId}/evaluate',
      'POST /api/opportunities/capture',
      'POST /api/tasks/{taskId}/organiseFeedback',
      'POST /api/tasks/{taskId}/prepare',
    ],
    reason:
      'This operation requests background AI work. The isolated instance has no model service to process it.',
    errors: [{ status: 503 }],
  },
  {
    on: ['POST /api/config/restart'],
    reason: 'The standalone test server has no restart orchestrator.',
    errors: [{ status: 400, message: 'restart orchestrator' }],
  },
  {
    on: [
      'POST /api/mail/settings/submissions/{submissionId}/cancel',
      'POST /api/mail/settings/submissions/{submissionId}/retry',
      'POST /api/mail/settings/syncRuns/{syncRunId}/cancel',
      'POST /api/mail/settings/syncRuns/{syncRunId}/retry',
      'POST /api/mail/submissions/{submissionId}/cancel',
      'POST /api/mail/submissions/{submissionId}/retry',
      'POST /api/mail/syncRuns/{syncRunId}/cancel',
      'POST /api/mail/syncRuns/{syncRunId}/retry',
    ],
    reason:
      'Cancellation needs an active job and retry needs a failed one on a connected mailbox. The seed keeps only completed synchronization history and no outbound submissions.',
    errors: [{ status: 404 }],
  },
  {
    on: ['POST /api/mail/accounts/connect', 'POST /api/mail/authorizations'],
    reason:
      'No IMAP credentials or OAuth provider is available to connect an account.',
    errors: [{ status: 500 }],
  },
  {
    on: [
      'GET /api/mail/accounts/{accountId}/messages/{messageId}/attachments/{attachmentId}',
      'GET /api/mail/attachments/{attachmentId}',
      'GET /api/mail/management/accounts/{accountId}/messages/{messageId}/attachments/{attachmentId}',
    ],
    reason:
      'The local message has no provider attachment or staged outgoing file. Fetching remote bytes requires a connected mailbox.',
    errors: [{ status: 404 }],
  },
  {
    on: [
      'POST /api/mail/messages/saveDraft',
      'POST /api/mail/messages/send',
      'POST /api/mail/messages/sendBulk',
    ],
    reason:
      'Composing and sending require an active mailbox with a send-enabled identity. The isolated mailbox is revoked and cannot send.',
    errors: [{ status: 400 }],
  },
  {
    on: [
      'DELETE /api/mail/accounts/{accountId}/messages/{messageId}',
      'GET /api/mail/accounts/{accountId}/messages/{messageId}/original',
      'PATCH /api/mail/accounts/{accountId}/messages/{messageId}',
      'POST /api/mail/accounts/{accountId}/messages/{messageId}/modifyLabels',
      'POST /api/mail/accounts/{accountId}/messages/{messageId}/move',
      'POST /api/mail/accounts/{accountId}/messages/{messageId}/resolveDraftConflict',
      'POST /api/mail/accounts/{accountId}/messages/{messageId}/retryContent',
      'POST /api/mail/accounts/{accountId}/previewSyncFolders',
      'POST /api/mail/accounts/{accountId}/sync',
    ],
    reason:
      'The mailbox is revoked and has no stored credentials. Message changes, original downloads, and synchronization require an active provider account.',
    errors: [{ status: 400, message: 'Mail account is not active' }],
  },
  {
    on: ['POST /api/notifications/channels/{name}/test'],
    reason:
      'A channel test delivers a real message. No outbound channel is configured in the seed.',
    errors: [{ status: 404 }],
  },
  {
    on: ['POST /api/notifications/deliveries/{deliveryId}/retry'],
    reason:
      'The synthetic failed delivery names an inactive in-app channel. Retrying it requires a live delivery channel.',
    errors: [{ status: 500 }],
  },
  {
    on: ['PUT /api/notifications/kinds/{kindId}/template'],
    reason:
      'The isolated notification registry does not expose an editable template for the seeded approval event.',
    errors: [{ status: 404 }],
  },
  {
    on: ['POST /api/whatsapp/numbers'],
    reason:
      'Registering a WhatsApp number needs a real Meta phone number ID and access token. Only the demo number is available.',
    errors: [{ status: 400 }],
  },
];
