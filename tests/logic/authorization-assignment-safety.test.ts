// @vitest-environment node

import { randomUUID } from 'node:crypto';
import { expect } from 'vitest';
import { authorizationToken } from '@nocobase/app-plugin-authorization';
import { PermissionSetSubjectNotAllowedError } from '@nocobase/authorization/permission-sets';
import {
  DEFAULT_ADMIN_CREDENTIALS,
  signIn,
} from '@nocobase/app-plugin-authentication/testing';
import { createStandaloneAppTest } from '../helpers/standalone-app.js';

const test = createStandaloneAppTest({
  config: { users: { initialAdmin: DEFAULT_ADMIN_CREDENTIALS } },
});

test('initialization does not silently grant business roles to every signed-in user', async ({
  connection,
}) => {
  const globalAssignments = await connection.query
    .selectFrom('authorizationPermissionSetAssignments')
    .select(['subjectType', 'subjectId', 'permissionSetKey'])
    .where('subjectId', '=', '*')
    .execute();
  expect(
    globalAssignments,
    'Global role assignments must be explicitly requested and editable in administration. Use per-user role assignments by default; do not remove this guard to make a feature accessible.',
  ).toEqual([]);
  const member = await connection.query
    .selectFrom('authorizationPermissionSets')
    .select(['grants'])
    .where('key', '=', 'member')
    .executeTakeFirstOrThrow();
  let grants: unknown = member.grants;
  // Database JSON codecs may preserve the serialized seed value as a string.
  while (typeof grants === 'string') grants = JSON.parse(grants) as unknown;
  expect(
    grants,
    'The inherited platform member role must not conceal application business grants. Assign a separate business role to explicit users.',
  ).toEqual([]);
});

test('shows editable Member defaults and keeps an explicitly roleless person without CRM access', async ({
  testApp,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const send = (path: string, method: string, body: unknown) =>
    admin.fetch(path, {
      method,
      headers: {
        'content-type': 'application/json',
        Origin: 'http://localhost',
        // Each user write is one operation (template 1.0.0-beta.84).
        'Idempotency-Key': `${Date.now()}.${randomUUID()}`,
      },
      body: JSON.stringify(body),
    });
  const options = await admin.fetch('/users/options').then((r) => r.json());
  expect(
    options.data.roleScopes.find(
      (scope: { key: string }) => scope.key === 'app',
    ),
  ).toMatchObject({ defaultValue: ['member'] });
  const credentials = {
    email: 'member-test@example.test',
    password: 'member-test-password',
  };
  const created = await send('/users', 'POST', {
    name: 'Member test',
    ...credentials,
  });
  expect(created.status).toBe(201);
  const user = (await created.json()).data;
  expect(user.roleScopes.app).toEqual(['member']);
  const empty = await send('/users', 'POST', {
    name: 'Empty roles',
    email: 'empty-roles@example.test',
    password: credentials.password,
    roleScopes: { app: [] },
  });
  expect(empty.status).toBe(201);
  expect((await empty.json()).data.roleScopes.app).toEqual([]);
  expect(
    (await send(`/users/${user.id}`, 'PATCH', { roleScopes: { app: [] } }))
      .status,
  ).toBe(200);
  const edited = await send(`/users/${user.id}`, 'PATCH', {
    name: 'Still roleless',
  });
  expect(edited.status).toBe(200);
  expect((await edited.json()).data.roleScopes.app).toEqual([]);
  const person = await signIn(testApp, credentials);
  expect((await person.fetch('/auth/get-session')).status).toBe(200);
  expect((await person.fetch('/leads')).status).toBe(403);
  expect((await person.fetch('/users')).status).toBe(403);
});

test('rejects wildcard assignments of the user-only member and root roles', async ({
  app,
}) => {
  const sets = app.container.resolve(authorizationToken).permissionSets;
  const subject = { type: 'authenticated', id: '*' };
  for (const permissionSet of ['member', 'root']) {
    await expect(
      sets.assign({ permissionSet, subject }),
    ).rejects.toBeInstanceOf(PermissionSetSubjectNotAllowedError);
    expect(await sets.listAssignments(permissionSet)).not.toContainEqual(
      expect.objectContaining({ subject }),
    );
  }
});
