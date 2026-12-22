import { randomUUID } from 'node:crypto';
import type { DatabaseConnection, QueryAdapter, Row } from '@nocobase/db';
import type { CrmService } from './service.js';
import { CrmError, toText, type CrmRecord } from './schema.js';
import {
  capability,
  requireCapability,
  crmActor,
  type Actor,
} from './authorization.js';
import { jsonValue } from './values.js';
import {
  configurationGroup,
  LifecycleError,
  ParameterConfigurationError,
  type JsonValue,
  type LifecycleParameterStore,
  type ReviewerSelection,
} from '@nocobase/lifecycle';
import {
  APPROVAL_LIFECYCLE,
  approverParameterGroup,
  type ApprovalParameters,
} from '../../lifecycles/approvals.js';
import {
  LIFECYCLE_PARAMETER_SCOPE,
  lifecycleParameterStore,
} from '../lifecycles.js';
import {
  approverRule,
  approverRuleInput,
  resolveApprovers,
  type ApproverRuleInput,
} from './approvers.js';

// Settings → Approval process: the approver rule as roles and people, the
// version it is at (0 while it is the default), who saved it and when, and
// the users it names now.
export interface ApproverRuleView extends ApproverRuleInput {
  revision: number;
  updatedById: string | null;
  updatedAt: string | null;
  approvers: string[];
}

export class CrmApprovals {
  // The versions of what an administrator sets on a lifecycle: the
  // approver rule.
  private readonly parameters: LifecycleParameterStore;

  constructor(private readonly service: CrmService) {
    this.parameters = lifecycleParameterStore(service.database);
  }

  async withApprovers(
    listed: { id: string; roles: string[]; disabled: boolean }[],
    capable: ReadonlySet<string>,
  ): Promise<Row[]> {
    // An approver is whom the approver rule names (Settings → Approval
    // process; the sales managers until an administrator sets it), active
    // and holding the approve capability. Administrators hold it for the
    // system's sake, but are offered only when the rule names them.
    const approvers = await this.approvers(listed, capable);
    const result = listed.map((user) => ({
      ...user,
      canApprove: approvers.has(user.id),
    }));
    this.approveCapable.set(result, capable);
    return result;
  }
  // Who of a list `users` returned holds `approve`, whatever the rule names:
  // read with the list, before a transaction opens, so an approval's own
  // rule can be applied inside one (checkApprover).
  private readonly approveCapable = new WeakMap<
    readonly Row[],
    ReadonlySet<string>
  >();
  // The approver rule as it stands: the administrator's latest version, or
  // the lifecycle's default. A new approval freezes it when it is created.
  private async currentApproverRule(): Promise<readonly ReviewerSelection[]> {
    const values = (await this.service.lifecycles.resolveParameters(
      APPROVAL_LIFECYCLE,
      { record: null, purpose: 'preview', transactionHandle: undefined },
    )) as ApprovalParameters;
    return values.approverRule;
  }
  // The rule an existing approval was created under (its parameter
  // snapshot), read in the transaction it is checked in.
  private async approvalApproverRule(
    record: CrmRecord,
    transaction: unknown,
  ): Promise<readonly ReviewerSelection[]> {
    const values = (await this.service.lifecycles.resolveParameters(
      APPROVAL_LIFECYCLE,
      {
        record: { ...record, id: toText(record.id) },
        purpose: 'preview',
        transactionHandle: transaction,
      },
    )) as ApprovalParameters;
    return values.approverRule;
  }
  private async approvers(
    users: readonly { id: string; roles: string[]; disabled: boolean }[],
    capable: ReadonlySet<string>,
    rule?: readonly ReviewerSelection[],
  ): Promise<ReadonlySet<string>> {
    return resolveApprovers(
      rule ?? (await this.currentApproverRule()),
      users,
      async (id) => capable.has(id),
    );
  }
  // Settings → Approval process: who may approve, with the version it is at,
  // who set it and when, and the people it names now.
  async approverRuleView(actor: Actor): Promise<ApproverRuleView> {
    await requireCapability(actor, 'manage', 'settings');
    const [version, users] = await Promise.all([
      this.parameters.readConfiguration(
        LIFECYCLE_PARAMETER_SCOPE,
        APPROVAL_LIFECYCLE,
      ),
      this.service.users(actor),
    ]);
    const rule = await this.currentApproverRule();
    return {
      ...approverRuleInput(rule),
      revision: version?.revision ?? 0,
      updatedById: version?.actorId ?? null,
      updatedAt: version?.at ?? null,
      approvers: users.filter((u) => u.canApprove).map((u) => toText(u.id)),
    };
  }
  // A new version of the rule, made from the version the page showed
  // (`revision`): one saved meanwhile by someone else is a conflict, and a
  // request sent again under the same id saves nothing twice. A rule naming
  // nobody who may approve is refused, since no request could then be
  // submitted.
  async saveApproverRule(
    actor: Actor,
    input: ApproverRuleInput & { revision: number; requestId: string },
  ): Promise<ApproverRuleView> {
    await requireCapability(actor, 'manage', 'settings');
    const users = await this.service.users(actor);
    const rule = approverRule(input, new Set(users.map((u) => toText(u.id))));
    if (!(await this.approverIds(users, rule)).size)
      throw new CrmError('noApprovers', 400, 'roles');
    try {
      // One revision for the whole definition, under its name, as the
      // runtime reads it when an approval is created.
      await this.parameters.save({
        scope: LIFECYCLE_PARAMETER_SCOPE,
        group: configurationGroup(APPROVAL_LIFECYCLE, [approverParameterGroup]),
        values: { approverRule: rule as unknown as JsonValue },
        expectedRevision: input.revision,
        requestId: input.requestId,
        actorId: actor.id,
        at: new Date().toISOString(),
      });
    } catch (error) {
      if (!(error instanceof ParameterConfigurationError)) throw error;
      throw error.code === 'CONFIGURATION_INVALID'
        ? new CrmError('invalidInput', 400, 'roles')
        : new CrmError('conflict', 409);
    }
    return this.approverRuleView({ ...actor, users: undefined });
  }

