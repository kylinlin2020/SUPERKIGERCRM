import { randomUUID } from 'node:crypto';
import { definitions, toText } from '../../../server/providers/crm/schema.js';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { demoMailLanguage } from '../../../server/providers/crm/demo-mail.js';
import { roleKey } from '../../../server/providers/crm/authorization.js';
import {
  CrmService,
  type CrmMessage,
} from '../../../server/providers/crm/service.js';
import { defaultSettings } from '../../../server/providers/crm/schema.js';
import { jsonValue } from '../../../server/providers/crm/values.js';
import {
  DEMO_MARKER,
  cleanupDemoArtifacts,
  demoAccountsIn,
  populateDemo,
} from '../../../server/providers/crm/demo.js';
import type {} from '@nocobase/app-server/application';
import {
  actor,
  database,
  deletedMedia,
  passwordResets,
  service,
  whatsapp,
  startCrmServer,
} from '../../helpers/crm-server.js';
import {
  demoPlugins,
  discardDemo,
  importDemo,
  readDemoManifest,
} from '../../helpers/crm-demo.js';

startCrmServer();

describe('demo dataset', () => {
  // The import sets business settings (demoSettings); the tests after these
  // find them as they were.
  let settingsBefore: Awaited<ReturnType<CrmService['settings']>>;
  beforeAll(async () => {
    settingsBefore = await service.settings();
  });
  afterAll(async () => {
    await service.saveSettings(actor('admin'), {
      currency: settingsBefore.currency,
      timeZone: settingsBefore.timeZone,
      aiLanguage: settingsBefore.aiLanguage,
      businessGuidance: settingsBefore.businessGuidance,
      documentProfile: settingsBefore.documentProfile,
    });
  });
  it('undoes a failed import after connecting mailboxes, uploading media and creating chats', async () => {
    const role = roleKey('sales-manager');
    const managers = async () =>
      (await service.authz.permissionSets.listAssignments(role)).filter(
        (a) => a.subject.type === 'user' && a.subject.id === 'admin',
      );
    expect(await managers()).toEqual([]);
    const files = async () =>
      (await database.query().selectFrom('crmFiles').select('id').execute())
        .map((f) => toText(f.id))
        .sort();
    const before = await files();
    const connected: string[] = [];
    const removed: string[] = [];
    const chats: string[] = [];
    const remove = vi.fn(async (_ids: readonly string[]) => undefined);
    // What the import had done when it failed: the manager role granted
    // and the media uploaded, so their removal below is shown, not assumed.
    let grantedAtFailure: Awaited<ReturnType<typeof managers>> = [];
    let filesAtFailure: string[] = [];
    await expect(
      populateDemo(
        service,
        service.authz,
        actor('admin'),
        demoPlugins().demoAccounts,
        'en-US',
        {
          async connect(userId) {
            connected.push(userId);
            return userId;
          },
          async remove(_userId, id) {
            removed.push(id);
          },
        },
        {
          async create() {
            const id = randomUUID();
            chats.push(id);
            return id;
          },
          remove,
        },
        whatsapp,
        {
          progress: async (fraction) => {
            if (fraction !== 0.99) return;
            grantedAtFailure = await managers();
            filesAtFailure = await files();
            throw new Error('Final checkpoint failed');
          },
        },
      ),
    ).rejects.toThrow('Final checkpoint failed');
    expect(grantedAtFailure).toHaveLength(1);
    expect(filesAtFailure.length).toBeGreaterThan(before.length);
    expect(filesAtFailure).toEqual(expect.arrayContaining(before));
    expect(connected.length).toBeGreaterThan(0);
    expect(removed).toEqual(connected);
    expect(chats.length).toBeGreaterThan(0);
    expect(remove).toHaveBeenCalledWith(chats);
    expect(demoMailLanguage()).toBeUndefined();
    expect(await files()).toEqual(before);
    expect(await managers()).toEqual([]);
    expect(
      await database
        .query()
        .selectFrom('crmSettings')
        .select('id')
        .where('id', 'in', [DEMO_MARKER, 'demo-mail'])
        .execute(),
    ).toEqual([]);
  }, 120000);

  it('preserves an existing manager and cleans a demo upload even without a message', async () => {
    const role = roleKey('sales-manager');
    const subject = { type: 'user' as const, id: 'manager' };
    const assigned = async () =>
      (await service.authz.permissionSets.listAssignments(role)).some(
        (a) => a.subject.type === 'user' && a.subject.id === subject.id,
      );
    expect(await assigned()).toBe(true);
    const id = await whatsapp.storeFile(
      new File(['sample'], 'orphan.txt', { type: 'text/plain' }),
    );
    await cleanupDemoArtifacts(
      service,
      {
        version: 8,
        label: 'Interrupted',
        createdAt: new Date().toISOString(),
        businessDate: '2026-10-01',
        ownerId: subject.id,
        records: [],
        whatsapp: { numberIds: [], customerIds: [], fileIds: [id] },
      },
      undefined,
      undefined,
      whatsapp,
    );
    expect(deletedMedia).toHaveBeenCalledWith(`wa/${id}`);
    expect(
      await database
        .query()
        .selectFrom('crmFiles')
        .select('id')
        .where('id', '=', id)
        .executeTakeFirst(),
    ).toBeUndefined();
    expect(await assigned()).toBe(true);
  });

  it('enables a demo account disabled since, and reuses an existing account with a demo username', async () => {
    // A demo account someone disabled, and someone's real account that
    // happens to have a demo username. An earlier Chinese import made the
    // demo account; without one, it is made here as such an import would.
    const query = database.query();
    const earlier = await query
      .selectFrom('user')
      .select('id')
      .where('username', '=', 'liming')
      .executeTakeFirst();
    const limingId = earlier ? toText(earlier.id) : 'disabled-liming';
    if (earlier)
      await query
        .updateTable('user')
        .set({ disabledAt: new Date().toISOString() })
        .where('id', '=', limingId)
        .execute();
    else
      await query
        .insertInto('user')
        .values({
          id: limingId,
          name: '李明',
          username: 'liming',
          email: 'liming@demo.example',
          disabledAt: new Date().toISOString(),
        })
        .execute();
    expect(
      (await service.users(actor('admin'))).find((u) => u.id === limingId),
    ).toMatchObject({ disabled: true });
    await query
      .updateTable('user')
      .set({ username: 'zhaomin-old' })
      .where('username', '=', 'zhaomin')
      .execute();
    await query
      .insertInto('user')
      .values({
        id: 'real-zhaomin',
        name: '赵敏',
        username: 'zhaomin',
        email: 'zhaomin@company.example',
      })
      .execute();
    passwordResets.length = 0;
    await importDemo();
    const users = await service.users(actor('admin'));
    expect(users.filter((u) => u.username === 'liming')).toEqual([
      expect.objectContaining({ id: limingId, disabled: false }),
    ]);
    expect(passwordResets).toContain('real-zhaomin');
    expect(users.find((u) => u.id === 'real-zhaomin')).toMatchObject({
      disabled: false,
    });
    await discardDemo();
  }, 120000);

  it('imports the same story in English, with English demo accounts', async () => {
    // The Chinese dataset first, imported and taken back: its records are
    // counted, and it leaves the Shanghai time zone and the Chinese AI
    // language behind.
    await importDemo();
    const chineseRecords = (await readDemoManifest()).records.length;
    await discardDemo();
    // The currency back at its default is set; the Shanghai time zone and
    // the Chinese AI language the earlier import left are no longer
    // defaults and stay.
    // The guidance back at the shipped template too.
    await service.saveSettings(actor('admin'), {
      currency: defaultSettings.currency,
      businessGuidance: '',
    });
    // The team's month of notifications, sent through the CRM's delivery
    // and dated by the in-app plugin's stand-in.
    const delivered: CrmMessage[] = [];
    const dated: { key: string; at: string; readAt: string | null }[] = [];
    const deliver = service.deliver;
    service.deliver = async (message) => {
      delivered.push(message);
      return true;
    };
    try {
      await importDemo('en-US', {
        inbox: {
          removeOrphans: async () => undefined,
          backdate: async (entries) => {
            dated.push(...entries);
          },
        },
      });
    } finally {
      service.deliver = deliver;
    }
    const status = await readDemoManifest();
    expect(status.language).toBe('en-US');
    // Each of the kinds the dataset's past month holds, about its own
    // records, dated within the month, oldest first, and read a few hours
    // after but for those since yesterday; the importer is never told of a
    // record given to them, and the three sent now are not redated.
    const demoRecordIds = new Set(status.records.map((r) => r.id));
    const month = delivered.filter((message) =>
      dated.some((entry) => entry.key === message.key),
    );
    expect(dated.length).toBeGreaterThan(40);
    expect(month).toHaveLength(dated.length);
    expect(new Set(month.map((message) => message.event))).toEqual(
      new Set([
        'starting',
        'replied',
        'pending',
        'approved',
        'signal',
        'assigned',
        // The lead pool's: the day-before warnings and the recalls.
        'poolSoon',
        'pooled',
      ]),
    );
    expect(month.every((message) => demoRecordIds.has(message.recordId))).toBe(
      true,
    );
    // The importer is among those whose lead the recall took back, at its
    // last pass, and among those warned that a quiet lead of theirs goes
    // back at the next; both still unread (the warning before the recall
    // too when it came since yesterday), and keyed as the recall's own
    // pass keys them, so the pass sends no second.
    const importerPool = month.filter(
      (message) =>
        (message.event === 'poolSoon' || message.event === 'pooled') &&
        message.recipientId === 'admin',
    );
    expect(importerPool.map((message) => message.event).sort()).toEqual([
      'poolSoon',
      'poolSoon',
      'pooled',
    ]);
    for (const message of importerPool)
      expect(message.key).toMatch(
        /^lead-pool:[^:]+:(poolSoon:admin:\d+|pooled:admin:[\d-]+T[\d:.]+Z)$/u,
      );
    const unreadOf = (event: string): string[] =>
      importerPool
        .filter(
          (message) =>
            message.event === event &&
            dated.find((entry) => entry.key === message.key)?.readAt === null,
        )
        .map((message) => message.recordId);
    const recalledLead = unreadOf('pooled');
    expect(recalledLead).toHaveLength(1);
    expect(
      unreadOf('poolSoon').filter((id) => !recalledLead.includes(id)),
    ).toHaveLength(1);
    expect(
      month.some(
        (message) =>
          message.event === 'assigned' && message.recipientId === 'admin',
      ),
    ).toBe(false);
    expect(delivered.length - month.length).toBe(3);
    const now = Date.now();
    for (const entry of dated) {
      expect(Date.parse(entry.at)).toBeLessThan(now);
      expect(Date.parse(entry.at)).toBeGreaterThan(now - 32 * 86400000);
      if (entry.readAt)
        expect(Date.parse(entry.readAt)).toBeGreaterThan(Date.parse(entry.at));
    }
    expect(dated.map((entry) => entry.at)).toEqual(
      [...dated.map((entry) => entry.at)].sort(),
    );
    const unread = dated.filter((entry) => !entry.readAt).length;
    expect(unread).toBeGreaterThan(0);
    expect(unread).toBeLessThan(dated.length / 3);
    expect(status.settings).toEqual(['currency', 'businessGuidance']);
    expect((await service.settings()).businessGuidance).toContain(
      'Company: Loomstack',
    );
    expect(await service.settings()).toMatchObject({
      currency: 'CNY',
      timeZone: 'Asia/Shanghai',
      aiLanguage: 'zh-CN',
    });
    // The same records as the Chinese dataset, none of them in Chinese.
    expect(status.records.length).toBe(chineseRecords);
    const manifest = status;
    const ids = manifest.records.map((r) => r.id);
    const tables = [
      ...new Set(
        manifest.records.map(
          (r) => definitions[r.entity as keyof typeof definitions].table,
        ),
      ),
      'crmHistory',
    ];
    for (const table of tables) {
      const rows = await database
        .query()
        .selectFrom(table)
        .selectAll()
        .where(table === 'crmHistory' ? 'recordId' : 'id', 'in', ids)
        .execute();
      expect(rows.length).toBeGreaterThan(0);
      expect(`${table}: ${JSON.stringify(rows)}`).not.toMatch(
        /\p{Script=Han}/u,
      );
    }
    // Its companies' nine signals too, their titles, summaries and sources
    // in English.
    const signalRows = await database
      .query()
      .selectFrom('crmSignals')
      .selectAll()
      .where('companyId', 'in', ids)
      .execute();
    expect(signalRows).toHaveLength(9);
    expect(JSON.stringify(signalRows)).not.toMatch(/\p{Script=Han}/u);
    // The English companies are its own, created by the import, and the
    // Chinese ones keep their names.
    const users = await service.users(actor('admin'));
    const daniel = users.find((u) => u.username === 'daniel');
    expect(daniel?.name).toBe('Daniel Brooks');
    expect(daniel?.roles).toEqual(['sales-manager']);
    expect(users.find((u) => u.username === 'liming')?.name).toBe('李明');
    for (const account of demoAccountsIn('en-US'))
      expect(users.some((u) => u.username === account.username)).toBe(true);
    // Its custom fields, one of each type, turned off, in English and
    // filled on its companies and contacts; none named after a chat app.
    const fields = await service.customFields();
    expect(fields.companies.map((f) => [f.label, f.type])).toEqual([
      ['Tax ID', 'text'],
      ['Relationship background', 'textarea'],
      ['Annual IT budget (CNY k)', 'number'],
      ['First contact date', 'date'],
      ['Account tier', 'select'],
      ['Modules of interest', 'multi'],
      ['RFP link', 'url'],
    ]);
    expect(fields.contacts.map((f) => f.label)).toContain('Preferred name');
    expect(
      [...fields.companies, ...fields.contacts].every((f) => f.archived),
    ).toBe(true);
    const valuesOf = async (table: 'crmCompanies' | 'crmContacts') =>
      (
        await database
          .query()
          .selectFrom(table)
          .select('customFields')
          .execute()
      ).map((row) => jsonValue(row.customFields) as Record<string, unknown>);
    const companyValues = await valuesOf('crmCompanies');
    expect(companyValues.every((v) => v && v.cf_dmco0005)).toBe(true);
    // A background for every company but one nobody there has been met at.
    expect(companyValues.filter((v) => !v.cf_dmco0002).length).toBeLessThan(
      companyValues.length / 5,
    );
    expect(
      companyValues.filter((v) =>
        /^91\d{6}[0-9A-Z]{10}$/u.test(toText(v.cf_dmco0001)),
      ).length,
    ).toBeGreaterThan(companyValues.length / 2);
    const contactValues = await valuesOf('crmContacts');
    expect(contactValues.every((v) => v && v.cf_dmct0004)).toBe(true);
    expect(JSON.stringify([fields, companyValues, contactValues])).not.toMatch(
      /\p{Script=Han}|WeChat/u,
    );
    await discardDemo();
    // Taken back with the dataset.
    const after = await service.customFields();
    expect([...after.companies, ...after.contacts]).toEqual([]);
    await service.saveSettings(actor('admin'), { businessGuidance: '' });
  }, 120000);
  it('imports the trade records and takes them back with the dataset', async () => {
    const tables = [
      'crmProducts',
      'crmExchangeRates',
      'crmSalesDocuments',
      'crmPayments',
    ];
    const rows = async (): Promise<Record<string, number>> =>
      Object.fromEntries(
        await Promise.all(
          tables.map(async (table) => [
            table,
            (await database.query().selectFrom(table).select('id').execute())
              .length,
          ]),
        ),
      );
    const before = await rows();
    await importDemo();
    const manifest = await readDemoManifest();
    const entities = new Set(manifest.records.map((record) => record.entity));
    for (const entity of [
      'products',
      'exchangeRates',
      'salesDocuments',
      'payments',
      'approvals',
    ])
      expect([entity, entities.has(entity)]).toEqual([entity, true]);
    const after = await rows();
    for (const table of tables)
      expect([table, after[table] > before[table]]).toEqual([table, true]);
    // The manifest records them, so the removal takes every one back.
    await discardDemo();
    expect(await rows()).toEqual(before);
  }, 120000);
});

