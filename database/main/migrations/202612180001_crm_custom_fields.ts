import {
  defineMigration,
  type MigrationContext,
  type MigrationDefinition,
} from '@nocobase/db';

// Custom fields on companies and contacts: the fields an administrator adds
// on Settings → Custom fields (kept in the `customFields` row of
// `crmSettings`), their values one JSON object per record, keyed by the
// field's key (server/providers/crm/custom-fields.ts).
const migration: MigrationDefinition = defineMigration({
  name: '202612180001_crm_custom_fields',
  async up({ builder }: MigrationContext): Promise<void> {
    for (const table of ['crmCompanies', 'crmContacts'])
      await builder.alterCollection(table, (collection) => {
        collection.json('customFields').nullable();
      });
  },
  async down({ builder }: MigrationContext): Promise<void> {
    for (const table of ['crmContacts', 'crmCompanies'])
      await builder.alterCollection(table, (collection) => {
        collection.dropField('customFields');
      });
  },
});

export default migration;
