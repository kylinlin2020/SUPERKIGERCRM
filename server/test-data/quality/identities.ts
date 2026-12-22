/**
 * The people of the quality dataset (APP_TEST_DATA=quality) and the
 * permission boundaries they stand on either side of. The CRM's model
 * (server/providers/crm/resources.ts): every salesperson views every record;
 * a sales representative edits only what they own and deletes only their own
 * approval drafts; a sales manager edits everything, deletes only what they
 * created, and assigns, approves and exports; the administrator is the root
 * set; a person with only Member has no business access at all. Each
 * identity is the nearest outsider of the next.
 */
import type { Entity } from '../../providers/crm/schema.js';

export const QUALITY_SEED = 7301;

export interface QualityIdentitySpec {
  /** The name the manifest's read and write lists use. */
  readonly key: string;
  /** Its role keys in the CRM's role scope (`member` only for no business role). */
  readonly roles: readonly string[];
  /** Whether it owns a share of the business records. */
  readonly owns: boolean;
  readonly purpose: string;
}

export const QUALITY_IDENTITIES: readonly QualityIdentitySpec[] = [
  {
    key: 'administrator',
    roles: ['root'],
    owns: false,
    purpose: 'Administrator (root): every record and every settings page.',
  },
  {
    key: 'manager',
    roles: ['crm-sales-manager'],
    owns: true,
    purpose:
      'Sales manager: edits every record, deletes only what they created, assigns, approves and exports.',
  },
  {
    key: 'otherManager',
    roles: ['crm-sales-manager'],
    owns: true,
    purpose:
      'A second sales manager: the nearest outsider for deleting what the first manager created.',
  },
  {
    key: 'representative',
    roles: ['crm-sales-representative'],
    owns: true,
    purpose:
      'Sales representative: views every record, edits only their own, deletes only their own approval drafts.',
  },
  {
    key: 'otherRepresentative',
    roles: ['crm-sales-representative'],
    owns: true,
    purpose:
      'A second sales representative: reads the first one’s records but may not change them; the two test each other’s personal data.',
  },
  {
    key: 'member',
    roles: ['member'],
    owns: false,
    purpose: 'Member only: signs in but holds no CRM business access.',
  },
];

/** The records each owner gets, in the order their relations need. */
export const QUALITY_ENTITIES: readonly Entity[] = [
  'companies',
  'contacts',
  'leads',
  'opportunities',
  'tasks',
  'approvals',
];

/** The operations that end the acting session, each given its own person. */
export const QUALITY_DISPOSABLE_OPERATIONS = [
  'POST /api/auth/sign-out',
  'POST /api/auth/change-password',
  'POST /api/auth/revoke-sessions',
  'POST /api/auth/revoke-other-sessions',
  'POST /api/users/{userId}/resetPassword',
  'POST /api/users/{userId}/revokeSessions',
  'POST /api/users/{userId}/disable',
  'DELETE /api/users/{userId}',
] as const;

const readers = QUALITY_IDENTITIES.filter((spec) => spec.key !== 'member').map(
  (spec) => spec.key,
);
const managers = QUALITY_IDENTITIES.filter((spec) =>
  spec.roles.includes('crm-sales-manager'),
).map((spec) => spec.key);

/** Who may read a record: everyone with a CRM role. */
export function readersOf(): string[] {
  return [...readers];
}

/**
 * Who may edit a record `owner` owns: the administrator, every manager and
 * its owner; an approval only its applicant, while it is a draft or
 * withdrawn (CrmService.save), whatever the permission sets grant.
 */
export function editorsOf(owner: string, entity: Entity): string[] {
  if (entity === 'approvals') return [owner];
  return [...new Set(['administrator', ...managers, owner])];
}

/**
 * Who may delete a record `owner` created: the administrator, its creator
 * when a manager, and its owner for an approval when a representative.
 */
export function deletersOf(owner: string, entity: Entity): string[] {
  const keys = ['administrator'];
  if (managers.includes(owner)) keys.push(owner);
  else if (entity === 'approvals') keys.push(owner);
  return keys;
}

export const QUALITY_AUTHENTICATION = {
  password: {
    method: 'POST',
    path: '/api/auth/sign-in/email',
    body: { email: '{email}', password: '{password}' },
    secretEnv: 'QUALITY_SEED_PASSWORD',
  },
  session: { path: '/api/auth/get-session' },
  document: { path: '/api/swagger', identity: 'administrator' },
  /** Held by every signed-in person (crm-agents/gate.ts): it says only that a route needs a sign-in. */
  signedInActions: ['crm.colleagues/view'],
};
