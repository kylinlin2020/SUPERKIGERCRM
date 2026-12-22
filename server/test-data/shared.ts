import type { Application } from '@nocobase/app-server/application';
import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import { authenticationToken } from '@nocobase/app-plugin-authentication/server';
import type { DatabaseConnection, Row } from '@nocobase/db';
import type { LifecycleRuntime } from '@nocobase/lifecycle';
import { createCrmUserRoleScope } from '../providers/crm/user-roles.js';
import { APPROVAL_LIFECYCLE } from '../lifecycles/approvals.js';

export const relatedTables = [
  'crmPlans',
  'crmPlanRows',
  'crmFiles',
  'crmFileUploads',
  'crmSignals',
  'crmSignalChecks',
  'crmAiWatches',
  'crmWaNumbers',
  'crmWaContacts',
  'crmWaConversations',
  'crmWaMessages',
  'crmWaInbox',
  'crmWaIdentities',
  'mailAccounts',
  'mailMessages',
  'mailFolders',
  'mailSubmissions',
  'mailOutbox',
  'agConversations',
  'agConversationMessages',
  'agRuns',
  'agRunRequests',
  'notificationDispatches',
  'notificationInAppItems',
  'notificationDeliveries',
  'notificationDeliveryAttempts',
];

export async function testUserFactory(
  app: Application,
  connection: DatabaseConnection,
  password: string,
  fixtureId: (key: string) => string,
  prefix: string,
  timestamp: string,
) {
  const { query } = connection;
  const roles = createCrmUserRoleScope(
    app.container.resolve(authorizationToken),
  );
  const auth = (await app.container
    .resolve(authenticationToken)
    .administrationContext()) as {
    password: { hash(value: string): Promise<string> };
  };
  // The managed-user API allocates IDs. Insert only these isolated credential
  // accounts with the native password hasher and CRM role scope, in the same
  // transaction as the fixture rows. No invitations or delivery hooks run.
  return async function createPerson(name: string, grants: readonly string[]) {
    const id = fixtureId(name);
    const dates = {
      createdAt: new Date(timestamp),
      updatedAt: new Date(timestamp),
    };
    await query
      .insertInto('user')
      .values({
        id,
        name: `${prefix}-${name}`,
        username: name,
        email: `${name}@example.test`,
        emailVerified: false,
        ...dates,
      })
      .execute();
    await query
      .insertInto('account')
      .values({
        id: fixtureId('account:' + name),
        accountId: id,
        providerId: 'credential',
        userId: id,
        password: await auth.password.hash(password),
        ...dates,
      })
      .execute();
    await roles.replace(id, [...grants], connection);
    return id;
  };
}

export async function createApproval(
  connection: DatabaseConnection,
  runtime: LifecycleRuntime,
  row: Row & { id: string; name: string },
) {
  // Creation binds the lifecycle definition and snapshots the approver rule.
  // Fire its transitions without invoking the CRM's notification handlers.
  const {
    status,
    submittedAt: _submitted,
    decidedAt: _decided,
    ...values
  } = row;
  const applicant = {
    actor: { id: String(row.ownerId) },
    transaction: connection,
  };
  await runtime.create(APPROVAL_LIFECYCLE, values, applicant);
  if (status !== 'draft')
    await runtime.fire(APPROVAL_LIFECYCLE, row.id, 'submit', applicant);
  if (status === 'approved' || status === 'rejected')
    await runtime.fire(
      APPROVAL_LIFECYCLE,
      row.id,
      status === 'approved' ? 'approve' : 'reject',
      {
        actor: { id: String(row.approverId) },
        transaction: connection,
        input: { comment: row.name },
      },
    );
}
