import type { Row } from '@nocobase/db';
import { EVALUATION } from '../../providers/crm/ai-entries.js';
import {
  fixtureId,
  qualityMarker,
  timestamp,
  type Fixture,
} from './fixtures.js';
import type { QualityState } from './seed.js';

export interface Related {
  table: string;
  row: Row & { id: string };
  marker: string;
}

const dates = { createdAt: timestamp, updatedAt: timestamp };
const json = JSON.stringify;
const label = (key: string) => qualityMarker(key, 'representative');

export const reviewResult = {
  recommendation: 'approve',
  asked: 'Discount',
  reasons: [],
  together: null,
  precedents: 'None',
  risks: [],
  missing: [],
  conditions: null,
  comment: 'Within limits',
};

export function relatedRows(state: QualityState, extras: Fixture[]): Related[] {
  const main = state.records.representative;
  const rep = state.identities.representative;
  const manager = state.identities.manager;
  const approval = extras.find((r) => r.kind === 'approve')!.row.id;
  const rows: Related[] = [];
  function add(table: string, key: string, fields: Row) {
    const id = fixtureId(key);
    rows.push({
      table,
      row: { id, ...fields },
      marker: key === 'delivery-accepted' ? id : label(key),
    });
    return id;
  }
  add('crmHistory', 'comment', {
    entity: 'leads',
    recordId: main.leads,
    actorId: rep,
    action: 'comment',
    changes: json({ text: label('comment') }),
    createdAt: timestamp,
  });
  add('crmSignals', 'signal', {
    companyId: main.companies,
    type: 'funding',
    title: label('signal'),
    occurredOn: timestamp.slice(0, 10),
    sources: [],
    eventKey: label('signal'),
    status: 'new',
    ...dates,
  });

  // Completed model results. Only a human decision is pending.
  const results = {
    leads: {
      enrich: [
        { field: 'jobTitle', value: 'Director', source: 'Quality note' },
      ],
      recommendation: 'follow',
      grade: 'B',
      reasons: [],
      edition: null,
      invalidReason: null,
      nextStep: null,
      questions: [],
    },
    opportunities: {
      enrich: [
        { field: 'industry', value: 'technology', source: 'Quality note' },
      ],
      recommendation: 'continue',
      confidence: 'medium',
      stage: null,
      reasons: [],
      risks: [],
      nextStep: null,
      prep: [],
      questions: [],
      email: null,
      updates: [],
      pauseReason: null,
      resumeInDays: null,
      lostReason: null,
      revisitInDays: null,
      changes: [],
    },
    tasks: {
      brief: 'Confirm terms',
      people: [],
      company: null,
      questions: [],
      bring: [],
      risks: [],
      agenda: [],
    },
    approvals: reviewResult,
  };
  for (const entity of Object.keys(results) as (keyof typeof results)[]) {
    const key = 'evaluation-' + entity;
    add('crmHistory', key, {
      entity,
      recordId: entity === 'approvals' ? approval : main[entity],
      actorId: entity === 'approvals' ? manager : rep,
      action: 'ai',
      source: 'ai',
      aiStatus: 'pending',
      createdAt: timestamp,
      changes: '{}',
      ai: json({
        kind: EVALUATION,
        startedAt: timestamp,
        result: { ...results[entity], summary: label(key) },
      }),
    });
  }

  // Persist terminal in-app outcomes. There is no pending dispatch, retry
  // date, SMTP recipient or job, even on a host with a mailer configured.
  for (const status of ['accepted', 'failed']) {
    const key = 'delivery-' + status;
    const kind = 'crm.approval-pending';
    const sourceType = 'crm.approvals';
    const notificationId = add('notificationDispatches', 'dispatch-' + status, {
      kind,
      sourceType,
      sourceReferenceId: approval,
      ...dates,
    });
    const target = { type: 'route', path: '/approvals/' + approval };
    const body = label(key);
    const deliveryId = add('notificationDeliveries', key, {
      notificationId,
      channelType: 'in-app',
      channelName: 'in-app',
      providerType: 'in-app',
      recipientSnapshot: { userId: manager },
      messageSnapshot: { body, target },
      attemptCount: 1,
      status,
      lastError:
        status === 'failed'
          ? {
              category: 'permanent',
              code: 'QUALITY_FAILURE',
              message: body,
            }
          : null,
      ...dates,
    });
    add('notificationDeliveryAttempts', 'attempt-' + status, {
      deliveryId,
      sequence: 1,
      providerType: 'in-app',
      status,
      startedAt: timestamp,
      finishedAt: timestamp,
      errorMessage: status === 'failed' ? body : null,
    });
    if (status === 'accepted')
      add('notificationInAppItems', 'notice', {
        notificationId,
        deliveryId,
        userId: manager,
        kind,
        sourceType,
        sourceId: approval,
        target,
        title: label('notice'),
        body,
        ...dates,
      });
  }

  for (const owner of ['representative', 'otherRepresentative']) {
    const key = 'conversation-' + owner;
    const conversationId = add('agConversations', key, {
      userId: state.identities[owner],
      title: label(key),
      titleSource: 'user',
      category: 'chat',
      source: 'panel',
      lastSeq: 1,
      lastMessageAt: timestamp,
      ...dates,
    });
    const text = label('message-' + owner);
    add('agConversationMessages', 'message-' + owner, {
      conversationId,
      seq: 1,
      role: 'user',
      content: [{ type: 'text', text }],
      searchText: text,
      ...dates,
    });
  }

  // A revoked mailbox with no stored credential and a simulated number
  // exercise the two inboxes without contacting either provider.
  const accountId = add('mailAccounts', 'mailbox', {
    userId: rep,
    providerType: 'imap',
    providerName: 'imap',
    address: 'quality@example.test',
    displayName: label('mailbox'),
    credentialReference: '',
    scopes: [],
    status: 'revoked',
    ...dates,
  });
  add('mailFolders', 'inbox', {
    accountId,
    providerFolderId: 'INBOX',
    type: 'inbox',
    kind: 'folder',
    name: label('inbox'),
  });
  add('mailMessages', 'mail', {
    accountId,
    providerMessageId: label('mail'),
    providerConversationId: fixtureId('thread'),
    recipients: [],
    replyTo: [],
    references: [],
    subject: label('mail'),
    text: label('mail'),
    sortAt: timestamp,
    receivedAt: timestamp,
    attachments: [],
    ...dates,
  });
  const numberId = add('crmWaNumbers', 'number', {
    phoneNumberId: label('number'),
    displayName: label('number'),
    mode: 'demo',
    status: 'CONNECTED',
    ...dates,
  });
  const waContactId = add('crmWaContacts', 'wa-contact', {
    contactId: main.contacts,
    profileName: label('wa-contact'),
    state: 'linked',
    marketingConsent: 'unknown',
    firstSeenAt: timestamp,
    ...dates,
  });
  const conversationId = add('crmWaConversations', 'wa-chat', {
    numberId,
    waContactId,
    handlerId: rep,
    lastMessageAt: timestamp,
    lastInboundAt: timestamp,
    lastDirection: 'in',
    ...dates,
  });
  add('crmWaMessages', 'wa-message', {
    conversationId,
    numberId,
    waMessageId: label('wa-message'),
    direction: 'in',
    origin: 'customer',
    type: 'text',
    text: label('wa-chat'),
    occurredAt: timestamp,
    createdAt: timestamp,
  });
  return rows;
}
