import {
  defineMigration,
  type MigrationContext,
  type MigrationDefinition,
} from '@nocobase/db';

// Drops the CRM's own outbox (`crmOutbox`). Since 1.0.0-beta.93 every message
// the CRM sends is a notification kind sent with the Notification plugin's
// notify() as soon as its change commits, and the first pass after that
// release started sent what the outbox still held; the table was kept only for
// the inbox's detail of notifications sent before then, which now shows their
// record alone (their title, body and link are the in-app plugin's). An
// installation upgrading straight from before 1.0.0-beta.93 loses the messages
// still queued at that moment.
//
// `down` creates the table again as it last was, empty: the rows are not kept
// anywhere.
const migration: MigrationDefinition = defineMigration({
  name: '202612010001_crm_drop_outbox',
  async up({ builder }: MigrationContext): Promise<void> {
    await builder.dropCollection('crmOutbox');
  },
  async down({ builder }: MigrationContext): Promise<void> {
    await builder.createCollection('crmOutbox', (c) => {
      c.string('id', { length: 191, nullable: false });
      c.primary('id');
      c.string('recipientId', { length: 64, nullable: false });
      c.string('entity');
      c.string('recordId');
      c.string('event');
      c.string('name');
      c.string('status', { nullable: false });
      c.datetimeTz('createdAt', { nullable: false });
      c.datetimeTz('claimedAt');
      c.string('notificationId');
      c.text('error');
      c.string('actorId', { length: 64 });
    });
  },
});

export default migration;
