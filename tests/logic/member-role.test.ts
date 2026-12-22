// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { expect, onTestFinished } from 'vitest';
import {
  signIn,
  DEFAULT_ADMIN_CREDENTIALS,
} from '@nocobase/app-plugin-authentication/testing';
import { userManagementServiceToken } from '@nocobase/app-plugin-users/server/tokens';
import {
  authenticationToken,
  userAdministrationServiceToken,
} from '@nocobase/app-plugin-authentication';
import { authorizationToken } from '@nocobase/app-plugin-authorization';
import { PermissionSetSubjectNotAllowedError } from '@nocobase/authorization/permission-sets';
import { createStandaloneAppTest } from '../helpers/standalone-app.js';

const createOperationKey = () => `${Date.now()}.${randomUUID()}`;
const test = createStandaloneAppTest();
const json = (body: unknown, method = 'POST') => ({
  method,
  headers: {
    'content-type': 'application/json',
    origin: 'http://localhost',
    'Idempotency-Key': createOperationKey(),
  },
  body: JSON.stringify(body),
});

test('sales roles refuse audience assignments through both permission set operations', async ({
  app,
  connection,
}) => {
  const sets = app.container.resolve(authorizationToken).permissionSets;
  for (const permissionSet of [
    'crm-sales-representative',
    'crm-sales-manager',
  ]) {
    const before = await sets.listAssignments(permissionSet);
    for (const type of ['authenticated', 'everyone']) {
      const subject = { type, id: '*' };
      await expect(
        sets.assign({ permissionSet, subject }),
      ).rejects.toBeInstanceOf(PermissionSetSubjectNotAllowedError);
      await expect(
        connection.transaction((transaction) =>
          sets.withTransaction(transaction).replaceSubjectAssignments({
            subject,
            managedPermissionSets: [permissionSet],
            permissionSets: [permissionSet],
          }),
        ),
      ).rejects.toBeInstanceOf(PermissionSetSubjectNotAllowedError);
    }
    expect(await sets.listAssignments(permissionSet)).toEqual(before);
  }
});

