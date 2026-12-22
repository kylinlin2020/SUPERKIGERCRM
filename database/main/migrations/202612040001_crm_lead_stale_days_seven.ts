import {
  defineMigration,
  type MigrationContext,
  type MigrationDefinition,
  type QueryAdapter,
} from '@nocobase/db';

// The days after which a lead or an open opportunity with nothing planned
// counts as stalled (`leadStaleDays` in the `crmSettings` row `business`)
// went from 14 to 7 by default. Saving the settings writes every value, so
// a deployment whose settings were ever saved holds the old default: one
// still at 14 moves to 7 with it, as one never saved does by reading the
// new default. Every other value, a different number of days included,
// stays as stored. `down` puts 7 back to 14.

// A stored JSON value, which an older row may hold as a JSON string inside
// the JSON column.
function parse(value: unknown): unknown {
  let current = value;
  for (let i = 0; i < 2 && typeof current === 'string'; i++) {
    try {
      current = JSON.parse(current) as unknown;
    } catch {
      return current;
    }
  }
  return current;
}

async function replaceDays(
  query: QueryAdapter,
  from: number,
  to: number,
): Promise<void> {
  const row = await query
    .selectFrom('crmSettings')
    .select(['id', 'value'])
    .where('id', '=', 'business')
    .executeTakeFirst();
  const settings = parse(row?.value);
  if (!settings || typeof settings !== 'object' || Array.isArray(settings))
    return;
  const stored = settings as Record<string, unknown>;
  if (stored.leadStaleDays !== from) return;
  await query
    .updateTable('crmSettings')
    .set({
      value: JSON.stringify({ ...stored, leadStaleDays: to }),
      updatedAt: new Date(),
    })
    .where('id', '=', 'business')
    .execute();
}

const migration: MigrationDefinition = defineMigration({
  name: '202612040001_crm_lead_stale_days_seven',
  async up({ query }: MigrationContext): Promise<void> {
    await replaceDays(query, 14, 7);
  },
  async down({ query }: MigrationContext): Promise<void> {
    await replaceDays(query, 7, 14);
  },
});

export default migration;
