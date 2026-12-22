import path from 'node:path';
import { describeMigration } from '@nocobase/app-testing/server';
import { describe, expect, it } from 'vitest';
import { toText } from '../../../server/providers/crm/schema.js';
import { actor, service, startCrmServer } from '../../helpers/crm-server.js';

startCrmServer();

describeMigration('202612190005_crm_products', {
  sources: [
    {
      packageName: 'crm-products-test',
      directory: path.resolve(
        import.meta.dirname,
        '../../../database/main/migrations',
      ),
    },
  ],
  up: async ({ connection, expectCollection }) => {
    const products = expectCollection('crmProducts');
    await products.toExist();
    for (const name of [
      'id',
      'name',
      'ownerId',
      'createdById',
      'createdAt',
      'updatedAt',
      'sku',
      'spec',
      'hsCode',
      'unit',
      'currency',
      'unitPrice',
      'description',
      'active',
    ])
      await products.toHaveField(name);
    await products.toHaveField('sku', { type: 'string', nullable: false });
    await products.toHaveField('hsCode', {
      type: 'string',
      nullable: true,
      length: 20,
    });
    await products.toHaveField('unit', {
      type: 'string',
      nullable: true,
      length: 20,
    });
    // A product's SKU identifies it: the index refuses a second one.
    await products.toHaveIndex(['sku'], { unique: true });
    const at = new Date().toISOString();
    const insert = (id: string, sku: string) =>
      connection.query
        .insertInto('crmProducts')
        .values({
          id,
          name: `Product ${id}`,
          ownerId: 'rep',
          createdById: 'rep',
          createdAt: at,
          updatedAt: at,
          sku,
          currency: 'USD',
          unitPrice: 9.5,
          active: true,
        })
        .execute();
    await insert('migration-product', 'SKU-1');
    expect(
      await connection.query
        .selectFrom('crmProducts')
        .select(['sku', 'unitPrice', 'active'])
        .where('id', '=', 'migration-product')
        .executeTakeFirstOrThrow(),
    ).toEqual({ sku: 'SKU-1', unitPrice: 9.5, active: true });
    await expect(insert('migration-product-2', 'SKU-1')).rejects.toThrow();
  },
  down: async ({ expectCollection }) => {
    await expectCollection('crmProducts').not.toExist();
  },
});

