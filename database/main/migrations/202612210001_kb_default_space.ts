import {
  defineMigration,
  type MigrationContext,
  type MigrationDefinition,
} from '@nocobase/db';

// The knowledge base plugin (server/plugins.ts) mounts its page at
// /knowledge and asks the application for a space: with none, the page
// answers "No such knowledge space" and shows nothing. The application's
// default space is the plugin's default scope ('default', no scope id), so
// every deployment starts with one instead of needing a hand-written row.
//
// down removes it only while it holds no documents: a space's documents are
// deleted with it (kb_docs' foreign key cascades), and rolling back this
// migration must not destroy documents someone wrote.

const migration: MigrationDefinition = defineMigration({
  name: '202612210001_kb_default_space',
  async up({ query }: MigrationContext): Promise<void> {
    const existing = await query
      .selectFrom('kbSpaces')
      .select('id')
      .where('scope', '=', 'default')
      .where('scopeId', '=', '')
      .executeTakeFirst();
    if (existing) return;
    const now = new Date();
    await query
      .insertInto('kbSpaces')
      .values({
        id: 'default',
        scope: 'default',
        scopeId: '',
        settings: JSON.stringify({}),
        createdAt: now,
        updatedAt: now,
      })
      .execute();
  },
  async down({ query }: MigrationContext): Promise<void> {
    const held = await query
      .selectFrom('kbDocs')
      .select('id')
      .where('spaceId', '=', 'default')
      .executeTakeFirst();
    if (held) return;
    await query
      .deleteFrom('kbSpaces')
      .where('id', '=', 'default')
      .execute();
  },
});

export default migration;
