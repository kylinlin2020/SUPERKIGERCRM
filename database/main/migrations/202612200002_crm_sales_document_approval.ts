import {
  defineMigration,
  type MigrationContext,
  type MigrationDefinition,
} from '@nocobase/db';

// The approval a sales document is currently submitted for
// (server/providers/crm/sales-documents.ts): submitApproval names it, and a
// decision on it writes back to the document's status only while it is the
// current one (server/providers/crm/approvals.ts). An approval from an
// earlier submission, submitted again or decided late, must not overwrite
// what a newer one decided.
//
// Existing documents are given the newest approval linked to them, which is
// what "current" meant before the column existed: the approval a decision
// on them would have written back from.
const migration: MigrationDefinition = defineMigration({
  name: '202612200002_crm_sales_document_approval',
  async up({ builder, query }: MigrationContext): Promise<void> {
    await builder.alterCollection('crmSalesDocuments', (collection) => {
      collection.string('approvalId', { length: 36 }).nullable();
    });
    // The approvals linked to a document, oldest first, so the last of each
    // document is its newest.
    const linked = await query
      .selectFrom('crmApprovals')
      .select(['id', 'salesDocumentId', 'createdAt'])
      .where('salesDocumentId', 'is not', null)
      .orderBy('createdAt')
      .orderBy('id')
      .execute();
    // The columns read as the driver gives them: text, or a number an id
    // never is.
    const text = (value: unknown): string =>
      typeof value === 'string'
        ? value
        : typeof value === 'number' || typeof value === 'bigint'
          ? String(value)
          : '';
    const current = new Map<string, string>();
    for (const approval of linked)
      current.set(text(approval.salesDocumentId), text(approval.id));
    for (const [documentId, approvalId] of current)
      if (documentId && approvalId)
        await query
          .updateTable('crmSalesDocuments')
          .set({ approvalId })
          .where('id', '=', documentId)
          .execute();
  },
  async down({ builder }: MigrationContext): Promise<void> {
    await builder.alterCollection('crmSalesDocuments', (collection) => {
      collection.dropField('approvalId');
    });
  },
});

export default migration;
