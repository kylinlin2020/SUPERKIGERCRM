import type { Row } from '@nocobase/db';
import { countryCodes } from './geography.js';
import { DEFAULT_TIME_ZONE } from './zone-time.js';
export function toText(value: unknown): string {
  if (value == null) return '';
  if (typeof value === 'object')
    return value instanceof Date ? value.toISOString() : JSON.stringify(value);
  return typeof value === 'string'
    ? value
    : typeof value === 'number' ||
        typeof value === 'boolean' ||
        typeof value === 'bigint' ||
        typeof value === 'symbol'
      ? String(value)
      : '';
}

export type Entity =
  | 'leads'
  | 'companies'
  | 'contacts'
  | 'opportunities'
  | 'tasks'
  | 'approvals'
  | 'salesDocuments'
  | 'products'
  | 'payments'
  | 'exchangeRates';
export interface CrmRecord extends Row {
  id: string;
  name: string;
  ownerId: string;
  createdById: string;
  createdAt: string;
  updatedAt: string;
}
export interface Field {
  key: string;
  type:
    | 'text'
    | 'textarea'
    | 'email'
    | 'url'
    | 'number'
    | 'date'
    | 'datetime'
    | 'select'
    | 'boolean'
    | 'relation'
    | 'multi'
    | 'contacts'
    | 'files'
    // A JSON array, kept as JSON text in its column: line items.
    | 'json'
    | 'country'
    | 'subdivision';
  required?: boolean;
  options?: string[];
  relation?: Entity | 'users';
  readOnly?: boolean;
  // A value the server maintains (a document's received amount and payment
  // status, a payment's receipt): read in responses, refused from a client.
  serverOwned?: boolean;
}
export interface EntityDefinition {
  table: string;
  fields: Field[];
  statusField?: string;
  statuses: string[];
  columns: string[];
}
export const sources: string[] = [
  'website',
  'marketing',
  'exhibition',
  'search',
  'ai',
  'customerReferral',
  'employeeReferral',
  'partner',
  'outbound',
  'other',
];
export const industries: string[] = [
  'manufacturing',
  'technology',
  'telecommunications',
  'financialServices',
  'insurance',
  'healthcare',
  'pharmaceuticals',
  'retail',
  'wholesale',
  'foodAndBeverage',
  'agriculture',
  'energy',
  'construction',
  'realEstate',
  'automotive',
  'logistics',
  'hospitality',
  'media',
  'education',
  'professionalServices',
  'government',
  'nonprofit',
  'other',
];
export const churnReasons: string[] = [
  'price',
  'toCompetitor',
  'businessChange',
  'serviceDissatisfied',
  'closedOrMerged',
  'other',
];
export const lostReasons: string[] = [
  'price',
  'toCompetitor',
  'noBudget',
  'noDecision',
  'requirementMismatch',
  'timing',
  'other',
];
export const pauseReasons: string[] = [
  'budgetDeferred',
  'priorityChanged',
  'decisionDelayed',
  'waitingOnCustomer',
  'other',
];
// Incoterms 2020, the trade rules a shipment can be quoted under.
export const incoterms: string[] = [
  'EXW',
  'FCA',
  'FAS',
  'FOB',
  'CFR',
  'CIF',
  'CPT',
  'CIP',
  'DAP',
  'DPU',
  'DDP',
];
// Currencies an opportunity can be priced in; the settings page can extend
// the list. Three-letter ISO codes, which the money formatter understands.
export const currencies: string[] = [
  'USD',
  'CNY',
  'EUR',
  'GBP',
  'JPY',
  'HKD',
  'SGD',
  'AUD',
  'CAD',
];
// The highest exchange rate a setting or a rate record takes: a currency
// worth more than a billion of the base one is a typo, not a rate.
export const MAX_EXCHANGE_RATE = 1e9;
// The documents a salesperson sends before or with an order: a quotation
// of prices, a proforma invoice for payment in advance, a commercial
// invoice for what shipped, a packing list of what ships, a sales contract
// and a sales order, a delivery note, a certificate of origin and a
// receipt. One object, `kind` telling which; its number takes QT, PI, CI,
// PL, SC, SO, DN, CO or RC.
export const salesDocumentKinds: string[] = [
  'quotation',
  'proformaInvoice',
  'commercialInvoice',
  'packingList',
  'salesContract',
  'salesOrder',
  'deliveryNote',
  'certificateOfOrigin',
  'receipt',
];
export const salesDocumentStatuses: string[] = [
  'draft',
  'sent',
  'accepted',
  'rejected',
  'expired',
];
// Which documents one may be turned into (sales-documents.ts, its
// conversion): the chain a sale moves along, a quotation to an order or an
// invoice, an order to what ships and is billed, an invoice to its packing
// list, a delivery note back to the invoice it is billed by. A kind not
// listed, or a target not among its list, is not a conversion. Shared with
// the client, which offers only these.
export const salesDocumentConversions: Record<string, readonly string[]> = {
  quotation: ['salesOrder', 'proformaInvoice', 'commercialInvoice'],
  proformaInvoice: ['salesOrder', 'commercialInvoice'],
  salesOrder: ['deliveryNote', 'commercialInvoice', 'packingList'],
  commercialInvoice: ['packingList'],
  deliveryNote: ['commercialInvoice'],
};
// How money came in: by bank transfer, in cash, under a letter of credit, or
// another way the reference field describes.
export const paymentMethods: string[] = [
  'bankTransfer',
  'cash',
  'letterOfCredit',
  'other',
];
// How far a sales document's payments go against its total (settlement.ts):
// nothing received, some of it, all of it (within a cent), or more.
export const paymentStatuses: string[] = [
  'unpaid',
  'partial',
  'paid',
  'overpaid',
];
export const stages: string[] = [
  'contact',
  'qualification',
  'validation',
  'proposal',
  'negotiation',
  'contract',
  'won',
  'lost',
  'paused',
];
export const probabilities: Record<string, number> = {
  contact: 0.1,
  qualification: 0.25,
  validation: 0.45,
  proposal: 0.6,
  negotiation: 0.75,
  contract: 0.9,
  won: 1,
  lost: 0,
  paused: 0,
};
const field = (
  key: string,
  type: Field['type'] = 'text',
  required = false,
  options?: string[],
  relation?: Field['relation'],
): Field => ({ key, type, required, options, relation });
const owner: Field = field('ownerId', 'relation', true, undefined, 'users');
// A lead's owner may be empty: such a lead is in the lead pool, for anyone
// who sells to claim (lead-pool.ts). Every other record has one.
const leadOwner: Field = field(
  'ownerId',
  'relation',
  false,
  undefined,
  'users',
);
const source: Field = field('source', 'select', true, sources);
const attachments: Field = field('attachments', 'files');
const company: Field = field(
  'companyId',
  'relation',
  true,
  undefined,
  'companies',
);
// Country and subdivision carry ISO 3166 codes; the client renders localized
// labels. City stays free text because no bounded, authoritative city list exists.
export const employeeRanges = [
  '1-10',
  '11-50',
  '51-200',
  '201-500',
  '501-1000',
  '1001-5000',
  '5000+',
];
const geography: Field[] = [
  field('industry', 'select', false, industries),
  field('country', 'country', false, countryCodes),
  field('state', 'subdivision'),
  field('city'),
];
// A person's LinkedIn profile is an address kept as typed and opened from
// the record: LinkedIn offers no way to read a profile or its messages.
const person: Field[] = [
  field('phone'),
  field('email', 'email'),
  field('linkedin', 'url'),
  field('jobTitle'),
];
export const definitions: Record<Entity, EntityDefinition> = {
  leads: {
    table: 'crmLeads',
    statusField: 'status',
    statuses: ['new', 'working', 'nurturing', 'converted', 'invalid'],
    columns: [
      'name',
      'company',
      'jobTitle',
      'country',
      'status',
      'source',
      'ownerId',
      'updatedAt',
    ],
    fields: [
      field('name', 'text', true),
      field('company'),
      ...person,
      // As a contact's, and carried to the contact a conversion creates;
      // optional on a lead.
      field('gender', 'select', false, ['male', 'female', 'unknown']),
      leadOwner,
      source,
      field('status', 'select', true, [
        'new',
        'working',
        'nurturing',
        'invalid',
      ]),
      field('invalidReason', 'select', false, [
        'notTarget',
        'badContact',
        'duplicate',
        'noNeed',
        'student',
        'competitor',
        'other',
      ]),
      field('employees', 'select', false, employeeRanges),
      // The company's annual revenue in a currency, as a company's, and
      // carried to it on conversion.
      field('currency', 'select', false, currencies),
      field('annualRevenue', 'number'),
      // The website beside the industry: both say what the company is, and
      // the form lays fields out in this order.
      geography[0],
      field('website', 'url'),
      ...geography.slice(1),
      field('address'),
      // A lead carries the enquiry as it arrived, which is not the same thing
      // as the description a company or opportunity is given later.
      field('message', 'textarea'),
      // What the company is, found by research; becomes the company's
      // introduction on conversion.
      field('companyDescription', 'textarea'),
      attachments,
    ],
  },
  companies: {
    table: 'crmCompanies',
    statusField: 'status',
    statuses: ['prospect', 'qualified', 'customer', 'inactive', 'churned'],
    columns: [
      'name',
      'status',
      'type',
      'industry',
      'employees',
      'country',
      'source',
      'ownerId',
      'updatedAt',
    ],
    fields: [
      field('name', 'text', true),
      owner,
      source,
      field('status', 'select', true, [
        'prospect',
        'qualified',
        'customer',
        'inactive',
        'churned',
      ]),
      field('churnReason', 'select', false, churnReasons),
      field('type', 'select', false, [
        'direct',
        'partner',
        'reseller',
        'other',
      ]),
      field('employees', 'select', false, employeeRanges),
      // Its annual revenue in a currency, as an opportunity's amount.
      field('currency', 'select', false, currencies),
      field('annualRevenue', 'number'),
      // The address right after the city it is in, as a lead's: the form
      // lays fields out in this order.
      ...geography,
      field('address'),
      field('website', 'url'),
      // Its LinkedIn page, as a person's profile.
      field('linkedin', 'url'),
      field('description', 'textarea'),
      attachments,
    ],
  },
  contacts: {
    table: 'crmContacts',
    statuses: [],
    columns: [
      'name',
      'companyId',
      'jobTitle',
      'email',
      'phone',
      'employed',
      'ownerId',
    ],
    fields: [
      field('name', 'text', true),
      company,
      ...person,
      owner,
      { ...source, required: false },
      field('gender', 'select', true, ['male', 'female', 'unknown']),
      // Required, as its column holds no unknown: a new contact's form asks
      // for it, and a record made without one (a conversion, an import) is
      // employed.
      field('employed', 'boolean', true),
      // The main person to reach at the company; false unless chosen.
      field('primary', 'boolean'),
    ],
  },
  opportunities: {
    table: 'crmOpportunities',
    statusField: 'stage',
    statuses: stages,
    // The amount column is formatted in its currency, so no currency column.
    columns: [
      'name',
      'companyId',
      'stage',
      'businessType',
      'amount',
      'expectedCloseAt',
      'ownerId',
    ],
    fields: [
      field('name', 'text', true),
      company,
      owner,
      field('stage', 'select', true, stages),
      field('amount', 'number'),
      field('currency', 'select', true, currencies),
      field('expectedCloseAt', 'date'),
      // When the goods are expected to ship.
      field('expectedShipDate', 'date'),
      source,
      field('businessType', 'select', false, [
        'newBusiness',
        'expansion',
        'crossSell',
        'renewal',
        'tender',
        'other',
      ]),
      // The trade terms of the deal: the Incoterms rule it is quoted under
      // and how it is paid (T/T, L/C, ...), both optional.
      field('incoterms', 'select', false, incoterms),
      field('paymentTerms'),
      field('contacts', 'contacts'),
      field('description', 'textarea'),
      field('lostReason', 'select', false, lostReasons),
      field('pauseReason', 'select', false, pauseReasons),
      field('resumeAt', 'date'),
      attachments,
    ],
  },
  tasks: {
    table: 'crmTasks',
    statusField: 'status',
    statuses: ['open', 'completed', 'cancelled'],
    columns: ['name', 'dueAt', 'status', 'companyId', 'ownerId'],
    fields: [
      // What to do, in the person's words: no type to pick.
      field('name', 'text', true),
      owner,
      field('status', 'select', true, ['open', 'completed', 'cancelled']),
      // Optional: a time, or a date alone, kept as the last instant of
      // that business day (isEndOfDay in zone-time.ts); with a time it is
      // reminded of before it starts.
      field('dueAt', 'datetime', false),
      // Optional: a task may stand on its own.
      field('leadId', 'relation', false, undefined, 'leads'),
      { ...company, required: false },
      field('opportunityId', 'relation', false, undefined, 'opportunities'),
      field('internalParticipants', 'multi', false, undefined, 'users'),
      field('description', 'textarea'),
      // What came of it, written when it is done.
      field('result', 'textarea'),
      attachments,
    ],
  },
  approvals: {
    table: 'crmApprovals',
    statusField: 'status',
    statuses: ['draft', 'pending', 'approved', 'rejected', 'withdrawn'],
    columns: [
      'name',
      'opportunityId',
      'topic',
      'status',
      'ownerId',
      'approverId',
      'submittedAt',
    ],
    fields: [
      field('name', 'text', true),
      field('opportunityId', 'relation', true, undefined, 'opportunities'),
      field('topic', 'select', true, [
        'discount',
        'paymentTerms',
        'contractTerms',
        'commitment',
        'other',
      ]),
      field('approverId', 'relation', false, undefined, 'users'),
      field('description', 'textarea'),
      attachments,
    ],
  },
  // A quotation, a proforma invoice, a commercial invoice, a packing
  // list, a sales contract, a sales order, a delivery note, a certificate
  // of origin or a receipt: the same document with its lines, its amounts
  // and the deal, company and person it is for.
  // Its number is generated on save (sales-documents.ts) and its totals
  // recomputed from the lines, so a client sends neither.
  salesDocuments: {
    table: 'crmSalesDocuments',
    statusField: 'status',
    statuses: salesDocumentStatuses,
    columns: [
      'number',
      'kind',
      'companyId',
      'opportunityId',
      'total',
      'currency',
      'status',
      'ownerId',
      'updatedAt',
    ],
    fields: [
      field('kind', 'select', true, salesDocumentKinds),
      // QT-20261219-0001 (PI for a proforma invoice, CI for a commercial
      // invoice, PL for a packing list): generated on save when missing, so
      // a saved record always has one. Read-only to a form; the service
      // still takes one a client sends, checked to be free.
      { ...field('number', 'text', true), readOnly: true },
      field('opportunityId', 'relation', false, undefined, 'opportunities'),
      { ...company, required: false },
      field('contactId', 'relation', false, undefined, 'contacts'),
      // The document this one was converted from (sales-documents.ts, its
      // conversion): set by the conversion alone, as a receipt's payment is,
      // so a client reads it but never writes it.
      {
        ...field(
          'originDocumentId',
          'relation',
          false,
          undefined,
          'salesDocuments',
        ),
        serverOwned: true,
      },
      // What the shipment covers, printed where goods ship (a packing
      // list, a delivery note, a commercial invoice, a certificate of
      // origin, a sales order): where it leaves and arrives, the vessel
      // and voyage, the bill of lading, the container and the marks on the
      // goods. All optional.
      field('portOfLoading'),
      field('portOfDestination'),
      field('vessel'),
      field('blNumber'),
      field('containerNo'),
      field('shippingMarks', 'textarea'),
      // Where the goods were made, printed on a certificate of origin. A
      // free text of at most 100 characters (its column's length, checked
      // by the service).
      field('originCountry'),
      field('currency', 'select', true, currencies),
      // What one unit of the currency was worth in the base currency when
      // the document was saved; the settings' rate of its currency.
      field('exchangeRate', 'number'),
      field('validUntil', 'date'),
      field('status', 'select', true, salesDocumentStatuses),
      // [{ name, quantity, unitPrice, amount }], amount always computed;
      // a packing list's or delivery note's lines add their cartons and
      // weights.
      field('items', 'json'),
      field('subtotal', 'number'),
      field('discountAmount', 'number'),
      field('taxAmount', 'number'),
      field('total', 'number'),
      // What its payments come to in its own currency, and the status that
      // follows (settlement.ts): the server keeps both, a client never
      // writes them.
      { ...field('paidAmount', 'number'), serverOwned: true },
      {
        ...field('paymentStatus', 'select', false, paymentStatuses),
        serverOwned: true,
      },
      // When the delivery note's goods left stock, set once by shipping it
      // (sales-documents.ts, ship). The server keeps it, a client reads it:
      // a document that has it takes nothing more out of stock.
      { ...field('stockMovedAt', 'datetime'), serverOwned: true },
      field('notes', 'textarea'),
      field('terms', 'textarea'),
      attachments,
    ],
  },
  // The catalog a sales document's lines can be taken from: a product
  // identified by its SKU, with its specification, customs code, unit,
  // currency and unit price. Its SKU is unique (the table's index).
  products: {
    table: 'crmProducts',
    statuses: [],
    columns: ['sku', 'name', 'unitPrice', 'currency', 'active'],
    fields: [
      field('sku', 'text', true),
      field('name', 'text', true),
      // Its specification, customs code and unit of measure (PCS, SET, KG):
      // the code and the unit are short labels.
      field('spec'),
      field('hsCode'),
      field('unit'),
      field('currency', 'select', true, currencies),
      field('unitPrice', 'number', true),
      // What is on hand: a count the catalog keeps and shipping a delivery
      // note reduces. Zero to 1e14, as any number field.
      field('stockQuantity', 'number', true),
      field('description', 'textarea'),
      // Whether the catalog still offers it.
      field('active', 'boolean', true),
    ],
  },
  // Money received (收款): a receipt against a sales document or on its own,
  // with what came in, in which currency and how, and when. Saved from a
  // document without a currency, it takes the document's
  // (record-write.ts's preparePayment); its amount must be more than nothing.
  payments: {
    table: 'crmPayments',
    statuses: [],
    columns: ['name', 'amount', 'currency', 'receivedAt', 'method'],
    fields: [
      // The display name, as "Receipt 2026-12-19".
      field('name', 'text', true),
      field('amount', 'number', true),
      field('currency', 'select', true, currencies),
      field('method', 'select', true, paymentMethods),
      field('receivedAt', 'date', true),
      // The document it pays for, if any; the company it credits otherwise.
      field('salesDocumentId', 'relation', false, undefined, 'salesDocuments'),
      // The receipt sales document issued for it (the /receipt operation):
      // the server sets it, a client only reads it.
      {
        ...field('receiptId', 'relation', false, undefined, 'salesDocuments'),
        serverOwned: true,
      },
      { ...company, required: false },
      // The bank slip's or transaction's number.
      field('reference'),
      field('notes', 'textarea'),
      attachments,
    ],
  },
  // One exchange rate on its effective date: what one unit of a currency
  // was worth in the base currency from that day (service.ts,
  // exchangeRates, reads the latest of each currency effective today). The
  // settings' exchangeRates stand for a currency with no record.
  exchangeRates: {
    table: 'crmExchangeRates',
    statuses: [],
    columns: ['currency', 'rate', 'effectiveAt', 'source'],
    fields: [
      // The display name.
      field('name', 'text', true),
      field('currency', 'select', true, currencies),
      // One unit of the currency in the base currency: positive and at
      // most MAX_EXCHANGE_RATE, as a settings rate.
      field('rate', 'number', true),
      field('effectiveAt', 'date', true),
      // Where the rate came from: manual, PBOC, a bank.
      field('source'),
      field('note', 'textarea'),
    ],
  },
};
export const entities: Entity[] = Object.keys(definitions) as Entity[];
export const systemFields: string[] = [
  'id',
  'name',
  'ownerId',
  'createdById',
  'createdAt',
  'updatedAt',
];
export const extraFields: Partial<Record<Entity, string[]>> = {
  leads: [
    // When the lead last entered the pool; empty while it has an owner.
    'pooledAt',
    'convertedAt',
    'convertedCompanyId',
    'convertedContactId',
    'convertedOpportunityId',
    // Its contact's and company's custom values (custom-fields.ts).
    'customFields',
  ],
  // The values of the custom fields (custom-fields.ts).
  companies: ['customFields'],
  contacts: ['customFields'],
  opportunities: ['closedAt'],
  tasks: ['completedAt'],
  // The approval a sales document is currently submitted for
  // (sales-documents.ts): only that approval's decision writes back to the
  // document's status (approvals.ts). Set by the submission itself, never by
  // a client.
  salesDocuments: ['approvalId'],
  // The document an approval was submitted for from a sales document
  // (sales-documents.ts): a decision on it writes back to that document.
  approvals: [
    'status',
    'decisionComment',
    'submittedAt',
    'decidedAt',
    'salesDocumentId',
  ],
};
export function fieldsFor(entity: Entity): string[] {
  return [
    ...new Set([
      ...systemFields,
      ...definitions[entity].fields.map((f) => f.key),
      ...(extraFields[entity] ?? []),
    ]),
  ];
}
// The seller's and its bank's details a trade document prints
// (documentProfile in the settings): who issues it and where it is paid.
// Every field is free text, empty until an administrator fills it in.
export interface DocumentProfile {
  companyName: string;
  companyAddress: string;
  companyPhone: string;
  companyEmail: string;
  bankName: string;
  bankAccountName: string;
  bankAccountNumber: string;
  bankSwift: string;
}
// The most characters each field keeps, checked when saved and when read
// (document-profile.ts).
export const documentProfileLimits: Record<keyof DocumentProfile, number> = {
  companyName: 200,
  companyAddress: 500,
  companyPhone: 50,
  companyEmail: 200,
  bankName: 200,
  bankAccountName: 200,
  bankAccountNumber: 100,
  bankSwift: 50,
};
export const emptyDocumentProfile: DocumentProfile = {
  companyName: '',
  companyAddress: '',
  companyPhone: '',
  companyEmail: '',
  bankName: '',
  bankAccountName: '',
  bankAccountNumber: '',
  bankSwift: '',
};
export interface CrmSettings {
  currency: string;
  // The currency the company keeps its books in: amounts are converted to
  // it (CrmService.toBaseCurrency) at the exchange rates below.
  baseCurrency: string;
  // What one unit of a currency is worth in the base currency, by ISO code
  // (CrmService.exchangeRates normalizes it; the base currency is always 1).
  exchangeRates: Record<string, number>;
  timeZone: string;
  taskReminderMinutes: number;
  closeReminderDays: number;
  // A new lead nobody has contacted in this many days (the daily lead check).
  uncontactedDays: number;
  // A lead or a deal with no exchange (a task done, a comment, mail) in this
  // many days: stalled on the
  // dashboard, followed up by the daily checks.
  leadStaleDays: number;
  // Whether a stalled lead (the rule above) returns to the lead pool each
  // day, its owner told the day before (lead-pool.ts); off, it is only
  // shown as stalled.
  leadPoolRecall: boolean;
  staleDays: number;
  // How many days after nurturing a lead its review comes, when the
  // customer named no time (lead-evaluation.ts).
  nurtureReviewDays: number;
  // The language the AI writes in when it works on its own (follow-ups,
  // approval reviews, the capture's replies, merge proposals, the daily
  // checks' task titles), the same for everyone so the team's AI records
  // read alike, and the language of the business guidance in the
  // assistant's prompt: `zh-CN` or `en-US`. The skills are English either
  // way. The chat always answers in the language the user writes in.
  aiLanguage: string;
  // Whether every page but the overview shows the assistant's ask box at
  // its bottom (assistant-dock.tsx), for the whole company; off, the
  // header's ✨ button opens the assistant.
  assistantDock: boolean;
  // Whether the CRM sends each kind of in-app message (service.ts,
  // queueMessage): approvals submitted, withdrawn and decided; records
  // changing hands and task participants told of a change; a colleague a
  // comment mentions and the people of a thread a reply answers; and
  // reminders before a task starts.
  notifyApprovals: boolean;
  notifyRecordChanges: boolean;
  notifyComments: boolean;
  notifyTaskReminders: boolean;
  // The deployment's business guidance as an administrator wrote it on the
  // settings page (Markdown); empty for the one shipped in guidance.ts, in
  // the AI language with the reminders' days. Every conversation and every
  // background run of the AI works from it (settingsGuidance).
  businessGuidance: string;
  // The seller's and its bank's details the sales documents print
  // (sales-document-print.ts).
  documentProfile: DocumentProfile;
  options: Record<string, string[]>;
}
export type NotificationKind =
  'approvals' | 'recordChanges' | 'comments' | 'taskReminders';
