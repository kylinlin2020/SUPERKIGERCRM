import { objectNames } from '../../routes/schemas/records.js';
import type { Entity } from '../../providers/crm/schema.js';
import { id, identities } from './fixtures.js';
import { volumes } from './volumes.js';
import { defaultAccessKey, serviceId } from './related.js';

export function bindings(scheduleId: string, assignmentId: string) {
  const roleKey = identities[2].role;
  const params: Record<string, string> = {
    assignmentId,
    userId: identities[2].id,
    username: identities[2].username,
    id: id('leads'),
    tab: 'history',
    agent: 'assistant',
    list: 'overdue',
    conversationId: id('wa'),
    numberId: id('number'),
    skillId: id('skill'),
    version: '1',
    slug: 'perf-proposals',
    identityId: serviceId,
    keyId: id('key'),
    roleKey,
    key: roleKey,
    defaultAccessKey,
    signalId: id('signal'),
    commentId: id('history-leads', volumes.leads),
    accountId: id('mailbox'),
    folderId: id('inbox'),
    messageId: id('mail'),
    scheduleId,
    connection: 'main',
    collection: 'crmLeads',
    type: 'user',
    scope: 'app',
    disk: 'local',
    kindId: 'crm.approval-pending',
  };
  // Route ids, not just parameter names, distinguish six :id routes, the
  // two :conversationId routes and the two :key edit forms.
  const routeBindings: Record<string, Record<string, string>> = {
    'crm:crm-agent-chat-conversation': { conversationId: id('chat') },
    '@nocobase/app-plugin-authorization:settingsDefaultAccessEdit': {
      key: defaultAccessKey,
    },
  };
  for (const entity of Object.keys(volumes) as Entity[]) {
    params[objectNames[entity].param] = id(entity);
    const route = 'crm:crm-record-' + entity;
    routeBindings[route] = { id: id(entity) };
    routeBindings[route + '-tab'] = { id: id(entity), tab: 'history' };
  }
  const paths = {
    '/api/aiAgents/*': { agent: 'leads' },
    '/api/agents/conversations*': {
      conversationId: id('chat'),
      messageId: id('chat-msg'),
    },
    '/api/whatsapp/conversations*': {
      conversationId: id('wa'),
      messageId: id('wa-msg'),
    },
    '/api/mail/*': { conversationId: id('thread'), identityId: id('sender') },
    '/api/authorization/defaultAccess*': { key: defaultAccessKey },
  };
  const missing: Record<string, string> = {
    business: 'No API key object source is registered for CRM records.',
    group: 'No legacy API key scope group is configured.',
    token: 'One-time invitation and recovery tokens cannot be published.',
    entryId: 'Legacy capability URLs redirect. No model decisions are queued.',
    attachmentId: 'No uploaded files in this baseline.',
    serviceName: 'No external model service is connected.',
    position: 'No assistant plan step is staged.',
    planId: 'No executable assistant plan is staged.',
    invitationId: 'No invitation is sent.',
    syncRunId: 'The fixture mailbox is disconnected.',
    submissionId: 'No outgoing mail is submitted.',
    signatureId: 'No personal signature is configured.',
    labelId: 'The mailbox only uses folders.',
    templateId: 'No external messaging template is configured.',
    deliveryId: 'No live notification delivery is requested.',
    logId: 'No live notification log is created.',
  };
  for (let depth = 1; depth <= 5; depth++)
    missing['segment' + depth] =
      'Legacy CRM address redirects to the current page.';
  for (const name of [
    'agentId',
    'runnerId',
    'jobId',
    'runId',
    'requestId',
    'name',
    'scopeId',
    'scopeKind',
    'variableName',
    'linkId',
    'subjectId',
    'subjectKind',
  ])
    missing[name] = 'No external agent, runner or running job is provisioned.';
  for (const name of ['product', 'target', 'file'])
    missing[name] =
      'Runner distribution artifacts are outside the application dataset.';
  return {
    parameters: { params, routeBindings, missing },
    bindings: { values: params, paths },
  };
}
