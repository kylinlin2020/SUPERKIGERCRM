import { randomUUID } from 'node:crypto';
import { fieldsFor, toText } from '../../../server/providers/crm/schema.js';
import { describe, expect, it, vi } from 'vitest';
import { ServiceContainer } from '@nocobase/service-provider';
import { watchAiWork } from '../../../server/providers/crm/ai-watches.js';
import { deliverAiWork } from '../../../server/providers/crm-agents/ai-work-news.js';
import {
  CrmPlans,
  type PlanOutcome,
  type PlanStepInput,
} from '../../../server/providers/crm/plans/engine.js';
import {
  crmActionGate,
  heldActions,
} from '../../../server/providers/crm-agents/gate.js';
import { LeadEvaluator } from '../../../server/providers/crm/lead-evaluation.js';
import {
  actor,
  authorization,
  collectionGrant,
  database,
  delivered,
  fakeAgents,
  planOutcomes,
  plans,
  refuseNextWhatsAppSend,
  request,
  router,
  service,
  signals,
  waSent,
  warn,
  web,
  whatsapp,
  startCrmServer,
} from '../../helpers/crm-server.js';

startCrmServer();

// Migration step 2: the CRM's actions on the Agents plugin, a run's requests
// bounded by them, and the plans a run proposes instead of writing.
describe('agents and plans', () => {
  const asRun = (
    path: string,
    actions: string[],
    method = 'GET',
    body?: unknown,
    user = 'rep',
  ): Promise<Response> =>
    router.request(path, {
      method,
      headers: {
        'x-test-user': user,
        'x-test-run-actions': actions.join(','),
        'Content-Type': 'application/json',
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });

  it('warns when a background signal result cannot reach the conversation', async () => {
    const check = vi.spyOn(signals, 'startCheck').mockResolvedValueOnce({
      done: Promise.resolve({ found: [] }),
    });
    const failure = new Error('delivery failed');
    const deliver = vi
      .spyOn(fakeAgents.conversations, 'deliver')
      .mockRejectedValueOnce(failure);
    try {
      const response = await asRun(
        '/companies/example/signals/request',
        ['crm.aiWork/request'],
        'POST',
      );
      expect(response.status).toBe(202);
      await vi.waitFor(() =>
        expect(warn).toHaveBeenCalledWith(
          {
            companyId: 'example',
            conversationId: 'conversation-1',
            errorType: 'Error',
          },
          expect.stringContaining('signal check'),
        ),
      );
    } finally {
      check.mockRestore();
      deliver.mockRestore();
    }
  });

  it('gives a person their own actions and a run only its agent’s within them', async () => {
    const rep = await heldActions(service, 'rep');
    expect(rep.has('crm.leads/view')).toBe(true);
    expect(rep.has('crm.leads/create')).toBe(true);
    expect(rep.has('crm.plans/create')).toBe(true);
    expect(rep.has('crm.comments/create')).toBe(true);
    expect(rep.has('crm.sales/approve')).toBe(false);
    expect(
      (await heldActions(service, 'manager')).has('crm.sales/approve'),
    ).toBe(true);
    expect((await heldActions(service, 'outsider')).has('crm.leads/view')).toBe(
      false,
    );
    const gate = crmActionGate(service);
    const run = (actions: string[], userId = 'rep') =>
      gate.allowed({
        kind: 'run',
        userId,
        displayName: 'AI',
        agent: { actions } as never,
      });
    expect([...(await run(['crm.leads/view', 'crm.sales/approve']))]).toEqual([
      'crm.leads/view',
    ]);
    // Never deletion, even when the agent was configured with it.
    expect((await run(['crm.leads/delete'], 'admin')).size).toBe(0);
    // The Users plugin's user scope commands (Users · View), which the CRM's
    // gate answers for since template 2.0.0-beta.13: an administrator holds
    // it, and a run its agent is configured with; nobody else. The Users
    // plugin is not set up here, so its resource type is added as it adds it.
    if (!authorization.resourceTypes.has('user'))
      authorization.resourceTypes.add({
        type: 'user',
        actions: [{ name: 'read' }],
      });
    expect((await heldActions(service, 'admin')).has('user/read')).toBe(true);
    expect((await heldActions(service, 'outsider')).has('user/read')).toBe(
      false,
    );
    expect([...(await run(['user/read'], 'admin'))]).toEqual(['user/read']);
    expect((await run([], 'admin')).has('user/read')).toBe(false);
  });

  it('lets a run read what its agent holds and turns every write into a plan', async () => {
    expect((await asRun('/leads', ['crm.leads/view'])).status).toBe(200);
    const refused = await asRun('/leads', []);
    expect(refused.status).toBe(403);
    expect(await refused.json()).toMatchObject({
      error: { reason: 'ACTION_NOT_ALLOWED' },
    });
    const before = (await service.list(actor('rep'), 'leads', { q: undefined }))
      .total;
    const write = await asRun(
      '/leads',
      ['crm.leads/view', 'crm.leads/create'],
      'POST',
      { name: 'Written by a run', source: 'website' },
    );
    expect(write.status).toBe(400);
    expect(await write.json()).toMatchObject({
      error: {
        reason: 'PLAN_REQUIRED',
        metadata: { reason: 'alwaysConfirm' },
      },
    });
    expect((await service.list(actor('rep'), 'leads', {})).total).toBe(before);
  });

  it('rehearses a plan, keeps it for the person and carries it out as them', async () => {
    const refused = await asRun('/plans', ['crm.plans/create'], 'POST', {
      title: 'A lead without a name',
      steps: [{ op: 'record.create', params: { entity: 'leads', values: {} } }],
    });
    expect(refused.status).toBe(400);
    expect(await refused.json()).toMatchObject({
      error: {
        reason: 'PLAN_STEP_REFUSED',
        fieldViolations: [{ field: 'steps.1' }],
        metadata: { detail: 'required: name' },
      },
    });

    const proposed = await asRun('/plans', ['crm.plans/create'], 'POST', {
      title: 'Add Planned Works and its buyer',
      summary: 'Met at the fair.',
      steps: [
        {
          op: 'record.create',
          ref: 'company',
          params: {
            entity: 'companies',
            values: { name: 'Planned Works', source: 'exhibition' },
          },
        },
        {
          op: 'record.create',
          params: {
            entity: 'contacts',
            values: { name: 'Pat Planner', companyId: '$company' },
          },
        },
      ],
    });
    expect(proposed.status).toBe(201);
    const plan = (await proposed.json()).data as PlanOutcome['plan'];
    expect(plan).toMatchObject({
      status: 'pending',
      agentName: 'AI',
      runId: 'run-1',
      conversationId: 'conversation-1',
      proposerUserId: 'rep',
    });
    expect(plan.steps.map((step) => step.check?.name)).toEqual([
      'Planned Works',
      'Pat Planner',
    ]);
    // Proposed again word for word in its conversation: the same card.
    const twin = await asRun('/plans', ['crm.plans/create'], 'POST', {
      title: 'Add Planned Works and its buyer',
      summary: 'Met at the fair.',
      steps: plan.steps.map((step) => ({
        op: step.op,
        ...(step.ref ? { ref: step.ref } : {}),
        params: step.params,
      })),
    });
    expect((await twin.json()).data.id).toBe(plan.id);
    // Rehearsed and rolled back: nothing exists yet.
    expect(
      (
        await service.list(actor('rep'), 'companies', {
          search: 'Planned Works',
        })
      ).total,
    ).toBe(0);
    // Only the person it was proposed to sees it, and a run never decides.
    expect((await request(`/plans/${plan.id}`, 'other')).status).toBe(404);
    expect(
      (
        await asRun(`/plans/${plan.id}/execute`, ['crm.plans/create'], 'POST', {
          revision: plan.revision,
        })
      ).status,
    ).toBe(403);

    const executed = await request(`/plans/${plan.id}/execute`, 'rep', 'POST', {
      revision: plan.revision,
    });
    expect(executed.status).toBe(200);
    expect((await executed.json()).data.status).toBe('executed');
    const [company] = (
      await service.list(actor('rep'), 'companies', { search: 'Planned Works' })
    ).data;
    const [contact] = (
      await service.list(actor('rep'), 'contacts', { search: 'Pat Planner' })
    ).data;
    expect(contact.companyId).toBe(company.id);
    // The history says the change came from the agent's plan.
    const created = await database
      .query()
      .selectFrom('crmHistory')
      .select(['origin', 'source'])
      .where('recordId', '=', company.id)
      .executeTakeFirst();
    expect(created?.source).toBe('assistant');
    expect(JSON.parse(toText(created?.origin))).toMatchObject({
      kind: 'plan',
      planId: plan.id,
      agentName: 'AI',
      runId: 'run-1',
    });
    expect(planOutcomes.at(-1)).toMatchObject({
      decision: 'executed',
      plan: { id: plan.id },
    });
    // Decided once.
    const again = await request(`/plans/${plan.id}/execute`, 'rep', 'POST', {
      revision: plan.revision,
    });
    expect(again.status).toBe(400);
    expect(await again.json()).toMatchObject({
      error: { reason: 'PLAN_DECIDED' },
    });
  });

  const proposeRename = async (id: string) =>
    (
      await (
        await asRun('/plans', ['crm.plans/create'], 'POST', {
          title: 'Rename the lead',
          steps: [
            {
              op: 'record.update',
              params: {
                entity: 'leads',
                id,
                values: { name: 'Renamed by plan' },
              },
            },
          ],
        })
      ).json()
    ).data as PlanOutcome['plan'];

  it('leaves a plan stale when its record changed since, and voids one on request', async () => {
    const lead = await service.save(actor('rep'), 'leads', {
      name: 'Stale target',
      source: 'website',
    });
    const plan = await proposeRename(lead.id);
    expect(plan.steps[0].check?.changes).toEqual([
      { field: 'name', from: 'Stale target', to: 'Renamed by plan' },
    ]);
    await new Promise((done) => setTimeout(done, 5));
    await service.save(actor('rep'), 'leads', { company: 'Changed' }, lead.id);
    const stale = await (
      await request(`/plans/${plan.id}/execute`, 'rep', 'POST', {
        revision: plan.revision,
      })
    ).json();
    expect(stale.data).toMatchObject({
      status: 'stale',
      failure: { position: 1, code: 'stale' },
    });
    expect((await service.get(actor('rep'), 'leads', lead.id)).name).toBe(
      'Stale target',
    );

    const second = await proposeRename(lead.id);
    const voided = await (
      await request(`/plans/${second.id}/void`, 'rep', 'POST', {
        revision: second.revision,
      })
    ).json();
    expect(voided.data.status).toBe('voided');
    expect(planOutcomes.at(-1)).toMatchObject({ decision: 'voided' });
    const listed = await (await request('/plans?status=voided', 'rep')).json();
    expect(listed.data.map((p: { id: string }) => p.id)).toContain(second.id);
  });

  it.each(['stale', 'failed'] as const)(
    'does not overwrite or announce a late %s result after losing the claim',
    async (outcome) => {
      const lead = await service.save(actor('rep'), 'leads', {
        name: `Late ${outcome}`,
        source: 'website',
      });
      const plan = await proposeRename(lead.id);
      // Another writer wins during the baseline check, before the step runs.
      const get = service.get.bind(service);
      const read = vi
        .spyOn(service, 'get')
        .mockImplementationOnce(async (...args) => {
          await database
            .query()
            .updateTable('crmPlans')
            .set({ status: 'pending' })
            .where('id', '=', plan.id)
            .where('status', '=', 'executing')
            .execute();
          if (outcome === 'stale') throw new Error('Record unavailable');
          return get(...args);
        });
      // A successful baseline check is followed by the step's own read.
      if (outcome === 'failed')
        read.mockRejectedValueOnce(new Error('Step refused'));
      try {
        const response = await request(
          `/plans/${plan.id}/execute`,
          'rep',
          'POST',
          {
            revision: plan.revision,
          },
        );
        expect(response.status).toBe(409);
        expect(await response.json()).toMatchObject({
          error: { reason: 'CONFLICT' },
        });
        expect(read).toHaveBeenCalledTimes(outcome === 'stale' ? 1 : 2);
      } finally {
        read.mockRestore();
      }
      expect(await plans.get(actor('rep'), plan.id)).toMatchObject({
        status: 'pending',
        deciderUserId: null,
        decidedAt: null,
        failure: null,
      });
      expect(planOutcomes.some((item) => item.plan.id === plan.id)).toBe(false);
    },
  );

  const proposeLead = async (name: string) => {
    const created = await (
      await asRun('/plans', ['crm.plans/create'], 'POST', {
        title: `Register ${name}`,
        steps: [
          {
            op: 'record.create',
            params: {
              entity: 'leads',
              values: { name, source: 'exhibition' },
            },
          },
        ],
      })
    ).json();
    return created.data as PlanOutcome['plan'];
  };

  it('returns one pending card for simultaneous identical proposals', async () => {
    // Both requests must miss the initial lookup before either can insert.
    const rehearse = plans.rehearse.bind(plans);
    const ready = Promise.withResolvers<void>();
    let finished = 0;
    const rehearsal = vi
      .spyOn(plans, 'rehearse')
      .mockImplementation(async (...args) => {
        const checks = await rehearse(...args);
        if (++finished === 2) ready.resolve();
        await ready.promise;
        return checks;
      });
    const propose = () => proposeLead('Simultaneous visitor');
    try {
      const [first, second] = await Promise.all([propose(), propose()]);
      expect(first.status).toBe('pending');
      expect(second).toEqual(first);
      const rows = await database
        .query()
        .selectFrom('crmPlans')
        .select(['id', 'status'])
        .where('proposerUserId', '=', 'rep')
        .where('conversationId', '=', 'conversation-1')
        .where('title', '=', first.title)
        .execute();
      expect(rows).toEqual([{ id: first.id, status: 'pending' }]);
    } finally {
      rehearsal.mockRestore();
    }
  });

  it.each(['execute', 'revise'] as const)(
    'rejects a void when %s wins after the plan was read',
    async (action) => {
      const plan = await proposeLead(`Concurrent ${action}`);
      const get = plans.get.bind(plans);
      // Finish the other request between the void's read and its write.
      const read = vi
        .spyOn(plans, 'get')
        .mockImplementationOnce(async (user, id) => {
          const pending = await get(user, id);
          if (action === 'execute')
            await plans.execute(user, id, { revision: pending.revision });
          else
            await plans.revise(user, id, {
              revision: pending.revision,
              position: 1,
              values: { name: 'Revised visitor' },
            });
          return pending;
        });
      try {
        const response = await request(
          `/plans/${plan.id}/void`,
          'rep',
          'POST',
          {
            revision: plan.revision,
          },
        );
        expect(response.status).toBe(409);
        expect(await response.json()).toMatchObject({
          error: { reason: 'CONFLICT' },
        });
      } finally {
        read.mockRestore();
      }
      const current = await plans.get(actor('rep'), plan.id);
      if (action === 'execute')
        expect(current).toMatchObject({
          status: 'executed',
          steps: [{ status: 'done' }],
        });
      else
        expect(current).toMatchObject({
          status: 'pending',
          revision: plan.revision + 1,
          decidedAt: null,
          steps: [{ params: { values: { name: 'Revised visitor' } } }],
        });
      expect(
        planOutcomes
          .filter((outcome) => outcome.plan.id === plan.id)
          .map((outcome) => outcome.decision),
      ).toEqual(action === 'execute' ? ['executed'] : []);
    },
  );

  it('lists a plan past its time as expired without writing, and stores it so on a decision', async () => {
    const plan = await proposeLead('Fair visitor');
    const stored = () =>
      service.database
        .query()
        .selectFrom('crmPlans')
        .select('status')
        .where('id', '=', plan.id)
        .executeTakeFirstOrThrow()
        .then((row) => row.status);
    await service.database
      .query()
      .updateTable('crmPlans')
      .set({ expiresAt: new Date(Date.now() - 60_000).toISOString() })
      .where('id', '=', plan.id)
      .execute();
    const ids = async (status: string): Promise<string[]> =>
      (
        (await (await request(`/plans?status=${status}`, 'rep')).json())
          .data as { id: string }[]
      ).map((p) => p.id);
    expect(await ids('pending')).not.toContain(plan.id);
    expect(await ids('expired')).toContain(plan.id);
    expect(
      (await (await request(`/plans/${plan.id}`, 'rep')).json()).data.status,
    ).toBe('expired');
    // Only read: the row still says pending.
    expect(await stored()).toBe('pending');
    const replacement = await proposeLead('Fair visitor');
    expect(replacement.id).not.toBe(plan.id);
    expect(replacement.status).toBe('pending');
    expect((await proposeLead('Fair visitor')).id).toBe(replacement.id);
    const late = await request(`/plans/${plan.id}/execute`, 'rep', 'POST', {
      revision: plan.revision,
    });
    expect(await late.json()).toMatchObject({
      error: { reason: 'PLAN_EXPIRED' },
    });
    expect(await stored()).toBe('expired');
  });

  it('lets the person change a waiting step on the card, rehearsing the plan again', async () => {
    const plan = (
      await (
        await asRun('/plans', ['crm.plans/create'], 'POST', {
          title: 'Register the lead',
          steps: [
            {
              op: 'record.create',
              params: {
                entity: 'leads',
                values: { name: 'Placeholder name', source: 'exhibition' },
              },
            },
          ],
        })
      ).json()
    ).data as PlanOutcome['plan'];
    const revise = (revision: number, values: Record<string, unknown>) =>
      request(`/plans/${plan.id}/steps/1`, 'rep', 'PATCH', {
        revision,
        values,
      });
    // A value the step would be refused for leaves the plan as it was.
    const refused = await revise(plan.revision, { name: '' });
    expect(refused.status).toBe(400);
    expect((await refused.json()).error).toMatchObject({
      reason: 'PLAN_STEP_REFUSED',
      metadata: { field: 'steps.1' },
    });
    const changed = (
      await (await revise(plan.revision, { name: 'Qzxrevised' })).json()
    ).data as PlanOutcome['plan'];
    expect(changed.revision).toBe(plan.revision + 1);
    expect(changed.steps[0].params.values).toMatchObject({
      name: 'Qzxrevised',
      source: 'exhibition',
    });
    expect(changed.steps[0].check?.changes).toContainEqual({
      field: 'name',
      from: null,
      to: 'Qzxrevised',
    });
    // The card still showing the plan before cannot change or carry it out.
    expect((await revise(plan.revision, { name: 'Stale' })).status).toBe(409);
    // Nor can the agent's run: the person changes their plan.
    expect(
      (
        await asRun(
          `/plans/${plan.id}/steps/1`,
          ['crm.plans/create'],
          'PATCH',
          { revision: changed.revision, values: { name: 'By the agent' } },
        )
      ).status,
    ).toBe(403);
    const done = await (
      await request(`/plans/${plan.id}/execute`, 'rep', 'POST', {
        revision: changed.revision,
      })
    ).json();
    expect(done.data.status).toBe('executed');
    // What the plan created carries the value as changed.
    const created = await service.list(actor('rep'), 'leads', {
      search: 'Qzxrevised',
    });
    expect(created.data.map((lead) => lead.name)).toEqual(['Qzxrevised']);
  });

  it('decides an approval and a suggestion and sends an email in a plan the person confirms', async () => {
    // An email needs a mailbox of the person's that sends.
    const noMailbox = await asRun('/plans', ['crm.plans/create'], 'POST', {
      title: 'Write to the buyer',
      steps: [
        {
          op: 'mail.send',
          params: {
            to: ['buyer@example.com'],
            subject: 'Quote',
            text: 'Attached.',
          },
        },
      ],
    });
    expect(noMailbox.status).toBe(400);
    expect(await noMailbox.json()).toMatchObject({
      error: {
        reason: 'PLAN_STEP_REFUSED',
        metadata: { detail: 'noMailbox' },
      },
    });

    const sent: { actorId: string; input: Record<string, unknown> }[] = [];
    let failing = false;
    const mail = {
      listAccounts: async ({ actorId }: { actorId: string }) =>
        actorId === 'manager'
          ? [
              {
                id: 'box-manager',
                address: 'manager@example.com',
                status: 'active',
                provider: { type: 'smtp', name: 'smtp' },
              },
            ]
          : [],
      listProviders: async () => [
        { type: 'smtp', name: 'smtp', capabilities: { send: true } },
      ],
      listIdentities: async () => [
        {
          id: 'identity-manager',
          accountId: 'box-manager',
          address: 'manager@example.com',
          isPrimary: true,
          canSend: true,
        },
      ],
      sendMessage: async (
        { actorId }: { actorId: string },
        input: Record<string, unknown>,
      ) => {
        if (failing) throw new Error('relay down');
        sent.push({ actorId, input });
        return {
          id: 'submission-1',
          accountId: 'box-manager',
          status: 'queued',
        };
      },
    };
    const synced: string[] = [];
    const engine = new CrmPlans(service, {
      leads: () => new LeadEvaluator(service, new ServiceContainer()),
      opportunities: () => undefined,
      mail: () => mail as never,
      mailSent: async (userId) => {
        synced.push(userId);
      },
    });
    const source = {
      agentId: 'agent-1',
      agentName: 'AI',
      runId: 'run-1',
      conversationId: 'conversation-1',
    };

    const company = await service.save(actor('rep'), 'companies', {
      name: 'Planned approval company',
    });
    const opportunity = await service.save(actor('rep'), 'opportunities', {
      name: 'Planned approval deal',
      companyId: company.id,
    });
    const approval = await service.save(actor('rep'), 'approvals', {
      name: 'Planned discount',
      opportunityId: opportunity.id,
      topic: 'discount',
      description: 'Ten percent',
      approverId: 'manager',
    });
    await service.approvalAction(actor('rep'), approval.id, 'submit');
    const decideApproval = {
      op: 'approval.decide' as const,
      params: {
        approvalId: approval.id,
        decision: 'approve',
        comment: 'Within the standard.',
      },
    };
    // Only its approver decides an approval, in a plan as on its page.
    await expect(
      engine.create(
        actor('rep'),
        { title: 'Approve my own', steps: [decideApproval] },
        source,
      ),
    ).rejects.toMatchObject({ code: 'planStepRefused', field: 'steps.1' });

    const lead = await service.save(actor('manager'), 'leads', {
      name: 'Planned nurture',
      source: 'website',
    });
    await database
      .query()
      .insertInto('crmHistory')
      .values({
        id: 'planned-suggestion',
        entity: 'leads',
        recordId: lead.id,
        actorId: 'manager',
        action: 'ai',
        source: 'ai',
        aiStatus: 'pending',
        ai: JSON.stringify({
          kind: 'evaluation',
          result: {
            recommendation: 'nurture',
            grade: 'C',
            summary: 'Not buying this year.',
            reasons: [],
            edition: null,
            invalidReason: null,
            nextStep: null,
            questions: [],
            reviewInDays: 30,
          },
        }),
        changes: JSON.stringify({}),
        createdAt: new Date().toISOString(),
      })
      .execute();

    const plan = await engine.create(
      actor('manager'),
      {
        title: 'Approve, nurture and tell the buyer',
        steps: [
          decideApproval,
          {
            op: 'suggestion.decide',
            params: { entity: 'leads', recordId: lead.id, decision: 'accept' },
          },
          {
            op: 'mail.send',
            params: {
              to: ['buyer@example.com'],
              subject: 'Your discount',
              text: 'It is approved.',
              entity: 'opportunities',
              recordId: opportunity.id,
            },
          },
        ],
      },
      source,
    );
    const [approved, accepted, email] = plan.steps;
    expect(approved.check?.changes).toEqual([
      { field: 'status', from: 'pending', to: 'approved' },
      { field: 'comment', from: null, to: 'Within the standard.' },
    ]);
    expect(accepted.check?.changes).toEqual(
      expect.arrayContaining([
        { field: 'suggestion', from: null, to: 'Not buying this year.' },
        { field: 'status', from: 'new', to: 'nurturing' },
        expect.objectContaining({ field: 'nextTask' }),
      ]),
    );
    expect(email.check).toMatchObject({
      entity: 'opportunities',
      id: opportunity.id,
      name: 'Planned approval deal',
      mail: {
        from: 'manager@example.com',
        to: ['buyer@example.com'],
        cc: [],
        subject: 'Your discount',
        text: 'It is approved.',
      },
    });
    // Rehearsed: nothing decided, nothing sent.
    expect(
      (await service.get(actor('manager'), 'approvals', approval.id)).status,
    ).toBe('pending');
    expect((await service.get(actor('manager'), 'leads', lead.id)).status).toBe(
      'new',
    );
    expect(sent).toEqual([]);

    const executed = await engine.execute(actor('manager'), plan.id, {
      revision: plan.revision,
    });
    expect(executed.status).toBe('executed');
    expect(
      (await service.get(actor('manager'), 'approvals', approval.id)).status,
    ).toBe('approved');
    expect((await service.get(actor('manager'), 'leads', lead.id)).status).toBe(
      'nurturing',
    );
    const entry = await database
      .query()
      .selectFrom('crmHistory')
      .select('aiStatus')
      .where('id', '=', 'planned-suggestion')
      .executeTakeFirst();
    expect(entry?.aiStatus).toBe('accepted');
    // Sent once committed, as the person, from their mailbox, once.
    expect(sent).toEqual([
      {
        actorId: 'manager',
        input: expect.objectContaining({
          accountId: 'box-manager',
          identityId: 'identity-manager',
          to: [{ address: 'buyer@example.com' }],
          subject: 'Your discount',
          text: 'It is approved.',
          idempotencyKey: `crm-plan:${plan.id}:${email.id}`,
        }),
      },
    ]);
    expect(synced).toEqual(['manager']);
    expect(executed.steps[2]).toMatchObject({
      status: 'done',
      result: { submissionId: 'submission-1', delivery: 'queued' },
    });

    // An email that does not go leaves the rest carried out and says so.
    failing = true;
    const unsent = await engine.create(
      actor('manager'),
      {
        title: 'Remind the buyer',
        steps: [
          {
            op: 'comment.create',
            params: { entity: 'leads', id: lead.id, text: 'Reminded.' },
          },
          {
            op: 'mail.send',
            params: {
              to: ['buyer@example.com'],
              subject: 'Reminder',
              text: 'Still interested?',
            },
          },
        ],
      },
      source,
    );
    const after = await engine.execute(actor('manager'), unsent.id, {
      revision: unsent.revision,
    });
    expect(after.status).toBe('executed');
    expect(after.steps.map((step) => step.status)).toEqual(['done', 'failed']);
    expect(after.steps[1].result).toEqual({ code: 'mailFailed' });
  });

  it('refuses a mail step carrying more than five sales documents', async () => {
    const tooMany = await asRun('/plans', ['crm.plans/create'], 'POST', {
      title: 'Six documents',
      steps: [
        {
          op: 'mail.send',
          params: {
            to: ['buyer@example.com'],
            subject: 'All of them',
            text: 'Attached.',
            salesDocumentIds: ['1', '2', '3', '4', '5', '6'],
          },
        },
      ],
    });
    expect(tooMany.status).toBe(400);
    expect(await tooMany.json()).toMatchObject({
      error: { reason: 'INVALID_INPUT' },
    });
  });

  it('sends a plan’s sales document as a PDF attachment, and sends nothing when it cannot be read', async () => {
    const uploads: { actorId: string; input: Record<string, unknown> }[] = [];
    const sent: { actorId: string; input: Record<string, unknown> }[] = [];
    const mail = {
      listAccounts: async ({ actorId }: { actorId: string }) =>
        actorId === 'manager'
          ? [
              {
                id: 'box-manager',
                address: 'manager@example.com',
                status: 'active',
                provider: { type: 'smtp', name: 'smtp' },
              },
            ]
          : [],
      listProviders: async () => [
        { type: 'smtp', name: 'smtp', capabilities: { send: true } },
      ],
      listIdentities: async () => [
        {
          id: 'identity-manager',
          accountId: 'box-manager',
          address: 'manager@example.com',
          isPrimary: true,
          canSend: true,
        },
      ],
      uploadAttachment: async (
        { actorId }: { actorId: string },
        input: Record<string, unknown>,
      ) => {
        uploads.push({ actorId, input });
        return {
          id: `attachment-${uploads.length}`,
          fileName: input.fileName,
          contentType: input.contentType,
          size: input.size,
          expiresAt: new Date().toISOString(),
        };
      },
      sendMessage: async (
        { actorId }: { actorId: string },
        input: Record<string, unknown>,
      ) => {
        sent.push({ actorId, input });
        return {
          id: `submission-${sent.length}`,
          accountId: 'box-manager',
          status: 'queued',
        };
      },
    };
    const engine = new CrmPlans(service, {
      leads: () => undefined,
      opportunities: () => undefined,
      mail: () => mail as never,
    });
    const source = {
      agentId: 'agent-1',
      agentName: 'AI',
      runId: 'run-1',
      conversationId: 'conversation-1',
    };
    const quote = await service.save(actor('manager'), 'salesDocuments', {
      kind: 'quotation',
      currency: 'USD',
      items: [{ name: 'Widget', quantity: 1, unitPrice: 100 }],
    });
    const email = (title: string) => ({
      title,
      steps: [
        {
          op: 'mail.send' as const,
          params: {
            to: ['buyer@example.com'],
            subject: 'Your quotation',
            text: 'Attached.',
            salesDocumentIds: [toText(quote.id)],
          },
        },
      ],
    });

    const plan = await engine.create(
      actor('manager'),
      email('Send the quotation'),
      source,
    );
    // The card names what goes with it before anything is sent.
    expect(plan.steps[0].check?.mail).toMatchObject({
      salesDocumentIds: [quote.id],
      attachments: [
        {
          id: quote.id,
          name: quote.number,
          fileName: `Quotation-${toText(quote.number)}.pdf`,
        },
      ],
    });
    const executed = await engine.execute(actor('manager'), plan.id, {
      revision: plan.revision,
    });
    expect(executed.status).toBe('executed');
    expect(executed.steps[0].status).toBe('done');
    // Uploaded as the person it works for, as a PDF under the document's
    // file name, and the email carries it.
    expect(uploads).toHaveLength(1);
    expect(uploads[0].actorId).toBe('manager');
    expect(uploads[0].input).toMatchObject({
      fileName: `Quotation-${toText(quote.number)}.pdf`,
      contentType: 'application/pdf',
    });
    expect(Number(uploads[0].input.size)).toBeGreaterThan(0);
    expect(sent).toEqual([
      {
        actorId: 'manager',
        input: expect.objectContaining({
          subject: 'Your quotation',
          attachmentIds: ['attachment-1'],
        }),
      },
    ]);

    // A document the person may no longer read: the email is not sent.
    const second = await engine.create(
      actor('manager'),
      email('Send it again'),
      source,
    );
    await service.remove(actor('admin'), 'salesDocuments', toText(quote.id));
    const failed = await engine.execute(actor('manager'), second.id, {
      revision: second.revision,
    });
    expect(failed.status).toBe('executed');
    expect(failed.steps[0].status).toBe('failed');
    expect(failed.steps[0].result).toEqual({ code: 'notFound' });
    expect(sent).toHaveLength(1);
    expect(uploads).toHaveLength(1);

    // Proposed once it is gone, the step is refused at once, naming it.
    await expect(
      engine.create(actor('manager'), email('Send it once more'), source),
    ).rejects.toMatchObject({ code: 'planStepRefused', field: 'steps.1' });
  });

  it('keeps a failed email’s upload for a retry, and counts an unconfirmed delivery as not sent', async () => {
    const uploads: { input: Record<string, unknown> }[] = [];
    const sent: { input: Record<string, unknown> }[] = [];
    let failing = false;
    let delivery = 'queued';
    const mail = {
      listAccounts: async ({ actorId }: { actorId: string }) =>
        actorId === 'manager'
          ? [
              {
                id: 'box-manager',
                address: 'manager@example.com',
                status: 'active',
                provider: { type: 'smtp', name: 'smtp' },
              },
            ]
          : [],
      listProviders: async () => [
        { type: 'smtp', name: 'smtp', capabilities: { send: true } },
      ],
      listIdentities: async () => [
        {
          id: 'identity-manager',
          accountId: 'box-manager',
          address: 'manager@example.com',
          isPrimary: true,
          canSend: true,
        },
      ],
      uploadAttachment: async (
        _context: { actorId: string },
        input: Record<string, unknown>,
      ) => {
        uploads.push({ input });
        return {
          id: `attachment-${uploads.length}`,
          fileName: input.fileName,
          contentType: input.contentType,
          size: input.size,
          expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
        };
      },
      sendMessage: async (
        _context: { actorId: string },
        input: Record<string, unknown>,
      ) => {
        sent.push({ input });
        if (failing) throw new Error('relay down');
        return {
          id: `submission-${sent.length}`,
          accountId: 'box-manager',
          status: delivery,
        };
      },
    };
    const engine = new CrmPlans(service, {
      leads: () => undefined,
      opportunities: () => undefined,
      mail: () => mail as never,
    });
    const source = {
      agentId: 'agent-1',
      agentName: 'AI',
      runId: 'run-1',
      conversationId: 'conversation-1',
    };
    const quote = await service.save(actor('manager'), 'salesDocuments', {
      kind: 'quotation',
      currency: 'USD',
      items: [{ name: 'Widget', quantity: 1, unitPrice: 100 }],
    });
    const emailPlan = (title: string) => ({
      title,
      steps: [
        {
          op: 'mail.send' as const,
          params: {
            to: ['buyer@example.com'],
            subject: 'Your quotation',
            text: 'Attached.',
            salesDocumentIds: [toText(quote.id)],
          },
        },
      ],
    });

    // A send that fails after its PDF was uploaded leaves the step failed,
    // never done, and keeps the upload on it for the next try.
    failing = true;
    const plan = await engine.create(
      actor('manager'),
      emailPlan('Send the quotation'),
      source,
    );
    const failed = await engine.execute(actor('manager'), plan.id, {
      revision: plan.revision,
    });
    expect(failed.status).toBe('executed');
    expect(failed.steps[0].status).toBe('failed');
    expect(failed.steps[0].result).toMatchObject({
      code: 'mailFailed',
      attachments: { [toText(quote.id)]: { id: 'attachment-1' } },
    });
    expect(uploads).toHaveLength(1);

    // Sent again: the same attachment, no second upload, and the same
    // idempotency key so a mail that did go is not sent twice.
    failing = false;
    const retried = await engine.execute(actor('manager'), plan.id, {
      revision: plan.revision,
      retry: [1],
    });
    expect(retried.steps[0]).toMatchObject({
      status: 'done',
      result: { delivery: 'queued' },
    });
    expect(uploads).toHaveLength(1);
    expect(sent).toHaveLength(2);
    expect(sent[1].input.attachmentIds).toEqual(['attachment-1']);
    expect(sent[1].input.idempotencyKey).toBe(sent[0].input.idempotencyKey);

    // A provider that does not say whether the mail went leaves the step
    // unconfirmed, neither sent nor failed; a retry confirms it.
    delivery = 'unknown';
    const unsure = await engine.create(
      actor('manager'),
      emailPlan('Send it again'),
      source,
    );
    const left = await engine.execute(actor('manager'), unsure.id, {
      revision: unsure.revision,
    });
    expect(left.steps[0].status).toBe('unknown');
    expect(left.steps[0].result).toMatchObject({ delivery: 'unknown' });
    expect(uploads).toHaveLength(2);
    delivery = 'accepted';
    const confirmed = await engine.execute(actor('manager'), unsure.id, {
      revision: unsure.revision,
      retry: [1],
    });
    expect(confirmed.steps[0]).toMatchObject({
      status: 'done',
      result: { delivery: 'accepted' },
    });
    expect(uploads).toHaveLength(2);
  });

  // A company number and a customer's conversation, as a delivery would
  // leaves them: the customer linked to no record yet.
  let waSeq = 0;
  const whatsappConversation = async (
    leadId?: string,
  ): Promise<{
    conversationId: string;
    number: string;
  }> => {
    await whatsapp.saveApp({ appSecret: 'app-secret' });
    if (
      !(await whatsapp.numbers()).some(
        (item) => toText(item.phoneNumberId) === '15550003333',
      )
    )
      await whatsapp.addNumber({
        phoneNumberId: '15550003333',
        mode: 'coexistence',
        accessToken: 'token',
      });
    const number = (await whatsapp.numbers()).find(
      (item) => toText(item.phoneNumberId) === '15550003333',
    );
    const now = new Date().toISOString();
    const seq = ++waSeq;
    const contactId = randomUUID();
    await database
      .query()
      .insertInto('crmWaContacts')
      .values({
        id: contactId,
        waId: `4915100000${String(seq).padStart(3, '0')}`,
        phone: `+49 151 0000${String(seq).padStart(4, '0')}`,
        profileName: 'Nina Weber',
        state: leadId ? 'linked' : 'unlinked',
        leadId: leadId ?? null,
        marketingConsent: 'unknown',
        firstSeenAt: now,
        createdAt: now,
        updatedAt: now,
      })
      .execute();
    const conversationId = randomUUID();
    await database
      .query()
      .insertInto('crmWaConversations')
      .values({
        id: conversationId,
        numberId: toText(number?.id),
        waContactId: contactId,
        lastInboundAt: now,
        lastMessageAt: now,
        lastDirection: 'in',
        unreadCount: 1,
        createdAt: now,
        updatedAt: now,
      })
      .execute();
    return { conversationId, number: toText(number?.phoneNumberId) };
  };
  const whatsappMessages = (conversationId: string) =>
    database
      .query()
      .selectFrom('crmWaMessages')
      .selectAll()
      .where('conversationId', '=', conversationId)
      .execute();

  it('sends a WhatsApp message in a plan the person confirms, and writes a failed one on its step', async () => {
    const { conversationId, number } = await whatsappConversation();
    const engine = new CrmPlans(service, {
      leads: () => undefined,
      opportunities: () => undefined,
      whatsapp: () => whatsapp,
    });
    const source = {
      agentId: 'agent-1',
      agentName: 'AI',
      runId: 'run-1',
      conversationId: 'conversation-1',
    };
    const lead = await service.save(actor('rep'), 'leads', {
      name: 'Nina Weber lead',
      source: 'website',
    });
    const replyPlan = (title: string, text: string) => ({
      title,
      steps: [
        {
          op: 'whatsapp.send' as const,
          params: {
            conversationId,
            text,
            entity: 'leads' as const,
            recordId: lead.id,
          },
        },
      ],
    });

    const plan = await engine.create(
      actor('rep'),
      replyPlan('Reply to Nina', 'Hello Nina, the quote is on its way.'),
      source,
    );
    // The card shows the customer, the number it goes from and the words,
    // before anything is sent.
    expect(plan.steps[0].check).toMatchObject({
      entity: 'leads',
      id: lead.id,
      name: 'Nina Weber lead',
    });
    expect(plan.steps[0].check?.whatsapp).toEqual({
      conversationId,
      to: 'Nina Weber',
      phone: '+49 151 00000001',
      from: number,
      text: 'Hello Nina, the quote is on its way.',
    });
    expect(await whatsappMessages(conversationId)).toHaveLength(0);
    const before = waSent.length;
    const executed = await engine.execute(actor('rep'), plan.id, {
      revision: plan.revision,
    });
    expect(executed.status).toBe('executed');
    expect(executed.steps[0].status).toBe('done');
    expect(executed.steps[0].result).toMatchObject({
      messageId: expect.any(String),
    });
    const sent = await whatsappMessages(conversationId);
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({
      direction: 'out',
      origin: 'crm',
      type: 'text',
      text: 'Hello Nina, the quote is on its way.',
      sentById: 'rep',
    });
    expect(waSent.length).toBe(before + 1);
    const call = waSent.at(-1);
    expect(call?.url).toMatch(/\/15550003333\/messages$/u);
    expect(call?.body).toMatchObject({
      to: '4915100000001',
      text: { body: 'Hello Nina, the quote is on its way.' },
    });

    // Meta refusing the message keeps the step failed with the reason (the
    // 24-hour window's code reads as such), and the failed message stays in
    // the conversation, as one sent from its page would.
    refuseNextWhatsAppSend(131047);
    const refused = await engine.create(
      actor('rep'),
      replyPlan('Remind Nina', 'Just checking in.'),
      source,
    );
    const failed = await engine.execute(actor('rep'), refused.id, {
      revision: refused.revision,
    });
    expect(failed.status).toBe('executed');
    expect(failed.steps[0]).toMatchObject({
      status: 'failed',
      result: { code: 'windowClosed', detail: 'meta_131047' },
    });
    const tried = await whatsappMessages(conversationId);
    expect(tried).toHaveLength(2);
    expect(
      tried.find((item) => item.text === 'Just checking in.'),
    ).toMatchObject({ status: 'failed', origin: 'crm' });
  });

  it('refuses a WhatsApp step for a conversation the person cannot read, and fails the send without its capability', async () => {
    const { conversationId } = await whatsappConversation();
    const engine = new CrmPlans(service, {
      leads: () => undefined,
      opportunities: () => undefined,
      whatsapp: () => whatsapp,
    });
    const source = {
      agentId: 'agent-1',
      agentName: 'AI',
      runId: 'run-1',
      conversationId: 'conversation-1',
    };
    const replyPlan = (id = conversationId, text = 'Hello?') => ({
      title: 'Write on WhatsApp',
      steps: [
        { op: 'whatsapp.send' as const, params: { conversationId: id, text } },
      ],
    });
    // Through the route: a step's fields are checked, and a conversation
    // that does not exist is refused at the rehearsal, naming the step.
    const missing = await asRun('/plans', ['crm.plans/create'], 'POST', {
      title: 'Write into nowhere',
      steps: [
        {
          op: 'whatsapp.send',
          params: { conversationId: randomUUID(), text: 'Hello?' },
        },
      ],
    });
    expect(missing.status).toBe(400);
    expect(await missing.json()).toMatchObject({
      error: {
        reason: 'PLAN_STEP_REFUSED',
        fieldViolations: [{ field: 'steps.1' }],
        metadata: { detail: 'notFound' },
      },
    });
    const invalid = await asRun('/plans', ['crm.plans/create'], 'POST', {
      title: 'Empty message',
      steps: [{ op: 'whatsapp.send', params: { conversationId, text: '' } }],
    });
    expect(invalid.status).toBe(400);
    expect((await invalid.json()).error.reason).toBe('INVALID_INPUT');
    // Someone with no access to the conversation: refused at the rehearsal.
    await expect(
      engine.create(actor('restricted'), replyPlan(), source),
    ).rejects.toMatchObject({
      code: 'planStepRefused',
      field: 'steps.1',
      detail: 'notFound',
    });
    // A seller whose role no longer holds sendWhatsApp: the plan is made,
    // and the send is refused on its step by the service's own check.
    const set = await authorization.permissionSets.get(
      'crm-sales-representative',
    );
    const grants = set?.grants ?? [];
    const without = grants.map((grant) => ({
      ...grant,
      actions: grant.actions.filter(
        (action) => action.action !== 'sendWhatsApp',
      ),
    }));
    await authorization.permissionSets.update('crm-sales-representative', {
      ...set,
      grants: without,
    });
    try {
      const plan = await engine.create(actor('rep'), replyPlan(), source);
      expect(plan.steps[0].check?.whatsapp).toMatchObject({
        to: 'Nina Weber',
        text: 'Hello?',
      });
      const executed = await engine.execute(actor('rep'), plan.id, {
        revision: plan.revision,
      });
      expect(executed.status).toBe('executed');
      expect(executed.steps[0]).toMatchObject({
        status: 'failed',
        result: { code: 'forbidden' },
      });
      expect(await whatsappMessages(conversationId)).toHaveLength(0);
    } finally {
      await authorization.permissionSets.update('crm-sales-representative', {
        ...set,
        grants,
      });
    }
  });

  it('converts a lead, records a task outcome, and submits and withdraws an approval in plans the person confirms', async () => {
    const source = {
      agentId: 'agent-1',
      agentName: 'AI',
      runId: 'run-1',
      conversationId: 'conversation-1',
    };
    const carryOut = async (title: string, steps: PlanStepInput[]) => {
      const plan = await plans.create(actor('rep'), { title, steps }, source);
      return {
        plan,
        executed: await plans.execute(actor('rep'), plan.id, {
          revision: plan.revision,
        }),
      };
    };
    const lead = await service.save(actor('rep'), 'leads', {
      name: 'Plan Convert',
      company: 'Plan Convert Works',
      source: 'website',
    });
    const task = await service.save(actor('rep'), 'tasks', {
      name: 'Call Plan Convert',
      status: 'open',
      dueAt: new Date(Date.now() + 86_400_000).toISOString(),
      leadId: lead.id,
    });
    const company = await service.save(actor('rep'), 'companies', {
      name: 'Plan Approval Works',
    });
    const opportunity = await service.save(actor('rep'), 'opportunities', {
      name: 'Plan approval deal',
      companyId: company.id,
    });
    const approval = await service.save(actor('rep'), 'approvals', {
      name: 'Planned extra discount',
      opportunityId: opportunity.id,
      topic: 'discount',
      description: 'Five percent',
      approverId: 'manager',
    });

    // One plan each: a step's check is taken where the rehearsal stands, so
    // a later step on a record an earlier one changes reads as stale.
    const outcome = await carryOut('Close the call', [
      {
        op: 'task.recordOutcome',
        params: {
          taskId: task.id,
          outcome: 'Budget confirmed',
          followUp: false,
        },
      },
    ]);
    // Rehearsed first: the step says what it will change.
    expect(outcome.plan.steps[0].check?.changes).toEqual([
      { field: 'status', from: 'open', to: 'completed' },
      { field: 'result', from: null, to: 'Budget confirmed' },
    ]);
    expect(outcome.executed.status).toBe('executed');
    expect(await service.get(actor('rep'), 'tasks', task.id)).toMatchObject({
      status: 'completed',
      result: 'Budget confirmed',
    });

    const conversion = await carryOut('Convert the lead', [
      {
        op: 'lead.convert',
        params: {
          leadId: lead.id,
          conversion: {
            createOpportunity: true,
            opportunityName: 'Plan Convert rollout',
          },
          followUp: false,
        },
      },
    ]);
    // The call done counts as contact, so the lead is worked by then.
    expect(conversion.plan.steps[0].check?.changes).toEqual([
      { field: 'status', from: 'working', to: 'converted' },
    ]);
    expect(conversion.executed.status).toBe('executed');
    const converted = await service.get(actor('rep'), 'leads', lead.id);
    expect(converted.status).toBe('converted');
    expect(
      await service.get(
        actor('rep'),
        'opportunities',
        toText(converted.convertedOpportunityId),
      ),
    ).toMatchObject({ name: 'Plan Convert rollout' });

    const submission = await carryOut('Ask for the discount', [
      {
        op: 'approval.submit',
        params: { approvalId: approval.id, comment: 'Please decide.' },
      },
    ]);
    expect(submission.plan.steps[0].check?.changes).toEqual([
      { field: 'status', from: 'draft', to: 'pending' },
    ]);
    expect(submission.executed.status).toBe('executed');
    expect(
      (await service.get(actor('rep'), 'approvals', approval.id)).status,
    ).toBe('pending');

    const second = await carryOut('Take the request back', [
      { op: 'approval.withdraw', params: { approvalId: approval.id } },
    ]);
    expect(second.plan.steps[0].check?.changes).toEqual([
      { field: 'status', from: 'pending', to: 'withdrawn' },
    ]);
    expect(second.executed.status).toBe('executed');
    expect(
      (await service.get(actor('rep'), 'approvals', approval.id)).status,
    ).toBe('withdrawn');
  });

  it('checks a record about to be created for duplicates, and looks a new company up on the web for the conversation', async () => {
    await service.save(actor('rep'), 'leads', {
      name: 'Dup Person',
      company: 'Dup Works',
      email: 'dup.person@dup.example',
      source: 'website',
    });
    const company = await service.save(actor('rep'), 'companies', {
      name: 'Dup Works',
    });
    const deal = await service.save(actor('rep'), 'opportunities', {
      name: 'Dup deal',
      companyId: company.id,
    });
    const check = async (query: string, actions = ['crm.search/view']) =>
      asRun(`/duplicateCheck?${query}`, actions);
    const leads = await (
      await check('entity=leads&email=DUP.person@dup.example')
    ).json();
    expect(leads.data).toContainEqual(
      expect.objectContaining({ entity: 'leads', matched: ['email'] }),
    );
    const companies = await (
      await check('entity=companies&name=Dup%20Works')
    ).json();
    expect(companies.data).toContainEqual(
      expect.objectContaining({ entity: 'companies', id: company.id }),
    );
    // A deal for a company: the company by its name, then its open deals.
    const deals = await (
      await check('entity=opportunities&company=Dup%20Works')
    ).json();
    expect(deals.data).toContainEqual(
      expect.objectContaining({ entity: 'opportunities', id: deal.id }),
    );
    expect((await check('entity=leads&name=x', [])).status).toBe(403);
    expect((await request('/duplicateCheck?entity=leads')).status).toBe(401);

    // A new company looked up for a plan: started at once, what it finds
    // told to the conversation.
    web.answers.push({
      text: JSON.stringify({
        name: 'Looked Up Ltd',
        website: 'https://looked.example.cn',
        industry: 'technology',
        uncertain: ['industry'],
        sources: [1],
      }),
      pages: [
        {
          index: 1,
          title: 'About',
          url: 'https://looked.example.cn',
          site: 'L',
        },
      ],
    });
    delivered.length = 0;
    const started = await asRun(
      '/companies/lookUp',
      ['crm.aiWork/request'],
      'POST',
      { name: 'Looked Up', note: 'In Hangzhou' },
    );
    expect(started.status).toBe(202);
    await vi.waitFor(() => expect(delivered).toHaveLength(1));
    expect(delivered[0]).toMatchObject({
      conversationId: 'conversation-1',
      news: {
        notice: {
          type: 'aiWork',
          title: 'Looked Up',
          params: { entity: 'companies', outcome: 'ready' },
        },
      },
    });
    const told = (delivered[0].news.input as { text: string }).text;
    expect(told).toContain('https://looked.example.cn');
    expect(told).toContain('"industry"');
    // Saving nothing.
    expect(
      (await service.list(actor('rep'), 'companies', { search: 'Looked Up' }))
        .total,
    ).toBe(0);
    expect(
      (await asRun('/companies/lookUp', [], 'POST', { name: 'Looked Up' }))
        .status,
    ).toBe(403);
  });

  it('replaces a waiting plan with a newer one that would do the same', async () => {
    const lead = await service.save(actor('rep'), 'leads', {
      name: 'Twice proposed',
      source: 'website',
    });
    const propose = async (title: string, steps: unknown[]) =>
      (
        await (
          await asRun('/plans', ['crm.plans/create'], 'POST', { title, steps })
        ).json()
      ).data as PlanOutcome['plan'];
    const rename = (name: string) => ({
      op: 'record.update',
      params: { entity: 'leads', id: lead.id, values: { name } },
    });
    const first = await propose('Rename it', [rename('First name')]);
    // A comment conflicts with nothing: the first still waits.
    await propose('Note it', [
      {
        op: 'comment.create',
        params: { entity: 'leads', id: lead.id, text: 'Called.' },
      },
    ]);
    expect((await plans.get(actor('rep'), first.id)).status).toBe('pending');
    // Changing the same field again replaces it.
    const second = await propose('Rename it better', [rename('Second name')]);
    expect(await plans.get(actor('rep'), first.id)).toMatchObject({
      status: 'superseded',
      failure: { code: 'superseded', supersededBy: second.id },
    });
    expect(second.status).toBe('pending');
    const late = await request(`/plans/${first.id}/execute`, 'rep', 'POST', {
      revision: first.revision,
    });
    expect(late.status).toBe(400);
    expect((await late.json()).error.reason).toBe('PLAN_DECIDED');
  });

  it('lets the assistant read as the person and turns its writes into plans in its conversation', async () => {
    const asAssistant = (
      path: string,
      method = 'GET',
      body?: unknown,
      user = 'rep',
    ): Promise<Response> =>
      router.request(path, {
        method,
        headers: {
          'x-test-user': user,
          'x-test-assistant': 'conversation-a',
          'Content-Type': 'application/json',
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
    // Reading what the person may read.
    expect((await asAssistant('/leads')).status).toBe(200);
    // A change is refused with the way to propose it.
    const created = await asAssistant('/leads', 'POST', {
      name: 'Proposed lead',
      source: 'website',
    });
    expect(created.status).toBe(400);
    expect((await created.json()).error).toMatchObject({
      reason: 'PLAN_REQUIRED',
    });
    // Deleting is never the assistant's.
    const lead = await service.save(actor('rep'), 'leads', {
      name: 'Kept lead',
      source: 'website',
    });
    const removed = await asAssistant(`/leads/${lead.id}`, 'DELETE');
    expect(removed.status).toBe(403);
    expect((await removed.json()).error).toMatchObject({
      reason: 'ACTION_NOT_ALLOWED',
    });
    // A plan it proposes waits for the person, in its conversation, as
    // Sales Expert's.
    const proposed = await asAssistant('/plans', 'POST', {
      title: 'Comment on the lead',
      steps: [
        {
          op: 'comment.create',
          params: { entity: 'leads', id: lead.id, text: 'Called them.' },
        },
      ],
    });
    expect(proposed.status).toBe(201);
    expect((await proposed.json()).data).toMatchObject({
      status: 'pending',
      agentId: 'crm-assistant',
      agentName: 'Sales Expert',
      conversationId: 'conversation-a',
    });
  });

  it('names the records the steps of a plan refer to, as the reader may read them', async () => {
    const company = await service.save(actor('rep'), 'companies', {
      name: 'Named Optics',
    });
    const deal = await service.save(actor('rep'), 'opportunities', {
      name: 'Lens rollout',
      companyId: company.id,
      amount: 100,
    });
    const created = (
      await (
        await asRun('/plans', ['crm.plans/create'], 'POST', {
          title: 'Plan the demo',
          steps: [
            {
              op: 'record.create',
              params: {
                entity: 'tasks',
                values: {
                  name: 'Solution demo',
                  companyId: company.id,
                  opportunityId: deal.id,
                },
              },
            },
          ],
        })
      ).json()
    ).data as PlanOutcome['plan'];
    // Titled as the record pages title them: a deal with its company.
    expect(created.titles).toEqual({
      [toText(company.id)]: 'Named Optics',
      [toText(deal.id)]: 'Named Optics / Lens rollout',
    });
    const listed = await plans.list(actor('rep'), {
      page: 1,
      pageSize: 20,
    });
    expect(listed.data.find((p) => p.id === created.id)?.titles).toEqual(
      created.titles,
    );
  });

  it("lets a run set the CRM's agents to work directly and tells its conversation what they came to", async () => {
    const lead = await service.save(actor('rep'), 'leads', {
      name: 'Asked by the agent',
      company: 'Asking Co',
      source: 'website',
    });
    // Without the action, refused; with it, the request reaches the route
    // itself rather than being turned into a plan (no AI worker here).
    expect(
      (await asRun(`/leads/${lead.id}/evaluate`, [], 'POST', {})).status,
    ).toBe(403);
    const asked = await asRun(
      `/leads/${lead.id}/evaluate`,
      ['crm.aiWork/request'],
      'POST',
      {},
    );
    expect(asked.status).toBe(503);
    expect((await asked.json()).error.reason).not.toBe('PLAN_REQUIRED');
    expect((await heldActions(service, 'rep')).has('crm.aiWork/request')).toBe(
      true,
    );
    expect(
      (await heldActions(service, 'outsider')).has('crm.aiWork/request'),
    ).toBe(false);

    // A follow-up the run asked for, once finished, is told to its
    // conversation once, with what it suggests.
    delivered.length = 0;
    await database
      .query()
      .insertInto('crmHistory')
      .values({
        id: 'watched-entry',
        entity: 'leads',
        recordId: lead.id,
        actorId: 'rep',
        action: 'ai',
        source: 'ai',
        aiStatus: 'pending',
        ai: JSON.stringify({
          kind: 'evaluation',
          result: { recommendation: 'nurture', summary: 'Not this year.' },
        }),
        changes: JSON.stringify({}),
        createdAt: new Date().toISOString(),
      })
      .execute();
    await watchAiWork(database, {
      id: 'watched-entry',
      entity: 'leads',
      recordId: lead.id,
      userId: 'rep',
      conversationId: 'conversation-9',
    });
    const tell = deliverAiWork(fakeAgents, service);
    await tell('watched-entry');
    await tell('watched-entry');
    expect(delivered).toHaveLength(1);
    expect(delivered[0]).toMatchObject({
      conversationId: 'conversation-9',
      news: {
        notice: {
          type: 'aiWork',
          title: 'Asked by the agent / Asking Co',
          params: { entity: 'leads', outcome: 'ready' },
        },
        input: { type: 'signal' },
      },
    });
    expect((delivered[0].news.input as { text: string }).text).toContain(
      'Not this year.',
    );
    // Work no conversation asked for tells no one.
    await tell('unwatched-entry');
    expect(delivered).toHaveLength(1);

    // A card already made, shown in the run's conversation as its card,
    // the agent not woken; only the record's latest, and only from a run.
    delivered.length = 0;
    const shown = await asRun(
      '/decisions/watched-entry/show',
      ['crm.aiWork/request'],
      'POST',
    );
    expect(await shown.json()).toEqual({ data: { shown: true } });
    expect(delivered).toEqual([
      {
        conversationId: 'conversation-1',
        news: {
          notice: {
            code: 'news',
            type: 'aiWork',
            title: 'Asked by the agent / Asking Co',
            params: {
              entity: 'leads',
              recordId: lead.id,
              entryId: 'watched-entry',
              outcome: 'shown',
            },
          },
        },
      },
    ]);
    // Without a run, the scoped reader still cannot see another owner's lead.
    await authorization.permissionSets.create({
      key: 'own-lead-suggestions',
      grants: [
        collectionGrant('crmLeads', {
          read: { fields: fieldsFor('leads'), recordAccess: ['recordsIOwn'] },
        }),
      ],
    });
    await authorization.permissionSets.assign({
      permissionSet: 'own-lead-suggestions',
      subject: { type: 'user', id: 'restricted' },
    });
    expect(
      (await request('/decisions/watched-entry/show', 'restricted', 'POST'))
        .status,
    ).toBe(404);
    expect(
      (await request('/decisions/watched-entry/show', 'outsider', 'POST'))
        .status,
    ).toBe(403);
    // Once in a conversation, it is not put there again.
    await database
      .query()
      .insertInto('agConversationMessages')
      .values({
        id: 'shown-notice',
        conversationId: 'conversation-1',
        role: 'system',
        metadata: JSON.stringify({
          notice: (delivered[0].news as { notice: unknown }).notice,
        }),
      })
      .execute();
    await asRun(
      '/decisions/watched-entry/show',
      ['crm.aiWork/request'],
      'POST',
    );
    expect(delivered).toHaveLength(1);
    expect(
      await (
        await request('/decisions/watched-entry/show', 'rep', 'POST')
      ).json(),
    ).toEqual({ data: { shown: false } });
    expect(
      (
        await asRun(
          '/decisions/watched-entry/show',
          ['crm.aiWork/request'],
          'POST',
          undefined,
          'outsider',
        )
      ).status,
    ).toBe(403);
    await database
      .query()
      .insertInto('crmHistory')
      .values({
        id: 'newer-entry',
        entity: 'leads',
        recordId: lead.id,
        actorId: 'rep',
        action: 'ai',
        source: 'ai',
        aiStatus: 'pending',
        ai: JSON.stringify({
          kind: 'evaluation',
          result: { summary: 'Later.' },
        }),
        changes: JSON.stringify({}),
        createdAt: new Date(Date.now() + 1000).toISOString(),
      })
      .execute();
    const older = await asRun(
      '/decisions/watched-entry/show',
      ['crm.aiWork/request'],
      'POST',
    );
    expect(older.status).toBe(400);

    // A company's signals: started at once, the search going on, and what
    // it found told to the conversation.
    const company = await service.save(actor('rep'), 'companies', {
      name: 'Searched Co',
    });
    web.answers.push({
      text: JSON.stringify({
        events: [
          {
            type: 'funding',
            title: 'Searched Co raised a round.',
            date: new Date(Date.now() - 86_400_000).toISOString().slice(0, 10),
            refs: [1],
          },
        ],
      }),
      pages: [
        {
          index: 1,
          title: 'Round',
          url: 'https://n.example.cn/r',
          site: 'News',
        },
      ],
    });
    delivered.length = 0;
    const started = await asRun(
      `/companies/${company.id}/signals/request`,
      ['crm.aiWork/request'],
      'POST',
    );
    expect(started.status).toBe(202);
    await vi.waitFor(() => expect(delivered).toHaveLength(1));
    expect(delivered[0]).toMatchObject({
      conversationId: 'conversation-1',
      news: {
        notice: {
          type: 'aiWork',
          params: { entity: 'companies', outcome: 'ready' },
        },
      },
    });
    expect((delivered[0].news.input as { text: string }).text).toContain(
      'Searched Co raised a round.',
    );
    // Someone who may not edit the company is refused at once.
    expect(
      (
        await asRun(
          `/companies/${company.id}/signals/request`,
          ['crm.aiWork/request'],
          'POST',
          undefined,
          'outsider',
        )
      ).status,
    ).toBe(403);

    // A record's mail, read as the person from their own mailboxes.
    expect((await request(`/leads/${lead.id}/mail`)).status).toBe(401);
    expect((await request(`/leads/${lead.id}/mail`, 'outsider')).status).toBe(
      403,
    );
    expect(
      await (await asRun(`/leads/${lead.id}/mail`, ['crm.leads/view'])).json(),
    ).toEqual({ data: [] });
  });
});
