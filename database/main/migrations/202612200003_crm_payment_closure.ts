import {
  defineMigration,
  type MigrationContext,
  type MigrationDefinition,
} from '@nocobase/db';

// The payment closure (server/providers/crm/settlement.ts): what a sales
// document's payments come to (paidAmount), the status that follows
// (paymentStatus: unpaid, partial, paid or overpaid), and the receipt sales
// document issued for a payment (receiptId).
//
// paidAmount and paymentStatus are the server's: a client reads them, never
// writes them. They are kept in the document's own currency, a payment in
// another currency converted at the rates in force when it is settled.
//
// Existing documents are settled from the payments already kept: those in
// the document's currency are added up here, and the status follows the
// same rule the service applies (paid 0 is unpaid, within 0.01 of the total
// is paid, below it partial, above it overpaid). A payment in another
// currency needs the exchange rates in force, which this migration does not
// reproduce; it is left to the service, which settles the document again the
// next time it or one of its payments is saved.
const migration: MigrationDefinition = defineMigration({
  name: '202612200003_crm_payment_closure',
  async up({ builder, query }: MigrationContext): Promise<void> {
    await builder.alterCollection('crmSalesDocuments', (collection) => {
      collection.double('paidAmount', {
        nullable: false,
        defaultValue: 0,
      });
      collection.string('paymentStatus', {
        nullable: false,
        defaultValue: 'unpaid',
      });
    });
    await builder.alterCollection('crmPayments', (collection) => {
      collection.string('receiptId', { length: 36 }).nullable();
      collection.index(['receiptId'], { name: 'crm_payments_receipt' });
    });
    // The columns read as the driver gives them: text, or a number.
    const text = (value: unknown): string =>
      typeof value === 'string'
        ? value
        : typeof value === 'number' || typeof value === 'bigint'
          ? String(value)
          : '';
    const documents = await query
      .selectFrom('crmSalesDocuments')
      .select(['id', 'currency', 'total'])
      .execute();
    const known = new Map(
      documents.map((document) => [
        text(document.id),
        {
          currency: text(document.currency),
          total: Number(document.total) || 0,
        },
      ]),
    );
    const payments = await query
      .selectFrom('crmPayments')
      .select(['salesDocumentId', 'amount', 'currency'])
      .where('salesDocumentId', 'is not', null)
      .execute();
    const received = new Map<string, number>();
    for (const payment of payments) {
      const id = text(payment.salesDocumentId);
      const document = known.get(id);
      if (!document) continue;
      if (text(payment.currency) !== document.currency) continue;
      const amount = Number(payment.amount);
      if (!Number.isFinite(amount)) continue;
      received.set(id, (received.get(id) ?? 0) + amount);
    }
    for (const [id, paidAmount] of received) {
      const total = known.get(id)?.total ?? 0;
      const paymentStatus =
        paidAmount <= 0
          ? 'unpaid'
          : Math.abs(paidAmount - total) <= 0.01
            ? 'paid'
            : paidAmount < total
              ? 'partial'
              : 'overpaid';
      await query
        .updateTable('crmSalesDocuments')
        .set({ paidAmount, paymentStatus })
        .where('id', '=', id)
        .execute();
    }
  },
  async down({ builder }: MigrationContext): Promise<void> {
    // The index first, in its own change: a change drops its fields before
    // its indexes, and SQLite takes an index with its column.
    await builder.alterCollection('crmPayments', (collection) => {
      collection.dropIndex('crm_payments_receipt');
    });
    await builder.alterCollection('crmPayments', (collection) => {
      collection.dropField('receiptId');
    });
    await builder.alterCollection('crmSalesDocuments', (collection) => {
      collection.dropField('paymentStatus');
      collection.dropField('paidAmount');
    });
  },
});

export default migration;
