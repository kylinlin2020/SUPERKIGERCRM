import {
  defineMigration,
  type MigrationContext,
  type MigrationDefinition,
} from '@nocobase/db';

// Stock keeping (server/providers/crm/schema.ts, products and salesDocuments):
// how many of a product are on hand, and when a delivery note shipped them.
//
// stockQuantity is a plain count a person may edit on the product, and what
// shipping a delivery note reduces (sales-documents.ts, ship). It is a double,
// as the documents' amounts are, so a fractional unit (kilograms of something)
// is kept exactly as the service accepted it; a product that existed before
// starts at nothing.
//
// stockMovedAt is the server's: the instant a delivery note's goods left
// stock, set once. A document that has it is not shipped again, so a repeated
// request takes nothing more.
const migration: MigrationDefinition = defineMigration({
  name: '202612220001_crm_stock',
  async up({ builder }: MigrationContext): Promise<void> {
    await builder.alterCollection('crmProducts', (collection) => {
      collection.double('stockQuantity', {
        nullable: false,
        defaultValue: 0,
      });
    });
    await builder.alterCollection('crmSalesDocuments', (collection) => {
      collection.datetimeTz('stockMovedAt').nullable();
    });
  },
  async down({ builder }: MigrationContext): Promise<void> {
    await builder.alterCollection('crmSalesDocuments', (collection) => {
      collection.dropField('stockMovedAt');
    });
    await builder.alterCollection('crmProducts', (collection) => {
      collection.dropField('stockQuantity');
    });
  },
});

export default migration;
