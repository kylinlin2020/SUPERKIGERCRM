import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { describeMigration } from '@nocobase/app-testing/server';
import { describe, expect, it, onTestFinished } from 'vitest';
import {
  toText,
  type CrmRecord,
} from '../../../server/providers/crm/schema.js';
import {
  lockRow,
  settlePaymentDocuments,
} from '../../../server/providers/crm/settlement.js';
import {
  TRANSACTION_ATTEMPTS,
  withTransactionRetry,
} from '../../../server/providers/crm/transaction-retry.js';
import {
  actor,
  authorization,
  database,
  request,
  service,
  startCrmServer,
} from '../../helpers/crm-server.js';

startCrmServer();

describeMigration('202612190006_crm_payments', {
  sources: [
    {
      packageName: 'crm-payments-test',
      directory: path.resolve(
        import.meta.dirname,
        '../../../database/main/migrations',
      ),
    },
  ],
  up: async ({ connection, expectCollection }) => {
    const payments = expectCollection('crmPayments');
    await payments.toExist();
    for (const name of [
      'id',
      'name',
      'ownerId',
      'createdById',
      'createdAt',
      'updatedAt',
      'amount',
      'currency',
      'method',
      'receivedAt',
      'salesDocumentId',
      'companyId',
      'reference',
      'notes',
      'attachments',
    ])
      await payments.toHaveField(name);
    await payments.toHaveField('name', { type: 'string', nullable: false });
    await payments.toHaveField('amount', { nullable: false });
    await payments.toHaveField('currency', {
      type: 'string',
      nullable: false,
      length: 3,
    });
    await payments.toHaveField('method', { type: 'string', nullable: false });
    await payments.toHaveField('receivedAt', { nullable: false });
    await payments.toHaveField('salesDocumentId', {
      type: 'string',
      nullable: true,
      length: 36,
    });
    await payments.toHaveField('companyId', {
      type: 'string',
      nullable: true,
      length: 36,
    });
    for (const name of [
      'ownerId',
      'currency',
      'method',
      'receivedAt',
      'salesDocumentId',
      'companyId',
    ])
      await payments.toHaveIndex([name]);
    const at = new Date().toISOString();
    await connection.query
      .insertInto('crmPayments')
      .values({
        id: 'migration-payment',
        name: 'Receipt',
        ownerId: 'rep',
        createdById: 'rep',
        createdAt: at,
        updatedAt: at,
        amount: 125.5,
        currency: 'USD',
        method: 'bankTransfer',
        receivedAt: at,
      })
      .execute();
    expect(
      await connection.query
        .selectFrom('crmPayments')
        .select(['amount', 'currency', 'method'])
        .where('id', '=', 'migration-payment')
        .executeTakeFirstOrThrow(),
    ).toEqual({ amount: 125.5, currency: 'USD', method: 'bankTransfer' });
  },
  down: async ({ expectCollection }) => {
    await expectCollection('crmPayments').not.toExist();
  },
});

describeMigration('202612200003_crm_payment_closure', {
  sources: [
    {
      packageName: 'crm-payment-closure-test',
      directory: path.resolve(
        import.meta.dirname,
        '../../../database/main/migrations',
      ),
    },
  ],
  // A document with one payment in its own currency and one in another,
  // which the migration leaves to the service.
  before: async ({ database }) => {
    const at = new Date().toISOString();
    await database
      .query()
      .insertInto('crmSalesDocuments')
      .values({
        id: 'closure-document',
        name: 'CI-20260101-0001',
        number: 'CI-20260101-0001',
        ownerId: 'rep',
        createdById: 'rep',
        createdAt: at,
        updatedAt: at,
        kind: 'commercialInvoice',
        currency: 'USD',
        status: 'draft',
        subtotal: 100,
        discountAmount: 0,
        taxAmount: 0,
        total: 100,
      })
      .execute();
    for (const [id, amount, currency] of [
      ['closure-payment-usd', 30, 'USD'],
      ['closure-payment-eur', 5, 'EUR'],
    ] as const)
      await database
        .query()
        .insertInto('crmPayments')
        .values({
          id,
          name: id,
          ownerId: 'rep',
          createdById: 'rep',
          createdAt: at,
          updatedAt: at,
          amount,
          currency,
          method: 'bankTransfer',
          receivedAt: at,
          salesDocumentId: 'closure-document',
        })
        .execute();
  },
  up: async ({ database, expectCollection }) => {
    const documents = expectCollection('crmSalesDocuments');
    await documents.toHaveField('paidAmount', {
      type: 'double',
      nullable: false,
    });
    await documents.toHaveField('paymentStatus', {
      type: 'string',
      nullable: false,
    });
    const payments = expectCollection('crmPayments');
    await payments.toHaveField('receiptId', {
      type: 'string',
      nullable: true,
      length: 36,
    });
    await payments.toHaveIndex(['receiptId']);
    // The payments already received settle the document: those in its
    // currency are added up, another currency is left to the service.
    expect(
      await database
        .query()
        .selectFrom('crmSalesDocuments')
        .select(['paidAmount', 'paymentStatus'])
        .where('id', '=', 'closure-document')
        .executeTakeFirstOrThrow(),
    ).toEqual({ paidAmount: 30, paymentStatus: 'partial' });
    // A row written without them takes the defaults (a fresh one: these
    // assertions run again when the migration is re-applied).
    const at = new Date().toISOString();
    const id = `closure-defaults-${Math.random().toString(36).slice(2, 10)}`;
    await database
      .query()
      .insertInto('crmSalesDocuments')
      .values({
        id,
        name: id,
        number: id,
        ownerId: 'rep',
        createdById: 'rep',
        createdAt: at,
        updatedAt: at,
        kind: 'quotation',
        currency: 'USD',
        status: 'draft',
      })
      .execute();
    expect(
      await database
        .query()
        .selectFrom('crmSalesDocuments')
        .select(['paidAmount', 'paymentStatus'])
        .where('id', '=', id)
        .executeTakeFirstOrThrow(),
    ).toEqual({ paidAmount: 0, paymentStatus: 'unpaid' });
  },
  down: async ({ expectCollection }) => {
    await expectCollection('crmPayments').not.toHaveField('receiptId');
    await expectCollection('crmSalesDocuments').not.toHaveField('paidAmount');
    await expectCollection('crmSalesDocuments').not.toHaveField(
      'paymentStatus',
    );
  },
});

