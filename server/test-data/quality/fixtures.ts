import { createHash } from 'node:crypto';
import {
  definitions,
  stages,
  type Entity,
} from '../../providers/crm/schema.js';
import type { Row } from '@nocobase/db';
import { QUALITY_SEED } from './identities.js';
import type { QualityState } from './seed.js';

export const timestamp = '2026-01-12T10:00:00.000Z';
export function fixtureId(key: string): string {
  const hex = createHash('sha256')
    .update(`${QUALITY_SEED}:${key}`)
    .digest('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

export const qualityMarker = (entity: string, owner: string, kind = '') =>
  `QUALITY-${QUALITY_SEED}-${entity.toUpperCase()}-${owner.toUpperCase()}${kind ? `-${kind.toUpperCase()}` : ''}`;

/** The original owner and spare records keep their names and relationships. */
export function qualityValues(
  entity: Entity,
  owner: string,
  ownerId: string,
  created: Partial<Record<Entity, string>>,
  kind = '',
): Row {
  const values: Row = { name: qualityMarker(entity, owner, kind) };
  for (const field of definitions[entity].fields) {
    if (field.key === 'name') continue;
    if (field.key === 'ownerId') values.ownerId = ownerId;
    else if (!field.required) continue;
    else if (field.type === 'select' && field.options?.length)
      values[field.key] = field.options[0];
    else if (field.relation === 'companies' && created.companies)
      values[field.key] = created.companies;
    else if (field.relation === 'opportunities' && created.opportunities)
      values[field.key] = created.opportunities;
    else if (field.relation === 'users') values[field.key] = ownerId;
    // A yes-or-no the form asks for (a contact's employment): yes.
    else if (field.type === 'boolean') values[field.key] = true;
    else
      throw new Error(
        `Quality test data has no value for the required ${entity}.${field.key}.`,
      );
  }
  return values;
}

export interface Fixture {
  entity: Entity;
  owner: string;
  kind: string;
  row: Row & { id: string; name: string };
}

export function record(
  state: QualityState,
  entity: Entity,
  owner: string,
  kind: string,
  fields: Row = {},
  existingId?: string,
): Fixture {
  const ownerId = state.identities[owner];
  const name = qualityMarker(entity, owner, kind);
  return {
    entity,
    owner,
    kind: kind || 'main',
    row: {
      ...qualityValues(entity, owner, ownerId, state.records[owner], kind),
      id: existingId ?? fixtureId(name),
      name,
      ownerId,
      createdById: ownerId,
      createdAt: timestamp,
      updatedAt: timestamp,
      ...(entity === 'approvals' ? { status: 'draft' } : {}),
      ...(entity === 'contacts' ? { employed: true } : {}),
      ...(entity === 'opportunities' ? { contacts: [] } : {}),
      ...(entity === 'tasks' ? { internalParticipants: [] } : {}),
      ...fields,
    },
  };
}

// The same fixture descriptions drive inserts, isolation checks and the
// manifest. No service call here starts a follow-up, a reminder or a delivery.
export function scenarios(state: QualityState): Fixture[] {
  const rep = 'representative';
  const main = state.records[rep];
  const users = state.identities;
  const pipeline = stages.map((stage, index) =>
    record(state, 'opportunities', rep, stage, {
      stage,
      amount: (index + 1) * 1000,
      contacts: [{ contactId: main.contacts, role: 'decisionMaker' }],
      ...(stage === 'lost' ? { lostReason: 'price' } : {}),
      ...(stage === 'paused' ? { pauseReason: 'budgetDeferred' } : {}),
      ...(['won', 'lost'].includes(stage) ? { closedAt: timestamp } : {}),
    }),
  );
  return [
    ...pipeline,
    record(state, 'leads', 'manager', 'pool', {
      ownerId: null,
      pooledAt: timestamp,
    }),
    record(state, 'leads', rep, 'converted', {
      status: 'converted',
      convertedAt: timestamp,
      convertedCompanyId: main.companies,
      convertedContactId: main.contacts,
      convertedOpportunityId: main.opportunities,
    }),
    record(state, 'tasks', rep, 'shared', {
      companyId: main.companies,
      opportunityId: main.opportunities,
      internalParticipants: [users.otherRepresentative],
      createdById: users.manager,
    }),
    record(state, 'tasks', rep, 'completed', {
      leadId: main.leads,
      status: 'completed',
      completedAt: timestamp,
    }),
    ...['approve', 'reject', 'withdraw', 'approved', 'rejected'].map((kind) => {
      const ended = kind === 'approved' || kind === 'rejected';
      return record(state, 'approvals', rep, kind, {
        approverId: users.manager,
        submittedAt: timestamp,
        status: ended ? kind : 'pending',
        ...(ended ? { decidedAt: timestamp } : {}),
      });
    }),
  ];
}
