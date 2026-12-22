import type { DatabaseManager } from '@nocobase/db';

// For a partial change, acquire the row through the upsert before reading
// its value. This also serializes two writers creating the setting at once.
export async function upsertCrmSetting(
  database: DatabaseManager,
  id: string,
  change: Record<string, unknown> | ((current: unknown) => object),
): Promise<void> {
  await database.transaction(async (connection) => {
    const values = {
      updatedAt: new Date(),
      ...(typeof change === 'function' ? {} : { value: change }),
    };
    const { record } = await connection.repository('crmSettings').upsertOne({
      filter: { id },
      create: { id, ...values },
      update: values,
    });
    if (typeof change === 'function')
      await connection.query
        .updateTable('crmSettings')
        .set({ value: JSON.stringify(change(record.value)) })
        .where('id', '=', id)
        .execute();
  });
}
