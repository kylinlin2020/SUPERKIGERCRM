import { objectNames } from '../../routes/schemas/records.js';
import type { Row } from '@nocobase/db';
import { fixtureId, type Fixture } from './fixtures.js';
import { QUALITY_ENTITIES, editorsOf, readersOf } from './identities.js';
import { scanRecords } from './scan-records.js';
import { relatedRows } from './related.js';
import type { QualityManifest, QualityState } from './seed.js';

// Only project identifiers and state. Never serialize a model result,
// message, address, credential reference or provider snapshot.
export function relationships(row: Row) {
  const result: Record<string, string | null> = {};
  for (const [field, value] of Object.entries(row)) {
    if (
      (field.endsWith('Id') ||
        ['entity', 'stage', 'status', 'action', 'aiStatus'].includes(field)) &&
      (value === null || typeof value === 'string')
    )
      result[field] = value;
  }
  return result;
}

export function bindRelated(
  state: QualityState,
  extras: Fixture[],
  { values, paths }: QualityManifest['bindings'],
  entities: QualityManifest['entities'],
  protectedRecords: QualityManifest['protected'],
) {
  const rep = 'representative';
  const readers = readersOf();
  const repOnly = [rep];
  const admin = ['administrator'];
  const lead = values.leadId;
  const company = values.companyId;
  const scenarioId = (kind: string) =>
    extras.find((f) => f.kind === kind)!.row.id;
  Object.assign(values, {
    kindId: 'crm.approval-pending',
    connection: 'main',
    collection: 'crmLeads',
    disk: 'local',
    entity: 'leads',
    list: 'overdue',
    agent: 'assistant',
    key: 'crm-sales-representative',
    entryId: fixtureId('evaluation-leads'),
    commentId: fixtureId('comment'),
    signalId: fixtureId('signal'),
    messageId: fixtureId('notice'),
    notificationId: fixtureId('dispatch-accepted'),
    deliveryId: fixtureId('delivery-failed'),
    numberId: fixtureId('number'),
    accountId: fixtureId('mailbox'),
    folderId: fixtureId('inbox'),
    conversationId: fixtureId('conversation-' + rep),
  });
  paths['/api/whatsapp/conversations*'] = {
    conversationId: fixtureId('wa-chat'),
    messageId: fixtureId('wa-message'),
  };
  paths['/api/mail/*'] = {
    conversationId: fixtureId('thread'),
    messageId: fixtureId('mail'),
  };
  paths['/api/agents/conversations*'] = {
    messageId: fixtureId('message-' + rep),
  };
  paths['POST /api/leads/{leadId}/claim'] = { leadId: scenarioId('pool') };
  // Showing a card only needs read access. Use a private preparation so
  // the second representative can read the task but cannot see its card.
  paths['POST /api/decisions/{entryId}/show'] = {
    entryId: fixtureId('evaluation-tasks'),
  };
  paths['/api/tasks/{taskId}/preparations/*'] = {
    entryId: fixtureId('evaluation-tasks'),
  };
  paths['/api/opportunities/{opportunityId}/evaluations/*'] = {
    entryId: fixtureId('evaluation-opportunities'),
  };
  for (const action of ['approve', 'reject', 'withdraw', 'review', 'reviews/*'])
    paths['/api/approvals/{approvalId}/' + action] = {
      approvalId: scenarioId(action.startsWith('review') ? 'approve' : action),
      entryId: fixtureId('evaluation-approvals'),
    };
  // Approving an application also closes its review. Dismiss a separate
  // suggestion before its applicant withdraws the application.
  paths['POST /api/approvals/{approvalId}/reviews/{entryId}/decide'] = {
    approvalId: scenarioId('withdraw'),
    entryId: fixtureId('review-dismiss'),
    decision: 'dismiss',
  };
  for (const entity of QUALITY_ENTITIES) {
    const param = objectNames[entity].param;
    const spare = state.spares?.[rep]?.[entity];
    if (spare) paths[`DELETE /api/${entity}/{${param}}`] = { [param]: spare };
  }

  for (const { table, row, marker } of [
    ...relatedRows(state, extras),
    ...scanRecords(state),
  ]) {
    const { id } = row;
    (entities[table] ??= []).push({ id, ...relationships(row) });
    function protect(
      read: string[],
      write: string[],
      readBack: string,
      boundary: 'record-action' | 'personal' = 'personal',
      on?: string[],
    ) {
      protectedRecords.push({
        entity: table,
        id,
        markers: [marker],
        read,
        write,
        readBack,
        boundary,
        ...(on ? { on } : {}),
      });
    }
    switch (table) {
      case 'crmHistory':
        if (row.action === 'comment')
          protect(readers, repOnly, `/api/leads/${lead}/history`);
        else
          protect(
            row.entity === 'tasks'
              ? repOnly
              : row.entity === 'approvals'
                ? ['manager']
                : readers,
            row.entity === 'approvals'
              ? ['manager']
              : row.entity === 'tasks'
                ? repOnly
                : editorsOf(rep, 'leads'),
            `/api/${String(row.entity)}/${String(row.recordId)}/history`,
            'record-action',
          );
        break;
      case 'crmSignals':
        protect(
          readers,
          editorsOf(rep, 'companies'),
          `/api/companies/${company}/signals`,
          'record-action',
        );
        break;
      case 'notificationInAppItems':
        protect(['manager'], ['manager'], '/api/notificationInApp/messages');
        break;
      case 'notificationDeliveries':
        protect(
          admin,
          row.status === 'failed' ? admin : [],
          `/api/notifications/deliveries/${id}`,
          'record-action',
        );
        break;
      case 'agConversations': {
        const owner =
          row.userId === state.identities[rep]
            ? repOnly
            : ['otherRepresentative'];
        protect(owner, owner, `/api/agents/conversations/${id}`);
        break;
      }
      case 'mailAccounts':
        protect(repOnly, repOnly, '/api/mail/accounts');
        // Personal mail stays private. Team mail and Mail settings expose
        // account details through their own administrator permissions.
        protect(admin, [], '/api/mail/management/accounts', 'record-action', [
          'GET /api/mail/management/*',
          'GET /api/mail/settings/accounts*',
          'GET /api/mail/settings/submissions',
          'GET /api/mail/settings/syncRuns',
        ]);
        break;
      case 'mailMessages':
        protect(
          repOnly,
          repOnly,
          `/api/mail/accounts/${values.accountId}/messages/${id}`,
        );
        protect(
          admin,
          [],
          `/api/mail/management/accounts/${values.accountId}/messages/${id}`,
          'record-action',
          ['GET /api/mail/management/*'],
        );
        break;
      case 'apikey': {
        if (
          row.referenceId === state.identities[rep] ||
          row.referenceId === state.identities.member
        ) {
          const owner =
            row.referenceId === state.identities[rep] ? repOnly : ['member'];
          protect(owner, owner, '/api/apiKeys');
          protect(admin, admin, '/api/apiKeys/members', 'record-action', [
            '/api/apiKeys/members*',
          ]);
        } else {
          protect(admin, admin, '/api/systemApiKeys', 'record-action');
        }
        break;
      }
      case 'crmFiles':
        protect(repOnly, [], `/api/attachments/${id}/content`);
        break;
      case 'agChatAttachments':
        protect(repOnly, repOnly, `/api/agents/chatAttachments/${id}/content`);
        break;
      case 'crmPlans':
        protect(repOnly, repOnly, `/api/plans/${id}`);
        break;
      case 'mailLabels':
        protect(repOnly, repOnly, '/api/mail/labels');
        break;
      case 'mailTemplates':
        protect(repOnly, repOnly, '/api/mail/templates');
        break;
      case 'mailSyncRuns':
        protect(repOnly, [], `/api/mail/syncRuns/${id}`);
        protect(admin, [], '/api/mail/settings/syncRuns', 'record-action', [
          'GET /api/mail/settings/syncRuns',
        ]);
        break;
      case 'crmWaNumbers':
        protect(readers, [], '/api/whatsapp/numbers', 'record-action');
        break;
      case 'crmWaConversations':
        // Linking edits the original contact and the destination lead, both
        // owned by the representative in this scan.
        protect(
          readers,
          editorsOf(rep, 'contacts'),
          `/api/whatsapp/conversations/${id}`,
          'record-action',
          ['POST /api/whatsapp/conversations/{conversationId}/link'],
        );
        protect(
          readers,
          readers,
          `/api/whatsapp/conversations/${id}`,
          'record-action',
        );
        protect(
          readers,
          admin,
          `/api/whatsapp/conversations/${id}`,
          'record-action',
          ['DELETE /api/whatsapp/conversations/{conversationId}'],
        );
        break;
    }
  }
}
