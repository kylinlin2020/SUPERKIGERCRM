import { toText } from '../../../server/providers/crm/schema.js';
import { lifecycleParameterStore } from '../../../server/providers/lifecycles.js';
import { describe, expect, it } from 'vitest';
import { roleKey } from '../../../server/providers/crm/authorization.js';
import { salesGrant } from '../../../server/providers/crm/resources.js';
import { CrmService } from '../../../server/providers/crm/service.js';
import {
  actor,
  authorization,
  database,
  request,
  sentAbout,
  service,
  startCrmServer,
} from '../../helpers/crm-server.js';

startCrmServer();

describe('CRM API security and domain rules', () => {
  it('enforces approval ownership, lock states, assigned approver and self approval only without another approver', async () => {
    const company = await service.save(actor('rep'), 'companies', {
      name: 'Approval company',
    });
    const opportunity = await service.save(actor('rep'), 'opportunities', {
      name: 'Approval deal',
      companyId: company.id,
    });
    const approval = await service.save(actor('rep'), 'approvals', {
      name: 'Discount request',
      opportunityId: opportunity.id,
      topic: 'discount',
      description: 'Terms',
      approverId: 'manager',
    });
    await service.approvalAction(actor('rep'), approval.id, 'submit');
    // Mine is the approvals I asked for or decide.
    const involving = async (involvedId: string) =>
      (
        await service.list(actor('admin'), 'approvals', {
          involvedId,
          pageSize: 500,
        })
      ).data.map((r) => r.id);
    expect(await involving('rep')).toContain(approval.id);
    expect(await involving('manager')).toContain(approval.id);
    expect(await involving('admin')).not.toContain(approval.id);
    const mayApprove = async (user: string, id: string) =>
      (await service.detail(actor(user), 'approvals', id)).permissions.approve;
    expect(await mayApprove('manager', approval.id)).toBe(true);
    expect(await mayApprove('admin', approval.id)).toBe(false);
    await expect(
      service.save(
        actor('rep'),
        'approvals',
        { description: 'Changed' },
        approval.id,
      ),
    ).rejects.toMatchObject({ code: 'approvalLocked' });
    await expect(
      service.approvalAction(actor('admin'), approval.id, 'approve'),
    ).rejects.toMatchObject({ code: 'forbidden' });
    expect(
      (
        await service.approvalAction(
          actor('manager'),
          approval.id,
          'approve',
          'Approved',
        )
      ).status,
    ).toBe('approved');
    // The decision's comment is told on its entry in the approval's
    // timeline.
    const decision = (
      await service.historyOf(actor('manager'), 'approvals', approval.id)
    ).data.find((entry) => entry.toValue === 'approved');
    expect(decision?.changes).toEqual({ decisionComment: 'Approved' });
    await expect(
      service.approvalAction(actor('manager'), approval.id, 'reject'),
    ).rejects.toMatchObject({ code: 'forbidden' });
    // The only one who may approve may choose themselves, and decide.
    const own = await service.save(actor('manager'), 'approvals', {
      name: 'Self',
      opportunityId: opportunity.id,
      topic: 'discount',
      description: 'Terms',
      approverId: 'manager',
    });
    await service.approvalAction(actor('manager'), toText(own.id), 'submit');
    expect(await mayApprove('manager', own.id)).toBe(true);
    expect(
      (
        await service.approvalAction(
          actor('manager'),
          toText(own.id),
          'approve',
        )
      ).status,
    ).toBe('approved');
    expect(await mayApprove('manager', own.id)).toBe(false);
    // Once someone else may approve, oneself is refused, on saving and on
    // submitting a draft saved before.
    const draft = await service.save(actor('manager'), 'approvals', {
      name: 'Self draft',
      opportunityId: opportunity.id,
      topic: 'discount',
      approverId: 'manager',
    });
    // A second sales manager, for this check only.
    const second = await authorization.permissionSets.assign({
      permissionSet: roleKey('sales-manager'),
      subject: { type: 'user', id: 'other' },
    });
    try {
      await expect(
        service.save(actor('manager'), 'approvals', {
          name: 'Self again',
          opportunityId: opportunity.id,
          topic: 'discount',
          approverId: 'manager',
        }),
      ).rejects.toMatchObject({ code: 'selfApproval' });
      await expect(
        service.approvalAction(actor('manager'), toText(draft.id), 'submit'),
      ).rejects.toMatchObject({ code: 'selfApproval' });
    } finally {
      await authorization.permissionSets.revoke(second.id);
    }
    // Each step's message was sent once it committed.
    expect(sentAbout(approval.id).map(([event]) => event)).toContain(
      'approved',
    );
  });
  // An approval moves by its lifecycle (server/lifecycles/approvals.ts):
  // created and moved through the runtime, each step logged with the
  // version it left the approval at, and an edit leaving its state alone.
  it('moves an approval by its lifecycle, withdrawn and submitted again', async () => {
    const company = await service.save(actor('rep'), 'companies', {
      name: 'Lifecycle company',
    });
    const opportunity = await service.save(actor('rep'), 'opportunities', {
      name: 'Lifecycle deal',
      companyId: company.id,
    });
    const approval = await service.save(actor('rep'), 'approvals', {
      name: 'Payment terms',
      opportunityId: opportunity.id,
      topic: 'paymentTerms',
      approverId: 'manager',
    });
    const id = toText(approval.id);
    const stored = () =>
      database
        .query()
        .selectFrom('crmApprovals')
        .select(['status', 'lifecycleVersion', 'statusChangedAt'])
        .where('id', '=', id)
        .executeTakeFirstOrThrow();
    expect(await stored()).toMatchObject({
      status: 'draft',
      lifecycleVersion: 1,
    });
    expect((await stored()).statusChangedAt).toBeTruthy();
    // An edit of the draft changes no state and moves no version.
    await service.save(actor('rep'), 'approvals', { name: 'Net 60' }, id);
    expect(await stored()).toMatchObject({
      status: 'draft',
      lifecycleVersion: 1,
    });
    await service.approvalAction(actor('rep'), id, 'submit');
    await service.approvalAction(actor('rep'), id, 'withdraw');
    // Withdrawn, it is the applicant's to change and submit again.
    await service.save(actor('rep'), 'approvals', { name: 'Net 45' }, id);
    const again = await service.approvalAction(actor('rep'), id, 'submit');
    expect(again).toMatchObject({ status: 'pending', name: 'Net 45' });
    await service.approvalAction(actor('manager'), id, 'reject', 'Too long');
    expect(await stored()).toMatchObject({
      status: 'rejected',
      lifecycleVersion: 5,
    });
    const log = await database
      .query()
      .selectFrom('lifecycleTransitions')
      .select(['transition', 'from', 'to', 'actorId', 'version'])
      .where('lifecycle', '=', 'approvals')
      .where('recordId', '=', id)
      .orderBy('version')
      .execute();
    expect(log.map((entry) => entry.transition)).toEqual([
      '$create',
      'submit',
      'withdraw',
      'submit',
      'reject',
    ]);
    expect(log.at(-1)).toMatchObject({
      from: 'pending',
      to: 'rejected',
      actorId: 'manager',
      version: 5,
    });
    // An approval from before the lifecycle (version 0, no creation in the
    // log, as the migration leaves it) moves on like any other.
    const older = await service.save(actor('rep'), 'approvals', {
      name: 'Raised before',
      opportunityId: opportunity.id,
      topic: 'discount',
      approverId: 'manager',
    });
    await database
      .query()
      .updateTable('crmApprovals')
      .set({ lifecycleVersion: 0 })
      .where('id', '=', toText(older.id))
      .execute();
    await database
      .query()
      .deleteFrom('lifecycleTransitions')
      .where('recordId', '=', toText(older.id))
      .execute();
    expect(
      (await service.approvalAction(actor('rep'), toText(older.id), 'submit'))
        .status,
    ).toBe('pending');
    // The runtime refuses what the CRM's own checks would have caught, in
    // the CRM's terms, had a caller gone around them.
    await expect(
      service.lifecycles.fire('approvals', id, 'submit', {
        actor: { id: 'rep' },
      }),
    ).rejects.toMatchObject({ code: 'INVALID_STATE' });
  });
  it('reflects edited and additional permission sets in the approver directory', async () => {
    const sets = authorization.permissionSets;
    const manager = (await sets.get(roleKey('sales-manager')))!;
    const listed = async () =>
      (await service.users(actor('rep'))).find((u) => u.id === 'manager')
        ?.canApprove;
    const extra = await sets.create({
      key: 'additional-reviewer',
      grants: [salesGrant('approve')],
    });
    try {
      await sets.update(manager.key, {
        ...manager,
        grants: manager.grants.filter((g) => g.resource.id !== 'crm.sales'),
      });
      expect(await listed()).toBe(false);
      const grant = await sets.assign({
        subject: { type: 'user', id: 'manager' },
        permissionSet: extra.key,
      });
      try {
        expect(await listed()).toBe(true);
      } finally {
        await sets.revoke(grant.id);
      }
      expect(await listed()).toBe(false);
    } finally {
      await sets.update(manager.key, manager);
      await sets.delete(extra.key);
    }
  });
  it('lets an administrator set who may approve, offering and accepting only whom it names', async () => {
    const approverIds = async () =>
      (await service.users(actor('rep')))
        .filter((u) => u.canApprove)
        .map((u) => toText(u.id));
    // The default: the sales managers.
    expect(await approverIds()).toEqual(['manager']);
    expect(await service.approverRuleView(actor('admin'))).toMatchObject({
      roles: ['sales-manager'],
      users: [],
      revision: 0,
      updatedById: null,
      approvers: ['manager'],
    });
    // Settings, so the settings capability: not a sales role's, and not
    // without a session.
    expect((await request('/approverRule')).status).toBe(401);
    expect((await request('/approverRule', 'manager')).status).toBe(403);
    expect(
      (
        await request('/approverRule', 'rep', 'PUT', {
          roles: ['sales-representative'],
          users: [],
          revision: 0,
          requestId: 'rep-try',
        })
      ).status,
    ).toBe(403);
    // What is not a role or a user is refused before anything is saved.
    expect(
      (
        await request('/approverRule', 'admin', 'PUT', {
          roles: ['owner'],
          users: [],
          revision: 0,
          requestId: 'bad-role',
        })
      ).status,
    ).toBe(400);
    await expect(
      service.saveApproverRule(actor('admin'), {
        roles: [],
        users: ['nobody'],
        revision: 0,
        requestId: 'bad-user',
      }),
    ).rejects.toMatchObject({ code: 'invalidInput' });
    // A rule naming only people who may not approve (a salesperson lacks
    // the capability) would leave no request submittable.
    await expect(
      service.saveApproverRule(actor('admin'), {
        roles: ['sales-representative'],
        users: ['rep'],
        revision: 0,
        requestId: 'reps-only',
      }),
    ).rejects.toMatchObject({ code: 'noApprovers', status: 400 });

    const company = await service.save(actor('rep'), 'companies', {
      name: 'Approver rule company',
    });
    const opportunity = await service.save(actor('rep'), 'opportunities', {
      name: 'Approver rule deal',
      companyId: company.id,
    });
    // Submitted to the manager under the default rule.
    const earlier = await service.save(actor('rep'), 'approvals', {
      name: 'Under the default',
      opportunityId: opportunity.id,
      topic: 'discount',
      approverId: 'manager',
    });
    await service.approvalAction(actor('rep'), toText(earlier.id), 'submit');
    // A draft, which freezes the rule in force when it is created.
    const draft = await service.save(actor('rep'), 'approvals', {
      name: 'Drafted under the default',
      opportunityId: opportunity.id,
      topic: 'discount',
      approverId: 'manager',
    });
    try {
      const response = await request('/approverRule', 'admin', 'PUT', {
        roles: [],
        users: ['admin'],
        revision: 0,
        requestId: 'admin-only',
      });
      expect(response.status).toBe(200);
      expect((await response.json()).data).toMatchObject({
        roles: [],
        users: ['admin'],
        revision: 1,
        updatedById: 'admin',
        approvers: ['admin'],
      });
      expect(await approverIds()).toEqual(['admin']);
      // Saved again from the version it was made from: a conflict.
      await expect(
        service.saveApproverRule(actor('admin'), {
          roles: ['sales-manager'],
          users: [],
          revision: 0,
          requestId: 'stale',
        }),
      ).rejects.toMatchObject({ code: 'conflict', status: 409 });
      // The manager is no longer offered nor accepted ...
      await expect(
        service.save(actor('rep'), 'approvals', {
          name: 'To the manager',
          opportunityId: opportunity.id,
          topic: 'discount',
          approverId: 'manager',
        }),
      ).rejects.toMatchObject({ code: 'invalidApprover' });
      // ... but a request already submitted to them keeps its approver.
      expect(
        (
          await service.approvalAction(
            actor('manager'),
            toText(earlier.id),
            'approve',
          )
        ).status,
      ).toBe('approved');
      // The draft keeps the rule it was created under: still submitted to
      // the manager, and the administrator the new rule names is not its to
      // choose.
      await expect(
        service.checkApprover(
          { ...actor('rep'), users: await service.users(actor('rep')) },
          'admin',
          draft,
        ),
      ).rejects.toMatchObject({ code: 'invalidApprover' });
      expect(
        (await service.approvalAction(actor('rep'), toText(draft.id), 'submit'))
          .status,
      ).toBe('pending');
      // A submission under the new rule is logged with the version it ran
      // under.
      const later = await service.save(actor('rep'), 'approvals', {
        name: 'To the administrator',
        opportunityId: opportunity.id,
        topic: 'discount',
        approverId: 'admin',
      });
      await service.approvalAction(actor('rep'), toText(later.id), 'submit');
      const usages = await lifecycleParameterStore(database).listUsage(
        'crm',
        'approvals',
        toText(later.id),
      );
      expect(
        usages.map((usage) => usage.sources.approverRule?.revision),
      ).toContain(1);
    } finally {
      // Back to the default for the tests after this one.
      const { revision } = await service.approverRuleView(actor('admin'));
      await service.saveApproverRule(actor('admin'), {
        roles: ['sales-manager'],
        users: [],
        revision,
        requestId: 'restore',
      });
    }
    expect(await approverIds()).toEqual(['manager']);
  });
  it('refuses an approval for an opportunity the applicant may not edit', async () => {
    const company = await service.save(actor('manager'), 'companies', {
      name: 'Manager company',
    });
    const opportunity = await service.save(actor('manager'), 'opportunities', {
      name: 'Manager deal',
      companyId: company.id,
    });
    await expect(
      service.save(actor('rep'), 'approvals', {
        name: 'Not mine',
        opportunityId: opportunity.id,
        topic: 'discount',
        description: 'Terms',
        approverId: 'manager',
      }),
    ).rejects.toMatchObject({ code: 'approvalOpportunity', status: 403 });
    await expect(
      service.save(actor('rep'), 'approvals', {
        name: 'Missing deal',
        opportunityId: 'no-such-deal',
        topic: 'discount',
        description: 'Terms',
        approverId: 'manager',
      }),
    ).rejects.toMatchObject({ code: 'notFound' });
  });
  it('lets applicants delete their own drafts but never submitted approvals', async () => {
    const opportunity = (
      await service.list(actor('rep'), 'opportunities')
    ).data.find((r) => r.ownerId === 'rep')!;
    const draft = await service.save(actor('rep'), 'approvals', {
      name: 'Delete draft',
      opportunityId: opportunity.id,
      topic: 'discount',
      description: 'Pending discussion',
      approverId: 'manager',
    });
    expect(
      (await request('/approvals/' + draft.id, 'other', 'DELETE')).status,
    ).toBe(404);
    expect(
      (await request('/approvals/' + draft.id, 'rep', 'DELETE')).status,
    ).toBe(204);
    const pending = await service.save(actor('rep'), 'approvals', {
      name: 'Keep pending',
      opportunityId: opportunity.id,
      topic: 'discount',
      description: 'Discussion',
      approverId: 'manager',
    });
    await service.approvalAction(actor('rep'), pending.id, 'submit');
    // A state the request may not change: 400 FAILED_PRECONDITION.
    expect(
      (await request('/approvals/' + pending.id, 'rep', 'DELETE')).status,
    ).toBe(400);
    await service.approvalAction(actor('rep'), pending.id, 'withdraw');
    expect(
      (await request('/approvals/' + pending.id, 'rep', 'DELETE')).status,
    ).toBe(204);
  });
  it('lets only an administrator delete a decided approval', async () => {
    const opportunity = (
      await service.list(actor('rep'), 'opportunities')
    ).data.find((r) => r.ownerId === 'rep')!;
    const rejected = await service.save(actor('rep'), 'approvals', {
      name: 'Mistaken request',
      opportunityId: opportunity.id,
      topic: 'discount',
      description: 'Filed by mistake',
      approverId: 'manager',
    });
    await service.approvalAction(actor('rep'), rejected.id, 'submit');
    await service.approvalAction(actor('manager'), rejected.id, 'reject');
    expect(
      (await service.detail(actor('rep'), 'approvals', rejected.id)).permissions
        .delete,
    ).toBe(false);
    expect(
      (await service.detail(actor('manager'), 'approvals', rejected.id))
        .permissions.delete,
    ).toBe(false);
    expect(
      (await request('/approvals/' + rejected.id, 'rep', 'DELETE')).status,
    ).toBe(400);
    // A manager deletes only what they created, so the record is not theirs.
    expect(
      (await request('/approvals/' + rejected.id, 'manager', 'DELETE')).status,
    ).toBe(404);
    const detail = await service.detail(
      actor('admin'),
      'approvals',
      rejected.id,
    );
    expect(detail.permissions.delete).toBe(true);
    expect(detail.permissions.edit).toBe(false);
    expect(
      (await request('/approvals/' + rejected.id, 'admin', 'DELETE')).status,
    ).toBe(204);
    await expect(
      service.get(actor('admin'), 'approvals', rejected.id),
    ).rejects.toMatchObject({ code: 'notFound' });
  });

  it('writes a sales document back only from its current approval', async () => {
    const company = await service.save(actor('rep'), 'companies', {
      name: 'Write back company',
    });
    const opportunity = await service.save(actor('rep'), 'opportunities', {
      name: 'Write back deal',
      companyId: company.id,
    });
    const document = await service.save(actor('rep'), 'salesDocuments', {
      kind: 'quotation',
      opportunityId: opportunity.id,
      companyId: company.id,
      currency: 'USD',
      items: [{ name: 'Widget', quantity: 1, unitPrice: 10 }],
    });
    const id = toText(document.id);
    const status = async () =>
      (await service.get(actor('manager'), 'salesDocuments', id)).status;
    // The first request is withdrawn, and a second submitted after it.
    const first = await service.submitSalesDocumentApproval(actor('rep'), id);
    await service.approvalAction(actor('rep'), toText(first.id), 'withdraw');
    expect(await status()).toBe('draft');
    const second = await service.submitSalesDocumentApproval(actor('rep'), id);
    // The first is submitted again: it waits, but the document's current
    // approval is still the second.
    await service.approvalAction(actor('rep'), toText(first.id), 'submit');
    await service.approvalAction(
      actor('manager'),
      toText(second.id),
      'approve',
    );
    expect(await status()).toBe('accepted');
    // Withdrawing the older request must not put the accepted document
    // back in draft.
    await service.approvalAction(actor('rep'), toText(first.id), 'withdraw');
    expect(await status()).toBe('accepted');
  });
});

