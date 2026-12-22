import {
  createTestDatabase,
  testDatabaseDialect,
} from '@nocobase/app-testing/server';
import { sqlite, sqliteDriver } from '@nocobase/db-sqlite';

// Only for tests with a single manager and no restart. Each connection owns
// a fresh database and runs the full migrations without syncing a throwaway
// journal to disk. Server dialects keep their provisioned database/schema.
const memory = testDatabaseDialect() === 'sqlite';
export const ephemeralDatabase = memory
  ? { database: { connections: { main: { filename: ':memory:' } } } }
  : {};

export const createEphemeralDatabase = () =>
  createTestDatabase(
    memory
      ? {
          provisioner: {
            dialect: 'sqlite',
            capabilities: sqliteDriver.capabilities ?? {},
            async provision() {
              return {
                connection: sqlite({ filename: ':memory:' }),
                // Closing the manager drops its in-memory database.
                async drop() {},
              };
            },
          },
        }
      : {},
  );
