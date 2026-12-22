// @vitest-environment node
import { expect } from 'vitest';
import { DEFAULT_ADMIN_CREDENTIALS } from '@nocobase/app-plugin-authentication/testing';
import { sampleDataToken } from '@nocobase/app-server/sample-data';
import { DEMO_MARKER } from '../../server/providers/crm/demo.js';
import { createStandaloneAppTest } from '../helpers/standalone-app.js';

// A Demo Mode deployment registers the CRM's story as the plugin's dataset
// (server/providers/demo-mode.ts), not as sample data: started with sample
// data enabled, it builds nothing of its own (sample-data.test.ts covers an
// ordinary installation).
const baseConfig = {
  users: { initialAdmin: DEFAULT_ADMIN_CREDENTIALS },
  secrets: { keys: [{ version: 1, key: 'a'.repeat(64) }] },
};

const test = createStandaloneAppTest({
  config: {
    ...baseConfig,
    app: { sampleData: true },
    demoMode: { enabled: true },
  },
});

test("leaves the demo story to the plugin's dataset", async ({
  app,
  connection,
}) => {
  expect(
    app.container
      .resolve(sampleDataToken)
      .registrations()
      .map((registration) => registration.name),
  ).not.toContain('crm/demo');
  expect(
    await connection.query
      .selectFrom('crmSettings')
      .select('id')
      .where('id', '=', DEMO_MARKER)
      .executeTakeFirst(),
  ).toBeUndefined();
}, 300_000);