describe('products', () => {
  const save = (values: Record<string, unknown>, id?: string) =>
    service.save(actor('rep'), 'products', values, id);

  it('creates a product, trims its labels, defaults it active and reads it back', async () => {
    const product = await save({
      sku: '  SKU-100  ',
      name: 'Widget',
      spec: '10 mm',
      hsCode: ' 8471300000 ',
      unit: 'PCS',
      currency: 'USD',
      unitPrice: 12.5,
      description: 'A widget',
    });
    expect(product).toMatchObject({
      sku: 'SKU-100',
      name: 'Widget',
      spec: '10 mm',
      hsCode: '8471300000',
      unit: 'PCS',
      currency: 'USD',
      unitPrice: 12.5,
      active: true,
    });
    const read = await service.get(
      actor('rep'),
      'products',
      toText(product.id),
    );
    expect(read).toMatchObject({ sku: 'SKU-100', active: true });
    const list = await service.list(actor('rep'), 'products', {
      ids: toText(product.id),
    });
    expect(list.data.map((row) => toText(row.id))).toEqual([
      toText(product.id),
    ]);
    // An edit keeps what it does not send.
    expect(
      await save({ active: false, unit: '' }, toText(product.id)),
    ).toMatchObject({ sku: 'SKU-100', unit: null, active: false });
  });

  it('refuses a product without its required fields', async () => {
    const filled = {
      sku: 'SKU-REQ',
      name: 'Required',
      currency: 'USD',
      unitPrice: 1,
    };
    for (const [missing, field] of [
      [{ ...filled, sku: undefined }, 'sku'],
      [{ ...filled, sku: '   ' }, 'sku'],
      [{ ...filled, name: undefined }, 'name'],
      [{ ...filled, currency: undefined }, 'currency'],
      [{ ...filled, unitPrice: undefined }, 'unitPrice'],
    ] as const)
      await expect(save(missing)).rejects.toMatchObject({
        code: 'required',
        field,
      });
  });

  it('refuses an invalid price, currency, customs code or unit', async () => {
    const base = { sku: 'SKU-BAD', name: 'Bad', currency: 'USD', unitPrice: 1 };
    for (const unitPrice of [-1, Number.NaN, Number.POSITIVE_INFINITY, 1e15])
      await expect(save({ ...base, unitPrice })).rejects.toMatchObject({
        code: 'invalidInput',
        field: 'unitPrice',
      });
    await expect(save({ ...base, currency: 'XXX' })).rejects.toMatchObject({
      code: 'invalidInput',
      field: 'currency',
    });
    await expect(
      save({ ...base, hsCode: '1'.repeat(21) }),
    ).rejects.toMatchObject({ code: 'invalidInput', field: 'hsCode' });
    await expect(save({ ...base, unit: 'U'.repeat(21) })).rejects.toMatchObject(
      { code: 'invalidInput', field: 'unit' },
    );
    // Exactly the limit is kept.
    const limit = await save({
      ...base,
      sku: 'SKU-LIMIT',
      hsCode: '1'.repeat(20),
      unit: 'U'.repeat(20),
    });
    expect(limit).toMatchObject({
      hsCode: '1'.repeat(20),
      unit: 'U'.repeat(20),
    });
  });

  it('keeps stock as a count, starting at nothing', async () => {
    const product = await save({
      sku: 'SKU-STOCK',
      name: 'Stocked',
      currency: 'USD',
      unitPrice: 1,
    });
    // A new product starts with no stock.
    expect(product.stockQuantity).toBe(0);
    // It is editable, and a fraction is kept (kilograms of something).
    expect(
      await save({ stockQuantity: 25.5 }, toText(product.id)),
    ).toMatchObject({ stockQuantity: 25.5 });
    // An edit that sends none keeps it, and an empty value is no clearing:
    // the count is never null.
    expect(await save({ name: 'Renamed' }, toText(product.id))).toMatchObject({
      stockQuantity: 25.5,
    });
    expect(
      await save({ stockQuantity: null }, toText(product.id)),
    ).toMatchObject({ stockQuantity: 25.5 });
    // Bounds: nothing below zero and nothing past the number limit.
    for (const stockQuantity of [
      -1,
      1e15,
      Number.NaN,
      Number.POSITIVE_INFINITY,
    ])
      await expect(
        save({ stockQuantity }, toText(product.id)),
      ).rejects.toMatchObject({ code: 'invalidInput', field: 'stockQuantity' });
    // Exactly the limits are kept.
    expect(await save({ stockQuantity: 0 }, toText(product.id))).toMatchObject({
      stockQuantity: 0,
    });
    expect(
      await save({ stockQuantity: 1e14 }, toText(product.id)),
    ).toMatchObject({ stockQuantity: 1e14 });
  });

  it('refuses a second product with the same SKU, here and at the index', async () => {
    const first = await save({
      sku: 'SKU-DUP',
      name: 'First',
      currency: 'USD',
      unitPrice: 1,
    });
    await expect(
      save({ sku: ' SKU-DUP ', name: 'Second', currency: 'USD', unitPrice: 2 }),
    ).rejects.toMatchObject({ code: 'conflict', field: 'sku' });
    // The product itself keeps its SKU when it is edited.
    await expect(
      save({ name: 'First renamed' }, toText(first.id)),
    ).resolves.toMatchObject({ sku: 'SKU-DUP', name: 'First renamed' });
  });

  it('fills a document line from the product it references', async () => {
    const product = await save({
      sku: 'SKU-LINE',
      name: 'Line widget',
      hsCode: '8471300000',
      unit: 'SET',
      currency: 'USD',
      unitPrice: 25,
    });
    const productId = toText(product.id);
    const document = (items: unknown) =>
      service.save(actor('rep'), 'salesDocuments', {
        kind: 'quotation',
        currency: 'USD',
        items,
      });
    // What the line leaves out comes from the product.
    const filled = await document([{ productId, quantity: 2 }]);
    expect(filled.items).toEqual([
      {
        name: 'Line widget',
        quantity: 2,
        unitPrice: 25,
        amount: 50,
        productId,
        hsCode: '8471300000',
      },
    ]);
    expect(filled.total).toBe(50);
    // What it gives is kept; a missing customs code is still the product's.
    const kept = await document([
      {
        productId,
        name: ' Custom name ',
        quantity: 1,
        unitPrice: 10,
        hsCode: '9999999999',
      },
    ]);
    expect(kept.items).toEqual([
      {
        name: 'Custom name',
        quantity: 1,
        unitPrice: 10,
        amount: 10,
        productId,
        hsCode: '9999999999',
      },
    ]);
    const fallback = await document([
      { productId, name: 'Named', quantity: 1, unitPrice: 9, hsCode: '' },
    ]);
    expect(fallback.items).toMatchObject([{ hsCode: '8471300000' }]);
  });

  it('refuses a line naming a product that does not exist or a bad customs code', async () => {
    const document = (items: unknown) =>
      service.save(actor('rep'), 'salesDocuments', {
        kind: 'quotation',
        currency: 'USD',
        items,
      });
    await expect(
      document([{ productId: 'does-not-exist', quantity: 1 }]),
    ).rejects.toMatchObject({ code: 'invalidInput', field: 'items' });
    await expect(
      document([
        { name: 'Widget', quantity: 1, unitPrice: 1, hsCode: '1'.repeat(21) },
      ]),
    ).rejects.toMatchObject({ code: 'invalidInput', field: 'items' });
  });

  it('refuses to delete a product a document line names, reading the lines as JSON', async () => {
    const product = await service.save(actor('manager'), 'products', {
      sku: 'SKU-DELETE',
      name: 'Delete me',
      currency: 'USD',
      unitPrice: 3,
    });
    const productId = toText(product.id);
    const document = await service.save(actor('manager'), 'salesDocuments', {
      kind: 'quotation',
      currency: 'USD',
      items: [{ productId, quantity: 1 }],
    });
    expect(
      (await service.detail(actor('manager'), 'products', productId)).blockers,
    ).toMatchObject({ salesDocuments: 1 });
    await expect(
      service.remove(actor('manager'), 'products', productId),
    ).rejects.toMatchObject({ code: 'relatedRecords', status: 409 });
    // The document gone, the product may go too.
    await service.remove(
      actor('manager'),
      'salesDocuments',
      toText(document.id),
    );
    // The text match alone is not a reference: the id in a line's name is
    // not a product link.
    await service.save(actor('manager'), 'salesDocuments', {
      kind: 'quotation',
      currency: 'USD',
      items: [{ name: `About ${productId}`, quantity: 1, unitPrice: 1 }],
    });
    expect(
      (await service.detail(actor('manager'), 'products', productId)).blockers
        .salesDocuments,
    ).toBeUndefined();
    await expect(
      service.remove(actor('manager'), 'products', productId),
    ).resolves.toBeUndefined();
  });
});
