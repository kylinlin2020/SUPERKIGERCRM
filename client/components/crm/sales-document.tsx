import {
  ApiClientError,
  createUuid,
  useApiClient,
  useToaster,
} from '@nocobase/app-client';
import {
  ArrowRightLeft,
  ChevronDown,
  Plus,
  Send,
  Trash2,
  Truck,
} from 'lucide-react';
import { useRef, useState, type ReactElement } from 'react';
import { useNavigate } from 'react-router';
import { Alert, AlertDescription } from '#components/ui/alert';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '#components/ui/alert-dialog';
import { Button, buttonVariants } from '#components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from '#components/ui/dropdown-menu';
import { Input } from '#components/ui/input';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '#components/ui/table';
import {
  arrayValues,
  CrmClientError,
  localDate,
  money,
  toText,
  useCrmQuery,
  useCrmText,
  useMetadata,
  useRefresh,
  type CrmRecord,
  type Data,
  type ListData,
} from './api.js';
import { Choice } from './choice.js';
import { ErrorNotice, RecordLink, Status } from './common.js';
import { KindTag } from './kind-tag.js';
import { useRecordDrawer } from './record-drawer.js';
import { InfoGroup, InfoRow } from './record-info.js';
import { DEFAULT_TIME_ZONE } from '../../../server/providers/crm/zone-time.js';

// A document's lines: what is sold, how many, at what price, and what that
// comes to. A packing list's or delivery note's lines price nothing: they
// say how many cartons the goods are in and what they weigh (kg); a
// certificate of origin's state the customs code alone. The server checks
// them again and recomputes every amount and total on save
// (server/providers/crm/sales-documents.ts), so what is drawn here is a
// preview of the arithmetic, never the authority.
export interface SalesLine {
  name: string;
  quantity: number;
  unitPrice: number;
  amount: number;
  // The catalogue entry the line was picked from, and its HS code for
  // customs; both optional, and the fields above stay editable after a pick.
  productId?: string;
  hsCode?: string;
  cartons?: number;
  grossWeight?: number;
  netWeight?: number;
}

// A number the record may leave out: empty stays undefined.
const optionalNumber = (value: unknown): number | undefined => {
  if (value === null || value === undefined || value === '') return undefined;
  const number = Number(value);
  return Number.isFinite(number) ? number : undefined;
};

// The lines a record holds, as the server keeps them: a JSON array in
// `items`, each entry { name, quantity, unitPrice, amount }, and for a
// packing list or delivery note its cartons and weights.
function salesLinesOf(value: unknown): SalesLine[] {
  return arrayValues(value).map((entry): SalesLine => {
    const line = (entry && typeof entry === 'object' ? entry : {}) as Data;
    const quantity = Number(line.quantity);
    const unitPrice = Number(line.unitPrice);
    const amount = Number(line.amount);
    const cartons = optionalNumber(line.cartons);
    const grossWeight = optionalNumber(line.grossWeight);
    const netWeight = optionalNumber(line.netWeight);
    const productId = toText(line.productId);
    const hsCode = toText(line.hsCode);
    return {
      name: toText(line.name),
      quantity: Number.isFinite(quantity) ? quantity : 0,
      unitPrice: Number.isFinite(unitPrice) ? unitPrice : 0,
      amount: Number.isFinite(amount)
        ? amount
        : Number.isFinite(quantity) && Number.isFinite(unitPrice)
          ? quantity * unitPrice
          : 0,
      ...(productId ? { productId } : {}),
      ...(hsCode ? { hsCode } : {}),
      ...(cartons === undefined ? {} : { cartons }),
      ...(grossWeight === undefined ? {} : { grossWeight }),
      ...(netWeight === undefined ? {} : { netWeight }),
    };
  });
}

// One line being edited: numbers kept as typed text, so a field can be
// emptied while it is changed, and a key of its own, so removing a line
// keeps the others' inputs. A packing list or delivery note edits its
// cartons and weights too; other documents leave those empty.
interface DraftLine {
  key: number;
  productId: string;
  name: string;
  hsCode: string;
  quantity: string;
  unitPrice: string;
  cartons: string;
  grossWeight: string;
  netWeight: string;
}

const asText = (value: number | undefined): string =>
  value === undefined ? '' : String(value);

