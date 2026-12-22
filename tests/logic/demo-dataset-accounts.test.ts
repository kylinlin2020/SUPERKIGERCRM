// @vitest-environment node
import { expect } from 'vitest';
import {
  DEFAULT_ADMIN_CREDENTIALS,
  signIn,
} from '@nocobase/app-plugin-authentication/testing';
import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import { demoDataToken } from '@nocobase/app-plugin-demo-mode/server/tokens';
import { existingCrmDemo } from '../../server/providers/crm/demo-presentation.js';
import { createStandaloneAppTest } from '../helpers/standalone-app.js';

// This username used to trigger the extra dataset-administrator path at boot.
const initialAdmin = { ...DEFAULT_ADMIN_CREDENTIALS, username: 'admin' };
const test = createStandaloneAppTest({
  config: {
    users: { initialAdmin },
    demoMode: { enabled: true },
    secrets: { keys: [{ version: 1, key: 'a'.repeat(64) }] },
  },
});

test('generates only sales accounts and keeps the importing administrator outside the dataset', async ({
  app,
  testApp,
  connection,
}) => {
  const dataset = existingCrmDemo(app);
  for (const language of ['zh-CN', 'en-US']) {
    const accounts = dataset.accounts(language);
    expect(accounts).toHaveLength(4);
    expect(accounts.some((account) => account.username === 'admin')).toBe(
      false,
    );
  }
  const root = await connection.query
    .selectFrom('user')
    .select(['id', 'username', 'name', 'email', 'disabledAt'])
    .where('username', '=', initialAdmin.username)
    .executeTakeFirstOrThrow();
  const credentials = () =>
    connection.query
      .selectFrom('account')
      .selectAll()
      .where('userId', '=', root.id)
      .execute();
  const beforeCredentials = await credentials();
  const admin = await signIn(testApp, initialAdmin);
  const demo = app.container.resolve(demoDataToken);
  const managerAssignments = async () =>
    (
      await app.container
        .resolve(authorizationToken)
        .permissionSets.listAssignments('crm-sales-manager')
    ).filter((a) => a.subject.id === root.id);
  const managersBefore = await managerAssignments();
  await demo.importNow(String(root.id), 'zh-CN');
  expect((await demo.status()).state).toBe('ready');
  // The plugin's own summary, keyed as the settings page labels it. The task
  // count follows the weekdays around the import, so it is read, not written.
  const tasks = await connection.query
    .selectFrom('crmTasks')
    .select('id')
    .execute();
  expect((await demo.status()).counts).toMatchObject({
    accounts: 4,
    crmLeads: 46,
    crmCompanies: 28,
    crmContacts: 54,
    crmOpportunities: 64,
    crmTasks: tasks.length,
    crmApprovals: 7,
  });
  const users = await connection.query.selectFrom('user').selectAll().execute();
  expect(users).toHaveLength(5);
  expect(users.find((user) => user.id === root.id)).toMatchObject(root);
  expect(users.some((user) => user.email === 'admin@demo.example')).toBe(false);
  expect(await credentials()).toEqual(beforeCredentials);
  const assignments = await app.container
    .resolve(authorizationToken)
    .permissionSets.listAssignments();
  expect(
    assignments.filter((assignment) => assignment.permissionSet === 'root'),
  ).toMatchObject([{ subject: { type: 'user', id: root.id } }]);
  expect(
    await connection.query
      .selectFrom('crmOpportunities')
      .select('id')
      .where('ownerId', '=', root.id)
      .execute(),
  ).not.toHaveLength(0);
  await demo.clear(String(root.id));
  expect(await managerAssignments()).toEqual(managersBefore);
  expect(
    await connection.query.selectFrom('crmFiles').select('id').execute(),
  ).toEqual([]);
  expect((await admin.fetch('/demoMode/data')).status).toBe(200);
  expect(await credentials()).toEqual(beforeCredentials);
  const remaining = await admin
    .fetch('/demoMode/accounts')
    .then((r) => r.json());
  expect(
    remaining.data.map((account: { username: string }) => account.username),
  ).toEqual([initialAdmin.username]);
}, 300_000);
