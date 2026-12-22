import type { QueryAdapter, Row } from '@nocobase/db';
import type { CrmService } from './service.js';
import { capability, type Actor } from './authorization.js';
import {
  CrmError,
  MAX_EXCHANGE_RATE,
  object,
  toText,
  type CrmRecord,
  type CrmSettings,
  type Entity,
} from './schema.js';
import { array, sellerRoles, validateFields } from './record-fields.js';
import { lockRow, settlePaymentDocuments } from './settlement.js';
import { roundMoney } from './money.js';
import { isSettingsEntity } from './resources.js';
import { HS_CODE_LIMIT, TEXT_LIMIT, UNIT_LIMIT } from './limits.js';
import { aiLanguageOf } from '../../locales/crm-ai/languages.js';
import { aiTexts } from '../../locales/crm-ai/texts/index.js';

export interface RecordWrite {
  service: CrmService;
  actor: Actor;
  entity: Entity;
  tx: QueryAdapter;
  settings: CrmSettings;
  supplied: Row;
  input: Row;
  previous?: CrmRecord;
  now: string;
}

// All steps use the caller's transaction. Defaults and preparation precede
// common field validation, then relationships are checked before persistence.
interface WriteRules {
  defaults(settings: CrmSettings): Row;
  prepare?(write: RecordWrite): void | Promise<void>;
  beforeWrite?(write: RecordWrite, users: Row[]): void | Promise<void>;
  afterWrite?(write: RecordWrite): Promise<void>;
}

export const writeRules: Record<Entity, WriteRules> = {
  leads: {
    defaults: () => ({ status: 'new' }),
    prepare: prepareLead,
    beforeWrite({ input }) {
      if (input.status === 'invalid' && !input.invalidReason)
        throw new CrmError('required', 400, 'invalidReason');
    },
  },
  companies: {
    defaults: () => ({ status: 'prospect' }),
    beforeWrite({ input }) {
      if (input.status === 'churned' && !input.churnReason)
        throw new CrmError('required', 400, 'churnReason');
    },
  },
  contacts: {
    defaults: () => ({ employed: true, gender: 'unknown' }),
    beforeWrite: checkContactMove,
    afterWrite: clearOtherPrimaryContacts,
  },
  opportunities: {
    defaults: ({ currency }) => ({ stage: 'contact', currency, contacts: [] }),
    prepare: nameOpportunity,
    beforeWrite: prepareOpportunity,
  },
  tasks: {
    defaults: () => ({ status: 'open', internalParticipants: [] }),
    beforeWrite: prepareTask,
  },
  approvals: {
    defaults: () => ({ status: 'draft' }),
    prepare({ input, previous, actor }) {
      input.ownerId = previous?.ownerId ?? actor.id;
    },
    beforeWrite: checkApproval,
  },
  // The lines, totals, number and exchange rate are the service's
  // (sales-documents.ts); a document starts a draft with no lines.
  salesDocuments: {
    defaults: () => ({
      status: 'draft',
      items: [],
      subtotal: 0,
      discountAmount: 0,
      taxAmount: 0,
      total: 0,
      paidAmount: 0,
      paymentStatus: 'unpaid',
    }),
    prepare: (write) => write.service.prepareSalesDocument(write),
    // Its total or currency may have changed (a draft is still editable):
    // what its payments come to is settled again from the stored document.
    afterWrite: async ({ service, tx, input }) => {
      await service.settleSalesDocument(tx, toText(input.id));
    },
  },
  // A product is offered unless it is saved inactive; its SKU, customs code
  // and unit are checked in prepareProduct.
  products: {
    defaults: () => ({ active: true }),
    prepare: prepareProduct,
  },
  // A receipt: what came in, from which document, when. Its document is read
  // in preparePayment, which also takes its currency from it; the amount is
  // checked after the common fields.
  payments: {
    defaults: () => ({ method: 'bankTransfer' }),
    prepare: preparePayment,
    beforeWrite({ input }) {
      // Money received is kept at its cents, as every amount is, and is
      // more than nothing; the common fields already refused what is not a
      // number, or is negative or too large.
      input.amount = roundMoney(Number(input.amount));
      if (Number(input.amount) <= 0)
        throw new CrmError('invalidInput', 400, 'amount');
    },
    // The receipt it issued follows it (sales-documents.ts), and the
    // documents it names now and named before (settlement.ts) are settled
    // again from their payments, in this same transaction.
    afterWrite: async ({ service, tx, input, previous, now }) => {
      await service.syncPaymentReceipt(tx, input, previous, now);
      await settlePaymentDocuments(service, tx, input, previous);
    },
  },
  // A rate record: its currency (an offered one) and its date are checked
  // with the common fields; its rate is positive and within the settings'
  // bound, which a settings exchange rate is too.
  exchangeRates: {
    defaults: () => ({}),
    beforeWrite({ input }) {
      const rate = Number(input.rate);
      if (!Number.isFinite(rate) || rate <= 0 || rate > MAX_EXCHANGE_RATE)
        throw new CrmError('invalidInput', 400, 'rate');
    },
  },
};

