import { randomUUID } from 'node:crypto';
import {
  toText,
  type CrmRecord,
} from '../../../server/providers/crm/schema.js';
import {
  CompanySignals,
  companySignalsToken,
} from '../../../server/providers/crm/company-signals.js';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { ServiceContainer } from '@nocobase/service-provider';
import { type Actor } from '../../../server/providers/crm/authorization.js';
import { CrmService } from '../../../server/providers/crm/service.js';
import {
  captureOpportunity,
  matchCompany,
} from '../../../server/providers/crm/opportunity-capture.js';
import {
  approvalsSettled,
  recordOutcome,
} from '../../../server/providers/crm/feedback.js';
import {
  carried,
  pendingDecisions,
  stringValues,
} from '../../../server/providers/crm/lead-evaluation.js';
import {
  ApprovalReviewer,
  latestReview,
} from '../../../server/providers/crm/approval-review.js';
import {
  OpportunityEvaluator,
  checkTerms,
  latestOpportunityEvaluation,
  opportunityEvaluatorToken,
} from '../../../server/providers/crm/opportunity-evaluation.js';
import {
  dealSignal,
  scanDealSignals,
} from '../../../server/providers/crm/deal-signals.js';
import { crmGuidance } from '../../../server/providers/crm/guidance.js';
import { fakeModel } from '../../setup/model-fake.js';
import {
  actor,
  appContainer,
  authorization,
  checkLateFollowUp,
  collectionGrant,
  crmWithCustomOptions,
  database,
  fakeSearcher,
  pinAiLanguage,
  request,
  service,
  startCrmServer,
} from '../../helpers/crm-server.js';

startCrmServer();