const base = {
  name: 'Receipt 2026-12-19',
  amount: 100,
  currency: 'USD',
  receivedAt: '2026-12-19',
};
const save = (values: Record<string, unknown>, id?: string) =>
  service.save(actor('rep'), 'payments', values, id);

describe('payments', () => {
  it('creates a payment with its defaults and reads it back', async () => {
    const payment = await save({
      ...base,
      name: ' Receipt 2026-12-19 ',
      method: 'cash',
      reference: ' TT-001 ',
      notes: ' Deposit ',
    });
    expect(payment).toMatchObject({
      name: 'Receipt 2026-12-19',
      amount: 100,
      currency: 'USD',
      method: 'cash',
      reference: 'TT-001',
      notes: 'Deposit',
    });
    expect(toText(payment.receivedAt)).toMatch(/^2026-12-19/);
    const read = await service.get(
      actor('rep'),
      'payments',
      toText(payment.id),
    );
    expect(read).toMatchObject({
      id: payment.id,
      name: 'Receipt 2026-12-19',
      amount: 100,
    });
    const list = await service.list(actor('rep'), 'payments', {
      ids: toText(payment.id),
    });
    expect(list.data.map((row) => toText(row.id))).toEqual([
      toText(payment.id),
    ]);
    // The method defaults to a bank transfer.
    expect((await save({ ...base, name: 'Bank receipt' })).method).toBe(
      'bankTransfer',
    );
    // An edit keeps what it does not send.
    expect(
      await save({ method: 'letterOfCredit' }, toText(payment.id)),
    ).toMatchObject({
      name: 'Receipt 2026-12-19',
      amount: 100,
      method: 'letterOfCredit',
    });
  });

  it('lists the payments of one sales document', async () => {
    const document = await service.save(actor('rep'), 'salesDocuments', {
      kind: 'quotation',
      currency: 'USD',
    });
    const other = await service.save(actor('rep'), 'salesDocuments', {
      kind: 'quotation',
      currency: 'USD',
    });
    const linked = await save({
      ...base,
      name: 'Linked',
      salesDocumentId: document.id,
    });
    await save({ ...base, name: 'Other document', salesDocumentId: other.id });
    await save({ ...base, name: 'No document' });
    const list = await service.list(actor('rep'), 'payments', {
      salesDocumentId: toText(document.id),
    });
    expect(list.data.map((row) => toText(row.id))).toEqual([toText(linked.id)]);
  });

  it('refuses a payment without its required fields', async () => {
    for (const field of ['name', 'amount', 'currency', 'receivedAt'] as const)
      await expect(save({ ...base, [field]: undefined })).rejects.toMatchObject(
        { code: 'required', field },
      );
  });

  it('refuses an amount that is not a positive finite number', async () => {
    for (const amount of [
      0,
      -1,
      Number.NaN,
      Number.POSITIVE_INFINITY,
      1e15,
      'not a number',
    ])
      await expect(save({ ...base, amount })).rejects.toMatchObject({
        code: 'invalidInput',
        field: 'amount',
      });
    // The largest amount the money fields take is kept.
    expect((await save({ ...base, amount: 1e14, name: 'Big' })).amount).toBe(
      1e14,
    );
  });

  it('refuses an unknown method or currency', async () => {
    await expect(save({ ...base, method: 'cheque' })).rejects.toMatchObject({
      code: 'invalidInput',
      field: 'method',
    });
    await expect(save({ ...base, currency: 'XXX' })).rejects.toMatchObject({
      code: 'invalidInput',
      field: 'currency',
    });
  });

  it('takes the currency of the sales document it is saved from', async () => {
    const document = await service.save(actor('rep'), 'salesDocuments', {
      kind: 'proformaInvoice',
      currency: 'EUR',
    });
    const payment = await save({
      ...base,
      currency: undefined,
      salesDocumentId: document.id,
    });
    expect(payment).toMatchObject({
      currency: 'EUR',
      salesDocumentId: document.id,
    });
    // A currency given stays.
    const explicit = await save({
      ...base,
      currency: 'USD',
      salesDocumentId: document.id,
      name: 'Explicit currency',
    });
    expect(explicit.currency).toBe('USD');
    // An edit that leaves the link alone keeps the payment's currency ...
    expect(await save({ notes: 'Edited' }, toText(explicit.id))).toMatchObject({
      currency: 'USD',
      salesDocumentId: document.id,
    });
    // ... and another document brings its own.
    const other = await service.save(actor('rep'), 'salesDocuments', {
      kind: 'quotation',
      currency: 'CNY',
    });
    expect(
      await save({ salesDocumentId: other.id }, toText(explicit.id)),
    ).toMatchObject({ currency: 'CNY', salesDocumentId: other.id });
  });

  it('refuses a sales document the writer may not read', async () => {
    const document = await service.save(actor('rep'), 'salesDocuments', {
      kind: 'quotation',
      currency: 'USD',
    });
    // An administrator may narrow a set's read scope; this one reads only its
    // own documents until the test puts it back.
    const sets = authorization.permissionSets;
    const sales = await sets.get('crm-sales-representative');
    onTestFinished(() => sets.update(sales.key, sales));
    await sets.update(sales.key, {
      ...sales,
      grants: sales.grants.map((grant) =>
        grant.resource.type === 'composite' &&
        grant.resource.id === 'crm.salesDocuments'
          ? {
              ...grant,
              actions: grant.actions.map((action) =>
                action.action === 'view'
                  ? {
                      ...action,
                      policy: {
                        type: 'composite',
                        scopes: { records: 'recordsIOwn' },
                      },
                    }
                  : action,
              ),
            }
          : grant,
      ),
    });
    // Someone else's document is not found, as any record they may not read.
    await expect(
      service.save(actor('other'), 'payments', {
        ...base,
        name: 'Hidden receipt',
        salesDocumentId: document.id,
      }),
    ).rejects.toMatchObject({ code: 'notFound', status: 404 });
    // Its owner still links it.
    expect(
      await save({
        ...base,
        name: 'Own receipt',
        salesDocumentId: document.id,
      }),
    ).toMatchObject({ salesDocumentId: document.id });
  });

  it('serves the standard record routes', async () => {
    const created = await request('/payments', 'rep', 'POST', {
      ...base,
      name: 'Routed receipt',
    });
    expect(created.status).toBe(201);
    const { data } = (await created.json()) as { data: { id: string } };
    expect((await request(`/payments/${data.id}`, 'rep')).status).toBe(200);
    expect((await request('/payments', 'rep')).status).toBe(200);
    expect((await request('/payments')).status).toBe(401);
  });

  it('refuses to delete a sales document a payment was received against', async () => {
    const document = await service.save(actor('manager'), 'salesDocuments', {
      kind: 'quotation',
      currency: 'USD',
    });
    const documentId = toText(document.id);
    const payment = await service.save(actor('manager'), 'payments', {
      ...base,
      name: 'Against a document',
      salesDocumentId: documentId,
    });
    expect(
      (await service.detail(actor('manager'), 'salesDocuments', documentId))
        .blockers,
    ).toMatchObject({ payments: 1 });
    await expect(
      service.remove(actor('manager'), 'salesDocuments', documentId),
    ).rejects.toMatchObject({ code: 'relatedRecords', status: 409 });
    // Once the receipt is gone, so may the document be.
    await service.remove(actor('manager'), 'payments', toText(payment.id));
    await expect(
      service.remove(actor('manager'), 'salesDocuments', documentId),
    ).resolves.toBeUndefined();
  });

  it('refuses to delete a company a payment names', async () => {
    const company = await service.save(actor('manager'), 'companies', {
      name: 'Paying Co',
    });
    const companyId = toText(company.id);
    const payment = await service.save(actor('manager'), 'payments', {
      ...base,
      name: 'Company receipt',
      companyId,
    });
    expect(
      (await service.detail(actor('manager'), 'companies', companyId)).blockers,
    ).toMatchObject({ payments: 1 });
    await expect(
      service.remove(actor('manager'), 'companies', companyId),
    ).rejects.toMatchObject({ code: 'relatedRecords', status: 409 });
    await service.remove(actor('manager'), 'payments', toText(payment.id));
    await expect(
      service.remove(actor('manager'), 'companies', companyId),
    ).resolves.toBeUndefined();
  });

  it('waits for a document held by a delete before linking a payment to it', async () => {
    const document = await service.save(actor('manager'), 'salesDocuments', {
      kind: 'quotation',
      currency: 'USD',
    });
    const documentId = toText(document.id);
    let release!: () => void;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    let locked!: () => void;
    const isLocked = new Promise<void>((resolve) => {
      locked = resolve;
    });
    // A delete holding the document's row, paused before it removes it.
    const deleting = database.transaction(async ({ query }) => {
      await lockRow(query, 'crmSalesDocuments', documentId);
      locked();
      await held;
      await query
        .deleteFrom('crmSalesDocuments')
        .where('id', '=', documentId)
        .execute();
    });
    await isLocked;
    let created = false;
    const creating = service
      .save(actor('manager'), 'payments', {
        ...base,
        name: 'Waiting receipt',
        salesDocumentId: documentId,
      })
      .then(
        () => {
          created = true;
          return undefined;
        },
        (error: unknown) => error,
      );
    // The write takes the document's row before checking it, so it cannot
    // complete while the delete holds that row.
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(created).toBe(false);
    release();
    await deleting;
    // The delete went first: there is no document left to link.
    expect(await creating).toMatchObject({ code: 'notFound' });
  });

  it('counts a payment committed while a delete waited for the document', async () => {
    const document = await service.save(actor('manager'), 'salesDocuments', {
      kind: 'quotation',
      currency: 'USD',
    });
    const documentId = toText(document.id);
    const at = new Date().toISOString();
    const paymentId = randomUUID();
    let release!: () => void;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    let inserted!: () => void;
    const isInserted = new Promise<void>((resolve) => {
      inserted = resolve;
    });
    // A write holding the document's row with a payment linking it, not yet
    // committed.
    const linking = database.transaction(async ({ query }) => {
      await lockRow(query, 'crmSalesDocuments', documentId);
      await query
        .insertInto('crmPayments')
        .values({
          id: paymentId,
          name: 'Racing receipt',
          ownerId: 'manager',
          createdById: 'manager',
          createdAt: at,
          updatedAt: at,
          amount: 10,
          currency: 'USD',
          method: 'bankTransfer',
          receivedAt: at,
          salesDocumentId: documentId,
        })
        .execute();
      inserted();
      await held;
    });
    await isInserted;
    // The delete holds the document before counting what depends on it, so
    // it waits for the write above instead of counting before the payment is
    // there and then deleting the document under it.
    const removing = service.remove(
      actor('manager'),
      'salesDocuments',
      documentId,
    );
    const counting = await Promise.race([
      removing.then(
        () => 'removed',
        (error: unknown) => error,
      ),
      new Promise((resolve) => setTimeout(() => resolve('waiting'), 100)),
    ]);
    expect(counting).toBe('waiting');
    release();
    await linking;
    await expect(removing).rejects.toMatchObject({
      code: 'relatedRecords',
      status: 409,
    });
    // Neither is gone: the payment still needs its document.
    expect(
      await service.get(actor('manager'), 'salesDocuments', documentId),
    ).toMatchObject({ id: documentId });
    expect(
      await service.get(actor('manager'), 'payments', paymentId),
    ).toMatchObject({ id: paymentId, salesDocumentId: documentId });
  });
});