  async create(actor: Actor, values: Row) {
    if (!actor.transaction)
      throw new Error('An approval is created only within CrmService.mutate.');
    await this.service.lifecycles
      .create(APPROVAL_LIFECYCLE, values, {
        actor: { id: actor.id },
        transaction: actor.transaction,
      })
      .catch((error: unknown) => {
        throw lifecycleRefusal(error);
      });
  }
  // Who of `users` (a list `users` returned) the rule names, active and
  // holding `approve`.
  private async approverIds(
    users: readonly Row[],
    rule: readonly ReviewerSelection[],
  ): Promise<ReadonlySet<string>> {
    let capable = this.approveCapable.get(users);
    if (!capable) {
      const holders = new Set<string>();
      for (const user of users)
        if (
          await capability(
            crmActor(this.service.authz, { id: toText(user.id) }),
            'approve',
          )
        )
          holders.add(toText(user.id));
      capable = holders;
    }
    return this.approvers(
      users.map((u) => ({
        id: toText(u.id),
        roles: u.roles as string[],
        disabled: u.disabled === true,
      })),
      capable,
      rule,
    );
  }
  async checkApprover(
    actor: Actor,
    id: string,
    approval?: CrmRecord,
  ): Promise<void> {
    // The same rule the pickers apply (approverChoices in
    // client/components/crm/approver-choices.ts): an active user the approver
    // rule names who holds `approve`, and oneself only when no one else is.
    // A new approval is checked against the rule in force, which its
    // creation freezes; an existing one against the rule it was created
    // under (its parameter snapshot).
    const users = await this.service.users(actor);
    const named = approval
      ? await this.approverIds(
          users,
          await this.approvalApproverRule(approval, actor.transaction),
        )
      : new Set(users.filter((u) => u.canApprove).map((u) => toText(u.id)));
    const approvers = users.filter(
      (u) => !u.disabled && named.has(toText(u.id)),
    );
    if (!approvers.some((u) => u.id === id))
      throw new CrmError('invalidApprover');
    if (id === actor.id && approvers.some((u) => u.id !== actor.id))
      throw new CrmError('selfApproval');
  }
  async approvalAction(
    actor: Actor,
    id: string,
    action: string,
    comment = '',
    tx?: QueryAdapter,
  ): Promise<CrmRecord> {
    if (!tx)
      return this.service.mutate(actor, (prepared, query) =>
        this.approvalAction(prepared, id, action, comment, query),
      );
    const record = await this.service.get(actor, 'approvals', id, tx);
    const now = new Date().toISOString();
    let status: string;
    if (action === 'submit') {
      if (
        record.ownerId !== actor.id ||
        !['draft', 'withdrawn'].includes(toText(record.status))
      )
        throw new CrmError('approvalLocked', 409);
      await this.service.get(
        actor,
        'opportunities',
        toText(record.opportunityId),
        tx,
        'update',
      );
      if (!record.approverId) throw new CrmError('required', 400, 'approverId');
      await this.checkApprover(actor, toText(record.approverId), record);
      status = 'pending';
    } else if (action === 'withdraw') {
      if (record.ownerId !== actor.id || record.status !== 'pending')
        throw new CrmError('approvalLocked', 409);
      status = 'withdrawn';
    } else {
      if (!['approve', 'reject'].includes(action))
        throw new CrmError('invalidInput');
      await requireCapability(actor, 'approve');
      // Their own request too, when they were its approver: checkApprover
      // let them be chosen only while no one else could approve.
      if (record.approverId !== actor.id || record.status !== 'pending')
        throw new CrmError('forbidden', 403);
      status = action === 'approve' ? 'approved' : 'rejected';
    }
    // The state moves by the approvals' lifecycle (server/lifecycles/
    // approvals.ts), in this transaction: it writes the status with the
    // dates and comment the transition sets, logs the transition, and
    // refuses one the approval was moved past meanwhile.
    if (!actor.transaction)
      throw new Error('An approval moves only within CrmService.mutate.');
    try {
      await this.service.lifecycles.fire(APPROVAL_LIFECYCLE, id, action, {
        actor: { id: actor.id },
        input: ['approve', 'reject'].includes(action) ? { comment } : {},
        transaction: actor.transaction,
      });
    } catch (error) {
      throw lifecycleRefusal(error);
    }
    // A decision's comment is told on its entry in the timeline, where the
    // approval page shows it.
    const decisionComment = ['approve', 'reject'].includes(action)
      ? comment.slice(0, 10000).trim()
      : '';
    await this.service.history(
      tx,
      actor,
      'approvals',
      id,
      'status',
      record.status,
      status,
      decisionComment ? { decisionComment } : undefined,
    );
    // A decision on an approval a sales document was submitted for writes
    // back to it (sales-documents.ts): approved accepts it, rejected
    // rejects it, and a withdrawal puts it back in draft. Only this path
    // triggers it, and the document's write is the system's, in this
    // transaction: the decider's permission on the document is not asked.
    if (['approved', 'rejected', 'withdrawn'].includes(status)) {
      const linked = await tx
        .selectFrom('crmApprovals')
        .select('salesDocumentId')
        .where('id', '=', id)
        .executeTakeFirst();
      const salesDocumentId = toText(linked?.salesDocumentId);
      if (salesDocumentId)
        await this.service.salesDocumentApprovalOutcome(
          tx,
          actor,
          salesDocumentId,
          status,
          id,
        );
    }
    if (status !== 'pending')
      await this.retireReviews(tx, id, status, actor.id, now);
    const changed = await this.service.get(actor, 'approvals', id, tx);
    // The message is sent once the change is committed: a submission or
    // withdrawal to the approver, a decision to the applicant.
    this.service.afterCommit(actor, () =>
      this.service.notifyApproval(actor, changed),
    );
    // A withdrawal counts too: it may be the last of those submitted
    // together to leave the queue (index.ts follows the deal up then).
    if (['approved', 'rejected', 'withdrawn'].includes(status) && !actor.quiet)
      this.service.afterCommit(actor, async () =>
        this.service.approvalDecided?.(actor, changed),
      );
    if (status === 'pending' && !actor.quiet)
      this.service.afterCommit(actor, async () =>
        this.service.approvalSubmitted?.(actor, changed),
      );
    return changed;
  }

