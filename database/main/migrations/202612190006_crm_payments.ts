import {
  defineMigration,
  type MigrationContext,
  type MigrationDefinition,
} from '@nocobase/db';

// Money received (server/providers/crm/schema.ts, payments): a receipt with
// what came in, in which currency and how, when it was received, and the sales
// document and company it belongs to. The document's currency fills a payment
// saved without one (record-write.ts).
//
// The amount is double, not decimal, as the documents' amounts are: the
// service accepts and stores JavaScript numbers exactly, while a fixed scale
// would round what it accepted. It bounds them (finite, above 0 … 1e14).
const migration: MigrationDefinition = defineMigration({
  name: '202612190006_crm_payments',
  async up({ builder }: MigrationContext): Promise<void> {
    await builder.createCollection('crmPayments', (c) => {
      c.string('id', { length: 36, nullable: false });
      c.primary('id');
      // The display name, as "Receipt 2026-12-19".
      c.string('name', { nullable: false });
      c.string('ownerId', { length: 64, nullable: false });
      c.index('ownerId');
      c.string('createdById', { length: 64, nullable: false });
      c.datetimeTz('createdAt', { nullable: false });
      c.datetimeTz('updatedAt', { nullable: false });
      c.double('amount', { nullable: false });
      c.string('currency', { length: 3, nullable: false });
      c.index('currency');
      // How it came in: bankTransfer, cash, letterOfCredit or other.
      c.string('method', { nullable: false });
      c.index('method');
      c.datetimeTz('receivedAt', { nullable: false });
      c.index('receivedAt');
      // The sales document it pays for, and the company it credits: both
      // optional, a receipt may stand on its own.
      c.string('salesDocumentId', { length: 36 });
      c.index('salesDocumentId');
      c.string('companyId', { length: 36 });
      c.index('companyId');
      // The bank slip's or transaction's number.
      c.string('reference');
      c.text('notes');
      c.json('attachments');
    });
  },
  async down({ builder }: MigrationContext): Promise<void> {
    await builder.dropCollection('crmPayments');
  },
});

export default migration;
