// @vitest-environment node

import { createTestDatabase } from '@nocobase/app-testing/server';
import { expect, it } from 'vitest';
import migration from '../../database/main/migrations/202612020001_crm_history_agent_runs.js';

// The index the Agents page counts and pages an agent's runs by
// (database/main/migrations/202612020001_crm_history_agent_runs.ts): the
// change history's entries of one kind and action, by when they were made;
// and dropped again.
it('indexes the change history by kind, action and time, and drops it', async () => {
  const test = await createTestDatabase();
  const isolated = test.database;
  try {
    const builder = isolated.builder();
    const connection = isolated.connection();
    const context = {
      builder,
      query: isolated.query(),
      connection,
    } as never;
    await builder.createCollection('crmHistory', (c) => {
      c.string('id', { length: 36, nullable: false });
      c.primary('id');
      c.string('entity', { length: 32, nullable: false });
      c.string('recordId', { length: 36, nullable: false });
      c.string('action', { length: 32, nullable: false });
      c.datetimeTz('createdAt', { nullable: false });
    });
    const index = async () =>
      (
        await connection.schemaInspector.getPhysicalCollection({
          tableName: 'crm_history',
        })
      )?.indexes?.find(
        (one) => one.name === 'crm_history_entity_action_created',
      );
    await migration.up(context);
    expect((await index())?.keys.map((key) => key.columnName)).toEqual([
      'entity',
      'action',
      'created_at',
    ]);
    await migration.down(context);
    expect(await index()).toBeUndefined();
  } finally {
    await test.destroy();
  }
});
