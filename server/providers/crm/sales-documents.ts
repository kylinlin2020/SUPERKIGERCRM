import { randomUUID } from 'node:crypto';
import type { Knex } from 'knex';
import {
  isUniqueConstraintViolation,
  type DatabaseConnection,
  type QueryAdapter,
  type Row,
} from '@nocobase/db';
import type { CrmService } from './service.js';
import type { RecordWrite } from './record-write.js';
import type { Actor } from './authorization.js';
import {
  CrmError,
  fieldsFor,
  object,
  salesDocumentConversions,
  salesDocumentStatuses,
  toText,
  type CrmRecord,
  type CrmSettings,
} from './schema.js';
import { dayIn } from './zone-time.js';
import {
  HS_CODE_LIMIT,
  LIST_LIMIT,
  LONG_TEXT_LIMIT,
  ORIGIN_COUNTRY_LIMIT,
  TEXT_LIMIT,
} from './limits.js';
import {
  hasPackingColumns,
  isPricedDocument,
  printLocale,
  renderSalesDocument,
  salesDocumentKindNames,
  type SalesDocumentPrintInput,
} from './sales-document-print.js';
import {
  renderSalesDocumentPdf,
  salesDocumentPdfFileName,
} from './sales-document-pdf.js';
import { resolveTitles } from './titles.js';
import { lockRow } from './settlement.js';
import { roundMoney, sumMoney } from './money.js';
import { jsonValue } from './values.js';

// Quotations, proforma invoices, commercial invoices, packing lists,
// sales contracts, sales orders, delivery notes, certificates of origin and
// receipts (salesDocuments in schema.ts): one object whose `kind` says
// which. A document's lines are checked and its amounts recomputed here,
// never taken from the client, and its number is generated on save.

// One line of a document: what is sold, how many, at what price, and what
// that comes to (quantity × unitPrice, computed here). A line of a
// document that is not priced (a packing list, a delivery note, a
// certificate of origin) may leave the price out; a packing list's or
// delivery note's adds how many cartons it is and their gross and net
// weights in kilograms.
export interface SalesDocumentLine {
  name: string;
  quantity: number;
  unitPrice: number;
  amount: number;
  // The catalog product the line was taken from (products in schema.ts),
  // kept so the line stays linked to it, and its customs code.
  productId?: string;
  hsCode?: string;
  cartons?: number;
  grossWeight?: number;
  netWeight?: number;
}

// The prefix of each kind's number (QT-20261219-0001).
export const salesDocumentPrefixes: Record<string, string> = {
  quotation: 'QT',
  proformaInvoice: 'PI',
  commercialInvoice: 'CI',
  packingList: 'PL',
  salesContract: 'SC',
  salesOrder: 'SO',
  deliveryNote: 'DN',
  certificateOfOrigin: 'CO',
  receipt: 'RC',
};

// An amount as an approval's description reads it: its currency and two
// decimals.
function amountText(value: unknown, currency: string): string {
  const amount = Number(value ?? 0);
  const figure = Number.isFinite(amount)
    ? roundMoney(amount).toFixed(2)
    : toText(value);
  return `${currency} ${figure}`.trim();
}

// The largest amount a line, a total or the subtotal may be, as the number
// fields are (record-fields.ts), and the largest exchange rate a setting
// keeps (service.ts).
const MAX_AMOUNT = 1e14;
const MAX_EXCHANGE_RATE = 1e9;
// QT-20261219-0001: the sequence within the day is padded to four digits
// and simply grows wider past 9999.
const SEQUENCE_DIGITS = 4;
// Saves tried when two documents at once take the same number.
const CREATE_ATTEMPTS = 5;
// What a converted document takes from its source, when the source has it:
// whom it is for, its money, its lines (with their products, customs codes,
// cartons and weights), its text, origin and shipment fields. The number is
// generated again, and what belongs to the source's own approval and
// payments (approvalId, paidAmount, paymentStatus) is never copied: the new
// document starts its own. expectedShipDate is copied only while the object
// has that field.
const convertedFields = [
  'companyId',
  'contactId',
  'opportunityId',
  'currency',
  'exchangeRate',
  'items',
  'notes',
  'terms',
  'originCountry',
  'portOfLoading',
  'portOfDestination',
  'vessel',
  'blNumber',
  'containerNo',
  'shippingMarks',
  'validUntil',
  'expectedShipDate',
] as const;
// Where a sales document may move (status in schema.ts): a draft is sent, or
// settled by its approval; a sent one is settled, recalled to draft, or
// expires; and accepted, rejected and expired are final. The approval's
// decision and the daily expiry write through the same table
// (approvalOutcome, expire).
export const salesDocumentTransitions: Record<string, string[]> = {
  draft: ['sent', 'accepted', 'rejected', 'expired'],
  sent: ['draft', 'accepted', 'rejected', 'expired'],
  accepted: [],
  rejected: [],
  expired: [],
};
// The statuses nothing moves out of: a settled document keeps its content.
const finalSalesDocumentStatuses = ['accepted', 'rejected', 'expired'];
// How long an approval may still wait on a document past its validity date
// before the daily pass withdraws it and expires the document: a week after
// the date. Within it the approver may still decide; past it a request
// nobody decides no longer holds the document open.
export const APPROVAL_EXPIRY_GRACE_DAYS = 7;

// Whether a day is past a validity date and the grace after it
// (APPROVAL_EXPIRY_GRACE_DAYS). Days are YYYY-MM-DD, added in UTC, which a
// date kept at midnight UTC allows.
function pastApprovalGrace(validUntil: string, today: string): boolean {
  const end = new Date(
    Date.parse(`${validUntil}T00:00:00.000Z`) +
      APPROVAL_EXPIRY_GRACE_DAYS * 86_400_000,
  )
    .toISOString()
    .slice(0, 10);
  return today > end;
}

// Runs a numbered document's write again when a concurrent one took its
// number: the unique index refuses the second, its transaction rolls back
// whole (a submission receipt with it on the idempotent paths), and the
// retry reads the committed number and takes the next. Bounded, then the
// conflict is the CRM's.
export async function withNumberRetry<T>(work: () => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await work();
    } catch (error) {
      if (!isUniqueConstraintViolation(error)) throw error;
      if (attempt >= CREATE_ATTEMPTS)
        throw new CrmError('conflict', 409, 'number');
    }
  }
}

export class CrmSalesDocuments {
  constructor(private readonly service: CrmService) {}

