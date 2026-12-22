import { createHash, randomBytes } from 'node:crypto';
import { encodeKeyPermissions } from '@nocobase/app-plugin-api-keys/shared/scopes';
import { selection } from '@nocobase/authorization/core';
import { defineDefaultAccessRule } from '@nocobase/authorization/default-access';
import {
  crmEntityResources,
  RECORDS_SCOPE,
} from '../../providers/crm/resources.js';
import {
  address,
  admin,
  at,
  dates,
  id,
  timestamp,
  type Series,
} from './fixtures.js';
import { chats, threads } from './volumes.js';

export const defaultAccessKey = 'perf-default-leads';
export const serviceId = id('service');
export const systemRole = 'system-key-' + serviceId;
const accountId = id('mailbox');
const mailbox = 'inbox@example.test';
const messages = threads * 5;
const sender = (i: number) => address(i % threads);
const number = (i: number) => id('number', i % 2);

export function communications(): Series[] {
  return [
    // A disconnected mailbox has no credentials or outbound work. Keep the
    // folder and participant indexes used by the mailbox and record tabs.
    {
      table: 'mailAccounts',
      count: 1,
      row: () => ({
        id: accountId,
        userId: admin,
        providerType: 'imap',
        providerName: 'imap',
        address: mailbox,
        displayName: 'Performance inbox',
        credentialReference: '',
        scopes: [],
        status: 'revoked',
        ...dates,
      }),
    },
    {
      table: 'mailIdentities',
      count: 1,
      row: () => ({
        id: id('sender'),
        accountId,
        address: mailbox,
        primaryForAccountId: accountId,
        canSend: false,
      }),
    },
    {
      table: 'mailFolders',
      count: 1,
      row: () => ({
        id: id('inbox'),
        accountId,
        providerFolderId: 'INBOX',
        type: 'inbox',
        kind: 'folder',
        name: 'Inbox',
      }),
    },
    {
      table: 'mailMessages',
      count: messages,
      row: (i) => {
        const receivedAt = at(4 - Math.floor(i / threads));
        return {
          id: id('mail', i),
          accountId,
          providerMessageId: id('provider', i),
          providerConversationId: id('thread', i % threads),
          sender: { address: sender(i) },
          senderSearch: sender(i),
          recipients: { to: [{ address: mailbox }], cc: [], bcc: [] },
          recipientsSearch: mailbox,
          replyTo: [],
          references: [],
          subject: 'Proposal ' + (i % threads),
          text: 'Request for pricing ' + i,
          sortAt: receivedAt,
          receivedAt,
          contentStatus: 'complete',
          attachments: [],
          ...dates,
        };
      },
    },
    {
      table: 'mailMessageFolders',
      count: messages,
      row: (i) => ({
        messageId: id('mail', i),
        accountId,
        providerFolderId: 'INBOX',
      }),
    },
    {
      table: 'mailMessageParticipants',
      count: 2 * messages,
      row: (i) => ({
        messageId: id('mail', i % messages),
        accountId,
        role: i < messages ? 'from' : 'to',
        address: i < messages ? sender(i) : mailbox,
        domain: 'example.test',
      }),
    },
    {
      table: 'crmWaNumbers',
      count: 2,
      row: (i) => ({
        id: number(i),
        phoneNumberId: id('number-ref', i),
        displayName: 'Sales ' + i,
        mode: 'demo',
        status: 'CONNECTED',
        ...dates,
      }),
    },
    {
      table: 'crmWaContacts',
      count: threads,
      row: (i) => ({
        id: id('wa-contact', i),
        contactId: id('contacts', i),
        profileName: 'Customer ' + i,
        state: 'linked',
        marketingConsent: 'unknown',
        firstSeenAt: at(4),
        ...dates,
      }),
    },
    {
      table: 'crmWaConversations',
      count: threads,
      row: (i) => ({
        id: id('wa', i),
        numberId: number(i),
        waContactId: id('wa-contact', i),
        handlerId: admin,
        lastMessageAt: timestamp,
        lastInboundAt: timestamp,
        lastDirection: 'in',
        ...dates,
      }),
    },
    {
      table: 'crmWaMessages',
      count: messages,
      row: (i) => ({
        id: id('wa-msg', i),
        conversationId: id('wa', i % threads),
        numberId: number(i),
        waMessageId: id('wa-ref', i),
        direction: 'in',
        origin: 'customer',
        type: 'text',
        text: 'Quote request ' + i,
        occurredAt: at(4 - Math.floor(i / threads)),
        createdAt: timestamp,
      }),
    },
    {
      table: 'agConversations',
      count: chats,
      row: (i) => ({
        id: id('chat', i),
        userId: admin,
        title: 'Review proposal ' + i,
        titleSource: 'user',
        category: 'chat',
        source: 'panel',
        lastSeq: 4,
        lastMessageAt: timestamp,
        ...dates,
      }),
    },
    {
      table: 'agConversationMessages',
      count: chats * 4,
      row: (i) => {
        const text =
          i % 2 === 0 ? 'Summarize proposal ' + i : 'Proposal summary ' + i;
        return {
          id: id('chat-msg', i),
          conversationId: id('chat', Math.floor(i / 4)),
          seq: (i % 4) + 1,
          role: i % 2 === 0 ? 'user' : 'assistant',
          content: [{ type: 'text', text }],
          searchText: text,
          ...dates,
        };
      },
    },
  ];
}

