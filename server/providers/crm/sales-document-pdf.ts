import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Row } from '@nocobase/db';
import pdfmake from 'pdfmake';
import type {
  Column,
  Content,
  CustomTableLayout,
  TableCell,
  TDocumentDefinitions,
} from 'pdfmake/interfaces';
import { toText, type DocumentProfile } from './schema.js';
import {
  calendarDay,
  dayOf,
  decimal,
  documentWatermark,
  hasOriginColumns,
  hasPackingColumns,
  linesOf,
  moneyText,
  number,
  quantity,
  salesDocumentKindNames,
  salesDocumentTitle,
  showsBankDetails,
  showsShippingDetails,
  weight,
  whole,
  type PrintLocale,
} from './sales-document-print.js';
import { printLabels } from '../../locales/crm-print/index.js';

// The PDF of a sales document (a quotation, a proforma invoice, a
// commercial invoice, a packing list, a sales contract, a sales order, a
// delivery note, a certificate of origin or a receipt): the same document
// the printable HTML page shows
// (sales-document-print.ts), laid out by pdfmake on the server with a CJK
// font embedded. Every value from a record is given to pdfmake as plain
// text, never as markup, so nothing a record holds can become a style or a
// link.
//
// The fonts are the ones shipped in server/assets/fonts (Noto Sans SC, and
// Noto Sans KR for Korean, SIL Open Font License, see the README beside
// them), copied into dist/ by the build
// (scripts/utils/copy-server-assets.mjs). CRM_PDF_FONT names another font
// file to use instead, for a deployment that wants its own.

