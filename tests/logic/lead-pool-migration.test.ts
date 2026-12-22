// @vitest-environment node

import { createTestDatabase } from '@nocobase/app-testing/server';
import { expect, it } from 'vitest';
import createCrm from '../../database/main/migrations/202609090001_create_crm.js';
import migration from '../../database/main/migrations/202612040002_crm_lead_pool.js';

// The lead pool (database/main/migrations/202612040002_crm_lead_pool.ts): a
// lead's owner becomes optional and `pooledAt` is added; down gives every
// pooled lead back to whoever created it and restores the required owner.
it('lets a lead go without an owner, and gives pooled leads back to their creators on the way down', async () => {
  const test = await createTestDatabase();
  try {
    const query = test.database.query();
    const context = {
      builder: test.database.builder(),
      query,
      connection: test.database.connection(),
    } as never;
    await createCrm.up(context);
    await migration.up(context);
    const at = new Date();
    const lead = (id: string, ownerId: string | null, createdById: string) => ({
      id,
      name: id,
      ownerId,
      createdById,
      createdAt: at,
      updatedAt: at,
      status: 'working',
      source: 'web',
    });
    await query
      .insertInto('crmLeads')
      .values([
        { ...lead('a', null, 'u1'), pooledAt: at },
        { ...lead('b', null, 'u2'), pooledAt: at },
        lead('c', 'u3', 'u1'),
      ])
      .execute();
    const pooled = await query
      .selectFrom('crmLeads')
      .select(['id', 'pooledAt'])
      .where('ownerId', 'is', null)
      .orderBy('id')
      .execute();
    expect(pooled.map((row) => row.id)).toEqual(['a', 'b']);
    expect(pooled[0]?.pooledAt).toBeTruthy();

    await migration.down!(context);
    const rows = await query
      .selectFrom('crmLeads')
      .select(['id', 'ownerId'])
      .orderBy('id')
      .execute();
    expect(rows).toEqual([
      { id: 'a', ownerId: 'u1' },
      { id: 'b', ownerId: 'u2' },
      { id: 'c', ownerId: 'u3' },
    ]);
    // The owner is required again.
    await expect(
      query
        .insertInto('crmLeads')
        .values(lead('d', null, 'u1'))
        .execute(),
    ).rejects.toThrow();
  } finally {
    await test.destroy();
  }
});
