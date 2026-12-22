import { toText, type CrmRecord } from './api.js';

// What a document's payments come to: the received sum of the payments in
// the document's own currency, the rest of its total still outstanding, and
// the other currencies received, which are listed but not counted (adding
// them unconverted would say nothing true).
export interface PaymentBalance {
  received: number;
  outstanding: number;
  otherCurrencies: string[];
}

const number = (value: unknown): number => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
};

// The document's total as it stands: the server's, or the lines' own
// arithmetic for a record read before the server settled it.
export function salesDocumentTotal(record: CrmRecord): number {
  if (
    record.total !== null &&
    record.total !== undefined &&
    record.total !== ''
  )
    return number(record.total);
  return (
    number(record.subtotal) -
    number(record.discountAmount) +
    number(record.taxAmount)
  );
}

export function paymentBalance(
  payments: readonly CrmRecord[],
  currency: string,
  total: number,
): PaymentBalance {
  const own = toText(currency).trim().toUpperCase();
  let received = 0;
  const others = new Set<string>();
  for (const payment of payments) {
    const amount = Number(payment.amount);
    if (!Number.isFinite(amount)) continue;
    const code = toText(payment.currency).trim().toUpperCase();
    if (code === own) received += amount;
    else others.add(code || '—');
  }
  return {
    received,
    outstanding: total - received,
    otherCurrencies: [...others].sort(),
  };
}
