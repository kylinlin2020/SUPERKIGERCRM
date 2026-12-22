// @vitest-environment node
import { fileURLToPath } from 'node:url';
import { expect } from 'vitest';
import {
  DEFAULT_ADMIN_CREDENTIALS,
  signIn,
} from '@nocobase/app-plugin-authentication/testing';
import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import locales from '../../server/locales/index.js';
import { crmActor } from '../../server/providers/crm/authorization.js';
import { entityGrant } from '../../server/providers/crm/resources.js';
import { randomUUID } from 'node:crypto';
import { createStandaloneAppTest } from '../helpers/standalone-app.js';

const test = createStandaloneAppTest({
  config: {
    secrets: { keys: [{ version: 1, key: 'a'.repeat(64) }] },
    spa: {
      indexPath: fileURLToPath(new URL('../../index.html', import.meta.url)),
    },
    users: { initialAdmin: DEFAULT_ADMIN_CREDENTIALS },
  },
});

test('the workspace remembers the first language tag for the signed-in user', async ({
  testApp,
  connection,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const check = async (header: string | undefined, expected: string) => {
    const response = await admin.fetch('/workspace', {
      headers: header ? { 'Accept-Language': header } : {},
    });
    expect(response.status).toBe(200);
    const preference = await connection.query
      .selectFrom('crmUserPreferences')
      .select('locale')
      .where('id', '=', admin.user.id)
      .executeTakeFirstOrThrow();
    expect(preference.locale).toBe(expected);
  };
  for (const locale of Object.keys(locales)) await check(locale, locale);
  await check('zh-TW, zh-CN;q=0.8', 'zh-TW');
  await check(undefined, 'en-US');
  await check('fr-FR ;q=1, en-US;q=0.5', 'fr-FR');
  await check('it-IT, de-DE;q=0.8', 'en-US');
});

test('background CRM actors keep each served locale and fall back to English', ({
  app,
}) => {
  const authz = app.container.resolve(authorizationToken);
  const actor = (locale?: string | null) =>
    crmActor(authz, { id: 'owner', locale });
  for (const locale of Object.keys(locales))
    expect(actor(locale).locale).toBe(locale);
  expect(actor('it-IT').locale).toBe('en-US');
  expect(actor(null).locale).toBe('en-US');
  expect(actor().locale).toBe('en-US');
});

test('only API responses receive nosniff and JSON retains its media type', async ({
  testApp,
  request,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const checkJson = async (
    response: Response,
    path: string,
    status: number,
  ) => {
    expect({
      path,
      status: response.status,
      type: response.headers.get('content-type')?.split(';')[0],
      options: response.headers.get('x-content-type-options'),
    }).toEqual({ path, status, type: 'application/json', options: 'nosniff' });
    await response.json();
  };
  for (const path of [
    '/healthz',
    '/leads',
    '/auth/get-session',
    '/companies',
    '/agents/skills',
  ]) {
    await checkJson(await admin.fetch(path), path, 200);
  }
  await checkJson(await request('/leads'), '/leads', 401);
  await checkJson(await request('/unknown-route'), '/unknown-route', 404);

  const page = await testApp.fetch(
    new Request(`http://localhost${testApp.publicBasePath}/`),
  );
  expect(page.status).toBe(200);
  expect(page.headers.has('x-content-type-options')).toBe(false);
});

test('record form uploads accept an update grant alone and reject users without a write grant', async ({
  app,
  testApp,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const credentials = { email: 'editor@example.test', password: randomUUID() };
  const created = await admin.fetch('/users', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      origin: 'http://localhost',
      'Idempotency-Key': `${Date.now()}.${randomUUID()}`,
    },
    body: JSON.stringify({
      name: 'Editor',
      ...credentials,
      roleScopes: { app: [] },
    }),
  });
  expect(created.status).toBe(201);
  const editor = await signIn(testApp, credentials);
  const upload = (query = '') => {
    const body = new FormData();
    body.append('file', new File(['attachment'], 'note.txt'));
    return editor.fetch(`/attachments/upload?entity=leads${query}`, {
      method: 'POST',
      headers: { origin: 'http://localhost' },
      body,
    });
  };
  expect((await upload()).status).toBe(403);
  const sets = app.container.resolve(authorizationToken).permissionSets;
  const role = await sets.create({
    key: 'edit-only',
    grants: [entityGrant('leads', { edit: { records: 'recordsIOwn' } })],
  });
  await sets.assign({
    permissionSet: role.key,
    subject: { type: 'user', id: editor.user.id },
  });
  const result = await upload();
  expect(result.status).toBe(201);
  expect(await result.json()).toMatchObject({
    data: [{ filename: 'note.txt' }],
  });
  expect((await upload('&recordId=private')).status).toBe(403);
});

test('attachment downloads retain their filename, bytes and a single nosniff header', async ({
  testApp,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const body = new FormData();
  const bytes = new Uint8Array([0, 1, 127, 255]);
  body.append('file', new File([bytes], 'test file.bin'));
  const upload = await admin.fetch('/attachments/upload?entity=leads', {
    method: 'POST',
    headers: { origin: 'http://localhost' },
    body,
  });
  expect(upload.status).toBe(201);
  const { data } = await upload.json();
  const response = await admin.fetch(`/attachments/${data[0].id}/content`);
  expect(response.status).toBe(200);
  expect(response.headers.get('x-content-type-options')).toBe('nosniff');
  expect(response.headers.get('content-type')).toBe('application/octet-stream');
  expect(response.headers.get('content-disposition')).toBe(
    "attachment; filename*=UTF-8''test%20file.bin",
  );
  expect(new Uint8Array(await response.arrayBuffer())).toEqual(bytes);
});
