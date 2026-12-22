import type { QueryAdapter, Row } from '@nocobase/db';
import type { Actor } from './authorization.js';
import type { DemoContent } from './demo-content/index.js';
import { toText, type Entity } from './schema.js';
import type { CrmService } from './service.js';

// The trade records of the demo dataset: a product catalog, the exchange
// rates in force, the nine kinds of sales document (some converted from
// another, one chain of four), the payments received against some of them
// and the approvals two documents were submitted for. Their text is in
// demo-content/trade-*.ts, one file for each language; this file holds the
// figures and the shape of the story, shared by both.

type Save = (
  entity: Entity,
  input: Row,
  day?: number,
  id?: string,
) => Promise<Row>;

// What populateDemoTrade needs of the import (DemoContext in demo.ts).
export interface DemoTradeContext {
  readonly service: CrmService;
  readonly text: DemoContent;
  readonly owner: Actor;
  readonly at: (day: number, hour?: number, minute?: number) => string;
  readonly saver: (prepared: Actor, q: QueryAdapter) => Save;
  readonly track: (entity: string, record: Row) => Row;
  readonly historyAt: (q: QueryAdapter, date: string) => Promise<void>;
  readonly companyOwner: (i: number) => Actor;
  readonly companies_: Row[];
  readonly contacts: Row[][];
  readonly opportunities: Row[];
}

// The catalog, its text by index (trade.products). The SKUs are unique, as
// the table's index keeps them; one product is no longer sold.
export interface DemoProduct {
  readonly sku: string;
  readonly spec: string;
  readonly hsCode: string;
  readonly unit: string;
  readonly currency: string;
  readonly unitPrice: number;
  readonly active: boolean;
}
export const demoProducts: readonly DemoProduct[] = [
  {
    sku: 'LS-EDGE-R3',
    spec: '8-core CPU, 32 GB RAM, 2 TB SSD',
    hsCode: '847150',
    unit: 'SET',
    currency: 'CNY',
    unitPrice: 68000,
    active: true,
  },
  {
    sku: 'LS-TAB-10',
    spec: '10.1-inch, IP65, 8 GB RAM, 128 GB',
    hsCode: '847130',
    unit: 'PCS',
    currency: 'CNY',
    unitPrice: 4800,
    active: true,
  },
  {
    sku: 'LS-SCAN-2D',
    spec: 'Wired 2D imager, USB-C',
    hsCode: '847160',
    unit: 'PCS',
    currency: 'CNY',
    unitPrice: 1200,
    active: true,
  },
  {
    sku: 'LS-GW-2',
    spec: '4 x RS-485, 2 x Ethernet, 4G backup',
    hsCode: '851762',
    unit: 'SET',
    currency: 'CNY',
    unitPrice: 8600,
    active: true,
  },
  {
    sku: 'LS-LIC-ENT',
    spec: 'Up to 500 named users, annual',
    hsCode: '852349',
    unit: 'LIC',
    currency: 'CNY',
    unitPrice: 180000,
    active: true,
  },
  {
    sku: 'LS-EDGE-R2',
    spec: '4-core CPU, 16 GB RAM, 1 TB SSD',
    hsCode: '847150',
    unit: 'SET',
    currency: 'CNY',
    unitPrice: 42000,
    active: false,
  },
];

// One exchange rate on its effective day, in the base currency (the
// settings' base currency is USD where an administrator has not set
// another). The latest record of each currency is the one the service
// reads; the older ones make the history.
export interface DemoExchangeRate {
  readonly currency: string;
  readonly rate: number;
  readonly day: number;
  readonly source: string;
}
export const demoExchangeRates: readonly DemoExchangeRate[] = [
  { currency: 'USD', rate: 1, day: -32, source: 'PBOC' },
  { currency: 'CNY', rate: 0.1405, day: -32, source: 'PBOC' },
  { currency: 'EUR', rate: 1.064, day: -32, source: 'PBOC' },
  { currency: 'JPY', rate: 0.0068, day: -32, source: 'PBOC' },
  { currency: 'CNY', rate: 0.139, day: -1, source: 'PBOC' },
  { currency: 'EUR', rate: 1.082, day: -1, source: 'PBOC' },
  { currency: 'JPY', rate: 0.00668, day: -1, source: 'PBOC' },
  { currency: 'HKD', rate: 0.1282, day: -1, source: 'manual' },
];