// Holds every record a write links to before any of them is checked or the
// write is stored: the company, opportunity, contact and sales document it
// names, and each product its lines do. The ids come from what the request
// sends and from what the record held before, so an edit that moves a link
// holds both ends. They are taken in one order (by table, then id) so two
// writes touching the same records queue instead of each holding one the
// other wants; and a delete of a linked record, which holds the record
// itself first (CrmService.remove), waits here or is waited for: the check
// cannot pass just before the parent is deleted, leaving a child that names
// nothing.
async function lockReferences(
  tx: QueryAdapter,
  input: Row,
  previous?: CrmRecord,
): Promise<void> {
  const references = new Set<string>();
  const add = (table: string, value: unknown) => {
    const id = toText(value).trim();
    if (id) references.add(`${table}\u0000${id}`);
  };
  for (const values of previous ? [previous, input] : [input]) {
    add('crmCompanies', values.companyId);
    add('crmOpportunities', values.opportunityId);
    add('crmContacts', values.contactId);
    add('crmSalesDocuments', values.salesDocumentId);
    for (const line of array(values.items))
      add('crmProducts', object(line).productId);
  }
  for (const reference of [...references].sort()) {
    const [table, id] = reference.split('\u0000');
    await lockRow(tx, table, id);
  }
}

export async function prepareWrite(write: RecordWrite): Promise<void> {
  const { service, actor, entity, tx, input, previous, settings } = write;
  await lockReferences(tx, input, previous);
  const rules = writeRules[entity];
  await rules.prepare?.(write);
  const users = await service.users(actor);
  await checkOwner(write, users);
  validateFields(entity, input, previous, settings);
  if (input.companyId)
    await service.get(actor, 'companies', toText(input.companyId), tx);

  await rules.beforeWrite?.(write, users);
  for (const fileId of array(input.attachments))
    if (
      !array(previous?.attachments).includes(fileId) &&
      !(await service.canReadFile(actor, toText(fileId), tx))
    )
      throw new CrmError('notFound', 404);
}

async function checkOwner(
  { actor, entity, input, previous }: RecordWrite,
  users: Row[],
) {
  if (entity === 'leads' && input.ownerId === null) return;
  // An owner is someone who sells: an administrator runs the system and
  // is not a valid owner, even for records they create themselves. An
  // approval is the exception: its "owner" is whoever raised it. So is a
  // settings record (the exchange rates): whoever manages the settings owns
  // it, and need not sell.
  const owner = users.find(
    (u) =>
      u.id === input.ownerId &&
      !u.disabled &&
      (entity === 'approvals'
        ? array(u.roles).length
        : isSettingsEntity(entity) ||
          sellerRoles.some((r) => array(u.roles).includes(r))),
  );
  if (!owner) throw new CrmError('invalidOwner', 400, 'ownerId');
  if (
    input.ownerId !== actor.id &&
    input.ownerId !== previous?.ownerId &&
    !(await capability(actor, 'assign'))
  )
    throw new CrmError('forbidden', 403);
}

async function prepareLead({ actor, input, previous, now }: RecordWrite) {
  // A lead saved without an owner is in the lead pool (lead-pool.ts):
  // only someone who may assign records puts it there this way (the owner
  // releases theirs with a reason instead), and only an open lead; a
  // pooled lead stays pooled through an edit that leaves its owner alone.
  if (
    input.ownerId !== undefined &&
    input.ownerId !== null &&
    input.ownerId !== ''
  ) {
    input.pooledAt = null;
    return;
  }
  input.ownerId = null;
  if (!['new', 'working', 'nurturing'].includes(toText(input.status)))
    throw new CrmError('required', 400, 'ownerId');
  if (!previous || previous.ownerId) {
    if (!(await capability(actor, 'assign')))
      throw new CrmError('forbidden', 403);
    input.pooledAt = now;
  }
}

async function checkContactMove({ tx, input, previous }: RecordWrite) {
  if (!previous || previous.companyId === input.companyId) return;
  const used = await tx
    .selectFrom('crmOpportunities')
    .select('contacts')
    .where('companyId', '=', previous.companyId)
    .execute();
  if (
    used.some((r) =>
      array(r.contacts).some((c) => object(c).contactId === input.id),
    )
  )
    throw new CrmError('relatedRecords', 409);
}

