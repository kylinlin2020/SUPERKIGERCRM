import { createHash } from 'node:crypto';
import type { Row } from '@nocobase/db';
import { definitions, type Entity } from '../../providers/crm/schema.js';
import { volumes } from './volumes.js';

export const seed = 1367;
export const timestamp = '2026-12-17T10:00:00.000Z';
export const dates = { createdAt: timestamp, updatedAt: timestamp };

// The table and index are permanent addresses. Append new series instead
// of consuming one global random stream or renumbering existing records.
export function id(series: string, index = 0): string {
  const key = `p${seed}-${series}-${String(index).padStart(5, '0')}`;
  // Mail uses native UUID primary keys on PostgreSQL.
  if (!['mailbox', 'sender', 'inbox', 'mail'].includes(series)) return key;
  const hex = createHash('sha256').update(key).digest('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}
function random(series: string, index: number) {
  return createHash('sha256').update(id(series, index)).digest().readUInt32BE();
}
export function at(daysAgo: number) {
  return new Date(Date.parse(timestamp) - daysAgo * 86400000).toISOString();
}

export const identities = [
  ['admin', 'root'],
  ['manager', 'crm-sales-manager'],
  ['sales', 'crm-sales-representative'],
  ['partner', 'crm-sales-manager'],
].map(([key, role]) => {
  const username = 'perf_' + key;
  return {
    key,
    role,
    username,
    id: id(username),
    signIn: { email: username + '@example.test' },
  };
});
export const admin = identities[0].id;
const manager = identities[1].id;
const owner = (i: number) => identities[i % 4].id;
export const address = (i: number) => 'contact' + i + '@example.test';

export interface Series {
  table: string;
  count: number;
  row: (index: number) => Row;
}

const contact = (i: number) => i % volumes.contacts;
const company = (i: number) => id('companies', contact(i) % volumes.companies);
const deal = (i: number) => id('opportunities', i % volumes.opportunities);

function fields(entity: Entity, i: number, n: number): Row {
  switch (entity) {
    case 'companies':
      return {
        status: ['prospect', 'qualified', 'customer', 'inactive'][n % 4],
        source: 'website',
        industry: ['technology', 'retail', 'logistics'][n % 3],
        signalsCheckedAt: timestamp,
      };
    case 'contacts':
      return {
        companyId: company(i),
        gender: 'unknown',
        email: address(i),
        employed: true,
        primary: i < volumes.companies,
      };
    case 'leads': {
      const converted = i % 10 === 9;
      return {
        status: converted
          ? 'converted'
          : ['new', 'working', 'nurturing'][n % 3],
        source: ['partner', 'search', 'marketing', 'website'][n % 4],
        company: 'Performance companies ' + (i % volumes.companies),
        email: 'lead' + i + '@example.test',
        ownerId: i % 10 === 8 ? null : owner(i),
        pooledAt: i % 10 === 8 ? timestamp : null,
        convertedAt: converted ? timestamp : null,
        convertedCompanyId: converted ? company(i) : null,
        convertedContactId: converted ? id('contacts', contact(i)) : null,
        convertedOpportunityId: converted ? deal(i) : null,
      };
    }
    case 'opportunities': {
      const stage = [
        'proposal',
        'qualification',
        'contact',
        'validation',
        'negotiation',
        'contract',
        'won',
        'lost',
        'paused',
      ][i % 9];
      return {
        stage,
        companyId: company(i),
        amount: 1000 + (n % 100000),
        currency: 'USD',
        source: 'website',
        contacts: [
          { contactId: id('contacts', contact(i)), role: 'decisionMaker' },
        ],
        expectedCloseAt: at(30 - (n % 90)),
        lostReason: stage === 'lost' ? 'price' : null,
        pauseReason: stage === 'paused' ? 'budgetDeferred' : null,
        closedAt: ['won', 'lost'].includes(stage) ? timestamp : null,
      };
    }
    case 'tasks': {
      const status = ['open', 'open', 'completed', 'cancelled'][n % 4];
      const lead = i % 3 === 1;
      return {
        status,
        leadId: lead ? id('leads', i % volumes.leads) : null,
        companyId: lead ? null : company(i),
        opportunityId: lead ? null : deal(i),
        internalParticipants: [owner(i + 1)],
        completedAt: status === 'completed' ? timestamp : null,
        dueAt: at(30 - (n % 60)),
      };
    }
    case 'approvals':
      return {
        status: ['pending', 'draft', 'approved', 'rejected'][
          Math.floor(i / 4) % 4
        ],
        approverId: owner(i) === manager ? identities[3].id : manager,
        topic: ['discount', 'paymentTerms', 'contractTerms'][n % 3],
        opportunityId: deal(i),
      };
    case 'salesDocuments': {
      const subtotal = 100 + (n % 1000);
      return {
        kind: i % 2 ? 'proformaInvoice' : 'quotation',
        number: 'SD-PERF-' + String(i).padStart(5, '0'),
        status: ['draft', 'sent', 'accepted'][n % 3],
        currency: 'USD',
        opportunityId: deal(i),
        companyId: company(i),
        items: [
          { name: 'Item', quantity: 1, unitPrice: subtotal, amount: subtotal },
        ],
        subtotal,
        discountAmount: 0,
        taxAmount: 0,
        total: subtotal,
      };
    }
    // Not in volumes yet; kept so every object has its row shape.
    case 'products':
      return {
        sku: 'PERF-' + String(i).padStart(5, '0'),
        spec: 'Spec ' + (n % 5),
        hsCode: '8471300000',
        unit: 'PCS',
        currency: 'USD',
        unitPrice: 10 + (n % 100),
        active: true,
      };
    case 'payments':
      return {
        amount: 100 + (n % 1000),
        currency: 'USD',
        method: ['bankTransfer', 'cash', 'letterOfCredit', 'other'][n % 4],
        receivedAt: at(n % 30),
        salesDocumentId: null,
        companyId: company(i),
        reference: 'PERF-' + String(i).padStart(5, '0'),
      };
    // Not in volumes yet; kept so every object has its row shape.
    case 'exchangeRates':
      return {
        currency: ['USD', 'EUR', 'GBP'][n % 3],
        rate: 1 + (n % 1000) / 100,
        effectiveAt: at(n % 30),
        source: 'manual',
      };
  }
}

export function business(): Series[] {
  const tables: Series[] = [];
  for (const entity of Object.keys(volumes) as Entity[]) {
    const count = volumes[entity as keyof typeof volumes];
    const name = (i: number) => 'Performance ' + entity + ' ' + i;
    const created = (i: number) => at(31 + (random(entity, i) % 300));
    tables.push({
      table: definitions[entity].table,
      count,
      row: (i) => ({
        id: id(entity, i),
        name: name(i),
        ownerId: owner(i),
        createdById: owner(i),
        createdAt: created(i),
        updatedAt: timestamp,
        ...fields(entity, i, random(entity, i)),
      }),
    });
    tables.push({
      table: 'crmHistory',
      count: 2 * count,
      row: (index) => {
        const i = index % count;
        const comment = index >= count;
        return {
          id: id('history-' + entity, index),
          entity,
          recordId: id(entity, i),
          actorId: owner(i),
          action: comment ? 'comment' : 'created',
          createdAt: comment ? timestamp : created(i),
          changes: comment
            ? { text: 'Follow up on ' + name(i) }
            : { name: name(i) },
        };
      },
    });
  }
  tables.push(
    {
      table: 'crmSignalChecks',
      count: volumes.companies,
      row: (i) => ({
        id: id('check', i),
        companyId: company(i),
        trigger: 'daily',
        status: 'found',
        found: 1,
        followUps: 0,
        createdAt: timestamp,
      }),
    },
    {
      table: 'crmSignals',
      count: volumes.companies,
      row: (i) => ({
        id: id('signal', i),
        companyId: company(i),
        checkId: id('check', i),
        type: 'funding',
        title: 'Funding round ' + i,
        occurredOn: timestamp.slice(0, 10),
        sources: [],
        eventKey: id('event', i),
        status: 'new',
        ...dates,
      }),
    },
  );
  return tables;
}
