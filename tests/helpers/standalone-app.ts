import { register } from 'tsx/esm/api';
import {
  createAppTest,
  type AppTestAPI,
  type AppTestOptions,
} from '@nocobase/app-testing/server';
import { createStandaloneServer } from '../../server/standalone.js';
import { ephemeralDatabase } from '../setup/ephemeral-database.js';

// The application as `pnpm start` runs it, for the tests that check what a
// user meets through its own routes, sign-in and plugins. Each test file
// shares one application (`scope: 'file'`, the harness's default), started
// on test databases of its own; a file whose tests change something the
// others would see starts a fresh one per test with `scope: 'test'`.

// The harness installs the application through Node, and the CRM's seeds
// import its TypeScript server code with `.js` specifiers
// (database/main/seeds/202610040001_crm_sales_permission_sets.ts), which
// Node resolves only through a TypeScript loader, as `pnpm dev` runs.
register();

export const TEST_ORIGIN = 'http://localhost';
export const TEST_AUTH_SECRET = 'test-auth-secret-at-least-32-characters';

// A developer's SMTP_PASSWORD (.env.local) makes the system mailer's
// channel, which then needs its provider, and the server refuses an email
// channel without its password (CI has none): a complete local one that is
// never used.
export const testSystemEmail = {
  type: 'smtp',
  host: 'localhost',
  port: 465,
  secure: true,
  auth: { user: 'test@example.test', pass: 'test-password' },
  from: 'test@example.test',
};

type Section = Record<string, unknown>;
type Config = Record<string, unknown>;

export interface StandaloneAppTestOptions extends Omit<
  AppTestOptions,
  'createServer' | 'config'
> {
  // Sections beneath the shared ones; `app`, `auth` and the notification
  // channels are merged with them key by key, the rest replace them.
  readonly config?: Config;
  // Keeps the database on disk instead of in memory on SQLite, for a test
  // that opens a second manager on it or restarts the application.
  readonly persistent?: boolean;
}

const section = (value: unknown): Section =>
  value && typeof value === 'object' ? (value as Section) : {};

// The configuration every standalone test starts from, with the test's own
// sections merged in.
export function standaloneAppConfig(
  config: Config = {},
  { persistent = false }: { persistent?: boolean } = {},
): Config {
  const notification = section(config.notification);
  return {
    ...(persistent ? {} : ephemeralDatabase),
    ...config,
    app: { publicOrigin: TEST_ORIGIN, ...section(config.app) },
    auth: {
      secret: TEST_AUTH_SECRET,
      trustedOrigins: [TEST_ORIGIN],
      ...section(config.auth),
    },
    notification: {
      ...notification,
      channels: {
        'system-email': testSystemEmail,
        ...section(notification.channels),
      },
    },
  };
}

// A Vitest `test` whose context carries the CRM application, started on its
// own databases with the shared test configuration.
export function createStandaloneAppTest({
  config,
  persistent,
  ...options
}: StandaloneAppTestOptions = {}): AppTestAPI {
  return createAppTest({
    connections: ['main'],
    ...options,
    createServer: createStandaloneServer,
    config: standaloneAppConfig(config, { persistent }),
  });
}
