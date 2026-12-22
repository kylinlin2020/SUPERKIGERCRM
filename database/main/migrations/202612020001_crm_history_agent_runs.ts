import {
  defineMigration,
  type MigrationContext,
  type MigrationDefinition,
} from '@nocobase/db';

// The Agents page counts and pages an agent's runs over its whole history
// (server/providers/crm/agents.ts): the `ai` entries of one kind of record,
// newest first. Without this index every count read the whole change
// history, which keeps every field change, comment and mail line as well.
const migration: MigrationDefinition = defineMigration({
  name: '202612020001_crm_history_agent_runs',
  async up({ builder }: MigrationContext): Promise<void> {
    await builder.alterCollection('crmHistory', (collection) => {
      collection.index(['entity', 'action', 'createdAt'], {
        name: 'crm_history_entity_action_created',
      });
    });
  },
  async down({ builder }: MigrationContext): Promise<void> {
    await builder.alterCollection('crmHistory', (collection) => {
      collection.dropIndex('crm_history_entity_action_created');
    });
  },
});

export default migration;
