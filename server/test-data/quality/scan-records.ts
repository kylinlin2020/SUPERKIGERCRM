import type { Application } from '@nocobase/app-server/application';
import { driveManagerToken } from '@nocobase/app-server/drive';
import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import { encodeKeyPermissions } from '@nocobase/app-plugin-api-keys/shared/scopes';
import { createHash, createHmac, randomBytes } from 'node:crypto';
import type { DatabaseConnection, Row } from '@nocobase/db';
import { fixtureId as id, timestamp, qualityMarker } from './fixtures.js';
import { reviewResult, type Related } from './related.js';
import { EVALUATION } from '../../providers/crm/ai-entries.js';
import type { QualityState } from './seed.js';

export const serviceId = id('key-owner');
const sampleText = (key: string) => qualityMarker('private', key);
const notes = sampleText('notes');
const blobHash = createHash('sha256').update(notes).digest('hex');
const manifest = [
  {
    path: 'notes.txt',
    blobHash,
    size: notes.length,
    text: true,
    executable: false,
  },
];
const dates = { createdAt: timestamp, updatedAt: timestamp };
export const skillContent =
  '---\nname: quality-review\ndescription: Review a proposal.\n---\nSummarize the proposal.\n';
export const proposal = {
  op: 'record.create',
  params: {
    entity: 'leads',
    values: { name: 'Quality proposal', source: 'website' },
    followUp: false,
  },
};
export const invitationToken = (purpose: string) => ({
  secretEnv: 'QUALITY_SEED_PASSWORD',
  hmac: 'quality-invitation-' + purpose,
});

// Keep the scan's editable settings separate from installed agents, skills,
// permission sets and live accounts. No runner credential or model is issued.
export function scanRecords(state: QualityState, password?: string) {
  const { representative: rep, administrator: admin } = state.identities;
  const rows: Related[] = [];
  function add(table: string, key: string, fields: Row) {
    rows.push({
      table,
      marker: sampleText(key),
      row: { id: id(key), ...fields },
    });
    return id(key);
  }
  add('crmHistory', 'review-dismiss', {
    entity: 'approvals',
    recordId: id(qualityMarker('approvals', 'representative', 'withdraw')),
    actorId: state.identities.manager,
    action: 'ai',
    source: 'ai',
    aiStatus: 'pending',
    createdAt: timestamp,
    changes: '{}',
    ai: JSON.stringify({
      kind: EVALUATION,
      startedAt: timestamp,
      result: { ...reviewResult, summary: sampleText('review-dismiss') },
    }),
  });
  const file = {
    disk: 'local',
    filename: 'quality.txt',
    ext: 'txt',
    mimeType: 'text/plain',
    ...dates,
  };
  add('crmFiles', 'file', {
    ...file,
    key: 'quality/crm.txt',
    size: sampleText('file').length,
  });
  add('crmFileUploads', 'file', { ownerId: rep });
  add('agChatAttachments', 'chat-file', {
    ...file,
    key: 'quality/chat.txt',
    size: sampleText('chat-file').length,
    uploaderId: rep,
  });
  add('agConversationLinks', 'link', {
    conversationId: id('conversation-representative'),
    kind: 'leads',
    targetId: state.records.representative.leads,
    origin: 'user',
    createdById: rep,
    createdAt: timestamp,
  });
  const accountId = id('mailbox');
  const identityId = add('mailIdentities', 'sender', {
    accountId,
    address: 'quality@example.test',
    primaryForAccountId: accountId,
    canSend: false,
  });
  add('mailSyncRuns', 'sync', {
    accountId,
    requestedBy: rep,
    mode: 'incremental',
    phase: 'completed',
    status: 'completed',
    policy: { batchSize: 50, syncFolderIds: [sampleText('sync')] },
    completedAt: timestamp,
    ...dates,
  });
  add('mailSignatures', 'signature', {
    accountId,
    identityId,
    name: 'Quality',
    text: 'Regards',
    ...dates,
  });
  add('mailLabels', 'label', {
    ownerId: rep,
    name: sampleText('label'),
    color: 'blue',
    ...dates,
  });
  add('mailTemplates', 'template', {
    ownerId: rep,
    name: sampleText('template'),
    subject: 'Proposal',
    text: 'Quality',
    ...dates,
  });
  const skillId = add('agSkills', 'skill', {
    slug: 'quality-review',
    name: 'quality-review',
    description: 'Review a proposal.',
    currentVersion: 1,
    createdById: admin,
    ...dates,
  });
  add('agSkillVersions', 'version', {
    skillId,
    version: 1,
    name: 'quality-review',
    description: 'Review a proposal.',
    content: skillContent,
    manifest,
    contentHash: createHash('sha256')
      .update(JSON.stringify([skillContent, manifest]))
      .digest('hex'),
    createdById: admin,
    createdAt: timestamp,
  });
  add('agAgents', 'agent', {
    name: 'Quality agent',
    type: 'online',
    source: 'service',
    status: 'disabled',
    ownerUserId: admin,
    actions: [],
    runnerIds: [],
    revision: 1,
    ...dates,
  });
  add('agRunners', 'runner', {
    name: 'Quality offline',
    hostname: 'quality.invalid',
    os: 'linux',
    arch: 'x64',
    version: '1.0.0',
    protocolVersion: 1,
    status: 'offline',
    slots: 1,
    acceptJobs: false,
    ...dates,
  });
  // Exercise revocation without touching an installed role or an actor's grants.
  add('authorizationPermissionSets', 'empty-set', {
    key: 'quality-empty',
    grants: '[]',
    ...dates,
  });
  add('authorizationPermissionSetAssignments', 'empty-assignment', {
    permissionSetKey: 'quality-empty',
    subjectType: 'user',
    subjectId: state.disposable[0].id,
    ...dates,
  });
  for (const kind of ['Sharing', 'Restriction']) {
    const key = 'quality-' + kind.toLowerCase() + '-edit';
    const ruleId = add('authorization' + kind + 'Rules', key, {
      key,
      resourceType: 'composite',
      resourceId: 'crm.leads',
      actions: JSON.stringify([
        {
          action: 'view',
          scopeKey: 'records',
          selection: { type: 'recordAccess', key: 'recordsIOwn' },
        },
      ]),
      ...dates,
    });
    add('authorization' + kind + 'RuleAssignments', key + '-assignment', {
      [kind.toLowerCase() + 'RuleId']: ruleId,
      subjectType: 'user',
      subjectId: state.disposable[0].id,
      createdAt: timestamp,
    });
  }
  for (const purpose of ['edit', 'execute', 'void']) {
    const planId = add('crmPlans', 'plan-' + purpose, {
      title: sampleText('plan-' + purpose),
      status: 'pending',
      revision: 1,
      proposerUserId: rep,
      expiresAt: '2099-01-01T00:00:00.000Z',
      ...dates,
    });
    add('crmPlanRows', 'step-' + purpose, {
      planId,
      position: 1,
      op: proposal.op,
      params: JSON.stringify(proposal.params),
      baseline: 'null',
      check: JSON.stringify({
        entity: 'leads',
        id: null,
        name: proposal.params.values.name,
        changes: [],
      }),
      status: 'pending',
    });
  }
  // Produce verifier material only for insertion, never for the manifest.
  for (const [key, referenceId] of [
    ['personal', rep],
    ['key-delete', state.identities.member],
    ['key-update', state.identities.member],
    ['member-key', state.identities.member],
    ['system', serviceId],
  ]) {
    add('apikey', key, {
      name: sampleText(key),
      referenceId,
      configId: 'default',
      enabled: false,
      ...(password ? { key: randomBytes(32).toString('base64url') } : {}),
      permissions: encodeKeyPermissions({ grants: [] }),
      ...dates,
    });
  }
  // Accepting or resending invalidates the link. Use separate invitations.
  for (const purpose of ['accept', 'lookup', 'resend', 'revoke']) {
    const token =
      password &&
      createHmac('sha256', password)
        .update(invitationToken(purpose).hmac)
        .digest('hex');
    add('userInvitations', 'invitation-' + purpose, {
      email: 'quality-' + purpose + '@example.test',
      ...(token
        ? { tokenHash: createHash('sha256').update(token).digest('hex') }
        : {}),
      roleScopes: {},
      data: {},
      summary: [],
      status: 'pending',
      invitedById: admin,
      expiresAt: '2099-01-01T00:00:00.000Z',
      ...dates,
    });
  }
  return rows;
}

