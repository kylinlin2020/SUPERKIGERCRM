import { Plus, ReceiptText } from 'lucide-react';
import { useState, type ReactElement } from 'react';
import { Button } from '#components/ui/button';
import { ErrorNotice, RecordLink, Status } from './common.js';
import { InfoGroup, InfoRow } from './record-info.js';
import { paymentBalance, salesDocumentTotal } from './payment-balance.js';
import {
  money,
  toText,
  useCrmApi,
  useCrmQuery,
  useCrmText,
  useRefresh,
  type CrmRecord,
} from './api.js';

// A document's payments, read from the payments list filtered by the
// document, and what they come to against its total.

// The payments block of a sales document's page: each receipt, the received
// and outstanding sums, and, for whoever may edit the document, the entry
// that starts a new receipt already tied to it.
export function SalesDocumentPayments({
  document,
  editable,
  onAdd,
}: {
  document: CrmRecord;
  editable: boolean;
  onAdd: () => void;
}): ReactElement {
  const { text, language } = useCrmText();
  const id = toText(document.id);
  const currency = toText(document.currency);
  // A receipt vouches for money already received: it has no unpaid
  // balance, and its total is what came in.
  const isReceipt = toText(document.kind) === 'receipt';
  // useCrmQuery answers the response's data: the list's records.
  const query = useCrmQuery<CrmRecord[]>(
    `payments?salesDocumentId=${encodeURIComponent(id)}&pageSize=100`,
  );
  // The server filters by the document; the page keeps only its records too,
  // so a server that does not know the parameter yet never shows another
  // document's payments here.
  const payments = (query.data ?? []).filter(
    (payment) => toText(payment.salesDocumentId) === id,
  );
  const total = salesDocumentTotal(document);
  const { received, otherCurrencies } = paymentBalance(
    payments,
    currency,
    total,
  );
  // The server settles the document's paid amount and payment status from
  // every payment, converted to its currency; the listed payments are a
  // fallback for a record read before it did.
  const serverPaid = Number(document.paidAmount);
  const paid =
    document.paidAmount !== null &&
    document.paidAmount !== undefined &&
    document.paidAmount !== '' &&
    Number.isFinite(serverPaid)
      ? serverPaid
      : received;
  const outstanding = total - paid;
  // What a receipt received: its total, or what the server settled as paid
  // when the total is missing. Nothing to show (or a negative figure) is
  // left to the placeholder rather than read as a balance.
  const receiptAmount = total > 0 ? total : paid > 0 ? paid : undefined;
  const amount = (value: unknown, code: string): string =>
    money(value, code, language);
  return (
    <InfoGroup title={text('salesDocument.payments')}>
      <ErrorNotice error={query.error} />
      {query.isPending ? (
        <p className='px-2 py-1.5 text-sm text-muted-foreground'>
          {text('loading')}
        </p>
      ) : payments.length ? (
        <ul className='divide-y divide-border'>
          {payments.map((payment) => (
            <li
              key={toText(payment.id)}
              className='flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-0.5 px-2 py-1.5 text-sm'
            >
              <RecordLink
                entity='payments'
                record={{
                  id: toText(payment.id),
                  name: toText(payment.name),
                }}
              />
              <span className='tabular-nums'>
                {amount(payment.amount, toText(payment.currency))}
              </span>
              <span className='text-muted-foreground'>
                {text(`options.${toText(payment.method)}`, {
                  defaultValue: toText(payment.method),
                })}
              </span>
              <span className='text-muted-foreground tabular-nums'>
                {toText(payment.receivedAt).slice(0, 10)}
              </span>
            </li>
          ))}
        </ul>
      ) : !query.error ? (
        <p className='px-2 py-1.5 text-sm text-muted-foreground'>
          {text(
            isReceipt
              ? 'salesDocument.receiptNoPayment'
              : 'salesDocument.noPayments',
          )}
        </p>
      ) : null}
      <dl className='mt-2 grid grid-cols-[1fr_auto] items-baseline gap-x-6 gap-y-1 border-t px-2 pt-2 text-sm'>
        {isReceipt ? (
          <>
            {/* A receipt's summary: what it vouches for, in its currency. */}
            <dt className='text-muted-foreground'>
              {text('salesDocument.receiptAmount')}
            </dt>
            <dd className='text-right font-medium tabular-nums'>
              {receiptAmount === undefined
                ? text('salesDocument.receiptNoAmount')
                : amount(receiptAmount, currency)}
            </dd>
          </>
        ) : (
          <>
            {document.paymentStatus ? (
              <>
                <dt className='text-muted-foreground'>
                  {text('salesDocument.paymentStatus')}
                </dt>
                <dd className='flex justify-end'>
                  <Status value={document.paymentStatus} />
                </dd>
              </>
            ) : null}
            <dt className='text-muted-foreground'>
              {text('salesDocument.received')}
            </dt>
            <dd className='text-right tabular-nums'>{amount(paid, currency)}</dd>
            <dt className='text-muted-foreground'>
              {text('salesDocument.outstanding')}
            </dt>
            <dd className='text-right font-medium tabular-nums'>
              {amount(outstanding, currency)}
            </dd>
          </>
        )}
      </dl>
      {otherCurrencies.length ? (
        <p className='px-2 pt-1 text-xs text-muted-foreground'>
          {text('salesDocument.otherCurrencies', {
            currencies: otherCurrencies.join(', '),
          })}
        </p>
      ) : null}
      {editable ? (
        <div className='flex justify-end pt-2'>
          <Button variant='contrast' size='sm' onClick={onAdd}>
            <Plus />
            {text('salesDocument.addPayment')}
          </Button>
        </div>
      ) : null}
    </InfoGroup>
  );
}

