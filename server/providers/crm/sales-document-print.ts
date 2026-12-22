import type { Row } from '@nocobase/db';
import { toText, type DocumentProfile } from './schema.js';
import { dayIn } from './zone-time.js';
import { roundMoney } from './money.js';
import {
  isPrintLocale,
  printLabels,
  type PrintLabels,
  type PrintLocale,
} from '../../locales/crm-print/index.js';

export {
  PRINT_LOCALES,
  type PrintLocale,
} from '../../locales/crm-print/index.js';

// The printable page of a sales document (a quotation, a proforma invoice,
// a commercial invoice, a packing list, a sales contract, a sales order, a
// delivery note, a certificate of origin or a receipt):
// one complete HTML document with its print CSS inlined (A4), so a browser
// prints it or saves it as PDF without a script, a style sheet or an image
// of its own. Every value that comes from a record is escaped, and the
// page's policy allows nothing but its own styles.

export interface SalesDocumentPrintInput {
  // The document as the reader may read it (CrmService.get).
  document: Row;
  // The names of the records it refers to, within the reader's access
  // (titles.ts): one they may not read is simply absent.
  names: Record<string, string>;
  // The labels' language.
  locale: PrintLocale;
  // The business time zone the document's date is shown in.
  timeZone: string;
  // The currency the saved exchange rate is in (the settings' base one).
  baseCurrency?: string;
  // The seller's and its bank's details (the settings' documentProfile).
  documentProfile?: DocumentProfile;
}

// The labels' language: the one asked for (`?lang`), else the
// application's when the page has labels for it, else English for another
// language, and zh-CN when nothing is known.
export function printLocale(
  requested?: unknown,
  appLocale?: unknown,
): PrintLocale {
  const asked = typeof requested === 'string' ? requested.trim() : '';
  if (isPrintLocale(asked)) return asked;
  const app = typeof appLocale === 'string' ? appLocale.trim() : '';
  if (isPrintLocale(app)) return app;
  if (app.toLowerCase().startsWith('zh')) return 'zh-CN';
  return app ? 'en-US' : 'zh-CN';
}

// The word drawn across a document that no longer stands as issued: a
// rejected or expired one. A draft, sent or accepted document has none.
export function documentWatermark(document: Row, l: PrintLabels): string {
  const status = toText(document.status);
  if (status === 'rejected') return l.rejected;
  if (status === 'expired') return l.expired;
  return '';
}

// A document's kind as its page titles it, in the labels' language.
export function salesDocumentTitle(kind: string, l: PrintLabels): string {
  switch (kind) {
    case 'quotation':
      return l.quotation;
    case 'proformaInvoice':
      return l.proformaInvoice;
    case 'commercialInvoice':
      return l.commercialInvoice;
    case 'packingList':
      return l.packingList;
    case 'salesContract':
      return l.salesContract;
    case 'salesOrder':
      return l.salesOrder;
    case 'deliveryNote':
      return l.deliveryNote;
    case 'certificateOfOrigin':
      return l.certificateOfOrigin;
    case 'receipt':
      return l.receipt;
    default:
      return kind || l.document;
  }
}

// Each kind's English name, as an approval's description says it and a
// downloaded file is named after it (sales-document-pdf.ts). The page's
// title is the localized one (salesDocumentTitle).
export const salesDocumentKindNames: Record<string, string> = {
  quotation: 'Quotation',
  proformaInvoice: 'Proforma invoice',
  commercialInvoice: 'Commercial invoice',
  packingList: 'Packing list',
  salesContract: 'Sales contract',
  salesOrder: 'Sales order',
  deliveryNote: 'Delivery note',
  certificateOfOrigin: 'Certificate of origin',
  receipt: 'Receipt',
};

// The kinds that are not priced: their lines may leave the price out, and
// their page hides the money's columns and totals. Every other kind prices
// its lines, the receipt too (its total is what was received).
const unpricedKinds = new Set([
  'packingList',
  'deliveryNote',
  'certificateOfOrigin',
]);
export function isPricedDocument(kind: string): boolean {
  return !unpricedKinds.has(kind);
}

// Whether a kind's lines carry the goods' cartons and weights (with their
// totals in the page's foot): what ships, listed as packed.
export function hasPackingColumns(kind: string): boolean {
  return kind === 'packingList' || kind === 'deliveryNote';
}

// Whether a kind's lines show the customs code instead of a price: the
// certificate of origin identifies the goods.
export function hasOriginColumns(kind: string): boolean {
  return kind === 'certificateOfOrigin';
}

