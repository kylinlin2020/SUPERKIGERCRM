import {
  defineMigration,
  type MigrationContext,
  type MigrationDefinition,
} from '@nocobase/db';

// The shipment a packing list or a commercial invoice covers
// (server/providers/crm/schema.ts, salesDocuments): where the goods leave
// and arrive, the vessel and voyage, the bill of lading, the container and
// the marks on them. All optional: a quotation keeps none.
const migration: MigrationDefinition = defineMigration({
  name: '202612190004_crm_sales_document_shipping',
  async up({ builder }: MigrationContext): Promise<void> {
    await builder.alterCollection('crmSalesDocuments', (collection) => {
      collection.string('portOfLoading', { length: 100 }).nullable();
      collection.string('portOfDestination', { length: 100 }).nullable();
      collection.string('vessel', { length: 150 }).nullable();
      collection.string('blNumber', { length: 100 }).nullable();
      collection.string('containerNo', { length: 200 }).nullable();
      collection.text('shippingMarks').nullable();
    });
  },
  async down({ builder }: MigrationContext): Promise<void> {
    await builder.alterCollection('crmSalesDocuments', (collection) => {
      collection.dropField('shippingMarks');
      collection.dropField('containerNo');
      collection.dropField('blNumber');
      collection.dropField('vessel');
      collection.dropField('portOfDestination');
      collection.dropField('portOfLoading');
    });
  },
});

export default migration;
