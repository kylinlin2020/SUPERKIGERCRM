import { randomUUID } from 'node:crypto';
import { expect, vi } from 'vitest';
import {
  agentsToken,
  ONLINE_AGENT_CREDENTIAL,
} from '@nocobase/app-plugin-agents/server/tokens';
import { ApiKeyService } from '@nocobase/app-plugin-api-keys/server';
import { authenticationToken } from '@nocobase/app-plugin-authentication';
import {
  DEFAULT_ADMIN_CREDENTIALS,
  signIn,
} from '@nocobase/app-plugin-authentication/testing';
import { demoServices } from '../../server/routes/demo-services.js';
import { createStandaloneAppTest } from '../helpers/standalone-app.js';

const test = createStandaloneAppTest({
  config: {
    secrets: { keys: [{ version: 1, key: 'a'.repeat(64) }] },
    users: { initialAdmin: DEFAULT_ADMIN_CREDENTIALS },
  },
});

const path = '/agents/conversations';
const at = '2026-10-20T09:00:00.000Z';
const news = {
  role: 'user',
  text: '  <crm-news>Update</crm-news>',
  at,
} as const;

async function previews(response: Response) {
  expect(response.status).toBe(200);
  const { data } = (await response.json()) as {
    data: { id: string; preview: unknown }[];
  };
  return data.map(({ id, preview }) => ({ id, preview }));
}

test('the conversation list requires authentication', async ({ request }) => {
  expect((await request(path)).status).toBe(401);
});

test('previews use the latest public text in the last five messages', async ({
  app,
  testApp,
  connection,
}) => {
  const owner = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const chats = demoServices(app).demoChats!;
  const answer = await chats.create(owner.user.id, {
    title: 'Preview answer',
    messages: [
      { role: 'user', text: 'What next?', at },
      { role: 'assistant', text: 'Send a quote.', at },
      news,
      news,
      news,
      news,
    ],
  });
  expect.assert(answer);
  const toolCalls = [{ name: 'crm', input: 'private tool arguments' }];
  await connection.query
    .updateTable('agConversationMessages')
    .set({
      content: JSON.stringify({
        type: 'text',
        content: 'Send a quote.',
        toolCalls,
      }),
      toolCalls: JSON.stringify(toolCalls),
    })
    .where('conversationId', '=', answer)
    .where('seq', '=', 2)
    .execute();
  await connection.query
    .updateTable('agConversationMessages')
    .set({ role: 'system', searchText: 'Internal notice' })
    .where('conversationId', '=', answer)
    .where('seq', '=', 6)
    .execute();
  const question = await chats.create(owner.user.id, {
    title: 'Preview question',
    messages: [
      { role: 'assistant', text: 'Earlier reply', at },
      { role: 'user', text: 'x'.repeat(512) + 'overflow', at },
    ],
  });
  const stale = await chats.create(owner.user.id, {
    title: 'Preview outside the window',
    messages: [
      { role: 'user', text: 'Too old', at },
      news,
      news,
      news,
      news,
      news,
    ],
  });
  const rows = await previews(await owner.fetch(path + '?q=Preview'));
  expect(rows).toEqual(
    expect.arrayContaining([
      { id: answer, preview: { role: 'assistant', text: 'Send a quote.' } },
      { id: question, preview: { role: 'user', text: 'x'.repeat(512) } },
      { id: stale, preview: null },
    ]),
  );
});

test('the list excludes other owners and the preview query also protects shared rows', async ({
  app,
  testApp,
}) => {
  const owner = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const { demoAccounts, demoChats } = demoServices(app);
  const credentials = { username: 'reader', password: randomUUID() };
  const reader = await demoAccounts.create({
    ...credentials,
    name: 'Reader',
    email: 'reader@example.test',
    role: 'member',
  });
  const session = await signIn(testApp, credentials);
  const id = await demoChats!.create(owner.user.id, {
    title: 'Shared notes',
    messages: [{ role: 'user', text: 'Owner only', at }],
  });
  expect.assert(id);
  const own = await demoChats!.create(reader.id, {
    title: 'My notes',
    messages: [{ role: 'user', text: 'My question', at }],
  });
  const conversations = app.container.resolve(agentsToken).conversations;
  const mine = { id: own, preview: { role: 'user', text: 'My question' } };
  expect(await previews(await session.fetch(path))).toEqual([mine]);

  await conversations.shares.grant(owner.user.id, id, reader.id);
  expect(await previews(await session.fetch(path))).toEqual([mine]);

  // The plugin already filters by owner. Include a real shared snapshot
  // once to exercise the independent owner check in the preview query.
  const shared = await conversations.get(reader.id, id);
  expect(shared.lastSeq).toBe(1);
  const page = await conversations.list(reader.id, {});
  const list = vi.spyOn(conversations, 'list').mockResolvedValueOnce({
    ...page,
    items: [...page.items, shared],
  });
  try {
    const mixed = await previews(await session.fetch(path));
    expect(mixed).toEqual([mine, { id, preview: null }]);
  } finally {
    list.mockRestore();
  }
});

test('an API key and an OnlineAgent run token list the same conversation without a preview', async ({
  app,
  testApp,
  request,
}) => {
  const owner = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const userId = owner.user.id;
  const id = await demoServices(app).demoChats!.create(userId, {
    title: 'Credentials',
    messages: [{ role: 'assistant', text: 'Private answer', at }],
  });
  const url = path + '?q=Credentials';
  expect(await previews(await owner.fetch(url))).toEqual([
    { id, preview: { role: 'assistant', text: 'Private answer' } },
  ]);
  const auth = app.container.resolve(authenticationToken);
  const { secret } = await new ApiKeyService(auth, 'default').create({
    userId,
    name: 'Conversation list',
  });
  // Supply the execution identity without starting a model or a runner.
  const runToken = randomUUID();
  const release = auth.addCredentialResolver(async (headers) =>
    headers.get('x-nocobase-run-token') === runToken
      ? {
          type: ONLINE_AGENT_CREDENTIAL,
          id: 'execution',
          userId,
          scheme: 'runToken',
        }
      : undefined,
  );
  try {
    for (const headers of [
      { 'x-api-key': secret },
      { 'x-nocobase-run-token': runToken },
    ]) {
      const response = await request(url, { headers });
      expect(await previews(response)).toEqual([{ id, preview: null }]);
    }
  } finally {
    release();
  }
});
