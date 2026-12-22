// @vitest-environment node

import { createTestDatabase } from '@nocobase/app-testing/server';
import { expect, it } from 'vitest';
import createCrm from '../../database/main/migrations/202609090001_create_crm.js';
import migration from '../../database/main/migrations/202612040001_crm_lead_stale_days_seven.js';

// The stalled days' default went from 14 to 7
// (database/main/migrations/202612040001_crm_lead_stale_days_seven.ts): a
// stored 14 follows it, any other value stays, and down puts it back.
const withDatabase = async (
  run: (
    context: never,
    write: (value: unknown) => Promise<void>,
    read: () => Promise<unknown>,
  ) => Promise<void>,
): Promise<void> => {
  const test = await createTestDatabase();
  const isolated = test.database;
  try {
    const query = isolated.query();
    const context = {
      builder: isolated.builder(),
      query,
      connection: isolated.connection(),
    } as never;
    await createCrm.up(context);
    const write = async (value: unknown): Promise<void> => {
      await query
        .insertInto('crmSettings')
        .values({
          id: 'business',
          value: JSON.stringify(value),
          updatedAt: new Date(),
        })
        .execute();
    };
    const read = async (): Promise<unknown> => {
      const row = await query
        .selectFrom('crmSettings')
        .select('value')
        .where('id', '=', 'business')
        .executeTakeFirst();
      let value: unknown = row?.value;
      while (typeof value === 'string') value = JSON.parse(value);
      return value;
    };
    await run(context, write, read);
  } finally {
    await test.destroy();
  }
};

it('moves a stored 14 days to 7, keeping the other settings, and back down', async () => {
  await withDatabase(async (context, write, read) => {
    await write({ currency: 'CNY', leadStaleDays: 14, staleDays: 14 });
    await migration.up(context);
    expect(await read()).toEqual({
      currency: 'CNY',
      leadStaleDays: 7,
      staleDays: 14,
    });
    await migration.down!(context);
    expect(await read()).toEqual({
      currency: 'CNY',
      leadStaleDays: 14,
      staleDays: 14,
    });
  });
});

it('keeps a number of days an administrator chose', async () => {
  await withDatabase(async (context, write, read) => {
    await write({ leadStaleDays: 21 });
    await migration.up(context);
    expect(await read()).toEqual({ leadStaleDays: 21 });
  });
});

it('leaves a deployment with no stored settings as it is', async () => {
  await withDatabase(async (context, _write, read) => {
    await migration.up(context);
    expect(await read()).toBeUndefined();
  });
});