async function clearOtherPrimaryContacts({ tx, input }: RecordWrite) {
  // A company has at most one primary contact: marking this one clears the
  // flag on its siblings in the same transaction, so the star on the company
  // page moves rather than multiplies.
  if (input.primary && input.companyId)
    await tx
      .updateTable('crmContacts')
      .set({ primary: false })
      .where('companyId', '=', toText(input.companyId))
      .where('id', '!=', toText(input.id))
      .execute();
}

async function nameOpportunity({
  service,
  actor,
  input,
  settings,
  tx,
}: RecordWrite) {
  // An opportunity saved without a name (through the API, a plan, an
  // import or a conversion that names none) is called as the forms suggest:
  // its company's name and "opportunity", in the CRM's working language.
  if (!input.name && input.companyId) {
    const suffix = aiTexts(aiLanguageOf(settings.aiLanguage)).opportunitySuffix;
    const company = toText(
      (await service.get(actor, 'companies', toText(input.companyId), tx)).name,
    );
    // A company name at the column's length keeps the suffix in it.
    input.name = `${company.slice(0, TEXT_LIMIT - suffix.length)}${suffix}`;
  }
}

async function checkOpportunityContacts({
  service,
  actor,
  input,
  tx,
}: RecordWrite) {
  const contacts = array(input.contacts);
  const ids = new Set<unknown>();
  for (const value of contacts) {
    const contact = object(value);
    if (ids.has(contact.contactId))
      throw new CrmError('invalidInput', 400, 'contacts');
    ids.add(contact.contactId);
    if (
      ![
        'decisionMaker',
        'champion',
        'evaluator',
        'influencer',
        'user',
        'blocker',
        'other',
      ].includes(toText(contact.role))
    )
      throw new CrmError('invalidInput', 400, 'contacts');
    const linked = await service.get(
      actor,
      'contacts',
      toText(contact.contactId),
      tx,
    );
    if (linked.companyId !== input.companyId)
      throw new CrmError('companyMismatch');
  }
  // A contact on an opportunity carries its role and nothing else.
  input.contacts = contacts.map((value) => {
    const contact = object(value);
    return { contactId: contact.contactId, role: contact.role };
  });
}

async function prepareOpportunity(write: RecordWrite) {
  const { service, actor, input, previous, now, tx } = write;
  if (!/^[A-Z]{3}$/.test(toText(input.currency)))
    throw new CrmError('invalidInput', 400, 'currency');
  // A deal's tasks were held with its company's people, so a deal
  // that has any stays with that company. Checked before the contacts,
  // which the page takes off the deal when it moves: this is the reason
  // a move with both cannot go ahead.
  if (
    previous &&
    previous.companyId !== input.companyId &&
    (await tx
      .selectFrom('crmTasks')
      .select('id')
      .where('opportunityId', '=', input.id)
      .executeTakeFirst())
  )
    throw new CrmError('opportunityHasTasks', 409);
  if (input.stage === 'lost' && !input.lostReason)
    throw new CrmError('required', 400, 'lostReason');
  if (input.stage === 'paused' && !input.pauseReason)
    throw new CrmError('required', 400, 'pauseReason');

  await checkOpportunityContacts(write);
  if (previous?.stage !== input.stage) {
    input.closedAt = ['won', 'lost'].includes(toText(input.stage)) ? now : null;
    if (input.stage === 'won') {
      const company = await service.get(
        actor,
        'companies',
        toText(input.companyId),
        tx,
      );
      await tx
        .updateTable('crmCompanies')
        .set({ status: 'customer', updatedAt: now })
        .where('id', '=', input.companyId)
        .execute();
      if (company.status !== 'customer')
        await service.history(
          tx,
          actor,
          'companies',
          toText(input.companyId),
          'status',
          company.status,
          'customer',
        );
    }
  }
}