  // Prepares a save (record-write.ts's writeRules): the lines normalized
  // with their amounts recomputed, the totals, the exchange rate snapshot
  // and the number. Runs before the common field checks, which then see
  // the values it settled.
  async prepare(write: RecordWrite): Promise<void> {
    const { input, supplied, previous, settings, now, tx, actor } = write;
    // The kind is what the document was made as: it decides the number's
    // prefix, which lines are allowed and what the page prints, so it is
    // never changed afterwards (sending it again unchanged is no change).
    if (
      previous &&
      supplied.kind !== undefined &&
      toText(supplied.kind) !== toText(previous.kind)
    )
      throw new CrmError('invalidInput', 400, 'kind');
    await this.movement(write);
    await this.lines(write);
    this.originCountry(input);
    this.totals(input);
    await this.exchangeRate(input, supplied, previous, tx);
    await this.number(input, supplied, previous, settings, now, tx);
    // The record's display name is its number (titles.ts and the lists).
    input.name = input.number;
    // The records it links to must exist and be readable by its writer;
    // a company is checked with the fields already.
    if (input.opportunityId)
      await this.service.get(
        actor,
        'opportunities',
        toText(input.opportunityId),
        tx,
      );
    if (input.contactId)
      await this.service.get(actor, 'contacts', toText(input.contactId), tx);
  }

  // A new document, saved in a transaction retried when a concurrent save
  // took the same number: the retry reads the committed number and takes
  // the next.
  async create(actor: Actor, raw: unknown): Promise<CrmRecord> {
    return withNumberRetry(() =>
      this.service.mutate(actor, (prepared, query) =>
        this.service.save(
          prepared,
          'salesDocuments',
          { ...object(raw) },
          undefined,
          query,
        ),
      ),
    );
  }

  // The document a conversion makes (salesDocumentConversions in
  // schema.ts): a new draft of the target kind, owned by whoever converts it,
  // its number generated again and its lines checked again as the target
  // kind checks them (a packing list's may keep a zero price). The source is
  // read as the actor, whose read access decides it is found, and the target
  // is created as any document is, their create access deciding.
  //
  // The route may pass its own transaction, with the actor prepared by
  // CrmService.prepareActor, when it carries an operation key
  // (server/routes/sales-documents.ts): the same conversion sent again
  // answers from the receipt instead of running twice.
  async convert(
    actor: Actor,
    id: string,
    kind: string,
    transaction?: DatabaseConnection,
  ): Promise<CrmRecord> {
    const target = toText(kind).trim();
    // The source is read in the transaction that creates the copy, afresh
    // for each attempt: what it carries is what is copied, and the save
    // settles the values it is given.
    const create = async (prepared: Actor, query: QueryAdapter) => {
      // Read afresh each attempt; the records it names are held before they
      // are checked by the save itself (record-write.ts).
      const source = await this.service.get(
        prepared,
        'salesDocuments',
        id,
        query,
      );
      if (
        !(salesDocumentConversions[toText(source.kind)] ?? []).includes(target)
      )
        throw new CrmError('invalidInput', 400, 'kind');
      const fields = new Set(fieldsFor('salesDocuments'));
      const values: Row = { kind: target, status: 'draft' };
      for (const key of convertedFields)
        if (fields.has(key) && source[key] !== undefined)
          values[key] = source[key];
      // A list even when empty, as the field keeps it.
      values.items = Array.isArray(source.items) ? source.items : [];
      const document = await this.service.save(
        prepared,
        'salesDocuments',
        values,
        undefined,
        query,
      );
      const created = toText(document.id);
      // Set by the conversion alone, as a submission links its approval:
      // no client input carries it (the field is serverOwned).
      await query
        .updateTable('crmSalesDocuments')
        .set({ originDocumentId: id, updatedAt: new Date().toISOString() })
        .where('id', '=', created)
        .execute();
      return this.service.get(prepared, 'salesDocuments', created, query);
    };
    if (transaction) return create(actor, transaction.query);
    // The number may have been taken at the same time by another save: the
    // transaction is tried again, reading the committed number.
    return withNumberRetry(() =>
      this.service.mutate(actor, (prepared, query) => create(prepared, query)),
    );
  }

  // Ships a delivery note: takes its goods out of stock, once. Every line
  // must name a product; the quantities of the same product across lines are
  // added up, and each product's stock is checked and reduced inside one
  // transaction, its row locked in ascending id order (so two ships sharing
  // products never hold each other's rows). A product with too little stock
  // refuses the whole document: nothing is taken, the deductions made before
  // it rolling back with the transaction.
  //
  // The document is locked first: two ships of one document run one after
  // the other, and the second finds stockMovedAt set and answers the same
  // document, taking nothing more (a retry, a double click). The reader must
  // be able to update the document.
  //
  // The route may pass its own transaction, with the actor prepared by
  // CrmService.prepareActor, when it carries an operation key
  // (server/routes/sales-documents.ts): the same call sent again answers
  // from the receipt instead of shipping twice.
  async ship(
    actor: Actor,
    id: string,
    transaction?: DatabaseConnection,
  ): Promise<CrmRecord> {
    if (transaction) return this.shipOne(actor, id, transaction);
    return this.service.mutate(actor, (prepared) =>
      this.shipOne(prepared, id, prepared.transaction as DatabaseConnection),
    );
  }