describe("a record's timeline and its tasks", () => {
  it('refuses an import started beside another, leaving one dataset', async () => {
    const count = async (entity: string): Promise<number> =>
      (await service.list(actor('admin'), entity as never, { pageSize: 1 }))
        .total;
    const companies = await count('companies');
    // A double click on the confirmation: both requests at once.
    const outcomes = await Promise.allSettled([importDemo(), importDemo()]);
    expect(outcomes.map((outcome) => outcome.status).sort()).toEqual([
      'fulfilled',
      'rejected',
    ]);
    expect(await count('companies')).toBe(companies + 28);
    await discardDemo();
    expect(await count('companies')).toBe(companies);
  });
  it('takes back an import cut off mid-way before importing again, from what its claim recorded', async () => {
    const count = async (entity: string): Promise<number> =>
      (await service.list(actor('admin'), entity as never, { pageSize: 1 }))
        .total;
    const companies = await count('companies');
    // What an import stopped mid-way leaves: a company it wrote, recorded in
    // its claim, last moved on long ago.
    const left = await service.save(actor('manager'), 'companies', {
      name: 'Left Behind Ltd',
    });
    const longAgo = new Date(Date.now() - 11 * 60 * 1000);
    await database
      .query()
      .insertInto('crmSettings')
      .values({
        id: DEMO_MARKER,
        value: JSON.stringify({
          version: 8,
          importing: true,
          records: [
            { entity: 'companies', id: left.id, name: 'Left Behind Ltd' },
          ],
        }),
        updatedAt: longAgo,
      })
      .execute();
    // Under way no more: a new import takes it back.
    await importDemo();
    expect(await count('companies')).toBe(companies + 28);
    await expect(
      service.get(actor('manager'), 'companies', toText(left.id)),
    ).rejects.toMatchObject({ code: 'notFound' });
    await discardDemo();
    expect(await count('companies')).toBe(companies);
  });
});