// The receipt sales document of a payment, on the payment's page: issued
// from here while it has none (POST payments/:id/receipt, which the server
// answers with the receipt already issued when asked again), then linked, so
// it is never made twice.
export function PaymentReceipt({
  payment,
  names = {},
  canIssue,
}: {
  payment: CrmRecord;
  // The names the page resolved, the receipt's among them.
  names?: Record<string, string>;
  // Whether the reader may update the payment and create a sales document.
  canIssue: boolean;
}): ReactElement | null {
  const { text } = useCrmText();
  const api = useCrmApi();
  const refresh = useRefresh();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  // The receipt just answered, for its name until the payment is read again.
  const [issued, setIssued] = useState<CrmRecord>();
  const receiptId = toText(payment.receiptId) || toText(issued?.id);
  if (!receiptId && !canIssue) return null;
  const issue = async (): Promise<void> => {
    setBusy(true);
    setError(undefined);
    try {
      const answer = await api<{ data: CrmRecord }>(
        `payments/${encodeURIComponent(toText(payment.id))}/receipt`,
        'POST',
      );
      setIssued(answer.data);
      // The payment names its receipt now: read it again.
      await refresh();
    } catch (cause) {
      setError(cause);
    } finally {
      setBusy(false);
    }
  };
  return (
    <InfoGroup title={text('salesDocument.receipt')}>
      {receiptId ? (
        <InfoRow field='receiptId' label={text('salesDocument.receipt')}>
          <div className='px-2 py-1.5 text-sm'>
            <RecordLink
              entity='salesDocuments'
              record={{
                id: receiptId,
                name:
                  names[receiptId] ||
                  toText(issued?.name) ||
                  text('entities.salesDocuments'),
              }}
            />
          </div>
        </InfoRow>
      ) : (
        <div className='flex justify-end px-2 pt-2'>
          <Button
            variant='contrast'
            size='sm'
            disabled={busy}
            onClick={() => void issue()}
          >
            <ReceiptText />
            {busy ? text('saving') : text('salesDocument.generateReceipt')}
          </Button>
        </div>
      )}
      {error ? (
        <div className='px-2 pt-1'>
          <ErrorNotice error={error} />
        </div>
      ) : null}
    </InfoGroup>
  );
}