const draftOf = (lines: SalesLine[]): Omit<DraftLine, 'key'>[] =>
  lines.length
    ? lines.map((line) => ({
        productId: line.productId ?? '',
        name: line.name,
        hsCode: line.hsCode ?? '',
        quantity: String(line.quantity),
        unitPrice: String(line.unitPrice),
        cartons: asText(line.cartons),
        grossWeight: asText(line.grossWeight),
        netWeight: asText(line.netWeight),
      }))
    : [
        {
          productId: '',
          name: '',
          hsCode: '',
          quantity: '1',
          unitPrice: '',
          cartons: '',
          grossWeight: '',
          netWeight: '',
        },
      ];

const amountOf = (line: DraftLine): number => {
  const quantity = Number(line.quantity);
  const unitPrice = line.unitPrice.trim() ? Number(line.unitPrice) : 0;
  return Number.isFinite(quantity) && Number.isFinite(unitPrice)
    ? quantity * unitPrice
    : 0;
};

const figure = (value: unknown, fallback: number): number => {
  if (value === null || value === undefined) return fallback;
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
};

// The kinds whose lines price nothing: a packing list and a delivery note
// count cartons and weights, a certificate of origin states the customs code
// alone. Every other kind (a quotation, an invoice, a contract, an order, a
// receipt) prices its lines.
const UNPRICED_KINDS = ['packingList', 'deliveryNote', 'certificateOfOrigin'];
// The kinds whose lines carry cartons and weights.
const PACKED_KINDS = ['packingList', 'deliveryNote'];

