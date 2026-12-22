import { randomUUID } from 'node:crypto';
import type { Application } from '@nocobase/app-server/application';
import { idGeneratorToken } from '@nocobase/app-server/id-generator';
import { agentsToken } from '@nocobase/app-plugin-agents/server/tokens';
import { mailServiceToken } from '@nocobase/app-plugin-mail/server';
import { inAppNotificationStoreToken } from '@nocobase/app-plugin-notification-in-app/server';
import { userManagementServiceToken } from '@nocobase/app-plugin-users/server/tokens';
import type {
  DemoAccountCreator,
  DemoChats,
  DemoInbox,
  DemoMailboxes,
} from '../providers/crm/demo.js';
import { crmToken } from '../providers/crm/index.js';
import {
  ASSISTANT_SCOPE,
  assistantActor,
} from '../providers/crm-agents/assistant.js';
import { jsonTextLike } from '../providers/crm/json-text.js';
import { jsonValue } from '../providers/crm/values.js';
import {
  namePlaceholderModel,
  placeholderModel,
} from '../providers/crm-agents/placeholder-model.js';
import {
  DEMO_MAIL_NAME,
  DEMO_MAIL_SECRET,
  DEMO_MAIL_TYPE,
} from '../providers/crm/demo-mail.js';
import { CrmError, toText } from '../providers/crm/schema.js';

// What the demo dataset's import and clearing do through other plugins: its
// accounts through the users plugin, its mailboxes through the Mail plugin,
// the importer's conversations through the Agents plugin, and the
// notifications about its records through the in-app notification plugin.
// The CRM's table for each kind a notification's route names; companies
// were accounts until 202610100001_crm_companies, ids unchanged.
const RECORD_TABLES: Record<string, string> = {
  leads: 'crmLeads',
  opportunities: 'crmOpportunities',
  companies: 'crmCompanies',
  accounts: 'crmCompanies',
  contacts: 'crmContacts',
  tasks: 'crmTasks',
  approvals: 'crmApprovals',
};

