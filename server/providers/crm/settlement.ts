import type { QueryAdapter, Row } from '@nocobase/db';
import { toText, type CrmRecord } from './schema.js';
import type { CrmService } from './service.js';
import { roundMoney } from './money.js';

// A sales document's settlement: what its payments come to in its own
// currency, and the payment status that follows. Kept on the document
// (paidAmount, paymentStatus in schema.ts) by the server, never written by a
// client, and recomputed in the same transaction as every change that can
// move it: a payment saved, edited or deleted, and the document itself saved
// (its total or currency may change while it is a draft).

export type PaymentStatus = 'unpaid' | 'partial' | 'paid' | 'overpaid';

// The difference between a document's total and its payments still counted
// as settled: cents of rounding from converting payments to its currency.
export const PAYMENT_TOLERANCE = 0.01;

// The status of a document from what was received: nothing yet, some of it,
// all of it (within the tolerance), or more than it was for.
export function paymentStatusOf(
  paidAmount: number,
  total: number,
): PaymentStatus {
  if (!(paidAmount > 0)) return 'unpaid';
  // The tolerance is a cent, widened by what a sum of doubles cannot
  // represent at these amounts (one unit in the last place, a few times).
  const slack =
    Math.max(Math.abs(paidAmount), Math.abs(total)) * Number.EPSILON * 4;
  if (Math.abs(paidAmount - total) <= PAYMENT_TOLERANCE + slack) return 'paid';
  return paidAmount < total ? 'partial' : 'overpaid';
}

// Holds a row for the rest of the transaction on every database: an update
// of a column to its own value is a write that locks the row (SQLite's
// single writer, PostgreSQL's and MySQL's row lock) and changes nothing.
// Two settlements of one document, or two receipts of one payment, then run
// one after the other and the second reads the first's result.
export async function lockRow(
  query: QueryAdapter,
  table: string,
  id: string,
): Promise<void> {
  await query.updateTable(table).set({ id }).where('id', '=', id).execute();
}

export interface Settlement {
  id: string;
  paidAmount: number;
  paymentStatus: PaymentStatus;
  // The currencies of payments that are not in the document's currency and
  // have no rate to be converted with: they are left out of the amount, not
  // guessed at. An administrator adds the rate on the settings page.
  skippedCurrencies: string[];
}

// Recomputes one document's paid amount and payment status from its
// payments, and writes them when they changed. A document that is gone (a
// payment's old document, deleted after the payment moved) settles nothing.
//
// A payment in the document's currency is added as it is. Another currency
// is converted at the rates in force (CrmService.exchangeRates, relative to
// the base currency): amount × rate(payment) / rate(document). A payment
// whose currency or document currency has no rate is skipped, as
// CrmService.toBaseCurrency leaves an amount out rather than guess.
//
// The write leaves updatedAt alone: this is derived state, and a document
// edit open in a form must not fail its optimistic lock because a payment
// came in meanwhile.
export async function settleDocument(
  service: CrmService,
  query: QueryAdapter,
  id: string,
): Promise<Settlement | undefined> {
  if (!id) return undefined;
  await lockRow(query, 'crmSalesDocuments', id);
  const document = await query
    .selectFrom('crmSalesDocuments')
    .select(['id', 'currency', 'total', 'paidAmount', 'paymentStatus'])
    .where('id', '=', id)
    .executeTakeFirst();
  if (!document) return undefined;
  const payments = await query
    .selectFrom('crmPayments')
    .select(['amount', 'currency'])
    .where('salesDocumentId', '=', id)
    .execute();
  const currency = toText(document.currency).trim().toUpperCase();
  const rates = await service.exchangeRates(query);
  const documentRate = rates[currency];
  let paidAmount = 0;
  const skipped = new Set<string>();
  for (const payment of payments) {
    const amount = Number(payment.amount);
    if (!Number.isFinite(amount)) continue;
    const from = toText(payment.currency).trim().toUpperCase();
    if (from === currency) {
      paidAmount += amount;
      continue;
    }
    const rate = rates[from];
    if (rate === undefined || documentRate === undefined) {
      skipped.add(from || '?');
      continue;
    }
    // A converted payment is money in the document's currency: rounded to
    // its cents as it is counted.
    paidAmount += roundMoney((amount * rate) / documentRate);
  }
  // What was received is money too: the sum rounded once it is complete.
  paidAmount = roundMoney(paidAmount);
  const total = Number(document.total);
  const paymentStatus = paymentStatusOf(
    paidAmount,
    Number.isFinite(total) ? total : 0,
  );
  // What the driver gives back reads as text or as a number alike.
  if (
    Number(document.paidAmount ?? 0) !== paidAmount ||
    toText(document.paymentStatus) !== paymentStatus
  )
    await query
      .updateTable('crmSalesDocuments')
      .set({ paidAmount, paymentStatus })
      .where('id', '=', id)
      .execute();
  return {
    id,
    paidAmount,
    paymentStatus,
    skippedCurrencies: [...skipped].sort(),
  };
}

// Settles the documents a payment save touches: the one it now names and
// the one it named before (an edit that moves it, or changes its amount,
// moves both).
export async function settlePaymentDocuments(
  service: CrmService,
  query: QueryAdapter,
  payment: Row,
  previous?: CrmRecord,
): Promise<void> {
  const ids = new Set(
    [payment.salesDocumentId, previous?.salesDocumentId]
      .map((value) => toText(value))
      .filter(Boolean),
  );
  // One order for every settlement, ascending by id: each settlement locks
  // its document's row for the rest of the transaction, so two payments
  // exchanged between the same two documents would otherwise each hold the
  // row the other wants and deadlock. Sorted, the second waits for the
  // first's transaction instead.
  for (const id of [...ids].sort()) await settleDocument(service, query, id);
}
