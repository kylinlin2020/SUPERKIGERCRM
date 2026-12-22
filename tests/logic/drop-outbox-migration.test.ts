// @vitest-environment node

import { createTestDatabase } from '@nocobase/app-testing/server';
import { expect, it } from 'vitest';
import createCrm from '../../database/main/migrations/202609090001_create_crm.js';
import datetimeTz from '../../database/main/migrations/202609150001_crm_datetime_tz.js';
import outboxActor from '../../database/main/migrations/202610100008_crm_outbox_actor.js';
import migration from '../../database/main/migrations/202612010001_crm_drop_outbox.js';

// The CRM's former outbox dropped
// (database/main/migrations/202612010001_crm_drop_outbox.ts): every message
// is a notify() of the Notification plugin since 1.0.0-beta.93; going back
// creates the table again as it last was, empty.
it('drops the outbox and creates it again, empty, going back', async () => {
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
    await datetimeTz.up(context);
    await outboxActor.up(context);
    const at = new Date().toISOString();
    await query
      .insertInto('crmOutbox')
      .values({
        id: 'record-notification:leads:l1:assigned:u2:t',
        recipientId: 'u2',
        entity: 'leads',
        recordId: 'l1',
        event: 'assigned',
        name: 'A lead',
        status: 'submitted',
        createdAt: at,
        notificationId: 'n1',
        actorId: 'u1',
      })
      .execute();
    await migration.up(context);
    await expect(
      query.selectFrom('crmOutbox').select('id').execute(),
    ).rejects.toBeDefined();
    await migration.down(context);
    expect(await query.selectFrom('crmOutbox').selectAll().execute()).toEqual(
      [],
    );
    // As the former code wrote a row, its actor and its zoned times included.
    await query
      .insertInto('crmOutbox')
      .values({
        id: 'task:t1:due:u2',
        recipientId: 'u2',
        entity: 'tasks',
        recordId: 't1',
        event: 'starting',
        name: 'A task',
        status: 'pending',
        createdAt: at,
        claimedAt: at,
        actorId: null,
      })
      .execute();
    expect(
      await query.selectFrom('crmOutbox').select(['id', 'status']).execute(),
    ).toEqual([{ id: 'task:t1:due:u2', status: 'pending' }]);
  } finally {
    await test.destroy();
  }
});