describe('approval notifications', () => {
  const approvalFor = async (crm: CrmService, name: string) => {
    const company = await crm.save(actor('rep'), 'companies', { name });
    const opportunity = await crm.save(actor('rep'), 'opportunities', {
      name: `${name} deal`,
      companyId: company.id,
    });
    return crm.save(actor('rep'), 'approvals', {
      name: `${name} request`,
      opportunityId: opportunity.id,
      topic: 'discount',
      description: 'Terms',
      approverId: 'manager',
    });
  };
  const outboxEvents = (recordId: unknown) =>
    Promise.resolve(sentAbout(recordId));

  it('queues a message for every approval event once it is committed', async () => {
    const approval = await approvalFor(service, 'Notified company');
    const submitted = await service.approvalAction(
      actor('rep'),
      approval.id,
      'submit',
    );
    const withdrawn = await service.approvalAction(
      actor('rep'),
      approval.id,
      'withdraw',
    );
    await service.approvalAction(actor('rep'), approval.id, 'submit');
    const decided = await service.approvalAction(
      actor('manager'),
      approval.id,
      'reject',
      'No',
    );
    const events = await outboxEvents(approval.id);
    expect(events.map(([event, recipient]) => [event, recipient])).toEqual([
      ['pending', 'manager'],
      ['withdrawn', 'manager'],
      ['pending', 'manager'],
      ['rejected', 'rep'],
    ]);
    expect(events.map(([, , id]) => id)).toEqual(
      expect.arrayContaining([
        `approval-notification:${toText(approval.id)}:pending:${toText(submitted.updatedAt)}`,
        `approval-notification:${toText(approval.id)}:withdrawn:${toText(withdrawn.updatedAt)}`,
        `approval-notification:${toText(approval.id)}:rejected:${toText(decided.updatedAt)}`,
      ]),
    );
    // Asked again for the same event, nothing more is queued.
    expect(await service.notifyApproval(actor('manager'), decided)).toBe(false);
    expect(await outboxEvents(approval.id)).toHaveLength(4);
  });

  it('queues nothing while the settings switch approval messages off', async () => {
    await service.saveSettings(actor('admin'), { notifyApprovals: false });
    try {
      const approval = await approvalFor(service, 'Quiet company');
      await service.approvalAction(actor('rep'), approval.id, 'submit');
      const decided = await service.approvalAction(
        actor('manager'),
        approval.id,
        'approve',
      );
      expect(decided.status).toBe('approved');
      expect(await outboxEvents(approval.id)).toEqual([]);
      await expect(
        service.saveSettings(actor('admin'), { notifyApprovals: 'no' }),
      ).rejects.toMatchObject({ code: 'invalidInput' });
    } finally {
      await service.saveSettings(actor('admin'), { notifyApprovals: true });
    }
  });
});
