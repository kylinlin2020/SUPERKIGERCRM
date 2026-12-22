import { createEphemeralDatabase } from '../../setup/ephemeral-database.js';
import { toText } from '../../../server/providers/crm/schema.js';
import geographyMigration from '../../../database/main/migrations/202609100001_crm_geography_codes.js';
import legacyTimestampsMigration from '../../../database/main/migrations/202609200001_legacy_epoch_timestamps.js';
import { expect, it } from 'vitest';
import { resolve } from 'node:path';
import { type Row } from '@nocobase/db';
import { testDatabaseDialect } from '@nocobase/app-testing/server';
import { actor, service, startCrmServer } from '../../helpers/crm-server.js';

startCrmServer();

it('maps legacy industry and country text to codes and back', async () => {
  const test = await createEphemeralDatabase();
  const isolated = test.database;
  try {
    const migrator = isolated.createMigrator({
      directory: resolve('database/main/migrations'),
      packageName: 'crm',
    });
    // Before accounts became companies, the table the migration remaps.
    await migrator.upTo('202610080003_crm_record_notes_to_timeline');
    const query = isolated.query();
    await query
      .insertInto('crmAccounts')
      .values({
        id: 'legacy',
        name: 'Legacy Co',
        ownerId: 'rep',
        createdById: 'rep',
        source: 'website',
        status: 'prospect',
        industry: 'Software',
        country: 'China',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      })
      .execute();
    const read = async (): Promise<Row | undefined> =>
      query
        .selectFrom('crmAccounts')
        .select(['industry', 'country'])
        .where('id', '=', 'legacy')
        .executeTakeFirst();
    const context = { query, builder: isolated.builder() };
    await geographyMigration.up(context as never);
    expect(await read()).toMatchObject({
      industry: 'technology',
      country: 'CN',
    });
    await geographyMigration.down?.(context as never);
    expect(await read()).toMatchObject({
      industry: 'Software',
      country: 'China',
    });
  } finally {
    await test.destroy();
  }
});
it('rejects country and subdivision values outside ISO 3166', async () => {
  await expect(
    service.save(actor('rep'), 'leads', {
      name: 'Bad country',
      country: 'Neverland',
    }),
  ).rejects.toMatchObject({ code: 'invalidInput', field: 'country' });
  // A real subdivision, but not one of this country's.
  await expect(
    service.save(actor('rep'), 'leads', {
      name: 'Mismatched subdivision',
      country: 'CN',
      state: 'US-NY',
    }),
  ).rejects.toMatchObject({ code: 'invalidInput', field: 'state' });
  await expect(
    service.save(actor('rep'), 'leads', {
      name: 'Subdivision without country',
      state: 'CN-11',
    }),
  ).rejects.toMatchObject({ code: 'invalidInput', field: 'state' });
  const lead = await service.save(actor('rep'), 'leads', {
    name: 'Valid geography',
    country: 'CN',
    state: 'CN-11',
    city: 'Beijing',
    industry: 'technology',
  });
  // City is free text and deliberately unconstrained.
  expect(lead).toMatchObject({
    country: 'CN',
    state: 'CN-11',
    city: 'Beijing',
  });
});
it('reverses the CRM migration on a real database', async () => {
  const test = await createEphemeralDatabase();
  const isolated = test.database;
  try {
    const migrator = isolated.createMigrator({
      directory: resolve('database/main/migrations'),
      packageName: 'crm',
    });
    expect(
      (await migrator.upTo('202609300002_crm_history_note_edits')).executed,
    ).toHaveLength(30);
    // An activity saved as a no-show before that status went.
    const at = new Date().toISOString();
    const activity = (values: Record<string, unknown>) =>
      isolated
        .query()
        .insertInto('crmActivities')
        .values({
          ownerId: 'rep',
          startAt: at,
          endAt: at,
          createdById: 'rep',
          createdAt: at,
          updatedAt: at,
          ...values,
        })
        .execute();
    await activity({
      id: 'no-show',
      type: 'call',
      name: 'Missed call',
      status: 'noShow',
    });
    expect(
      (await migrator.upTo('202610060001_create_device_code')).executed,
    ).toEqual([
      '202610020001_crm_activities_no_show_cancelled',
      '202610020002_crm_activities_end_optional',
      '202610030001_crm_phone_numbers',
      // The template's device authorization table (template 1.0.0-beta.56).
      '202610060001_create_device_code',
    ]);
    // An activity may now have no end ...
    await activity({
      id: 'no-end',
      type: 'email',
      name: 'Quick email',
      status: 'planned',
      endAt: null,
    });
    // ... and a no-show is cancelled now.
    expect(
      await isolated
        .query()
        .selectFrom('crmActivities')
        .select('status')
        .where('id', '=', 'no-show')
        .executeTakeFirst(),
    ).toEqual({ status: 'cancelled' });
    expect(await isolated.builder().hasCollection('crmLeads')).toBe(true);
    // A note's edit time, from 202609300002_crm_history_note_edits.
    expect(
      await isolated
        .query()
        .selectFrom('crmHistory')
        .select('editedAt')
        .execute(),
    ).toEqual([]);
    // Activities give way to tasks, starting empty, and the timeline takes
    // entries brought in from mail.
    expect(
      (await migrator.upTo('202610080002_crm_history_sources')).executed,
    ).toEqual(['202610080001_crm_tasks', '202610080002_crm_history_sources']);
    expect(await isolated.builder().hasCollection('crmActivities')).toBe(false);
    expect(
      await isolated.query().selectFrom('crmTasks').select('id').execute(),
    ).toEqual([]);
    // A task needs no due time.
    await isolated
      .query()
      .insertInto('crmTasks')
      .values({
        id: 'undated',
        name: 'Send the case study',
        status: 'open',
        ownerId: 'rep',
        createdById: 'rep',
        createdAt: at,
        updatedAt: at,
      })
      .execute();
    await isolated
      .query()
      .insertInto('crmHistory')
      .values({
        id: 'mail-entry',
        entity: 'leads',
        recordId: 'lead',
        actorId: 'rep',
        action: 'mail',
        changes: '{}',
        sourceKey: 'account:conversation',
        occurredAt: at,
        createdAt: at,
      })
      .execute();
    // An account's and a contact's Notes field becomes a note in their
    // timelines, written by the owner at the record's last change, and the
    // column goes; down puts it back.
    await isolated
      .query()
      .insertInto('crmAccounts')
      .values({
        id: 'account',
        name: 'Noted account',
        ownerId: 'rep',
        createdById: 'manager',
        createdAt: at,
        updatedAt: at,
        status: 'customer',
        source: 'website',
        notes: 'Moved to a competitor.',
      })
      .execute();
    await isolated
      .query()
      .insertInto('crmContacts')
      .values({
        id: 'contact',
        name: 'Noted contact',
        accountId: 'account',
        ownerId: 'rep',
        createdById: 'rep',
        createdAt: at,
        updatedAt: at,
        notes: '  ',
      })
      .execute();
    expect(
      (await migrator.upTo('202610080003_crm_record_notes_to_timeline'))
        .executed,
    ).toEqual(['202610080003_crm_record_notes_to_timeline']);
    const moved = await isolated
      .query()
      .selectFrom('crmHistory')
      .select(['entity', 'recordId', 'actorId', 'action', 'changes'])
      .where('action', '=', 'note')
      .execute();
    expect(moved).toHaveLength(1);
    expect(moved[0]).toMatchObject({
      entity: 'accounts',
      recordId: 'account',
      actorId: 'rep',
    });
    expect(JSON.stringify(moved[0].changes)).toContain(
      'Moved to a competitor.',
    );
    expect(
      Object.keys(
        (await isolated
          .query()
          .selectFrom('crmAccounts')
          .selectAll()
          .executeTakeFirstOrThrow()) as object,
      ),
    ).not.toContain('notes');
    // Accounts become companies on the whole schema, and back.
    expect(
      (await migrator.upTo('202610100001_crm_companies')).executed,
    ).toEqual(['202610100001_crm_companies']);
    expect(
      await isolated
        .query()
        .selectFrom('crmContacts')
        .select(['companyId'])
        .executeTakeFirstOrThrow(),
    ).toEqual({ companyId: 'account' });
    expect(
      await isolated
        .query()
        .selectFrom('crmHistory')
        .select(['entity'])
        .where('action', '=', 'note')
        .execute(),
    ).toEqual([{ entity: 'companies' }]);
    // A note may reply to another: the replies go with the column, back.
    expect(
      (await migrator.upTo('202610100002_crm_history_reply_to')).executed,
    ).toEqual(['202610100002_crm_history_reply_to']);
    const [kept] = await isolated
      .query()
      .selectFrom('crmHistory')
      .select(['id', 'entity', 'recordId'])
      .where('action', '=', 'note')
      .execute();
    await isolated
      .query()
      .insertInto('crmHistory')
      .values({
        id: 'reply',
        entity: kept.entity,
        recordId: kept.recordId,
        actorId: 'rep',
        action: 'note',
        changes: JSON.stringify({ text: 'Agreed.' }),
        replyToId: kept.id,
        createdAt: at,
      })
      .execute();
    // Notes become comments, their edits and merges' counts with them, and
    // back.
    await isolated
      .query()
      .insertInto('crmHistory')
      .values([
        {
          id: 'note-edit',
          entity: kept.entity,
          recordId: kept.recordId,
          actorId: 'rep',
          action: 'noteEdited',
          changes: JSON.stringify({ text: 'Agreed.', noteId: 'reply' }),
          createdAt: at,
        },
        {
          id: 'merge',
          entity: kept.entity,
          recordId: kept.recordId,
          actorId: 'rep',
          action: 'merged',
          changes: JSON.stringify({ lead: {}, tasks: 1, notes: 2 }),
          createdAt: at,
        },
      ])
      .execute();
    const actions = async () =>
      (
        await isolated
          .query()
          .selectFrom('crmHistory')
          .select(['id', 'action', 'changes'])
          .where('id', 'in', ['reply', 'note-edit', 'merge'])
          .orderBy('id')
          .execute()
      ).map((row) => [row.id, row.action, JSON.parse(toText(row.changes))]);
    expect((await migrator.upTo('202610100003_crm_comments')).executed).toEqual(
      ['202610100003_crm_comments'],
    );
    expect(await actions()).toEqual([
      ['merge', 'merged', { lead: {}, tasks: 1, comments: 2 }],
      ['note-edit', 'commentEdited', { text: 'Agreed.', commentId: 'reply' }],
      ['reply', 'comment', { text: 'Agreed.' }],
    ]);
    expect((await migrator.rollback()).rolledBack).toEqual([
      '202610100003_crm_comments',
    ]);
    expect(await actions()).toEqual([
      ['merge', 'merged', { lead: {}, tasks: 1, notes: 2 }],
      ['note-edit', 'noteEdited', { text: 'Agreed.', noteId: 'reply' }],
      ['reply', 'note', { text: 'Agreed.' }],
    ]);
    await isolated
      .query()
      .deleteFrom('crmHistory')
      .where('id', 'in', ['note-edit', 'merge'])
      .execute();
    expect((await migrator.rollback()).rolledBack).toEqual([
      '202610100002_crm_history_reply_to',
    ]);
    expect(
      await isolated
        .query()
        .selectFrom('crmHistory')
        .select('id')
        .where('id', '=', 'reply')
        .execute(),
    ).toEqual([]);
    expect((await migrator.rollback()).rolledBack).toEqual([
      '202610100001_crm_companies',
    ]);
    expect(await isolated.builder().hasCollection('crmCompanies')).toBe(false);
    expect(
      await isolated
        .query()
        .selectFrom('crmContacts')
        .select(['accountId'])
        .executeTakeFirstOrThrow(),
    ).toEqual({ accountId: 'account' });
    expect((await migrator.rollback()).rolledBack).toEqual([
      '202610080003_crm_record_notes_to_timeline',
    ]);
    expect(
      await isolated
        .query()
        .selectFrom('crmAccounts')
        .select('notes')
        .executeTakeFirstOrThrow(),
    ).toEqual({ notes: 'Moved to a competitor.' });
    await isolated
      .query()
      .deleteFrom('crmContacts')
      .where('id', '=', 'contact')
      .execute();
    await isolated
      .query()
      .deleteFrom('crmAccounts')
      .where('id', '=', 'account')
      .execute();
    // Each run is a batch, rolled back the last one first: tasks give way
    // to an empty activities table again, without the mail entries ...
    expect((await migrator.rollback()).rolledBack).toEqual([
      '202610080002_crm_history_sources',
      '202610080001_crm_tasks',
    ]);
    expect(await isolated.builder().hasCollection('crmTasks')).toBe(false);
    expect(
      await isolated.query().selectFrom('crmHistory').select('id').execute(),
    ).toEqual([]);
    // ... where an activity without an end takes its start once the next
    // batch is rolled back.
    await activity({
      id: 'no-end',
      type: 'email',
      name: 'Quick email',
      status: 'planned',
      endAt: null,
    });
    expect((await migrator.rollback()).rolledBack).toEqual([
      '202610060001_create_device_code',
      '202610030001_crm_phone_numbers',
      '202610020002_crm_activities_end_optional',
      '202610020001_crm_activities_no_show_cancelled',
    ]);
    const filled = await isolated
      .query()
      .selectFrom('crmActivities')
      .select(['startAt', 'endAt'])
      .where('id', '=', 'no-end')
      .executeTakeFirstOrThrow();
    expect(filled.endAt).toEqual(filled.startAt);
    expect((await migrator.rollback()).rolledBack).toHaveLength(30);
    expect(await isolated.builder().hasCollection('crmLeads')).toBe(false);
    expect(await isolated.builder().hasCollection('crmAccounts')).toBe(false);
  } finally {
    await test.destroy();
  }
});
// Epoch numbers in timestamp columns are what older code left in SQLite,
// which stores whatever it is given; no other database accepts one, so
// there is nothing of the kind to rewrite there.
it.skipIf(testDatabaseDialect() !== 'sqlite')(
  'rewrites legacy epoch timestamps so repository reads succeed',
  async () => {
    const test = await createEphemeralDatabase();
    const isolated = test.database;
    try {
      const schedulerRoot = resolve(
        'node_modules/@nocobase/app-plugin-scheduler',
      );
      await isolated
        .createMigrator({
          sources: [
            {
              packageName: 'scheduler',
              directory: resolve(schedulerRoot, 'dist/database/migrations'),
            },
            {
              packageName: 'crm',
              directory: resolve('database/main/migrations'),
            },
          ],
        })
        .latest();
      const query = isolated.query();
      const started = Date.UTC(2026, 8, 13, 1, 30, 28, 587);
      // What the scheduler's first release and the CRM's first provisioning
      // wrote: a Date through the raw query builder, stored as a number.
      await query
        .insertInto('scheduleSyncLocks')
        .values({ appName: 'main', createdAt: started, updatedAt: started })
        .execute();
      await query
        .insertInto('crmSettings')
        .values({ id: 'legacy', value: '{}', updatedAt: started })
        .execute();
      await legacyTimestampsMigration.up({
        builder: isolated.builder(),
        query,
        connection: isolated.connection(),
      });
      const lock = await query
        .selectFrom('scheduleSyncLocks')
        .selectAll()
        .where('appName', '=', 'main')
        .executeTakeFirstOrThrow();
      expect(lock.createdAt).toBe('2026-09-13T01:30:28.587Z');
      expect(lock.updatedAt).toBe('2026-09-13T01:30:28.587Z');
      const setting = await query
        .selectFrom('crmSettings')
        .selectAll()
        .where('id', '=', 'legacy')
        .executeTakeFirstOrThrow();
      expect(setting.updatedAt).toBe('2026-09-13T01:30:28.587Z');
      // The scheduler now reads its lock through the repository at startup.
      const read = await isolated
        .connection()
        .repository('scheduleSyncLocks')
        .findOne({ filter: { appName: 'main' } });
      expect(read?.createdAt).toBeTruthy();
      // Already an instant: left alone on a second run.
      await legacyTimestampsMigration.up({
        builder: isolated.builder(),
        query,
        connection: isolated.connection(),
      });
      expect(
        (
          await query
            .selectFrom('crmSettings')
            .select('updatedAt')
            .where('id', '=', 'legacy')
            .executeTakeFirstOrThrow()
        ).updatedAt,
      ).toBe('2026-09-13T01:30:28.587Z');
    } finally {
      await test.destroy();
    }
  },
);