export function settings(): Series[] {
  // Reference the same narrow scope the CRM already grants to sellers.
  const rule = defineDefaultAccessRule(
    defaultAccessKey,
    crmEntityResources.leads.reference(),
  )
    .scope('view', RECORDS_SCOPE, selection.recordAccess('recordsIOwn'))
    .build();
  const name = 'perf-proposals';
  const description = 'Review a sample proposal.';
  const content = `---\nname: ${name}\ndescription: ${description}\n---\nSummarize the proposal.\n`;
  return [
    {
      table: 'authorizationDefaultAccessRules',
      count: 1,
      row: () => ({
        id: defaultAccessKey,
        key: defaultAccessKey,
        resourceType: rule.resource.type,
        resourceId: rule.resource.id,
        actions: JSON.stringify(rule.actions),
        ...dates,
      }),
    },
    // Keep a stable skill URL independent of the installation-generated IDs
    // of the CRM's live skills. No model, runner or attachment is configured.
    {
      table: 'agSkills',
      count: 1,
      row: () => ({
        id: id('skill'),
        slug: name,
        name,
        description,
        currentVersion: 1,
        createdById: admin,
        ...dates,
      }),
    },
    {
      table: 'agSkillVersions',
      count: 1,
      row: () => ({
        id: id('version'),
        skillId: id('skill'),
        version: 1,
        name,
        description,
        content,
        manifest: [],
        contentHash: createHash('sha256')
          .update(JSON.stringify([content, []]))
          .digest('hex'),
        createdById: admin,
        createdAt: timestamp,
      }),
    },
    // No valid API secret exists. Both disabled keys have random, unissued
    // verifier values. The service account holds an empty permission set.
    {
      table: 'apikey',
      count: 2,
      row: (i) => ({
        id: id('key', i),
        name: i ? 'System fixture' : 'Personal fixture',
        configId: 'default',
        enabled: false,
        referenceId: i ? serviceId : admin,
        key: randomBytes(32).toString('base64url'),
        permissions: encodeKeyPermissions({ grants: [] }),
        ...dates,
      }),
    },
    {
      table: 'apiKeySystemKeys',
      count: 1,
      row: () => ({
        identityId: serviceId,
        keyId: id('key', 1),
        ownerId: admin,
        createdById: admin,
        ...dates,
      }),
    },
  ];
}