  private async shipOne(
    actor: Actor,
    id: string,
    connection: DatabaseConnection,
  ): Promise<CrmRecord> {
    const query = connection.query;
    // Permission first: a document the actor may not update is refused as
    // forbidden (no permission) or not found (out of their scope).
    await this.service.get(actor, 'salesDocuments', id, query, 'update');
    // Held for the rest of the transaction: a second ship of this document
    // waits for this one and reads what it wrote.
    await lockSalesDocument(connection, id);
    const document = await this.service.get(
      actor,
      'salesDocuments',
      id,
      query,
      'update',
    );
    // Only what ships moves stock.
    if (toText(document.kind) !== 'deliveryNote')
      throw new CrmError('invalidInput', 400, 'kind');
    // Shipped already: answered as it is, taking nothing more.
    if (toText(document.stockMovedAt)) return document;
    // The product each line names, and how many of it the document ships,
    // added up for the same product on several lines.
    const needed = new Map<string, number>();
    const items = jsonValue(document.items);
    for (const value of Array.isArray(items) ? items : []) {
      const line =
        value && typeof value === 'object' && !Array.isArray(value)
          ? (value as Row)
          : {};
      const productId =
        typeof line.productId === 'string' ? line.productId.trim() : '';
      const quantity = line.quantity;
      if (
        !productId ||
        typeof quantity !== 'number' ||
        !Number.isFinite(quantity) ||
        quantity <= 0
      )
        throw new CrmError('invalidInput', 400, 'items');
      needed.set(productId, (needed.get(productId) ?? 0) + quantity);
    }
    const at = new Date().toISOString();
    const moved: { productId: string; quantity: number; remaining: number }[] =
      [];
    // One order for every ship, ascending by product id: each product's row
    // is held for the rest of the transaction, so two documents sharing
    // products would otherwise each hold the row the other wants.
    for (const productId of [...needed.keys()].sort()) {
      const quantity = needed.get(productId) ?? 0;
      // Held before it is read: a product edit or another ship waits, and
      // this reads what they wrote.
      await lockRow(query, 'crmProducts', productId);
      const product = await query
        .selectFrom('crmProducts')
        .select(['id', 'name', 'stockQuantity'])
        .where('id', '=', productId)
        .executeTakeFirst();
      // A line naming a product that is gone: its delete is refused while a
      // line names it, so this is a broken reference.
      if (!product)
        throw new CrmError('invalidInput', 400, 'items', undefined, {
          productId,
        });
      const available = Number(product.stockQuantity ?? 0);
      // The whole document is refused, naming the product and the counts:
      // what was taken already is rolled back.
      if (available < quantity)
        throw new CrmError('invalidInput', 400, 'items', undefined, {
          productId,
          product: toText(product.name),
          needed: quantity,
          available,
        });
      const remaining = available - quantity;
      await query
        .updateTable('crmProducts')
        .set({ stockQuantity: remaining, updatedAt: at })
        .where('id', '=', productId)
        .execute();
      moved.push({ productId, quantity, remaining });
    }
    const written = await query
      .updateTable('crmSalesDocuments')
      .set({ stockMovedAt: at, updatedAt: at })
      .where('id', '=', id)
      .where('stockMovedAt', 'is', null)
      .execute();
    // The row was held and read unshipped above: nothing else wrote it.
    if (!written.updatedCount) throw new CrmError('conflict', 409);
    // What moved, for the document's timeline: the products and counts, and
    // what is left of each.
    await this.service.history(
      query,
      actor,
      'salesDocuments',
      id,
      'ship',
      undefined,
      undefined,
      { stockMovedAt: at, products: moved },
    );
    return this.service.get(actor, 'salesDocuments', id, query, 'update');
  }

  // The receipt sales document of a payment (the /payments/:id/receipt
  // operation): one receipt per payment, idempotent. The payment is read with
  // the actor's update access, the receipt created as any sales document
  // (their create access decides), and both writes are one transaction.
  //
  // The receipt is a sales document of kind receipt whose one line is the
  // amount received, so its total is that amount; its currency is the
  // payment's, and its company, contact and deal come from the payment and
  // the document it pays. Its notes name the payment and its bank slip
  // number. The payment's receiptId names it.
  //
  // Sent again, it answers the receipt already issued: the payment's row is
  // locked first, so two requests run one after the other and the second
  // reads the first's. A receipt deleted since leaves the payment free to
  // get another (its link was cleared with the delete).
  async receipt(actor: Actor, paymentId: string): Promise<CrmRecord> {
    // The receipt's number is one of its kind that day: a save at the same
    // time may have taken it, and the transaction is tried again.
    return withNumberRetry(() =>
      this.service.mutate(actor, (prepared, query) =>
        this.issueReceipt(prepared, paymentId, query),
      ),
    );
  }

  private async issueReceipt(
    actor: Actor,
    paymentId: string,
    query: QueryAdapter,
  ): Promise<CrmRecord> {
    // Permission first: a payment the actor may not write is refused
    // before its row is even locked.
    await this.service.get(actor, 'payments', paymentId, query, 'update');
    // Held for the rest of the transaction: two requests for one payment
    // issue one receipt.
    await lockRow(query, 'crmPayments', paymentId);
    // Read again under the lock: what a request that ran meanwhile wrote.
    const payment = await this.service.get(
      actor,
      'payments',
      paymentId,
      query,
      'update',
    );
    const existing = toText(payment.receiptId);
    if (existing) {
      const kept = await query
        .selectFrom('crmSalesDocuments')
        .select('id')
        .where('id', '=', existing)
        .executeTakeFirst();
      // Answered as the actor reads it: one they may not read is not handed
      // to them, and no second receipt is issued.
      if (kept)
        return this.service.get(actor, 'salesDocuments', existing, query);
    }
    const paidId = toText(payment.salesDocumentId);
    const paid = paidId
      ? await this.service.get(actor, 'salesDocuments', paidId, query)
      : undefined;
    const name = toText(payment.name) || `Payment ${paymentId}`;
    const reference = toText(payment.reference).trim();
    const companyId = toText(payment.companyId) || toText(paid?.companyId);
    const contactId = toText(paid?.contactId);
    const opportunityId = toText(paid?.opportunityId);
    const receipt = await this.service.save(
      actor,
      'salesDocuments',
      {
        kind: 'receipt',
        currency: toText(payment.currency),
        ...(companyId ? { companyId } : {}),
        ...(contactId ? { contactId } : {}),
        ...(opportunityId ? { opportunityId } : {}),
        // The one line is what was received: the document's total is the
        // payment's amount.
        items: [{ name, quantity: 1, unitPrice: Number(payment.amount) }],
        notes: `Receipt for ${name}${reference ? ` (bank slip ${reference})` : ''}`,
      },
      undefined,
      query,
    );
    // The link moves updatedAt too: a payment edit read before this must not
    // write the old (empty) link back over it.
    await query
      .updateTable('crmPayments')
      .set({
        receiptId: toText(receipt.id),
        updatedAt: new Date().toISOString(),
      })
      .where('id', '=', paymentId)
      .execute();
    return receipt;
  }