describe('payment settlement', () => {
  // Saves settings for one test and puts them back after it.
  const useSettings = async (
    onTestFinished: (callback: () => unknown) => void,
    patch: { baseCurrency?: string; exchangeRates?: Record<string, number> },
  ) => {
    const before = await service.settings();
    onTestFinished(async () => {
      await service.saveSettings(actor('admin'), {
        baseCurrency: before.baseCurrency,
        exchangeRates: before.exchangeRates,
      });
    });
    await service.saveSettings(actor('admin'), patch);
  };
  // A document for 100 USD, unless it says otherwise.
  const document = (values: Record<string, unknown> = {}) =>
    service.save(actor('rep'), 'salesDocuments', {
      kind: 'commercialInvoice',
      currency: 'USD',
      items: [{ name: 'Goods', quantity: 1, unitPrice: 100 }],
      ...values,
    });
  const read = (id: string) => service.get(actor('rep'), 'salesDocuments', id);

  it('settles a document as its payments are added, edited, moved and deleted', async () => {
    const doc = await document();
    const id = toText(doc.id);
    expect(doc).toMatchObject({ paidAmount: 0, paymentStatus: 'unpaid' });
    const first = await save({
      ...base,
      name: 'Settlement first',
      amount: 25,
      salesDocumentId: id,
    });
    expect(await read(id)).toMatchObject({
      paidAmount: 25,
      paymentStatus: 'partial',
    });
    const second = await save({
      ...base,
      name: 'Settlement second',
      amount: 75,
      salesDocumentId: id,
    });
    expect(await read(id)).toMatchObject({
      paidAmount: 100,
      paymentStatus: 'paid',
    });
    // An edit of one payment settles its document again ...
    await save({ amount: 50 }, toText(second.id));
    expect(await read(id)).toMatchObject({
      paidAmount: 75,
      paymentStatus: 'partial',
    });
    // ... moving it settles both the old and the new document ...
    const other = await document();
    const otherId = toText(other.id);
    await save({ salesDocumentId: otherId }, toText(second.id));
    expect(await read(id)).toMatchObject({
      paidAmount: 25,
      paymentStatus: 'partial',
    });
    expect(await read(otherId)).toMatchObject({
      paidAmount: 50,
      paymentStatus: 'partial',
    });
    // ... and deleting it settles what is left. (An administrator deletes:
    // the sales sets give deleting a payment to the manager alone, and only
    // of what they created.)
    await service.remove(actor('admin'), 'payments', toText(second.id));
    expect(await read(otherId)).toMatchObject({
      paidAmount: 0,
      paymentStatus: 'unpaid',
    });
    await service.remove(actor('admin'), 'payments', toText(first.id));
    expect(await read(id)).toMatchObject({
      paidAmount: 0,
      paymentStatus: 'unpaid',
    });
  });

  it('converts a payment in another currency at the rates in force, skipping one without a rate', async ({
    onTestFinished,
  }) => {
    await useSettings(onTestFinished, {
      baseCurrency: 'USD',
      exchangeRates: { EUR: 0.5 },
    });
    const doc = await document();
    const id = toText(doc.id);
    // 10 EUR at 0.5 USD each: 5 USD.
    await save({
      ...base,
      name: 'Euros',
      amount: 10,
      currency: 'EUR',
      salesDocumentId: id,
    });
    expect((await read(id)).paidAmount).toBe(5);
    // No rate for JPY: left out rather than guessed at.
    await save({
      ...base,
      name: 'Yen',
      amount: 1000,
      currency: 'JPY',
      salesDocumentId: id,
    });
    expect((await read(id)).paidAmount).toBe(5);
    // The document's own currency converts too: 10 USD into a EUR document
    // at 0.5 is 20 EUR.
    const euros = await document({ currency: 'EUR' });
    await save({
      ...base,
      name: 'Dollars',
      amount: 10,
      currency: 'USD',
      salesDocumentId: toText(euros.id),
    });
    expect((await read(toText(euros.id))).paidAmount).toBe(20);
  });

  it('marks a document paid within a cent and overpaid beyond it', async () => {
    const doc = await document();
    const id = toText(doc.id);
    await save({
      ...base,
      name: 'A cent short',
      amount: 100.01,
      salesDocumentId: id,
    });
    expect(await read(id)).toMatchObject({ paymentStatus: 'paid' });
    await save({
      ...base,
      name: 'Beyond',
      amount: 10,
      salesDocumentId: id,
    });
    expect(await read(id)).toMatchObject({
      paidAmount: 110.01,
      paymentStatus: 'overpaid',
    });
  });

  it('sums payments exactly and rounds the settled total', async () => {
    // The lines are 0.1 + 0.2, and so are the payments: the document is
    // settled at 0.3, not 0.30000000000000004, and is paid for its 0.30.
    const doc = await document({
      items: [
        { name: 'A', quantity: 1, unitPrice: 0.1 },
        { name: 'B', quantity: 1, unitPrice: 0.2 },
      ],
    });
    const id = toText(doc.id);
    for (const amount of [0.1, 0.2])
      await save({
        ...base,
        name: `Tenths ${amount}`,
        amount,
        salesDocumentId: id,
      });
    expect(await read(id)).toMatchObject({
      paidAmount: 0.3,
      paymentStatus: 'paid',
    });
  });

  it('settles a document at the half cent of its total', async () => {
    // A payment at total ± 0.005: the cent of tolerance covers the half
    // cent, and past it the status moves.
    for (const [amount, paidAmount, paymentStatus] of [
      [99.995, 100, 'paid'],
      [100.005, 100.01, 'paid'],
      [100.015, 100.02, 'overpaid'],
      [99.98, 99.98, 'partial'],
    ] as const) {
      const doc = await document();
      await save({
        ...base,
        name: `Boundary ${amount}`,
        amount,
        salesDocumentId: toText(doc.id),
      });
      expect(await read(toText(doc.id))).toMatchObject({
        paidAmount,
        paymentStatus,
      });
    }
  });

  it('rounds a converted payment', async ({ onTestFinished }) => {
    await useSettings(onTestFinished, {
      baseCurrency: 'USD',
      exchangeRates: { EUR: 0.333333 },
    });
    const doc = await document();
    // 10 EUR at 0.333333 is 3.33333 USD: money, kept as 3.33.
    await save({
      ...base,
      name: 'Converted',
      amount: 10,
      currency: 'EUR',
      salesDocumentId: toText(doc.id),
    });
    expect((await read(toText(doc.id))).paidAmount).toBe(3.33);
  });

  it('refuses a client writing the settled fields', async () => {
    for (const values of [{ paidAmount: 5 }, { paymentStatus: 'paid' }])
      await expect(
        service.save(actor('rep'), 'salesDocuments', {
          kind: 'quotation',
          currency: 'USD',
          ...values,
        }),
      ).rejects.toMatchObject({ code: 'invalidInput' });
    await expect(
      save({ ...base, receiptId: 'not-mine' }),
    ).rejects.toMatchObject({ code: 'invalidInput' });
  });

  it('takes the documents’ locks in one order, so payments exchanged between them do not deadlock', async () => {
    const first = await document();
    const second = await document();
    const a = toText(first.id);
    const b = toText(second.id);
    // Two payments moving between the same two documents: each settlement
    // names one now and the other before. Run at once, they would each hold
    // the row the other wants unless both take them in the same order.
    await Promise.all([
      database.transaction(({ query }) =>
        settlePaymentDocuments(service, query, { salesDocumentId: b }, {
          salesDocumentId: a,
        } as unknown as CrmRecord),
      ),
      database.transaction(({ query }) =>
        settlePaymentDocuments(service, query, { salesDocumentId: a }, {
          salesDocumentId: b,
        } as unknown as CrmRecord),
      ),
    ]);
    // Both settled, each from no payments: unpaid.
    for (const id of [a, b])
      expect(await read(id)).toMatchObject({
        paidAmount: 0,
        paymentStatus: 'unpaid',
      });
  });
});

