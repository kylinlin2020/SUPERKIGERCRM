import {
  defineMigration,
  type MigrationContext,
  type MigrationDefinition,
} from '@nocobase/db';

// A lead's custom values: its contact's and its company's custom fields,
// held as one JSON object keyed by field key until the lead is converted,
// when each goes to the contact or the company
// (server/providers/crm/custom-fields.ts).
const migration: MigrationDefinition = defineMigration({
  name: '202612180002_crm_lead_custom_fields',
  async up({ builder }: MigrationContext): Promise<void> {
    await builder.alterCollection('crmLeads', (collection) => {
      collection.json('customFields').nullable();
    });
  },
  async down({ builder }: MigrationContext): Promise<void> {
    await builder.alterCollection('crmLeads', (collection) => {
      collection.dropField('customFields');
    });
  },
});

export default migration;