  // Decided or withdrawn, a review still waiting has nothing left to decide
  // (approval-review.ts); a review's own decision marks it after. It keeps
  // what became of the approval, by whom and when, so the approver's Waiting
  // on me still shows it, among those handled, rather than losing it without
  // a word.
  private async retireReviews(
    tx: QueryAdapter,
    id: string,
    status: string,
    byId: string,
    now: string,
  ): Promise<void> {
    for (const row of await tx
      .selectFrom('crmHistory')
      .select(['id', 'ai'])
      .where('entity', '=', 'approvals')
      .where('recordId', '=', id)
      .where('action', '=', 'ai')
      .where('aiStatus', 'in', ['pending', 'running'])
      .execute())
      await tx
        .updateTable('crmHistory')
        .set({
          aiStatus: 'superseded',
          ai: JSON.stringify({
            ...((jsonValue(row.ai) ?? {}) as Row),
            approvalOutcome: status,
            retiredAt: now,
            retiredById: byId,
          }),
        })
        .where('id', '=', row.id)
        .execute();
  }

  // The system withdrawing an approval whose sales document expired: the
  // daily expiry pass (sales-documents.ts) calls it once the document's
  // validity date and the week after it have passed. The approvals'
  // lifecycle v1 is frozen and lets only the applicant withdraw, so the
  // system fires the same withdraw transition under the applicant's
  // identity marked as the system's, and keeps the move in the CRM's own
  // timeline as the system's, with its reason. A review waiting is retired
  // as a person's withdrawal retires it. Answers the approval as it now
  // reads, or undefined when someone else moved it meanwhile (their move
  // stands).
  async systemWithdraw(
    id: string,
    reason: Row,
    connection: DatabaseConnection,
  ): Promise<CrmRecord | undefined> {
    const query = connection.query;
    const record = await query
      .selectFrom('crmApprovals')
      .select(['id', 'status', 'ownerId'])
      .where('id', '=', id)
      .executeTakeFirst();
    if (!record || toText(record.status) !== 'pending') return undefined;
    const now = new Date().toISOString();
    try {
      await this.service.lifecycles.fire(APPROVAL_LIFECYCLE, id, 'withdraw', {
        actor: { id: toText(record.ownerId), system: true },
        requestId: `system-expiry:${id}`,
        transaction: connection,
      });
    } catch (error) {
      // A person decided or withdrew it meanwhile: their move stands.
      if (
        error instanceof LifecycleError &&
        ['CONFLICT', 'INVALID_STATE'].includes(error.code)
      )
        return undefined;
      throw lifecycleRefusal(error);
    }
    await query
      .insertInto('crmHistory')
      .values({
        id: randomUUID(),
        entity: 'approvals',
        recordId: id,
        actorId: 'system',
        action: 'status',
        fromValue: 'pending',
        toValue: 'withdrawn',
        changes: JSON.stringify(reason),
        previous: null,
        source: null,
        origin: null,
        createdAt: now,
      })
      .execute();
    await this.retireReviews(query, id, 'withdrawn', 'system', now);
    return await query
      .selectFrom('crmApprovals')
      .select(['id', 'name', 'status', 'ownerId', 'approverId', 'updatedAt'])
      .where('id', '=', id)
      .executeTakeFirst<CrmRecord>();
  }
}

// A transition the approvals' lifecycle refused, in the CRM's own terms, as
// the checks before it answer: a guard's refusal by the code it gives (an
// applicant's lock, an approver's place, the approver to choose), a state
// the approval has left as locked, a concurrent change as a conflict.
// CrmService.approvalAction checks first, so these are what slipped past.
function lifecycleRefusal(error: unknown): unknown {
  if (!(error instanceof LifecycleError)) return error;
  const code = error.blockers[0]?.code;
  if (error.code === 'GUARD_REJECTED')
    return code === 'required'
      ? new CrmError('required', 400, 'approverId')
      : code === 'approvalLocked'
        ? new CrmError('approvalLocked', 409)
        : new CrmError('forbidden', 403);
  if (error.code === 'INVALID_STATE')
    return new CrmError('approvalLocked', 409);
  if (error.code === 'CONFLICT') return new CrmError('conflict', 409);
  if (error.code === 'RECORD_NOT_FOUND') return new CrmError('notFound', 404);
  return error;
}