describe('payment receipts', () => {
  it('issues one receipt per payment, with its figures, and frees the payment when it is deleted', async () => {
    const company = await service.save(actor('manager'), 'companies', {
      name: 'Receipt Co',
    });
    const contact = await service.save(actor('manager'), 'contacts', {
      name: 'Receipt Person',
      companyId: company.id,
    });
    const opportunity = await service.save(actor('manager'), 'opportunities', {
      name: 'Receipt deal',
      companyId: company.id,
    });
    const paid = await service.save(actor('manager'), 'salesDocuments', {
      kind: 'proformaInvoice',
      currency: 'EUR',
      companyId: company.id,
      contactId: contact.id,
      opportunityId: opportunity.id,
      items: [{ name: 'Goods', quantity: 1, unitPrice: 200 }],
    });
    const payment = await service.save(actor('manager'), 'payments', {
      ...base,
      name: 'Deposit for receipt test',
      amount: 120,
      currency: 'EUR',
      salesDocumentId: paid.id,
      reference: ' TT-9 ',
    });
    const paymentId = toText(payment.id);
    const issue = () =>
      request(`/payments/${paymentId}/receipt`, 'manager', 'POST');
    const response = await issue();
    expect(response.status).toBe(201);
    const receipt = (
      (await response.json()) as { data: Record<string, unknown> }
    ).data;
    expect(receipt).toMatchObject({
      kind: 'receipt',
      currency: 'EUR',
      total: 120,
      companyId: company.id,
      contactId: contact.id,
      opportunityId: opportunity.id,
    });
    expect(toText(receipt.number)).toMatch(/^RC-/);
    expect(toText(receipt.notes)).toContain('TT-9');
    expect(
      toText(
        (await service.get(actor('manager'), 'payments', paymentId)).receiptId,
      ),
    ).toBe(toText(receipt.id));
    // Sent again: the same receipt, and no second one.
    const again = await issue();
    expect(again.status).toBe(201);
    expect(((await again.json()) as { data: { id: string } }).data.id).toBe(
      toText(receipt.id),
    );
    expect(
      await database
        .query()
        .selectFrom('crmSalesDocuments')
        .select('id')
        .where('kind', '=', 'receipt')
        .where('notes', 'like', '%Deposit for receipt test%')
        .execute(),
    ).toHaveLength(1);
    // Deleted: the payment keeps no link and may get another receipt.
    await service.remove(
      actor('manager'),
      'salesDocuments',
      toText(receipt.id),
    );
    expect(
      await service.get(actor('manager'), 'payments', paymentId),
    ).toMatchObject({ receiptId: null });
    const third = await issue();
    expect(third.status).toBe(201);
    expect(((await third.json()) as { data: { id: string } }).data.id).not.toBe(
      toText(receipt.id),
    );
  });

  it('takes the company from the payment when it pays no document', async () => {
    const company = await service.save(actor('manager'), 'companies', {
      name: 'Standalone Co',
    });
    const payment = await service.save(actor('manager'), 'payments', {
      ...base,
      name: 'Standalone payment',
      companyId: company.id,
    });
    const response = await request(
      `/payments/${toText(payment.id)}/receipt`,
      'manager',
      'POST',
    );
    expect(response.status).toBe(201);
    expect(
      ((await response.json()) as { data: Record<string, unknown> }).data,
    ).toMatchObject({ kind: 'receipt', companyId: company.id, total: 100 });
  });

  it('refuses a reader without the payment write or the document create', async () => {
    const payment = await service.save(actor('manager'), 'payments', {
      ...base,
      name: 'Guarded payment',
    });
    const path = `/payments/${toText(payment.id)}/receipt`;
    expect((await request(path, 'manager', 'POST')).status).toBe(201);
    expect((await request(path, 'outsider', 'POST')).status).toBe(403);
    expect((await request(path, undefined, 'POST')).status).toBe(401);
  });

  // Issues the receipt of a payment as the manager, answering it.
  const issueReceipt = async (paymentId: string) => {
    const response = await request(
      `/payments/${paymentId}/receipt`,
      'manager',
      'POST',
    );
    expect(response.status).toBe(201);
    return ((await response.json()) as { data: Record<string, unknown> }).data;
  };

  it('keeps an issued receipt in step with its payment', async () => {
    const payment = await service.save(actor('manager'), 'payments', {
      ...base,
      name: 'Original payment',
      amount: 100,
      currency: 'USD',
      reference: 'TT-1',
    });
    const paymentId = toText(payment.id);
    const receipt = await issueReceipt(paymentId);
    expect(receipt).toMatchObject({
      subtotal: 100,
      total: 100,
      currency: 'USD',
    });
    // The amount, currency, name and bank slip all change: the receipt says
    // what came in now.
    await service.save(
      actor('manager'),
      'payments',
      {
        amount: 150.5,
        currency: 'EUR',
        name: 'Revised payment',
        reference: 'TT-2',
      },
      paymentId,
    );
    const synced = await service.get(
      actor('manager'),
      'salesDocuments',
      toText(receipt.id),
    );
    expect(synced).toMatchObject({
      currency: 'EUR',
      subtotal: 150.5,
      total: 150.5,
    });
    expect(synced.items).toEqual([
      expect.objectContaining({
        name: 'Revised payment',
        quantity: 1,
        unitPrice: 150.5,
        amount: 150.5,
      }),
    ]);
    const notes = toText(synced.notes);
    expect(notes).toContain('Revised payment');
    expect(notes).toContain('TT-2');
    expect(notes).not.toContain('TT-1');
  });

  it('clears a payment link to a receipt deleted since when it is saved', async () => {
    const payment = await service.save(actor('manager'), 'payments', {
      ...base,
      name: 'Dangling link',
    });
    const paymentId = toText(payment.id);
    const receipt = await issueReceipt(paymentId);
    // The receipt's delete clears the link too (tested above); this one is
    // deleted outside the service, leaving the link behind, as an older
    // database or a direct write may.
    await database
      .query()
      .deleteFrom('crmSalesDocuments')
      .where('id', '=', toText(receipt.id))
      .execute();
    const saved = await service.save(
      actor('manager'),
      'payments',
      { amount: 120 },
      paymentId,
    );
    expect(saved).toMatchObject({ receiptId: null });
    expect(
      await service.get(actor('manager'), 'payments', paymentId),
    ).toMatchObject({ receiptId: null });
  });

  it('keeps an issued receipt when its payment is deleted', async () => {
    const payment = await service.save(actor('manager'), 'payments', {
      ...base,
      name: 'Payment kept as history',
      amount: 80,
    });
    const paymentId = toText(payment.id);
    const receipt = await issueReceipt(paymentId);
    await service.remove(actor('manager'), 'payments', paymentId);
    // The receipt is a historical snapshot: the payment's delete leaves it.
    expect(
      await service.get(actor('manager'), 'salesDocuments', toText(receipt.id)),
    ).toMatchObject({
      id: receipt.id,
      kind: 'receipt',
      total: 80,
      currency: 'USD',
    });
  });

  it('keeps a receipt a self-consistent snapshot of what came in', async ({
    onTestFinished,
  }) => {
    // Rates in force: the base is USD and a euro is half a dollar.
    const before = await service.settings();
    onTestFinished(() => service.saveSettings(actor('admin'), before));
    await service.saveSettings(actor('admin'), {
      baseCurrency: 'USD',
      exchangeRates: { EUR: 0.5 },
    });
    // The document the payment pays, in the payment's currency.
    const document = await service.save(actor('manager'), 'salesDocuments', {
      kind: 'commercialInvoice',
      currency: 'USD',
      items: [{ name: 'Goods', quantity: 1, unitPrice: 500 }],
    });
    const documentId = toText(document.id);
    const payment = await service.save(actor('manager'), 'payments', {
      ...base,
      name: 'Snapshot payment',
      amount: 100,
      currency: 'USD',
      salesDocumentId: documentId,
    });
    const paymentId = toText(payment.id);
    const receipt = await issueReceipt(paymentId);
    const receiptId = toText(receipt.id);
    expect(receipt).toMatchObject({
      subtotal: 100,
      total: 100,
      exchangeRate: 1,
    });
    // A rate the paid document took later: in the same currency, it is the
    // receipt's too.
    await service.save(
      actor('manager'),
      'salesDocuments',
      { exchangeRate: 1.2 },
      documentId,
    );
    // A person's edit of the receipt: a discount, a tax, a second line and
    // an old rate.
    await service.save(
      actor('manager'),
      'salesDocuments',
      {
        discountAmount: 10,
        taxAmount: 5,
        exchangeRate: 9,
        items: [
          { name: 'Snapshot payment', quantity: 1, unitPrice: 100 },
          { name: 'Added by hand', quantity: 2, unitPrice: 3 },
        ],
      },
      receiptId,
    );
    await service.save(
      actor('manager'),
      'payments',
      { amount: 150.5 },
      paymentId,
    );
    const synced = await service.get(
      actor('manager'),
      'salesDocuments',
      receiptId,
    );
    // One line, no discount or tax: subtotal - discount + tax is the total.
    expect(synced).toMatchObject({
      currency: 'USD',
      subtotal: 150.5,
      discountAmount: 0,
      taxAmount: 0,
      total: 150.5,
      exchangeRate: 1.2,
    });
    expect(synced.items).toEqual([
      expect.objectContaining({ quantity: 1, unitPrice: 150.5, amount: 150.5 }),
    ]);
    // Another currency takes the rate in force for it: the paid document's
    // is in dollars and says nothing about euros.
    await service.save(
      actor('manager'),
      'payments',
      { currency: 'EUR' },
      paymentId,
    );
    expect(
      await service.get(actor('manager'), 'salesDocuments', receiptId),
    ).toMatchObject({
      currency: 'EUR',
      subtotal: 150.5,
      discountAmount: 0,
      taxAmount: 0,
      total: 150.5,
      exchangeRate: 0.5,
    });
  });

  it('keeps a settled receipt as it was when its payment changes', async () => {
    const payment = await service.save(actor('manager'), 'payments', {
      ...base,
      name: 'Settled receipt',
      amount: 100,
    });
    const paymentId = toText(payment.id);
    const receipt = await issueReceipt(paymentId);
    const receiptId = toText(receipt.id);
    // Accepted is final: the document keeps its content.
    await service.save(
      actor('manager'),
      'salesDocuments',
      { status: 'accepted' },
      receiptId,
    );
    await service.save(
      actor('manager'),
      'payments',
      { amount: 150 },
      paymentId,
    );
    expect(
      await service.get(actor('manager'), 'salesDocuments', receiptId),
    ).toMatchObject({ status: 'accepted', subtotal: 100, total: 100 });
  });

  it('waits for a receipt held by another edit, so neither write is lost', async () => {
    const payment = await service.save(actor('manager'), 'payments', {
      ...base,
      name: 'Held receipt',
      amount: 100,
    });
    const paymentId = toText(payment.id);
    const receipt = await issueReceipt(paymentId);
    const receiptId = toText(receipt.id);
    let release!: () => void;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    let locked!: () => void;
    const isLocked = new Promise<void>((resolve) => {
      locked = resolve;
    });
    // Another edit holding the receipt's row, not yet committed.
    const editing = database.transaction(async ({ query }) => {
      await lockRow(query, 'crmSalesDocuments', receiptId);
      locked();
      await held;
      await query
        .updateTable('crmSalesDocuments')
        .set({ terms: 'Kept edit' })
        .where('id', '=', receiptId)
        .execute();
    });
    await isLocked;
    let synced = false;
    const saving = service
      .save(actor('manager'), 'payments', { amount: 150 }, paymentId)
      .then((saved) => {
        synced = true;
        return saved;
      });
    await new Promise((resolve) => setTimeout(resolve, 100));
    // The sync waits for the row instead of writing over the edit.
    expect(synced).toBe(false);
    release();
    await editing;
    await saving;
    expect(
      await service.get(actor('manager'), 'salesDocuments', receiptId),
    ).toMatchObject({ total: 150, terms: 'Kept edit' });
  });
});

