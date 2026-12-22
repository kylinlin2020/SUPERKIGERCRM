import { objectNames } from '../../routes/schemas/records.js';
import { QUALITY_ENTITIES } from './identities.js';
import { fixtureId as id } from './fixtures.js';
import {
  invitationToken,
  proposal,
  skillContent,
  serviceId,
} from './scan-records.js';
import type { QualityManifest, QualityState } from './seed.js';

export function bindScan(
  state: QualityState,
  { paths, values }: QualityManifest['bindings'],
) {
  const rep = state.identities.representative;
  const manager = state.identities.manager;
  const subject = { type: 'user', ids: [rep] };
  const agentId = id('agent');
  const scope = { scopeKind: 'agent', scopeId: agentId };
  const leads = { name: 'Scan lead', source: 'website' };
  const inputs: Record<string, Record<string, unknown>> = {
    leads,
    contacts: {
      name: 'Scan contact',
      source: 'website',
      companyId: values.companyId,
    },
    companies: { name: 'Scan company', source: 'website', status: 'prospect' },
    tasks: {
      name: 'Scan task',
      leadId: null,
      companyId: values.companyId,
      opportunityId: values.opportunityId,
    },
    approvals: {
      name: 'Scan discount',
      topic: 'discount',
      opportunityId: state.records.otherRepresentative.opportunities,
      approverId: manager,
    },
  };
  for (const [entity, input] of Object.entries(inputs)) {
    paths['POST /api/' + entity] = { ...input, followUp: false };
    if (entity !== 'tasks')
      paths['POST /api/' + entity + '/import'] = {
        rows: [{ ...input, name: 'Import ' + entity }],
      };
  }
  for (const entity of QUALITY_ENTITIES)
    paths[`POST /api/${entity}/{${objectNames[entity].param}}/comments`] = {
      text: 'Review the proposal',
    };
  for (const area of [
    'defaultAccess',
    'sharingRules',
    'restrictionRules',
    'permissionSets',
    'inspector',
  ])
    paths[`/api/authorization/${area}/subjects/*`] = subject;
  for (const area of ['defaultAccess', 'sharingRules', 'restrictionRules']) {
    const key = 'quality-' + area.toLowerCase();
    paths['/api/authorization/' + area] = {
      key,
      resource: { type: 'composite', id: 'crm.leads' },
      actions: [
        {
          action: 'view',
          scopeKey: 'records',
          selection: { type: 'recordAccess', key: 'recordsIOwn' },
        },
      ],
      subjects: [{ type: 'user', id: state.identities.administrator }],
    };
    if (area !== 'defaultAccess')
      paths['/api/authorization/' + area + '/{key}'] = {
        key: 'quality-' + area.replace('Rules', '').toLowerCase() + '-edit',
        title: 'Quality scope',
      };
  }
  Object.assign(paths, {
    'PUT /api/notifications/kinds/{kindId}/template': {
      locale: 'en-US',
      revision: 0,
      overrides: { title: 'Quality' },
    },
    'POST /api/auth/change-password': {
      currentPassword: { secretEnv: 'QUALITY_SEED_PASSWORD' },
      newPassword: {
        secretEnv: 'QUALITY_SEED_PASSWORD',
        hmac: 'disposable-password',
      },
    },
    'POST /api/auth/verify-password': {
      password: { secretEnv: 'QUALITY_SEED_PASSWORD' },
    },
    'DELETE /api/agents/conversations/{conversationId}/links/{linkId}': {
      linkId: id('link'),
    },
    'GET /api/notifications/logs/{logId}': { logId: values.notificationId },
    'POST /api/auth/is-username-available': { username: 'quality_unused' },
    'POST /api/auth/sign-in/username': {
      username: 'quality_member',
      password: { secretEnv: 'QUALITY_SEED_PASSWORD' },
    },
    'POST /api/auth/sign-in/email': {
      email: 'quality_member@example.test',
      password: { secretEnv: 'QUALITY_SEED_PASSWORD' },
    },
    'DELETE /api/authorization/permissionSets/{key}/assignments/{assignmentId}':
      { key: 'quality-empty', assignmentId: id('empty-assignment') },
    'GET /api/mail/syncRuns/{syncRunId}': { syncRunId: id('sync') },
    '/api/systemApiKeys/{identityId}*': {
      identityId: serviceId,
      permissions: { grants: [] },
    },
    'GET /api/auth/api-key/get': { id: id('personal') },
    // Body IDs are not record targets. The signed-in control uses the
    // least privileged identity. Keep both keys separate from admin deletion.
    'POST /api/auth/api-key/update': {
      keyId: id('key-update'),
      userId: state.identities.member,
      name: 'Updated test key',
    },
    'POST /api/auth/api-key/delete': { keyId: id('key-delete') },
    '/api/apiKeys/{keyId}*': { keyId: id('personal') },
    '/api/apiKeys/members/{keyId}': { keyId: id('member-key') },
    '/api/apiKeys/scopeRecords': {
      resource: 'crm.leads',
      action: 'view',
      scope: 'records',
    },
    '/api/attachments': { ids: id('file') },
    '/api/attachments/{attachmentId}/content': { attachmentId: id('file') },
    '/api/agents/chatAttachments/{attachmentId}*': {
      attachmentId: id('chat-file'),
    },
    'POST /api/agents/workspaces/{subjectKind}/{subjectId}/reset': {
      subjectKind: 'agent',
      subjectId: agentId,
    },
    'POST /api/agents/skills/{skillId}/versions/{version}/restore': {
      expectedRevision: 2,
    },
    'POST /api/agents/services': {
      title: 'Quality disabled',
      provider: 'openai',
      enabled: false,
    },
    '/api/authorization/inspector/configuredAccess': {
      subjectType: 'user',
      subjectId: rep,
    },
    '/api/geography/places': { q: 'Paris' },
    '/api/geography/subdivisions': { country: 'US' },
    '/api/search': { q: 'QUALITY' },
    '/api/notices': { ids: id('notice') },
    '/api/aiAgents/*': { agent: 'leads' },
    'PUT /api/aiAgents/{agent}/setup': {
      agent: 'leads',
      instructions: null,
      model: null,
    },
    'PUT /api/aiAgents/{agent}/switches': { agent: 'leads', enabled: false },
    'PATCH /api/comments/{commentId}': { text: 'Revised proposal' },
    'PATCH /api/tasks/{taskId}': { leadId: null },
    'PATCH /api/approvals/{approvalId}': { approverId: manager },
    'POST /api/attachments/upload': {
      file: {
        $file: 'quality.txt',
        content: 'Quality attachment',
        type: 'text/plain',
      },
    },
    'POST /api/leads/{leadId}/convert': {
      leadId: state.records.otherManager.leads,
    },
    'POST /api/leads/{leadId}/evaluations/{entryId}/enrich': {
      fields: ['jobTitle'],
    },
    'POST /api/opportunities/{opportunityId}/evaluations/{entryId}/enrich': {
      fields: ['industry'],
    },
    'POST /api/leads/{leadId}/proposeMerge': {
      leadId: state.records.otherRepresentative.leads,
      input: { ...leads, email: 'merge@example.test' },
    },
    'POST /api/leads/{leadId}/merge': {
      leadId: state.records.otherRepresentative.leads,
      input: { ...leads, email: 'merge@example.test' },
      picks: {},
    },

    'POST /api/leads/{leadId}/release': { leadId: state.records.manager.leads },
    'POST /api/whatsapp/conversations/{conversationId}/messages': {
      text: 'Quality reply',
    },
    'PUT /api/approverRule': {
      roles: ['sales-manager'],
      users: [],
      revision: 0,
      requestId: id('rule'),
    },
    'PUT /api/apiKeys/rules': {
      personalDefaultDays: 30,
      personalMaxDays: 90,
      idleDisableDays: 30,
    },
    'PATCH /api/config': {
      dryRun: true,
      changes: [{ op: 'set', path: 'logging.level', value: 'warn' }],
    },
    '/api/plans/*': {
      planId: id('plan-edit'),
      position: 1,
      revision: 1,
      values: { name: 'Edited proposal' },
    },
    'POST /api/plans': { steps: [proposal] },
    'POST /api/plans/{planId}/execute': { planId: id('plan-execute') },
    'POST /api/plans/{planId}/void': { planId: id('plan-void') },
    '/api/agents/{agentId}*': {
      agentId,
      expectedRevision: 1,
      name: 'Revised agent',
    },
    '/api/agents/runners/{runnerId}*': {
      runnerId: id('runner'),
      name: 'Offline runner',
    },
    '/api/agents/skills/{skillId}*': {
      skillId: id('skill'),
      version: 1,
      path: 'notes.txt',
      expectedRevision: 1,
      content: skillContent,
      files: [],
    },
    'POST /api/agents/skills': {
      content: skillContent.replace('quality-review', 'quality-summary'),
    },
    '/api/agents/skillAttachments/*': {
      scopeKind: 'global',
      scopeId: 'default',
      skillIds: [],
    },
    '/api/agents/variables/*': {
      ...scope,
      variableName: 'QUALITY_SAMPLE',
      value: 'sample',
    },
    '/api/agents/runAgents': {
      subjectKind: 'conversation',
      subjectId: values.conversationId,
    },
    'POST /api/mail/messages/send': {
      to: [{ address: 'quality@example.test' }],
    },
    'POST /api/mail/messages/sendBulk': {
      recipients: [{ address: 'quality@example.test' }],
    },
    'DELETE /api/users/{userId}': { confirm: 'true' },
    'PUT /api/users/{userId}/roleScopes/{scope}': {
      scope: 'app',
      value: ['member'],
    },
    'POST /api/users/invitations': {
      emails: ['quality-new@example.test'],
      sendEmail: false,
    },
    'POST /api/users/invitations/accept': {
      token: invitationToken('accept'),
      password: { secretEnv: 'QUALITY_SEED_PASSWORD', hmac: 'accepted-user' },
    },
    'POST /api/users/invitations/lookup': { token: invitationToken('lookup') },
    'POST /api/users/invitations/{invitationId}/resend': {
      invitationId: id('invitation-resend'),
      sendEmail: false,
    },
    'DELETE /api/users/invitations/{invitationId}': {
      invitationId: id('invitation-revoke'),
    },
  });
  Object.assign(paths['/api/mail/*'], {
    identityId: id('sender'),
    signatureId: id('signature'),
    labelId: id('label'),
    templateId: id('template'),
  });
}