export async function insertScanRecords(
  app: Application,
  connection: DatabaseConnection,
  state: QualityState,
  password: string,
) {
  const { query } = connection;
  const disk = app.container.resolve(driveManagerToken).use('local');
  await disk.put('quality/crm.txt', sampleText('file'));
  await disk.put('quality/chat.txt', sampleText('chat-file'));
  await disk.put('skills/blobs/' + blobHash, notes);
  await query
    .insertInto('agSkillBlobs')
    .values({
      hash: blobHash,
      size: notes.length,
      text: true,
      createdAt: timestamp,
      lastUsedAt: timestamp,
    })
    .execute();
  // A service identity without login or grants. Only unissued random
  // verifiers are stored, and no key is enabled by the seed.
  const admin = state.identities.administrator;
  await query
    .insertInto('user')
    .values({
      id: serviceId,
      username: 'quality_service',
      name: 'Quality service',
      email: 'quality_service@example.test',
      kind: 'service',
      emailVerified: false,
      ...dates,
    })
    .execute();
  const roles = app.container
    .resolve(authorizationToken)
    .permissionSets.withTransaction(connection);
  const permissionSet = 'system-key-' + serviceId;
  await roles.create({
    key: permissionSet,
    title: 'Quality service',
    grants: [],
  });
  await roles.assign({
    subject: { type: 'user', id: serviceId },
    permissionSet,
  });
  for (const { table, row } of scanRecords(state, password))
    await query.insertInto(table).values(row).execute();
  await query
    .insertInto('apiKeySystemKeys')
    .values({
      identityId: serviceId,
      keyId: id('system'),
      ownerId: admin,
      createdById: admin,
      ...dates,
    })
    .execute();
}
