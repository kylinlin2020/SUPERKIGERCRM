import {
  defineMigration,
  type MigrationContext,
  type MigrationDefinition,
} from '@nocobase/db';

// The sales document an approval was submitted for (server/providers/crm/
// sales-documents.ts): its submitApproval names the document on the
// approval it creates, and a decision on that approval writes back to the
// document's status (server/providers/crm/approvals.ts). An approval raised
// on its own leaves it empty, so the column is nullable, indexed as every
// link column is.
const migration: MigrationDefinition = defineMigration({
  name: '202612190003_crm_approval_sales_document',
  async up({ builder }: MigrationContext): Promise<void> {
    await builder.alterCollection('crmApprovals', (collection) => {
      collection.string('salesDocumentId', { length: 36 }).nullable();
      collection.index(['salesDocumentId'], {
        name: 'crm_approvals_sales_document',
      });
    });
  },
  async down({ builder }: MigrationContext): Promise<void> {
    await builder.alterCollection('crmApprovals', (collection) => {
      collection.dropIndex('crm_approvals_sales_document');
    });
    await builder.alterCollection('crmApprovals', (collection) => {
      collection.dropField('salesDocumentId');
    });
  },
});

export default migration;