describe('CRM opportunity follow-up', () => {
  // The cards are written in Chinese, as the verdicts below are.
  pinAiLanguage('zh-CN');
  // The model gateway as the follow-up asks it (tests/setup/model-fake.ts):
  // each turn answers `verdict`.
  const following = (verdict: unknown) => {
    const container = new ServiceContainer();
    const { prompts } = fakeModel(container, verdict);
    return { evaluator: new OpportunityEvaluator(service, container), prompts };
  };
  const deal = async (name: string) => {
    const company = await service.save(actor('rep'), 'companies', {
      name: `${name} 客户`,
    });
    const contact = await service.save(actor('rep'), 'contacts', {
      name: `${name} 王总`,
      companyId: company.id,
    });
    const opportunity = await service.save(actor('rep'), 'opportunities', {
      name,
      companyId: company.id,
      amount: 50000,
      stage: 'qualification',
      contacts: [{ contactId: contact.id, role: 'decisionMaker' }],
    });
    return { company, contact, opportunity };
  };
  const advance = {
    recommendation: 'advance',
    confidence: 'medium',
    stage: 'validation',
    summary: '演示做过，客户在社区版上试用并反馈良好。',
    reasons: ['上周演示后客户试用了两个场景（活动）'],
    risks: ['还没见过拍板人'],
    nextStep: { type: 'task', subject: '技术评估会', inDays: 2 },
    prep: ['带上部署方案'],
    questions: ['数据库用什么？'],
    email: null,
    updates: [
      {
        field: 'expectedCloseAt',
        value: '2026-12-31',
        reason: '客户说年底上线',
      },
      { field: 'amount', value: '60000', reason: '加了实施服务' },
    ],
    changes: [],
  };

  it.each(['success', 'failure'] as const)(
    'ignores a late opportunity follow-up %s after rerun',
    async (outcome) => {
      const { company, contact, opportunity } = await deal(
        `Late deal ${outcome}`,
      );
      onTestFinished(async () => {
        const admin = actor('admin');
        await service.remove(admin, 'opportunities', opportunity.id);
        await service.remove(admin, 'contacts', contact.id);
        await service.remove(admin, 'companies', company.id);
      });
      await checkLateFollowUp(
        OpportunityEvaluator,
        opportunity.id,
        advance,
        outcome,
        'rerun',
      );
    },
  );

  it('follows a deal up as its owner and applies an accepted advance', async () => {
    const enabled = vi
      .spyOn(service, 'assistantEnabled')
      .mockResolvedValue(true);
    try {
      const { company, opportunity } = await deal('跟进报工系统');
      await service.save(actor('rep'), 'tasks', {
        name: '产品演示',
        status: 'completed',
        dueAt: '2026-09-20T02:00:00Z',
        opportunityId: opportunity.id,
        companyId: company.id,
        result: '客户在社区版上试了两个场景，反馈良好',
      });
      const { evaluator, prompts } = following(advance);
      const entry = await evaluator.request(actor('rep'), opportunity.id);
      expect(entry).toMatchObject({ status: 'running' });
      await evaluator.idle();
      // The skill, the deal, its people and what came of its tasks, in one
      // turn: no model searching here, so no web research.
      expect(prompts).toHaveLength(1);
      expect(prompts.at(-1)).toContain('the web was not searched');
      expect(prompts.at(-1)).toContain('# Opportunity follow-up');
      expect(prompts.at(-1)).toContain('跟进报工系统');
      expect(prompts.at(-1)).toContain('决策');
      expect(prompts.at(-1)).toContain('客户在社区版上试了两个场景');
      const pending = await latestOpportunityEvaluation(
        service,
        actor('rep'),
        opportunity.id,
      );
      expect(pending).toMatchObject({
        status: 'pending',
        ai: {
          result: {
            recommendation: 'advance',
            stage: 'validation',
            updates: [
              { field: 'expectedCloseAt', value: '2026-12-31', current: null },
              { field: 'amount', value: '60000', current: '50000' },
            ],
          },
        },
      });
      // Waiting on its owner, beside the leads.
      const waiting = await pendingDecisions(service, actor('rep'));
      expect(waiting.data.find((row) => row.id === pending!.id)).toMatchObject({
        entity: 'opportunities',
        opportunity: { name: '跟进报工系统', company: '跟进报工系统 客户' },
      });
      // Accepted with only the date picked: the stage moves, the date is
      // set, the amount stays, and the meeting is planned on the deal.
      const decided = await evaluator.decide(
        actor('rep'),
        opportunity.id,
        pending!.id,
        'accept',
        ['expectedCloseAt'],
        { name: '技术评估会（含部署）' },
      );
      expect(decided).toMatchObject({
        status: 'accepted',
        ai: { updatedFields: ['expectedCloseAt'] },
      });
      const after = await service.get(
        actor('rep'),
        'opportunities',
        opportunity.id,
      );
      expect(after.stage).toBe('validation');
      expect(Number(after.amount)).toBe(50000);
      expect(toText(after.expectedCloseAt).slice(0, 10)).toBe('2026-12-31');
      const planned = await service.get(
        actor('rep'),
        'tasks',
        toText(decided.ai.taskId),
      );
      expect(planned).toMatchObject({
        name: '技术评估会（含部署）',
        status: 'open',
        opportunityId: opportunity.id,
        companyId: company.id,
      });
      expect(toText(planned.description)).toContain('带上部署方案');
      // Recorded as the AI's proposal the person confirmed.
      const changes = await service.historyOf(
        actor('rep'),
        'opportunities',
        opportunity.id,
        { pageSize: 50 },
      );
      expect(
        changes.data
          .filter((event) => event.entity === 'opportunities')
          .map((event) => [event.action, event.source]),
      ).toContainEqual(['stage', 'assistant']);
      await expect(
        evaluator.decide(actor('rep'), opportunity.id, pending!.id, 'dismiss'),
      ).rejects.toMatchObject({ code: 'evaluationDecided' });
    } finally {
      enabled.mockRestore();
    }
  });

  it('pauses or loses a deal with its reason and plans the task to come back', async () => {
    const dealWords = async () =>
      (await import('../../../server/locales/crm-ai/texts/index.js')).aiTexts(
        (
          await import('../../../server/locales/crm-ai/languages.js')
        ).aiLanguageOf((await service.settings()).aiLanguage),
      ).dealWords;
    const enabled = vi
      .spyOn(service, 'assistantEnabled')
      .mockResolvedValue(true);
    try {
      const { opportunity: paused } = await deal('暂停的商机');
      const pause = following({
        ...advance,
        recommendation: 'pause',
        stage: null,
        nextStep: null,
        pauseReason: 'budgetDeferred',
        resumeInDays: 60,
      });
      await pause.evaluator.request(actor('rep'), paused.id);
      await pause.evaluator.idle();
      const card = await latestOpportunityEvaluation(
        service,
        actor('rep'),
        paused.id,
      );
      // Pausing changes neither amount nor date, nor plans a next step.
      expect(card?.ai.result).toMatchObject({
        recommendation: 'pause',
        nextStep: null,
        pauseReason: 'budgetDeferred',
        resumeInDays: 60,
      });
      const decided = await pause.evaluator.decide(
        actor('rep'),
        paused.id,
        card!.id,
        'accept',
        ['amount'],
      );
      const pausedNow = await service.get(
        actor('rep'),
        'opportunities',
        paused.id,
      );
      expect(pausedNow).toMatchObject({
        stage: 'paused',
        pauseReason: 'budgetDeferred',
      });
      expect(Number(pausedNow.amount)).toBe(60000);
      expect(toText(pausedNow.resumeAt)).not.toBe('');
      expect(
        await service.get(actor('rep'), 'tasks', toText(decided.ai.taskId)),
        // Named in the AI's language, whoever decides.
      ).toMatchObject({ name: (await dealWords()).resume });

      const { opportunity: lost } = await deal('输掉的商机');
      const lose = following({
        ...advance,
        recommendation: 'lose',
        confidence: 'low',
        lostReason: 'toCompetitor',
        revisitInDays: 180,
      });
      await lose.evaluator.request(actor('rep'), lost.id);
      await lose.evaluator.idle();
      const lostCard = await latestOpportunityEvaluation(
        service,
        actor('rep'),
        lost.id,
      );
      // Losing keeps no stage, next step or updates of its own.
      expect(lostCard?.ai.result).toMatchObject({
        recommendation: 'lose',
        confidence: null,
        stage: null,
        nextStep: null,
        updates: [],
        lostReason: 'toCompetitor',
        revisitInDays: 180,
      });
      const lostDecision = await lose.evaluator.decide(
        actor('rep'),
        lost.id,
        lostCard!.id,
        'accept',
      );
      expect(
        await service.get(actor('rep'), 'opportunities', lost.id),
      ).toMatchObject({ stage: 'lost', lostReason: 'toCompetitor' });
      expect(
        await service.get(
          actor('rep'),
          'tasks',
          toText(lostDecision.ai.taskId),
        ),
      ).toMatchObject({ name: (await dealWords()).revisit });
      // A closed deal has nothing to follow up.
      await expect(
        lose.evaluator.request(actor('rep'), lost.id),
      ).rejects.toMatchObject({ code: 'opportunityClosed' });
    } finally {
      enabled.mockRestore();
    }
  });

  it('follows a deal up again after an outcome on one of its tasks', async () => {
    const enabled = vi
      .spyOn(service, 'assistantEnabled')
      .mockResolvedValue(true);
    try {
      const { company, opportunity } = await deal('结果后跟进');
      const { evaluator } = following({ ...advance, stage: null });
      const task = await service.save(actor('rep'), 'tasks', {
        name: '电话确认',
        status: 'open',
        dueAt: new Date(Date.now() + 86_400_000).toISOString(),
        opportunityId: opportunity.id,
        companyId: company.id,
      });
      expect(
        await recordOutcome(
          service,
          { opportunities: evaluator },
          actor('rep'),
          toText(task.id),
          { outcome: '客户确认下周做概念验证' },
        ),
      ).toEqual({ followUp: true });
      await evaluator.idle();
      // Advancing without a stage to move to is keeping at it.
      expect(
        (
          await latestOpportunityEvaluation(
            service,
            actor('rep'),
            opportunity.id,
          )
        )?.ai.result,
      ).toMatchObject({ recommendation: 'continue', stage: null });
    } finally {
      enabled.mockRestore();
    }
  });

  it('follows up the deal a conversion opens unless the person unticks it', async () => {
    const opened = vi.fn();
    service.opportunityOpened = opened;
    try {
      const first = await service.save(actor('rep'), 'leads', {
        name: '转化跟进',
        company: '转化跟进精工',
      });
      const converted = await request(
        `/leads/${toText(first.id)}/convert`,
        'rep',
        'POST',
        { createOpportunity: true, opportunityName: '转化跟进系统', amount: 0 },
      );
      expect(converted.status).toBe(200);
      const lead = ((await converted.json()) as { data: CrmRecord }).data;
      expect(opened).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'rep' }),
        lead.convertedOpportunityId,
      );
      opened.mockClear();
      const second = await service.save(actor('rep'), 'leads', {
        name: '不跟进',
        company: '不跟进精工',
      });
      expect(
        (
          await request(`/leads/${toText(second.id)}/convert`, 'rep', 'POST', {
            createOpportunity: true,
            opportunityName: '不跟进系统',
            amount: 0,
            followUp: false,
          })
        ).status,
      ).toBe(200);
      expect(opened).not.toHaveBeenCalled();
    } finally {
      service.opportunityOpened = undefined;
    }
  });
  it('reads a value the model wrote as a number', () => {
    expect(
      stringValues({
        recommendation: 'continue',
        updates: [{ field: 'amount', value: 50000, reason: '按专业版' }],
        enrich: [{ field: 'website', value: 'https://a.test', source: null }],
      }),
    ).toMatchObject({
      updates: [{ field: 'amount', value: '50000' }],
      enrich: [{ field: 'website', value: 'https://a.test' }],
    });
  });
  it("looks the deal's company up on the web while its particulars are incomplete", async () => {
    const enabled = vi
      .spyOn(service, 'assistantEnabled')
      .mockResolvedValue(true);
    try {
      const { company, opportunity } = await deal('联网补全');
      const container = new ServiceContainer();
      const { prompts } = fakeModel(container, {
        ...advance,
        updates: [],
        enrich: [
          {
            field: 'website',
            value: 'https://lianwang.test',
            source: 'ref_1',
          },
          // A page the look-up never read: left out.
          { field: 'employees', value: '201-500', source: 'https://made.up' },
        ],
      });
      const searches: string[] = [];
      const works: string[] = [];
      let searching: 'answer' | 'fail' | 'none' = 'answer';
      container.instance(
        companySignalsToken,
        new CompanySignals(service, (work) => {
          works.push(work);
          return searching === 'none'
            ? null
            : fakeSearcher(
                () => ({
                  text: '1. 联网补全客户做精密零件 [ref_1]',
                  pages: [
                    {
                      title: '联网补全官网',
                      url: 'https://lianwang.test/about',
                    },
                  ],
                  fail: searching === 'fail',
                }),
                (question) => searches.push(question),
              );
        }),
      );
      const evaluator = new OpportunityEvaluator(service, container);
      const run = async () => {
        await evaluator.request(actor('rep'), opportunity.id);
        await evaluator.idle();
        return (await latestOpportunityEvaluation(
          service,
          actor('rep'),
          opportunity.id,
        ))!;
      };

      // A company known by its name alone: looked up with the opportunity
      // follow-up agent's own model, only who it is, before the follow-up.
      const first = await run();
      expect(searches).toHaveLength(1);
      expect(works).toEqual(['opportunities']);
      expect(searches[0]).toContain(
        'Look up this company on the web: 联网补全 客户',
      );
      expect(searches[0]).not.toContain('What changed there');
      expect(prompts.at(-1)).toContain('# Web research');
      expect(prompts.at(-1)).toContain('made for this follow-up');
      expect(prompts.at(-1)).toContain(
        '[ref_1] 联网补全官网 (lianwang.test): https://lianwang.test/about',
      );
      expect(first.status).toBe('pending');
      expect(first.ai.researchedAt).toBe(first.ai.research?.at);
      expect(first.ai.researchMiss).toBeUndefined();
      expect(first.ai.result?.enrich).toEqual([
        {
          field: 'website',
          value: 'https://lianwang.test',
          source: 'https://lianwang.test/about',
          current: null,
        },
      ]);

      // Followed up again soon after: no search, the look-up read as an
      // earlier one and nothing offered from it.
      const second = await run();
      expect(searches).toHaveLength(1);
      expect(prompts.at(-1)).toContain('for an earlier follow-up');
      expect(prompts.at(-1)).toContain('the web was not searched');
      expect(second.ai.research).toBeUndefined();
      expect(second.ai.result?.enrich).toEqual([]);

      // A person renaming the company: looked up again; the search failing,
      // the follow-up goes on, the card saying so.
      await service.save(
        actor('rep'),
        'companies',
        { name: '联网补全 集团' },
        company.id,
      );
      searching = 'fail';
      const failed = await run();
      expect(searches).toHaveLength(2);
      expect(failed.status).toBe('pending');
      expect(failed.ai.research).toBeUndefined();
      expect(failed.ai.researchMiss).toBe('failed');

      // No model searching: the same, for that reason.
      await service.save(
        actor('rep'),
        'companies',
        { website: 'https://jituan.test' },
        company.id,
      );
      searching = 'none';
      const unavailable = await run();
      expect(searches).toHaveLength(2);
      expect(unavailable.ai.researchMiss).toBe('unavailable');

      // Its particulars complete: never looked up, whatever changed.
      searching = 'answer';
      await service.save(
        actor('rep'),
        'companies',
        {
          name: '联网补全 股份',
          industry: 'manufacturing',
          employees: '51-200',
          country: 'CN',
          state: '江苏',
          city: '苏州',
          description: '精密零件制造商',
        },
        company.id,
      );
      const complete = await run();
      expect(searches).toHaveLength(2);
      expect(complete.ai.researchMiss).toBeUndefined();
      expect(complete.ai.research).toBeUndefined();
    } finally {
      enabled.mockRestore();
    }
  });

  async function companyCard(crm: CrmService, name: string, verdict: object) {
    const { company, contact, opportunity } = await deal(name);
    onTestFinished(async () => {
      const admin = actor('admin');
      await service.remove(admin, 'opportunities', opportunity.id);
      await service.remove(admin, 'contacts', contact.id);
      await service.remove(admin, 'companies', company.id);
    });
    const container = new ServiceContainer();
    fakeModel(container, { ...advance, nextStep: null, ...verdict });
    container.instance(
      companySignalsToken,
      new CompanySignals(crm, () =>
        fakeSearcher(() => ({
          text: 'Company profile [ref_1]',
          pages: [{ title: 'Profile', url: 'https://profile.test/about' }],
        })),
      ),
    );
    const evaluator = new OpportunityEvaluator(crm, container);
    await evaluator.request(actor('rep'), opportunity.id);
    await evaluator.idle();
    const card = await latestOpportunityEvaluation(
      crm,
      actor('rep'),
      opportunity.id,
    );
    expect(card?.status).toBe('pending');
    return { company, opportunity, card: card!, evaluator };
  }

  it.each(['company', 'field', 'record'])(
    'accepts a deal without %s write access to the suggested company details',
    async (access) => {
      const crm = new CrmService(database, authorization);
      crm.aiCheck = async () => true;
      const { company, opportunity, card } = await companyCard(
        crm,
        `Restricted ${access}`,
        {
          enrich: [{ field: 'industry', value: 'technology', source: 'ref_1' }],
        },
      );
      expect(card.ai.result?.enrich).toMatchObject([
        { field: 'industry', value: 'technology' },
      ]);
      const path = `/opportunities/${opportunity.id}/evaluations/${card.id}`;
      const body = { decision: 'accept', fields: ['industry'] };
      const all = { fields: '*', recordAccess: ['allRecords'] } as const;
      const sets = authorization.permissionSets;
      const set = await sets.create({
        key: `deal-without-${access}-write`,
        grants: [
          collectionGrant('crmLeads', { read: all }),
          collectionGrant('crmOpportunities', {
            read: all,
            update: { ...all, fields: ['stage'] },
          }),
          collectionGrant('crmContacts', { read: all }),
          collectionGrant('crmCompanies', {
            read: all,
            ...(access === 'field' && { update: { ...all, fields: ['name'] } }),
            ...(access === 'record' && {
              update: { ...all, recordAccess: ['recordsIOwn'] },
            }),
          }),
        ],
      });
      const assignment = await sets.assign({
        permissionSet: set.key,
        subject: { type: 'user', id: 'restricted' },
      });
      onTestFinished(async () => {
        await sets.revoke(assignment.id);
        await sets.delete(set.key);
      });
      const direct = await request(`${path}/enrich`, 'restricted', 'POST', {
        fields: body.fields,
      });
      expect(direct.status).toBe(access === 'record' ? 404 : 403);
      const denied = await request(`${path}/decide`, 'restricted', 'POST', {
        decision: 'accept',
        fields: ['industry', 'amount'],
      });
      expect(denied.status).toBe(403);
      const response = await request(
        `${path}/decide`,
        'restricted',
        'POST',
        body,
      );
      expect(response.status).toBe(200);
      const saved = await latestOpportunityEvaluation(
        crm,
        actor('rep'),
        opportunity.id,
      );
      expect(saved?.status).toBe('accepted');
      expect(saved?.ai.enrichedFields).toBeUndefined();
      expect(saved?.ai.enrichedAt).toBeUndefined();
      expect(
        (await service.get(actor('rep'), 'companies', company.id)).industry,
      ).toBeNull();
      const after = await service.get(
        actor('rep'),
        'opportunities',
        opportunity.id,
      );
      expect(after.stage).toBe('validation');
      expect(Number(after.amount)).toBe(50000);
    },
  );

  it('keeps only configured options for the deal and its company', async () => {
    const crm = crmWithCustomOptions();
    const { company, opportunity, card, evaluator } = await companyCard(
      crm,
      'Custom deal options',
      {
        updates: [
          { field: 'currency', value: 'EUR', reason: 'Quote' },
          { field: 'currency', value: 'chf', reason: 'Quote' },
          { field: 'source', value: 'website', reason: 'Lead' },
          { field: 'source', value: 'webinar', reason: 'Lead' },
          { field: 'businessType', value: 'renewal', reason: 'Quote' },
          { field: 'businessType', value: 'pilot', reason: 'Quote' },
        ],
        enrich: [
          { field: 'industry', value: 'technology', source: 'ref_1' },
          { field: 'industry', value: 'robotics', source: 'ref_1' },
          { field: 'employees', value: '1-10', source: 'ref_1' },
          { field: 'employees', value: '1-25', source: 'ref_1' },
        ],
      },
    );
    const updates = {
      currency: 'CHF',
      source: 'webinar',
      businessType: 'pilot',
    };
    const findings = { industry: 'robotics', employees: '1-25' };
    const rep = actor('rep');
    // If the options changed while the card was pending, a validation error
    // on the company must still roll back the deal advance.
    await expect(
      appContainer
        .resolve(opportunityEvaluatorToken)
        .decide(rep, opportunity.id, card.id, 'accept', ['industry']),
    ).rejects.toMatchObject({ code: 'invalidInput', field: 'industry' });
    expect((await crm.get(rep, 'opportunities', opportunity.id)).stage).toBe(
      'qualification',
    );
    await evaluator.decide(
      rep,
      opportunity.id,
      card.id,
      'accept',
      Object.keys({ ...updates, ...findings }),
    );
    expect(await crm.get(rep, 'opportunities', opportunity.id)).toMatchObject(
      updates,
    );
    expect(await crm.get(rep, 'companies', company.id)).toMatchObject(findings);
  });

  // A follow-up fills or corrects the deal's own fields from its material:
  // each checked against what the field takes.
  it("suggests the deal's other fields too, each as the field takes it", async () => {
    const enabled = vi
      .spyOn(service, 'assistantEnabled')
      .mockResolvedValue(true);
    try {
      const { opportunity } = await deal('补字段商机');
      const run = following({
        ...advance,
        stage: null,
        recommendation: 'continue',
        approvals: [],
        updates: [
          { field: 'businessType', value: 'renewal', reason: '续约（活动）' },
          { field: 'businessType', value: '续约', reason: '重复的一条' },
          { field: 'source', value: 'exhibition', reason: '展会（线索）' },
          { field: 'currency', value: 'eur', reason: '客户按欧元报价（备注）' },
          {
            field: 'description',
            value: '售后工单与备件管理，一期华东 120 个网点',
            reason: '商务谈判反馈',
          },
        ],
      });
      await run.evaluator.request(actor('rep'), opportunity.id);
      await run.evaluator.idle();
      const card = await latestOpportunityEvaluation(
        service,
        actor('rep'),
        opportunity.id,
      );
      expect(
        card?.ai.result?.updates.map((u) => [u.field, u.value, u.current]),
      ).toEqual([
        ['businessType', 'renewal', null],
        ['source', 'exhibition', 'other'],
        ['currency', 'EUR', 'USD'],
        ['description', '售后工单与备件管理，一期华东 120 个网点', null],
      ]);
      // Accepting writes the ticked ones.
      await run.evaluator.decide(
        actor('rep'),
        opportunity.id,
        card!.id,
        'accept',
        ['businessType', 'description'],
      );
      expect(
        await service.get(actor('rep'), 'opportunities', opportunity.id),
      ).toMatchObject({
        businessType: 'renewal',
        description: '售后工单与备件管理，一期华东 120 个网点',
      });
    } finally {
      enabled.mockRestore();
    }
  });

  // An email card writes what it ticked before its message goes, so a
  // refused send keeps it; the accept after the send leaves it be.
  it("writes a deal's ticked updates ahead of the accept, which then leaves them be", async () => {
    const enabled = vi
      .spyOn(service, 'assistantEnabled')
      .mockResolvedValue(true);
    try {
      const { opportunity } = await deal('先写字段');
      const run = following({
        ...advance,
        stage: null,
        recommendation: 'continue',
        approvals: [],
        updates: [
          { field: 'businessType', value: 'renewal', reason: '续约（活动）' },
          { field: 'source', value: 'exhibition', reason: '展会（线索）' },
        ],
      });
      await run.evaluator.request(actor('rep'), opportunity.id);
      await run.evaluator.idle();
      const card = await latestOpportunityEvaluation(
        service,
        actor('rep'),
        opportunity.id,
      );
      const written = await run.evaluator.enrich(
        actor('rep'),
        opportunity.id,
        card!.id,
        ['businessType'],
      );
      expect(written.status).toBe('pending');
      expect(written.ai.updatedFields).toEqual(['businessType']);
      expect(
        await service.get(actor('rep'), 'opportunities', opportunity.id),
      ).toMatchObject({ businessType: 'renewal' });
      // Changed by a person meanwhile, it is not put back by the accept.
      await service.save(
        actor('rep'),
        'opportunities',
        { businessType: 'expansion' },
        opportunity.id,
      );
      const accepted = await run.evaluator.decide(
        actor('rep'),
        opportunity.id,
        card!.id,
        'accept',
        ['businessType', 'source'],
      );
      expect(accepted.ai.updatedFields).toEqual(['businessType', 'source']);
      expect(
        await service.get(actor('rep'), 'opportunities', opportunity.id),
      ).toMatchObject({ businessType: 'expansion', source: 'exhibition' });
      // Nothing ticked that is left to write is refused.
      await expect(
        run.evaluator.enrich(actor('rep'), opportunity.id, card!.id, [
          'businessType',
        ]),
      ).rejects.toMatchObject({ code: 'invalidInput' });
    } finally {
      enabled.mockRestore();
    }
  });

  // A deal and its company share field names: the deal's updates and the
  // company's findings are picked apart, so one of the same name is
  // written only where it was ticked.
  it("writes a deal's fields apart from its company's of the same name", async () => {
    const enabled = vi
      .spyOn(service, 'assistantEnabled')
      .mockResolvedValue(true);
    try {
      const { company, opportunity } = await deal('同名字段');
      const run = following({
        ...advance,
        stage: null,
        recommendation: 'continue',
        approvals: [],
        updates: [
          { field: 'description', value: '采购 200 套', reason: '邮件' },
        ],
      });
      await run.evaluator.request(actor('rep'), opportunity.id);
      await run.evaluator.idle();
      const card = await latestOpportunityEvaluation(
        service,
        actor('rep'),
        opportunity.id,
      );
      // The company's finding of the same name, as a web look-up gives it.
      await database
        .query()
        .updateTable('crmHistory')
        .set({
          ai: JSON.stringify({
            kind: 'evaluation',
            ...card!.ai,
            result: {
              ...card!.ai.result,
              enrich: [
                {
                  field: 'description',
                  value: '精密零件制造商',
                  source: null,
                  current: null,
                },
              ],
            },
          }),
        })
        .where('id', '=', card!.id)
        .execute();
      // The company's alone: the deal keeps its description.
      const written = await run.evaluator.enrich(
        actor('rep'),
        opportunity.id,
        card!.id,
        [],
        ['description'],
      );
      expect(written.ai.enrichedFields).toEqual(['description']);
      expect(written.ai.updatedFields).toBeUndefined();
      expect(
        (await service.get(actor('rep'), 'companies', company.id)).description,
      ).toBe('精密零件制造商');
      expect(
        (await service.get(actor('rep'), 'opportunities', opportunity.id))
          .description,
      ).toBeFalsy();
      // The deal's alone, with the accept, after the company's were written.
      const accepted = await run.evaluator.decide(
        actor('rep'),
        opportunity.id,
        card!.id,
        'accept',
        ['description'],
        undefined,
        undefined,
        undefined,
        [],
      );
      expect(accepted.ai.updatedFields).toEqual(['description']);
      expect(
        (await service.get(actor('rep'), 'opportunities', opportunity.id))
          .description,
      ).toBe('采购 200 套');
    } finally {
      enabled.mockRestore();
    }
  });

  // The customer's people with a part in the deal: a role changed, a
  // contact of the company added, a person created; written as ticked.
  it("proposes the customer's people and their parts, and sets the ones kept", async () => {
    const enabled = vi
      .spyOn(service, 'assistantEnabled')
      .mockResolvedValue(true);
    try {
      const { company, opportunity } = await deal('联系人角色');
      // On the company but not on the deal.
      const liu = await service.save(actor('rep'), 'contacts', {
        name: '刘总',
        companyId: company.id,
      });
      const run = following({
        ...advance,
        stage: null,
        recommendation: 'continue',
        updates: [],
        approvals: [],
        people: [
          // On the deal as decision maker already: left out.
          {
            name: '联系人角色 王总',
            role: 'decisionMaker',
            jobTitle: null,
            phone: null,
            email: null,
            reason: '拍板（会议）',
          },
          {
            name: '刘总',
            role: 'decisionMaker',
            jobTitle: '信息管理部总监',
            phone: null,
            email: null,
            reason: '最终签字人（商务谈判）',
          },
          {
            name: '老陈',
            role: 'evaluator',
            jobTitle: 'SAP 负责人',
            phone: '138 0000 1111',
            email: null,
            reason: '负责接口评估（演示）',
          },
        ],
      });
      await run.evaluator.request(actor('rep'), opportunity.id);
      await run.evaluator.idle();
      const card = await latestOpportunityEvaluation(
        service,
        actor('rep'),
        opportunity.id,
      );
      expect(card?.ai.result?.contacts).toMatchObject([
        {
          name: '刘总',
          role: 'decisionMaker',
          contactId: liu.id,
          currentRole: null,
        },
        {
          name: '老陈',
          role: 'evaluator',
          contactId: null,
          phone: '13800001111',
          currentRole: null,
        },
      ]);
      // Both kept: 刘总 added, 老陈 created and added.
      const decided = await run.evaluator.decide(
        actor('rep'),
        opportunity.id,
        card!.id,
        'accept',
        [],
        {},
        [],
        [0, 1],
      );
      expect(decided.ai.keptContacts).toHaveLength(2);
      const after = await service.get(
        actor('rep'),
        'opportunities',
        opportunity.id,
      );
      const roles = Object.fromEntries(
        (after.contacts as { contactId: string; role: string }[]).map((c) => [
          c.contactId,
          c.role,
        ]),
      );
      expect(roles[toText(liu.id)]).toBe('decisionMaker');
      const chen = (
        await service.list(actor('rep'), 'contacts', {
          companyId: toText(company.id),
          pageSize: 50,
        })
      ).data.find((c) => c.name === '老陈');
      expect(chen).toMatchObject({
        jobTitle: 'SAP 负责人',
        phone: '13800001111',
      });
      expect(roles[toText(chen!.id)]).toBe('evaluator');
    } finally {
      enabled.mockRestore();
    }
  });

  // An approval rejected is proposed again only once something has happened
  // since: what was missing supplied (a comment, a task done).
  it('proposes a rejected kind again only after something new', async () => {
    const enabled = vi
      .spyOn(service, 'assistantEnabled')
      .mockResolvedValue(true);
    try {
      const { opportunity } = await deal('驳回后重提');
      const rejected = await service.save(actor('rep'), 'approvals', {
        name: '3 月底上线',
        opportunityId: opportunity.id,
        topic: 'commitment',
        approverId: 'manager',
      });
      await service.approvalAction(actor('rep'), rejected.id, 'submit');
      await service.approvalAction(
        actor('manager'),
        toText(rejected.id),
        'reject',
        '请补充实施里程碑',
      );
      const proposed = async () => {
        const run = following({
          ...advance,
          stage: null,
          recommendation: 'continue',
          updates: [],
          terms: [
            {
              topic: 'commitment',
              term: '3 月底上线',
              beyondStandard: true,
              approval: null,
              why: '补充里程碑后重新提交',
            },
          ],
        });
        await run.evaluator.request(actor('rep'), opportunity.id);
        await run.evaluator.idle();
        return (
          await latestOpportunityEvaluation(
            service,
            actor('rep'),
            opportunity.id,
          )
        )?.ai.result;
      };
      // Nothing since the rejection: not proposed, the term rejected.
      expect(await proposed()).toMatchObject({
        approvals: [],
        terms: [{ status: 'rejected', approval: '3 月底上线' }],
      });
      // The milestones written down since: proposed.
      await service.addComment(
        actor('rep'),
        'opportunities',
        toText(opportunity.id),
        '实施里程碑：11 月需求、1 月上线测试、3 月底华东上线',
      );
      expect((await proposed())?.approvals).toEqual([
        {
          topic: 'commitment',
          name: '3 月底上线',
          description: '补充里程碑后重新提交',
        },
      ]);
    } finally {
      enabled.mockRestore();
    }
  });

  // An amount a person accepted stands: the next follow-up suggesting
  // another with nothing new since is not offered, and is once there is.
  it('keeps an accepted amount unless something has happened since', async () => {
    const enabled = vi
      .spyOn(service, 'assistantEnabled')
      .mockResolvedValue(true);
    try {
      const { opportunity } = await deal('采纳过的金额');
      const verdict = (value: string) => ({
        ...advance,
        stage: null,
        recommendation: 'continue',
        updates: [{ field: 'amount', value, reason: '85 折已批' }],
        approvals: [],
      });
      const first = following(verdict('42500'));
      await first.evaluator.request(actor('rep'), opportunity.id);
      await first.evaluator.idle();
      const card = await latestOpportunityEvaluation(
        service,
        actor('rep'),
        opportunity.id,
      );
      await first.evaluator.decide(
        actor('rep'),
        opportunity.id,
        card!.id,
        'accept',
        ['amount'],
      );
      expect(
        Number(
          (await service.get(actor('rep'), 'opportunities', opportunity.id))
            .amount,
        ),
      ).toBe(42500);
      const again = async () => {
        const run = following(verdict('35700'));
        await run.evaluator.request(actor('rep'), opportunity.id);
        await run.evaluator.idle();
        return (
          await latestOpportunityEvaluation(
            service,
            actor('rep'),
            opportunity.id,
          )
        )?.ai.result?.updates;
      };
      // The same facts read again: not offered.
      expect(await again()).toEqual([]);
      // A comment since: offered.
      await service.addComment(
        actor('rep'),
        'opportunities',
        toText(opportunity.id),
        '客户确认一期金额按 35.7 万签',
      );
      expect((await again())?.map((u) => u.value)).toEqual(['35700']);
    } finally {
      enabled.mockRestore();
    }
  });

  // The terms the model lists are checked by the code: an approval it names
  // covers a term only when that approval is approved (or pending); one it
  // names that was rejected marks the term rejected, which holds the deal
  // back without a resubmission on the spot; a term never asked for (or
  // named after a withdrawn one) needs approval, and one is proposed for it
  // when the model proposed none of its kind.
  it("checks every term against the deal's approvals itself", () => {
    const dealApprovals = [
      { name: '一期8折优惠申请', topic: 'discount', status: 'approved' },
      { name: '3-3-4付款账期申请', topic: 'paymentTerms', status: 'rejected' },
      { name: '源码交付条款申请', topic: 'contractTerms', status: 'withdrawn' },
    ];
    const { terms, approvals, holdsBack } = checkTerms(
      [
        {
          topic: 'discount',
          term: '85 折',
          beyondStandard: true,
          approval: '一期8折优惠申请',
        },
        // The model's word that the rejected one covers it is not taken.
        {
          topic: 'paymentTerms',
          term: '4-3-3，尾款验收后 60 天',
          beyondStandard: true,
          approval: '3-3-4付款账期申请',
        },
        {
          topic: 'contractTerms',
          term: '源码托管，违约金上限 5%',
          beyondStandard: true,
          approval: null,
          why: '客户接受源码托管',
        },
        {
          topic: 'commitment',
          term: '3 月底上线',
          beyondStandard: true,
          approval: null,
        },
        {
          topic: 'other',
          term: '合同用我方模板',
          beyondStandard: false,
          approval: null,
        },
      ],
      dealApprovals,
      '。超出审批标准。',
    );
    expect(terms.map((t) => t.status)).toEqual([
      'approved',
      'rejected',
      'needed',
      'needed',
      'standard',
    ]);
    expect(terms[0].approval).toBe('一期8折优惠申请');
    expect(terms[1].approval).toBe('3-3-4付款账期申请');
    // One for each term needing approval, under the term's words and the
    // model's why (or the standard wording), none for the rejected payment
    // terms with nothing new since.
    expect(approvals).toEqual([
      {
        topic: 'contractTerms',
        name: '源码托管，违约金上限 5%',
        description: '客户接受源码托管',
      },
      {
        topic: 'commitment',
        name: '3 月底上线',
        description: '3 月底上线。超出审批标准。',
      },
    ]);
    // Something new since the payment terms were rejected: asked again.
    expect(
      checkTerms(
        [
          {
            topic: 'paymentTerms',
            term: '4-3-3，尾款验收后 60 天',
            beyondStandard: true,
            approval: '3-3-4付款账期申请',
          },
        ],
        dealApprovals,
        '',
        new Set(['paymentTerms']),
      ).approvals.map((a) => a.name),
    ).toEqual(['4-3-3，尾款验收后 60 天']);
    expect(holdsBack).toBe(true);
    // Left unlinked, a term of a kind whose latest approval was rejected
    // reads as rejected, not as never asked for.
    expect(
      checkTerms(
        [
          {
            topic: 'commitment',
            term: '3 月底上线',
            beyondStandard: true,
            approval: null,
          },
        ],
        [
          {
            name: '3月底上线交付承诺申请',
            topic: 'commitment',
            status: 'rejected',
            submittedAt: '2026-10-03T07:46:00.000Z',
          },
        ],
        '',
      ).terms,
    ).toEqual([
      {
        topic: 'commitment',
        term: '3 月底上线',
        status: 'rejected',
        approval: '3月底上线交付承诺申请',
      },
    ]);
    // Submitted again under the same name and approved: the latest one
    // stands, not the one rejected before it.
    expect(
      checkTerms(
        [
          {
            topic: 'commitment',
            term: '3 月底上线',
            beyondStandard: true,
            approval: '3月底上线交付承诺申请',
          },
        ],
        [
          {
            name: '3月底上线交付承诺申请',
            topic: 'commitment',
            status: 'rejected',
            submittedAt: '2026-10-03T07:46:00.000Z',
          },
          {
            name: '3月底上线交付承诺申请',
            topic: 'commitment',
            status: 'approved',
            submittedAt: '2026-10-03T08:04:00.000Z',
          },
        ],
        '',
      ),
    ).toMatchObject({ terms: [{ status: 'approved' }], holdsBack: false });
    // All covered: nothing holds the deal back.
    expect(
      checkTerms(
        [
          {
            topic: 'discount',
            term: '85 折',
            beyondStandard: true,
            approval: '一期8折优惠申请',
          },
        ],
        dealApprovals,
        '',
      ).holdsBack,
    ).toBe(false);
  });

  // Terms still to be approved keep a deal short of the contract, whatever
  // the model concluded.
  it('keeps at it rather than advance to the contract while approvals are to be requested', async () => {
    const enabled = vi
      .spyOn(service, 'assistantEnabled')
      .mockResolvedValue(true);
    try {
      const { opportunity } = await deal('待审批不进合同');
      const { evaluator } = following({
        ...advance,
        stage: 'contract',
        updates: [],
        terms: [
          {
            topic: 'paymentTerms',
            term: '尾款验收后 60 天',
            beyondStandard: true,
            approval: null,
            why: '标准账期 30 天',
          },
        ],
      });
      await evaluator.request(actor('rep'), opportunity.id);
      await evaluator.idle();
      const card = await latestOpportunityEvaluation(
        service,
        actor('rep'),
        opportunity.id,
      );
      expect(card?.ai.result).toMatchObject({
        recommendation: 'continue',
        stage: null,
        approvals: [expect.objectContaining({ topic: 'paymentTerms' })],
      });
      // As on 老板电器: the model lists no approval and names a rejected
      // one as covering the payment terms; the code does not take it as
      // covered, and still keeps the deal short of the contract.
      const rejected = await service.save(actor('rep'), 'approvals', {
        name: '尾款 90 天',
        opportunityId: opportunity.id,
        topic: 'paymentTerms',
        approverId: 'manager',
      });
      await service.approvalAction(actor('rep'), rejected.id, 'submit');
      await service.approvalAction(
        actor('manager'),
        toText(rejected.id),
        'reject',
      );
      const { evaluator: again } = following({
        ...advance,
        stage: 'contract',
        updates: [],
        approvals: [],
        terms: [
          {
            topic: 'paymentTerms',
            term: '尾款验收后 60 天',
            beyondStandard: true,
            approval: '尾款 90 天',
          },
        ],
      });
      await again.request(actor('rep'), opportunity.id);
      await again.idle();
      const checked = await latestOpportunityEvaluation(
        service,
        actor('rep'),
        opportunity.id,
      );
      expect(checked?.ai.result).toMatchObject({
        recommendation: 'continue',
        stage: null,
        terms: [
          {
            term: '尾款验收后 60 天',
            status: 'rejected',
            approval: '尾款 90 天',
          },
        ],
        approvals: [],
      });
    } finally {
      enabled.mockRestore();
    }
  });
  it('proposes the approvals a deal needs, submits those kept with the accept, and follows up on the decision', async () => {
    const enabled = vi
      .spyOn(service, 'assistantEnabled')
      .mockResolvedValue(true);
    try {
      const { opportunity } = await deal('审批协助');
      // A payment-terms approval already waiting: not proposed again.
      const waiting = await service.save(actor('rep'), 'approvals', {
        name: '尾款 90 天',
        opportunityId: opportunity.id,
        topic: 'paymentTerms',
        approverId: 'manager',
      });
      await service.approvalAction(actor('rep'), waiting.id, 'submit');
      const { evaluator } = following({
        ...advance,
        stage: 'negotiation',
        updates: [],
        terms: [
          {
            topic: 'discount',
            term: '一期 8 折',
            beyondStandard: true,
            approval: null,
            why: '客户要 8 折，标准折扣不超过 10%（A1）',
          },
          {
            topic: 'paymentTerms',
            term: '尾款验收后 90 天',
            beyondStandard: true,
            approval: '尾款 90 天',
            why: '标准账期 30 天',
          },
          {
            topic: 'commitment',
            term: '3 月 15 日前上线',
            beyondStandard: true,
            approval: null,
            why: '要写进合同，延期按天扣款',
          },
        ],
      });
      await evaluator.request(actor('rep'), opportunity.id);
      await evaluator.idle();
      const pending = await latestOpportunityEvaluation(
        service,
        actor('rep'),
        opportunity.id,
      );
      expect(pending?.ai.result?.approvals?.map((a) => a.topic)).toEqual([
        'discount',
        'commitment',
      ]);
      // The discount kept, sent to the default approver; the commitment
      // left out.
      const accepted = await evaluator.decide(
        actor('rep'),
        opportunity.id,
        pending!.id,
        'accept',
        [],
        {},
        [{ index: 0 }],
      );
      expect(accepted.ai.submittedApprovals).toHaveLength(1);
      const approvalId = accepted.ai.submittedApprovals![0].id;
      const approval = await service.get(actor('rep'), 'approvals', approvalId);
      expect(approval).toMatchObject({
        name: '一期 8 折',
        topic: 'discount',
        status: 'pending',
        ownerId: 'rep',
      });
      expect(approval.approverId).toBeTruthy();
      expect(approval.approverId).not.toBe('rep');
      // The decision asks for the deal to be followed up again.
      const decided = vi.fn();
      service.approvalDecided = decided;
      try {
        await service.approvalAction(
          actor(toText(approval.approverId)),
          approvalId,
          'approve',
        );
        expect(decided).toHaveBeenCalledWith(
          expect.anything(),
          expect.objectContaining({ id: approvalId, status: 'approved' }),
        );
      } finally {
        service.approvalDecided = undefined;
      }
    } finally {
      enabled.mockRestore();
    }
  });
  const review = {
    recommendation: 'conditional',
    summary: '值得争取，但 8 折太宽。',
    asked: '一期 42 万打 8 折，比 9 折上限多让 4.2 万。',
    reasons: ['对手低 20%（A1）'],
    together: null,
    precedents: '没有先例。',
    risks: ['回款'],
    missing: [],
    conditions: '最多 85 折',
    comment: '同意 85 折，请按此和客户谈。',
  };
  it.each(['success', 'failure'] as const)(
    'ignores a late review %s after rerun',
    async (outcome) => {
      const { opportunity } = await deal('Review rerun');
      const approval = await service.save(actor('rep'), 'approvals', {
        name: 'Discount',
        opportunityId: opportunity.id,
        topic: 'discount',
        approverId: 'manager',
      });
      await service.approvalAction(actor('rep'), approval.id, 'submit');
      await checkLateFollowUp(
        ApprovalReviewer,
        approval.id,
        review,
        outcome,
        'rerun',
      );
    },
  );

  it('gives the follow-up and the review the custom fields turned on, as "Label: value"', async () => {
    const enabled = vi
      .spyOn(service, 'assistantEnabled')
      .mockResolvedValue(true);
    try {
      const region = { key: 'cf_airegion', label: 'AI region', type: 'text' };
      const hidden = { key: 'cf_aihidden', label: 'AI hidden', type: 'text' };
      const nickname = {
        key: 'cf_ainickn1',
        label: 'AI nickname',
        type: 'text',
      };
      const current = await service.customFields();
      const own = (list: { deleted?: boolean }[]) =>
        list.filter((f) => !f.deleted);
      await service.saveCustomFields(actor('admin'), {
        companies: [...own(current.companies), region, hidden],
        contacts: [...own(current.contacts), nickname],
      });
      const { company, contact, opportunity } = await deal('自定义字段跟进');
      await service.save(
        actor('rep'),
        'companies',
        {
          customFields: { [region.key]: 'North', [hidden.key]: 'off-canary' },
        },
        company.id,
      );
      await service.save(
        actor('rep'),
        'contacts',
        { customFields: { [nickname.key]: 'Kim' } },
        contact.id,
      );
      // Turned off: its value stays on the record but goes to no model.
      await service.saveCustomFields(actor('admin'), {
        companies: [
          ...own(current.companies),
          region,
          { ...hidden, archived: true },
        ],
      });
      const { evaluator, prompts } = following(advance);
      await evaluator.request(actor('rep'), opportunity.id);
      await evaluator.idle();
      expect(prompts.at(-1)).toContain('AI region: North');
      expect(prompts.at(-1)).toContain('AI nickname: Kim');
      expect(prompts.at(-1)).not.toContain('off-canary');
      const container = new ServiceContainer();
      const reviewed = fakeModel(container, review);
      const reviewer = new ApprovalReviewer(service, container);
      const approval = await service.save(actor('rep'), 'approvals', {
        name: '自定义字段审批',
        opportunityId: opportunity.id,
        topic: 'discount',
        approverId: 'manager',
      });
      await service.approvalAction(actor('rep'), approval.id, 'submit');
      await reviewer.request(actor('rep'), approval.id);
      await reviewer.idle();
      expect(reviewed.prompts.at(-1)).toContain('AI region: North');
      expect(reviewed.prompts.at(-1)).toContain('AI nickname: Kim');
      expect(reviewed.prompts.at(-1)).not.toContain('off-canary');
    } finally {
      enabled.mockRestore();
    }
  });

  it('reviews a submitted approval for its approver, who decides on the review', async () => {
    const enabled = vi
      .spyOn(service, 'assistantEnabled')
      .mockResolvedValue(true);
    try {
      const container = new ServiceContainer();
      const { prompts } = fakeModel(container, review);
      const reviewer = new ApprovalReviewer(service, container);
      const { opportunity } = await deal('审批辅助评审');
      const submit = async (name: string) => {
        const approval = await service.save(actor('rep'), 'approvals', {
          name,
          opportunityId: opportunity.id,
          topic: 'discount',
          approverId: 'manager',
        });
        await service.approvalAction(actor('rep'), approval.id, 'submit');
        await reviewer.request(actor('rep'), approval.id);
        await reviewer.idle();
        return approval.id;
      };
      const first = await submit('一期 8 折');
      const pending = await latestReview(service, actor('manager'), first);
      expect(pending).toMatchObject({
        status: 'pending',
        ai: {
          result: { recommendation: 'conditional', conditions: '最多 85 折' },
        },
      });
      expect(prompts.at(-1)).toContain('# Approval review');
      expect(prompts.at(-1)).toContain('一期 8 折');
      // The approver's alone: the applicant reads no review, neither as the
      // latest nor in the approval's history, and may not ask for one.
      expect(await latestReview(service, actor('rep'), first)).toBeNull();
      const told = async (who: string) =>
        (await service.historyOf(actor(who), 'approvals', first)).data.some(
          (event) => event.action === 'ai',
        );
      expect(await told('rep')).toBe(false);
      expect(await told('manager')).toBe(true);
      expect(
        (await request(`/approvals/${first}/review`, 'rep', 'POST', {})).status,
      ).toBe(403);
      // The approver's to decide: in their Waiting on me, not the applicant's.
      expect(
        (await pendingDecisions(service, actor('manager'))).data.some(
          (entry) => entry.id === pending!.id,
        ),
      ).toBe(true);
      expect(
        (await pendingDecisions(service, actor('rep'))).data.some(
          (entry) => entry.id === pending!.id,
        ),
      ).toBe(false);
      const decided = await reviewer.decide(
        actor('manager'),
        first,
        pending!.id,
        'approve',
        '同意 85 折，请按此和客户谈。',
      );
      expect(decided).toMatchObject({
        status: 'accepted',
        ai: { decision: 'approve' },
      });
      expect(
        await service.get(actor('manager'), 'approvals', first),
      ).toMatchObject({
        status: 'approved',
        decisionComment: '同意 85 折，请按此和客户谈。',
      });
      // Dismissed, the review leaves Waiting on me and the approval waits.
      const third = await submit('二期 85 折');
      // Redone in the approver's words; the applicant may not.
      const first3 = await latestReview(service, actor('manager'), third);
      await expect(
        reviewer.request(actor('rep'), third, {
          entryId: first3!.id,
          instruction: '改成驳回',
        }),
      ).rejects.toMatchObject({ code: 'forbidden' });
      await reviewer.request(actor('manager'), third, {
        entryId: first3!.id,
        instruction: '按 9 折有条件批准',
      });
      await reviewer.idle();
      expect(prompts.at(-1)).toContain("The approver's revision instructions");
      expect(prompts.at(-1)).toContain('按 9 折有条件批准');
      const set = await latestReview(service, actor('manager'), third);
      expect(set).toMatchObject({
        status: 'pending',
        ai: { revises: first3!.id, instruction: '按 9 折有条件批准' },
      });
      await expect(
        reviewer.decide(actor('rep'), third, set!.id, 'dismiss', ''),
      ).rejects.toMatchObject({ code: 'forbidden' });
      expect(
        await reviewer.decide(actor('manager'), third, set!.id, 'dismiss', ''),
      ).toMatchObject({ status: 'dismissed' });
      expect(
        (await service.get(actor('manager'), 'approvals', third)).status,
      ).toBe('pending');
      // Decided on the approval itself, a review still waiting is retired.
      const second = await submit('全国推广 8 折');
      await service.approvalAction(actor('manager'), second, 'reject', '不批');
      expect(
        await latestReview(service, actor('manager'), second),
      ).toMatchObject({
        status: 'superseded',
        ai: { approvalOutcome: 'rejected', retiredById: 'manager' },
      });
      // Withdrawn by the applicant, its review is voided too, says so, and
      // stays in the approver's Waiting on me among those handled.
      const fourth = await submit('三期 8 折');
      await service.approvalAction(actor('rep'), fourth, 'withdraw');
      const voided = await latestReview(service, actor('manager'), fourth);
      expect(voided).toMatchObject({
        status: 'superseded',
        ai: { approvalOutcome: 'withdrawn', retiredById: 'rep' },
      });
      expect(
        (await pendingDecisions(service, actor('manager'))).data.some(
          (entry) => entry.id === voided!.id,
        ),
      ).toBe(false);
      expect(
        (
          await pendingDecisions(service, actor('manager'), { state: 'all' })
        ).data.some((entry) => entry.id === voided!.id),
      ).toBe(true);
    } finally {
      enabled.mockRestore();
    }
  });

  // Approvals submitted together follow the deal up once, when the last of
  // them leaves the queue, carrying each one's outcome; a withdrawal may be
  // that last, and all withdrawn follows nothing up.
  it('follows a deal up once the approvals submitted together are settled', async () => {
    const { opportunity } = await deal('一起提交的审批');
    const submit = async (name: string) => {
      const approval = await service.save(actor('rep'), 'approvals', {
        name,
        opportunityId: opportunity.id,
        topic: 'discount',
        approverId: 'manager',
      });
      return service.approvalAction(actor('rep'), approval.id, 'submit');
    };
    const decided = vi.fn();
    service.approvalDecided = decided;
    try {
      const a = await submit('折扣');
      const b = await submit('账期');
      const c = await submit('交付承诺');
      const first = await service.approvalAction(
        actor('manager'),
        toText(a.id),
        'approve',
      );
      // Two still wait: not yet.
      expect(await approvalsSettled(service, first)).toBeNull();
      await service.approvalAction(actor('manager'), toText(b.id), 'reject');
      const last = await service.approvalAction(
        actor('rep'),
        toText(c.id),
        'withdraw',
      );
      // The withdrawal is the last to leave: now, with every outcome.
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(decided).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ id: c.id, status: 'withdrawn' }),
      );
      expect(
        (await approvalsSettled(service, last))
          ?.map((x) => [x.name, x.status])
          .sort(),
      ).toEqual(
        [
          ['交付承诺', 'withdrawn'],
          ['折扣', 'approved'],
          ['账期', 'rejected'],
        ].sort(),
      );
      // The deal's history tells of each: submitted, decided, withdrawn,
      // with the approval as it reads now.
      const told = (
        await service.historyOf(actor('rep'), 'opportunities', opportunity.id, {
          pageSize: 100,
        })
      ).data.filter((event) => event.entity === 'approvals');
      expect(
        told
          .map((event) => [
            (event.approval as { name: string }).name,
            toText(event.toValue),
          ])
          .sort(),
      ).toEqual(
        [
          ['交付承诺', 'pending'],
          ['交付承诺', 'withdrawn'],
          ['折扣', 'approved'],
          ['折扣', 'pending'],
          ['账期', 'pending'],
          ['账期', 'rejected'],
        ].sort(),
      );
      expect(told.every((event) => event.action === 'status')).toBe(true);
      // The card keeps them through its run, as it keeps what started it.
      const outcomes = await approvalsSettled(service, last);
      expect(
        carried({ trigger: 'approvalDecided', decidedApprovals: outcomes! }),
      ).toEqual({ trigger: 'approvalDecided', decidedApprovals: outcomes });
      // Submitted on its own later, an approval is a batch of its own.
      const later = await submit('源码托管');
      await service.database
        .query()
        .updateTable('crmApprovals')
        .set({ submittedAt: new Date(Date.now() + 60_000).toISOString() })
        .where('id', '=', toText(later.id))
        .execute();
      const alone = await service.approvalAction(
        actor('rep'),
        toText(later.id),
        'withdraw',
      );
      // All of it withdrawn: nothing to follow up.
      expect(await approvalsSettled(service, alone)).toBeNull();
    } finally {
      service.approvalDecided = undefined;
    }
  });
});
describe('CRM opportunity capture', () => {
  it('organises a text into one opportunity on its company, matching its people and open deals', async () => {
    const enabled = vi
      .spyOn(service, 'assistantEnabled')
      .mockResolvedValue(true);
    try {
      const company = await service.save(actor('rep'), 'companies', {
        name: '商机整理精工有限公司',
      });
      const known = await service.save(actor('rep'), 'contacts', {
        name: '陈整理',
        companyId: company.id,
        phone: '13801119999',
      });
      const open = await service.save(actor('rep'), 'opportunities', {
        name: '在谈的生产平台',
        companyId: company.id,
        stage: 'proposal',
        source: 'website',
      });
      const container = new ServiceContainer();
      const { prompts, calls } = fakeModel(container, {
        deal: {
          values: {
            name: '仓库系统（专业版）',
            company: '商机整理精工',
            businessType: 'expansion',
            amount: '300000',
            currency: 'CNY',
            expectedCloseAt: '2026-11-30',
            stage: 'qualification',
            source: null,
            description: '想把仓库搬上来',
          },
          people: [
            {
              name: '陈整理',
              jobTitle: null,
              phone: '138 0111 9999',
              email: null,
              role: 'champion',
            },
            {
              name: '孙新人',
              jobTitle: 'IT 负责人',
              phone: '139 2222 3456',
              email: null,
              role: 'evaluator',
            },
          ],
          uncertain: ['expectedCloseAt'],
        },
        said: null,
      });
      const { deal } = await captureOpportunity(
        service,
        container,
        actor('rep'),
        { text: '商机整理精工的陈整理来信……' },
        'Asia/Shanghai',
      );
      expect(prompts[0]).toContain(
        'Organise the material into one sales opportunity',
      );
      // By the form-capture skill, given as the method.
      expect(calls[0].system).toContain('# Method');
      expect(calls[0].system).toContain('What the person must check');
      expect(deal.companies).toEqual([{ id: company.id, name: company.name }]);
      expect(deal.input).toMatchObject({
        companyId: company.id,
        name: '仓库系统（专业版）',
        amount: 300000,
        stage: 'qualification',
        // One list: the contact it matched, and the person new to the CRM,
        // created with the opportunity.
        contacts: [
          { contactId: known.id, role: 'champion' },
          {
            contactId: '',
            role: 'evaluator',
            person: {
              name: '孙新人',
              jobTitle: 'IT 负责人',
              phone: '13922223456',
              email: null,
            },
          },
        ],
      });
      // Not given by the text: left for the person.
      expect(deal.input).not.toHaveProperty('source');
      expect(deal.people[1]).toMatchObject({
        name: '孙新人',
        phone: '13922223456',
        contactId: null,
      });
      expect(deal.duplicates).toEqual([
        { id: open.id, name: '在谈的生产平台', stage: 'proposal' },
      ]);
      expect(deal.uncertain).toEqual(['expectedCloseAt']);
      // An adjustment shows the model everyone on the deal by name, a
      // contact by its record, and returns them in the same list.
      const adjusted = await captureOpportunity(
        service,
        container,
        actor('rep'),
        {
          text: '商机整理精工的陈整理来信……',
          instruction: '业务类型改成增购',
          companyId: company.id,
          deal: {
            ...deal.input,
            contacts: [
              { contactId: known.id, role: 'champion' },
              (deal.input.contacts as unknown[])[1],
            ],
          },
        },
        'Asia/Shanghai',
      );
      expect(prompts[1]).toContain('"name":"陈整理"');
      expect(prompts[1]).toContain('"name":"孙新人"');
      // The form as it stands names its company.
      expect(prompts[1]).toContain('"company":"商机整理精工有限公司"');
      expect(prompts[1]).not.toContain('"contacts"');
      expect(adjusted.deal.input.contacts).toEqual(deal.input.contacts);
      // Another company picked: nobody matches there.
      const other = await service.save(actor('rep'), 'companies', {
        name: '另一家整理客户',
      });
      const again = await matchCompany(service, actor('rep'), other.id, [
        deal.people[0],
      ]);
      expect(again).toEqual({
        people: [expect.objectContaining({ contactId: null })],
        contacts: [
          expect.objectContaining({
            contactId: '',
            person: expect.objectContaining({ name: '陈整理' }),
          }),
        ],
        duplicates: [],
      });
    } finally {
      enabled.mockRestore();
    }
  });
});
describe('opportunity signals', () => {
  const now = Date.parse('2026-10-10T01:00:00Z');
  const daysAgo = (days: number) =>
    new Date(now - days * 86_400_000).toISOString();

  it('tells what should have happened on a deal and has not', () => {
    const open = { stage: 'proposal', createdAt: daysAgo(30) };
    // No contact for fourteen days and nothing planned: gone quiet.
    expect(dealSignal(open, [], now, undefined, Date.parse(daysAgo(20)))).toBe(
      'silent',
    );
    // Something recent, or something planned ahead: nothing.
    expect(dealSignal(open, [], now, undefined, Date.parse(daysAgo(3)))).toBe(
      undefined,
    );
    expect(
      dealSignal(open, [{ status: 'open', dueAt: daysAgo(-2) }], now),
    ).toBe(undefined);
    // A close date within the week, or past: said before going quiet.
    expect(dealSignal({ ...open, expectedCloseAt: daysAgo(-5) }, [], now)).toBe(
      'closeDue',
    );
    expect(dealSignal({ ...open, expectedCloseAt: daysAgo(2) }, [], now)).toBe(
      'closeDue',
    );
    expect(
      dealSignal(
        { ...open, expectedCloseAt: daysAgo(-30) },
        [],
        now,
        undefined,
        Date.parse(daysAgo(3)),
      ),
    ).toBe(undefined);
    // Paused: only its resume date counts.
    expect(
      dealSignal(
        { stage: 'paused', createdAt: daysAgo(90), resumeAt: daysAgo(1) },
        [],
        now,
      ),
    ).toBe('resumeDue');
    expect(
      dealSignal(
        { stage: 'paused', createdAt: daysAgo(90), resumeAt: daysAgo(-10) },
        [],
        now,
      ),
    ).toBe(undefined);
    // Closed: nothing.
    expect(dealSignal({ stage: 'won', createdAt: daysAgo(90) }, [], now)).toBe(
      undefined,
    );
    // The days come from the settings: a shorter stall, a nearer close.
    expect(
      dealSignal(
        open,
        [],
        now,
        { stale: 7, closing: 3 },
        Date.parse(daysAgo(8)),
      ),
    ).toBe('silent');
    expect(
      dealSignal(
        { ...open, expectedCloseAt: daysAgo(-5) },
        [],
        now,
        { stale: 14, closing: 3 },
        Date.parse(daysAgo(2)),
      ),
    ).toBe(undefined);
  });

  it("puts the settings' days into the business guidance, in the AI language", () => {
    const days = { uncontacted: 3, stale: 10, closing: 5 };
    const chinese = crmGuidance(days, 'zh-CN');
    expect(chinese).toContain('新线索超过 3 天未首次联系');
    expect(chinese).toContain('线索或商机超过 10 天没有联系');
    expect(chinese).toContain('预计成交日期 5 天内到达');
    const english = crmGuidance(days, 'en-US');
    expect(english).toContain('not contacted for more than 3 days');
    expect(english).toContain('comment or mail) for more than 10 days');
    expect(english).toContain('expected close date within 5 days');
    expect(english).not.toMatch(/[\u4e00-\u9fff]/);
    // English is the default, as the setting's.
    expect(crmGuidance(days)).toBe(english);
  });

  it('starts a follow-up per signal as the owner, never over a waiting card', async () => {
    const company = await service.save(actor('rep'), 'companies', {
      name: '巡检客户',
    });
    const closing = await service.save(actor('rep'), 'opportunities', {
      name: '快到成交日',
      companyId: company.id,
      stage: 'proposal',
      expectedCloseAt: new Date(Date.now() + 3 * 86_400_000)
        .toISOString()
        .slice(0, 10),
    });
    const waiting = await service.save(actor('rep'), 'opportunities', {
      name: '有卡片等着的商机',
      companyId: company.id,
      stage: 'proposal',
      expectedCloseAt: new Date(Date.now() + 3 * 86_400_000)
        .toISOString()
        .slice(0, 10),
    });
    await database
      .query()
      .insertInto('crmHistory')
      .values({
        id: 'deal-signal-waiting-card',
        entity: 'opportunities',
        recordId: waiting.id,
        actorId: 'rep',
        action: 'ai',
        source: 'ai',
        aiStatus: 'pending',
        ai: JSON.stringify({ kind: 'evaluation' }),
        changes: JSON.stringify({}),
        createdAt: new Date().toISOString(),
      })
      .execute();
    const requests: { by: string; deal: string; trigger: unknown }[] = [];
    const evaluator = {
      available: async () => true,
      request: async (
        by: Actor,
        deal: string,
        _revise: unknown,
        trigger: unknown,
      ) => {
        requests.push({ by: by.id, deal, trigger });
        await database
          .query()
          .insertInto('crmHistory')
          .values({
            // A history id holds at most 36 characters.
            id: `deal-signal-${deal.slice(0, 8)}-${requests.length}`,
            entity: 'opportunities',
            recordId: deal,
            actorId: by.id,
            action: 'ai',
            source: 'ai',
            aiStatus: 'dismissed',
            ai: JSON.stringify({ kind: 'evaluation', trigger }),
            changes: JSON.stringify({}),
            createdAt: new Date().toISOString(),
          })
          .execute();
        return { id: `deal-signal-${deal.slice(0, 8)}` };
      },
    } as unknown as OpportunityEvaluator;
    await scanDealSignals(service, evaluator, new Date(), 1000);
    expect(requests).toContainEqual({
      by: 'rep',
      deal: closing.id,
      trigger: 'closeDue',
    });
    expect(requests.some((r) => r.deal === waiting.id)).toBe(false);
    // The same signal does not start again within the week.
    requests.length = 0;
    await scanDealSignals(service, evaluator, new Date(), 1000);
    expect(requests.some((r) => r.deal === closing.id)).toBe(false);
  });

  it('follows up an open deal whose company has news since its last follow-up, once', async () => {
    const company = await service.save(actor('rep'), 'companies', {
      name: 'News Co',
    });
    // Nothing else to say about it: recent, its close date far off.
    const deal = await service.save(actor('rep'), 'opportunities', {
      name: 'News deal',
      companyId: company.id,
      stage: 'proposal',
      expectedCloseAt: new Date(Date.now() + 60 * 86_400_000)
        .toISOString()
        .slice(0, 10),
    });
    const paused = await service.save(actor('rep'), 'opportunities', {
      name: 'Paused news deal',
      companyId: company.id,
      stage: 'paused',
      pauseReason: 'budgetDeferred',
      resumeAt: new Date(Date.now() + 30 * 86_400_000)
        .toISOString()
        .slice(0, 10),
    });
    const signal = async (type: string, status = 'new') =>
      database
        .query()
        .insertInto('crmSignals')
        .values({
          id: randomUUID(),
          companyId: toText(company.id),
          type,
          title: `${type} news`,
          summary: '',
          occurredOn: new Date().toISOString().slice(0, 10),
          sources: JSON.stringify([]),
          eventKey: `news:${type}:${randomUUID()}`,
          status,
          runId: null,
          decidedById: null,
          decidedAt: null,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        })
        .execute();
    const requests: { deal: string; trigger: unknown }[] = [];
    const evaluator = {
      available: async () => true,
      request: async (
        by: Actor,
        dealId: string,
        _revise: unknown,
        trigger: unknown,
      ) => {
        requests.push({ deal: dealId, trigger });
        await database
          .query()
          .insertInto('crmHistory')
          .values({
            id: randomUUID(),
            entity: 'opportunities',
            recordId: dealId,
            actorId: by.id,
            action: 'ai',
            source: 'ai',
            aiStatus: 'dismissed',
            ai: JSON.stringify({ kind: 'evaluation', trigger }),
            changes: JSON.stringify({}),
            createdAt: new Date().toISOString(),
          })
          .execute();
        return { id: dealId };
      },
    } as unknown as OpportunityEvaluator;
    const mine = () =>
      requests.filter((r) => r.deal === deal.id || r.deal === paused.id);
    // Hiring, or news dismissed: not worth a follow-up.
    await signal('hiring');
    await signal('risk', 'dismissed');
    await scanDealSignals(service, evaluator, new Date(), 1000);
    expect(mine()).toEqual([]);
    // Funding: the open deal is followed up, the paused one waits.
    await new Promise((resolve) => setTimeout(resolve, 5));
    await signal('funding');
    await scanDealSignals(service, evaluator, new Date(), 1000);
    expect(mine()).toEqual([{ deal: deal.id, trigger: 'companySignal' }]);
    // Not again for the same news.
    await scanDealSignals(service, evaluator, new Date(), 1000);
    expect(mine()).toHaveLength(1);
    // New news since that follow-up: followed up again, no week to wait.
    await new Promise((resolve) => setTimeout(resolve, 5));
    await signal('leadership');
    await scanDealSignals(service, evaluator, new Date(), 1000);
    expect(mine()).toHaveLength(2);
  });
});
