import {
  defineMigration,
  type MigrationContext,
  type MigrationDefinition,
} from '@nocobase/db';

// The document a sales document was converted from
// (server/providers/crm/schema.ts, salesDocuments; the conversion in
// sales-documents.ts): a quotation turned into an order or an invoice, an
// order into a delivery note, and so on. An optional id of another document,
// indexed since a document's origin is read when it is shown; the
// conversion sets it, a client only reads it.
const migration: MigrationDefinition = defineMigration({
  name: '202612200004_crm_sales_document_origin_link',
  async up({ builder }: MigrationContext): Promise<void> {
    await builder.alterCollection('crmSalesDocuments', (collection) => {
      collection.string('originDocumentId', { length: 36 }).nullable();
      collection.index(['originDocumentId'], {
        name: 'crm_sales_documents_origin',
      });
    });
  },
  async down({ builder }: MigrationContext): Promise<void> {
    // The index first, in its own change: a change drops its fields before
    // its indexes, and SQLite takes an index with its column.
    await builder.alterCollection('crmSalesDocuments', (collection) => {
      collection.dropIndex('crm_sales_documents_origin');
    });
    await builder.alterCollection('crmSalesDocuments', (collection) => {
      collection.dropField('originDocumentId');
    });
  },
});

export default migration;
