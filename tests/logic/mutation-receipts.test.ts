import path from 'node:path';
import { InMemoryCollectionMetadataStore } from '@nocobase/db';
import {
  describeMigration,
  testDatabaseDialect,
} from '@nocobase/app-testing/server';
import { expect } from 'vitest';

describeMigration('202611020002_create_mutation_receipts', {
  // Keep the real schema, rollback snapshots and metadata diagnostics. The
  // metadata catalog itself never needs to survive a SQLite restart here.
  metadataStore:
    testDatabaseDialect() === 'sqlite'
      ? () => new InMemoryCollectionMetadataStore()
      : undefined,
  sources: [
    {
      packageName: 'operation-receipts-test',
      directory: path.resolve(
        import.meta.dirname,
        '../../database/main/migrations',
      ),
    },
  ],
  up: async ({ connection, expectCollection }) => {
    const receipts = await expectCollection('mutationReceipts').toExist();
    expect(receipts.primaryKey).toEqual(['id']);
    await expectCollection('mutationReceipts').toHaveField('expiresAt', {
      nullable: false,
    });
    await connection.query
      .insertInto('mutationReceipts')
      .values({
        id: 'sample',
        digest: 'digest',
        result: '{}',
        expiresAt: new Date(),
      })
      .execute();
    await expect(
      connection.query
        .insertInto('mutationReceipts')
        .values({
          id: 'sample',
          digest: 'other',
          result: '{}',
          expiresAt: new Date(),
        })
        .execute(),
    ).rejects.toThrow();
  },
  down: async ({ expectCollection }) => {
    await expectCollection('mutationReceipts').not.toExist();
  },
});
