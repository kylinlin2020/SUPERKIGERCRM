import path from 'node:path';
import { existsSync, readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { describeMigration } from '@nocobase/app-testing/server';
import { describe, expect, it, onTestFinished } from 'vitest';
import {
  SALES_DOCUMENT_FILE_NAME_LIMIT,
  salesDocumentPdfDefinition,
  salesDocumentPdfFileName,
  salesDocumentPdfFonts,
} from '../../../server/providers/crm/sales-document-pdf.js';
import {
  escapeHtml,
  type PrintLocale,
} from '../../../server/providers/crm/sales-document-print.js';
import { withNumberRetry } from '../../../server/providers/crm/sales-documents.js';
import { printLabels } from '../../../server/locales/crm-print/index.js';
import { toText } from '../../../server/providers/crm/schema.js';
import {
  actor,
  database,
  request,
  router,
  sentAbout,
  service,
  startCrmServer,
} from '../../helpers/crm-server.js';

startCrmServer();

const fields = [
  'kind',
  'number',
  'opportunityId',
  'companyId',
  'contactId',
  'currency',
  'exchangeRate',
  'validUntil',
  'status',
  'items',
  'subtotal',
  'discountAmount',
  'taxAmount',
  'total',
  'notes',
  'terms',
  'attachments',
] as const;

describeMigration('202612190002_crm_sales_documents', {
  sources: [
    {
      packageName: 'crm-sales-documents-test',
      directory: path.resolve(
        import.meta.dirname,
        '../../../database/main/migrations',
      ),
    },
  ],
  up: async ({ connection, expectCollection }) => {
    const documents = expectCollection('crmSalesDocuments');
    await documents.toExist();
    for (const name of fields) await documents.toHaveField(name);
    for (const name of [
      'kind',
      'number',
      'opportunityId',
      'companyId',
      'contactId',
      'status',
    ])
      await documents.toHaveIndex([name]);
    // A document's number identifies it: the index refuses a second one.
    await documents.toHaveIndex(['number'], { unique: true });
    const at = new Date().toISOString();
    const insert = (id: string, number: string) =>
      connection.query
        .insertInto('crmSalesDocuments')
        .values({
          id,
          name: number,
          ownerId: 'rep',
          createdById: 'rep',
          createdAt: at,
          updatedAt: at,
          kind: 'quotation',
          number,
          currency: 'USD',
          status: 'draft',
          items: JSON.stringify([
            { name: 'Widget', quantity: 2, unitPrice: 50, amount: 100 },
          ]),
          subtotal: 100,
          discountAmount: 0,
          taxAmount: 0,
          total: 100,
        })
        .execute();
    await insert('migration-doc', 'QT-20260101-0001');
    expect(
      await connection.query
        .selectFrom('crmSalesDocuments')
        .select(['number', 'total'])
        .where('id', '=', 'migration-doc')
        .executeTakeFirstOrThrow(),
    ).toEqual({ number: 'QT-20260101-0001', total: 100 });
    await expect(
      insert('migration-doc-2', 'QT-20260101-0001'),
    ).rejects.toThrow();
  },
  down: async ({ expectCollection }) => {
    await expectCollection('crmSalesDocuments').not.toExist();
  },
});

describeMigration('202612190003_crm_approval_sales_document', {
  sources: [
    {
      packageName: 'crm-sales-documents-test',
      directory: path.resolve(
        import.meta.dirname,
        '../../../database/main/migrations',
      ),
    },
  ],
  up: async ({ expectCollection }) => {
    const approvals = expectCollection('crmApprovals');
    await approvals.toExist();
    await approvals.toHaveField('salesDocumentId');
    await approvals.toHaveIndex(['salesDocumentId']);
  },
  down: async ({ expectCollection }) => {
    await expectCollection('crmApprovals').not.toHaveField('salesDocumentId');
  },
});

describeMigration('202612200001_crm_sales_document_origin', {
  sources: [
    {
      packageName: 'crm-sales-documents-test',
      directory: path.resolve(
        import.meta.dirname,
        '../../../database/main/migrations',
      ),
    },
  ],
  up: async ({ expectCollection }) => {
    const documents = expectCollection('crmSalesDocuments');
    await documents.toExist();
    await documents.toHaveField('originCountry', {
      type: 'string',
      nullable: true,
      length: 100,
    });
  },
  down: async ({ expectCollection }) => {
    await expectCollection('crmSalesDocuments').not.toHaveField(
      'originCountry',
    );
  },
});

describeMigration('202612190004_crm_sales_document_shipping', {
  sources: [
    {
      packageName: 'crm-sales-documents-test',
      directory: path.resolve(
        import.meta.dirname,
        '../../../database/main/migrations',
      ),
    },
  ],
  up: async ({ expectCollection }) => {
    const documents = expectCollection('crmSalesDocuments');
    await documents.toExist();
    const shipping = {
      portOfLoading: 100,
      portOfDestination: 100,
      vessel: 150,
      blNumber: 100,
      containerNo: 200,
    } as const;
    for (const [name, length] of Object.entries(shipping))
      await documents.toHaveField(name, {
        type: 'string',
        nullable: true,
        length,
      });
    await documents.toHaveField('shippingMarks', {
      type: 'text',
      nullable: true,
    });
  },
  down: async ({ expectCollection }) => {
    for (const name of [
      'portOfLoading',
      'portOfDestination',
      'vessel',
      'blNumber',
      'containerNo',
      'shippingMarks',
    ])
      await expectCollection('crmSalesDocuments').not.toHaveField(name);
  },
});

describeMigration('202612220001_crm_stock', {
  sources: [
    // The knowledge base plugin's tables, which an earlier CRM migration
    // (202612210001_kb_default_space) reads; the running application runs
    // them before its own.
    {
      packageName: 'knowledge',
      directory: path.resolve(
        'node_modules/@nocobase/app-plugin-knowledge/dist/database/migrations',
      ),
    },
    {
      packageName: 'crm-sales-documents-test',
      directory: path.resolve(
        import.meta.dirname,
        '../../../database/main/migrations',
      ),
    },
  ],
  // A product from before the stock column: it starts at nothing.
  before: async ({ database }) => {
    const at = new Date().toISOString();
    await database
      .query()
      .insertInto('crmProducts')
      .values({
        id: 'stocked-product',
        name: 'Stocked product',
        ownerId: 'rep',
        createdById: 'rep',
        createdAt: at,
        updatedAt: at,
        sku: 'SKU-STOCK-MIGRATION',
        currency: 'USD',
        unitPrice: 1,
        active: true,
      })
      .execute();
  },
  up: async ({ database, expectCollection }) => {
    const products = expectCollection('crmProducts');
    await products.toExist();
    await products.toHaveField('stockQuantity', {
      type: 'double',
      nullable: false,
    });
    expect(
      await database
        .query()
        .selectFrom('crmProducts')
        .select('stockQuantity')
        .where('id', '=', 'stocked-product')
        .executeTakeFirstOrThrow(),
    ).toEqual({ stockQuantity: 0 });
    const documents = expectCollection('crmSalesDocuments');
    await documents.toExist();
    await documents.toHaveField('stockMovedAt', {
      type: 'datetimeTz',
      nullable: true,
    });
  },
  down: async ({ expectCollection }) => {
    await expectCollection('crmSalesDocuments').not.toHaveField('stockMovedAt');
    await expectCollection('crmProducts').not.toHaveField('stockQuantity');
  },
});

describeMigration('202612200002_crm_sales_document_approval', {
  sources: [
    {
      packageName: 'crm-sales-documents-test',
      directory: path.resolve(
        import.meta.dirname,
        '../../../database/main/migrations',
      ),
    },
  ],
  // A document with two approvals: the newest is its current one.
  before: async ({ database }) => {
    const at = new Date().toISOString();
    await database
      .query()
      .insertInto('crmSalesDocuments')
      .values({
        id: 'approval-document',
        name: 'QT-20260101-0009',
        number: 'QT-20260101-0009',
        ownerId: 'rep',
        createdById: 'rep',
        createdAt: at,
        updatedAt: at,
        kind: 'quotation',
        currency: 'USD',
        status: 'draft',
      })
      .execute();
    for (const [id, createdAt] of [
      ['older-approval', '2026-01-01T00:00:00.000Z'],
      ['newer-approval', '2026-01-02T00:00:00.000Z'],
    ])
      await database
        .query()
        .insertInto('crmApprovals')
        .values({
          id,
          name: id,
          ownerId: 'rep',
          createdById: 'rep',
          createdAt,
          updatedAt: createdAt,
          opportunityId: 'deal',
          topic: 'discount',
          status: 'withdrawn',
          lifecycleVersion: 1,
          salesDocumentId: 'approval-document',
        })
        .execute();
  },
  up: async ({ database, expectCollection }) => {
    await expectCollection('crmSalesDocuments').toHaveField('approvalId');
    expect(
      await database
        .query()
        .selectFrom('crmSalesDocuments')
        .select('approvalId')
        .where('id', '=', 'approval-document')
        .executeTakeFirstOrThrow(),
    ).toEqual({ approvalId: 'newer-approval' });
  },
  down: async ({ expectCollection }) => {
    await expectCollection('crmSalesDocuments').not.toHaveField('approvalId');
  },
});

describeMigration('202612200004_crm_sales_document_origin_link', {
  sources: [
    {
      packageName: 'crm-sales-documents-test',
      directory: path.resolve(
        import.meta.dirname,
        '../../../database/main/migrations',
      ),
    },
  ],
  up: async ({ expectCollection }) => {
    const documents = expectCollection('crmSalesDocuments');
    await documents.toExist();
    await documents.toHaveField('originDocumentId', {
      type: 'string',
      nullable: true,
      length: 36,
    });
    await documents.toHaveIndex(['originDocumentId']);
  },
  down: async ({ expectCollection }) => {
    await expectCollection('crmSalesDocuments').not.toHaveField(
      'originDocumentId',
    );
  },
});

const sequence = (number: unknown): number =>
  Number(toText(number).split('-').at(-1));

describe('sales documents', () => {
  it('creates a quotation, recomputing its lines and totals', async () => {
    const company = await service.save(actor('rep'), 'companies', {
      name: 'Quote Co',
    });
    const opportunity = await service.save(actor('rep'), 'opportunities', {
      name: 'Quote deal',
      companyId: company.id,
    });
    const doc = await service.save(actor('rep'), 'salesDocuments', {
      kind: 'quotation',
      opportunityId: opportunity.id,
      companyId: company.id,
      currency: 'USD',
      items: [
        { name: ' Widget ', quantity: 2, unitPrice: 50, amount: 999 },
        { name: 'Setup', quantity: 1, unitPrice: 25.5 },
      ],
      discountAmount: 10,
      taxAmount: 5,
      // What the client says the totals are is ignored.
      subtotal: 1,
      total: 2,
    });
    expect(doc.number).toMatch(/^QT-\d{8}-\d{4}$/);
    expect(doc.name).toBe(doc.number);
    expect(doc.items).toEqual([
      { name: 'Widget', quantity: 2, unitPrice: 50, amount: 100 },
      { name: 'Setup', quantity: 1, unitPrice: 25.5, amount: 25.5 },
    ]);
    expect(doc).toMatchObject({
      kind: 'quotation',
      status: 'draft',
      currency: 'USD',
      subtotal: 125.5,
      discountAmount: 10,
      taxAmount: 5,
      total: 120.5,
      // The base currency is always 1.
      exchangeRate: 1,
    });
    const read = await service.get(
      actor('rep'),
      'salesDocuments',
      toText(doc.id),
    );
    expect(read).toMatchObject({ total: 120.5 });
    expect(read.items).toEqual(doc.items);
  });

  it('rounds every amount to its cents', async () => {
    const save = (values: Record<string, unknown>) =>
      service.save(actor('rep'), 'salesDocuments', {
        kind: 'quotation',
        currency: 'USD',
        ...values,
      });
    // 0.1 + 0.2 is 0.30000000000000004 as doubles: the document keeps 0.3.
    const tenths = await save({
      items: [
        { name: 'A', quantity: 1, unitPrice: 0.1 },
        { name: 'B', quantity: 1, unitPrice: 0.2 },
      ],
    });
    expect(tenths.items).toEqual([
      { name: 'A', quantity: 1, unitPrice: 0.1, amount: 0.1 },
      { name: 'B', quantity: 1, unitPrice: 0.2, amount: 0.2 },
    ]);
    expect(tenths).toMatchObject({ subtotal: 0.3, total: 0.3 });
    // A line's amount is its rounded product: 3 × 0.335 is 1.01, not
    // 1.0050000000000001.
    const product = await save({
      items: [{ name: 'C', quantity: 3, unitPrice: 0.335 }],
    });
    expect(product.items).toEqual([
      { name: 'C', quantity: 3, unitPrice: 0.335, amount: 1.01 },
    ]);
    expect(product).toMatchObject({ subtotal: 1.01, total: 1.01 });
    // The discount and the tax are money too, and the total is rounded once
    // at the end: 10.01 - 0.1 + 0.2.
    const taxed = await save({
      items: [{ name: 'D', quantity: 1, unitPrice: 10.005 }],
      discountAmount: 0.1,
      taxAmount: 0.2,
    });
    expect(taxed).toMatchObject({
      subtotal: 10.01,
      discountAmount: 0.1,
      taxAmount: 0.2,
      total: 10.11,
    });
    // A discount in fractions of a cent is kept as the cent it stands for.
    expect(
      await save({
        items: [{ name: 'E', quantity: 1, unitPrice: 1 }],
        discountAmount: 0.005,
      }),
    ).toMatchObject({ discountAmount: 0.01, total: 0.99 });
  });

  it('starts a document as a draft with no lines', async () => {
    const doc = await service.save(actor('rep'), 'salesDocuments', {
      kind: 'proformaInvoice',
      currency: 'USD',
    });
    expect(doc).toMatchObject({
      status: 'draft',
      items: [],
      subtotal: 0,
      discountAmount: 0,
      taxAmount: 0,
      total: 0,
    });
    expect(doc.number).toMatch(/^PI-\d{8}-\d{4}$/);
    const commercial = await service.save(actor('rep'), 'salesDocuments', {
      kind: 'commercialInvoice',
      currency: 'USD',
    });
    expect(commercial.number).toMatch(/^CI-\d{8}-\d{4}$/);
    await expect(
      service.save(actor('rep'), 'salesDocuments', { currency: 'USD' }),
    ).rejects.toMatchObject({ code: 'required', field: 'kind' });
  });

  it('numbers each new kind with its own prefix and titles it', async () => {
    const kinds: [string, string, string, string][] = [
      ['salesContract', 'SC', '销售合同', 'Sales contract'],
      ['salesOrder', 'SO', '销售订单', 'Sales order'],
      ['deliveryNote', 'DN', '交货单', 'Delivery note'],
      ['certificateOfOrigin', 'CO', '原产地证', 'Certificate of origin'],
      ['receipt', 'RC', '收款收据', 'Receipt'],
    ];
    for (const [kind, prefix, chinese, english] of kinds) {
      const document = await service.save(actor('rep'), 'salesDocuments', {
        kind,
        currency: 'USD',
      });
      expect(document.number).toMatch(new RegExp(`^${prefix}-\\d{8}-\\d{4}$`));
      expect(document.name).toBe(document.number);
      const page = `/salesDocuments/${toText(document.id)}/print`;
      expect(await (await request(page, 'rep')).text()).toContain(chinese);
      expect(
        await (await request(`${page}?lang=en-US`, 'rep')).text(),
      ).toContain(english);
    }
  });

  it('requires a unit price only on the priced documents', async () => {
    const items = [{ name: 'Goods', quantity: 2 }];
    for (const kind of ['packingList', 'deliveryNote', 'certificateOfOrigin']) {
      const document = await service.save(actor('rep'), 'salesDocuments', {
        kind,
        currency: 'USD',
        items,
      });
      expect(document.items).toEqual([
        { name: 'Goods', quantity: 2, unitPrice: 0, amount: 0 },
      ]);
    }
    for (const kind of [
      'quotation',
      'proformaInvoice',
      'commercialInvoice',
      'salesContract',
      'salesOrder',
      'receipt',
    ]) {
      await expect(
        service.save(actor('rep'), 'salesDocuments', {
          kind,
          currency: 'USD',
          items,
        }),
      ).rejects.toMatchObject({ code: 'invalidInput', field: 'items' });
    }
  });

  it('keeps a delivery note’s cartons and weights', async () => {
    const document = await service.save(actor('rep'), 'salesDocuments', {
      kind: 'deliveryNote',
      currency: 'USD',
      items: [
        {
          name: 'Carton A',
          quantity: 10,
          cartons: 2,
          grossWeight: 12.5,
          netWeight: 11,
        },
      ],
    });
    expect(document.items).toEqual([
      {
        name: 'Carton A',
        quantity: 10,
        unitPrice: 0,
        amount: 0,
        cartons: 2,
        grossWeight: 12.5,
        netWeight: 11,
      },
    ]);
    expect(document).toMatchObject({ subtotal: 0, total: 0 });
  });

  it('keeps a certificate of origin’s HS codes and country, not weights', async () => {
    const document = await service.save(actor('rep'), 'salesDocuments', {
      kind: 'certificateOfOrigin',
      currency: 'USD',
      originCountry: ' China ',
      items: [
        {
          name: 'Widget',
          quantity: 3,
          hsCode: ' 8471.30 ',
          cartons: 2,
          grossWeight: 5,
        },
      ],
    });
    expect(document.originCountry).toBe('China');
    expect(document.items).toEqual([
      {
        name: 'Widget',
        quantity: 3,
        unitPrice: 0,
        amount: 0,
        hsCode: '8471.30',
      },
    ]);
    // Its country is a short text, as its column is.
    await expect(
      service.save(actor('rep'), 'salesDocuments', {
        kind: 'certificateOfOrigin',
        currency: 'USD',
        originCountry: 'x'.repeat(101),
      }),
    ).rejects.toMatchObject({ code: 'invalidInput', field: 'originCountry' });
    const longest = await service.save(actor('rep'), 'salesDocuments', {
      kind: 'certificateOfOrigin',
      currency: 'USD',
      originCountry: 'x'.repeat(100),
    });
    expect(toText(longest.originCountry)).toHaveLength(100);
  });

  it('refuses shipment details longer than their columns, not at the database', async () => {
    const limits = {
      portOfLoading: 100,
      portOfDestination: 100,
      vessel: 150,
      blNumber: 100,
      containerNo: 200,
    } as const;
    for (const [key, limit] of Object.entries(limits)) {
      const longest = await service.save(actor('rep'), 'salesDocuments', {
        kind: 'commercialInvoice',
        currency: 'USD',
        [key]: 'x'.repeat(limit),
      });
      expect(toText(longest[key])).toHaveLength(limit);
      // One more character is the field's refusal (400), not the column's
      // error from the database (500).
      await expect(
        service.save(actor('rep'), 'salesDocuments', {
          kind: 'commercialInvoice',
          currency: 'USD',
          [key]: 'x'.repeat(limit + 1),
        }),
      ).rejects.toMatchObject({
        code: 'invalidInput',
        status: 400,
        field: key,
      });
    }
    // Through the API it is the standard field violation.
    const response = await request('/salesDocuments', 'rep', 'POST', {
      kind: 'commercialInvoice',
      currency: 'USD',
      portOfLoading: 'x'.repeat(101),
    });
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({
      error: { fieldViolations: [{ field: 'portOfLoading' }] },
    });
    // The shipping marks are a long text and keep its limit.
    await expect(
      service.save(actor('rep'), 'salesDocuments', {
        kind: 'commercialInvoice',
        currency: 'USD',
        shippingMarks: 'x'.repeat(30001),
      }),
    ).rejects.toMatchObject({ code: 'invalidInput', field: 'shippingMarks' });
    const marks = await service.save(actor('rep'), 'salesDocuments', {
      kind: 'commercialInvoice',
      currency: 'USD',
      shippingMarks: 'x'.repeat(30000),
    });
    expect(toText(marks.shippingMarks)).toHaveLength(30000);
  });

  it('numbers each document of a day in sequence, per kind', async () => {
    const first = await service.save(actor('rep'), 'salesDocuments', {
      kind: 'proformaInvoice',
      currency: 'USD',
    });
    const second = await service.save(actor('rep'), 'salesDocuments', {
      kind: 'proformaInvoice',
      currency: 'USD',
    });
    const quotation = await service.save(actor('rep'), 'salesDocuments', {
      kind: 'quotation',
      currency: 'USD',
    });
    expect(second.number).toBe(
      first.number.replace(/\d+$/, (n) =>
        String(Number(n) + 1).padStart(n.length, '0'),
      ),
    );
    expect(sequence(second.number)).toBe(sequence(first.number) + 1);
    expect(quotation.number).toMatch(/^QT-/);
    // A number someone else already took is refused.
    const taken = 'QT-TAKEN-0001';
    await service.save(actor('rep'), 'salesDocuments', {
      kind: 'quotation',
      currency: 'USD',
      number: taken,
    });
    await expect(
      service.save(actor('rep'), 'salesDocuments', {
        kind: 'quotation',
        currency: 'USD',
        number: taken,
      }),
    ).rejects.toMatchObject({ code: 'conflict', field: 'number' });
  });

  it('refuses lines that are malformed or out of bounds', async () => {
    const bad = (items: unknown) =>
      expect(
        service.save(actor('rep'), 'salesDocuments', {
          kind: 'quotation',
          currency: 'USD',
          items,
        }),
      ).rejects.toMatchObject({ code: 'invalidInput', field: 'items' });
    await bad('lines');
    await bad({ name: 'Widget' });
    await bad(
      Array.from({ length: 101 }, (_, i) => ({
        name: `Line ${i}`,
        quantity: 1,
        unitPrice: 1,
      })),
    );
    await bad([{ name: '   ', quantity: 1, unitPrice: 1 }]);
    await bad([{ name: 'Widget', quantity: 0, unitPrice: 1 }]);
    await bad([{ name: 'Widget', quantity: -1, unitPrice: 1 }]);
    await bad([{ name: 'Widget', quantity: 1, unitPrice: -1 }]);
    await bad([{ name: 'Widget', quantity: 1, unitPrice: Number.NaN }]);
    await bad([{ name: 'Widget', quantity: 1e9, unitPrice: 1e9 }]);
  });

  it('creates a packing list, keeping its lines’ cartons and weights', async () => {
    const doc = await service.save(actor('rep'), 'salesDocuments', {
      kind: 'packingList',
      currency: 'USD',
      items: [
        {
          name: ' Carton A ',
          quantity: 10,
          cartons: 2,
          grossWeight: 12.5,
          netWeight: 11,
        },
        { name: 'Spare parts', quantity: 3 },
      ],
    });
    expect(doc.number).toMatch(/^PL-\d{8}-\d{4}$/);
    expect(doc.name).toBe(doc.number);
    // No price given: nothing to price, and the totals stay at 0.
    expect(doc.items).toEqual([
      {
        name: 'Carton A',
        quantity: 10,
        unitPrice: 0,
        amount: 0,
        cartons: 2,
        grossWeight: 12.5,
        netWeight: 11,
      },
      { name: 'Spare parts', quantity: 3, unitPrice: 0, amount: 0 },
    ]);
    expect(doc).toMatchObject({
      kind: 'packingList',
      subtotal: 0,
      discountAmount: 0,
      taxAmount: 0,
      total: 0,
    });
  });

  it('prices a packing list line that gives a unit price', async () => {
    const doc = await service.save(actor('rep'), 'salesDocuments', {
      kind: 'packingList',
      currency: 'USD',
      items: [{ name: 'Boxed set', quantity: 4, unitPrice: 2.5, cartons: 1 }],
    });
    expect(doc.items).toEqual([
      {
        name: 'Boxed set',
        quantity: 4,
        unitPrice: 2.5,
        amount: 10,
        cartons: 1,
      },
    ]);
    expect(doc).toMatchObject({ subtotal: 10, total: 10 });
  });

  it('leaves cartons and weights off the other documents', async () => {
    const doc = await service.save(actor('rep'), 'salesDocuments', {
      kind: 'quotation',
      currency: 'USD',
      items: [
        {
          name: 'Widget',
          quantity: 1,
          unitPrice: 5,
          cartons: 2,
          grossWeight: 3,
          netWeight: 2,
        },
      ],
    });
    expect(doc.items).toEqual([
      { name: 'Widget', quantity: 1, unitPrice: 5, amount: 5 },
    ]);
  });

  it('saves and reads the shipment details, clearing them when empty', async () => {
    const doc = await service.save(actor('rep'), 'salesDocuments', {
      kind: 'packingList',
      currency: 'USD',
      portOfLoading: ' Ningbo ',
      portOfDestination: 'Rotterdam',
      vessel: 'MV Example / 012E',
      blNumber: 'BL-001',
      containerNo: 'MSKU1234567',
      shippingMarks: 'ACME\nPO 42',
    });
    expect(doc).toMatchObject({
      portOfLoading: 'Ningbo',
      portOfDestination: 'Rotterdam',
      vessel: 'MV Example / 012E',
      blNumber: 'BL-001',
      containerNo: 'MSKU1234567',
      shippingMarks: 'ACME\nPO 42',
    });
    const read = await service.get(
      actor('rep'),
      'salesDocuments',
      toText(doc.id),
    );
    expect(read).toMatchObject({
      portOfDestination: 'Rotterdam',
      shippingMarks: 'ACME\nPO 42',
    });
    // All optional: an empty value clears one.
    const cleared = await service.save(
      actor('rep'),
      'salesDocuments',
      { vessel: '', blNumber: null },
      toText(doc.id),
    );
    expect(cleared).toMatchObject({
      vessel: null,
      blNumber: null,
      portOfLoading: 'Ningbo',
    });
  });

  it('refuses malformed cartons or weights on a packing list', async () => {
    const bad = (line: Record<string, unknown>) =>
      expect(
        service.save(actor('rep'), 'salesDocuments', {
          kind: 'packingList',
          currency: 'USD',
          items: [{ name: 'Goods', quantity: 1, ...line }],
        }),
      ).rejects.toMatchObject({ code: 'invalidInput', field: 'items' });
    await bad({ cartons: 0 });
    await bad({ cartons: -1 });
    await bad({ cartons: 1.5 });
    await bad({ cartons: '2' });
    await bad({ cartons: Number.NaN });
    await bad({ grossWeight: -1 });
    await bad({ grossWeight: Number.NaN });
    await bad({ grossWeight: Number.POSITIVE_INFINITY });
    await bad({ netWeight: -0.5 });
    await bad({ netWeight: '1' });
    // The quantity is still the line's own: a packing list has goods.
    await expect(
      service.save(actor('rep'), 'salesDocuments', {
        kind: 'packingList',
        currency: 'USD',
        items: [{ name: 'Goods', quantity: 0, cartons: 1 }],
      }),
    ).rejects.toMatchObject({ code: 'invalidInput', field: 'items' });
  });

  it('refuses a negative discount or tax, and a total below zero', async () => {
    const line = [{ name: 'Widget', quantity: 1, unitPrice: 10 }];
    const save = (values: Record<string, unknown>) =>
      service.save(actor('rep'), 'salesDocuments', {
        kind: 'quotation',
        currency: 'USD',
        items: line,
        ...values,
      });
    await expect(save({ discountAmount: -1 })).rejects.toMatchObject({
      code: 'invalidInput',
      field: 'discountAmount',
    });
    await expect(save({ taxAmount: -1 })).rejects.toMatchObject({
      code: 'invalidInput',
      field: 'taxAmount',
    });
    await expect(save({ discountAmount: 11 })).rejects.toMatchObject({
      code: 'invalidInput',
      field: 'discountAmount',
    });
    await expect(save({ taxAmount: 1e15 })).rejects.toMatchObject({
      code: 'invalidInput',
      field: 'taxAmount',
    });
  });

  it('snapshots the exchange rate, keeping it through an edit', async () => {
    const before = await service.settings();
    onTestFinished(() => service.saveSettings(actor('admin'), before));
    await service.saveSettings(actor('admin'), {
      exchangeRates: { EUR: 0.5 },
    });
    const doc = await service.save(actor('rep'), 'salesDocuments', {
      kind: 'quotation',
      currency: 'EUR',
    });
    expect(doc.exchangeRate).toBe(0.5);
    // An edit keeps the rate the document was made at ...
    const edited = await service.save(
      actor('rep'),
      'salesDocuments',
      { notes: 'Edited' },
      toText(doc.id),
    );
    expect(edited.exchangeRate).toBe(0.5);
    // ... and changing its currency takes the new one's (USD is the base).
    const moved = await service.save(
      actor('rep'),
      'salesDocuments',
      { currency: 'USD' },
      toText(doc.id),
    );
    expect(moved.exchangeRate).toBe(1);
    // A currency with no saved rate is left empty.
    const none = await service.save(actor('rep'), 'salesDocuments', {
      kind: 'quotation',
      currency: 'JPY',
    });
    expect(none.exchangeRate).toBeNull();
  });

  it('moves a document only along its states, locking it once settled', async () => {
    // A new document is a draft: the later states are moves, not a creation.
    await expect(
      service.save(actor('rep'), 'salesDocuments', {
        kind: 'quotation',
        currency: 'USD',
        status: 'accepted',
      }),
    ).rejects.toMatchObject({ code: 'approvalLocked' });
    const document = await service.save(actor('rep'), 'salesDocuments', {
      kind: 'quotation',
      currency: 'USD',
    });
    const id = toText(document.id);
    const move = (status: string) =>
      service.save(actor('rep'), 'salesDocuments', { status }, id);
    expect((await move('sent')).status).toBe('sent');
    expect((await move('accepted')).status).toBe('accepted');
    // Accepted is final: no way back, and no other state.
    for (const status of ['draft', 'rejected', 'expired'])
      await expect(move(status)).rejects.toMatchObject({
        code: 'approvalLocked',
      });
    // Nor is its content edited.
    await expect(
      service.save(actor('rep'), 'salesDocuments', { notes: 'Changed' }, id),
    ).rejects.toMatchObject({ code: 'approvalLocked' });
  });

  it('never changes a document’s kind once it is created', async () => {
    const document = await service.save(actor('rep'), 'salesDocuments', {
      kind: 'quotation',
      currency: 'USD',
    });
    const id = toText(document.id);
    // The kind decides the number's prefix, which lines are allowed and
    // what the page prints: it is set at creation.
    await expect(
      service.save(actor('rep'), 'salesDocuments', { kind: 'salesOrder' }, id),
    ).rejects.toMatchObject({ code: 'invalidInput', field: 'kind' });
    const response = await request(`/salesDocuments/${id}`, 'rep', 'PATCH', {
      kind: 'salesOrder',
    });
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({
      error: { reason: 'INVALID_INPUT', metadata: { field: 'kind' } },
    });
    // Sending the kind it already is, with another change, is no change of
    // kind.
    expect(
      await service.save(
        actor('rep'),
        'salesDocuments',
        { kind: 'quotation', notes: 'Still a quotation' },
        id,
      ),
    ).toMatchObject({ kind: 'quotation', notes: 'Still a quotation' });
  });

  it('tries a numbered write again when another took its number, a bounded number of times', async () => {
    let attempts = 0;
    expect(
      await withNumberRetry(async () => {
        attempts += 1;
        if (attempts < 3)
          throw Object.assign(new Error('duplicate number'), { code: '23505' });
        return 'numbered';
      }),
    ).toBe('numbered');
    expect(attempts).toBe(3);
    // Not a number conflict: answered as it is, not tried again.
    await expect(
      withNumberRetry(async () => {
        throw Object.assign(new Error('refused'), { code: '23503' });
      }),
    ).rejects.toThrow('refused');
    // A number never freed ends as the CRM's conflict, not an endless retry.
    let tries = 0;
    await expect(
      withNumberRetry(async () => {
        tries += 1;
        throw Object.assign(new Error('duplicate number'), { code: '23505' });
      }),
    ).rejects.toMatchObject({ code: 'conflict', field: 'number' });
    expect(tries).toBeGreaterThan(1);
    expect(tries).toBeLessThan(10);
  });

  it('settles a document again when its total changes under its payments', async () => {
    const doc = await service.save(actor('rep'), 'salesDocuments', {
      kind: 'quotation',
      currency: 'USD',
      items: [{ name: 'Goods', quantity: 1, unitPrice: 100 }],
    });
    const id = toText(doc.id);
    await service.save(actor('rep'), 'payments', {
      name: 'Partial payment',
      amount: 60,
      currency: 'USD',
      receivedAt: '2026-12-19',
      salesDocumentId: id,
    });
    const read = () => service.get(actor('rep'), 'salesDocuments', id);
    expect(await read()).toMatchObject({
      paidAmount: 60,
      paymentStatus: 'partial',
    });
    // A draft is still editable: its total may move under what was paid.
    await service.save(
      actor('rep'),
      'salesDocuments',
      { items: [{ name: 'Goods', quantity: 1, unitPrice: 60 }] },
      id,
    );
    expect(await read()).toMatchObject({
      paidAmount: 60,
      paymentStatus: 'paid',
    });
    await service.save(
      actor('rep'),
      'salesDocuments',
      { items: [{ name: 'Goods', quantity: 1, unitPrice: 200 }] },
      id,
    );
    expect(await read()).toMatchObject({
      paidAmount: 60,
      paymentStatus: 'partial',
    });
  });
});

describe('sales document print', () => {
  // A document with everything the page shows: lines, amounts in a currency
  // with a saved rate, a date, and text that would be markup if unescaped.
  const printable = async () => {
    const company = await service.save(actor('rep'), 'companies', {
      name: 'Acme <Print> Co',
    });
    const contact = await service.save(actor('rep'), 'contacts', {
      name: 'Ada Lovelace',
      companyId: company.id,
    });
    const opportunity = await service.save(actor('rep'), 'opportunities', {
      name: 'Big <Deal>',
      companyId: company.id,
    });
    const document = await service.save(actor('rep'), 'salesDocuments', {
      kind: 'quotation',
      companyId: company.id,
      contactId: contact.id,
      opportunityId: opportunity.id,
      currency: 'EUR',
      exchangeRate: 0.5,
      validUntil: '2026-07-01',
      items: [
        {
          name: 'Widget <script>alert(1)</script>',
          quantity: 2,
          unitPrice: 50,
        },
        { name: 'Setup', quantity: 1, unitPrice: 25.5 },
      ],
      discountAmount: 10,
      taxAmount: 5,
      notes: '<script>alert("notes")</script>',
      terms: 'Net 30 & due',
    });
    return { company, contact, opportunity, document };
  };

  it('refuses the page signed out or without access, and serves it to a reader', async () => {
    const { document } = await printable();
    const path = `/salesDocuments/${toText(document.id)}/print`;
    expect((await request(path)).status).toBe(401);
    expect((await request(path, 'outsider')).status).toBe(403);
    const response = await request(path, 'rep');
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe(
      'text/html; charset=utf-8',
    );
    expect(response.headers.get('cache-control')).toBe('private, no-store');
    expect(
      (await request('/salesDocuments/no-such-document/print', 'rep')).status,
    ).toBe(404);
  });

  it('returns a complete page with the lines, totals and references', async () => {
    const { company, contact, opportunity, document } = await printable();
    const html = await (
      await request(`/salesDocuments/${toText(document.id)}/print`, 'rep')
    ).text();
    expect(html).toMatch(/^<!doctype html>/);
    expect(html).toContain('<html lang="zh-CN">');
    expect(html).toContain('报价单');
    expect(html).toContain(toText(document.number));
    expect(html).toContain('Acme &lt;Print&gt; Co');
    for (const name of [company.name, contact.name, opportunity.name])
      expect(html).toContain(escapeHtml(toText(name)));
    expect(html).toContain('Widget &lt;script&gt;alert(1)&lt;/script&gt;');
    expect(html).toContain('Setup');
    // 125.50 subtotal, 10 discount, 5 tax, 120.50 total, in EUR.
    for (const amount of ['125.50', '10.00', '5.00', '120.50'])
      expect(html).toContain(`EUR ${amount}`);
    expect(html).toContain('汇率');
    expect(html).toContain('0.5');
    expect(html).toContain('2026-07-01');
    expect(html).toContain('备注');
    expect(html).toContain('条款');
    // Every value is escaped: none of what was saved as markup is served
    // as markup.
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;');
    expect(html).toContain('Net 30 &amp; due');
  });

  it('prints the amounts at their cents', async () => {
    const document = await service.save(actor('rep'), 'salesDocuments', {
      kind: 'quotation',
      currency: 'USD',
      items: [{ name: 'Widget', quantity: 3, unitPrice: 0.335 }],
    });
    const html = await (
      await request(
        `/salesDocuments/${toText(document.id)}/print?lang=en-US`,
        'rep',
      )
    ).text();
    // The line is 1.01, not 1.0050000000000001, and so are its totals.
    expect(html).toContain('USD 1.01');
    expect(html).not.toContain('1.005');
  });

  it('labels the page in the language asked for', async () => {
    const { document } = await printable();
    const path = `/salesDocuments/${toText(document.id)}/print?lang=en-US`;
    const response = await request(path, 'rep');
    expect(response.status).toBe(200);
    const html = await response.text();
    expect(html).toContain('<html lang="en-US">');
    expect(html).toContain('Quotation');
    expect(html).toContain('Total');
    expect(html).toContain('Exchange rate');
    expect(html).not.toContain('报价单');
  });

  it('labels the page in every language the CRM offers, refusing an unknown one', async () => {
    const { document } = await printable();
    const path = `/salesDocuments/${toText(document.id)}/print`;
    // Each of the twelve is served, with its own labels and lang.
    for (const lang of [
      'en-US',
      'zh-CN',
      'zh-TW',
      'ja-JP',
      'es-ES',
      'pt-BR',
      'fr-FR',
      'de-DE',
      'vi-VN',
      'id-ID',
      'ko-KR',
      'ru-RU',
    ]) {
      const response = await request(`${path}?lang=${lang}`, 'rep');
      expect(response.status).toBe(200);
      expect(await response.text()).toContain(`<html lang="${lang}">`);
    }
    const japanese = await (await request(`${path}?lang=ja-JP`, 'rep')).text();
    expect(japanese).toContain('見積書');
    expect(japanese).toContain('合計');
    expect(japanese).toContain('備考');
    const german = await (await request(`${path}?lang=de-DE`, 'rep')).text();
    expect(german).toContain('Angebot');
    expect(german).toContain('Gesamt');
    expect(german).toContain('Notizen');
    // Traditional Chinese is its own, not the Simplified.
    const traditional = await (
      await request(`${path}?lang=zh-TW`, 'rep')
    ).text();
    expect(traditional).toContain('報價單');
    expect(traditional).not.toContain('报价单');
    // A language the CRM does not offer is a bad request, for the PDF too.
    expect((await request(`${path}?lang=xx-XX`, 'rep')).status).toBe(400);
    expect((await request(`${path}.pdf?lang=xx-XX`, 'rep')).status).toBe(400);
  });

  it('watermarks a rejected or expired document, not an accepted one', async () => {
    // Each status is final, so each is a document of its own, moved from
    // draft as the service allows.
    const settled = async (status: string): Promise<string> => {
      const { document } = await printable();
      const id = toText(document.id);
      await service.save(actor('rep'), 'salesDocuments', { status }, id);
      return (
        await request(`/salesDocuments/${id}/print?lang=zh-CN`, 'rep')
      ).text();
    };
    const rejected = await settled('rejected');
    expect(rejected).toContain('class="watermark"');
    expect(rejected).toContain('已驳回');
    const expired = await settled('expired');
    expect(expired).toContain('class="watermark expired"');
    expect(expired).toContain('已过期');
    // An accepted document stands: nothing is drawn over it.
    const accepted = await settled('accepted');
    expect(accepted).not.toContain('class="watermark');
  });

  it('prints a packing list as cartons, counts and weights', async () => {
    const document = await service.save(actor('rep'), 'salesDocuments', {
      kind: 'packingList',
      currency: 'USD',
      items: [
        {
          name: 'Carton A',
          quantity: 10,
          cartons: 2,
          grossWeight: 12.5,
          netWeight: 11,
        },
        {
          name: 'Carton B',
          quantity: 4,
          cartons: 1,
          grossWeight: 3.25,
          netWeight: 3,
        },
      ],
    });
    const html = await (
      await request(`/salesDocuments/${toText(document.id)}/print`, 'rep')
    ).text();
    expect(html).toContain('装箱单');
    for (const label of ['序号', '品名', '箱数', '数量', '毛重', '净重'])
      expect(html).toContain(label);
    // No money on a packing list.
    expect(html).not.toContain('单价');
    expect(html).not.toContain('金额');
    // The four totals: 3 cartons, 14 pieces, 15.75 kg gross, 14 kg net.
    for (const label of ['合计箱数', '总数量', '总毛重', '总净重'])
      expect(html).toContain(label);
    expect(html).toContain('15.75 kg');
    expect(html).toContain('14 kg');
    const english = await (
      await request(
        `/salesDocuments/${toText(document.id)}/print?lang=en-US`,
        'rep',
      )
    ).text();
    expect(english).toContain('Packing List');
    expect(english).toContain('Cartons');
    expect(english).not.toContain('Unit price');
  });

  it('prints the seller, bank and shipping blocks of a commercial invoice', async ({
    onTestFinished,
  }) => {
    const before = (await service.settings()).documentProfile;
    onTestFinished(async () => {
      await service.saveSettings(actor('admin'), { documentProfile: before });
    });
    await service.saveSettings(actor('admin'), {
      documentProfile: {
        companyName: 'Acme <Export> Co',
        companyAddress: '1 Harbour Road\nNingbo',
        companyPhone: '+86 574 1234',
        companyEmail: 'docs@example.com',
        bankName: 'Bank of <China>',
        bankAccountName: 'Acme Export Co',
        bankAccountNumber: '6222 0000',
        bankSwift: 'BKCHCNBJ',
      },
    });
    const document = await service.save(actor('rep'), 'salesDocuments', {
      kind: 'commercialInvoice',
      currency: 'USD',
      portOfLoading: 'Ningbo',
      portOfDestination: 'Rotterdam',
      vessel: 'MV Example / 012E',
      blNumber: 'BL-001',
      containerNo: 'MSKU1234567',
      shippingMarks: 'ACME <42>',
      items: [{ name: 'Widget', quantity: 2, unitPrice: 50 }],
    });
    const html = await (
      await request(
        `/salesDocuments/${toText(document.id)}/print?lang=en-US`,
        'rep',
      )
    ).text();
    expect(html).toContain('Commercial Invoice');
    // The seller's letterhead, escaped.
    for (const value of [
      'Acme &lt;Export&gt; Co',
      '1 Harbour Road',
      '+86 574 1234',
      'docs@example.com',
    ])
      expect(html).toContain(value);
    // The bank it is paid through, escaped.
    for (const value of [
      'Bank details',
      'Bank of &lt;China&gt;',
      'Acme Export Co',
      '6222 0000',
      'BKCHCNBJ',
    ])
      expect(html).toContain(value);
    // The shipment, escaped.
    for (const value of [
      'Shipping details',
      'Port of loading',
      'Rotterdam',
      'MV Example / 012E',
      'BL-001',
      'MSKU1234567',
      'ACME &lt;42&gt;',
    ])
      expect(html).toContain(value);
    // Priced like a proforma invoice: the line and the money's totals.
    expect(html).toContain('USD 100.00');
    expect(html).toContain('Subtotal');
    expect(html).toContain('Total');
    // Nothing saved as markup is served as markup.
    expect(html).not.toContain('<Bank of');
    expect(html).not.toContain('<42>');
  });

  it('shows the bank only on the invoices and the shipment only where goods ship', async ({
    onTestFinished,
  }) => {
    const before = (await service.settings()).documentProfile;
    onTestFinished(async () => {
      await service.saveSettings(actor('admin'), { documentProfile: before });
    });
    await service.saveSettings(actor('admin'), {
      documentProfile: { companyName: 'Seller', bankName: 'Bank' },
    });
    const page = async (kind: string): Promise<string> => {
      const document = await service.save(actor('rep'), 'salesDocuments', {
        kind,
        currency: 'USD',
        portOfLoading: 'Ningbo',
      });
      return (
        await request(
          `/salesDocuments/${toText(document.id)}/print?lang=en-US`,
          'rep',
        )
      ).text();
    };
    const proforma = await page('proformaInvoice');
    expect(proforma).toContain('Bank details');
    expect(proforma).not.toContain('Shipping details');
    const packing = await page('packingList');
    expect(packing).toContain('Shipping details');
    expect(packing).not.toContain('Bank details');
    const quotation = await page('quotation');
    expect(quotation).not.toContain('Bank details');
    expect(quotation).not.toContain('Shipping details');
    const commercial = await page('commercialInvoice');
    expect(commercial).toContain('Bank details');
    expect(commercial).toContain('Shipping details');
  });

  it('prints the new kinds with their own tables and blocks', async ({
    onTestFinished,
  }) => {
    const before = (await service.settings()).documentProfile;
    onTestFinished(async () => {
      await service.saveSettings(actor('admin'), { documentProfile: before });
    });
    await service.saveSettings(actor('admin'), {
      documentProfile: { companyName: 'Seller', bankName: 'Bank' },
    });
    const page = async (
      kind: string,
      values: Record<string, unknown> = {},
    ): Promise<string> => {
      const document = await service.save(actor('rep'), 'salesDocuments', {
        kind,
        currency: 'USD',
        ...values,
      });
      return (
        await request(
          `/salesDocuments/${toText(document.id)}/print?lang=en-US`,
          'rep',
        )
      ).text();
    };
    // A contract is priced and paid through a bank, but ships nothing.
    const contract = await page('salesContract', {
      items: [{ name: 'Widget', quantity: 1, unitPrice: 10 }],
    });
    expect(contract).toContain('Sales contract');
    expect(contract).toContain('Unit price');
    expect(contract).toContain('Bank details');
    expect(contract).not.toContain('Shipping details');
    // A delivery note lists what is packed, and what ships it in.
    const delivery = await page('deliveryNote', {
      portOfLoading: 'Ningbo',
      items: [
        {
          name: 'Carton A',
          quantity: 5,
          cartons: 2,
          grossWeight: 10,
          netWeight: 9,
        },
      ],
    });
    expect(delivery).toContain('Delivery note');
    expect(delivery).toContain('Cartons');
    expect(delivery).toContain('Total cartons');
    expect(delivery).not.toContain('Unit price');
    expect(delivery).toContain('Shipping details');
    // A certificate of origin identifies the goods by customs code and
    // country.
    const origin = await page('certificateOfOrigin', {
      originCountry: 'China',
      items: [{ name: 'Widget', quantity: 3, hsCode: '8471.30' }],
    });
    expect(origin).toContain('Certificate of origin');
    expect(origin).toContain('HS code');
    expect(origin).toContain('8471.30');
    expect(origin).toContain('Country of origin');
    expect(origin).toContain('China');
    expect(origin).not.toContain('Unit price');
    expect(origin).not.toContain('Cartons');
    // A receipt's total is what was received.
    const receipt = await page('receipt', {
      items: [{ name: 'Payment', quantity: 1, unitPrice: 10 }],
    });
    expect(receipt).toContain('Receipt');
    expect(receipt).toContain('Amount received');
    expect(receipt).toContain('Bank details');
    expect(receipt).not.toContain('Shipping details');
  });
});

describe('sales document PDF', () => {
  // A document with everything the PDF shows: lines, amounts in a currency
  // with a saved rate, a date, references and text that would be markup if
  // it were ever handed over as anything but plain text.
  const pdfInput = async (locale: PrintLocale = 'zh-CN') => {
    const company = await service.save(actor('rep'), 'companies', {
      name: 'Acme <Print> Co',
    });
    const contact = await service.save(actor('rep'), 'contacts', {
      name: 'Ada Lovelace',
      companyId: company.id,
    });
    const opportunity = await service.save(actor('rep'), 'opportunities', {
      name: 'Big <Deal>',
      companyId: company.id,
    });
    const document = await service.save(actor('rep'), 'salesDocuments', {
      kind: 'quotation',
      companyId: company.id,
      contactId: contact.id,
      opportunityId: opportunity.id,
      currency: 'EUR',
      exchangeRate: 0.5,
      validUntil: '2026-07-01',
      items: [
        {
          name: 'Widget <script>alert(1)</script>',
          quantity: 2,
          unitPrice: 50,
        },
        { name: 'Setup', quantity: 1, unitPrice: 25.5 },
      ],
      discountAmount: 10,
      taxAmount: 5,
      notes: '<script>alert("notes")</script>',
      terms: 'Net 30 & due',
    });
    return {
      document,
      names: {
        [toText(company.id)]: toText(company.name),
        [toText(contact.id)]: toText(contact.name),
        [toText(opportunity.id)]: toText(opportunity.name),
      },
      locale,
      timeZone: 'Asia/Shanghai',
      baseCurrency: 'USD',
    };
  };

  it('lays the document out with its number, lines and totals', async () => {
    const input = await pdfInput();
    const text = JSON.stringify(salesDocumentPdfDefinition(input));
    expect(text).toContain(toText(input.document.number));
    expect(text).toContain('报价单');
    expect(text).toContain('Widget <script>alert(1)</script>');
    expect(text).toContain('Setup');
    expect(text).toContain('Acme <Print> Co');
    expect(text).toContain('Ada Lovelace');
    expect(text).toContain('Big <Deal>');
    // 125.50 subtotal, 10 discount, 5 tax, 120.50 total, in EUR.
    for (const amount of ['125.50', '10.00', '5.00', '120.50'])
      expect(text).toContain(amount);
    expect(text).toContain('小计');
    expect(text).toContain('合计');
    expect(text).toContain('备注');
    expect(text).toContain('条款');
    expect(text).toContain('2026-07-01');
    // The rate line: 1 EUR = 0.5 USD.
    expect(text).toContain('0.5 USD');
    // Record text stays text: the definition holds no link.
    expect(text).not.toContain('"link"');
  });

  it('labels the definition in English when asked', async () => {
    const text = JSON.stringify(
      salesDocumentPdfDefinition(await pdfInput('en-US')),
    );
    expect(text).toContain('Quotation');
    expect(text).toContain('Total');
    expect(text).not.toContain('报价单');
  });

  it('watermarks a rejected or expired definition, and not an accepted one', async () => {
    const input = await pdfInput('ja-JP');
    const definition = (status: string): string =>
      JSON.stringify(
        salesDocumentPdfDefinition({
          ...input,
          document: { ...input.document, status },
        }),
      );
    expect(definition('rejected')).toContain('却下');
    expect(definition('rejected')).toContain('"watermark"');
    expect(definition('expired')).toContain('期限切れ');
    for (const status of ['draft', 'sent', 'accepted'])
      expect(definition(status)).not.toContain('watermark');
  });

  it('embeds the semibold font for bold text', async () => {
    const fonts = salesDocumentPdfFonts();
    expect(fonts.normal).toMatch(/NotoSansSC-Regular\.ttf$/);
    expect(fonts.bold).toMatch(/NotoSansSC-SemiBold\.ttf$/);
    expect(existsSync(fonts.normal)).toBe(true);
    expect(existsSync(fonts.bold)).toBe(true);
    const input = await pdfInput('de-DE');
    // Bold text (the seller's name, the grand total) names the font family
    // and the bold variant, and the document still draws as a PDF.
    expect(JSON.stringify(salesDocumentPdfDefinition(input))).toContain(
      '"bold":true',
    );
    const response = await request(
      `/salesDocuments/${toText(input.document.id)}/print.pdf?lang=de-DE`,
      'rep',
    );
    expect(response.status).toBe(200);
    const bytes = Buffer.from(await response.arrayBuffer());
    expect(bytes.subarray(0, 5).toString()).toBe('%PDF-');
    expect(bytes.length).toBeGreaterThan(1000);
  });

  it('embeds a Korean font for a Korean document, and it covers the text', async () => {
    // Noto Sans SC has no Hangul, so a Korean document embeds Noto Sans KR.
    const korean = salesDocumentPdfFonts(process.env, 'ko-KR');
    expect(korean.normal).toMatch(/NotoSansKR-Regular\.ttf$/);
    expect(korean.bold).toMatch(/NotoSansKR-SemiBold\.ttf$/);
    expect(existsSync(korean.normal)).toBe(true);
    expect(existsSync(korean.bold)).toBe(true);
    // Every other language keeps Noto Sans SC, which covers its CJK.
    for (const locale of [
      'en-US',
      'zh-CN',
      'zh-TW',
      'ja-JP',
      'de-DE',
    ] as const) {
      const fonts = salesDocumentPdfFonts(process.env, locale);
      expect(fonts.normal).toMatch(/NotoSansSC-Regular\.ttf$/);
      expect(fonts.bold).toMatch(/NotoSansSC-SemiBold\.ttf$/);
    }
    // A font a deployment configured serves every language.
    expect(
      salesDocumentPdfFonts({ CRM_PDF_FONT: 'custom.ttf' }, 'ko-KR').normal,
    ).toBe(path.resolve('custom.ttf'));
    // The common syllables and everything the Korean labels say have
    // glyphs in the font a Korean document embeds...
    const covered = fontCodePoints(korean.normal);
    const text = [
      '한국어',
      '가나다라마바사',
      '서울',
      '안녕하세요',
      ...Object.values(printLabels['ko-KR']),
    ].join('');
    expect(
      [...text]
        .filter((character) => !covered.has(character.codePointAt(0)!))
        .join(''),
    ).toBe('');
    // ...which the Chinese font lacks, which is why Korean needs its own.
    expect(
      fontCodePoints(salesDocumentPdfFonts(process.env, 'zh-CN').normal).has(
        '한'.codePointAt(0)!,
      ),
    ).toBe(false);
    // The definition names the Korean family, and the document prints.
    const input = await pdfInput('ko-KR');
    expect(JSON.stringify(salesDocumentPdfDefinition(input))).toContain(
      'CrmCjkKorean',
    );
    const response = await request(
      `/salesDocuments/${toText(input.document.id)}/print.pdf?lang=ko-KR`,
      'rep',
    );
    expect(response.status).toBe(200);
    const bytes = Buffer.from(await response.arrayBuffer());
    expect(bytes.subarray(0, 5).toString()).toBe('%PDF-');
    expect(bytes.length).toBeGreaterThan(1000);
  });

  it('lays a packing list out with cartons and weights, not prices', async () => {
    const document = await service.save(actor('rep'), 'salesDocuments', {
      kind: 'packingList',
      currency: 'USD',
      items: [
        {
          name: 'Carton A',
          quantity: 10,
          cartons: 2,
          grossWeight: 12.5,
          netWeight: 11,
        },
        {
          name: 'Carton B',
          quantity: 4,
          cartons: 1,
          grossWeight: 3.25,
          netWeight: 3,
        },
      ],
    });
    const text = JSON.stringify(
      salesDocumentPdfDefinition({
        document,
        names: {},
        locale: 'zh-CN',
        timeZone: 'Asia/Shanghai',
      }),
    );
    expect(text).toContain('装箱单');
    for (const label of ['序号', '品名', '箱数', '数量', '毛重', '净重'])
      expect(text).toContain(label);
    expect(text).not.toContain('单价');
    expect(text).not.toContain('金额');
    // 3 cartons, 14 pieces, 15.75 kg gross, 14 kg net.
    expect(text).toContain('合计箱数');
    expect(text).toContain('15.75 kg');
    expect(text).toContain('14 kg');
  });

  it('draws the seller, bank and shipping blocks of a commercial invoice', async () => {
    const profile = {
      companyName: '宁波外贸有限公司',
      companyAddress: '宁波市港口路 1 号',
      companyPhone: '+86 574 1234',
      companyEmail: 'docs@example.com',
      bankName: '中国银行',
      bankAccountName: '宁波外贸收款',
      bankAccountNumber: '6222 0000',
      bankSwift: 'BKCHCNBJ',
    };
    const document = await service.save(actor('rep'), 'salesDocuments', {
      kind: 'commercialInvoice',
      currency: 'USD',
      portOfLoading: '宁波',
      portOfDestination: '鹿特丹',
      vessel: '远洋轮 / 012E',
      blNumber: 'BL-001',
      containerNo: 'MSKU1234567',
      shippingMarks: 'ACME 42',
      items: [{ name: 'Widget', quantity: 2, unitPrice: 50 }],
    });
    const text = JSON.stringify(
      salesDocumentPdfDefinition({
        document,
        names: {},
        locale: 'zh-CN',
        timeZone: 'Asia/Shanghai',
        documentProfile: profile,
      }),
    );
    expect(text).toContain('商业发票');
    // The seller, the bank and the shipment, each as plain text.
    for (const value of [
      '宁波外贸有限公司',
      '宁波市港口路 1 号',
      '+86 574 1234',
      'docs@example.com',
      '银行信息',
      '中国银行',
      '宁波外贸收款',
      '6222 0000',
      'BKCHCNBJ',
      '运输信息',
      '宁波',
      '鹿特丹',
      '远洋轮 / 012E',
      'BL-001',
      'MSKU1234567',
      'ACME 42',
    ])
      expect(text).toContain(value);
    // Its lines and totals are the money ones, as a proforma invoice's.
    expect(text).toContain('小计');
    expect(text).toContain('合计');
    expect(text).toContain('USD 100.00');
    expect(text).not.toContain('"link"');
  });

  it('lays the new kinds out with their own columns and blocks', async () => {
    const definition = async (
      kind: string,
      values: Record<string, unknown> = {},
    ): Promise<string> =>
      JSON.stringify(
        salesDocumentPdfDefinition({
          document: await service.save(actor('rep'), 'salesDocuments', {
            kind,
            currency: 'USD',
            ...values,
          }),
          names: {},
          locale: 'zh-CN',
          timeZone: 'Asia/Shanghai',
        }),
      );
    const contract = await definition('salesContract', {
      items: [{ name: 'Widget', quantity: 1, unitPrice: 10 }],
    });
    expect(contract).toContain('销售合同');
    expect(contract).toContain('单价');
    const delivery = await definition('deliveryNote', {
      items: [
        {
          name: 'Carton A',
          quantity: 5,
          cartons: 2,
          grossWeight: 10,
          netWeight: 9,
        },
      ],
    });
    expect(delivery).toContain('交货单');
    expect(delivery).toContain('箱数');
    expect(delivery).toContain('合计箱数');
    expect(delivery).not.toContain('单价');
    const origin = await definition('certificateOfOrigin', {
      originCountry: 'China',
      items: [{ name: 'Widget', quantity: 3, hsCode: '8471.30' }],
    });
    expect(origin).toContain('原产地证');
    expect(origin).toContain('HS 编码');
    expect(origin).toContain('8471.30');
    expect(origin).toContain('原产地');
    expect(origin).toContain('China');
    expect(origin).not.toContain('单价');
    const receipt = await definition('receipt', {
      items: [{ name: 'Payment', quantity: 1, unitPrice: 10 }],
    });
    expect(receipt).toContain('收款收据');
    expect(receipt).toContain('收款金额');
  });

  it('names a PDF after its kind, number and customer, made safe', async () => {
    const input = await pdfInput();
    const number = toText(input.document.number);
    expect(salesDocumentPdfFileName(input.document)).toBe(
      `Quotation-${number}.pdf`,
    );
    expect(salesDocumentPdfFileName(input.document, input.names)).toBe(
      `Quotation-${number}-Acme-Print-Co.pdf`,
    );
    const packing = await service.save(actor('rep'), 'salesDocuments', {
      kind: 'packingList',
      currency: 'USD',
    });
    expect(salesDocumentPdfFileName(packing)).toMatch(
      /^Packing-List-PL-\d{8}-\d{4}\.pdf$/,
    );
  });

  it('makes a file name of any text safe, keeping its kind and number', () => {
    const name = salesDocumentPdfFileName({
      kind: 'receipt',
      number: 'RC/2026:12*20?"<>|\\ 01',
    });
    expect(name).toBe('Receipt-RC-2026-12-20-01.pdf');
    expect(name).not.toMatch(/[\\/:*?"<>|]/);
    expect(Array.from(name).some((c) => c < ' ' || c === '\x7f')).toBe(false);
    // No number: its name or id stands in, as before.
    expect(
      salesDocumentPdfFileName({ kind: 'quotation', name: 'My Quote' }),
    ).toBe('Quotation-My-Quote.pdf');
    // A very long name is cut to the limit, and is still a PDF.
    const long = salesDocumentPdfFileName({
      kind: 'quotation',
      number: 'N'.repeat(300),
    });
    expect(long.length).toBeLessThanOrEqual(
      SALES_DOCUMENT_FILE_NAME_LIMIT + '.pdf'.length,
    );
    expect(long.endsWith('.pdf')).toBe(true);
  });

  it('carries a Chinese customer name in filename*, and only ASCII in the fallback', async () => {
    const company = await service.save(actor('rep'), 'companies', {
      name: '华东贸易有限公司',
    });
    const document = await service.save(actor('rep'), 'salesDocuments', {
      kind: 'quotation',
      companyId: company.id,
      currency: 'CNY',
      items: [{ name: '零件', quantity: 1, unitPrice: 10 }],
    });
    const response = await request(
      `/salesDocuments/${toText(document.id)}/print.pdf`,
      'rep',
    );
    expect(response.status).toBe(200);
    const disposition = response.headers.get('content-disposition') ?? '';
    expect(disposition).toContain('inline');
    const fallback = /filename="([^"]*)"/.exec(disposition)?.[1] ?? '';
    expect(fallback).toMatch(/^[\x20-\x7e]+$/);
    expect(fallback).not.toContain('华东');
    // The real name keeps the customer's, percent-encoded for the header.
    const expected = salesDocumentPdfFileName(document, {
      [toText(company.id)]: toText(company.name),
    });
    expect(disposition).toContain(
      `filename*=UTF-8''${encodeURIComponent(expected)}`,
    );
    expect(disposition).toContain(encodeURIComponent('华东贸易有限公司'));
  });

  it('serves the PDF, refusing it signed out, without access, or for an unknown document', async () => {
    const id = toText((await pdfInput()).document.id);
    const path = `/salesDocuments/${id}/print.pdf`;
    expect((await request(path)).status).toBe(401);
    expect((await request(path, 'outsider')).status).toBe(403);
    const response = await request(path, 'rep');
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('application/pdf');
    expect(response.headers.get('cache-control')).toBe('private, no-store');
    expect(response.headers.get('content-disposition')).toContain('inline');
    expect(response.headers.get('content-disposition')).toContain('.pdf');
    const bytes = Buffer.from(await response.arrayBuffer());
    expect(bytes.length).toBeGreaterThan(0);
    expect(bytes.subarray(0, 5).toString()).toBe('%PDF-');
    expect(
      (await request('/salesDocuments/no-such-document/print.pdf', 'rep'))
        .status,
    ).toBe(404);
  });

  it('renders a Chinese document with the embedded CJK font', async () => {
    const company = await service.save(actor('rep'), 'companies', {
      name: '华东贸易有限公司',
    });
    const document = await service.save(actor('rep'), 'salesDocuments', {
      kind: 'proformaInvoice',
      companyId: company.id,
      currency: 'CNY',
      items: [{ name: '精密零件', quantity: 3, unitPrice: 88 }],
      notes: '请于一周内确认，谢谢。',
    });
    const response = await request(
      `/salesDocuments/${toText(document.id)}/print.pdf?lang=zh-CN`,
      'rep',
    );
    expect(response.status).toBe(200);
    const bytes = Buffer.from(await response.arrayBuffer());
    expect(bytes.subarray(0, 5).toString()).toBe('%PDF-');
    // A real document with the font's subset embedded, not an empty one.
    expect(bytes.length).toBeGreaterThan(1000);
  });
});

describe('sales document approval', () => {
  // A quotation for a deal of the owner's, with one line and a discount.
  const documentFor = async (
    owner: string,
    values: Record<string, unknown> = {},
  ) => {
    const company = await service.save(actor(owner), 'companies', {
      name: 'Approval Co',
    });
    const opportunity = await service.save(actor(owner), 'opportunities', {
      name: 'Approval deal',
      companyId: company.id,
    });
    const document = await service.save(actor(owner), 'salesDocuments', {
      kind: 'quotation',
      opportunityId: opportunity.id,
      companyId: company.id,
      currency: 'USD',
      items: [{ name: 'Widget', quantity: 2, unitPrice: 50 }],
      discountAmount: 10,
      ...values,
    });
    return { company, opportunity, document };
  };
  const submit = (id: unknown, user?: string) =>
    request(`/salesDocuments/${toText(id)}/submitApproval`, user, 'POST');

  it('creates an approval for a document, about its discount', async () => {
    const { opportunity, document } = await documentFor('rep', {
      notes: 'Net 30, as the customer asked',
    });
    const response = await submit(document.id, 'rep');
    expect(response.status).toBe(201);
    const { data } = (await response.json()) as {
      data: Record<string, unknown>;
    };
    expect(data).toMatchObject({
      opportunityId: opportunity.id,
      topic: 'discount',
      approverId: 'manager',
      ownerId: 'rep',
      // Created and submitted at once: it waits on its approver, and they
      // were told.
      status: 'pending',
    });
    expect(toText(data.submittedAt)).not.toBe('');
    expect(
      sentAbout(data.id).map(([event, recipient]) => [event, recipient]),
    ).toContainEqual(['pending', 'manager']);
    expect(toText(data.name)).toBe(
      `Quotation approval ${toText(document.number)}`,
    );
    const description = toText(data.description);
    expect(description).toContain(`Quotation ${toText(document.number)}`);
    expect(description).toContain('Currency: USD');
    // 100 of lines less the 10 discount.
    expect(description).toContain('Total: USD 90.00');
    expect(description).toContain('Discount: USD 10.00');
    expect(description).toContain('Notes: Net 30, as the customer asked');
    // The document it was submitted for is named on the approval.
    expect(
      await database
        .query()
        .selectFrom('crmApprovals')
        .select('salesDocumentId')
        .where('id', '=', toText(data.id))
        .executeTakeFirstOrThrow(),
    ).toEqual({ salesDocumentId: toText(document.id) });
    // It is an approval of the deal's, read back through the approvals route.
    const read = await request(`/approvals/${toText(data.id)}`, 'rep');
    expect(read.status).toBe(200);
    expect(
      ((await read.json()) as { data: { record: unknown } }).data.record,
    ).toMatchObject({
      opportunityId: opportunity.id,
      topic: 'discount',
      approverId: 'manager',
      status: 'pending',
    });
  });

  it('asks about the payment terms when the document gives no discount', async () => {
    const { document } = await documentFor('rep', { discountAmount: 0 });
    const response = await submit(document.id, 'rep');
    expect(response.status).toBe(201);
    const { data } = (await response.json()) as {
      data: Record<string, unknown>;
    };
    expect(data).toMatchObject({ topic: 'paymentTerms', status: 'pending' });
    expect(toText(data.description)).toContain('Discount: USD 0.00');
  });

  it('refuses the submission signed out or without access', async () => {
    const { document } = await documentFor('rep');
    expect((await submit(document.id)).status).toBe(401);
    expect((await submit(document.id, 'outsider')).status).toBe(403);
  });

  it('does not find a document that does not exist', async () => {
    expect((await submit('no-such-document', 'rep')).status).toBe(404);
  });

  it('refuses a document with no opportunity', async () => {
    const document = await service.save(actor('rep'), 'salesDocuments', {
      kind: 'quotation',
      currency: 'USD',
    });
    const response = await submit(document.id, 'rep');
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({
      error: { reason: 'REQUIRED', metadata: { field: 'opportunityId' } },
    });
  });

  // Its approval decided, the document follows: accepted, rejected, or
  // back in draft when the request is withdrawn.
  const submitted = async () => {
    const { document, opportunity } = await documentFor('rep');
    const { data } = (await (await submit(document.id, 'rep')).json()) as {
      data: Record<string, unknown>;
    };
    const status = async () =>
      (
        await service.get(
          actor('manager'),
          'salesDocuments',
          toText(document.id),
        )
      ).status;
    return {
      document,
      opportunity,
      approvalId: toText(data.id),
      status,
    };
  };

  it('accepts the document when its approval is approved', async () => {
    const { document, approvalId, status } = await submitted();
    expect(await status()).toBe('draft');
    await service.approvalAction(actor('manager'), approvalId, 'approve');
    expect(await status()).toBe('accepted');
    // The move is in the document's timeline, by the approver.
    expect(
      (
        await service.historyOf(
          actor('manager'),
          'salesDocuments',
          toText(document.id),
        )
      ).data.find((entry) => entry.toValue === 'accepted'),
    ).toMatchObject({
      action: 'status',
      fromValue: 'draft',
      actorId: 'manager',
    });
  });

  it('rejects the document when its approval is rejected', async () => {
    const { approvalId, status } = await submitted();
    await service.approvalAction(actor('manager'), approvalId, 'reject', 'No');
    expect(await status()).toBe('rejected');
  });

  it('puts the document back in draft when its approval is withdrawn', async () => {
    const { approvalId, status } = await submitted();
    await service.approvalAction(actor('rep'), approvalId, 'withdraw');
    expect(await status()).toBe('draft');
    // Submitted again and approved, it is accepted.
    await service.approvalAction(actor('rep'), approvalId, 'submit');
    await service.approvalAction(actor('manager'), approvalId, 'approve');
    expect(await status()).toBe('accepted');
  });

  it('decides an ordinary approval without touching a document', async () => {
    const { opportunity, document } = await documentFor('rep');
    const approval = await service.save(actor('rep'), 'approvals', {
      name: 'Ordinary request',
      opportunityId: opportunity.id,
      topic: 'discount',
      approverId: 'manager',
    });
    expect(approval.salesDocumentId ?? null).toBeNull();
    await service.approvalAction(actor('rep'), approval.id, 'submit');
    expect(
      (await service.approvalAction(actor('manager'), approval.id, 'approve'))
        .status,
    ).toBe('approved');
    expect(
      (await service.get(actor('rep'), 'salesDocuments', toText(document.id)))
        .status,
    ).toBe('draft');
  });

  it('refuses a decision by anyone but the approver, writing nothing back', async () => {
    const { approvalId, status } = await submitted();
    // The applicant raised it but does not decide it ...
    await expect(
      service.approvalAction(actor('rep'), approvalId, 'approve'),
    ).rejects.toMatchObject({ code: 'forbidden', status: 403 });
    // ... and someone with no CRM role cannot even read it.
    await expect(
      service.approvalAction(actor('outsider'), approvalId, 'approve'),
    ).rejects.toMatchObject({ code: 'forbidden', status: 403 });
    expect(await status()).toBe('draft');
    expect(
      (await service.get(actor('manager'), 'approvals', approvalId)).status,
    ).toBe('pending');
  });

  it('submits once while an approval waits, even twice at once', async () => {
    const { document } = await documentFor('rep');
    const count = async () =>
      (
        await database
          .query()
          .selectFrom('crmApprovals')
          .select('id')
          .where('salesDocumentId', '=', toText(document.id))
          .execute()
      ).length;
    const first = (await (await submit(document.id, 'rep')).json()) as {
      data: Record<string, unknown>;
    };
    // Sent again, it answers with the waiting approval.
    const again = (await (await submit(document.id, 'rep')).json()) as {
      data: Record<string, unknown>;
    };
    expect(again.data.id).toBe(first.data.id);
    // Two at once: the second waits for the first's transaction, then finds
    // its approval instead of making another.
    const [one, two] = await Promise.all([
      submit(document.id, 'rep'),
      submit(document.id, 'rep'),
    ]);
    expect([one.status, two.status]).toEqual([201, 201]);
    const id = async (response: Response) =>
      ((await response.json()) as { data: { id: string } }).data.id;
    expect(await id(two)).toBe(await id(one));
    expect(await count()).toBe(1);
  });

  it('answers a repeated submission from its operation key', async () => {
    const { document } = await documentFor('rep');
    const key = `${Date.now()}.${randomUUID()}`;
    const send = () =>
      router.request(`/salesDocuments/${toText(document.id)}/submitApproval`, {
        method: 'POST',
        headers: {
          'x-test-user': 'rep',
          'Content-Type': 'application/json',
          'Idempotency-Key': key,
        },
      });
    const first = await send();
    expect(first.status).toBe(201);
    const second = await send();
    expect(second.status).toBe(201);
    const id = async (response: Response) =>
      ((await response.json()) as { data: { id: string } }).data.id;
    expect(await id(second)).toBe(await id(first));
    expect(
      await database
        .query()
        .selectFrom('crmApprovals')
        .select('id')
        .where('salesDocumentId', '=', toText(document.id))
        .execute(),
    ).toHaveLength(1);
  });

  it('locks a document while its approval waits and after it is settled', async () => {
    const { document } = await documentFor('rep');
    const { data } = (await (await submit(document.id, 'rep')).json()) as {
      data: Record<string, unknown>;
    };
    // Every content field, and the status, are kept while it waits.
    for (const values of [
      { notes: 'Changed while waiting' },
      { items: [{ name: 'Other', quantity: 1, unitPrice: 1 }] },
      { currency: 'EUR' },
      { discountAmount: 20 },
      { status: 'sent' },
    ])
      await expect(
        service.save(
          actor('rep'),
          'salesDocuments',
          values,
          toText(document.id),
        ),
      ).rejects.toMatchObject({ code: 'approvalLocked' });
    await service.approvalAction(actor('manager'), toText(data.id), 'approve');
    // Settled: the content stays as the approval decided it.
    await expect(
      service.save(
        actor('rep'),
        'salesDocuments',
        { notes: 'After' },
        toText(document.id),
      ),
    ).rejects.toMatchObject({ code: 'approvalLocked' });
  });

  it('expires documents past their validity, refusing their submission', async () => {
    const { document } = await documentFor('rep', { validUntil: '2020-01-01' });
    const future = await service.save(actor('rep'), 'salesDocuments', {
      kind: 'quotation',
      currency: 'USD',
      validUntil: new Date(Date.now() + 30 * 86_400_000)
        .toISOString()
        .slice(0, 10),
    });
    const pass = await service.expireSalesDocuments();
    expect(pass.expired).toBeGreaterThanOrEqual(1);
    const status = async (id: unknown) =>
      (await service.get(actor('rep'), 'salesDocuments', toText(id))).status;
    expect(await status(document.id)).toBe('expired');
    expect(await status(future.id)).toBe('draft');
    // Past its validity, it is not submitted.
    await expect(
      service.submitSalesDocumentApproval(actor('rep'), toText(document.id)),
    ).rejects.toMatchObject({ code: 'invalidInput', field: 'validUntil' });
  });

  it('keeps a waiting approval through the week after the date, then withdraws it and expires the document', async () => {
    const { document } = await documentFor('rep', { validUntil: '2030-01-01' });
    const { data } = (await (await submit(document.id, 'rep')).json()) as {
      data: Record<string, unknown>;
    };
    const approvalId = toText(data.id);
    const documentId = toText(document.id);
    const status = async () =>
      (await service.get(actor('rep'), 'salesDocuments', documentId)).status;
    const approvalStatus = async () =>
      (await service.get(actor('manager'), 'approvals', approvalId)).status;
    // Noon UTC, so the business day is the day written, whatever the time
    // zone.
    const noon = (day: string) => new Date(`${day}T12:00:00Z`);
    // Within the week after its date, the approver still has it.
    await service.expireSalesDocuments(noon('2030-01-05'));
    expect(await status()).toBe('draft');
    expect(await approvalStatus()).toBe('pending');
    // Past the week, the system withdraws the approval and expires the
    // document with it.
    const pass = await service.expireSalesDocuments(noon('2030-01-09'));
    expect(pass.withdrawn).toBeGreaterThanOrEqual(1);
    expect(await status()).toBe('expired');
    expect(await approvalStatus()).toBe('withdrawn');
    // Both timelines keep the moves as the system's.
    expect(
      (
        await service.historyOf(actor('manager'), 'approvals', approvalId)
      ).data.find((entry) => entry.toValue === 'withdrawn'),
    ).toMatchObject({
      action: 'status',
      fromValue: 'pending',
      actorId: 'system',
    });
    expect(
      (
        await service.historyOf(actor('manager'), 'salesDocuments', documentId)
      ).data.find((entry) => entry.toValue === 'expired'),
    ).toMatchObject({
      action: 'status',
      fromValue: 'draft',
      actorId: 'system',
    });
    // The document is settled: no further move, and no new submission.
    await expect(
      service.save(
        actor('rep'),
        'salesDocuments',
        { notes: 'After' },
        documentId,
      ),
    ).rejects.toMatchObject({ code: 'approvalLocked' });
  });
});

describe('sales document shipping', () => {
  // A product of the catalog with stock on hand.
  const product = (sku: string, stockQuantity = 0) =>
    service.save(actor('rep'), 'products', {
      sku,
      name: `Product ${sku}`,
      currency: 'USD',
      unitPrice: 10,
      stockQuantity,
    });
  // A delivery note, or another kind, with the lines given.
  const document = (items: unknown[], values: Record<string, unknown> = {}) =>
    service.save(actor('rep'), 'salesDocuments', {
      kind: 'deliveryNote',
      currency: 'USD',
      items,
      ...values,
    });
  const stock = async (id: unknown) =>
    Number(
      (await service.get(actor('rep'), 'products', toText(id))).stockQuantity,
    );
  const movedAt = async (id: unknown) =>
    toText(
      (await service.get(actor('rep'), 'salesDocuments', toText(id)))
        .stockMovedAt,
    );
  // The ship route, signed in as rep unless a user is given ('' for none).
  const ship = (id: unknown, user = 'rep', key?: string) =>
    router.request(`/salesDocuments/${toText(id)}/ship`, {
      method: 'POST',
      headers: {
        ...(user ? { 'x-test-user': user } : {}),
        'Content-Type': 'application/json',
        ...(key ? { 'Idempotency-Key': key } : {}),
      },
    });
  const shipped = async (response: Response) =>
    ((await response.json()) as { data: Record<string, unknown> }).data;

  it('ships a delivery note, taking each product’s stock once for all its lines', async () => {
    const widget = await product('SKU-SHIP-1', 10);
    const gadget = await product('SKU-SHIP-2', 4);
    const note = await document([
      { productId: toText(widget.id), quantity: 2 },
      { productId: toText(widget.id), quantity: 3 },
      { productId: toText(gadget.id), quantity: 1 },
    ]);
    const response = await ship(note.id);
    expect(response.status).toBe(200);
    const data = await shipped(response);
    expect(toText(data.stockMovedAt)).not.toBe('');
    // Two lines of the widget, three and two: five taken, not two.
    expect(await stock(widget.id)).toBe(5);
    expect(await stock(gadget.id)).toBe(3);
    expect(await movedAt(note.id)).toBe(toText(data.stockMovedAt));
    // The move is in the document's timeline with what it took.
    const entry = (
      await service.historyOf(actor('rep'), 'salesDocuments', toText(note.id))
    ).data.find((event) => event.action === 'ship');
    expect(entry).toMatchObject({ action: 'ship', actorId: 'rep' });
    expect(entry?.changes).toMatchObject({
      products: expect.arrayContaining([
        expect.objectContaining({
          productId: toText(widget.id),
          quantity: 5,
          remaining: 5,
        }),
      ]),
    });
  });

  it('ships once: sending it again takes nothing more', async () => {
    const widget = await product('SKU-SHIP-IDEM', 10);
    const note = await document([
      { productId: toText(widget.id), quantity: 4 },
    ]);
    const first = await shipped(await ship(note.id));
    const second = await shipped(await ship(note.id));
    expect(toText(second.stockMovedAt)).toBe(toText(first.stockMovedAt));
    expect(await stock(widget.id)).toBe(6);
  });

  it('answers a repeated ship from its operation key', async () => {
    const widget = await product('SKU-SHIP-KEY', 10);
    const note = await document([
      { productId: toText(widget.id), quantity: 4 },
    ]);
    const key = `${Date.now()}.${randomUUID()}`;
    const first = await ship(note.id, 'rep', key);
    expect(first.status).toBe(200);
    const second = await ship(note.id, 'rep', key);
    expect(second.status).toBe(200);
    expect(toText((await shipped(second)).stockMovedAt)).toBe(
      toText((await shipped(first)).stockMovedAt),
    );
    expect(await stock(widget.id)).toBe(6);
  });

  it('refuses a ship short of stock, taking nothing from any product', async () => {
    const one = await product('SKU-SHIP-SHORT-1', 0);
    const two = await product('SKU-SHIP-SHORT-2', 0);
    // The product with enough stock sorts first, so its deduction happens
    // before the shortage is found and is rolled back with the document.
    const [enoughId, shortId] = [toText(one.id), toText(two.id)].sort();
    const skuOf = new Map([
      [toText(one.id), 'SKU-SHIP-SHORT-1'],
      [toText(two.id), 'SKU-SHIP-SHORT-2'],
    ]);
    await service.save(
      actor('rep'),
      'products',
      { stockQuantity: 10 },
      enoughId,
    );
    await service.save(actor('rep'), 'products', { stockQuantity: 1 }, shortId);
    const note = await document([
      { productId: shortId, quantity: 2 },
      { productId: enoughId, quantity: 3 },
    ]);
    const response = await ship(note.id);
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({
      error: {
        reason: 'INVALID_INPUT',
        fieldViolations: [{ field: 'items' }],
        metadata: {
          field: 'items',
          productId: shortId,
          product: `Product ${skuOf.get(shortId)}`,
          needed: 2,
          available: 1,
        },
      },
    });
    // Nothing was taken from either, and the document did not ship.
    expect(await stock(enoughId)).toBe(10);
    expect(await stock(shortId)).toBe(1);
    expect(await movedAt(note.id)).toBe('');
  });

  it('refuses a line that names no product', async () => {
    const note = await document([{ name: 'Loose goods', quantity: 1 }]);
    const response = await ship(note.id);
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({
      error: { reason: 'INVALID_INPUT', metadata: { field: 'items' } },
    });
    expect(await movedAt(note.id)).toBe('');
  });

  it('ships only a delivery note', async () => {
    const note = await document([], { kind: 'quotation' });
    const response = await ship(note.id);
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({
      error: { reason: 'INVALID_INPUT', metadata: { field: 'kind' } },
    });
    expect(await movedAt(note.id)).toBe('');
  });

  it('keeps the shipped mark the server’s', async () => {
    const note = await document([]);
    await expect(
      service.save(
        actor('rep'),
        'salesDocuments',
        { stockMovedAt: new Date().toISOString() },
        toText(note.id),
      ),
    ).rejects.toMatchObject({ code: 'invalidInput' });
  });

  it('refuses the ship signed out or without access, and does not find a missing document', async () => {
    const note = await document([]);
    expect((await ship(note.id, '')).status).toBe(401);
    expect((await ship(note.id, 'outsider')).status).toBe(403);
    expect((await ship('no-such-document')).status).toBe(404);
    expect(await movedAt(note.id)).toBe('');
  });

  it('ships once when two ships run at once', async () => {
    const widget = await product('SKU-SHIP-RACE', 10);
    const note = await document([
      { productId: toText(widget.id), quantity: 4 },
    ]);
    const [one, two] = await Promise.all([ship(note.id), ship(note.id)]);
    expect([one.status, two.status]).toEqual([200, 200]);
    const stamps = await Promise.all(
      [one, two].map(async (response) =>
        toText((await shipped(response)).stockMovedAt),
      ),
    );
    expect(stamps[0]).toBe(stamps[1]);
    expect(await stock(widget.id)).toBe(6);
  });
});

describe('sales document references', () => {
  const documentOf = async (owner: string) => {
    const company = await service.save(actor(owner), 'companies', {
      name: 'Reference Co',
    });
    const opportunity = await service.save(actor(owner), 'opportunities', {
      name: 'Reference deal',
      companyId: company.id,
    });
    const document = await service.save(actor(owner), 'salesDocuments', {
      kind: 'quotation',
      currency: 'USD',
      opportunityId: opportunity.id,
    });
    return { company, opportunity, document };
  };
  it('refuses to delete a document whose approval is in flight, and drops a settled one', async () => {
    const { document } = await documentOf('rep');
    const documentId = toText(document.id);
    const submitted = (await (
      await request(
        `/salesDocuments/${documentId}/submitApproval`,
        'rep',
        'POST',
      )
    ).json()) as { data: Record<string, unknown> };
    const approvalId = toText(submitted.data.id);
    expect(
      (await service.detail(actor('admin'), 'salesDocuments', documentId))
        .blockers,
    ).toMatchObject({ approvals: 1 });
    await expect(
      service.remove(actor('admin'), 'salesDocuments', documentId),
    ).rejects.toMatchObject({ code: 'relatedRecords', status: 409 });
    await service.approvalAction(actor('manager'), approvalId, 'approve');
    // Settled, it no longer blocks; its link to the deleted document goes.
    await expect(
      service.remove(actor('admin'), 'salesDocuments', documentId),
    ).resolves.toBeUndefined();
    expect(
      await database
        .query()
        .selectFrom('crmApprovals')
        .select('salesDocumentId')
        .where('id', '=', approvalId)
        .executeTakeFirstOrThrow(),
    ).toEqual({ salesDocumentId: null });
  });

  it('takes a deleted approval off its sales document', async () => {
    const { document } = await documentOf('rep');
    const documentId = toText(document.id);
    const submitted = (await (
      await request(
        `/salesDocuments/${documentId}/submitApproval`,
        'rep',
        'POST',
      )
    ).json()) as { data: Record<string, unknown> };
    // A waiting approval is an administrator's to remove.
    await service.remove(
      actor('admin'),
      'approvals',
      toText(submitted.data.id),
    );
    expect(
      (await service.get(actor('admin'), 'salesDocuments', documentId))
        .approvalId ?? null,
    ).toBeNull();
  });

  it('refuses to delete a company, contact or opportunity a sales document names', async () => {
    const company = await service.save(actor('manager'), 'companies', {
      name: 'Document Co',
    });
    const contact = await service.save(actor('manager'), 'contacts', {
      name: 'Document person',
      companyId: company.id,
    });
    const opportunity = await service.save(actor('manager'), 'opportunities', {
      name: 'Document deal',
      companyId: company.id,
    });
    const document = await service.save(actor('manager'), 'salesDocuments', {
      kind: 'quotation',
      currency: 'USD',
      companyId: company.id,
      contactId: contact.id,
      opportunityId: opportunity.id,
    });
    expect(
      (await service.detail(actor('manager'), 'companies', toText(company.id)))
        .blockers,
    ).toMatchObject({ salesDocuments: 1 });
    for (const [entity, id] of [
      ['companies', company.id],
      ['contacts', contact.id],
      ['opportunities', opportunity.id],
    ] as const)
      await expect(
        service.remove(actor('manager'), entity, toText(id)),
      ).rejects.toMatchObject({ code: 'relatedRecords', status: 409 });
    await service.remove(
      actor('manager'),
      'salesDocuments',
      toText(document.id),
    );
    for (const [entity, id] of [
      ['contacts', contact.id],
      ['opportunities', opportunity.id],
      ['companies', company.id],
    ] as const)
      await expect(
        service.remove(actor('manager'), entity, toText(id)),
      ).resolves.toBeUndefined();
  });
});

describe('sales document conversion', () => {
  const convert = (id: unknown, kind: unknown, user?: string) =>
    request(`/salesDocuments/${toText(id)}/convert`, user, 'POST', { kind });

  // A quotation carrying everything a conversion copies, with an approval
  // and a payment that belong to it alone.
  const convertible = async () => {
    const product = await service.save(actor('rep'), 'products', {
      sku: `CONV-${randomUUID().slice(0, 8)}`,
      name: 'Converted widget',
      currency: 'EUR',
      unitPrice: 50,
    });
    const company = await service.save(actor('rep'), 'companies', {
      name: 'Conversion Co',
    });
    const contact = await service.save(actor('rep'), 'contacts', {
      name: 'Conversion person',
      companyId: company.id,
    });
    const opportunity = await service.save(actor('rep'), 'opportunities', {
      name: 'Conversion deal',
      companyId: company.id,
    });
    const saved = await service.save(actor('rep'), 'salesDocuments', {
      kind: 'quotation',
      companyId: company.id,
      contactId: contact.id,
      opportunityId: opportunity.id,
      currency: 'EUR',
      exchangeRate: 0.5,
      validUntil: '2030-07-01',
      items: [
        {
          name: 'Widget',
          quantity: 2,
          unitPrice: 50,
          productId: product.id,
          hsCode: '8471.30',
        },
      ],
      notes: 'Net 30',
      terms: 'FOB Shanghai',
      originCountry: 'China',
      portOfLoading: 'Ningbo',
      portOfDestination: 'Rotterdam',
      vessel: 'MV Example / 012E',
      blNumber: 'BL-001',
      containerNo: 'MSKU1234567',
      shippingMarks: 'ACME\nPO 42',
    });
    await service.save(actor('rep'), 'payments', {
      name: 'Advance',
      amount: 10,
      currency: 'EUR',
      receivedAt: '2026-12-19',
      salesDocumentId: toText(saved.id),
    });
    await service.submitSalesDocumentApproval(actor('rep'), toText(saved.id));
    const source = await service.get(
      actor('rep'),
      'salesDocuments',
      toText(saved.id),
    );
    return { product, company, contact, opportunity, source };
  };

  it('converts a quotation into a sales order, copying what carries over', async () => {
    const { product, company, contact, opportunity, source } =
      await convertible();
    // The source has its own received money and approval by now.
    expect(source.paidAmount).toBe(10);
    expect(toText(source.approvalId)).not.toBe('');
    const response = await convert(source.id, 'salesOrder', 'rep');
    expect(response.status).toBe(201);
    const { data } = (await response.json()) as {
      data: Record<string, unknown>;
    };
    expect(data).toMatchObject({
      kind: 'salesOrder',
      status: 'draft',
      ownerId: 'rep',
      companyId: company.id,
      contactId: contact.id,
      opportunityId: opportunity.id,
      currency: 'EUR',
      exchangeRate: 0.5,
      notes: 'Net 30',
      terms: 'FOB Shanghai',
      originCountry: 'China',
      portOfLoading: 'Ningbo',
      portOfDestination: 'Rotterdam',
      vessel: 'MV Example / 012E',
      blNumber: 'BL-001',
      containerNo: 'MSKU1234567',
      shippingMarks: 'ACME\nPO 42',
      originDocumentId: source.id,
      // Its own approval, payments and amounts: none of the source's.
      approvalId: null,
      paidAmount: 0,
      paymentStatus: 'unpaid',
      discountAmount: 0,
      taxAmount: 0,
    });
    // A number of its own kind, generated again, and a new name.
    expect(toText(data.number)).toMatch(/^SO-\d{8}-\d{4}$/);
    expect(data.number).not.toBe(source.number);
    expect(data.name).toBe(data.number);
    expect(toText(data.validUntil).slice(0, 10)).toBe('2030-07-01');
    // The lines came over, with the product and customs code kept.
    expect(data.items).toEqual(source.items);
    expect((data.items as Record<string, unknown>[])[0]).toMatchObject({
      productId: product.id,
      hsCode: '8471.30',
    });
    expect(data).toMatchObject({ subtotal: 100, total: 100 });
    // The source keeps its own approval and received money.
    const kept = await service.get(
      actor('rep'),
      'salesDocuments',
      toText(source.id),
    );
    expect(kept).toMatchObject({ paidAmount: 10 });
    expect(toText(kept.approvalId)).not.toBe('');
    // The new document's page names its source by its number.
    const listed = (await (
      await request(`/salesDocuments?ids=${toText(data.id)}`, 'rep')
    ).json()) as { meta: { titles: Record<string, string> } };
    expect(listed.meta.titles[toText(source.id)]).toBe(toText(source.number));
  });

  it('checks the copied lines again for the target kind', async () => {
    // A delivery note is not priced and keeps cartons; a commercial invoice
    // is priced and has no cartons, so its zero price is accepted and the
    // cartons are left out.
    const note = await service.save(actor('rep'), 'salesDocuments', {
      kind: 'deliveryNote',
      currency: 'USD',
      items: [{ name: 'Goods', quantity: 2, cartons: 3, grossWeight: 4 }],
    });
    const response = await convert(note.id, 'commercialInvoice', 'rep');
    expect(response.status).toBe(201);
    const { data } = (await response.json()) as {
      data: Record<string, unknown>;
    };
    expect(data).toMatchObject({
      kind: 'commercialInvoice',
      status: 'draft',
      originDocumentId: note.id,
    });
    expect(data.items).toEqual([
      { name: 'Goods', quantity: 2, unitPrice: 0, amount: 0 },
    ]);
  });

  it('refuses a conversion the kinds do not allow', async () => {
    const quotation = await service.save(actor('rep'), 'salesDocuments', {
      kind: 'quotation',
      currency: 'USD',
    });
    const packing = await service.save(actor('rep'), 'salesDocuments', {
      kind: 'packingList',
      currency: 'USD',
    });
    for (const [id, kind] of [
      [quotation.id, 'packingList'],
      [quotation.id, 'salesContract'],
      [quotation.id, 'receipt'],
      [quotation.id, 'quotation'],
      [packing.id, 'quotation'],
    ] as const) {
      const response = await convert(id, kind, 'rep');
      expect(response.status).toBe(400);
      expect(await response.json()).toMatchObject({
        error: { reason: 'INVALID_INPUT', metadata: { field: 'kind' } },
      });
    }
    // A kind that does not exist is refused by the schema.
    expect((await convert(quotation.id, 'noSuchKind', 'rep')).status).toBe(400);
  });

  it('refuses the conversion signed out or without access, and does not find a missing document', async () => {
    const document = await service.save(actor('rep'), 'salesDocuments', {
      kind: 'quotation',
      currency: 'USD',
    });
    expect((await convert(document.id, 'salesOrder')).status).toBe(401);
    expect((await convert(document.id, 'salesOrder', 'outsider')).status).toBe(
      403,
    );
    expect(
      (await convert('no-such-document', 'salesOrder', 'rep')).status,
    ).toBe(404);
  });

  it('answers a repeated conversion from its operation key', async () => {
    const document = await service.save(actor('rep'), 'salesDocuments', {
      kind: 'quotation',
      currency: 'USD',
    });
    const key = `${Date.now()}.${randomUUID()}`;
    const send = () =>
      router.request(`/salesDocuments/${toText(document.id)}/convert`, {
        method: 'POST',
        headers: {
          'x-test-user': 'rep',
          'Content-Type': 'application/json',
          'Idempotency-Key': key,
        },
        body: JSON.stringify({ kind: 'salesOrder' }),
      });
    const first = await send();
    expect(first.status).toBe(201);
    const second = await send();
    expect(second.status).toBe(201);
    const id = async (response: Response) =>
      ((await response.json()) as { data: { id: string } }).data.id;
    expect(await id(second)).toBe(await id(first));
    expect(
      await database
        .query()
        .selectFrom('crmSalesDocuments')
        .select('id')
        .where('originDocumentId', '=', toText(document.id))
        .execute(),
    ).toHaveLength(1);
  });

  it('numbers two conversions at once apart', async () => {
    const source = await service.save(actor('rep'), 'salesDocuments', {
      kind: 'quotation',
      currency: 'USD',
    });
    const send = () =>
      router.request(`/salesDocuments/${toText(source.id)}/convert`, {
        method: 'POST',
        headers: {
          'x-test-user': 'rep',
          'Content-Type': 'application/json',
          'Idempotency-Key': `${Date.now()}.${randomUUID()}`,
        },
        body: JSON.stringify({ kind: 'salesOrder' }),
      });
    // Both number from the same highest sales order: one takes it, and the
    // other is tried again with the next.
    const [one, two] = await Promise.all([send(), send()]);
    expect([one.status, two.status]).toEqual([201, 201]);
    const documents = await Promise.all(
      [one, two].map(
        async (response) =>
          ((await response.json()) as { data: Record<string, unknown> }).data,
      ),
    );
    expect(new Set(documents.map((document) => toText(document.id))).size).toBe(
      2,
    );
    expect(
      new Set(documents.map((document) => toText(document.number))).size,
    ).toBe(2);
  });

  it('keeps a converted document when its source is deleted', async () => {
    const source = await service.save(actor('rep'), 'salesDocuments', {
      kind: 'quotation',
      currency: 'USD',
    });
    const converted = await service.convertSalesDocument(
      actor('rep'),
      toText(source.id),
      'salesOrder',
    );
    await service.remove(actor('admin'), 'salesDocuments', toText(source.id));
    expect(
      (await service.get(actor('rep'), 'salesDocuments', toText(converted.id)))
        .originDocumentId ?? null,
    ).toBeNull();
  });
});

// The code points a TrueType font maps (its cmap table), enough to check
// that the characters a document prints have glyphs in the font without a
// font parser dependency.
function fontCodePoints(file: string): Set<number> {
  const buffer = readFileSync(file);
  const view = new DataView(
    buffer.buffer,
    buffer.byteOffset,
    buffer.byteLength,
  );
  const tag = (offset: number): string =>
    String.fromCharCode(
      view.getUint8(offset),
      view.getUint8(offset + 1),
      view.getUint8(offset + 2),
      view.getUint8(offset + 3),
    );
  const points = new Set<number>();
  for (let table = 0; table < view.getUint16(4); table++) {
    const record = 12 + table * 16;
    if (tag(record) !== 'cmap') continue;
    const cmap = view.getUint32(record + 8);
    for (let entry = 0; entry < view.getUint16(cmap + 2); entry++) {
      const subtable = cmap + view.getUint32(cmap + 4 + entry * 8 + 4);
      const format = view.getUint16(subtable);
      if (format === 4) {
        // The BMP's segments: ends, starts, deltas and range offsets.
        const segments = view.getUint16(subtable + 6) / 2;
        const ends = subtable + 14;
        const starts = ends + segments * 2 + 2;
        const deltas = starts + segments * 2;
        const ranges = deltas + segments * 2;
        for (let segment = 0; segment < segments; segment++) {
          const end = view.getUint16(ends + segment * 2);
          const start = view.getUint16(starts + segment * 2);
          const delta = view.getInt16(deltas + segment * 2);
          const range = view.getUint16(ranges + segment * 2);
          for (let point = start; point <= end && point !== 0xffff; point++) {
            const glyphAt =
              range === 0
                ? 0
                : ranges + segment * 2 + range + (point - start) * 2;
            const glyph =
              glyphAt === 0
                ? (point + delta) & 0xffff
                : glyphAt + 1 < buffer.byteLength
                  ? view.getUint16(glyphAt)
                  : 0;
            if (glyph !== 0) points.add(point);
          }
        }
      } else if (format === 12) {
        // Groups of code points, each starting at a glyph id.
        for (let group = 0; group < view.getUint32(subtable + 12); group++) {
          const groupAt = subtable + 16 + group * 12;
          const start = view.getUint32(groupAt);
          const end = view.getUint32(groupAt + 4);
          const glyph = view.getUint32(groupAt + 8);
          for (let point = start; point <= end; point++)
            if (glyph + point - start !== 0) points.add(point);
        }
      }
    }
  }
  return points;
}
