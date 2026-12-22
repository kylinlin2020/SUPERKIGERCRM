// The demo dataset's first import, on a database no import has touched:
// it creates the demo accounts and mailboxes and sets the business
// settings, which every later import finds already there
// (tests/logic/crm/demo.test.ts).
import { leadStalled } from '../../../server/providers/crm/statistics.js';
import { toText, type Entity } from '../../../server/providers/crm/schema.js';
import { jsonValue } from '../../../server/providers/crm/values.js';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { type Row } from '@nocobase/db';
import {
  DEMO_MAIL_SECRET,
  demoMailLanguage,
} from '../../../server/providers/crm/demo-mail.js';
import {
  lastExchanges,
  upcomingTasks,
} from '../../../server/providers/crm/exchanges.js';
import { CrmService } from '../../../server/providers/crm/service.js';
import { defaultSettings } from '../../../server/providers/crm/schema.js';
import { pendingDecisions } from '../../../server/providers/crm/lead-evaluation.js';
import {
  DEMO_MARKER,
  demoAccounts,
  populateDemo,
} from '../../../server/providers/crm/demo.js';
import type {} from '@nocobase/app-server/application';
import {
  actor,
  database,
  deletedMedia,
  deletedNotices,
  demoMail,
  request,
  router,
  sentMessages,
  service,
  waSent,
  whatsapp,
  startCrmServer,
} from '../../helpers/crm-server.js';
import {
  demoPlugins,
  discardDemo,
  importDemo,
  readDemoManifest,
} from '../../helpers/crm-demo.js';
import { demoCounts } from '../../helpers/demo-counts.js';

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
    });
  });
  const count = async (entity: string): Promise<number> =>
    (await service.list(actor('admin'), entity as never, { pageSize: 1 }))
      .total;
  it('imports once for an administrator, creating the demo accounts', async () => {
    // Only an administrator's: the settings capability.
    await expect(
      populateDemo(
        service,
        service.authz,
        actor('manager'),
        demoPlugins().demoAccounts,
      ),
    ).rejects.toMatchObject({ code: 'forbidden' });
    const before = Object.fromEntries(
      await Promise.all(
        [
          'leads',
          'companies',
          'contacts',
          'opportunities',
          'tasks',
          'approvals',
          'products',
          'exchangeRates',
          'salesDocuments',
          'payments',
        ].map(async (entity) => [entity, await count(entity)]),
      ),
    );
    // Signals other tests left, which are not the demo's.
    const signalsBefore = new Set(
      (
        await database.query().selectFrom('crmSignals').select('id').execute()
      ).map((row) => toText(row.id)),
    );
    // What every page starts from (GET /workspace).
    const meta = async (id: string) =>
      (await (await request('/workspace', id)).json()).data as Record<
        string,
        unknown
      >;
    // An administrator's own currency stands; the time zone and the AI's
    // language, still at their defaults, are set for the Chinese dataset.
    await service.saveSettings(actor('admin'), {
      currency: 'EUR',
      timeZone: defaultSettings.timeZone,
      aiLanguage: defaultSettings.aiLanguage,
    });
    // Its approvals, submitted and decided, start no AI run.
    const submitted = vi.fn();
    const decided = vi.fn();
    service.approvalSubmitted = submitted;
    service.approvalDecided = decided;
    try {
      await importDemo();
      await new Promise((resolve) => setTimeout(resolve, 0));
    } finally {
      service.approvalSubmitted = undefined;
      service.approvalDecided = undefined;
    }
    expect(submitted).not.toHaveBeenCalled();
    expect(decided).not.toHaveBeenCalled();
    const status = await readDemoManifest();
    expect(status.language).toBe('zh-CN');
    expect(status.records.length).toBeGreaterThan(100);
    expect(status.settings).toEqual([
      'timeZone',
      'aiLanguage',
      'leadPoolRecall',
      'businessGuidance',
      'documentProfile',
    ]);
    expect(await service.settings()).toMatchObject({
      currency: 'EUR',
      timeZone: 'Asia/Shanghai',
      aiLanguage: 'zh-CN',
      // The lead pool's daily recall, whose work the dataset shows.
      leadPoolRecall: true,
    });
    // The fictional company's guidance over the shipped template, with the
    // settings' reminders' days.
    // The seller's and its bank's details the documents print.
    expect((await service.settings()).documentProfile).toMatchObject({
      companyName: 'Loomstack 科技有限公司',
      bankName: '汇通银行 上海分行',
      bankSwift: 'HTBKCN2S',
    });
    const demoGuidanceText = (await service.settings()).businessGuidance;
    expect(demoGuidanceText).toContain('公司名称：Loomstack');
    expect(demoGuidanceText).toContain(
      `新线索超过 ${String(settingsBefore.uncontactedDays)} 天未首次联系`,
    );
    // The team's twenty-four companies and the importer's three projects'
    // (SF Express is a lead alone), the lead pool's six among the leads
    // (POOL_ROUND in demo.ts): as many of each as the content says, the
    // count the Demo Mode browser tests expect of a reset
    // (tests/helpers/demo-counts.ts).
    const expected = demoCounts('zh-CN');
    expect(await count('companies')).toBe(
      before.companies + expected.crmCompanies,
    );
    expect(await count('contacts')).toBe(
      before.contacts + expected.crmContacts,
    );
    expect(await count('opportunities')).toBe(
      before.opportunities + expected.crmOpportunities,
    );
    expect(await count('leads')).toBe(before.leads + expected.crmLeads);
    expect(await count('approvals')).toBe(
      before.approvals + expected.crmApprovals,
    );
    expect(await count('products')).toBe(
      before.products + expected.crmProducts,
    );
    expect(await count('exchangeRates')).toBe(
      before.exchangeRates + expected.crmExchangeRates,
    );
    expect(await count('salesDocuments')).toBe(
      before.salesDocuments + expected.crmSalesDocuments,
    );
    expect(await count('payments')).toBe(
      before.payments + expected.crmPayments,
    );
    // The trade records: the catalog, the rate history, the documents of
    // all nine kinds (some converted from another), what some received, and
    // the two approvals their submission made (demo-trade.ts).
    const manifest = await readDemoManifest();
    const tradeManifest = manifest.records.filter((record) =>
      [
        'products',
        'exchangeRates',
        'salesDocuments',
        'payments',
        'approvals',
      ].includes(record.entity),
    );
    const tradeIds = new Set(tradeManifest.map((record) => record.id));
    const manifestIds = new Set(manifest.records.map((record) => record.id));
    for (const entity of [
      'products',
      'exchangeRates',
      'salesDocuments',
      'payments',
      'approvals',
    ])
      expect([
        entity,
        tradeManifest.some((record) => record.entity === entity),
      ]).toEqual([entity, true]);
    const tradeRows = (table: string) =>
      database
        .query()
        .selectFrom(table)
        .selectAll()
        .where('id', 'in', [...tradeIds])
        .execute();
    const products = await tradeRows('crmProducts');
    expect(products).toHaveLength(expected.crmProducts);
    expect(new Set(products.map((p) => toText(p.sku))).size).toBe(
      products.length,
    );
    expect(products.filter((p) => !p.active)).toHaveLength(1);
    for (const product of products) {
      expect(toText(product.hsCode)).toMatch(/^\d{6}$/u);
      expect(toText(product.unit).length).toBeGreaterThan(0);
      expect(Number(product.unitPrice)).toBeGreaterThan(0);
      expect(toText(product.currency)).toBe('CNY');
    }
    const rates = await tradeRows('crmExchangeRates');
    expect(rates).toHaveLength(expected.crmExchangeRates);
    const latestRate = new Map<string, Row>();
    for (const rate of [...rates].sort(
      (a, b) =>
        Date.parse(toText(b.effectiveAt)) - Date.parse(toText(a.effectiveAt)),
    ))
      if (!latestRate.has(toText(rate.currency)))
        latestRate.set(toText(rate.currency), rate);
    expect([...latestRate.keys()].sort()).toEqual([
      'CNY',
      'EUR',
      'HKD',
      'JPY',
      'USD',
    ]);
    // The service reads the latest record of each currency.
    const effective = await service.exchangeRates();
    for (const [currency, rate] of latestRate)
      expect([currency, effective[currency]]).toEqual([
        currency,
        Number(rate.rate),
      ]);
    const documents = await tradeRows('crmSalesDocuments');
    expect(documents).toHaveLength(expected.crmSalesDocuments);
    expect(new Set(documents.map((d) => toText(d.kind))).size).toBe(9);
    for (const document of documents) {
      expect(manifestIds.has(toText(document.companyId))).toBe(true);
      expect(manifestIds.has(toText(document.contactId))).toBe(true);
      expect(manifestIds.has(toText(document.opportunityId))).toBe(true);
      expect(toText(document.number)).toMatch(
        /^(QT|PI|CI|PL|SC|SO|DN|CO|RC)-\d{8}-\d{4}$/u,
      );
      const lines = jsonValue(document.items) as Row[];
      expect(lines.length).toBeGreaterThanOrEqual(1);
      expect(lines.length).toBeLessThanOrEqual(3);
      for (const line of lines)
        expect(Number(line.amount)).toBeCloseTo(
          Number(line.quantity) * Number(line.unitPrice),
          2,
        );
      // The totals are the lines', less the discount plus the tax.
      expect(Number(document.subtotal)).toBeCloseTo(
        lines.reduce((sum, line) => sum + Number(line.amount), 0),
        2,
      );
      expect(Number(document.total)).toBeCloseTo(
        Number(document.subtotal) -
          Number(document.discountAmount) +
          Number(document.taxAmount),
        2,
      );
    }
    // The shipping documents carry the shipment, and a packing list's and
    // delivery note's lines their cartons and weights.
    expect(
      documents.filter(
        (document) =>
          toText(document.portOfLoading) &&
          toText(document.vessel) &&
          toText(document.blNumber),
      ).length,
    ).toBeGreaterThanOrEqual(5);
    for (const document of documents.filter((d) =>
      ['packingList', 'deliveryNote'].includes(toText(d.kind)),
    ))
      for (const line of jsonValue(document.items) as Row[]) {
        expect(Number(line.cartons)).toBeGreaterThan(0);
        expect(Number(line.grossWeight)).toBeGreaterThanOrEqual(
          Number(line.netWeight),
        );
      }
    expect(documents.some((document) => toText(document.originCountry))).toBe(
      true,
    );
    // One chain of conversions: quotation -> sales order -> commercial
    // invoice -> packing list.
    const chain: Row[] = [];
    for (const kind of [
      'quotation',
      'salesOrder',
      'commercialInvoice',
      'packingList',
    ]) {
      const last = chain.at(-1);
      const next = documents.find(
        (document) =>
          toText(document.kind) === kind &&
          (!last || toText(document.originDocumentId) === toText(last.id)),
      );
      expect([kind, Boolean(next)]).toEqual([kind, true]);
      if (next) chain.push(next);
    }
    // The payments received, and what the documents they pay show.
    const payments = await tradeRows('crmPayments');
    expect(payments).toHaveLength(expected.crmPayments);
    for (const payment of payments) {
      expect(tradeIds.has(toText(payment.salesDocumentId))).toBe(true);
      expect(Number(payment.amount)).toBeGreaterThan(0);
    }
    for (const id of new Set(
      payments.map((payment) => toText(payment.salesDocumentId)),
    )) {
      const document = documents.find((d) => toText(d.id) === id);
      const received = payments
        .filter((payment) => toText(payment.salesDocumentId) === id)
        .reduce((sum, payment) => sum + Number(payment.amount), 0);
      expect(Number(document?.paidAmount)).toBeCloseTo(received, 2);
      expect(toText(document?.paymentStatus)).toBe(
        received >= Number(document?.total) ? 'paid' : 'partial',
      );
    }
    expect(payments.some((payment) => toText(payment.receiptId))).toBe(true);
    // The two approvals the documents were submitted for wait on their
    // approver, and each document names its approval.
    const documentApprovals = await database
      .query()
      .selectFrom('crmApprovals')
      .selectAll()
      .where('salesDocumentId', 'is not', null)
      .execute();
    expect(documentApprovals).toHaveLength(2);
    for (const approval of documentApprovals) {
      expect(toText(approval.status)).toBe('pending');
      expect(tradeIds.has(toText(approval.id))).toBe(true);
      const document = documents.find(
        (d) => toText(d.id) === toText(approval.salesDocumentId),
      );
      expect(toText(document?.approvalId)).toBe(toText(approval.id));
    }
    // The administrator importing it sells too: they own something of every
    // kind, so signing in as them shows work of their own.
    const ownedByImporter = async (entity: Entity) =>
      (
        await service.list(actor('admin'), entity, {
          ownerId: 'admin',
          pageSize: 500,
        })
      ).total;
    // Their projects' and the company they added from a trade show's list.
    expect(await ownedByImporter('companies')).toBe(10);
    expect(await ownedByImporter('leads')).toBe(12);
    // The lead pool's (POOL_ROUND in demo.ts): four leads in it, two of
    // them taken back by the daily recall, which wrote their lines; and two
    // quiet leads, the importer's among them, stalled by its next pass.
    const pool = await service.list(actor('admin'), 'leads', {
      pool: 'true',
      pageSize: 100,
    });
    expect(pool.data.map((lead) => lead.name).sort()).toEqual(
      ['唐思雨', '韩子轩', '许嘉怡', '梁浩然'].sort(),
    );
    expect(pool.data.every((lead) => lead.pooledAt)).toBe(true);
    const recalls = await database
      .query()
      .selectFrom('crmHistory')
      .select(['recordId', 'actorId'])
      .where('action', '=', 'recalled')
      .where(
        'recordId',
        'in',
        pool.data.map((lead) => lead.id),
      )
      .execute();
    expect(recalls).toHaveLength(2);
    expect(recalls.every((line) => line.actorId === 'system')).toBe(true);
    // One of them the importer's, so their inbox has a recall too.
    const recalledFrom = await database
      .query()
      .selectFrom('crmHistory')
      .select('changes')
      .where('action', '=', 'recalled')
      .where(
        'recordId',
        'in',
        recalls.map((line) => line.recordId),
      )
      .execute();
    expect(
      recalledFrom.map(
        (line) =>
          (typeof line.changes === 'string'
            ? (JSON.parse(line.changes) as { ownerId?: string })
            : (line.changes as { ownerId?: string })
          )?.ownerId,
      ),
    ).toContain('admin');
    const quietLeads = (
      await service.list(actor('admin'), 'leads', { pageSize: 500 })
    ).data.filter((lead) => ['沈雅琪', '程立伟'].includes(toText(lead.name)));
    expect(quietLeads.map((lead) => lead.ownerId)).toContain('admin');
    const last = await lastExchanges(database, 'leads');
    const upcoming = await upcomingTasks(database.query(), 'leads');
    const staleDays = (await service.settings()).leadStaleDays;
    for (const lead of quietLeads) {
      expect(
        leadStalled(lead, last, upcoming, Date.now() - 86400000, staleDays),
      ).toBe(false);
      expect(
        leadStalled(lead, last, upcoming, Date.now() + 86400000, staleDays),
      ).toBe(true);
    }
    expect(await ownedByImporter('contacts')).toBeGreaterThan(0);
    expect(await ownedByImporter('opportunities')).toBeGreaterThan(0);
    expect(await ownedByImporter('tasks')).toBeGreaterThan(0);
    // Their own, one of them still a draft to submit.
    expect(await ownedByImporter('approvals')).toBe(4);
    // The AI's work waits on the importer, written by the import with no
    // model run: a new lead's follow-up, a deal's, a task's preparation and
    // two approvals' reviews; four more on the projects are handled, and
    // eight of the team's month of runs (ai-runs-*.ts) fell on the
    // importer's own leads and deals, all accepted.
    const suggestions = await pendingDecisions(service, actor('admin'), {
      state: 'all',
    });
    expect(suggestions.pending).toBe(5);
    expect(
      suggestions.data
        .map((entry) => `${toText(entry.entity)}:${toText(entry.status)}`)
        .sort(),
    ).toEqual(
      [
        'approvals:accepted',
        'approvals:pending',
        'approvals:pending',
        'leads:accepted',
        'leads:pending',
        'opportunities:accepted',
        'opportunities:dismissed',
        'opportunities:pending',
        'tasks:pending',
        ...Array<string>(4).fill('leads:accepted'),
        ...Array<string>(4).fill('opportunities:accepted'),
      ].sort(),
    );
    // Every demo company and lead carries its whole region: the province
    // of its city as well as the country and the city.
    for (const entity of ['companies', 'leads'] as const) {
      const { data } = await service.list(actor('admin'), entity, {
        pageSize: 500,
      });
      const demo = data.filter((r) => r.city);
      expect(demo.length).toBeGreaterThan(0);
      expect(demo.filter((r) => !r.state)).toEqual([]);
    }
    const shenzhen = (
      await service.list(actor('admin'), 'companies', { pageSize: 500 })
    ).data.find((r) => r.city === '深圳');
    expect(shenzhen?.state).toBe('CN-44');
    // Tasks cover a month back and three months ahead on every
    // working day, so the calendar and the agenda are never empty
    // whichever day the demo is opened on.
    const day = 86400000;
    const now = Date.now();
    const spread = await service.list(actor('admin'), 'tasks', {
      pageSize: 500,
    });
    const starts = spread.data.map((a) => Date.parse(toText(a.dueAt)));
    // Weekdays between thirty and twenty days back, whatever today is; most
    // of what took place there with a customer is a comment, not a task, so a
    // few tasks are all the window is sure to hold.
    expect(
      starts.filter((t) => t < now - 20 * day).length,
    ).toBeGreaterThanOrEqual(2);
    expect(starts.filter((t) => t > now + 60 * day).length).toBeGreaterThan(15);
    for (let ahead = 8; ahead <= 88; ahead += 7) {
      const from = now + ahead * day;
      expect(
        starts.some((t) => t >= from && t < from + 7 * day),
        `week ${String(ahead)} days ahead has tasks`,
      ).toBe(true);
    }
    const users = await service.users(actor('admin'));
    for (const account of demoAccounts) {
      const user = users.find((u) => u.username === account.username);
      expect(user).toBeDefined();
      expect(user?.roles).toEqual([account.role]);
    }
    // The administrator who imported sells too: a sales manager besides,
    // owning a share of the companies, deals and leads.
    const adminRoles = (await service.users(actor('admin'))).find(
      (u) => u.id === 'admin',
    )?.roles;
    expect(adminRoles).toContain('sales-manager');
    expect(adminRoles).toContain('system-administrator');
    for (const entity of ['companies', 'opportunities', 'leads'] as const) {
      const owned = await service.list(actor('admin'), entity, {
        pageSize: 1,
        ownerId: 'admin',
      });
      expect([entity, owned.total > 0]).toEqual([entity, true]);
    }
    // A dataset already there is not imported again.
    await expect(importDemo()).rejects.toMatchObject({ code: 'demoExists' });
    // A demo mailbox for each demo account and the importer, connected as
    // each with the provider's secret, holding the import's conversations.
    expect(demoMail.connected).toHaveLength(5);
    expect(demoMail.connected.map((c) => c.userId)).toContain('admin');
    expect(
      demoMail.connected.every(
        (c) =>
          c.password === DEMO_MAIL_SECRET &&
          JSON.stringify(c.provider) ===
            JSON.stringify({ type: 'crm-demo', name: 'crm-demo' }),
      ),
    ).toBe(true);
    const stored = await database
      .query()
      .selectFrom('crmSettings')
      .select('value')
      .where('id', '=', 'demo-mail')
      .executeTakeFirst();
    const store = (
      typeof stored?.value === 'string'
        ? JSON.parse(stored.value)
        : stored?.value
    ) as Record<string, { from?: { address: string }; receivedAt: string }[]>;
    const addresses = demoMail.connected.map((c) => c.address);
    expect(Object.keys(store).every((a) => addresses.includes(a))).toBe(true);
    const messages = Object.values(store).flat();
    expect(messages.length).toBeGreaterThan(20);
    // Nothing reads as a reply just received, which would start a follow-up.
    expect(
      messages.every(
        (m) =>
          addresses.includes(m.from?.address ?? '') ||
          Date.now() - Date.parse(m.receivedAt) > 24 * 3_600_000,
      ),
    ).toBe(true);
    // No new lead has mail, which would turn it working.
    const newLeads = await service.list(actor('admin'), 'leads', {
      status: 'new',
      pageSize: 100,
    });
    const newAddresses = new Set(
      newLeads.data.map((lead) => String(lead.email ?? '').toLowerCase()),
    );
    expect(messages.some((m) => newAddresses.has(m.from?.address ?? ''))).toBe(
      false,
    );
    // The import runs quietly: its assignments reach nobody.
    expect(
      sentMessages.filter((message) => message.recipientId === 'demo-liming'),
    ).toEqual([]);
    // The importer is told of what the manager does as the import ends: a
    // comment that @-mentions them, a reply to theirs, a task given them.
    const told = sentMessages.filter(
      (message) => message.recipientId === 'admin',
    );
    expect(told.map((message) => message.event)).toEqual(
      expect.arrayContaining(['mentioned', 'replied', 'assigned']),
    );
    // The demo's companies carry signals, with their timeline lines,
    // written straight in (company-signals.ts): nine across seven
    // companies, two of them with two.
    const demoSignals = (
      await database
        .query()
        .selectFrom('crmSignals')
        .select(['id', 'companyId', 'status', 'runId', 'checkId'])
        .execute()
    ).filter((row) => !signalsBefore.has(toText(row.id)));
    expect(demoSignals).toHaveLength(9);
    // Each came from a daily check, logged as a check logs it, so the
    // Agents page's Company signals counts its runs; the company
    // remembers it as its last check.
    const demoChecks = await database
      .query()
      .selectFrom('crmSignalChecks')
      .selectAll()
      .where('id', 'in', [
        ...new Set(demoSignals.map((row) => toText(row.checkId))),
      ])
      .execute();
    expect(demoChecks.length).toBeGreaterThanOrEqual(7);
    for (const check of demoChecks) {
      expect(check).toMatchObject({ trigger: 'daily', status: 'found' });
      expect(Number(check.found)).toBe(
        demoSignals.filter((row) => row.checkId === check.id).length,
      );
    }
    const checkedAt = await database
      .query()
      .selectFrom('crmCompanies')
      .select(['id', 'signalsCheckedAt'])
      .where('id', 'in', [
        ...new Set(demoChecks.map((c) => toText(c.companyId))),
      ])
      .execute();
    expect(checkedAt.every((row) => row.signalsCheckedAt)).toBe(true);
    const perCompany = new Map<string, number>();
    for (const row of demoSignals)
      perCompany.set(
        toText(row.companyId),
        (perCompany.get(toText(row.companyId)) ?? 0) + 1,
      );
    expect(perCompany.size).toBe(7);
    expect([...perCompany.values()].filter((n) => n === 2)).toHaveLength(2);
    expect(
      await database
        .query()
        .selectFrom('crmHistory')
        .select('id')
        .where('action', '=', 'signal')
        .where(
          'id',
          'in',
          demoSignals.map((row) => toText(row.runId)),
        )
        .execute(),
    ).toHaveLength(demoSignals.length);
    // The company's WhatsApp numbers, the demo's own (demo-whatsapp.ts),
    // with their conversations: twenty-seven with demo records, which carry
    // their lines (H World's two people both on its company and deal), a
    // person at every other company and the followed-up leads, three
    // with people nobody linked, one of them set aside. They
    // are never the connection's, and the records offer their WhatsApp tab.
    const waNumbers = await database
      .query()
      .selectFrom('crmWaNumbers')
      .selectAll()
      .where('mode', '=', 'demo')
      .execute();
    expect(waNumbers).toHaveLength(2);
    expect(
      (await whatsapp.numbers()).some((n) => toText(n.mode) === 'demo'),
    ).toBe(false);
    // The connection page shows them apart, read-only, with what they hold.
    const view = await whatsapp.connection();
    expect(view.numbers.some((n) => n.mode === 'demo')).toBe(false);
    expect(view.demoNumbers.map((n) => n.displayPhone)).toEqual([
      '+1 555 010 0199',
      '+44 7700 900123',
    ]);
    expect(view.demoNumbers.map((n) => n.conversations)).toEqual([28, 2]);
    await expect(
      whatsapp.updateNumber(view.demoNumbers[0].id, {}),
    ).rejects.toMatchObject({ code: 'notFound' });
    expect((await meta('admin')).whatsapp).toEqual({ configured: true });
    // Two photos and two files among them, stored with the CRM's files,
    // each message's text their caption (demo-whatsapp.ts `media`).
    const waMedia = await database
      .query()
      .selectFrom('crmWaMessages')
      .select(['type', 'text', 'caption', 'mediaStatus', 'mediaFileId'])
      .where(
        'numberId',
        'in',
        waNumbers.map((n) => toText(n.id)),
      )
      .where('type', '!=', 'text')
      .execute();
    expect(waMedia.map((m) => toText(m.type)).sort()).toEqual([
      'document',
      'document',
      'image',
      'image',
    ]);
    for (const m of waMedia) {
      expect(m).toMatchObject({ text: null, mediaStatus: 'stored' });
      expect(toText(m.caption).length).toBeGreaterThan(0);
      const stored = await database
        .query()
        .selectFrom('crmFiles')
        .select(['size', 'mimeType'])
        .where('id', '=', toText(m.mediaFileId))
        .executeTakeFirstOrThrow();
      expect(Number(stored.size)).toBeGreaterThan(1000);
    }
    // A reply on a demo number is kept and sends nothing, whenever the
    // customer last wrote.
    // The job seeker's, set aside and answered already, so the counts
    // below stand.
    const demoConversation = await database
      .query()
      .selectFrom('crmWaConversations as c')
      .innerJoin('crmWaContacts as w', 'w.id', 'c.waContactId')
      .select('c.id as id')
      .where(
        'c.numberId',
        'in',
        waNumbers.map((n) => toText(n.id)),
      )
      .where('w.state', '=', 'dismissed')
      .executeTakeFirstOrThrow();
    const sentBefore = waSent.length;
    const demoReply = new FormData();
    demoReply.append('text', 'Thanks, noted.');
    const replied = await router.request(
      `/whatsapp/conversations/${toText(demoConversation.id)}/messages`,
      { method: 'POST', headers: { 'x-test-user': 'admin' }, body: demoReply },
    );
    expect(replied.status).toBe(200);
    expect(
      (
        (await replied.json()) as { data: { messages: Row[] } }
      ).data.messages.at(-1),
    ).toMatchObject({ origin: 'crm', text: 'Thanks, noted.', status: 'sent' });
    expect(waSent.length).toBe(sentBefore);
    const waConversations = await database
      .query()
      .selectFrom('crmWaConversations as c')
      .innerJoin('crmWaContacts as w', 'w.id', 'c.waContactId')
      .select(['c.waContactId', 'c.unreadCount', 'w.state'])
      .where(
        'c.numberId',
        'in',
        waNumbers.map((n) => toText(n.id)),
      )
      .execute();
    expect(waConversations.map((row) => toText(row.state)).sort()).toEqual([
      'dismissed',
      ...Array<string>(27).fill('linked'),
      'unlinked',
      'unlinked',
    ]);
    expect(
      waConversations.reduce((sum, row) => sum + Number(row.unreadCount), 0),
    ).toBe(9);
    const waCustomers = waConversations.map((row) => toText(row.waContactId));
    const waLines = async () =>
      (
        await database
          .query()
          .selectFrom('crmHistory')
          .select('sourceKey')
          .where('action', '=', 'whatsapp')
          .execute()
      ).filter((row) =>
        waCustomers.includes(toText(row.sourceKey).split(':')[0]),
      );
    expect((await waLines()).length).toBeGreaterThan(4);
    // A company and a deal with two people's messages (H World's).
    const peopleOn = new Map<string, Set<string>>();
    for (const line of await database
      .query()
      .selectFrom('crmHistory')
      .select(['entity', 'recordId', 'sourceKey'])
      .where('action', '=', 'whatsapp')
      .execute()) {
      const customer = toText(line.sourceKey).split(':')[0];
      if (!waCustomers.includes(customer)) continue;
      const key = `${toText(line.entity)}:${toText(line.recordId)}`;
      peopleOn.set(key, (peopleOn.get(key) ?? new Set()).add(customer));
    }
    for (const entity of ['companies', 'opportunities'])
      expect(
        [...peopleOn].some(
          ([key, people]) => key.startsWith(`${entity}:`) && people.size === 2,
        ),
      ).toBe(true);
    // Its WhatsApp tab: one person's conversation at a time, the latest to
    // write first, the other asked for by name.
    const [dealKey] = [...peopleOn].find(
      ([key, people]) => key.startsWith('opportunities:') && people.size === 2,
    ) ?? [''];
    const tab = async (person = '') =>
      (
        (await (
          await request(
            `/opportunities/${dealKey.split(':')[1]}/whatsappMessages${person ? `?person=${person}` : ''}`,
            'admin',
          )
        ).json()) as {
          data: { people: Row[]; person: string; messages: Row[] };
        }
      ).data;
    const latest = await tab();
    expect(latest.people).toHaveLength(2);
    expect(latest.person).toBe(latest.people[0].id);
    expect(latest.messages.every((m) => m.waContactId === latest.person)).toBe(
      true,
    );
    const other = toText(latest.people[1].id);
    const theirs = await tab(other);
    expect(theirs.person).toBe(other);
    expect(theirs.messages.length).toBe(Number(latest.people[1].messageCount));
    // Notifications in someone's inbox: about one of its records, about a
    // record deleted long ago, and about a record that stays; the Demo Mode
    // dataset's clear (demo-lifecycle.ts) removes those about records gone.
    const [demoLead] = (
      await service.list(actor('admin'), 'leads', {
        pageSize: 1,
        ownerId: 'admin',
      })
    ).data;
    // Made after the demo's lead is picked, which lists newest first.
    const kept = await service.save(actor('admin'), 'leads', {
      name: 'Kept lead',
    });
    await database
      .query()
      .insertInto('notificationInAppItems')
      .values([
        {
          id: 'item-demo',
          userId: 'admin',
          notificationId: 'n-demo',
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          target: JSON.stringify({
            type: 'route',
            path: `/leads/${toText(demoLead?.id)}`,
          }),
        },
        {
          id: 'item-own',
          userId: 'admin',
          notificationId: 'n-own',
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          target: JSON.stringify({
            type: 'route',
            path: `/leads/${toText(kept.id)}`,
          }),
        },
        {
          id: 'item-gone',
          userId: 'rep',
          notificationId: 'n-gone',
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          target: JSON.stringify({
            type: 'route',
            path: '/accounts/gone-company',
          }),
        },
      ])
      .execute();
    // Every converted and invalid lead of the demo shows what was done on
    // it before.
    const demoManifest = await database
      .query()
      .selectFrom('crmSettings')
      .select('value')
      .where('id', '=', DEMO_MARKER)
      .executeTakeFirstOrThrow();
    const demoIds = (
      JSON.parse(toText(demoManifest.value)) as {
        records: { id: string }[];
      }
    ).records.map((record) => record.id);
    const settledLeads = await database
      .query()
      .selectFrom('crmLeads')
      .select(['id', 'status'])
      .where('status', 'in', ['converted', 'invalid'])
      .where('id', 'in', demoIds)
      .execute();
    expect(settledLeads.length).toBeGreaterThan(0);
    for (const lead of settledLeads) {
      const tasks = await database
        .query()
        .selectFrom('crmTasks')
        .select('id')
        .where('leadId', '=', toText(lead.id))
        .execute();
      expect([toText(lead.status), tasks.length > 0]).toEqual([
        toText(lead.status),
        true,
      ]);
    }
    // A lead converted with its deal gives its tasks the lead, the company
    // and the deal at once (H World's).
    const fullyLinked = await database
      .query()
      .selectFrom('crmTasks')
      .select('id')
      .where('leadId', 'is not', null)
      .where('companyId', 'is not', null)
      .where('opportunityId', 'is not', null)
      .where('id', 'in', demoIds)
      .execute();
    expect(fullyLinked.length).toBeGreaterThan(0);
    // The importer takes part in some of the colleagues' tasks.
    const joined = await service.list(actor('admin'), 'tasks', {
      pageSize: 100,
      participantId: 'admin',
    });
    expect(joined.total).toBeGreaterThan(0);
    // A task done reads as one a person kept: created, then completed
    // with its result on the entry that closed it, later than its creation
    // (an AI preparation the task may carry, demo-content/ai-runs-*.ts,
    // aside).
    const doneTask = await database
      .query()
      .selectFrom('crmTasks')
      .select('id')
      .where('status', '=', 'completed')
      .where('result', 'is not', null)
      .where('id', 'in', demoIds)
      .executeTakeFirstOrThrow();
    const steps = await database
      .query()
      .selectFrom('crmHistory')
      .select(['action', 'toValue', 'changes', 'createdAt'])
      .where('recordId', '=', toText(doneTask.id))
      .where('action', '!=', 'ai')
      .orderBy('createdAt', 'asc')
      .execute();
    expect(steps.map((step) => toText(step.action))).toEqual([
      'created',
      'status',
    ]);
    expect(toText(steps[1]?.toValue)).toBe('completed');
    expect(toText(steps[1]?.changes)).toContain('result');
    expect(
      Date.parse(toText(steps[1]?.createdAt)) >
        Date.parse(toText(steps[0]?.createdAt)),
    ).toBe(true);
    await discardDemo();
    expect(demoMailLanguage()).toBeUndefined();
    for (const m of waMedia)
      expect(deletedMedia).toHaveBeenCalledWith(`wa/${toText(m.mediaFileId)}`);
    expect(
      await database
        .query()
        .selectFrom('crmFiles')
        .select('id')
        .where(
          'id',
          'in',
          waMedia.map((m) => toText(m.mediaFileId)),
        )
        .execute(),
    ).toEqual([]);

    // Those about records gone leave the inbox; the other stays.
    await demoPlugins().demoInbox?.removeOrphans();
    expect(deletedNotices).toEqual([
      { id: 'item-demo', userId: 'admin' },
      { id: 'item-gone', userId: 'rep' },
    ]);
    await service.remove(actor('admin'), 'leads', toText(kept.id));
    for (const [entity, total] of Object.entries(before))
      expect([entity, await count(entity)]).toEqual([entity, total]);
  }, 120000);
});
