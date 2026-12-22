// @vitest-environment node
import { expect } from 'vitest';
import { DEFAULT_ADMIN_CREDENTIALS } from '@nocobase/app-plugin-authentication/testing';
import { sampleDataToken } from '@nocobase/app-server/sample-data';
import {
  DEMO_MARKER,
  demoAccountsIn,
} from '../../server/providers/crm/demo.js';
import { createStandaloneAppTest } from '../helpers/standalone-app.js';

// The CRM's sample data goes through NocoBase's sample data service
// (server/providers/sample-data.ts): a start with sample data enabled builds
// the demo story once, as the initial administrator, with the generator the
// Demo Mode dataset shares; a Demo Mode deployment registers its dataset
// instead.
const baseConfig = {
  users: { initialAdmin: DEFAULT_ADMIN_CREDENTIALS },
  secrets: { keys: [{ version: 1, key: 'a'.repeat(64) }] },
};

const test = createStandaloneAppTest({
  config: { ...baseConfig, app: { sampleData: true } },
});

test('builds the demo story once at install, owned by the initial administrator', async ({
  app,
  connection,
}) => {
  expect(
    app.container
      .resolve(sampleDataToken)
      .registrations()
      .map((registration) => registration.name),
  ).toContain('crm/demo');
  const root = await connection.query
    .selectFrom('user')
    .select('id')
    .where('username', '=', DEFAULT_ADMIN_CREDENTIALS.username)
    .executeTakeFirstOrThrow();
  const marker = await connection.query
    .selectFrom('crmSettings')
    .select('value')
    .where('id', '=', DEMO_MARKER)
    .executeTakeFirstOrThrow();
  const manifest = (
    typeof marker.value === 'string' ? JSON.parse(marker.value) : marker.value
  ) as {
    language: string;
    ownerId: string;
    importing?: boolean;
    records: unknown[];
  };
  // English, the installation's default language; finished, not a claim.
  expect(manifest).toMatchObject({ language: 'en-US', ownerId: root.id });
  expect(manifest.importing).toBeUndefined();
  expect(manifest.records.length).toBeGreaterThan(100);
  const usernames = (
    await connection.query.selectFrom('user').select('username').execute()
  ).map((user) => user.username);
  for (const account of demoAccountsIn('en-US'))
    expect(usernames).toContain(account.username);
  // Recorded as run, so it is not built again.
  const result = await app.container.resolve(sampleDataToken).run();
  expect(result.executed).not.toContain('crm/demo');
  expect(result.failed).toEqual([]);
}, 300_000);