// The lines and the amounts they add up to, read-only, with an editor for
// whoever may change the document: lines added, removed, and their quantity
// and price changed; saving sends the lines alone and the server settles the
// amounts, the subtotal, the discount, the tax and the total.
export function SalesDocumentItems({
  record,
  editable,
  onSave,
}: {
  record: CrmRecord;
  editable: boolean;
  onSave: (items: SalesLine[]) => Promise<void>;
}): ReactElement {
  const { text, language } = useCrmText();
  const currency = toText(record.currency) || 'CNY';
  const kind = toText(record.kind);
  // A packing list's or delivery note's lines have cartons and weights where
  // the others have their prices; a certificate of origin shows the HS code
  // alone. A receipt prices its lines as an invoice does.
  const packing = PACKED_KINDS.includes(kind);
  const priced = !UNPRICED_KINDS.includes(kind);
  const customs = kind === 'certificateOfOrigin';
  const lines = salesLinesOf(record.items);
  const subtotal = figure(
    record.subtotal,
    lines.reduce((sum, line) => sum + line.amount, 0),
  );
  const discount = figure(record.discountAmount, 0);
  const tax = figure(record.taxAmount, 0);
  const total = figure(record.total, subtotal - discount + tax);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<DraftLine[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  // The catalogue the lines' products are picked from, read once the editor
  // opens. A failed read leaves the picker empty: a line may still be typed.
  const products = useCrmQuery<ListData>('products?pageSize=100', editing);
  const productOptions = (products.data?.data ?? []).map((product) => ({
    value: toText(product.id),
    label: [toText(product.sku), toText(product.name)]
      .filter(Boolean)
      .join(' · '),
    name: toText(product.name),
    unitPrice: product.unitPrice,
    hsCode: toText(product.hsCode),
  }));
  // The next added line's key.
  const nextKey = useRef(1);
  const startEditing = (): void => {
    const rows = draftOf(lines).map((line, i) => ({ ...line, key: i }));
    nextKey.current = rows.length;
    setDraft(rows);
    setError('');
    setEditing(true);
  };
  const change = (index: number, values: Partial<DraftLine>): void => {
    setDraft((current) =>
      current.map((line, i) => (i === index ? { ...line, ...values } : line)),
    );
  };
  // Picking a product fills the line from it; every field stays editable.
  const pickProduct = (index: number, productId: string): void => {
    const product = productOptions.find(
      (option) => option.value === productId,
    );
    change(index, {
      productId,
      ...(product
        ? {
            name: product.name,
            hsCode: product.hsCode,
            // A document that prices nothing fills no price.
            ...(priced ? { unitPrice: toText(product.unitPrice) } : {}),
          }
        : {}),
    });
  };
  const save = async (): Promise<void> => {
    const rows = draft.map((line): SalesLine => {
      const row: SalesLine = {
        name: line.name.trim(),
        quantity: Number(line.quantity),
        unitPrice: line.unitPrice.trim() ? Number(line.unitPrice) : 0,
        amount: amountOf(line),
      };
      if (line.productId) row.productId = line.productId;
      if (line.hsCode.trim()) row.hsCode = line.hsCode.trim();
      if (packing) {
        if (line.cartons.trim()) row.cartons = Number(line.cartons);
        if (line.grossWeight.trim()) row.grossWeight = Number(line.grossWeight);
        if (line.netWeight.trim()) row.netWeight = Number(line.netWeight);
      }
      return row;
    });
    const invalid = rows.some((line) => {
      if (!line.name || !Number.isFinite(line.quantity) || line.quantity <= 0)
        return true;
      if (priced && (!Number.isFinite(line.unitPrice) || line.unitPrice < 0))
        return true;
      if (
        packing &&
        line.cartons !== undefined &&
        (!Number.isInteger(line.cartons) || line.cartons <= 0)
      )
        return true;
      return (
        packing &&
        [line.grossWeight, line.netWeight].some(
          (weight) =>
            weight !== undefined && (!Number.isFinite(weight) || weight < 0),
        )
      );
    });
    if (invalid) {
      setError(
        text(
          packing
            ? 'salesDocument.packingLineInvalid'
            : 'salesDocument.lineInvalid',
        ),
      );
      return;
    }
    setSaving(true);
    setError('');
    try {
      await onSave(rows);
      setEditing(false);
    } catch {
      setError(text('salesDocument.saveFailed'));
    } finally {
      setSaving(false);
    }
  };
  const amount = (value: number): string => money(value, currency, language);
  const totals = (
    <dl className='mt-3 grid grid-cols-[1fr_auto] items-baseline gap-x-6 gap-y-1 border-t pt-3 text-sm'>
      {(
        [
          ['fields.subtotal', subtotal],
          ['fields.discountAmount', discount],
          ['fields.taxAmount', tax],
        ] as const
      ).map(([label, value]) => (
        <div key={label} className='contents'>
          <dt className='text-muted-foreground'>{text(label)}</dt>
          <dd className='text-right tabular-nums'>{amount(value)}</dd>
        </div>
      ))}
      <div className='contents'>
        <dt className='font-medium'>{text('fields.total')}</dt>
        <dd className='text-right font-medium tabular-nums'>{amount(total)}</dd>
      </div>
    </dl>
  );
  return (
    <InfoGroup title={text('fields.items')}>
      {editing ? (
        <div className='space-y-2'>
          <Table>
            <TableHeader>
              <TableRow className='border-border hover:bg-transparent'>
                <TableHead className='min-w-40'>
                  {text('salesDocument.product')}
                </TableHead>
                <TableHead>{text('salesDocument.lineName')}</TableHead>
                {packing && (
                  <TableHead className='w-20'>
                    {text('fields.cartons')}
                  </TableHead>
                )}
                <TableHead className='w-24'>
                  {text('fields.quantity')}
                </TableHead>
                {packing ? (
                  <>
                    <TableHead className='w-28'>
                      {text('fields.grossWeight')}
                    </TableHead>
                    <TableHead className='w-28'>
                      {text('fields.netWeight')}
                    </TableHead>
                  </>
                ) : priced ? (
                  <>
                    <TableHead className='w-28'>
                      {text('fields.hsCode')}
                    </TableHead>
                    <TableHead className='w-28'>
                      {text('fields.unitPrice')}
                    </TableHead>
                    <TableHead className='w-28 text-right'>
                      {text('fields.amount')}
                    </TableHead>
                  </>
                ) : (
                  <TableHead className='w-28'>
                    {text('fields.hsCode')}
                  </TableHead>
                )}
                <TableHead className='w-10' />
              </TableRow>
            </TableHeader>
            <TableBody>
              {draft.map((line, index) => (
                <TableRow key={line.key} className='border-border'>
                  <TableCell className='min-w-40'>
                    <Choice
                      label={`${text('salesDocument.product')} ${index + 1}`}
                      value={line.productId}
                      disabled={saving}
                      onChange={(value) => pickProduct(index, value)}
                      choices={productOptions}
                      emptyLabel={toText(text('salesDocument.chooseProduct'))}
                    />
                  </TableCell>
                  <TableCell>
                    <Input
                      aria-label={`${text('salesDocument.lineName')} ${index + 1}`}
                      value={line.name}
                      disabled={saving}
                      onChange={(event) =>
                        change(index, { name: event.target.value })
                      }
                    />
                  </TableCell>
                  {packing && (
                    <TableCell>
                      <Input
                        aria-label={`${text('fields.cartons')} ${index + 1}`}
                        type='number'
                        min={1}
                        step={1}
                        value={line.cartons}
                        disabled={saving}
                        onChange={(event) =>
                          change(index, { cartons: event.target.value })
                        }
                      />
                    </TableCell>
                  )}
                  <TableCell>
                    <Input
                      aria-label={`${text('fields.quantity')} ${index + 1}`}
                      type='number'
                      min={0}
                      step='any'
                      value={line.quantity}
                      disabled={saving}
                      onChange={(event) =>
                        change(index, { quantity: event.target.value })
                      }
                    />
                  </TableCell>
                  {packing ? (
                    <>
                      <TableCell>
                        <Input
                          aria-label={`${text('fields.grossWeight')} ${index + 1}`}
                          type='number'
                          min={0}
                          step='any'
                          value={line.grossWeight}
                          disabled={saving}
                          onChange={(event) =>
                            change(index, { grossWeight: event.target.value })
                          }
                        />
                      </TableCell>
                      <TableCell>
                        <Input
                          aria-label={`${text('fields.netWeight')} ${index + 1}`}
                          type='number'
                          min={0}
                          step='any'
                          value={line.netWeight}
                          disabled={saving}
                          onChange={(event) =>
                            change(index, { netWeight: event.target.value })
                          }
                        />
                      </TableCell>
                    </>
                  ) : priced ? (
                    <>
                      <TableCell>
                        <Input
                          aria-label={`${text('fields.hsCode')} ${index + 1}`}
                          value={line.hsCode}
                          disabled={saving}
                          onChange={(event) =>
                            change(index, { hsCode: event.target.value })
                          }
                        />
                      </TableCell>
                      <TableCell>
                        <Input
                          aria-label={`${text('fields.unitPrice')} ${index + 1}`}
                          type='number'
                          min={0}
                          step='0.01'
                          value={line.unitPrice}
                          disabled={saving}
                          onChange={(event) =>
                            change(index, { unitPrice: event.target.value })
                          }
                        />
                      </TableCell>
                      <TableCell className='text-right tabular-nums'>
                        {amount(amountOf(line))}
                      </TableCell>
                    </>
                  ) : (
                    <TableCell
                      className='tabular-nums text-muted-foreground'
                      title={line.hsCode}
                    >
                      {line.hsCode || '—'}
                    </TableCell>
                  )}
                  <TableCell>
                    <Button
                      variant='ghost'
                      size='icon-sm'
                      aria-label={`${text('salesDocument.removeLine')} ${index + 1}`}
                      disabled={saving}
                      onClick={() =>
                        setDraft((current) =>
                          current.filter((_, i) => i !== index),
                        )
                      }
                    >
                      <Trash2 />
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <Button
            variant='outline'
            size='sm'
            disabled={saving}
            onClick={() =>
              setDraft((current) => [
                ...current,
                {
                  key: nextKey.current++,
                  productId: '',
                  name: '',
                  hsCode: '',
                  quantity: '1',
                  unitPrice: '',
                  cartons: '',
                  grossWeight: '',
                  netWeight: '',
                },
              ])
            }
          >
            <Plus />
            {text('salesDocument.addLine')}
          </Button>
          {error ? <p className='text-xs text-destructive'>{error}</p> : null}
          <div className='flex justify-end gap-2'>
            <Button
              variant='outline'
              size='sm'
              disabled={saving}
              onClick={() => setEditing(false)}
            >
              {text('cancel')}
            </Button>
            <Button
              variant='contrast'
              size='sm'
              disabled={saving}
              onClick={() => void save()}
            >
              {saving ? text('saving') : text('save')}
            </Button>
          </div>
        </div>
      ) : (
        <div className='space-y-2'>
          {lines.length ? (
            <Table>
              <TableHeader>
                <TableRow className='border-border hover:bg-transparent'>
                  <TableHead>{text('salesDocument.lineName')}</TableHead>
                  {packing && (
                    <TableHead className='w-20 text-right'>
                      {text('fields.cartons')}
                    </TableHead>
                  )}
                  <TableHead className='w-24 text-right'>
                    {text('fields.quantity')}
                  </TableHead>
                  {packing ? (
                    <>
                      <TableHead className='w-28 text-right'>
                        {text('fields.grossWeight')}
                      </TableHead>
                      <TableHead className='w-28 text-right'>
                        {text('fields.netWeight')}
                      </TableHead>
                    </>
                  ) : priced ? (
                    <>
                      <TableHead className='w-28 text-right'>
                        {text('fields.unitPrice')}
                      </TableHead>
                      <TableHead className='w-28 text-right'>
                        {text('fields.amount')}
                      </TableHead>
                    </>
                  ) : (
                    <TableHead className='w-28 text-right'>
                      {text('fields.hsCode')}
                    </TableHead>
                  )}
                </TableRow>
              </TableHeader>
              <TableBody>
                {lines.map((line, index) => (
                  // oxlint-disable-next-line react/no-array-index-key -- The lines are positional, with no id of their own.
                  <TableRow key={index} className='border-border'>
                    <TableCell className='max-w-64' title={line.name}>
                      <span className='block truncate'>{line.name}</span>
                      {/* The HS code picked with the product, for customs;
                          a certificate of origin gives it a column. */}
                      {!customs && line.hsCode ? (
                        <span className='block truncate text-xs text-muted-foreground'>
                          {line.hsCode}
                        </span>
                      ) : null}
                    </TableCell>
                    {packing && (
                      <TableCell className='text-right tabular-nums'>
                        {line.cartons ?? '—'}
                      </TableCell>
                    )}
                    <TableCell className='text-right tabular-nums'>
                      {line.quantity}
                    </TableCell>
                    {packing ? (
                      <>
                        <TableCell className='text-right tabular-nums'>
                          {line.grossWeight ?? '—'}
                        </TableCell>
                        <TableCell className='text-right tabular-nums'>
                          {line.netWeight ?? '—'}
                        </TableCell>
                      </>
                    ) : priced ? (
                      <>
                        <TableCell className='text-right tabular-nums'>
                          {amount(line.unitPrice)}
                        </TableCell>
                        <TableCell className='text-right tabular-nums'>
                          {amount(line.amount)}
                        </TableCell>
                      </>
                    ) : (
                      <TableCell className='text-right tabular-nums'>
                        {line.hsCode || '—'}
                      </TableCell>
                    )}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : (
            <p className='px-2 py-1.5 text-sm text-muted-foreground'>
              {text('salesDocument.noLines')}
            </p>
          )}
          {totals}
          {editable && (
            <div className='flex justify-end'>
              <Button variant='outline' size='sm' onClick={startEditing}>
                {text('salesDocument.editLines')}
              </Button>
            </div>
          )}
        </div>
      )}
    </InfoGroup>
  );
}

// The approval a sales document was submitted for, read from the approvals
// list filtered by the document: the latest one's state, and, while the
// document is still open and nothing waits, the button that submits it. The
// server makes the approval from the document (about its discount, else its
// payment terms), sends it to the approver the rule names and answers the
// waiting one to a repeat, so a double click never makes a second approval.
export function SalesDocumentApproval({
  document,
}: {
  document: CrmRecord;
}): ReactElement {
  const { text, language } = useCrmText();
  const api = useApiClient();
  const refresh = useRefresh();
  const { data: meta } = useMetadata();
  const id = toText(document.id);
  const query = useCrmQuery<CrmRecord[]>(
    `approvals?salesDocumentId=${encodeURIComponent(id)}&pageSize=100`,
  );
  // Newest first, as the list orders them; the waiting one is looked for
  // among all of them, not only the latest.
  const approvals = query.data ?? [];
  const latest = approvals[0];
  const pending = approvals.find(
    (approval) => toText(approval.status) === 'pending',
  );
  // Settled by an approval: nothing left to submit.
  const settled = ['accepted', 'rejected', 'expired'].includes(
    toText(document.status),
  );
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<unknown>();
  const submit = async (): Promise<void> => {
    setSubmitting(true);
    setError(undefined);
    try {
      await api.request({
        path: `salesDocuments/${encodeURIComponent(id)}/submitApproval`,
        method: 'POST',
        // The operation key lets a retry of this submission answer from
        // its receipt instead of running twice: the browser's clock and a
        // UUID, the form the server reads.
        headers: { 'Idempotency-Key': `${Date.now()}.${createUuid()}` },
      });
      // The document's status and its approval list are read again.
      await refresh();
    } catch (cause) {
      setError(cause);
    } finally {
      setSubmitting(false);
    }
  };
  const time = (value: unknown): string =>
    localDate(value, language, meta?.settings.timeZone ?? DEFAULT_TIME_ZONE);
  const approverName = (approverId: unknown): string =>
    meta?.users.find((user) => user.id === toText(approverId))?.name ?? '—';
  return (
    <InfoGroup title={text('salesDocument.approval')}>
      <ErrorNotice error={query.error} />
      {query.isPending ? (
        <p className='px-2 py-1.5 text-sm text-muted-foreground'>
          {text('loading')}
        </p>
      ) : latest ? (
        <div className='space-y-2 px-2 py-1.5 text-sm'>
          <div className='flex flex-wrap items-center gap-2'>
            <Status value={latest.status} />
            <KindTag value={latest.topic} />
            {pending ? (
              <span className='text-muted-foreground'>
                {text('awaitingApproval')}
              </span>
            ) : null}
          </div>
          {/* The approval itself, opening on its page. */}
          <RecordLink
            entity='approvals'
            lines='all'
            record={{
              id: toText(latest.id),
              name: toText(latest.name) || toText(text('entities.approvals')),
            }}
          />
          <dl className='grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1'>
            <dt className='text-muted-foreground'>
              {text('fields.approverId')}
            </dt>
            <dd>{approverName(latest.approverId)}</dd>
            {latest.submittedAt ? (
              <>
                <dt className='text-muted-foreground'>
                  {text('fields.submittedAt')}
                </dt>
                <dd className='tabular-nums'>{time(latest.submittedAt)}</dd>
              </>
            ) : null}
            {latest.decidedAt ? (
              <>
                <dt className='text-muted-foreground'>
                  {text('fields.decidedAt')}
                </dt>
                <dd className='tabular-nums'>{time(latest.decidedAt)}</dd>
              </>
            ) : null}
          </dl>
        </div>
      ) : !query.error ? (
        <p className='px-2 py-1.5 text-sm text-muted-foreground'>
          {text('salesDocument.noApproval')}
        </p>
      ) : null}
      {error ? (
        <div className='px-2 pt-1'>
          <ErrorNotice error={error} />
        </div>
      ) : null}
      {/* Nothing to submit while one waits, nor once the document is
          settled; the waiting approval above says where it stands. */}
      {!settled && !pending ? (
        <div className='flex justify-end px-2 pt-2'>
          <Button
            variant='contrast'
            size='sm'
            disabled={submitting || query.isPending}
            onClick={() => void submit()}
          >
            <Send />
            {submitting ? text('saving') : text('submit')}
          </Button>
        </div>
      ) : null}
    </InfoGroup>
  );
}

// Which kinds a document converts to, as the server allows it: a quotation
// becomes an order, a proforma or a commercial invoice; a proforma an order
// or a commercial invoice; an order a delivery note, a commercial invoice or
// a packing list; a commercial invoice a packing list; a delivery note a
// commercial invoice. Any other kind converts to nothing.
const CONVERTIBLE_KINDS: Readonly<Record<string, readonly string[]>> = {
  quotation: ['salesOrder', 'proformaInvoice', 'commercialInvoice'],
  proformaInvoice: ['salesOrder', 'commercialInvoice'],
  salesOrder: ['deliveryNote', 'commercialInvoice', 'packingList'],
  commercialInvoice: ['packingList'],
  deliveryNote: ['commercialInvoice'],
};

// The documents this one may become, each made by the server from it
// (POST salesDocuments/:id/convert): the chosen kind, then the new document
// opened -- in the drawer when the page has one, else on its page. The
// request carries an operation key, so a retry answers from its receipt
// instead of making a second document.
export function SalesDocumentConvert({
  document,
}: {
  document: CrmRecord;
}): ReactElement | null {
  const { text } = useCrmText();
  const api = useApiClient();
  const refresh = useRefresh();
  const navigate = useNavigate();
  const drawer = useRecordDrawer();
  const toaster = useToaster();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  const id = toText(document.id);
  const targets = CONVERTIBLE_KINDS[toText(document.kind)] ?? [];
  // Nothing this kind may become: no conversion offered.
  if (!targets.length) return null;
  const convert = async (kind: string): Promise<void> => {
    setBusy(true);
    setError(undefined);
    try {
      const made = await api.request<{ data: CrmRecord }>({
        path: `salesDocuments/${encodeURIComponent(id)}/convert`,
        method: 'POST',
        // The browser's clock and a UUID, the form the server reads.
        headers: { 'Idempotency-Key': `${Date.now()}.${createUuid()}` },
        json: { kind },
      });
      // The document and the lists around it are read again, and the
      // document made from it opened.
      await refresh();
      toaster.show({
        type: 'success',
        title: text('salesDocument.converted', {
          kind: text(`options.${kind}`),
        }),
      });
      const madeId = toText(made?.data?.id);
      if (!madeId) return;
      if (drawer) drawer.open('salesDocuments', madeId);
      else void navigate(`/salesDocuments/${madeId}`);
    } catch (cause) {
      // A refusal the server words reads as it says; anything else (the
      // network) as the conversion's own failure.
      setError(
        cause instanceof ApiClientError
          ? cause
          : new CrmClientError('salesDocumentConvertFailed'),
      );
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className='flex min-w-0 flex-col items-start gap-2'>
      <DropdownMenu>
        <DropdownMenuTrigger
          className={buttonVariants({ size: 'sm', variant: 'outline' })}
          disabled={busy}
        >
          <ArrowRightLeft />
          {text('salesDocument.convert')}
          <ChevronDown />
        </DropdownMenuTrigger>
        <DropdownMenuContent align='end' className='w-max'>
          <DropdownMenuGroup>
            <DropdownMenuLabel>
              {text('salesDocument.convertTo')}
            </DropdownMenuLabel>
            {targets.map((kind) => (
              <DropdownMenuItem
                key={kind}
                disabled={busy}
                onClick={() => void convert(kind)}
              >
                {text(`options.${kind}`)}
              </DropdownMenuItem>
            ))}
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>
      <ErrorNotice error={error} />
    </div>
  );
}


// One line a shortage refusal names: the product, what the document's lines
// need of it and what the catalogue has.
interface StockShortage {
  product: string;
  needed: number;
  available: number;
}

// The shortages a refused shipment reports, from the server's metadata
// (POST salesDocuments/:id/ship answers 400 with field `items`): the product,
// what is needed and what is available for each line it cannot cover. The
// list may arrive as `products` (or `items`, `shortages`, `stock`), an entry
// naming its product `name`/`productName`/`product`, its need
// `required`/`needed` and its stock `available`; one flat metadata naming a
// single product is read too. Anything else is no shortage, and the caller
// words the error as usual.
function stockShortages(error: unknown): StockShortage[] {
  if (!(error instanceof ApiClientError)) return [];
  const body = error.payload as
    | { error?: { metadata?: Record<string, unknown> } }
    | undefined;
  const metadata = body?.error?.metadata;
  if (!metadata) return [];
  const list = [
    metadata.products,
    metadata.items,
    metadata.shortages,
    metadata.stock,
  ].find(Array.isArray) as unknown[] | undefined;
  const entries =
    list ??
    (['product', 'productName', 'name', 'required', 'needed', 'available'].some(
      (key) => metadata[key] !== undefined,
    )
      ? [metadata]
      : []);
  const number = (value: unknown): number | undefined => {
    if (value === null || value === undefined || value === '') return undefined;
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : undefined;
  };
  const shortages: StockShortage[] = [];
  for (const entry of entries) {
    if (!entry || typeof entry !== 'object') continue;
    const line = entry as Record<string, unknown>;
    const product = toText(
      line.name ??
        line.productName ??
        line.product ??
        line.sku ??
        line.productId,
    );
    const needed = number(
      line.required ?? line.needed ?? line.requiredQuantity ?? line.quantity,
    );
    const available = number(
      line.available ?? line.stock ?? line.availableQuantity,
    );
    if (!product && needed === undefined && available === undefined) continue;
    shortages.push({
      product: product || '?',
      needed: needed ?? 0,
      available: available ?? 0,
    });
  }
  return shortages;
}

// Why a shipment was refused: a shortage lists each product with what the
// lines need and what the catalogue has; anything else is worded by its code
// as every error is.
function ShipError({ error }: { error: unknown }): ReactElement {
  const { text } = useCrmText();
  const shortages = stockShortages(error);
  if (!shortages.length) return <ErrorNotice error={error} />;
  return (
    <Alert variant='destructive' role='alert'>
      <AlertDescription>
        <p>{text('salesDocument.insufficientStock')}</p>
        <ul className='mt-1 list-disc space-y-0.5 pl-5'>
          {shortages.map((shortage) => (
            <li
              key={`${shortage.product}-${String(shortage.needed)}-${String(shortage.available)}`}
            >
              {text('salesDocument.shortageLine', {
                product: shortage.product,
                needed: shortage.needed,
                available: shortage.available,
              })}
            </li>
          ))}
        </ul>
      </AlertDescription>
    </Alert>
  );
}

// A delivery note's shipment: shipping takes its lines' quantities out of the
// products' stock once (POST salesDocuments/:id/ship), and the server keeps
// when in `stockMovedAt`. Before that, whoever may change the note is offered
// the button, confirmed in an alert that says what will be deducted and that
// it cannot be undone; afterwards only the time is shown. Another kind of
// document ships nothing and shows nothing.
export function SalesDocumentShipment({
  document,
  editable,
}: {
  document: CrmRecord;
  editable: boolean;
}): ReactElement | null {
  const { text, language } = useCrmText();
  const api = useApiClient();
  const refresh = useRefresh();
  const toaster = useToaster();
  const { data: meta } = useMetadata();
  const id = toText(document.id);
  const kind = toText(document.kind);
  const shippedAt = toText(document.stockMovedAt);
  const [confirming, setConfirming] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<unknown>();
  // Only a delivery note ships; a shipped one shows when, whatever it is.
  if (kind !== 'deliveryNote' && !shippedAt) return null;
  const ship = async (): Promise<void> => {
    setSending(true);
    setError(undefined);
    try {
      await api.request({
        path: `salesDocuments/${encodeURIComponent(id)}/ship`,
        method: 'POST',
        // The operation key lets a retry answer from its receipt instead
        // of deducting twice: the clock and a UUID, the form the server
        // reads.
        headers: { 'Idempotency-Key': `${Date.now()}.${createUuid()}` },
      });
      // The document is read again: its shipped time, and the lists around
      // it (the catalogue's stock).
      await refresh();
      setConfirming(false);
      toaster.show({
        type: 'success',
        title: text('salesDocument.shipped'),
      });
    } catch (cause) {
      setError(cause);
    } finally {
      setSending(false);
    }
  };
  return (
    <InfoGroup title={text('salesDocument.shipment')}>
      {shippedAt ? (
        <InfoRow field='stockMovedAt' label={text('fields.stockMovedAt')}>
          <div className='px-2 py-1.5 text-sm tabular-nums'>
            {localDate(
              shippedAt,
              language,
              meta?.settings.timeZone ?? DEFAULT_TIME_ZONE,
            )}
          </div>
        </InfoRow>
      ) : null}
      {kind === 'deliveryNote' && !shippedAt && editable ? (
        <div className='flex justify-end px-2 pt-2'>
          <Button
            variant='contrast'
            size='sm'
            onClick={() => {
              setError(undefined);
              setConfirming(true);
            }}
          >
            <Truck />
            {text('salesDocument.ship')}
          </Button>
        </div>
      ) : null}
      <AlertDialog
        open={confirming}
        onOpenChange={(next) => {
          if (!sending) setConfirming(next);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {text('salesDocument.shipTitle')}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {text('salesDocument.shipDescription')}
            </AlertDialogDescription>
          </AlertDialogHeader>
          {error ? <ShipError error={error} /> : null}
          <AlertDialogFooter>
            <AlertDialogCancel aria-disabled={sending}>
              {text('cancel')}
            </AlertDialogCancel>
            <AlertDialogAction
              variant='contrast'
              disabled={sending}
              onClick={() => void ship()}
            >
              {sending ? text('saving') : text('salesDocument.ship')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </InfoGroup>
  );
}
