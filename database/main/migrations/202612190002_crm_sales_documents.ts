import {
  defineMigration,
  type MigrationContext,
  type MigrationDefinition,
} from '@nocobase/db';

// Quotations and proforma invoices (server/providers/crm/schema.ts,
// salesDocuments): one table for both, `kind` telling which. A document
// belongs to the deal it is for and optionally to a company and a person,
// carries its lines as JSON and the amounts the service computes from them,
// and is numbered once (QT-… or PI-…), which the unique index keeps.
//
// The amounts and the exchange rate are double, not decimal: the service
// accepts and stores JavaScript numbers exactly (amount = quantity ×
// unitPrice), while a fixed scale would round what it accepted, and a
// DECIMAL read comes back as a string on PostgreSQL. The service bounds them
// (finite, 0 … 1e14; a rate above 0).
const migration: MigrationDefinition = defineMigration({
  name: '202612190002_crm_sales_documents',
  async up({ builder }: MigrationContext): Promise<void> {
    await builder.createCollection('crmSalesDocuments', (c) => {
      c.string('id', { length: 36, nullable: false });
      c.primary('id');
      // The display name: its number (titles.ts).
      c.string('name', { nullable: false });
      c.string('ownerId', { length: 64, nullable: false });
      c.index('ownerId');
      c.string('createdById', { length: 64, nullable: false });
      c.datetimeTz('createdAt', { nullable: false });
      c.datetimeTz('updatedAt', { nullable: false });
      c.string('kind', { nullable: false });
      c.index('kind');
      c.string('number', { nullable: false });
      c.unique('number');
      c.string('opportunityId', { length: 36 });
      c.index('opportunityId');
      c.string('companyId', { length: 36 });
      c.index('companyId');
      c.string('contactId', { length: 36 });
      c.index('contactId');
      c.string('currency', { length: 3, nullable: false });
      c.double('exchangeRate');
      c.datetimeTz('validUntil');
      c.string('status', { nullable: false });
      c.index('status');
      c.json('items');
      c.double('subtotal', { nullable: false, defaultValue: 0 });
      c.double('discountAmount', { nullable: false, defaultValue: 0 });
      c.double('taxAmount', { nullable: false, defaultValue: 0 });
      c.double('total', { nullable: false, defaultValue: 0 });
      c.text('notes');
      c.text('terms');
      c.json('attachments');
    });
  },
  async down({ builder }: MigrationContext): Promise<void> {
    await builder.dropCollection('crmSalesDocuments');
  },
});

export default migration;