// Whether a kind's page shows the bank it is paid through: the documents
// asking for payment (the invoices, the contract, the order and the
// receipt).
export function showsBankDetails(kind: string): boolean {
  return [
    'proformaInvoice',
    'commercialInvoice',
    'salesContract',
    'salesOrder',
    'receipt',
  ].includes(kind);
}

// Whether it shows the shipment: what ships (a packing list, a delivery
// note, a certificate of origin), what is invoiced as shipped (a
// commercial invoice) and the order the goods are shipped under.
export function showsShippingDetails(kind: string): boolean {
  return [
    'packingList',
    'commercialInvoice',
    'deliveryNote',
    'certificateOfOrigin',
    'salesOrder',
  ].includes(kind);
}

// Text from a record, never as markup: the five characters that can end a
// value's context or open a tag are entities.
export function escapeHtml(value: unknown): string {
  return toText(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export const number = (value: unknown): number => {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
};

export const decimal = (
  value: unknown,
  locale: PrintLocale,
  options: Intl.NumberFormatOptions,
): string => new Intl.NumberFormat(locale, options).format(number(value));

export const quantity = (value: unknown, locale: PrintLocale): string =>
  decimal(value, locale, { maximumFractionDigits: 4 });

// A packing list's or delivery note's figures: cartons as a whole number,
// and a weight in kilograms with up to three decimals. A value the line
// left out is blank.
export const whole = (value: unknown, locale: PrintLocale): string =>
  value === undefined || value === null
    ? ''
    : decimal(value, locale, { maximumFractionDigits: 0 });

export const weight = (value: unknown, locale: PrintLocale): string =>
  value === undefined || value === null
    ? ''
    : decimal(value, locale, { maximumFractionDigits: 3 });

// An amount with its currency, as plain text: the PDF's copy, which
// pdfmake draws itself, and the HTML's once escaped. Read through the same
// rounding as the totals it was saved with, so a value stored before that
// rule prints as its cents.
export const moneyText = (
  value: unknown,
  currency: string,
  locale: PrintLocale,
): string =>
  `${toText(currency)} ${decimal(roundMoney(number(value)), locale, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`.trim();

const money = (value: unknown, currency: string, locale: PrintLocale): string =>
  escapeHtml(moneyText(value, currency, locale));

// An instant as the business day it falls on.
export function dayOf(value: unknown, timeZone: string): string {
  const text = toText(value);
  if (!text) return '';
  const at = new Date(text);
  return Number.isNaN(at.getTime()) ? text.slice(0, 10) : dayIn(at, timeZone);
}

// A date kept as a calendar date: its own day, never shifted by a time
// zone the record did not mean.
export function calendarDay(value: unknown): string {
  const text = toText(value);
  if (!text) return '';
  return /^\d{4}-\d{2}-\d{2}/.test(text) ? text.slice(0, 10) : text;
}

export function linesOf(document: Row): Row[] {
  const items = document.items;
  if (!Array.isArray(items)) return [];
  return items.filter(
    (item): item is Row =>
      !!item && typeof item === 'object' && !Array.isArray(item),
  );
}

export function renderSalesDocument(input: SalesDocumentPrintInput): string {
  const { document, names, locale, timeZone } = input;
  const l = printLabels[locale];
  const watermark = documentWatermark(document, l);
  const watermarkClass =
    toText(document.status) === 'expired' ? 'watermark expired' : 'watermark';
  const currency = toText(document.currency);
  const kind = toText(document.kind);
  // A packing list or a delivery note shows the goods' cartons, counts and
  // weights with their totals; a certificate of origin shows the customs
  // codes and its country. None of them prices its lines: every other
  // kind, the commercial invoice too, does.
  const packing = hasPackingColumns(kind);
  const origin = hasOriginColumns(kind);
  const title = salesDocumentTitle(kind, l);
  const numberText = toText(document.number) || toText(document.name);
  const lines = linesOf(document);
  const nameOf = (id: unknown): string => names[toText(id)] ?? '';
  const profile = input.documentProfile;
  const filled = (value: unknown): string => toText(value).trim();

  // The seller's letterhead at the top of the page: each line only when the
  // profile has it, the block only when a line does.
  const seller = [
    filled(profile?.companyName)
      ? `<div class="seller-name">${escapeHtml(profile?.companyName)}</div>`
      : '',
    filled(profile?.companyAddress)
      ? `<div class="seller-address">${escapeHtml(profile?.companyAddress)}</div>`
      : '',
    filled(profile?.companyPhone)
      ? `<div>${escapeHtml(l.phone)}: ${escapeHtml(profile?.companyPhone)}</div>`
      : '',
    filled(profile?.companyEmail)
      ? `<div>${escapeHtml(l.email)}: ${escapeHtml(profile?.companyEmail)}</div>`
      : '',
  ].filter(Boolean);

  const party = (label: string, id: unknown): string => {
    if (!toText(id)) return '';
    const name = nameOf(id);
    return `<dt>${escapeHtml(label)}</dt><dd>${
      name ? escapeHtml(name) : '&mdash;'
    }</dd>`;
  };

  const lineRows = lines.length
    ? lines
        .map((line, index) =>
          packing
            ? `<tr>
        <td class="index">${index + 1}</td>
        <td>${escapeHtml(line.name)}</td>
        <td class="num">${whole(line.cartons, locale)}</td>
        <td class="num">${quantity(line.quantity, locale)}</td>
        <td class="num">${weight(line.grossWeight, locale)}</td>
        <td class="num">${weight(line.netWeight, locale)}</td>
      </tr>`
            : origin
              ? `<tr>
        <td class="index">${index + 1}</td>
        <td>${escapeHtml(line.name)}</td>
        <td class="num">${quantity(line.quantity, locale)}</td>
        <td>${escapeHtml(toText(line.hsCode))}</td>
      </tr>`
              : `<tr>
        <td class="index">${index + 1}</td>
        <td>${escapeHtml(line.name)}</td>
        <td class="num">${quantity(line.quantity, locale)}</td>
        <td class="num">${money(line.unitPrice, currency, locale)}</td>
        <td class="num">${money(line.amount, currency, locale)}</td>
      </tr>`,
        )
        .join('\n')
    : `<tr><td class="empty" colspan="${packing ? 6 : origin ? 4 : 5}">${escapeHtml(l.noItems)}</td></tr>`;

  // The table's columns: a packing list or a delivery note shows the
  // goods' cartons, count and weights, a certificate of origin the count and
  // customs code, every other document what each line is priced at.
  const lineHead = packing
    ? `<tr>
        <th class="index">${escapeHtml(l.sequence)}</th>
        <th>${escapeHtml(l.packingItem)}</th>
        <th class="num">${escapeHtml(l.cartons)}</th>
        <th class="num">${escapeHtml(l.quantity)}</th>
        <th class="num">${escapeHtml(l.grossWeight)}</th>
        <th class="num">${escapeHtml(l.netWeight)}</th>
      </tr>`
    : origin
      ? `<tr>
        <th class="index">${escapeHtml(l.sequence)}</th>
        <th>${escapeHtml(l.item)}</th>
        <th class="num">${escapeHtml(l.quantity)}</th>
        <th>${escapeHtml(l.hsCode)}</th>
      </tr>`
      : `<tr>
        <th class="index">#</th>
        <th>${escapeHtml(l.item)}</th>
        <th class="num">${escapeHtml(l.quantity)}</th>
        <th class="num">${escapeHtml(l.unitPrice)}</th>
        <th class="num">${escapeHtml(l.amount)}</th>
      </tr>`;

  const totalRow = (label: string, value: unknown, className = ''): string =>
    `<div class="total-row${className ? ` ${className}` : ''}"><span>${escapeHtml(
      label,
    )}</span><span class="num">${money(value, currency, locale)}</span></div>`;

  // A packing list's or delivery note's foot: the cartons, the goods'
  // count and the two weights, each summed over the lines, instead of the
  // money's totals; a certificate of origin sums its count.
  const textRow = (label: string, value: string): string =>
    `<div class="total-row"><span>${escapeHtml(
      label,
    )}</span><span class="num">${escapeHtml(value)}</span></div>`;
  const summed = (key: 'cartons' | 'quantity' | 'grossWeight' | 'netWeight') =>
    lines.reduce((sum, line) => sum + number(line[key]), 0);
  const packingTotals = `<div class="totals summary">
    ${textRow(l.totalCartons, whole(summed('cartons'), locale))}
    ${textRow(l.totalQuantity, quantity(summed('quantity'), locale))}
    ${textRow(l.totalGrossWeight, `${weight(summed('grossWeight'), locale)} kg`)}
    ${textRow(l.totalNetWeight, `${weight(summed('netWeight'), locale)} kg`)}
  </div>`;
  const originTotals = `<div class="totals summary">
    ${textRow(l.totalQuantity, quantity(summed('quantity'), locale))}
  </div>`;

  const rate = document.exchangeRate;
  const rateText =
    rate === null || rate === undefined || !Number.isFinite(Number(rate))
      ? ''
      : decimal(rate, locale, { maximumFractionDigits: 6 });
  const exchange = rateText
    ? `<p class="exchange">${escapeHtml(l.exchangeRate)}: 1 ${escapeHtml(
        currency,
      )} = ${rateText}${
        input.baseCurrency ? ` ${escapeHtml(input.baseCurrency)}` : ''
      }</p>`
    : '';
  // The money's foot, or for a receipt what was received.
  const moneyTotals = `<div class="totals">
    ${totalRow(l.subtotal, document.subtotal)}
    ${totalRow(l.discount, document.discountAmount)}
    ${totalRow(l.tax, document.taxAmount)}
    ${totalRow(
      kind === 'receipt' ? l.amountReceived : l.total,
      document.total,
      'grand',
    )}
  </div>
  ${exchange}`;
  const totals = packing ? packingTotals : origin ? originTotals : moneyTotals;

  const section = (label: string, value: unknown): string => {
    const text = toText(value);
    if (!text) return '';
    return `<section class="text-section">
      <h2>${escapeHtml(label)}</h2>
      <div class="text">${escapeHtml(text)}</div>
    </section>`;
  };

  // A block of labelled details (the bank's, the shipment's): a row only
  // when it has a value, the block only when a row does.
  const infoBlock = (label: string, rows: [string, unknown][]): string => {
    const body = rows
      .map(([name, value]) => {
        const text = filled(value);
        return text
          ? `<dt>${escapeHtml(name)}</dt><dd>${escapeHtml(text)}</dd>`
          : '';
      })
      .filter(Boolean);
    if (!body.length) return '';
    return `<section class="info-block">
    <h2>${escapeHtml(label)}</h2>
    <dl>
      ${body.join('\n      ')}
    </dl>
  </section>`;
  };
  const bank = showsBankDetails(kind)
    ? infoBlock(l.bankDetails, [
        [l.bankName, profile?.bankName],
        [l.bankAccountName, profile?.bankAccountName],
        [l.bankAccountNumber, profile?.bankAccountNumber],
        [l.bankSwift, profile?.bankSwift],
      ])
    : '';
  const shipping = showsShippingDetails(kind)
    ? infoBlock(l.shippingDetails, [
        [l.portOfLoading, document.portOfLoading],
        [l.portOfDestination, document.portOfDestination],
        [l.vessel, document.vessel],
        [l.blNumber, document.blNumber],
        [l.containerNo, document.containerNo],
        [l.shippingMarks, document.shippingMarks],
      ])
    : '';

  const validUntil = calendarDay(document.validUntil);
  const originCountry = origin ? filled(document.originCountry) : '';

  return `<!doctype html>
<html lang="${locale}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<title>${escapeHtml(title)} ${escapeHtml(numberText)}</title>
<style>
  @page { size: A4; margin: 14mm; }
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; }
  body {
    background: #fff;
    color: #111827;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto,
      "Helvetica Neue", Arial, "PingFang SC", "Hiragino Sans GB",
      "Microsoft YaHei", sans-serif;
    font-size: 12px;
    line-height: 1.5;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  .sheet { width: 182mm; margin: 0 auto; padding: 10mm 0; }
  .seller { margin-bottom: 5mm; }
  .seller-name { font-size: 16px; font-weight: 700; }
  .seller div + div { margin-top: 0.6mm; }
  .seller-address { white-space: pre-line; }
  header {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: 8mm;
    padding-bottom: 4mm;
    border-bottom: 1.5px solid #111827;
  }
  h1 { margin: 0; font-size: 22px; letter-spacing: 0.02em; }
  .number {
    margin-top: 2px;
    color: #374151;
    font-size: 13px;
    font-variant-numeric: tabular-nums;
  }
  dl.headline { margin: 0; text-align: right; }
  dl.headline div { display: grid; gap: 2px; }
  dl.headline div + div { margin-top: 2mm; }
  dl.headline dt {
    color: #6b7280;
    font-size: 10px;
    text-transform: uppercase;
    letter-spacing: 0.06em;
  }
  dl.headline dd {
    margin: 0;
    font-variant-numeric: tabular-nums;
  }
  .parties {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 6mm;
    margin: 6mm 0;
  }
  dl.party {
    display: grid;
    grid-template-columns: max-content 1fr;
    gap: 2px 4mm;
    margin: 0;
  }
  dl.party dt { color: #6b7280; }
  dl.party dd { margin: 0; font-weight: 500; overflow-wrap: anywhere; }
  table.lines { width: 100%; border-collapse: collapse; margin: 4mm 0; }
  table.lines th {
    padding: 2mm 2.5mm;
    border-bottom: 1px solid #111827;
    background: #f3f4f6;
    text-align: left;
    font-size: 11px;
    text-transform: uppercase;
    letter-spacing: 0.04em;
  }
  table.lines td {
    padding: 2mm 2.5mm;
    border-bottom: 1px solid #e5e7eb;
    vertical-align: top;
    overflow-wrap: anywhere;
  }
  table.lines .index { width: 8mm; color: #6b7280; }
  table.lines .num {
    text-align: right;
    white-space: nowrap;
    font-variant-numeric: tabular-nums;
  }
  table.lines .empty { color: #6b7280; text-align: center; }
  .totals { width: 70mm; margin-left: auto; }
  .totals.summary {
    border-top: 1.5px solid #111827;
    padding-top: 2mm;
  }
  .total-row {
    display: flex;
    justify-content: space-between;
    gap: 4mm;
    padding: 1.2mm 0;
  }
  .total-row .num {
    white-space: nowrap;
    font-variant-numeric: tabular-nums;
  }
  .total-row.grand {
    margin-top: 1mm;
    padding-top: 2mm;
    border-top: 1.5px solid #111827;
    font-size: 14px;
    font-weight: 700;
  }
  .exchange { margin: 3mm 0 0; color: #6b7280; text-align: right; }
  .text-section { margin-top: 6mm; }
  .text-section h2 {
    margin: 0 0 1mm;
    color: #374151;
    font-size: 12px;
    text-transform: uppercase;
    letter-spacing: 0.05em;
  }
  .text-section .text { white-space: pre-wrap; overflow-wrap: anywhere; }
  .info-block { margin-top: 6mm; }
  .info-block h2 {
    margin: 0 0 1.5mm;
    color: #374151;
    font-size: 12px;
    text-transform: uppercase;
    letter-spacing: 0.05em;
  }
  .info-block dl {
    display: grid;
    grid-template-columns: max-content 1fr;
    gap: 1mm 4mm;
    margin: 0;
  }
  .info-block dt { color: #6b7280; }
  .info-block dd {
    margin: 0;
    overflow-wrap: anywhere;
    white-space: pre-line;
  }
  .watermark {
    position: fixed;
    inset: 0;
    z-index: 10;
    display: flex;
    align-items: center;
    justify-content: center;
    transform: rotate(-30deg);
    color: rgba(220, 38, 38, 0.1);
    font-size: 110px;
    font-weight: 700;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    pointer-events: none;
    user-select: none;
  }
  .watermark.expired { color: rgba(107, 114, 128, 0.14); }
  @media screen {
    body { background: #e5e7eb; padding: 6mm 0; }
    .sheet {
      background: #fff;
      padding: 12mm;
      box-shadow: 0 1px 6px rgba(0, 0, 0, 0.18);
    }
  }
  @media print {
    .sheet { width: auto; padding: 0; }
  }
</style>
</head>
<body>
<main class="sheet">
  ${
    seller.length
      ? `<div class="seller">
    ${seller.join('\n    ')}
  </div>`
      : ''
  }
  <header>
    <div>
      <h1>${escapeHtml(title)}</h1>
      <div class="number">${escapeHtml(numberText)}</div>
    </div>
    <dl class="headline">
      <div>
        <dt>${escapeHtml(l.date)}</dt>
        <dd>${escapeHtml(dayOf(document.createdAt, timeZone))}</dd>
      </div>
      ${
        validUntil
          ? `<div>
        <dt>${escapeHtml(l.validUntil)}</dt>
        <dd>${escapeHtml(validUntil)}</dd>
      </div>`
          : ''
      }
      ${
        originCountry
          ? `<div>
        <dt>${escapeHtml(l.originCountry)}</dt>
        <dd>${escapeHtml(originCountry)}</dd>
      </div>`
          : ''
      }
    </dl>
  </header>
  <div class="parties">
    <dl class="party">
      ${party(l.customer, document.companyId)}
      ${party(l.contact, document.contactId)}
    </dl>
    <dl class="party">
      ${party(l.opportunity, document.opportunityId)}
      <dt>${escapeHtml(l.number)}</dt>
      <dd>${escapeHtml(numberText)}</dd>
    </dl>
  </div>
  ${shipping}
  <table class="lines">
    <thead>
      ${lineHead}
    </thead>
    <tbody>
      ${lineRows}
    </tbody>
  </table>
  ${totals}
  ${bank}
  ${section(l.notes, document.notes)}
  ${section(l.terms, document.terms)}
</main>
  ${
    watermark
      ? `<div class="${watermarkClass}" aria-hidden="true">${escapeHtml(watermark)}</div>`
      : ''
  }
</body>
</html>
`;
}