export const notificationSwitches = {
  approvals: 'notifyApprovals',
  recordChanges: 'notifyRecordChanges',
  comments: 'notifyComments',
  taskReminders: 'notifyTaskReminders',
} as const satisfies Record<NotificationKind, keyof CrmSettings>;
// The languages the AI may work in (locales/crm-ai/languages.ts).
export { aiLanguages } from '../../locales/crm-ai/languages.js';
// The currency a company starts with, by the application's language
// (`i18n.defaultLocale`): the one most of its users trade in, among
// `currencies`; USD where theirs is not offered.
export function defaultCurrencyFor(locale: string | undefined): string {
  if (locale?.startsWith('zh-CN')) return 'CNY';
  if (locale?.startsWith('ja')) return 'JPY';
  if (['de', 'fr', 'es'].some((language) => locale?.startsWith(language)))
    return 'EUR';
  return 'USD';
}
// The business time zone a company starts with, by the application's
// language: its country's (the capital's where it has several), and US
// Eastern time for English and any other.
const LANGUAGE_TIME_ZONES: readonly [string, string][] = [
  ['zh-CN', 'Asia/Shanghai'],
  ['zh-TW', 'Asia/Taipei'],
  ['ja', 'Asia/Tokyo'],
  ['de', 'Europe/Berlin'],
  ['fr', 'Europe/Paris'],
  ['es', 'Europe/Madrid'],
  ['pt-BR', 'America/Sao_Paulo'],
  ['id', 'Asia/Jakarta'],
  ['vi', 'Asia/Ho_Chi_Minh'],
  ['ko', 'Asia/Seoul'],
  ['ru', 'Europe/Moscow'],
];
export function defaultTimeZoneFor(locale: string | undefined): string {
  return (
    LANGUAGE_TIME_ZONES.find(([language]) =>
      locale?.startsWith(language),
    )?.[1] ?? DEFAULT_TIME_ZONE
  );
}
export const defaultSettings: CrmSettings = {
  currency: 'USD',
  baseCurrency: 'USD',
  exchangeRates: {},
  timeZone: DEFAULT_TIME_ZONE,
  taskReminderMinutes: 30,
  closeReminderDays: 7,
  uncontactedDays: 2,
  leadStaleDays: 7,
  leadPoolRecall: false,
  staleDays: 14,
  nurtureReviewDays: 90,
  aiLanguage: 'en-US',
  assistantDock: true,
  notifyApprovals: true,
  notifyRecordChanges: true,
  notifyComments: true,
  notifyTaskReminders: true,
  businessGuidance: '',
  documentProfile: emptyDocumentProfile,
  options: {
    source: sources,
    industry: industries,
    businessType: [
      'newBusiness',
      'expansion',
      'crossSell',
      'renewal',
      'tender',
      'other',
    ],
    companyType: ['direct', 'partner', 'reseller', 'other'],
    churnReason: churnReasons,
    currency: currencies,
    lostReason: lostReasons,
    pauseReason: pauseReasons,
    invalidReason: [
      'notTarget',
      'badContact',
      'duplicate',
      'noNeed',
      'student',
      'competitor',
      'other',
    ],
    topic: ['discount', 'paymentTerms', 'contractTerms', 'commitment', 'other'],
  },
};
export class CrmError extends Error {
  constructor(
    public readonly code: string,
    public readonly status = 400,
    public readonly field?: string,
    // Text from an upstream system, shown verbatim: a model provider explains a
    // refusal far better than any message this application could invent.
    public readonly detail?: string,
    // More the error body carries beside the field, under metadata (a stock
    // shortage's product, what is needed and what is available).
    public readonly metadata?: Record<string, unknown>,
  ) {
    super(code);
  }
}
export function asEntity(value: string): Entity {
  if (!entities.includes(value as Entity)) throw new CrmError('notFound', 404);
  return value as Entity;
}
export function object(value: unknown): Row {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new CrmError('invalidInput');
  return value as Row;
}
