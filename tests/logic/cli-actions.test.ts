// @vitest-environment node
// The template's tests/server/cli-actions.test.ts (2.0.0-beta.13), as the CRM
// answers it: the Agents plugin's one action gate is the CRM's
// (server/providers/crm-agents/gate.ts), which holds the template's
// `user/read` rule beside the CRM's own actions.
import { randomUUID } from 'node:crypto';
import { expect } from 'vitest';
import {
  signIn,
  DEFAULT_ADMIN_CREDENTIALS,
} from '@nocobase/app-plugin-authentication/testing';
import { authorizationToken } from '@nocobase/app-plugin-authorization';
import {
  findApiRoutesMissingAgentAccess,
  findUndeclaredApiRoutes,
} from '@nocobase/app-server/router';
import { createStandaloneAppTest } from '../helpers/standalone-app.js';

const test = createStandaloneAppTest();

const USER_SCOPE_COMMANDS = [
  'user:scope:candidates',
  'user:scope:resolve',
  'user:scope:types',
];

interface Manifest {
  readonly identity: { readonly actions: readonly string[] };
  readonly commands: readonly { readonly id: string }[];
  readonly withheld: readonly {
    readonly id: string;
    readonly reason: string;
  }[];
}

const scopeCommands = (manifest: Manifest) => ({
  offered: manifest.commands
    .map((command) => command.id)
    .filter((id) => id.startsWith('user:scope:'))
    .sort(),
  withheld: manifest.withheld
    .filter((command) => command.id.startsWith('user:scope:'))
    .map((command) => `${command.id}:${command.reason}`)
    .sort(),
});

test('application-owned GET routes declare their agent access', ({ app }) => {
  expect(findUndeclaredApiRoutes(app)).toEqual([]);
  expect(findApiRoutesMissingAgentAccess(app)).toEqual([]);
});

test('the command line offers the user scope commands to whoever may read users, beside the CRM actions', async ({
  testApp,
  app,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const manifestOf = async (session: typeof admin) => {
    const response = await session.fetch('/cli/manifest');
    expect(response.status).toBe(200);
    return ((await response.json()) as { data: Manifest }).data;
  };

  const administrator = await manifestOf(admin);
  expect(administrator.identity.actions).toContain('user/read');
  // The CRM's own actions come from the same gate.
  expect(administrator.identity.actions).toContain('crm.leads/view');
  expect(scopeCommands(administrator)).toEqual({
    offered: USER_SCOPE_COMMANDS,
    withheld: [],
  });

  const create = async (name: string, roles: string[]) => {
    const response = await admin.fetch('/users', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: 'http://localhost',
        'Idempotency-Key': `${Date.now()}.${randomUUID()}`,
      },
      body: JSON.stringify({
        name,
        username: name,
        email: `${name}@example.test`,
        password: 'Member-test-123!',
        roleScopes: { app: roles },
      }),
    });
    expect(response.status).toBe(201);
    return signIn(testApp, { username: name, password: 'Member-test-123!' });
  };

  // A sales representative holds no user grant; given exactly Users · View
  // (the CRM's role options are fixed, so the existing role is given it).
  const rep = await manifestOf(
    await create('scoperep', ['crm-sales-representative']),
  );
  expect(rep.identity.actions).not.toContain('user/read');
  expect(scopeCommands(rep)).toEqual({
    offered: [],
    withheld: USER_SCOPE_COMMANDS.map((id) => `${id}:action`),
  });

  const sets = app.container.resolve(authorizationToken).permissionSets;
  const representative = await sets.get('crm-sales-representative');
  await sets.update('crm-sales-representative', {
    key: 'crm-sales-representative',
    grants: [
      ...(representative?.grants ?? []),
      { resource: { type: 'user', id: '*' }, actions: [{ action: 'read' }] },
    ],
  });
  const reader = await manifestOf(
    await create('scopereader', ['crm-sales-representative']),
  );
  expect(reader.identity.actions).toContain('user/read');
  expect(scopeCommands(reader)).toEqual({
    offered: USER_SCOPE_COMMANDS,
    withheld: [],
  });
});
