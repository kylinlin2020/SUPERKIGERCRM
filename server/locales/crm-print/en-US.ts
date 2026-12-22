// The labels of a sales document's printable page and PDF, in English: the
// shape every language's file follows (index.ts), one file a language. They
// are plain tables rather than the i18n runtime's resources because both
// renderers are synchronous (renderSalesDocument, and
// salesDocumentPdfDefinition, which draws the same document with pdfmake).
// The watermark labels are a settled document's status, drawn across it.

export const enUS = {
  document: 'Document',
  quotation: 'Quotation',
  proformaInvoice: 'Proforma Invoice',
  commercialInvoice: 'Commercial Invoice',
  packingList: 'Packing List',
  salesContract: 'Sales contract',
  salesOrder: 'Sales order',
  deliveryNote: 'Delivery note',
  certificateOfOrigin: 'Certificate of origin',
  receipt: 'Receipt',
  number: 'Number',
  date: 'Date',
  validUntil: 'Valid until',
  customer: 'Customer',
  contact: 'Contact',
  opportunity: 'Opportunity',
  item: 'Item',
  packingItem: 'Item',
  sequence: 'No.',
  cartons: 'Cartons',
  quantity: 'Qty',
  unitPrice: 'Unit price',
  grossWeight: 'Gross weight (kg)',
  netWeight: 'Net weight (kg)',
  hsCode: 'HS code',
  amount: 'Amount',
  subtotal: 'Subtotal',
  discount: 'Discount',
  tax: 'Tax',
  total: 'Total',
  amountReceived: 'Amount received',
  totalCartons: 'Total cartons',
  totalQuantity: 'Total quantity',
  totalGrossWeight: 'Total gross weight',
  totalNetWeight: 'Total net weight',
  exchangeRate: 'Exchange rate',
  notes: 'Notes',
  terms: 'Terms',
  noItems: 'No items',
  phone: 'Phone',
  email: 'Email',
  bankDetails: 'Bank details',
  bankName: 'Bank',
  bankAccountName: 'Account name',
  bankAccountNumber: 'Account number',
  bankSwift: 'SWIFT',
  originCountry: 'Country of origin',
  shippingDetails: 'Shipping details',
  portOfLoading: 'Port of loading',
  portOfDestination: 'Port of destination',
  vessel: 'Vessel / voyage',
  blNumber: 'B/L number',
  containerNo: 'Container number',
  shippingMarks: 'Shipping marks',
  // Drawn across a document that was rejected or expired.
  rejected: 'Rejected',
  expired: 'Expired',
};

// Every label a language's file must give.
export type PrintLabels = typeof enUS;