export interface SalesDocumentPdfInput {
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

// The font families the styles name. pdfmake wants all four variants of a
// family even when two files serve them. Noto Sans SC covers the Latin and
// CJK of every language the documents are printed in except Korean, whose
// Hangul it does not have; Noto Sans KR covers Korean. Two families rather
// than one re-registered per document, so a Korean and another PDF rendering
// at the same time cannot swap each other's font.
export const PDF_FONT_FAMILY = 'CrmCjk';
export const PDF_FONT_FAMILY_KOREAN = 'CrmCjkKorean';

// The family a document in this language names.
export function pdfFontFamily(locale: string | undefined): string {
  return typeof locale === 'string' && locale.toLowerCase().startsWith('ko')
    ? PDF_FONT_FAMILY_KOREAN
    : PDF_FONT_FAMILY;
}

// The fonts that travel with the server: server/assets/fonts in the source
// tree, dist/server/assets/fonts in a build (the compiled file sits three
// levels below the server directory in both). Regular and SemiBold are one
// family, so bold text is a real weight rather than the regular one again.
export const BUILTIN_PDF_FONT = fileURLToPath(
  new URL('../../assets/fonts/NotoSansSC-Regular.ttf', import.meta.url),
);
export const BUILTIN_PDF_FONT_BOLD = fileURLToPath(
  new URL('../../assets/fonts/NotoSansSC-SemiBold.ttf', import.meta.url),
);
export const BUILTIN_PDF_FONT_KOREAN = fileURLToPath(
  new URL('../../assets/fonts/NotoSansKR-Regular.ttf', import.meta.url),
);
export const BUILTIN_PDF_FONT_KOREAN_BOLD = fileURLToPath(
  new URL('../../assets/fonts/NotoSansKR-SemiBold.ttf', import.meta.url),
);

// The font files to embed: the regular one, and the one bold text uses.
export interface PdfFonts {
  normal: string;
  bold: string;
}

// The fonts to embed: CRM_PDF_FONT and CRM_PDF_FONT_BOLD when set (for every
// language), else the built-in ones for the document's language: Noto Sans KR
// for Korean, Noto Sans SC for the rest. A deployment that did not carry the
// fonts (an old archive, for one) is told what to do instead of getting
// English text in an empty-looking PDF; a missing bold file falls back to the
// regular one, so an archive from before the semibold font still prints.
export function salesDocumentPdfFonts(
  env: NodeJS.ProcessEnv = process.env,
  locale?: string,
): PdfFonts {
  const configured = env.CRM_PDF_FONT?.trim();
  const configuredBold = env.CRM_PDF_FONT_BOLD?.trim();
  if (configured) {
    const normal = resolve(configured);
    return { normal, bold: configuredBold ? resolve(configuredBold) : normal };
  }
  const korean = pdfFontFamily(locale) === PDF_FONT_FAMILY_KOREAN;
  const normal = korean ? BUILTIN_PDF_FONT_KOREAN : BUILTIN_PDF_FONT;
  const semibold = korean
    ? BUILTIN_PDF_FONT_KOREAN_BOLD
    : BUILTIN_PDF_FONT_BOLD;
  if (!existsSync(normal)) {
    throw new Error(
      `No CJK font for sales document PDFs: ${normal} is missing and CRM_PDF_FONT is not set.`,
    );
  }
  const bold = configuredBold
    ? resolve(configuredBold)
    : existsSync(semibold)
      ? semibold
      : normal;
  return { normal, bold };
}

// The regular font alone, for a caller that wants one path.
export function salesDocumentPdfFont(
  env: NodeJS.ProcessEnv = process.env,
  locale?: string,
): string {
  return salesDocumentPdfFonts(env, locale).normal;
}

// pdfmake is one instance for the process: each pair of font files is
// registered once, and local file access is limited to the fonts
// registered.
const usedFonts = new Set<string>();
const fontPaths = new Set<string>();
function useFont(fonts: PdfFonts, locale?: string): void {
  const family = pdfFontFamily(locale);
  const key = `${family}\n${fonts.normal}\n${fonts.bold}`;
  if (usedFonts.has(key)) return;
  usedFonts.add(key);
  fontPaths.add(fonts.normal);
  fontPaths.add(fonts.bold);
  pdfmake.addFonts({
    [family]: {
      normal: fonts.normal,
      bold: fonts.bold,
      italics: fonts.normal,
      bolditalics: fonts.bold,
    },
  });
  pdfmake.setLocalAccessPolicy((path) => fontPaths.has(resolve(path)));
  // The definition names no URL: nothing external may be fetched.
  pdfmake.setUrlAccessPolicy(() => false);
}

// The document as pdfmake draws it, then as PDF bytes.
export async function renderSalesDocumentPdf(
  input: SalesDocumentPdfInput,
): Promise<Buffer> {
  useFont(salesDocumentPdfFonts(process.env, input.locale), input.locale);
  return pdfmake.createPdf(salesDocumentPdfDefinition(input)).getBuffer();
}

// The longest base name a download gets, before ".pdf": enough for the
// kind, the number and a customer, and short enough for a header and a file
// system.
export const SALES_DOCUMENT_FILE_NAME_LIMIT = 100;

// One part of a file name as it may be written: no path separator, no
// character a header or a file system reserves, no control character, and
// no whitespace (a dash between the words instead). Letters outside ASCII,
// a Chinese company's for one, stay: the header's filename* carries them.
function fileNamePart(value: string): string {
  const reserved = '\\/:*?"<>|';
  return Array.from(value)
    .map((character) =>
      character < ' ' ||
      character === '\x7f' ||
      reserved.includes(character) ||
      /\s/u.test(character)
        ? '-'
        : character,
    )
    .join('')
    .replace(/-{2,}/g, '-')
    .replace(/^[-.]+|[-.]+$/g, '');
}

// The name a downloaded PDF gets: its kind and number, as
// "Quotation-QT-20261220-0001.pdf" or "Packing-List-PL-20261220-0001.pdf",
// and the customer's name when one is known and still fits
// ("Quotation-QT-20261220-0001-Acme-Trading.pdf"). Every part is made safe
// for a file name in any header, and the base name is cut to
// SALES_DOCUMENT_FILE_NAME_LIMIT characters, keeping the kind and the
// number before the customer.
export function salesDocumentPdfFileName(
  document: Row,
  names: Record<string, string> = {},
): string {
  // "Packing list" is "Packing-List" in a file name: each word titled.
  const kind =
    fileNamePart(
      (salesDocumentKindNames[toText(document.kind)] ?? '')
        .split(/\s+/)
        .map((word) => (word ? word[0].toUpperCase() + word.slice(1) : ''))
        .filter(Boolean)
        .join('-'),
    ) || 'Document';
  const number =
    fileNamePart(
      toText(document.number) ||
        toText(document.name) ||
        toText(document.id) ||
        'document',
    ) || 'document';
  const customer = fileNamePart(names[toText(document.companyId)] ?? '');
  const head = `${kind}-${number}`;
  const base =
    customer &&
    head.length + 1 + customer.length <= SALES_DOCUMENT_FILE_NAME_LIMIT
      ? `${head}-${customer}`
      : head;
  const characters = Array.from(base);
  const kept =
    characters.length > SALES_DOCUMENT_FILE_NAME_LIMIT
      ? characters
          .slice(0, SALES_DOCUMENT_FILE_NAME_LIMIT)
          .join('')
          .replace(/[-.]+$/, '')
      : base;
  return `${kept || 'document'}.pdf`;
}

// A4 in points and the margins the page is drawn with; the content's width
// is what a rule spans.
const PAGE_WIDTH = 595.28;
const MARGIN_X = 40;
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN_X * 2;

const INK = '#111827';
const MUTED = '#6b7280';
const RULE = '#e5e7eb';
const HEADER_FILL = '#f3f4f6';
const NO_BORDER: [boolean, boolean, boolean, boolean] = [
  false,
  false,
  false,
  false,
];

export function salesDocumentPdfDefinition(
  input: SalesDocumentPdfInput,
): TDocumentDefinitions {
  const { document, names, locale, timeZone } = input;
  const l = printLabels[locale];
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
  const watermarkText = documentWatermark(document, l);
  const lines = linesOf(document);
  const nameOf = (id: unknown): string => names[toText(id)] ?? '';
  const validUntil = calendarDay(document.validUntil);
  const originCountry = origin ? toText(document.originCountry).trim() : '';
  const profile = input.documentProfile;
  const filled = (value: unknown): string => toText(value).trim();

  // The seller's letterhead, above the title: each line only when the
  // profile has it.
  const sellerCandidates: (Content | null)[] = [
    filled(profile?.companyName)
      ? {
          text: filled(profile?.companyName),
          fontSize: 12,
          color: INK,
          bold: true,
        }
      : null,
    filled(profile?.companyAddress)
      ? {
          text: filled(profile?.companyAddress),
          fontSize: 8.5,
          color: '#374151',
        }
      : null,
    filled(profile?.companyPhone)
      ? {
          text: `${l.phone}: ${filled(profile?.companyPhone)}`,
          fontSize: 8.5,
          color: '#374151',
        }
      : null,
    filled(profile?.companyEmail)
      ? {
          text: `${l.email}: ${filled(profile?.companyEmail)}`,
          fontSize: 8.5,
          color: '#374151',
        }
      : null,
  ];
  const sellerLines = sellerCandidates.filter(
    (line): line is Content => line !== null,
  );
  const seller: Content | null = sellerLines.length
    ? { margin: [0, 0, 0, 8], stack: sellerLines }
    : null;

  const heading = (label: string, value: string): Content => ({
    alignment: 'right',
    margin: [0, 2, 0, 0],
    stack: [
      {
        text: label,
        fontSize: 7.5,
        color: MUTED,
        characterSpacing: 0.5,
        alignment: 'right',
      },
      { text: value, fontSize: 9.5, alignment: 'right' },
    ],
  });

  const partyRow = (label: string, id: unknown): TableCell[] | null => {
    if (!toText(id)) return null;
    return [
      {
        text: label,
        color: MUTED,
        fontSize: 8.5,
        border: NO_BORDER,
        margin: [0, 1, 0, 1],
      },
      {
        text: nameOf(id) || '\u2014',
        fontSize: 9,
        border: NO_BORDER,
        margin: [0, 1, 0, 1],
      },
    ];
  };
  // pdfmake refuses a table with no rows, so a party block with nothing
  // to show is left out entirely.
  const partyTable = (rows: (TableCell[] | null)[]): Column | null => {
    const body = rows.filter((row): row is TableCell[] => row !== null);
    if (!body.length) return null;
    return {
      width: '*',
      table: { widths: [58, '*'], body },
      layout: 'noBorders',
    };
  };
  const numberRow: TableCell[] = [
    {
      text: l.number,
      color: MUTED,
      fontSize: 8.5,
      border: NO_BORDER,
      margin: [0, 1, 0, 1],
    },
    {
      text: numberText,
      fontSize: 9,
      border: NO_BORDER,
      margin: [0, 1, 0, 1],
    },
  ];

  const cell = (
    text: string,
    alignment: 'left' | 'right' = 'left',
  ): TableCell => ({
    text,
    alignment,
    fontSize: 8.5,
  });
  const head = (
    text: string,
    alignment: 'left' | 'right' = 'left',
  ): TableCell => ({
    text,
    alignment,
    fontSize: 7.5,
    color: '#374151',
    fillColor: HEADER_FILL,
    margin: [0, 2, 0, 2],
  });
  const columns = packing ? 6 : origin ? 4 : 5;
  const headerRow: TableCell[] = packing
    ? [
        head(l.sequence),
        head(l.packingItem),
        head(l.cartons, 'right'),
        head(l.quantity, 'right'),
        head(l.grossWeight, 'right'),
        head(l.netWeight, 'right'),
      ]
    : origin
      ? [
          head(l.sequence),
          head(l.item),
          head(l.quantity, 'right'),
          head(l.hsCode),
        ]
      : [
          head('#'),
          head(l.item),
          head(l.quantity, 'right'),
          head(l.unitPrice, 'right'),
          head(l.amount, 'right'),
        ];
  const lineRows: TableCell[][] = lines.length
    ? lines.map((line, index) =>
        packing
          ? [
              cell(String(index + 1)),
              cell(toText(line.name)),
              cell(whole(line.cartons, locale), 'right'),
              cell(quantity(line.quantity, locale), 'right'),
              cell(weight(line.grossWeight, locale), 'right'),
              cell(weight(line.netWeight, locale), 'right'),
            ]
          : origin
            ? [
                cell(String(index + 1)),
                cell(toText(line.name)),
                cell(quantity(line.quantity, locale), 'right'),
                cell(toText(line.hsCode)),
              ]
            : [
                cell(String(index + 1)),
                cell(toText(line.name)),
                cell(quantity(line.quantity, locale), 'right'),
                cell(moneyText(line.unitPrice, currency, locale), 'right'),
                cell(moneyText(line.amount, currency, locale), 'right'),
              ],
      )
    : [
        [
          {
            text: l.noItems,
            colSpan: columns,
            alignment: 'center',
            color: MUTED,
            fontSize: 8.5,
          },
          ...Array.from({ length: columns - 1 }, () => ({})),
        ],
      ];

  const lineLayout: CustomTableLayout = {
    // The header's own underline, then a light rule under every row.
    hLineWidth: (index) => (index === 1 ? 1 : index === 0 ? 0 : 0.5),
    vLineWidth: () => 0,
    hLineColor: (index) => (index === 1 ? INK : RULE),
    paddingTop: () => 3,
    paddingBottom: () => 3,
    paddingLeft: () => 3,
    paddingRight: () => 3,
  };

  const summed = (key: 'cartons' | 'quantity' | 'grossWeight' | 'netWeight') =>
    lines.reduce((sum, line) => sum + number(line[key]), 0);
  const totalRows: [string, string][] = packing
    ? [
        [l.totalCartons, whole(summed('cartons'), locale)],
        [l.totalQuantity, quantity(summed('quantity'), locale)],
        [l.totalGrossWeight, `${weight(summed('grossWeight'), locale)} kg`],
        [l.totalNetWeight, `${weight(summed('netWeight'), locale)} kg`],
      ]
    : origin
      ? [[l.totalQuantity, quantity(summed('quantity'), locale)]]
      : [
          [l.subtotal, moneyText(document.subtotal, currency, locale)],
          [l.discount, moneyText(document.discountAmount, currency, locale)],
          [l.tax, moneyText(document.taxAmount, currency, locale)],
          [
            kind === 'receipt' ? l.amountReceived : l.total,
            moneyText(document.total, currency, locale),
          ],
        ];
  const totalsLayout: CustomTableLayout = {
    // A packing list's, delivery note's or certificate of origin's foot is
    // set off from the table above it; the money's grand total from its own
    // lines.
    hLineWidth: (index) =>
      packing || origin
        ? index === 0
          ? 1
          : 0
        : index === totalRows.length - 1
          ? 1
          : 0,
    vLineWidth: () => 0,
    hLineColor: () => INK,
    paddingTop: () => 2,
    paddingBottom: () => 2,
  };
  const totals: Content = {
    margin: [0, 8, 0, 0],
    columns: [
      { width: '*', text: '' },
      {
        width: 'auto',
        table: {
          widths: ['auto', 'auto'],
          body: totalRows.map(([label, value], index) => {
            const grand = !packing && !origin && index === totalRows.length - 1;
            return [
              {
                text: label,
                alignment: 'right',
                color: grand ? INK : '#374151',
                fontSize: grand ? 10 : 8.5,
                bold: grand,
              },
              {
                text: value,
                alignment: 'right',
                noWrap: true,
                fontSize: grand ? 10 : 8.5,
                bold: grand,
              },
            ];
          }),
        },
        layout: totalsLayout,
      },
    ],
  };

  const rate = document.exchangeRate;
  const rateText =
    rate === null || rate === undefined || !Number.isFinite(Number(rate))
      ? ''
      : decimal(rate, locale, { maximumFractionDigits: 6 });
  const exchange: Content | null = rateText
    ? {
        margin: [0, 6, 0, 0],
        alignment: 'right',
        color: MUTED,
        fontSize: 8.5,
        text: `${l.exchangeRate}: 1 ${currency} = ${rateText}${
          input.baseCurrency ? ` ${input.baseCurrency}` : ''
        }`,
      }
    : null;

  const section = (label: string, value: unknown): Content | null => {
    const text = toText(value);
    if (!text) return null;
    return {
      margin: [0, 14, 0, 0],
      stack: [
        {
          text: label,
          fontSize: 7.5,
          color: '#374151',
          characterSpacing: 0.5,
        },
        {
          text,
          fontSize: 9,
          margin: [0, 3, 0, 0],
          preserveLeadingSpaces: true,
        },
      ],
    };
  };
  const notes = section(l.notes, document.notes);
  const terms = section(l.terms, document.terms);

  // A block of labelled details (the bank's, the shipment's): a row only
  // when it has a value, the block only when a row does.
  const infoBlock = (
    label: string,
    rows: [string, unknown][],
  ): Content | null => {
    const body: TableCell[][] = rows.flatMap(([name, value]) => {
      const text = filled(value);
      return text
        ? [
            [
              {
                text: name,
                color: MUTED,
                fontSize: 8.5,
                border: NO_BORDER,
                margin: [0, 1, 0, 1],
              },
              {
                text,
                fontSize: 9,
                border: NO_BORDER,
                margin: [0, 1, 0, 1],
              },
            ],
          ]
        : [];
    });
    if (!body.length) return null;
    return {
      margin: [0, 12, 0, 0],
      stack: [
        {
          text: label,
          fontSize: 7.5,
          color: '#374151',
          characterSpacing: 0.5,
        },
        {
          margin: [0, 3, 0, 0],
          table: { widths: [80, '*'], body },
          layout: 'noBorders',
        },
      ],
    };
  };
  const bank = showsBankDetails(kind)
    ? infoBlock(l.bankDetails, [
        [l.bankName, profile?.bankName],
        [l.bankAccountName, profile?.bankAccountName],
        [l.bankAccountNumber, profile?.bankAccountNumber],
        [l.bankSwift, profile?.bankSwift],
      ])
    : null;
  const shipping = showsShippingDetails(kind)
    ? infoBlock(l.shippingDetails, [
        [l.portOfLoading, document.portOfLoading],
        [l.portOfDestination, document.portOfDestination],
        [l.vessel, document.vessel],
        [l.blNumber, document.blNumber],
        [l.containerNo, document.containerNo],
        [l.shippingMarks, document.shippingMarks],
      ])
    : null;

  const content: Content[] = [
    ...(seller ? [seller] : []),
    {
      columns: [
        {
          width: '*',
          stack: [
            { text: title, fontSize: 18, color: INK },
            {
              text: numberText,
              fontSize: 10,
              color: '#374151',
              margin: [0, 2, 0, 0],
            },
          ],
        },
        {
          width: 'auto',
          stack: [
            heading(l.date, dayOf(document.createdAt, timeZone)),
            ...(validUntil ? [heading(l.validUntil, validUntil)] : []),
            ...(originCountry ? [heading(l.originCountry, originCountry)] : []),
          ],
        },
      ],
    },
    {
      margin: [0, 8, 0, 0],
      canvas: [
        {
          type: 'line',
          x1: 0,
          y1: 0,
          x2: CONTENT_WIDTH,
          y2: 0,
          lineWidth: 1,
          lineColor: INK,
        },
      ],
    },
    {
      margin: [0, 12, 0, 0],
      columns: [
        partyTable([
          partyRow(l.customer, document.companyId),
          partyRow(l.contact, document.contactId),
        ]),
        partyTable([
          partyRow(l.opportunity, document.opportunityId),
          numberRow,
        ]),
      ].filter((column): column is Column => column !== null),
    },
    ...(shipping ? [shipping] : []),
    {
      margin: [0, 10, 0, 0],
      table: {
        headerRows: 1,
        widths: packing
          ? [22, '*', 40, 48, 54, 54]
          : origin
            ? [22, '*', 44, 54]
            : [22, '*', 44, 62, 70],
        body: [headerRow, ...lineRows],
      },
      layout: lineLayout,
    },
    totals,
    ...(exchange ? [exchange] : []),
    ...(bank ? [bank] : []),
    ...(notes ? [notes] : []),
    ...(terms ? [terms] : []),
  ];

  return {
    pageSize: 'A4',
    pageMargins: [MARGIN_X, 36, MARGIN_X, 36],
    info: { title: `${title} ${numberText}`.trim() },
    defaultStyle: {
      font: pdfFontFamily(locale),
      fontSize: 9,
      color: INK,
    },
    // A rejected or expired document says so across every page; a normal
    // one carries no watermark.
    ...(watermarkText
      ? {
          watermark: {
            text: watermarkText,
            font: pdfFontFamily(locale),
            bold: true,
            color: toText(document.status) === 'expired' ? MUTED : '#dc2626',
            opacity: 0.12,
            angle: -30,
          },
        }
      : {}),
    content,
    footer: (currentPage: number, pageCount: number): Content => ({
      margin: [MARGIN_X, 0, MARGIN_X, 0],
      columns: [
        { width: '*', text: numberText, fontSize: 7.5, color: '#9ca3af' },
        {
          width: 'auto',
          text: `${currentPage} / ${pageCount}`,
          fontSize: 7.5,
          color: '#9ca3af',
        },
      ],
    }),
  };
}