  // Keeps the receipt a payment issued in step with it: a receipt is a
  // snapshot of what came in, and a payment's amount, currency, name or bank
  // slip edited after the receipt was issued would leave it saying what was
  // received before. The receipt is kept as one self-consistent snapshot:
  // its one line is the amount received, its subtotal that amount, no
  // discount and no tax (nothing was deducted from or added to what came
  // in), its total the amount again, its currency the payment's, its
  // exchange rate the current one of that currency (receiptExchangeRate) and
  // its notes the payment. Any further line is dropped: a receipt records
  // one amount received, and a leftover line would make its total something
  // else. A receipt deleted since leaves the payment free: its link is
  // cleared instead.
  //
  // It obeys the receipt's own state, as a save through the service does:
  // the receipt's row is held for the transaction, and a receipt waiting on
  // an approval or settled keeps its content (movement below). Runs in the
  // payment's save transaction (record-write.ts), after the payment's row is
  // written.
  async syncReceipt(
    query: QueryAdapter,
    payment: Row,
    previous?: CrmRecord,
    now = new Date().toISOString(),
  ): Promise<void> {
    const receiptId = toText(payment.receiptId);
    if (!receiptId) return;
    // Only what the receipt shows: another edit leaves it as it was.
    const changed =
      !previous ||
      Number(payment.amount) !== Number(previous.amount) ||
      toText(payment.currency) !== toText(previous.currency) ||
      toText(payment.name) !== toText(previous.name) ||
      toText(payment.reference) !== toText(previous.reference);
    if (!changed) return;
    // Held before it is read: a person's save of the receipt, or a second
    // sync, runs one after the other and reads the other's result
    // (settlement.ts lockRow).
    await lockRow(query, 'crmSalesDocuments', receiptId);
    const kept = await query
      .selectFrom('crmSalesDocuments')
      .select(['id', 'kind', 'items', 'status'])
      .where('id', '=', receiptId)
      .executeTakeFirst();
    if (!kept) {
      // A receipt's delete clears the link too (service.ts); one left behind
      // (a row deleted outside the service) is cleared here, updatedAt with
      // it, so a payment edit read before this does not write the old link
      // back.
      await query
        .updateTable('crmPayments')
        .set({ receiptId: null, updatedAt: now })
        .where('id', '=', toText(payment.id))
        .execute();
      payment.receiptId = null;
      return;
    }
    // Only a receipt is rewritten: a link a direct write left on another
    // kind of document is not this sync's to change.
    if (toText(kept.kind) !== 'receipt') return;
    // A receipt waiting on an approval, or settled, keeps its content, as a
    // save through the service keeps it (movement): a payment edit never
    // rewrites what was decided.
    const pending = await query
      .selectFrom('crmApprovals')
      .select('id')
      .where('salesDocumentId', '=', receiptId)
      .where('status', '=', 'pending')
      .executeTakeFirst();
    if (pending || finalSalesDocumentStatuses.includes(toText(kept.status)))
      return;
    const amount = roundMoney(Number(payment.amount));
    const currency = toText(payment.currency).trim().toUpperCase();
    const name = toText(payment.name) || `Payment ${toText(payment.id)}`;
    const reference = toText(payment.reference).trim();
    const items = jsonValue(kept.items);
    const lines: unknown[] = Array.isArray(items) ? items : [];
    const first =
      lines[0] && typeof lines[0] === 'object' && !Array.isArray(lines[0])
        ? (lines[0] as Row)
        : {};
    const exchangeRate = await this.receiptExchangeRate(
      query,
      payment,
      currency,
    );
    await query
      .updateTable('crmSalesDocuments')
      .set({
        // One line: what was received, at the payment's amount.
        items: JSON.stringify([
          { ...first, name, quantity: 1, unitPrice: amount, amount },
        ]),
        subtotal: amount,
        // Nothing was discounted or taxed on the way in: the receipt's foot
        // is its amount received, and subtotal - discount + tax = total.
        discountAmount: 0,
        taxAmount: 0,
        total: amount,
        currency,
        exchangeRate,
        notes: `Receipt for ${name}${reference ? ` (bank slip ${reference})` : ''}`,
        updatedAt: now,
      })
      .where('id', '=', receiptId)
      .execute();
  }

  // The rate a receipt prints: what one unit of its currency is worth in the
  // base currency now. A receipt is money received in the payment's
  // currency, and the document the payment pays may be in another one, whose
  // saved rate would then convert the wrong currency: it is taken only when
  // that document is in the receipt's currency. Otherwise the rate in force
  // for the receipt's currency is read (CrmService.exchangeRates, today's
  // rate records and settings). With no rate at all it is cleared, and the
  // printed receipt shows no conversion line.
  private async receiptExchangeRate(
    query: QueryAdapter,
    payment: Row,
    currency: string,
  ): Promise<number | null> {
    const paidId = toText(payment.salesDocumentId);
    if (paidId) {
      const paid = await query
        .selectFrom('crmSalesDocuments')
        .select(['currency', 'exchangeRate'])
        .where('id', '=', paidId)
        .executeTakeFirst();
      const rate = Number(paid?.exchangeRate);
      if (
        paid &&
        paid.exchangeRate !== null &&
        paid.exchangeRate !== undefined &&
        toText(paid.currency).trim().toUpperCase() === currency &&
        Number.isFinite(rate) &&
        rate > 0
      )
        return rate;
    }
    return (await this.service.exchangeRates(query))[currency] ?? null;
  }

  // What the printable page and the PDF show, read as the actor: their read
  // access decides whether the document is found at all (CrmService.get),
  // and the company, person and deal it names are shown only while they may
  // read them too (resolveTitles). The labels are in `lang` when given,
  // else the application's language.
  private async printable(
    actor: Actor,
    id: string,
    options: { lang?: string; defaultLocale?: string },
  ): Promise<SalesDocumentPrintInput> {
    const document = await this.service.get(actor, 'salesDocuments', id);
    const { names } = await resolveTitles(this.service, actor, {
      salesDocuments: [document],
    });
    const settings = await this.service.settings();
    return {
      document,
      names,
      locale: printLocale(options.lang, options.defaultLocale),
      timeZone: settings.timeZone,
      baseCurrency: settings.baseCurrency,
      documentProfile: settings.documentProfile,
    };
  }

  // The printable page of one document, as complete HTML
  // (sales-document-print.ts).
  async print(
    actor: Actor,
    id: string,
    options: { lang?: string; defaultLocale?: string } = {},
  ): Promise<string> {
    return renderSalesDocument(await this.printable(actor, id, options));
  }