describe('transaction retry', () => {
  it('tries a deadlocked or serialization-failed transaction again, a bounded number of times', async () => {
    let attempts = 0;
    expect(
      await withTransactionRetry(async () => {
        attempts += 1;
        if (attempts === 1)
          throw Object.assign(new Error('deadlock'), { code: '40P01' });
        if (attempts === 2)
          throw Object.assign(new Error('serialization failure'), {
            code: '40001',
          });
        return 'committed';
      }),
    ).toBe('committed');
    expect(attempts).toBe(3);
    expect(TRANSACTION_ATTEMPTS).toBe(3);
  });

  it('reads MySQL’s deadlock and lock wait timeout from the code or the errno', async () => {
    for (const failure of [
      { code: 'ER_LOCK_DEADLOCK', errno: 1213 },
      { errno: 1205 },
      // A wrapper keeping the driver's error as the cause.
      { cause: { code: '40P01' } },
    ]) {
      let attempts = 0;
      await expect(
        withTransactionRetry(async () => {
          attempts += 1;
          throw Object.assign(new Error('mysql'), failure);
        }),
      ).rejects.toThrow('mysql');
      expect(attempts).toBe(TRANSACTION_ATTEMPTS);
    }
  });

  it('answers any other failure at once, without trying again', async () => {
    let attempts = 0;
    await expect(
      withTransactionRetry(async () => {
        attempts += 1;
        throw Object.assign(new Error('unique'), { code: '23505' });
      }),
    ).rejects.toThrow('unique');
    expect(attempts).toBe(1);
  });
});
