import {
  defineMigration,
  type MigrationContext,
  type MigrationDefinition,
} from '@nocobase/db';

// The lead pool: a lead without an owner is in the pool, where anyone who
// sells may claim it (server/providers/crm/lead-pool.ts). A lead's owner
// becomes optional, and `pooledAt` keeps when the lead last entered the
// pool, which the pool's list is ordered by. Only leads: every other
// record keeps a required owner.
const migration: MigrationDefinition = defineMigration({
  name: '202612040002_crm_lead_pool',
  async up({ builder }: MigrationContext): Promise<void> {
    await builder.alterCollection('crmLeads', (collection) => {
      collection.alterField('ownerId', {
        type: 'string',
        length: 64,
        nullable: true,
      });
      collection.datetimeTz('pooledAt', { nullable: true });
    });
  },
  // A pooled lead goes back to whoever created it, as every lead had an
  // owner before.
  async down({ builder, query }: MigrationContext): Promise<void> {
    // One statement per creator, as the query adapter sets values, not
    // other columns.
    const creators = await query
      .selectFrom('crmLeads')
      .select('createdById')
      .distinct()
      .where('ownerId', 'is', null)
      .execute();
    for (const { createdById } of creators)
      await query
        .updateTable('crmLeads')
        .set({ ownerId: createdById })
        .where('ownerId', 'is', null)
        .where('createdById', '=', createdById)
        .execute();
    await builder.alterCollection('crmLeads', (collection) => {
      collection.dropField('pooledAt');
      collection.alterField('ownerId', {
        type: 'string',
        length: 64,
        nullable: false,
      });
    });
  },
});

export default migration;