// One line of a document, taken from the catalog by index; the price is the
// product's unless given. Cartons and weights are kept on a packing list and
// a delivery note only.
export interface DemoDocumentLine {
  readonly product: number;
  readonly quantity: number;
  readonly unitPrice?: number;
  readonly cartons?: number;
  readonly grossWeight?: number;
  readonly netWeight?: number;
}

// A document of the story, its text by index (trade.documents).
export interface DemoSalesDocument {
  readonly kind: string;
  // The company, its contact (0 or 1) and the opportunity it is for.
  readonly company: number;
  readonly contact: 0 | 1;
  readonly opportunity: number;
  // The status it holds (a new document starts a draft, so anything else is
  // a move the next day).
  readonly status: string;
  readonly day: number;
  readonly validUntil?: number;
  // The document this one was converted from, by index.
  readonly origin?: number;
  readonly discount?: number;
  readonly tax?: number;
  readonly lines?: readonly DemoDocumentLine[];
  // A receipt: its one line is this payment's amount, by index.
  readonly receiptOf?: number;
  // The day its approval was submitted, if it was.
  readonly approval?: number;
}
export const demoSalesDocuments: readonly DemoSalesDocument[] = [
  {
    kind: 'quotation',
    company: 0,
    contact: 0,
    opportunity: 0,
    status: 'sent',
    day: -12,
    validUntil: 18,
    lines: [
      { product: 4, quantity: 1 },
      { product: 1, quantity: 5 },
      { product: 2, quantity: 2 },
    ],
    approval: -1,
  },
  {
    kind: 'proformaInvoice',
    company: 1,
    contact: 0,
    opportunity: 1,
    status: 'sent',
    day: -8,
    validUntil: 10,
    tax: 11076,
    lines: [
      { product: 0, quantity: 1 },
      { product: 3, quantity: 2 },
    ],
  },
  {
    kind: 'commercialInvoice',
    company: 2,
    contact: 0,
    opportunity: 2,
    status: 'accepted',
    day: -6,
    discount: 4000,
    lines: [
      { product: 0, quantity: 2 },
      { product: 1, quantity: 20 },
      { product: 2, quantity: 10 },
    ],
  },
  {
    kind: 'packingList',
    company: 0,
    contact: 1,
    opportunity: 0,
    status: 'sent',
    day: -3,
    origin: 6,
    lines: [
      {
        product: 0,
        quantity: 1,
        cartons: 2,
        grossWeight: 46,
        netWeight: 38,
      },
      {
        product: 1,
        quantity: 5,
        cartons: 2,
        grossWeight: 14,
        netWeight: 11,
      },
      {
        product: 2,
        quantity: 2,
        cartons: 1,
        grossWeight: 3.5,
        netWeight: 3,
      },
    ],
  },
  {
    kind: 'salesContract',
    company: 3,
    contact: 0,
    opportunity: 3,
    status: 'sent',
    day: -10,
    validUntil: 20,
    lines: [
      { product: 3, quantity: 10 },
      { product: 1, quantity: 5 },
    ],
    approval: -3,
  },
  {
    kind: 'salesOrder',
    company: 0,
    contact: 0,
    opportunity: 0,
    status: 'accepted',
    day: -9,
    origin: 0,
    lines: [
      { product: 4, quantity: 1 },
      { product: 1, quantity: 5 },
      { product: 2, quantity: 2 },
    ],
  },
  {
    kind: 'commercialInvoice',
    company: 0,
    contact: 0,
    opportunity: 0,
    status: 'sent',
    day: -5,
    origin: 5,
    discount: 6400,
    lines: [
      { product: 4, quantity: 1 },
      { product: 1, quantity: 5 },
      { product: 2, quantity: 2 },
    ],
  },
  {
    kind: 'packingList',
    company: 0,
    contact: 1,
    opportunity: 0,
    status: 'draft',
    day: -2,
    origin: 6,
    lines: [
      {
        product: 4,
        quantity: 1,
        cartons: 1,
        grossWeight: 8,
        netWeight: 7,
      },
      {
        product: 1,
        quantity: 5,
        cartons: 2,
        grossWeight: 14,
        netWeight: 11,
      },
      {
        product: 2,
        quantity: 2,
        cartons: 1,
        grossWeight: 3.5,
        netWeight: 3,
      },
    ],
  },
  {
    kind: 'deliveryNote',
    company: 1,
    contact: 1,
    opportunity: 1,
    status: 'accepted',
    day: -4,
    lines: [
      {
        product: 3,
        quantity: 1,
        cartons: 1,
        grossWeight: 9,
        netWeight: 8,
      },
      {
        product: 1,
        quantity: 5,
        cartons: 2,
        grossWeight: 14,
        netWeight: 11,
      },
    ],
  },
  {
    kind: 'certificateOfOrigin',
    company: 0,
    contact: 0,
    opportunity: 0,
    status: 'sent',
    day: -2,
    lines: [
      { product: 0, quantity: 1 },
      { product: 1, quantity: 5 },
    ],
  },
  {
    kind: 'receipt',
    company: 2,
    contact: 0,
    opportunity: 2,
    status: 'accepted',
    day: -1,
    receiptOf: 0,
  },
];

