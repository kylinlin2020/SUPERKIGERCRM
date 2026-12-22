import {
  defineMigration,
  type MigrationContext,
  type MigrationDefinition,
} from '@nocobase/db';

// The country of origin a certificate of origin prints
// (server/providers/crm/schema.ts, salesDocuments): an optional short text,
// whose 100-character column the service enforces. Every kind may keep one;
// only the certificate shows it.
const migration: MigrationDefinition = defineMigration({
  name: '202612200001_crm_sales_document_origin',
  async up({ builder }: MigrationContext): Promise<void> {
    await builder.alterCollection('crmSalesDocuments', (collection) => {
      collection.string('originCountry', { length: 100 }).nullable();
    });
  },
  async down({ builder }: MigrationContext): Promise<void> {
    await builder.alterCollection('crmSalesDocuments', (collection) => {
      collection.dropField('originCountry');
    });
  },
});

export default migration;