test('only the selected user receives a sales role through the administration APIs', async ({
  testApp,
  app,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const sets = app.container.resolve(authorizationToken).permissionSets;
  const role = 'crm-sales-representative';
  const path = `/authorization/permissionSets/${role}/assignments`;
  const login = { email: 'sales@example.test', password: randomUUID() };
  const created = await admin.fetch(
    '/users',
    json({ ...login, name: 'Sales', roleScopes: { app: [] } }),
  );
  expect(created.status).toBe(201);
  const subject = { type: 'user', id: (await created.json()).data.id };
  const person = await signIn(testApp, login);
  const before = await sets.listAssignments(role);
  const wildcardUser = await admin.fetch(
    '/users/*/roleScopes/app',
    json({ value: [role] }, 'PUT'),
  );
  expect(wildcardUser.status).toBe(404);
  expect((await wildcardUser.json()).error.reason).toBe('USER_NOT_FOUND');
  for (const type of ['authenticated', 'everyone', 'user']) {
    const response = await admin.fetch(
      path,
      json({ subject: { type, id: '*' } }),
    );
    expect(response.status).toBe(400);
    expect((await response.json()).error).toMatchObject({
      reason:
        type === 'user'
          ? 'INVALID_AUTHORIZATION_INPUT'
          : 'PERMISSION_SET_SUBJECT_NOT_ALLOWED',
      message: expect.stringContaining(role),
    });
  }
  expect(await sets.listAssignments(role)).toEqual(before);
  expect((await person.fetch('/leads')).status).toBe(403);

  const assigned = await admin.fetch(path, json({ subject }));
  expect(assigned.status).toBe(201);
  expect((await assigned.json()).data).toMatchObject({
    permissionSet: role,
    subject,
  });
  expect((await person.fetch('/leads')).status).toBe(200);
  expect((await person.fetch(path, json({ subject }))).status).toBe(403);
  const replaced = await admin.fetch(
    `/users/${subject.id}/roleScopes/app`,
    json({ value: ['crm-sales-manager'] }, 'PUT'),
  );
  expect(replaced.status).toBe(200);
  expect((await replaced.json()).data.roleScopes.app).toEqual([
    'crm-sales-manager',
  ]);
  expect(await sets.listAssignments(role)).toEqual(before);
});

test('saved roles control direct API access while account basics remain usable', async ({
  testApp,
  app,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const sets = app.container.resolve(authorizationToken).permissionSets;
  const grants = [
    { resource: { type: 'user', id: '*' }, actions: [{ action: 'read' }] },
  ];
  // The application is shared by this file's tests: both sets go back to
  // what they were, whatever order the tests run in.
  for (const key of ['member', 'crm-sales-representative']) {
    const saved = await sets.get(key);
    if (!saved) throw new Error(`Permission set ${key} is missing`);
    onTestFinished(async () => {
      await sets.update(key, saved);
    });
  }
  await sets.update('member', { key: 'member', grants });
  // CRM role options are fixed; use an existing, explicitly managed sales role.
  await sets.update('crm-sales-representative', {
    key: 'crm-sales-representative',
    grants,
  });
  const create = async (
    name: string,
    roleScopes?: Record<string, string[]>,
  ) => {
    const response = await admin.fetch(
      '/users',
      json({
        name,
        username: name,
        email: `${name}@example.test`,
        password: 'Member-test-123!',
        ...(roleScopes === undefined ? {} : { roleScopes }),
      }),
    );
    expect(response.status).toBe(201);
    return (await response.json()).data;
  };
  const member = await create('membercase');
  expect(member.roleScopes.app).toEqual(['member']);
  expect((await create('emptycase', { app: [] })).roleScopes.app).toEqual([]);
  expect(
    (await create('replacecase', { app: ['crm-sales-representative'] }))
      .roleScopes.app,
  ).toEqual(['crm-sales-representative']);
  expect(
    (
      await create('appendcase', {
        app: ['member', 'crm-sales-representative'],
      })
    ).roleScopes.app.sort(),
  ).toEqual(['crm-sales-representative', 'member']);
  expect((await create('omittedscope', {})).roleScopes.app).toEqual(['member']);
  let session = await signIn(testApp, {
    username: 'membercase',
    password: 'Member-test-123!',
  });
  expect((await session.fetch('/users')).status).toBe(200);
  expect(
    (
      await admin.fetch(
        `/users/${member.id}`,
        json({ roleScopes: { app: [] } }, 'PATCH'),
      )
    ).status,
  ).toBe(200);
  expect((await session.fetch('/users')).status).toBe(403);
  expect(
    (
      await admin.fetch(
        `/users/${member.id}`,
        json({ name: 'Updated member' }, 'PATCH'),
      )
    ).status,
  ).toBe(200);
  expect(
    (await (await admin.fetch(`/users/${member.id}`)).json()).data.roleScopes
      .app,
  ).toEqual([]);
  session = await signIn(testApp, {
    username: 'membercase',
    password: 'Member-test-123!',
  });
  expect((await session.fetch('/users')).status).toBe(403);
  expect((await session.fetch('/users/me/preferences')).status).toBe(200);
  expect(
    (
      await session.fetch(
        `/users/${member.id}`,
        json({ roleScopes: { app: ['root'] } }, 'PATCH'),
      )
    ).status,
  ).toBe(403);
  expect(
    (
      await session.fetch(
        `/users/${admin.user.id}`,
        json({ name: 'Forbidden' }, 'PATCH'),
      )
    ).status,
  ).toBe(403);
  expect(
    (
      await session.fetch(
        '/auth/change-password',
        json({
          currentPassword: 'Member-test-123!',
          newPassword: 'Changed-test-123!',
        }),
      )
    ).status,
  ).toBe(200);
  expect((await session.fetch('/auth/sign-out', json({}))).status).toBe(200);
  session = await signIn(testApp, {
    username: 'membercase',
    password: 'Changed-test-123!',
  });
  expect((await session.fetch('/users')).status).toBe(403);
  expect(
    (
      await admin.fetch(
        `/users/${member.id}`,
        json({ roleScopes: { app: ['crm-sales-representative'] } }, 'PATCH'),
      )
    ).status,
  ).toBe(200);
  expect((await session.fetch('/users')).status).toBe(200);
  const protectedRole = await admin.fetch(
    `/users/${member.id}`,
    json({ roleScopes: { app: ['root'] } }, 'PATCH'),
  );
  // The CRM exposes Administrator as an assignable role to an existing administrator.
  expect(protectedRole.status).toBe(200);
  expect((await protectedRole.json()).data.roleScopes.app).toEqual(['root']);
  await expect(
    sets.assign({
      subject: { type: 'authenticated', id: '*' },
      permissionSet: 'member',
    }),
  ).rejects.toThrow();
});

test('keeps public signup disabled and initializes trusted external identities atomically', async ({
  testApp,
  app,
  connection,
}) => {
  const response = await testApp.request(
    '/auth/sign-up/email',
    json({
      name: 'Signup',
      email: 'signup@example.test',
      password: 'Signup-test-123!',
      roleScopes: { app: ['root'] },
    }),
  );
  expect(response.status).toBe(400);
  expect(
    await connection.query
      .selectFrom('user')
      .select('id')
      .where('email', '=', 'signup@example.test')
      .execute(),
  ).toEqual([]);
  const roles = async (id: string) =>
    (
      await connection.query
        .selectFrom('authorizationPermissionSetAssignments')
        .select('permissionSetKey')
        .where('subjectType', '=', 'user')
        .where('subjectId', '=', id)
        .execute()
    ).map((r) => r.permissionSetKey);
  const auth = app.container.resolve(authenticationToken);
  const context = await auth.administrationContext();
  const external = await context.internalAdapter.createUser({
    name: 'External',
    email: 'external@example.test',
    emailVerified: true,
  });
  expect(await roles(external.id)).toEqual(['member']);
  const service = await app.container
    .resolve(userAdministrationServiceToken)
    .createServiceAccount({ name: 'Service verification' });
  expect(await roles(service.id)).toEqual([]);
  const remove = auth.addUserInitializer(async () => {
    throw new Error('Synthetic initialization failure');
  });
  try {
    await expect(
      context.internalAdapter.createUser({
        name: 'Failed',
        email: 'failed@example.test',
        emailVerified: true,
      }),
    ).rejects.toThrow('Synthetic initialization failure');
    expect(
      await connection.query
        .selectFrom('user')
        .select('id')
        .where('email', '=', 'failed@example.test')
        .execute(),
    ).toEqual([]);
  } finally {
    remove();
  }
});

test('invitations preserve explicit empty roles and existing account decisions', async ({
  testApp,
  app,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const users = app.container.resolve(userManagementServiceToken);
  for (const [name, scopes, expected] of [
    ['invite-default', undefined, ['member']],
    ['invite-empty', { app: [] }, []],
    [
      'invite-replace',
      { app: ['crm-sales-representative'] },
      ['crm-sales-representative'],
    ],
  ] as const) {
    const [invitation] = await users.invite({
      emails: [`${name}@example.test`],
      invitedBy: admin.user.id,
      origin: 'http://localhost',
      sendEmail: false,
      ...(scopes ? { roleScopes: scopes } : {}),
    });
    const token = invitation.inviteUrl!.split('/').at(-1)!;
    const accepted = await users.acceptInvitation({
      token,
      name,
      password: 'Invite-test-123!',
    });
    expect((await users.get(accepted.userId)).roleScopes.app).toEqual(expected);
    await expect(
      users.acceptInvitation({ token, name, password: 'Invite-test-123!' }),
    ).rejects.toThrow();
    await users.update(accepted.userId, { roleScopes: { app: [] } });
    const [again] = await users.invite({
      emails: [`${name}@example.test`],
      invitedBy: admin.user.id,
      origin: 'http://localhost',
      sendEmail: false,
    });
    expect(again.outcome).toBe('existingUser');
    expect((await users.get(accepted.userId)).roleScopes.app).toEqual([]);
  }
  const [pending] = await users.invite({
    emails: ['preaccepted@example.test'],
    invitedBy: admin.user.id,
    origin: 'http://localhost',
    sendEmail: false,
  });
  const existing = await users.create({
    name: 'Existing',
    email: 'preaccepted@example.test',
    password: 'Existing-test-123!',
    roleScopes: { app: [] },
  });
  await users.acceptInvitation(
    {
      token: pending.inviteUrl!.split('/').at(-1)!,
      name: 'Existing',
      password: 'Existing-test-123!',
    },
    existing.id,
  );
  expect((await users.get(existing.id)).roleScopes.app).toEqual([]);
  const created = await Promise.all(
    Array.from({ length: 4 }, (_, index) =>
      users.create({
        name: `Concurrent ${index}`,
        email: `concurrent-${index}@example.test`,
        password: 'Concurrent-test-123!',
        ...(index % 2 ? { roleScopes: { app: [] } } : {}),
      }),
    ),
  );
  expect(created.map((user) => user.roleScopes.app)).toEqual([
    ['member'],
    [],
    ['member'],
    [],
  ]);
});
