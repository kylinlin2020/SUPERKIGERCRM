// How much one field holds, shared by the service that enforces it and the
// forms that stop typing at it. A single-line value fits the 255-character
// column every text field is created with (SQLite ignores that length;
// PostgreSQL and MySQL do not); a long text is a text column. Kept free of
// imports so the browser bundle can take it.
export const TEXT_LIMIT = 255;
export const LONG_TEXT_LIMIT = 30000;
// Choices, contacts or files on one field.
export const LIST_LIMIT = 100;
// A product's customs code and unit of measure: short labels, not free
// text (products in schema.ts).
export const HS_CODE_LIMIT = 20;
export const UNIT_LIMIT = 20;
// A certificate of origin's country of origin: a name, not a paragraph
// (salesDocuments in schema.ts, whose column holds this many characters).
export const ORIGIN_COUNTRY_LIMIT = 100;

// A sales document's shipment details: each is a column of this length
// (migration 202612190004_crm_sales_document_shipping), shorter than the
// 255 of a text field, so a longer value would fail at the database rather
// than in the form. shippingMarks is a long text and keeps its own.
export const PORT_LIMIT = 100;
export const VESSEL_LIMIT = 150;
export const BL_NUMBER_LIMIT = 100;
export const CONTAINER_NO_LIMIT = 200;

// The fields whose column is shorter than their type's usual text.
export const FIELD_LIMITS: Readonly<Record<string, number>> = {
  portOfLoading: PORT_LIMIT,
  portOfDestination: PORT_LIMIT,
  vessel: VESSEL_LIMIT,
  blNumber: BL_NUMBER_LIMIT,
  containerNo: CONTAINER_NO_LIMIT,
};

// The most characters a typed field of this type takes.
export const lengthLimit = (type: string | undefined): number =>
  type === 'textarea' ? LONG_TEXT_LIMIT : TEXT_LIMIT;

// The most characters one field takes: its own column's limit when it has
// one (FIELD_LIMITS), else its type's.
export const fieldLimit = (key: string, type: string | undefined): number =>
  FIELD_LIMITS[key] ?? lengthLimit(type);