export function demoServices(app: Application): {
  demoAccounts: DemoAccountCreator;
  demoMailboxes: DemoMailboxes | undefined;
  demoChats: DemoChats | undefined;
  demoInbox: DemoInbox | undefined;
} {
  // The demo dataset's mailboxes, through the Mail plugin's service as the
  // user each belongs to (demo-mail.ts); none without the plugin.
  // A deployment that switched the demo provider off (enabled: false under
  // mail.providers) gets demo data without mail, as without the plugin.
  const demoProvider = app.config?.get<{
    providers?: Record<string, { enabled?: boolean }>;
  }>('mail')?.providers?.[DEMO_MAIL_NAME];
  const demoMailboxes: DemoMailboxes | undefined =
    app.container.has(mailServiceToken) && demoProvider?.enabled !== false
      ? {
          async connect(userId, mailbox) {
            const connect = () =>
              app.container.resolve(mailServiceToken).connectAccount(
                { actorId: userId },
                {
                  provider: { type: DEMO_MAIL_TYPE, name: DEMO_MAIL_NAME },
                  address: mailbox.address,
                  displayName: mailbox.name,
                  username: mailbox.address,
                  password: DEMO_MAIL_SECRET,
                  // Everything the import wrote: it is all from the last weeks.
                  initialSyncReceivedAfter: new Date(
                    Date.now() - 181 * 86_400_000,
                  ).toISOString(),
                },
              );
            // The plugin removes a mailbox in the background: an import
            // right after a removal waits for the old one to go, half a
            // minute at most.
            for (let attempt = 0; ; attempt += 1)
              try {
                return (await connect()).id;
              } catch (error) {
                const removing =
                  error instanceof Error && /remov/iu.test(error.message);
                if (!removing || attempt >= 15) throw error;
                await new Promise((resolve) => setTimeout(resolve, 2000));
              }
          },
          async remove(userId, accountId) {
            await app.container
              .resolve(mailServiceToken)
              .removeAccount({ actorId: userId }, accountId);
          },
        }
      : undefined;
  // The demo dataset creates its own accounts through the users plugin, so
  // they appear on the Users page like any account an administrator adds.
  const demoAccounts: DemoAccountCreator = {
    async create(input) {
      if (!app.container.has(userManagementServiceToken))
        throw new CrmError('demoAccounts', 500);
      try {
        const created = await app.container
          .resolve(userManagementServiceToken)
          .create({
            name: input.name,
            username: input.username,
            email: input.email,
            password: input.password,
            // The CRM's role scope is a multiple selection: the plugin
            // refuses a single value even for one role.
            roleScopes: { app: [input.role] },
          });
        return { id: created.id };
      } catch (error) {
        // The users plugin explains its refusal (a password rule, a taken
        // email); the notice shows that text under the CRM's own message.
        throw new CrmError(
          'demoAccounts',
          500,
          undefined,
          error instanceof Error ? error.message : undefined,
        );
      }
    },
    async resetPassword(id, password) {
      if (!app.container.has(userManagementServiceToken))
        throw new CrmError('demoAccounts', 500);
      try {
        await app.container
          .resolve(userManagementServiceToken)
          .resetPassword(id, password);
      } catch (error) {
        throw new CrmError(
          'demoAccounts',
          500,
          undefined,
          error instanceof Error ? error.message : toText(error),
        );
      }
    },
    async enable(id) {
      if (!app.container.has(userManagementServiceToken))
        throw new CrmError('demoAccounts', 500);
      try {
        await app.container.resolve(userManagementServiceToken).enable(id);
      } catch (error) {
        throw new CrmError(
          'demoAccounts',
          500,
          undefined,
          error instanceof Error ? error.message : toText(error),
        );
      }
    },
    async rename(id, name) {
      if (!app.container.has(userManagementServiceToken))
        throw new CrmError('demoAccounts', 500);
      try {
        await app.container
          .resolve(userManagementServiceToken)
          .update(id, { name });
      } catch (error) {
        throw new CrmError(
          'demoAccounts',
          500,
          undefined,
          error instanceof Error ? error.message : toText(error),
        );
      }
    },
  };
  // The importer's finished conversations with the CRM's assistant
  // (crm-agents/assistant.ts): the plugin makes the conversation, a native
  // chat of the assistant's scope, and the messages are written into its
  // table as its store writes them, since a conversation can only grow by
  // the model answering and the demo runs no model.
  // @temporary(nocobase-official): until the plugin can import a finished
  // conversation. None without the plugin.
  const demoChats: DemoChats | undefined = app.container.has(agentsToken)
    ? {
        async create(userId, chat) {
          const service = app.container.resolve(crmToken);
          const query = service.database.query();
          const online = app.container.resolve(agentsToken).onlineAgent;
          const actor = assistantActor(service, userId);
          const first = chat.messages[0]?.at ?? new Date().toISOString();
          const last = chat.messages.at(-1)?.at ?? first;
          let conversationId: string;
          try {
            conversationId = (
              await online.realtime(actor, {
                scope: [ASSISTANT_SCOPE],
                title: chat.title,
                source: 'crm',
              })
            ).sessionId;
          } catch (error) {
            // The plugin opens a conversation only with a chat model to
            // answer in it, so a deployment without a model service would
            // import none: the row is written as the plugin writes it, with
            // the assistant's configuration, under the placeholder model.
            const placeholder = placeholderModel(app);
            if (!placeholder || !app.container.has(idGeneratorToken))
              throw error;
            conversationId = app.container
              .resolve(idGeneratorToken)
              .generateString();
            const config = await online.configurator.resolve(actor, {
              scope: [ASSISTANT_SCOPE],
            });
            await query
              .insertInto('agConversations')
              .values({
                id: conversationId,
                userId,
                agentId: '0',
                mode: 'online',
                ...placeholder,
                fallbackFromAgentId: null,
                title: chat.title,
                titleSource: 'user',
                category: 'chat',
                showInChatList: true,
                source: 'crm',
                read: true,
                thread: 0,
                lastSeq: 0,
                syncRunId: null,
                syncSeq: 0,
                lastMessageAt: last,
                archivedAt: null,
                lockedAt: null,
                createdAt: first,
                updatedAt: last,
                metadata: JSON.stringify({
                  onlineAgent: {
                    version: 1,
                    kind: 'realtime',
                    config,
                    call: null,
                  },
                }),
              })
              .execute();
          }
          for (const [index, message] of chat.messages.entries()) {
            const id = randomUUID();
            // The first question carries the record it was asked from,
            // resolved as the plugin stores a page context.
            const context =
              index === 0 && chat.context
                ? {
                    route: chat.context.path,
                    items: [
                      {
                        kind: chat.context.kind,
                        id: chat.context.id,
                        title: chat.context.title,
                        key: null,
                        url: `${toText(app.publicBasePath)}${chat.context.path}`,
                      },
                    ],
                    dropped: 0,
                  }
                : null;
            const original = {
              id,
              role: message.role,
              metadata: {
                conversationId,
                createdAt: message.at,
                revision: 1,
                seq: index + 1,
                ...(context ? { context } : {}),
              },
              parts: [
                message.role === 'assistant'
                  ? { type: 'text', text: message.text, state: 'done' }
                  : { type: 'text', text: message.text },
              ],
            };
            await query
              .insertInto('agConversationMessages')
              .values({
                id,
                conversationId,
                seq: index + 1,
                role: message.role,
                content: JSON.stringify({
                  type: 'text',
                  content: message.text,
                  original,
                }),
                searchText: message.text,
                toolCalls: null,
                attachments: null,
                workContext: context ? JSON.stringify(context) : null,
                metadata: JSON.stringify({}),
                runId: null,
                runEventSeq: null,
                createdAt: message.at,
                updatedAt: message.at,
              })
              .execute();
          }
          await query
            .updateTable('agConversations')
            .set({
              lastSeq: chat.messages.length,
              lastMessageAt: last,
              createdAt: first,
              updatedAt: last,
            })
            .where('id', '=', conversationId)
            .execute();
          // Without a model service the conversation names none, which the
          // plugin will not read (placeholder-model.ts).
          await namePlaceholderModel(app, query, [conversationId]);
          return conversationId;
        },
        async remove(ids) {
          if (!ids.length) return;
          const query = app.container.resolve(crmToken).database.query();
          await query
            .deleteFrom('agConversationMessages')
            .where('conversationId', 'in', [...ids])
            .execute();
          await query
            .deleteFrom('agConversations')
            .where('id', 'in', [...ids])
            .execute();
        },
      }
    : undefined;
  // Everyone's in-app notifications whose route target names a CRM record
  // that no longer exists: the demo's, once its records are deleted, and any
  // left by an earlier removal or a deleted record, which would only open a
  // record that is gone. Found by reading the plugin's items and the CRM's
  // tables, deleted through its store, as a person deleting one from their
  // inbox would.
  const demoInbox: DemoInbox | undefined = app.container.has(
    inAppNotificationStoreToken,
  )
    ? {
        async removeOrphans() {
          const store = app.container.resolve(inAppNotificationStoreToken);
          const database = app.container.resolve(crmToken).database;
          const query = database.query();
          const items = await query
            .selectFrom('notificationInAppItems')
            .select(['id', 'userId', 'target'])
            // A record's page, /<entity>/<id>, or under /crm as a notice
            // sent before 2026-10-19 names it.
            .where(
              await jsonTextLike(
                database.connection(),
                'notificationInAppItems',
                'target',
                Object.keys(RECORD_TABLES).map((entity) => `%/${entity}/%`),
              ),
            )
            .execute();
          const byTable = new Map<string, Set<string>>();
          const targets = items.flatMap((item) => {
            const target = (jsonValue(item.target) ?? {}) as {
              path?: unknown;
            };
            const match = /^(?:\/crm)?\/([a-z]+)\/([^/?#]+)/.exec(
              toText(target.path),
            );
            const table = match ? RECORD_TABLES[match[1] ?? ''] : undefined;
            if (!match || !table) return [];
            const id = match[2] ?? '';
            byTable.set(table, (byTable.get(table) ?? new Set()).add(id));
            return [{ item, table, id }];
          });
          const present = new Set<string>();
          for (const [table, ids] of byTable)
            for (let at = 0; at < ids.size; at += 500) {
              const rows = await query
                .selectFrom(table)
                .select('id')
                .where('id', 'in', [...ids].slice(at, at + 500))
                .execute();
              for (const row of rows) present.add(`${table}:${toText(row.id)}`);
            }
          for (const { item, table, id } of targets)
            if (!present.has(`${table}:${id}`))
              await store.update({
                id: toText(item.id),
                userId: toText(item.userId),
                action: 'delete',
              });
        },
        // The plugin delivers a notification in the background, so each is
        // waited for (a minute at most) by its notification's idempotency
        // key (CrmProvider's deliver: `crm:` and the message's key), then
        // its in-app item dated when it happened, read then or not, and its
        // send dated alike, as its delivery log shows it. The store has no
        // way to date an item, so these are written to the plugin's tables:
        // timestamps alone, nothing it reads to deliver.
        async backdate(entries) {
          if (!entries.length) return;
          const query = app.container.resolve(crmToken).database.query();
          const byKey = new Map(
            entries.map((entry) => [`crm:${entry.key}`, entry]),
          );
          const keys = [...byKey.keys()];
          const delivered = new Map<
            string,
            { item: string; notification: string }
          >();
          const deadline = Date.now() + 60000;
          while (delivered.size < keys.length && Date.now() < deadline) {
            const waiting = keys.filter((key) => !delivered.has(key));
            for (let at = 0; at < waiting.length; at += 400) {
              const rows = await query
                .selectFrom('notificationDispatches')
                .innerJoin(
                  'notificationInAppItems',
                  'notificationInAppItems.notificationId',
                  'notificationDispatches.id',
                )
                .select([
                  'notificationDispatches.idempotencyKey as key',
                  'notificationDispatches.id as notification',
                  'notificationInAppItems.id as item',
                ])
                .where(
                  'notificationDispatches.idempotencyKey',
                  'in',
                  waiting.slice(at, at + 400),
                )
                .execute();
              for (const row of rows)
                delivered.set(toText(row.key), {
                  item: toText(row.item),
                  notification: toText(row.notification),
                });
            }
            if (delivered.size < keys.length)
              await new Promise((resolve) => setTimeout(resolve, 250));
          }
          for (const [key, { item, notification }] of delivered) {
            const entry = byKey.get(key);
            if (!entry) continue;
            const when = new Date(entry.at);
            const readAt = entry.readAt ? new Date(entry.readAt) : null;
            await query
              .updateTable('notificationInAppItems')
              .set({ createdAt: when, updatedAt: readAt ?? when, readAt })
              .where('id', '=', item)
              .execute();
            await query
              .updateTable('notificationDispatches')
              .set({ createdAt: when, updatedAt: when })
              .where('id', '=', notification)
              .execute();
            await query
              .updateTable('notificationDeliveries')
              .set({ createdAt: when, updatedAt: when })
              .where('notificationId', '=', notification)
              .execute();
          }
        },
      }
    : undefined;
  return { demoAccounts, demoMailboxes, demoChats, demoInbox };
}