// Money received, its text by index (trade.payments): against a document
// above, by index, with the receipt document issued for it, if any.
export interface DemoPayment {
  readonly document: number;
  readonly amount: number;
  readonly method: string;
  readonly day: number;
  readonly reference: string;
  readonly receipt?: number;
}
export const demoPayments: readonly DemoPayment[] = [
  {
    document: 2,
    amount: 150000,
    method: 'bankTransfer',
    day: -2,
    reference: 'TT-20261215-0081',
    receipt: 10,
  },
  {
    document: 2,
    amount: 90000,
    method: 'letterOfCredit',
    day: -1,
    reference: 'LC-BOC-4471',
  },
  {
    document: 6,
    amount: 60000,
    method: 'bankTransfer',
    day: -1,
    reference: 'TT-20261218-0102',
  },
];

// Writes the trade records in the demo's language: the catalog, the rate
// history, the documents (each a draft first, moved to the state it holds,
// some converted from another), the payments and the receipt links, then
// submits two documents for approval as their owners. Everything is saved
// through the import's saver, so the manifest records it and a removal
// takes it back.
export async function populateDemoTrade(
  context: DemoTradeContext,
): Promise<void> {
  const {
    service,
    text,
    owner,
    at,
    companyOwner,
    companies_,
    contacts,
    opportunities,
  } = context;
  const trade = text.trade;
  const products: Row[] = [];
  const documents: Row[] = [];
  const payments: Row[] = [];
  await service.mutate(owner, async (prepared, q) => {
    const save = context.saver(prepared, q);
    for (const [i, product] of demoProducts.entries()) {
      products.push(
        await save(
          'products',
          {
            sku: product.sku,
            name: trade.products[i].name,
            spec: product.spec,
            hsCode: product.hsCode,
            unit: product.unit,
            currency: product.currency,
            unitPrice: product.unitPrice,
            description: trade.products[i].description,
            active: product.active,
          },
          -60 + i,
        ),
      );
    }
    for (const rate of demoExchangeRates) {
      const label = trade.rates[rate.currency];
      const day = at(rate.day).slice(0, 10);
      await save(
        'exchangeRates',
        {
          name: `${label.name} ${day}`,
          currency: rate.currency,
          rate: rate.rate,
          effectiveAt: day,
          source: rate.source,
          note: label.note,
        },
        rate.day,
      );
    }
    for (const [i, plan] of demoSalesDocuments.entries()) {
      const written = trade.documents[i];
      const lines =
        plan.receiptOf === undefined
          ? (plan.lines ?? []).map((line) => ({
              productId: toText(products[line.product].id),
              quantity: line.quantity,
              ...(line.unitPrice !== undefined
                ? { unitPrice: line.unitPrice }
                : {}),
              ...(line.cartons !== undefined ? { cartons: line.cartons } : {}),
              ...(line.grossWeight !== undefined
                ? { grossWeight: line.grossWeight }
                : {}),
              ...(line.netWeight !== undefined
                ? { netWeight: line.netWeight }
                : {}),
            }))
          : [
              {
                name: trade.payments[plan.receiptOf].name,
                quantity: 1,
                unitPrice: demoPayments[plan.receiptOf].amount,
              },
            ];
      documents.push(
        await save(
          'salesDocuments',
          {
            kind: plan.kind,
            companyId: companies_[plan.company].id,
            contactId: contacts[plan.company][plan.contact].id,
            opportunityId: opportunities[plan.opportunity].id,
            currency: 'CNY',
            status: 'draft',
            ...(plan.validUntil !== undefined
              ? { validUntil: at(plan.validUntil).slice(0, 10) }
              : {}),
            items: lines,
            ...(plan.discount ? { discountAmount: plan.discount } : {}),
            ...(plan.tax ? { taxAmount: plan.tax } : {}),
            notes: written.notes,
            ...(written.terms ? { terms: written.terms } : {}),
            ...(written.shipping
              ? {
                  portOfLoading: written.shipping.portOfLoading,
                  portOfDestination: written.shipping.portOfDestination,
                  vessel: written.shipping.vessel,
                  blNumber: written.shipping.blNumber,
                  containerNo: written.shipping.containerNo,
                  shippingMarks: written.shipping.shippingMarks,
                }
              : {}),
            ...(written.originCountry
              ? { originCountry: written.originCountry }
              : {}),
          },
          plan.day,
        ),
      );
    }
    // Each document moved to the state it holds, the day after it was
    // written (a new document is always a draft).
    for (const [i, plan] of demoSalesDocuments.entries()) {
      if (plan.status === 'draft') continue;
      documents[i] = await save(
        'salesDocuments',
        { status: plan.status },
        plan.day + 1,
        toText(documents[i].id),
      );
    }
    // What no save input carries, written as the operations that own it
    // write it: each document is handed to the person whose deal it is (an
    // administrator's assignment, so its approval can be theirs), and a
    // document converted from another keeps the link the conversion sets.
    for (const [i, plan] of demoSalesDocuments.entries()) {
      await q
        .updateTable('crmSalesDocuments')
        .set({
          ownerId: companyOwner(plan.company).id,
          ...(plan.origin === undefined
            ? {}
            : { originDocumentId: toText(documents[plan.origin].id) }),
        })
        .where('id', '=', toText(documents[i].id))
        .execute();
    }
    for (const [i, payment] of demoPayments.entries()) {
      const document = documents[payment.document];
      payments.push(
        await save(
          'payments',
          {
            name: trade.payments[i].name,
            amount: payment.amount,
            currency: 'CNY',
            method: payment.method,
            receivedAt: at(payment.day, 14).slice(0, 10),
            salesDocumentId: toText(document.id),
            companyId: toText(document.companyId),
            reference: payment.reference,
            notes: trade.payments[i].notes,
          },
          payment.day,
        ),
      );
    }
    // The receipt issued for a payment, as the /receipt operation links it.
    for (const [i, payment] of demoPayments.entries()) {
      if (payment.receipt === undefined) continue;
      await q
        .updateTable('crmPayments')
        .set({
          receiptId: toText(documents[payment.receipt].id),
          updatedAt: at(payment.day),
        })
        .where('id', '=', toText(payments[i].id))
        .execute();
    }
  });
  // Two documents go for approval, submitted by their owners through the
  // same submission a person uses: a waiting approval each, and the
  // document holds its approval. Quiet, so no AI review starts.
  for (const [i, plan] of demoSalesDocuments.entries()) {
    if (plan.approval === undefined) continue;
    const approval = await service.submitSalesDocumentApproval(
      { ...companyOwner(plan.company), quiet: true },
      toText(documents[i].id),
    );
    context.track('approvals', approval);
    const q = service.database.query();
    await q
      .updateTable('crmApprovals')
      .set({
        submittedAt: at(plan.approval, 11),
        updatedAt: at(plan.approval, 11),
      })
      .where('id', '=', toText(approval.id))
      .execute();
    await context.historyAt(q, at(plan.approval, 11));
  }
}