  // The same document as a PDF (sales-document-pdf.ts), with the file name
  // a download carries.
  async printPdf(
    actor: Actor,
    id: string,
    options: { lang?: string; defaultLocale?: string } = {},
  ): Promise<{ filename: string; buffer: Buffer }> {
    const input = await this.printable(actor, id, options);
    return {
      filename: salesDocumentPdfFileName(input.document, input.names),
      buffer: await renderSalesDocumentPdf(input),
    };
  }

  // The approval a document is submitted for: one of its opportunity's,
  // about the discount it gives or, with none, its payment terms, sent to the
  // approver the rule names (the sales managers until an administrator sets
  // it) and submitted to them at once, as the AI's approval flow does
  // (submitApprovals in opportunity-evaluation.ts). The reader must be able
  // to read the document, and the approval is created as any other is
  // (CrmService.save checks the approvals' create permission, edit access to
  // the opportunity and the approver). Created and submitted in one
  // transaction: a submission refused leaves no draft behind.
  //
  // One waiting approval at a time: the document's row is locked inside the
  // transaction before it is read again, so two submissions of one document
  // run one after the other and the second finds the first's approval and
  // returns it (a timeout's retry, a double click). On PostgreSQL and MySQL
  // that is a row lock (SELECT ... FOR UPDATE), on SQLite its single writer.
  // A partial unique index on the waiting approvals would say the same on
  // PostgreSQL and SQLite, but MySQL has none, and a database may hold
  // duplicates from before this check, which creating the index would
  // refuse: the lock is what every supported database has.
  //
  // The route may pass its own transaction, with the actor prepared by
  // CrmService.prepareActor, when it carries a submission key
  // (server/routes/sales-documents.ts): the same call sent again answers from
  // the receipt instead of running twice.
  async submitApproval(
    actor: Actor,
    id: string,
    transaction?: DatabaseConnection,
  ): Promise<CrmRecord> {
    // Who may approve is not read inside the transaction (SQLite has one
    // connection): the people are resolved first, as before.
    // The people the approver rule names who are active and may approve,
    // oneself only when no one else is (approver-choices.ts on the client).
    const users = await this.service.users(actor);
    const approvers = users.filter((user) => !user.disabled && user.canApprove);
    const approver =
      approvers.find((user) => toText(user.id) !== actor.id) ?? approvers[0];
    if (!approver) throw new CrmError('invalidApprover');
    const prepared: Actor = { ...actor, users };
    if (transaction) return this.submit(prepared, id, transaction, approver);
    return this.service.mutate(prepared, (locked) =>
      this.submit(
        locked,
        id,
        locked.transaction as DatabaseConnection,
        approver,
      ),
    );
  }

  // The submission itself, in a transaction that holds the document's row.
  private async submit(
    prepared: Actor,
    id: string,
    connection: DatabaseConnection,
    approver: Row,
  ): Promise<CrmRecord> {
    await lockSalesDocument(connection, id);
    const query = connection.query;
    // Read back under the lock: the checks and the approval's description
    // are of what is stored now, not of what the request read before.
    const document = await this.service.get(
      prepared,
      'salesDocuments',
      id,
      query,
    );
    const pending = await query
      .selectFrom('crmApprovals')
      .select('id')
      .where('salesDocumentId', '=', id)
      .where('status', '=', 'pending')
      .executeTakeFirst();
    if (pending)
      return this.service.get(prepared, 'approvals', toText(pending.id), query);
    const status = toText(document.status);
    // Expired, or past its validity date: nothing to submit.
    if (status === 'expired' || (await this.pastValidity(document, query)))
      throw new CrmError('invalidInput', 400, 'validUntil');
    // Settled by an earlier approval: a new one would have nothing to decide.
    if (finalSalesDocumentStatuses.includes(status))
      throw new CrmError('approvalLocked', 409);
    const opportunityId = toText(document.opportunityId ?? '');
    if (!opportunityId) throw new CrmError('required', 400, 'opportunityId');
    const kind = toText(document.kind);
    const kindName = salesDocumentKindNames[kind] ?? 'Sales document';
    const number = toText(document.number) || toText(document.name);
    const currency = toText(document.currency);
    const discount = Number(document.discountAmount ?? 0);
    const notes = toText(document.notes).trim();
    const description = [
      `${kindName} ${number}`,
      `Currency: ${currency}`,
      `Total: ${amountText(document.total, currency)}`,
      `Discount: ${amountText(discount, currency)}`,
      notes ? `Notes: ${notes}` : '',
    ]
      .filter(Boolean)
      .join('\n')
      .slice(0, LONG_TEXT_LIMIT);
    const approval = await this.service.save(
      prepared,
      'approvals',
      {
        name: `${kindName} approval ${number}`.slice(0, TEXT_LIMIT),
        opportunityId,
        topic:
          Number.isFinite(discount) && discount > 0
            ? 'discount'
            : 'paymentTerms',
        approverId: toText(approver.id),
        description,
      },
      undefined,
      query,
    );
    // The document the approval is about, so its decision can write back
    // to it (approvalOutcome). Set here, in the same transaction: no client
    // input carries it, so only this submission links one.
    await query
      .updateTable('crmApprovals')
      .set({ salesDocumentId: id })
      .where('id', '=', toText(approval.id))
      .execute();
    // The document's current approval: only its decision writes back, an
    // older request's never.
    await query
      .updateTable('crmSalesDocuments')
      .set({
        approvalId: toText(approval.id),
        updatedAt: new Date().toISOString(),
      })
      .where('id', '=', id)
      .execute();
    return this.service.approvalAction(
      prepared,
      toText(approval.id),
      'submit',
      '',
      query,
    );
  }