async function prepareTask(
  { service, actor, tx, input, previous, supplied, now }: RecordWrite,
  users: Row[],
) {
  // A task may stand on its own: no record to link is required. Its
  // time is optional and has no end.
  if (input.opportunityId) {
    const opp = await service.get(
      actor,
      'opportunities',
      toText(input.opportunityId),
      tx,
    );
    if (input.companyId && opp.companyId !== input.companyId)
      throw new CrmError('companyMismatch');
    input.companyId = opp.companyId;
  }
  if (input.leadId) {
    const lead = await service.get(actor, 'leads', toText(input.leadId), tx);
    if (
      lead.status === 'converted' &&
      (!previous || previous.leadId !== input.leadId)
    )
      throw new CrmError('convertedReadOnly');
    // A task is about a lead, or about a company and its deal, not
    // both: a lead has neither until it is converted, when its tasks are
    // given the company and deal it became (conversion.ts).
    // Checked when the links are set, so a task linked both ways before
    // this rule can still be edited otherwise.
    if (
      lead.status !== 'converted' &&
      (input.companyId || input.opportunityId) &&
      ['leadId', 'companyId', 'opportunityId'].some((key) => key in supplied)
    )
      throw new CrmError('leadOrCompany');
    // A new lead is being worked once something has been done with it:
    // a task of it completed (as a comment or mail does).
    if (input.status === 'completed' && previous?.status !== 'completed')
      await service.leadWorked(tx, actor, toText(input.leadId), now);
  }
  if (
    array(input.internalParticipants).some(
      (userId) =>
        !users.some(
          (u) => u.id === userId && !u.disabled && array(u.roles).length,
        ),
    )
  )
    throw new CrmError('invalidOwner');
  if (input.status === 'completed' && previous?.status !== 'completed')
    input.completedAt = now;
  if (input.status !== 'completed') input.completedAt = null;
}

async function checkApproval({
  service,
  actor,
  tx,
  input,
  previous,
}: RecordWrite) {
  // The deal must be one the applicant may edit (their own, for a
  // salesperson); a deal they can only read gets a reason, not "not
  // found".
  try {
    await service.get(
      actor,
      'opportunities',
      toText(input.opportunityId),
      tx,
      'update',
    );
  } catch (error) {
    if (!(error instanceof CrmError && error.code === 'notFound')) throw error;
    await service.get(actor, 'opportunities', toText(input.opportunityId), tx);
    throw new CrmError('approvalOpportunity', 403, 'opportunityId');
  }
  if (input.approverId)
    await service.checkApprover(actor, toText(input.approverId), previous);
}

// A product (products in schema.ts): its SKU identifies it, trimmed and
// never empty; its customs code and unit are short labels, cleared when
// empty. Its price, stock and currency are checked with the common fields
// (a number 0 … 1e14, a currency the settings offer).
async function prepareProduct({ input, previous, tx }: RecordWrite) {
  // Stock is a count that starts at nothing: a new product without one
  // starts empty, and an edit that sends none keeps what it had (the
  // column is never null, so an empty value is no clearing).
  if (
    input.stockQuantity === undefined ||
    input.stockQuantity === null ||
    input.stockQuantity === ''
  )
    input.stockQuantity = previous?.stockQuantity ?? 0;
  if (input.sku === undefined || input.sku === null)
    throw new CrmError('required', 400, 'sku');
  if (typeof input.sku !== 'string')
    throw new CrmError('invalidInput', 400, 'sku');
  input.sku = input.sku.trim();
  if (!input.sku) throw new CrmError('required', 400, 'sku');
  for (const [key, limit] of [
    ['hsCode', HS_CODE_LIMIT],
    ['unit', UNIT_LIMIT],
  ] as const) {
    // Another type is the common fields' to refuse.
    if (typeof input[key] !== 'string') continue;
    const value = input[key].trim();
    if (value.length > limit) throw new CrmError('invalidInput', 400, key);
    input[key] = value || null;
  }
  // The SKU is unique (the table's index keeps it so): another product
  // holding it is a conflict on the field, as a taken document number.
  const held = await tx
    .selectFrom('crmProducts')
    .select('id')
    .where('sku', '=', input.sku)
    .executeTakeFirst();
  if (held && toText(held.id) !== toText(previous?.id))
    throw new CrmError('conflict', 409, 'sku');
}

// A payment (payments in schema.ts): the sales document it names must exist
// and be readable by its writer, as any record it links to; a company is
// checked with the common fields. A payment saved from a document without a
// currency takes the document's, and one saved from another document takes
// the new document's: the link is the source, an edit that leaves it alone
// changes nothing.
async function preparePayment({
  service,
  actor,
  tx,
  input,
  supplied,
  previous,
}: RecordWrite) {
  const id =
    typeof input.salesDocumentId === 'string'
      ? input.salesDocumentId.trim()
      : '';
  if (!id) return;
  const linked = toText(previous?.salesDocumentId) !== id;
  // A link the request gives is checked even when it is the one kept.
  if (!linked && supplied.salesDocumentId === undefined) return;
  const salesDocument = await service.get(actor, 'salesDocuments', id, tx);
  const gaveCurrency =
    supplied.currency !== undefined &&
    supplied.currency !== null &&
    supplied.currency !== '';
  if (!gaveCurrency && (!previous || linked))
    input.currency = salesDocument.currency;
}