  // Whether the document's validity date has passed: a date is kept at
  // midnight UTC, so its UTC day is the day it was given, compared with
  // today in the CRM's time zone.
  private async pastValidity(
    document: CrmRecord,
    query: QueryAdapter,
  ): Promise<boolean> {
    const validUntil = toText(document.validUntil).slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(validUntil)) return false;
    const { timeZone } = await this.service.settings(query);
    return validUntil < dayIn(new Date(), timeZone);
  }

  // A decision on the approval a document was submitted for, written back
  // to the document: an approval accepted it, a rejection turned it down,
  // and a withdrawal puts it back in draft, to be sent again. The write is
  // the system's, in the approval decision's own transaction
  // (approvals.ts): who may decide is the approval's checks, so the
  // decider's permission on the document is not asked. The change is kept
  // in the document's timeline as any status move is.
  //
  // Only the document's current approval writes back (its approvalId): an
  // older request, submitted again after another took its place or decided
  // late, must not overwrite a newer decision, and a withdrawal never
  // reopens a document already accepted, rejected or expired (the
  // transitions in salesDocumentTransitions).
  async approvalOutcome(
    tx: QueryAdapter,
    actor: Actor,
    id: string,
    outcome: string,
    approvalId: string,
  ): Promise<void> {
    const statuses: Record<string, string> = {
      approved: 'accepted',
      rejected: 'rejected',
      withdrawn: 'draft',
    };
    const status = statuses[outcome];
    if (!status) return;
    const document = await tx
      .selectFrom('crmSalesDocuments')
      .select(['id', 'status', 'approvalId'])
      .where('id', '=', id)
      .executeTakeFirst();
    // Deleted meanwhile, or decided by another approval since: nothing to
    // write back to.
    if (!document || toText(document.approvalId) !== approvalId) return;
    const from = toText(document.status) || 'draft';
    if (from === status) return;
    // What the state machine does not allow is kept: a settled document is
    // not reopened.
    if (!(salesDocumentTransitions[from] ?? []).includes(status)) return;
    // Conditional on what was read: a submission or an edit meanwhile is
    // not overwritten.
    const written = await tx
      .updateTable('crmSalesDocuments')
      .set({ status, updatedAt: new Date().toISOString() })
      .where('id', '=', id)
      .where('approvalId', '=', approvalId)
      .where('status', '=', from)
      .execute();
    if (!written.updatedCount) return;
    await this.service.history(
      tx,
      actor,
      'salesDocuments',
      id,
      'status',
      from,
      status,
    );
  }

  // The daily pass (the scheduler's `crm.sales-document-expiry`): a document
  // whose validity date has passed and that is not settled becomes expired.
  // One waiting on an approval is kept for its approver for a week after the
  // date (APPROVAL_EXPIRY_GRACE_DAYS); past that the approval is withdrawn by
  // the system and the document expires with it, so a request nobody decides
  // cannot hold a document open forever. The approvals' frozen lifecycle v1
  // lets only the applicant withdraw, so the system fires that same
  // transition as them (CrmApprovals.systemWithdraw), and both timelines
  // keep the moves as the system's.
  //
  // Each document is read and written under its row's lock, in a transaction
  // of its own: a decision or an edit meanwhile runs before it or waits for
  // it, and the conditional update keeps what was read.
  async expire(
    now = new Date(),
  ): Promise<{ checked: number; expired: number; withdrawn: number }> {
    const { timeZone } = await this.service.settings();
    const today = dayIn(now, timeZone);
    const query = this.service.database.query();
    const documents = await query
      .selectFrom('crmSalesDocuments')
      .select(['id', 'status', 'validUntil'])
      .where('validUntil', 'is not', null)
      .where('status', 'not in', finalSalesDocumentStatuses)
      .execute();
    const pass = { checked: documents.length, expired: 0, withdrawn: 0 };
    for (const document of documents) {
      // A date is kept at midnight UTC: its UTC day is the day it was given.
      const validUntil = toText(document.validUntil).slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(validUntil) || validUntil >= today)
        continue;
      const outcome = await this.expireOne(toText(document.id), today);
      if (!outcome.expired) continue;
      pass.expired += 1;
      pass.withdrawn += outcome.withdrawn;
    }
    return pass;
  }

  // One document's expiry, under its lock, the approvals still waiting on it
  // withdrawn first when the grace is over. What was withdrawn is told after
  // the commit, as a person's withdrawal is.
  private async expireOne(
    id: string,
    today: string,
  ): Promise<{ expired: boolean; withdrawn: number }> {
    const withdrawn: CrmRecord[] = [];
    const outcome = await this.service.database.transaction(
      async (connection) => {
        const query = connection.query;
        // Held for the rest of the transaction: a decision on an approval,
        // a submission or an edit of the document queues behind it.
        await lockRow(query, 'crmSalesDocuments', id);
        const document = await query
          .selectFrom('crmSalesDocuments')
          .select(['id', 'status', 'validUntil', 'approvalId'])
          .where('id', '=', id)
          .executeTakeFirst();
        if (!document) return { expired: false };
        const status = toText(document.status);
        if (finalSalesDocumentStatuses.includes(status))
          return { expired: false };
        const validUntil = toText(document.validUntil).slice(0, 10);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(validUntil) || validUntil >= today)
          return { expired: false };
        const pending = await query
          .selectFrom('crmApprovals')
          .select('id')
          .where('salesDocumentId', '=', id)
          .where('status', '=', 'pending')
          .orderBy('id', 'asc')
          .execute();
        if (pending.length) {
          // The week after its date is the approver's: the document waits.
          if (!pastApprovalGrace(validUntil, today)) return { expired: false };
          for (const approval of pending) {
            const changed = await this.service.withdrawApprovalAsSystem(
              toText(approval.id),
              { reason: 'salesDocumentExpired', validUntil },
              connection,
            );
            if (changed) withdrawn.push(changed);
          }
          // One that could not be withdrawn (someone moved it meanwhile)
          // leaves the document as it was.
          const waiting = await query
            .selectFrom('crmApprovals')
            .select('id')
            .where('salesDocumentId', '=', id)
            .where('status', '=', 'pending')
            .executeTakeFirst();
          if (waiting) return { expired: false };
          // Its current approval was decided rather than withdrawn: the
          // decision writes back to the document, which is not expired
          // under it.
          const current = toText(document.approvalId);
          if (current) {
            const approval = await query
              .selectFrom('crmApprovals')
              .select('status')
              .where('id', '=', current)
              .executeTakeFirst();
            if (
              approval &&
              ['approved', 'rejected'].includes(toText(approval.status))
            )
              return { expired: false };
          }
        }
        const at = new Date().toISOString();
        const written = await query
          .updateTable('crmSalesDocuments')
          .set({ status: 'expired', updatedAt: at })
          .where('id', '=', id)
          .where('status', '=', status)
          .execute();
        if (!written.updatedCount) return { expired: false };
        await query
          .insertInto('crmHistory')
          .values({
            id: randomUUID(),
            entity: 'salesDocuments',
            recordId: id,
            actorId: 'system',
            action: 'status',
            fromValue: status,
            toValue: 'expired',
            changes: JSON.stringify({ validUntil }),
            previous: null,
            source: null,
            origin: null,
            createdAt: at,
          })
          .execute();
        return { expired: true };
      },
    );
    // Told once the transaction committed, as a withdrawal by a person is:
    // the approver no longer has a request to decide.
    const system = { id: 'system', locale: 'en-US' } as Actor;
    for (const approval of withdrawn)
      await this.service.notifyApproval(system, approval);
    return { expired: outcome.expired, withdrawn: withdrawn.length };
  }

  // The state machine (salesDocumentTransitions), checked before anything
  // is written: a new document is a draft, and an existing one moves only
  // where the table says. A document waiting on an approval, or settled, is
  // locked: a save may send its status unchanged and nothing else, since a
  // change of content while it is decided or after the decision would leave
  // the approval about something else.
  private async movement(write: RecordWrite): Promise<void> {
    const { input, supplied, previous, tx } = write;
    const to = toText(input.status);
    if (!previous) {
      // A document starts as a draft: sent, accepted and the rest are moves.
      if (to && to !== 'draft' && salesDocumentStatuses.includes(to))
        throw new CrmError('approvalLocked', 409);
      return;
    }
    const from = toText(previous.status) || 'draft';
    // An unknown status is the common fields' to refuse.
    if (
      to &&
      to !== from &&
      salesDocumentStatuses.includes(to) &&
      !(salesDocumentTransitions[from] ?? []).includes(to)
    )
      throw new CrmError('approvalLocked', 409);
    const pending = await tx
      .selectFrom('crmApprovals')
      .select('id')
      .where('salesDocumentId', '=', toText(previous.id))
      .where('status', '=', 'pending')
      .executeTakeFirst();
    if (!pending && !finalSalesDocumentStatuses.includes(from)) return;
    // The form sends every field on an edit, so any content field at all is
    // a change asked for; a status may be sent only as it already is.
    const changingStatus = Boolean(to) && to !== from;
    if (Object.keys(supplied).some((key) => key !== 'status' || changingStatus))
      throw new CrmError('approvalLocked', 409);
  }

  // The lines as [{ name, quantity, unitPrice, amount, productId, hsCode }],
  // each checked: a non-empty name, a positive quantity, a price not below
  // zero (a line of a document that is not priced may leave it out, kept as
  // 0), a customs code of at most HS_CODE_LIMIT characters, and the amount
  // recomputed (what a client sends for it is ignored). A line naming a
  // product the writer may read takes the product's name, price and customs
  // code where it gives none; what it gives itself is kept. A packing
  // list's or delivery note's lines keep their cartons and weights, which
  // other documents leave out.
  private async lines({ input, actor, tx }: RecordWrite): Promise<void> {
    const raw = input.items ?? [];
    if (!Array.isArray(raw) || raw.length > LIST_LIMIT)
      throw new CrmError('invalidInput', 400, 'items');
    // The kind is checked with the fields afterwards; a document that is
    // not priced (a packing list, a delivery note, a certificate of origin)
    // has lines without a price, and a packing list's or delivery note's
    // carry cartons and weights.
    const priced = isPricedDocument(toText(input.kind));
    const packing = hasPackingColumns(toText(input.kind));
    const lines: SalesDocumentLine[] = [];
    for (const value of raw) {
      if (!value || typeof value !== 'object' || Array.isArray(value))
        throw new CrmError('invalidInput', 400, 'items');
      const line = value as Row;
      const product = await this.product(line, actor, tx);
      // A name given is text; an empty one counts as none.
      const ownName =
        line.name === undefined || line.name === null ? '' : line.name;
      if (typeof ownName !== 'string')
        throw new CrmError('invalidInput', 400, 'items');
      const name = ownName.trim() || toText(product?.name).trim();
      if (!name || name.length > TEXT_LIMIT)
        throw new CrmError('invalidInput', 400, 'items');
      const quantity = line.quantity;
      if (
        typeof quantity !== 'number' ||
        !Number.isFinite(quantity) ||
        quantity <= 0
      )
        throw new CrmError('invalidInput', 400, 'items');
      // The line's own price, else the product's; a document that is not
      // priced has nothing to price, so a line without either is 0.
      let unitPrice = line.unitPrice;
      if (unitPrice === undefined || unitPrice === null)
        unitPrice = product
          ? Number(product.unitPrice ?? 0)
          : priced
            ? undefined
            : 0;
      if (
        typeof unitPrice !== 'number' ||
        !Number.isFinite(unitPrice) ||
        unitPrice < 0
      )
        throw new CrmError('invalidInput', 400, 'items');
      // The line's amount is money: its product rounded to the cents,
      // never the binary remainder (3 × 0.335 is 1.01).
      const amount = roundMoney(quantity * unitPrice);
      if (!Number.isFinite(amount) || amount > MAX_AMOUNT)
        throw new CrmError('invalidInput', 400, 'items');
      let hsCode = '';
      if (line.hsCode !== undefined && line.hsCode !== null) {
        if (typeof line.hsCode !== 'string')
          throw new CrmError('invalidInput', 400, 'items');
        hsCode = line.hsCode.trim();
      }
      if (!hsCode) hsCode = toText(product?.hsCode).trim();
      if (hsCode.length > HS_CODE_LIMIT)
        throw new CrmError('invalidInput', 400, 'items');
      lines.push({
        name,
        quantity,
        unitPrice,
        amount,
        ...(product ? { productId: toText(product.id) } : {}),
        ...(hsCode ? { hsCode } : {}),
        ...(packing ? this.packing(line) : {}),
      });
    }
    input.items = lines;
  }

  // The product a line names, read as the writer (the products' read
  // permission): a line naming one they cannot read is refused as an
  // invalid line, not as a missing record.
  private async product(
    line: Row,
    actor: Actor,
    tx: QueryAdapter,
  ): Promise<CrmRecord | undefined> {
    const value = line.productId;
    if (value === undefined || value === null || value === '') return undefined;
    if (typeof value !== 'string')
      throw new CrmError('invalidInput', 400, 'items');
    const id = value.trim();
    if (!id) return undefined;
    try {
      return await this.service.get(actor, 'products', id, tx);
    } catch (error) {
      if (error instanceof CrmError && error.code === 'notFound')
        throw new CrmError('invalidInput', 400, 'items');
      throw error;
    }
  }

  // A packing list's or delivery note's line's cartons and weights:
  // cartons a positive whole number, each weight a finite number of
  // kilograms not below zero. A field left out stays out; a malformed one
  // refuses the line.
  private packing(line: Row): Partial<SalesDocumentLine> {
    const packed: Partial<SalesDocumentLine> = {};
    const cartons = line.cartons;
    if (cartons !== undefined && cartons !== null) {
      if (
        typeof cartons !== 'number' ||
        !Number.isInteger(cartons) ||
        cartons <= 0
      )
        throw new CrmError('invalidInput', 400, 'items');
      packed.cartons = cartons;
    }
    for (const key of ['grossWeight', 'netWeight'] as const) {
      const weight = line[key];
      if (weight === undefined || weight === null) continue;
      if (typeof weight !== 'number' || !Number.isFinite(weight) || weight < 0)
        throw new CrmError('invalidInput', 400, 'items');
      packed[key] = weight;
    }
    return packed;
  }

  // The country of origin a certificate of origin prints: an optional
  // short text within its column's length, cleared when empty.
  private originCountry(input: Row): void {
    if (typeof input.originCountry !== 'string') return;
    const value = input.originCountry.trim();
    if (value.length > ORIGIN_COUNTRY_LIMIT)
      throw new CrmError('invalidInput', 400, 'originCountry');
    input.originCountry = value || null;
  }

  // The subtotal as the sum of the lines, the total as the subtotal less the
  // discount plus the tax; all finite, not negative and within the bound.
  private totals(input: Row): void {
    const lines = input.items as SalesDocumentLine[];
    // Every total is money: the lines' sum is rounded once it is complete
    // (0.1 + 0.2 is 0.3), and the total once at the end, after the discount
    // and tax are taken as the cents they are.
    const subtotal = this.amount(
      sumMoney(lines.map((line) => line.amount)),
      'subtotal',
    );
    const discountAmount = this.amount(input.discountAmount, 'discountAmount');
    const taxAmount = this.amount(input.taxAmount, 'taxAmount');
    const total = roundMoney(subtotal - discountAmount + taxAmount);
    this.amount(total, total < 0 ? 'discountAmount' : 'total');
    input.subtotal = subtotal;
    input.discountAmount = discountAmount;
    input.taxAmount = taxAmount;
    input.total = total;
  }

  // A money field: a finite number in bounds at the cents it stands for.
  private amount(value: unknown, field: string): number {
    const amount = value === undefined || value === null ? 0 : Number(value);
    if (!Number.isFinite(amount) || amount < 0 || amount > MAX_AMOUNT)
      throw new CrmError('invalidInput', 400, field);
    const rounded = roundMoney(amount);
    if (rounded > MAX_AMOUNT) throw new CrmError('invalidInput', 400, field);
    return rounded;
  }

  // What one unit of the document's currency is worth in the base currency
  // when it is saved: the rate the settings keep, or none. A saved document
  // keeps its rate through later edits; changing its currency takes a new
  // one. An explicit rate, or an explicit empty one, is kept as given.
  private async exchangeRate(
    input: Row,
    supplied: Row,
    previous: CrmRecord | undefined,
    query: QueryAdapter,
  ): Promise<void> {
    if (supplied.exchangeRate !== undefined) {
      if (supplied.exchangeRate === null || supplied.exchangeRate === '') {
        input.exchangeRate = null;
        return;
      }
      const rate = Number(supplied.exchangeRate);
      if (!Number.isFinite(rate) || rate <= 0 || rate > MAX_EXCHANGE_RATE)
        throw new CrmError('invalidInput', 400, 'exchangeRate');
      input.exchangeRate = rate;
      return;
    }
    if (previous && supplied.currency === undefined) return;
    const rates = await this.service.exchangeRates(query);
    input.exchangeRate = rates[toText(input.currency)] ?? null;
  }

  // The number: what was given (checked to be free), the one it has on an
  // edit, or the next of its kind that day (QT-20261219-0001).
  private async number(
    input: Row,
    supplied: Row,
    previous: CrmRecord | undefined,
    settings: CrmSettings,
    now: string,
    query: QueryAdapter,
  ): Promise<void> {
    const prefix = salesDocumentPrefixes[toText(input.kind)];
    // The kind is checked with the fields afterwards; without a valid one
    // there is nothing to number.
    if (!prefix) return;
    const day = dayIn(new Date(now), settings.timeZone).replace(/-/g, '');
    const given =
      supplied.number === undefined
        ? undefined
        : toText(supplied.number).trim();
    if (previous && given === undefined) {
      input.number = previous.number;
      return;
    }
    const number = given || (await this.nextNumber(query, prefix, day));
    if (!number || number.length > TEXT_LIMIT)
      throw new CrmError('invalidInput', 400, 'number');
    const held = await query
      .selectFrom('crmSalesDocuments')
      .select('id')
      .where('number', '=', number)
      .executeTakeFirst();
    if (held && toText(held.id) !== toText(previous?.id))
      throw new CrmError('conflict', 409, 'number');
    input.number = number;
  }

  // One past the highest sequence of this kind on this day.
  private async nextNumber(
    query: QueryAdapter,
    prefix: string,
    day: string,
  ): Promise<string> {
    const head = `${prefix}-${day}-`;
    const rows = await query
      .selectFrom('crmSalesDocuments')
      .select('number')
      .where('number', 'like', `${head}%`)
      .execute();
    let last = 0;
    for (const row of rows) {
      const tail = toText(row.number).slice(head.length);
      if (/^\d+$/.test(tail)) last = Math.max(last, Number(tail));
    }
    return `${head}${String(last + 1).padStart(SEQUENCE_DIGITS, '0')}`;
  }
}

// Holds a sales document's row for the rest of the transaction: on
// PostgreSQL and MySQL by a row lock (SELECT ... FOR UPDATE), on SQLite by
// reserving its single writer, as the plans' proposer lock does. Two
// submissions of one document then run one after the other, and the second
// reads the first's waiting approval instead of creating another.
async function lockSalesDocument(
  connection: DatabaseConnection,
  id: string,
): Promise<void> {
  const client = await connection.client<Knex>();
  if (connection.dialect === 'sqlite') {
    // SQLite has one writer: reserve it before reading, without changing data.
    await client.raw('update crm_sales_documents set id = id where id = ?', [
      id,
    ]);
    return;
  }
  const row = await client<{ id: string }>('crm_sales_documents')
    .select('id')
    .where('id', id)
    .forUpdate()
    .first();
  if (!row) throw new CrmError('notFound', 404);
}
