import { toText } from '../../../server/providers/crm/schema.js';
import {
  CompanySignals,
  companySignalsToken,
} from '../../../server/providers/crm/company-signals.js';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { ServiceContainer } from '@nocobase/service-provider';
import { type Actor } from '../../../server/providers/crm/authorization.js';
import { defaultSettings } from '../../../server/providers/crm/schema.js';
import { captureLeads } from '../../../server/providers/crm/lead-capture.js';
import {
  followUpAfterTask,
  organiseFeedback,
  recordOutcome,
} from '../../../server/providers/crm/feedback.js';
import {
  LeadEvaluator,
  tasksOf,
  cleanEnrich,
  contactTime,
  aiStates,
  latestEvaluation,
  pendingDecisions,
  unwrittenFindings,
  type FollowUpTrigger,
} from '../../../server/providers/crm/lead-evaluation.js';
import { OpportunityEvaluator } from '../../../server/providers/crm/opportunity-evaluation.js';
import {
  leadSignal,
  scanLeadSignals,
} from '../../../server/providers/crm/lead-signals.js';
import { fakeModel } from '../../setup/model-fake.js';
import { JobInterruptedError } from '@nocobase/jobs';
import { readEntry } from '../../../server/providers/crm/ai-entries.js';
import type { FollowUpPayload } from '../../../server/providers/crm/follow-up-jobs.js';
import {
  actor,
  checkLateFollowUp,
  crmWithCustomOptions,
  database,
  fakeSearcher,
  pinAiLanguage,
  request,
  service,
  startCrmServer,
} from '../../helpers/crm-server.js';

startCrmServer();

describe("a task's outcome, written up by the AI", () => {
  it('turns the notes into feedback as the person who may record it', async () => {
    const container = new ServiceContainer();
    const { prompts } = fakeModel(container, {
      asText: '**对方反馈**\n- 下周看演示\n',
    });
    const enabled = vi
      .spyOn(service, 'assistantEnabled')
      .mockResolvedValue(true);
    try {
      const lead = await service.save(actor('rep'), 'leads', {
        name: '反馈线索',
        company: '反馈科技',
        source: 'website',
      });
      const call = await service.save(actor('rep'), 'tasks', {
        name: '需求电话',
        status: 'open',
        dueAt: '2026-10-05T02:00:00.000Z',
        leadId: lead.id,
      });
      const { text } = await organiseFeedback(
        service,
        container,
        actor('rep'),
        toText(call.id),
        { text: '张总说下周看演示，预算30万' },
      );
      // The reply, trimmed, for the card; nothing saved.
      expect(text).toBe('**对方反馈**\n- 下周看演示');
      expect(prompts[0]).toContain('张总说下周看演示，预算30万');
      expect(prompts[0]).toContain('需求电话');
      expect(prompts[0]).toContain('反馈线索 / 反馈科技');
      expect(
        (await service.get(actor('rep'), 'tasks', toText(call.id))).result,
      ).toBeFalsy();
      // Notes are needed, and someone who may not edit the task gets
      // nothing.
      await expect(
        organiseFeedback(service, container, actor('rep'), toText(call.id), {
          text: '  ',
        }),
      ).rejects.toMatchObject({ code: 'required' });
      await expect(
        organiseFeedback(
          service,
          container,
          actor('outsider'),
          toText(call.id),
          { text: '随便' },
        ),
      ).rejects.toBeInstanceOf(Error);
    } finally {
      enabled.mockRestore();
    }
  });
});
describe('CRM lead capture', () => {
  // The model gateway as captureLeads asks it (tests/setup/model-fake.ts):
  // each turn answers `result` as JSON, or `{ asText }` as that text.
  const capturing = (result: unknown) => {
    const container = new ServiceContainer();
    const { prompts: runs, calls, warnings } = fakeModel(container, result);
    return { container, runs, calls, warnings };
  };
  // A lead as the answer gives it (the form-capture skill): its ref, the
  // form's values and the fields to check.
  const form = ({
    ref = null,
    uncertain = [],
    ...values
  }: Record<string, unknown>) => ({ ref, values, uncertain });
  const blank = {
    name: null,
    company: null,
    jobTitle: null,
    phone: null,
    email: null,
    website: null,
    country: null,
    state: null,
    city: null,
    address: null,
    message: null,
    companyDescription: null,
    industry: null,
    employees: null,
    source: null,
  };
  const pasted = '展会上加了华锐精工的周立和陈芳，周立想私有化部署。';

  it('turns pasted text into prefilled leads, marking doubts and possible duplicates', async () => {
    const enabled = vi
      .spyOn(service, 'assistantEnabled')
      .mockResolvedValue(true);
    try {
      await service.save(actor('rep'), 'companies', { name: '华锐精工' });
      const { container, runs } = capturing({
        leads: [
          form({
            ...blank,
            name: ' 周立 ',
            company: '华锐精工',
            jobTitle: 'IT 经理',
            // A province named the way people do is taken for its code.
            country: 'cn',
            state: '浙江省',
            city: '杭州',
            // The region is in its own fields; the address keeps the rest.
            address: '中国浙江省杭州市西湖区文三路 90 号',
            message: '想私有化部署',
            // A field the text did not give is not reported as a doubt,
            // nor is one the lead has no such field for.
            uncertain: ['jobTitle', 'jobTitle', 'email', 'nonsense'],
          }),
          // A region that does not resolve is left out.
          form({
            ...blank,
            name: '陈芳',
            company: '华锐精工',
            source: 'website',
            country: 'Atlantis',
            state: '浙江省',
            linkedin: ' linkedin.com/in/chen-fang ',
          }),
          // Nothing the form could use: dropped.
          form({ ...blank, uncertain: ['name'] }),
        ],
        said: null,
      });
      const { leads } = await captureLeads(
        service,
        container,
        actor('rep'),
        { text: pasted },
        'Asia/Shanghai',
      );
      expect(runs).toHaveLength(1);
      expect(runs[0]).toContain(pasted);
      // One lead per enquiry, not per person.
      expect(runs[0]).toContain(
        'The people of one company about the same need make one lead',
      );
      expect(leads).toHaveLength(2);
      expect(leads[0].input).toEqual({
        name: '周立',
        company: '华锐精工',
        jobTitle: 'IT 经理',
        country: 'CN',
        state: 'CN-33',
        city: '杭州',
        address: '西湖区文三路 90 号',
        message: '想私有化部署',
      });
      expect(leads[0].uncertain).toEqual(['jobTitle']);
      expect(leads[0].duplicates).toContainEqual(
        expect.objectContaining({ entity: 'companies', name: '华锐精工' }),
      );
      // A source is filled only when the text states one; otherwise the
      // form or the batch review asks for it.
      expect(leads[1].input.source).toBe('website');
      // A LinkedIn profile the text gives is kept as written.
      expect(leads[1].input.linkedin).toBe('linkedin.com/in/chen-fang');
      expect(leads[0].input).not.toHaveProperty('linkedin');
      expect(leads[1].input).not.toHaveProperty('country');
      expect(leads[1].input).not.toHaveProperty('state');
      // The pasted text is not kept with the lead; what the review shows is
      // what the form saves.
      const lead = await service.save(actor('rep'), 'leads', leads[0].input);
      expect(lead).not.toHaveProperty('rawContent');
    } finally {
      enabled.mockRestore();
    }
  });

  it('reads the leads from the reply when the model writes them as text', async () => {
    const enabled = vi
      .spyOn(service, 'assistantEnabled')
      .mockResolvedValue(true);
    try {
      const lead = form({ ...blank, name: '王磊', company: '丰禾物流' });
      const { container } = capturing({
        asText: `整理如下：\n\n\`\`\`json\n${JSON.stringify({ leads: [lead], said: null })}\n\`\`\`\n\n说明：来源看不出。`,
      });
      const { leads } = await captureLeads(
        service,
        container,
        actor('rep'),
        { text: pasted },
        'UTC',
      );
      expect(leads.map((l) => l.input.name)).toEqual(['王磊']);
    } finally {
      enabled.mockRestore();
    }
  });

  it('revises the leads as told, keeping each under its key', async () => {
    const enabled = vi
      .spyOn(service, 'assistantEnabled')
      .mockResolvedValue(true);
    try {
      const { container, runs } = capturing({
        leads: [
          form({ ...blank, ref: 'r1', name: '周立', jobTitle: 'IT 总监' }),
          // A key the client never sent is a new lead, not a revision.
          form({ ...blank, ref: 'unknown', name: '刘洋' }),
          // The salesperson may not assign: an owner is not kept.
          form({ ...blank, ref: null, name: '陈芳', ownerId: 'other' }),
        ],
        said: '已把周立的职位改为 IT 总监，并加上了刘洋和陈芳。',
      });
      const result = await captureLeads(
        service,
        container,
        actor('rep'),
        {
          text: pasted,
          instruction: '周立的职位是 IT 总监',
          leads: [{ ref: 'r1', name: '周立', jobTitle: 'IT 经理' }],
        },
        'UTC',
      );
      expect(runs[0]).toContain('周立的职位是 IT 总监');
      expect(runs[0]).toContain('"ref":"r1"');
      expect(runs[0]).not.toContain('"key":"ownerId"');
      expect(result.reply).toContain('IT 总监');
      const [revised, added, third] = result.leads;
      // A revision carries every field the AI writes, null where empty, so
      // the client can tell a cleared value from an untouched one.
      expect(revised).toMatchObject({
        ref: 'r1',
        input: { name: '周立', jobTitle: 'IT 总监', phone: null },
      });
      expect(added).not.toHaveProperty('ref');
      expect(added.input.name).toBe('刘洋');
      expect(third.input).not.toHaveProperty('ownerId');

      // A manager may assign: the AI is offered the salespeople, and an
      // owner outside them is dropped.
      const assigning = capturing({
        leads: [
          form({ ...blank, name: '王磊', ownerId: 'rep' }),
          form({ ...blank, name: '张总', ownerId: 'outsider' }),
        ],
        said: null,
      });
      const assigned = await captureLeads(
        service,
        assigning.container,
        actor('manager'),
        { text: pasted },
        'UTC',
      );
      expect(assigning.runs[0]).toContain('"key":"ownerId"');
      expect(assigned.leads[0].input.ownerId).toBe('rep');
      expect(assigned.leads[1].input).not.toHaveProperty('ownerId');

      // An instruction needs the leads it is about, each under a key.
      await expect(
        captureLeads(
          service,
          container,
          actor('rep'),
          { text: pasted, instruction: '去掉陈芳' },
          'UTC',
        ),
      ).rejects.toMatchObject({ code: 'required', field: 'leads' });
      await expect(
        captureLeads(
          service,
          container,
          actor('rep'),
          { text: pasted, instruction: '去掉陈芳', leads: [{ name: '陈芳' }] },
          'UTC',
        ),
      ).rejects.toMatchObject({ code: 'invalidInput', field: 'leads' });
    } finally {
      enabled.mockRestore();
    }
  });

  it("gives the model the form's own fields with the labels it shows, and keeps what an adjustment leaves out", async () => {
    const enabled = vi
      .spyOn(service, 'assistantEnabled')
      .mockResolvedValue(true);
    const before = await service.settings();
    try {
      // A source the company added on the settings page is offered too.
      vi.spyOn(service, 'settings').mockResolvedValue({
        ...before,
        options: { ...before.options, source: ['website', 'wechat'] },
      });
      const users = await service.users(actor('manager'));
      const rep = users.find((u) => toText(u.id) === 'rep');
      const { container, runs, calls } = capturing({
        leads: [
          // The owner by the name the review shows; the job title left
          // out, so it keeps the person's.
          {
            ref: 'r1',
            values: { name: '周立', source: 'wechat', ownerId: rep?.name },
            uncertain: [],
          },
        ],
        said: '已改为微信来源。',
      });
      const result = await captureLeads(
        service,
        container,
        actor('manager'),
        {
          text: pasted,
          instruction: '来源是微信',
          labels: { source: '来源', 'source.wechat': '微信', jobTitle: '职位' },
          leads: [
            { ref: 'r1', name: '周立', jobTitle: 'IT 经理', ownerId: 'rep' },
          ],
        },
        'UTC',
      );
      expect(calls[0].system).toContain('# Method');
      const context = JSON.parse(
        /<context>\n([\s\S]*?)\n<\/context>/.exec(runs[0])?.[1] ?? '{}',
      ) as {
        fields: {
          key: string;
          label: string;
          options?: { value: string; label: string }[];
          hint?: string;
        }[];
        records?: { users: string[] };
        form: { ref: string; values: Record<string, unknown> }[];
      };
      const source = context.fields.find((f) => f.key === 'source');
      expect(source?.label).toBe('来源');
      expect(source?.options).toContainEqual({
        value: 'wechat',
        label: '微信',
      });
      expect(source?.hint).toContain('exhibition');
      // A field the dialog sent no label for is named by its key.
      expect(context.fields.find((f) => f.key === 'city')?.label).toBe('city');
      // The owner as the form shows it, by name, and the salespeople.
      expect(context.form[0].values.ownerId).toBe(toText(rep?.name));
      expect(context.records?.users).toContain(toText(rep?.name));
      expect(result.leads[0]).toMatchObject({
        ref: 'r1',
        input: {
          source: 'wechat',
          jobTitle: 'IT 经理',
          phone: null,
          ownerId: 'rep',
        },
      });
      expect(result.reply).toBe('已改为微信来源。');
    } finally {
      enabled.mockRestore();
      vi.mocked(service.settings).mockRestore();
    }
  });

  it('refuses without permission, text or an available assistant', async () => {
    const { container, runs, warnings } = capturing({ leads: 'not a list' });
    await expect(
      captureLeads(
        service,
        container,
        actor('outsider'),
        { text: pasted },
        'UTC',
      ),
    ).rejects.toMatchObject({ code: 'forbidden' });
    await expect(
      captureLeads(service, container, actor('rep'), { text: '  ' }, 'UTC'),
    ).rejects.toMatchObject({ code: 'required', status: 400 });
    // No model to ask (the AI is off in these tests).
    await expect(
      captureLeads(service, container, actor('rep'), { text: pasted }, 'UTC'),
    ).rejects.toMatchObject({ code: 'assistantUnavailable', status: 409 });
    // The AI on, but no Agents plugin to ask.
    const enabled = vi
      .spyOn(service, 'assistantEnabled')
      .mockResolvedValue(true);
    try {
      await expect(
        captureLeads(
          service,
          new ServiceContainer(),
          actor('rep'),
          { text: pasted },
          'UTC',
        ),
      ).rejects.toMatchObject({ code: 'assistantUnavailable' });
      expect(runs).toHaveLength(0);
      // A reply that is not the requested shape is a failure, logged.
      await expect(
        captureLeads(service, container, actor('rep'), { text: pasted }, 'UTC'),
      ).rejects.toMatchObject({ code: 'captureFailed', status: 502 });
      expect(warnings).toHaveLength(1);
    } finally {
      enabled.mockRestore();
    }
  });

  it('is an endpoint only signed-in users who may create leads reach', async () => {
    expect(
      (await request('/leads/capture', undefined, 'POST', {})).status,
    ).toBe(401);
    expect(
      (await request('/leads/capture', 'outsider', 'POST', { text: pasted }))
        .status,
    ).toBe(403);
    // The routes' container has no model to ask: unavailable.
    expect(
      (await request('/leads/capture', 'rep', 'POST', { text: pasted })).status,
    ).toBe(503);
  });
});
describe('CRM lead evaluation', () => {
  // The cards are written in Chinese, as the verdicts below are.
  pinAiLanguage('zh-CN');
  // The model gateway as the evaluator asks it (tests/setup/model-fake.ts):
  // each turn answers `verdict`. `abortable`: kept for the tests that stop
  // the application mid-run; every fake call gives up on a signal already
  // aborted, as a model call does.
  const evaluating = (
    verdict: unknown,
    _options: { abortable?: boolean } = {},
  ) => {
    const container = new ServiceContainer();
    const { prompts } = fakeModel(container, verdict);
    return { evaluator: new LeadEvaluator(service, container), prompts };
  };
  const follow = {
    recommendation: 'follow',
    grade: 'A',
    summary: '三个厂区要私有化部署，问了企业版集群。',
    reasons: ['线索原文：三个厂区用 Excel 做设备点检'],
    edition: '企业版',
    invalidReason: null,
    nextStep: { type: 'task', subject: '电话了解部署规模', inDays: 0 },
    questions: ['有几个厂区要上线？'],
    enrich: [],
  };

  it("gives a lead's follow-up its contact's and company's custom fields turned on", async () => {
    const enabled = vi
      .spyOn(service, 'assistantEnabled')
      .mockResolvedValue(true);
    try {
      const size = { key: 'cf_aileadsz', label: 'AI lead size', type: 'text' };
      const off = { key: 'cf_aileadof', label: 'AI lead off', type: 'text' };
      const role = { key: 'cf_aileadrl', label: 'AI lead role', type: 'text' };
      const current = await service.customFields();
      const own = (list: { deleted?: boolean }[]) =>
        list.filter((f) => !f.deleted);
      await service.saveCustomFields(actor('admin'), {
        companies: [...own(current.companies), size, off],
        contacts: [...own(current.contacts), role],
      });
      const lead = await service.save(actor('rep'), 'leads', {
        name: '自定义字段线索',
        company: '自定义字段科技',
        source: 'website',
        customFields: {
          [size.key]: '300 seats',
          [off.key]: 'lead-off-canary',
          [role.key]: 'CIO',
        },
      });
      await service.saveCustomFields(actor('admin'), {
        companies: [
          ...own(current.companies),
          size,
          { ...off, archived: true },
        ],
      });
      const { evaluator, prompts } = evaluating(follow);
      await evaluator.request(actor('rep'), lead.id);
      await evaluator.idle();
      expect(prompts.at(-1)).toContain('AI lead size: 300 seats');
      expect(prompts.at(-1)).toContain('AI lead role: CIO');
      expect(prompts.at(-1)).not.toContain('lead-off-canary');
    } finally {
      enabled.mockRestore();
    }
  });

  for (const action of ['rerun', 'release'] as const) {
    it.each(['success', 'failure'] as const)(
      `ignores a late lead follow-up %s after ${action}`,
      async (outcome) => {
        const lead = await service.save(actor('rep'), 'leads', {
          name: `Late lead ${action} ${outcome}`,
          source: 'website',
        });
        onTestFinished(() => service.remove(actor('admin'), 'leads', lead.id));
        await checkLateFollowUp(
          LeadEvaluator,
          lead.id,
          follow,
          outcome,
          action,
        );
      },
    );
  }

  it('keeps only configured options on a lead follow-up card', async () => {
    const crm = crmWithCustomOptions();
    const rep = actor('rep');
    const lead = await crm.save(rep, 'leads', { name: 'Custom lead options' });
    onTestFinished(() => service.remove(actor('admin'), 'leads', lead.id));
    const container = new ServiceContainer();
    fakeModel(container, {
      ...follow,
      enrich: [
        { field: 'industry', value: 'technology', source: 'Message' },
        { field: 'industry', value: 'robotics', source: 'Message' },
        { field: 'employees', value: '1-10', source: 'Message' },
        { field: 'employees', value: '1-25', source: 'Message' },
        { field: 'source', value: 'website', source: 'Message' },
        { field: 'source', value: 'webinar', source: 'Message' },
      ],
    });
    const evaluator = new LeadEvaluator(crm, container);
    await evaluator.request(rep, lead.id);
    await evaluator.idle();
    const card = await latestEvaluation(crm, rep, lead.id);
    expect(
      card?.ai.result?.enrich.map(({ field, value }) => [field, value]),
    ).toEqual([
      ['industry', 'robotics'],
      ['employees', '1-25'],
      ['source', 'webinar'],
    ]);
  });

  // A follow-up suggests the lead's own fields from its material as well as
  // the company's from the web: each cleaned to what the field takes, with
  // where it came from.
  it("cleans the values it suggests for a lead's fields", () => {
    const found = cleanEnrich(
      [
        {
          field: 'jobTitle',
          value: '信息管理部经理',
          source: '老板电器 工单系统沟通',
        },
        { field: 'phone', value: '138 0571 2233', source: '原始信息' },
        { field: 'email', value: 'Zhou.Xiao@Robam.example', source: '备注' },
        { field: 'email', value: 'not an address', source: '备注' },
        { field: 'source', value: 'exhibition', source: '原始信息' },
        { field: 'source', value: '展会', source: '原始信息' },
        {
          field: 'website',
          value: 'https://www.robam.com',
          source: 'https://www.robam.com/about',
        },
        // Already held: left out.
        { field: 'company', value: '杭州老板电器', source: '原始信息' },
        // A model's word for nothing.
        { field: 'city', value: '无', source: '无' },
      ],
      { id: 'l1', company: '杭州老板电器', email: null },
      defaultSettings.options,
    );
    expect(found).toEqual([
      {
        field: 'jobTitle',
        value: '信息管理部经理',
        source: null,
        basis: '老板电器 工单系统沟通',
        current: null,
      },
      {
        field: 'phone',
        value: '13805712233',
        source: null,
        basis: '原始信息',
        current: null,
      },
      {
        field: 'email',
        value: 'zhou.xiao@robam.example',
        source: null,
        basis: '备注',
        current: null,
      },
      {
        field: 'source',
        value: 'exhibition',
        source: null,
        basis: '原始信息',
        current: null,
      },
      {
        field: 'website',
        value: 'https://www.robam.com',
        source: 'https://www.robam.com/about',
        current: null,
      },
    ]);
  });

  // The company looked up on the web before the follow-up when due
  // (lead-research.ts), the lead follow-up agent's own model searching: what it
  // found goes to the follow-up and stays on the card, a value from it is
  // offered only with a page it read, and a later follow-up reads it
  // rather than searching again until the company changes.
  it('takes only an address as a website', () => {
    expect(
      cleanEnrich(
        [
          { field: 'website', value: '官网未知', source: '原始信息' },
          { field: 'website', value: 'robam.com', source: '备注' },
        ],
        { id: 'l2' },
        defaultSettings.options,
      ),
    ).toEqual([
      {
        field: 'website',
        value: 'robam.com',
        source: null,
        basis: '备注',
        current: null,
      },
    ]);
  });

  it("looks the lead's company up on the web when due", async () => {
    const settings = await service.settings();
    const guidance = vi.spyOn(service, 'settings').mockResolvedValue({
      ...settings,
      businessGuidance: '- Company: Loomstack',
    });
    onTestFinished(() => {
      guidance.mockRestore();
    });
    const enabled = vi
      .spyOn(service, 'assistantEnabled')
      .mockResolvedValue(true);
    try {
      const container = new ServiceContainer();
      const { prompts } = fakeModel(container, {
        ...follow,
        enrich: [
          {
            field: 'website',
            value: 'https://www.research.example',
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
                  text: '1. 调研精工做精密零件 [ref_1]\n2. 最近招聘数字化经理 [ref_2]\n3. 没有找到使用 Loomstack 的记录',
                  pages: [
                    {
                      title: '调研精工官网',
                      url: 'https://www.research.example/about',
                    },
                    { title: '数字化经理招聘', url: 'https://jobs.example/1' },
                  ],
                  fail: searching === 'fail',
                }),
                (question) => searches.push(question),
              );
        }),
      );
      const evaluator = new LeadEvaluator(service, container);
      const lead = await service.save(actor('rep'), 'leads', {
        name: '吴调研',
        company: '调研精工',
        email: 'wu@research.example',
        source: 'exhibition',
        message: '想做设备点检系统',
      });
      const run = async (trigger: FollowUpTrigger) => {
        await evaluator.request(actor('rep'), lead.id, undefined, trigger);
        await evaluator.idle();
        return (await latestEvaluation(service, actor('rep'), lead.id))!;
      };

      // A new lead: looked up, the answer given to the follow-up.
      const first = await run('created');
      expect(searches).toHaveLength(1);
      // With the lead follow-up agent's own model.
      expect(works).toEqual(['leads']);
      expect(searches[0]).toContain(
        'Look up this company on the web: 调研精工',
      );
      expect(searches[0]).toContain('research.example');
      expect(prompts[0]).toContain('# Web research');
      expect(prompts[0]).toContain('made for this follow-up');
      expect(prompts[0]).toContain('uses products from Loomstack');
      guidance.mockResolvedValue({
        ...settings,
        businessGuidance: 'No company specified',
      });
      expect(prompts[0]).toContain('最近招聘数字化经理 [ref_2]');
      expect(prompts[0]).toContain(
        '[ref_1] 调研精工官网 (research.example): https://www.research.example/about',
      );
      expect(first.status).toBe('pending');
      expect(first.ai.research?.pages.map((p) => p.url)).toEqual([
        'https://www.research.example/about',
        'https://jobs.example/1',
      ]);
      expect(first.ai.researchedAt).toBe(first.ai.research?.at);
      expect(first.ai.researchMiss).toBeUndefined();
      expect(first.ai.result?.enrich).toEqual([
        {
          field: 'website',
          value: 'https://www.research.example',
          source: 'https://www.research.example/about',
          current: null,
        },
      ]);

      // The customer writing soon after: no search, the earlier look-up
      // read, and its finding not yet written still offered.
      const second = await run('customerReplied');
      expect(searches).toHaveLength(1);
      expect(prompts.at(-1)).toContain('for an earlier follow-up');
      expect(prompts.at(-1)).toContain('Put nothing from a web look-up');
      expect(prompts.at(-1)).not.toContain('whether it uses');
      expect(second.ai.research).toBeUndefined();
      expect(second.ai.researchMiss).toBeUndefined();
      expect(second.ai.result?.enrich.map((item) => item.source)).toEqual([
        'https://www.research.example/about',
      ]);

      // Its company changed: looked up again.
      await run('companyChanged');
      expect(searches).toHaveLength(2);

      // The search failing: the follow-up goes on, the card saying so.
      searching = 'fail';
      const failed = await run('companyChanged');
      expect(searches).toHaveLength(3);
      expect(failed.status).toBe('pending');
      expect(failed.ai.research).toBeUndefined();
      expect(failed.ai.researchMiss).toBe('failed');

      // No model searching: the same, for that reason.
      searching = 'none';
      const unavailable = await run('nurtureDue');
      expect(searches).toHaveLength(3);
      expect(unavailable.ai.researchMiss).toBe('unavailable');
      expect(prompts.at(-1)).toContain('for an earlier follow-up');
    } finally {
      enabled.mockRestore();
    }
  });

  it('evaluates a new lead as its owner and records the verdict for a decision', async () => {
    const enabled = vi
      .spyOn(service, 'assistantEnabled')
      .mockResolvedValue(true);
    try {
      const lead = await service.save(actor('rep'), 'leads', {
        name: '周立',
        company: '评估精工',
        source: 'exhibition',
        message: '三个厂区用 Excel 做设备点检，想看私有化部署',
      });
      const { evaluator, prompts } = evaluating(follow);
      const entry = await evaluator.request(actor('rep'), lead.id);
      expect(entry).toMatchObject({ status: 'running' });
      await evaluator.idle();
      // The skill and the lead are in what the AI was given, in one turn.
      expect(prompts).toHaveLength(1);
      expect(prompts[0]).toContain('# Lead follow-up');
      expect(prompts[0]).not.toContain('name: lead-follow-up');
      expect(prompts[0]).toContain('评估精工');
      const pending = await latestEvaluation(service, actor('rep'), lead.id);
      expect(pending).toMatchObject({
        status: 'pending',
        ai: { result: { recommendation: 'follow', grade: 'A' } },
      });
      // The feed shows it among the AI's entries, not the people's.
      const ai = await service.historyOf(actor('rep'), 'leads', lead.id, {
        source: 'ai',
      });
      expect(ai.data.map((e) => e.action)).toEqual(['ai']);
      const people = await service.historyOf(actor('rep'), 'leads', lead.id, {
        source: 'user',
      });
      expect(people.data.map((e) => e.action)).toEqual(['created']);
      // Waiting on the owner alone: a manager handles it from the lead.
      const mine = await pendingDecisions(service, actor('rep'));
      expect(mine.data).toContainEqual(
        expect.objectContaining({
          id: pending!.id,
          lead: expect.objectContaining({ id: lead.id, name: '周立' }),
        }),
      );
      expect(
        (await pendingDecisions(service, actor('manager'))).data.map(
          (e) => e.id,
        ),
      ).not.toContain(pending!.id);

      // Someone who may not edit the lead may not decide.
      await expect(
        evaluator.decide(actor('outsider'), lead.id, pending!.id, 'accept'),
      ).rejects.toMatchObject({ code: 'forbidden' });
      // Accepting plans the first contact, recorded as the AI's proposal
      // the rep confirmed; the lead turns working only once contact is made.
      const accepted = await evaluator.decide(
        actor('rep'),
        lead.id,
        pending!.id,
        'accept',
      );
      expect(accepted).toMatchObject({
        status: 'accepted',
        ai: { decidedById: 'rep' },
      });
      const task = await service.get(
        actor('rep'),
        'tasks',
        accepted.ai.taskId!,
      );
      expect(task).toMatchObject({
        name: '电话了解部署规模',
        leadId: lead.id,
        status: 'open',
      });
      expect((await service.get(actor('rep'), 'leads', lead.id)).status).toBe(
        'new',
      );
      // Decided, it stays on the page among the handled ones, and no longer
      // counts as waiting.
      const listed = await pendingDecisions(service, actor('rep'), {
        state: 'all',
      });
      expect(listed.data).toContainEqual(
        expect.objectContaining({ id: pending!.id, status: 'accepted' }),
      );
      expect(
        (await pendingDecisions(service, actor('rep'))).data.map((e) => e.id),
      ).not.toContain(pending!.id);
      expect(listed.pending).toBe(
        listed.data.filter((e) => e.status === 'pending').length,
      );
      // Following the lead up again keeps the decided one there, beside
      // the new one waiting.
      const again = evaluating(follow).evaluator;
      await again.request(actor('rep'), lead.id);
      await again.idle();
      const both = (
        await pendingDecisions(service, actor('rep'), { state: 'all' })
      ).data.filter((e) => e.recordId === lead.id);
      expect(both.map((e) => e.status)).toEqual(['pending', 'accepted']);
      const rows = await database
        .query()
        .selectFrom('crmHistory')
        .select(['action', 'source'])
        .where('recordId', 'in', [lead.id, toText(task.id)])
        .execute();
      expect(rows).toContainEqual({ action: 'created', source: 'assistant' });
      // A verdict is decided once.
      await expect(
        evaluator.decide(actor('rep'), lead.id, pending!.id, 'dismiss'),
      ).rejects.toMatchObject({ code: 'evaluationDecided', status: 409 });
    } finally {
      enabled.mockRestore();
    }
  });

  it('nurtures, invalidates or sets aside a lead as decided', async () => {
    const enabled = vi
      .spyOn(service, 'assistantEnabled')
      .mockResolvedValue(true);
    try {
      const verdicts = {
        nurture: {
          ...follow,
          recommendation: 'nurture',
          grade: 'C',
          nextStep: null,
        },
        invalid: {
          ...follow,
          recommendation: 'invalid',
          grade: null,
          invalidReason: 'student',
          nextStep: null,
        },
      };
      for (const [kind, verdict] of Object.entries(verdicts)) {
        const lead = await service.save(actor('rep'), 'leads', {
          name: kind,
          source: 'website',
        });
        const { evaluator } = evaluating(verdict);
        await evaluator.request(actor('rep'), lead.id);
        await evaluator.idle();
        const entry = await latestEvaluation(service, actor('rep'), lead.id);
        await evaluator.decide(actor('rep'), lead.id, entry!.id, 'accept');
        expect(await service.get(actor('rep'), 'leads', lead.id)).toMatchObject(
          kind === 'nurture'
            ? { status: 'nurturing' }
            : { status: 'invalid', invalidReason: 'student' },
        );
      }
      // Evaluating again replaces a verdict still waiting.
      const twice = await service.save(actor('rep'), 'leads', {
        name: 'twice',
        source: 'website',
      });
      const repeat = evaluating(verdicts.nurture).evaluator;
      await repeat.request(actor('rep'), twice.id);
      await repeat.idle();
      const first = await latestEvaluation(service, actor('rep'), twice.id);
      await repeat.request(actor('rep'), twice.id);
      await repeat.idle();
      const statuses = await database
        .query()
        .selectFrom('crmHistory')
        .select(['id', 'aiStatus'])
        .where('recordId', '=', twice.id)
        .where('action', '=', 'ai')
        .execute();
      expect(statuses).toContainEqual({
        id: first!.id,
        aiStatus: 'superseded',
      });
      expect(statuses.filter((e) => e.aiStatus === 'pending')).toHaveLength(1);
      // Dismissing changes nothing but the verdict's standing.
      const lead = await service.save(actor('rep'), 'leads', {
        name: 'dismissed',
        source: 'website',
      });
      const { evaluator } = evaluating(verdicts.nurture);
      await evaluator.request(actor('rep'), lead.id);
      await evaluator.idle();
      const entry = await latestEvaluation(service, actor('rep'), lead.id);
      expect(
        await evaluator.decide(actor('rep'), lead.id, entry!.id, 'dismiss'),
      ).toMatchObject({ status: 'dismissed' });
      expect((await service.get(actor('rep'), 'leads', lead.id)).status).toBe(
        'new',
      );
    } finally {
      enabled.mockRestore();
    }
  });

  it('tells a follow-up the previous one, and converts or reviews as accepted', async () => {
    const enabled = vi
      .spyOn(service, 'assistantEnabled')
      .mockResolvedValue(true);
    try {
      const lead = await service.save(actor('rep'), 'leads', {
        name: '钱多',
        company: '复查科技',
        source: 'website',
        website: 'https://fucha.example',
      });
      const first = evaluating(follow);
      await first.evaluator.request(actor('rep'), lead.id);
      await first.evaluator.idle();
      // A follow-up is one turn: the verdict, with no web research.
      expect(first.prompts).toHaveLength(1);
      expect(
        (await latestEvaluation(service, actor('rep'), lead.id))?.ai
          .researchedAt,
      ).toBeFalsy();
      // The next one is told the previous recommendation.
      const again = evaluating({ ...follow, changes: ['没有变化'] });
      await again.evaluator.request(actor('rep'), lead.id);
      await again.evaluator.idle();
      expect(again.prompts).toHaveLength(1);
      expect(again.prompts[0]).toContain('# Previous follow-up recommendation');
      expect(again.prompts[0]).toContain(follow.summary);
      // Accepting a conversion waits for the person's own conversion.
      const convert = evaluating({
        ...follow,
        recommendation: 'convert',
        nextStep: null,
        opportunity: {
          name: '设备点检系统（企业版）',
          amount: 50000,
          currency: 'cny',
        },
      });
      await convert.evaluator.request(actor('rep'), lead.id);
      await convert.evaluator.idle();
      const proposal = await latestEvaluation(service, actor('rep'), lead.id);
      // The deal's currency as the AI named it, in the CRM's form.
      expect(proposal?.ai.result).toMatchObject({
        recommendation: 'convert',
        opportunity: { name: '设备点检系统（企业版）', currency: 'CNY' },
      });
      expect(convert.prompts.at(-1)).toContain('opportunity.currency');
      // A currency the CRM does not price in is left out.
      const unknown = evaluating({
        ...follow,
        recommendation: 'convert',
        nextStep: null,
        opportunity: { name: '另一个', amount: 1, currency: 'XYZ' },
      });
      await unknown.evaluator.request(actor('rep'), lead.id);
      await unknown.evaluator.idle();
      expect(
        (await latestEvaluation(service, actor('rep'), lead.id))?.ai.result
          ?.opportunity,
      ).toMatchObject({ name: '另一个', currency: null });
      await convert.evaluator.request(actor('rep'), lead.id);
      await convert.evaluator.idle();
      const proposal2 = await latestEvaluation(service, actor('rep'), lead.id);
      await expect(
        convert.evaluator.decide(
          actor('rep'),
          lead.id,
          proposal2!.id,
          'accept',
        ),
      ).rejects.toMatchObject({ code: 'convertFirst', status: 409 });
      // Nurturing plans a review task the given days ahead.
      const nurtured = await service.save(actor('rep'), 'leads', {
        name: '培育',
        source: 'website',
      });
      const nurture = evaluating({
        ...follow,
        recommendation: 'nurture',
        grade: 'C',
        nextStep: null,
        reviewInDays: 30,
      });
      await nurture.evaluator.request(actor('rep'), nurtured.id);
      await nurture.evaluator.idle();
      const waiting = await latestEvaluation(
        service,
        actor('rep'),
        nurtured.id,
      );
      const decided = await nurture.evaluator.decide(
        actor('rep'),
        nurtured.id,
        waiting!.id,
        'accept',
      );
      const review = await service.get(
        actor('rep'),
        'tasks',
        toText(decided.ai.taskId),
      );
      expect(review).toMatchObject({
        status: 'open',
        leadId: nurtured.id,
      });
      const days = (Date.parse(toText(review.dueAt)) - Date.now()) / 86_400_000;
      expect(days).toBeGreaterThan(28);
      expect(days).toBeLessThan(33);
      // No time named: the CRM's nurture review interval, set in its
      // settings, shown on the card and planned on accept.
      await expect(
        service.saveSettings(actor('admin'), { nurtureReviewDays: 0 }),
      ).rejects.toMatchObject({ code: 'invalidInput' });
      await service.saveSettings(actor('admin'), { nurtureReviewDays: 60 });
      try {
        const later = await service.save(actor('rep'), 'leads', {
          name: '培育没说时间',
          source: 'website',
        });
        const unsaid = evaluating({
          ...follow,
          recommendation: 'nurture',
          grade: 'C',
          nextStep: null,
          reviewInDays: null,
        });
        await unsaid.evaluator.request(actor('rep'), later.id);
        await unsaid.evaluator.idle();
        const card = await latestEvaluation(service, actor('rep'), later.id);
        expect(card?.ai.result?.reviewInDays).toBe(60);
      } finally {
        await service.saveSettings(actor('admin'), { nurtureReviewDays: 90 });
      }
    } finally {
      enabled.mockRestore();
    }
  });

  it('redoes a waiting card as the person asks, by email this time', async () => {
    const enabled = vi
      .spyOn(service, 'assistantEnabled')
      .mockResolvedValue(true);
    try {
      const lead = await service.save(actor('rep'), 'leads', {
        name: '改邮件',
        company: '改邮件科技',
        source: 'website',
      });
      const first = evaluating({
        ...follow,
        enrich: [
          {
            field: 'website',
            value: 'https://gaiyoujian.example',
            source: null,
          },
        ],
      });
      await first.evaluator.request(actor('rep'), lead.id);
      await first.evaluator.idle();
      const card = await latestEvaluation(service, actor('rep'), lead.id);
      expect(card?.ai.result?.enrich).toHaveLength(1);
      // Only a waiting card, and only with words.
      await expect(
        first.evaluator.request(actor('rep'), lead.id, {
          entryId: card!.id,
          instruction: '  ',
        }),
      ).rejects.toMatchObject({ code: 'invalidInput' });
      const byEmail = {
        ...follow,
        nextStep: { type: 'email', subject: '发送方案资料', inDays: 0 },
        changes: ['按意见改为邮件联系'],
        email: { subject: '改邮件科技 供应链方案', body: '您好，感谢关注。' },
      };
      const second = evaluating(byEmail);
      const redone = await second.evaluator.request(actor('rep'), lead.id, {
        entryId: card!.id,
        instruction: '要不马上发个邮件吧',
      });
      expect(redone?.ai).toMatchObject({
        revises: card!.id,
        instruction: '要不马上发个邮件吧',
        instructedById: 'rep',
      });
      await second.evaluator.idle();
      // One turn, no web search; the card and the words in the prompt.
      expect(second.prompts).toHaveLength(1);
      expect(second.prompts[0]).toContain('# Recommendation to revise');
      expect(second.prompts[0]).toContain('要不马上发个邮件吧');
      const feed = (await service.historyOf(actor('rep'), 'leads', lead.id))
        .data;
      // The person's words in the feed, the old card replaced.
      expect(feed).toContainEqual(
        expect.objectContaining({
          action: 'aiRevise',
          actorId: 'rep',
          changes: { text: '要不马上发个邮件吧', entryId: card!.id },
        }),
      );
      expect(feed.find((entry) => entry.id === card!.id)?.aiStatus).toBe(
        'superseded',
      );
      const now = await latestEvaluation(service, actor('rep'), lead.id);
      expect(now).toMatchObject({
        status: 'pending',
        ai: {
          instruction: '要不马上发个邮件吧',
          result: {
            nextStep: { type: 'email' },
            email: { subject: '改邮件科技 供应链方案' },
          },
        },
      });
      // The web findings not yet written carry over.
      expect(now?.ai.result?.enrich).toEqual(card!.ai.result!.enrich);
      // A decided card is not redone.
      // Accepting writes the findings still ticked with it. An email is
      // written in the composer and lands in the timeline as mail, so the
      // step plans no task.
      const accepted = await second.evaluator.decide(
        actor('rep'),
        lead.id,
        now!.id,
        'accept',
        ['website'],
      );
      expect(accepted.ai).toMatchObject({
        enrichedFields: ['website'],
        enrichedById: 'rep',
      });
      expect((await service.get(actor('rep'), 'leads', lead.id)).website).toBe(
        'https://gaiyoujian.example',
      );
      expect(accepted.ai.taskId).toBeFalsy();
      await expect(
        second.evaluator.request(actor('rep'), lead.id, {
          entryId: now!.id,
          instruction: '再改一下',
        }),
      ).rejects.toMatchObject({ code: 'evaluationDecided' });
    } finally {
      enabled.mockRestore();
    }
  });

  it('carries on a planned task rather than planning another', async () => {
    const enabled = vi
      .spyOn(service, 'assistantEnabled')
      .mockResolvedValue(true);
    try {
      const lead = await service.save(actor('rep'), 'leads', {
        name: '已有活动',
        company: '已有活动科技',
        source: 'website',
      });
      const soon = new Date(Date.now() + 2 * 86_400_000);
      const planned = await service.save(actor('rep'), 'tasks', {
        name: '首次电话',
        status: 'open',
        dueAt: soon.toISOString(),
        leadId: lead.id,
        description: '已经准备的内容',
      });
      const reuse = {
        ...follow,
        nextStep: {
          type: 'task',
          subject: '首次电话',
          inDays: 2,
          task: 'A1',
        },
        prep: ['带上制造业案例'],
        questions: ['谁来拍板？'],
      };
      const run = evaluating(reuse);
      await run.evaluator.request(actor('rep'), lead.id);
      await run.evaluator.idle();
      // The model reads the task by its reference and the rules.
      const asked = run.prompts.at(-1)!;
      expect(asked).toContain('"ref": "A1"');
      expect(asked).toContain('"overdue": false');
      expect(asked).toContain("How to treat the lead's tasks");
      const card = await latestEvaluation(service, actor('rep'), lead.id);
      expect(card?.ai.result?.nextStep).toMatchObject({
        taskId: planned.id,
      });
      // Accepting updates it: what to prepare is added, its time stays,
      // and no other task is planned.
      await run.evaluator.decide(actor('rep'), lead.id, card!.id, 'accept');
      const after = await service.get(
        actor('rep'),
        'tasks',
        toText(planned.id),
      );
      expect(after.dueAt).toBe(planned.dueAt);
      expect(toText(after.description)).toContain('已经准备的内容');
      expect(toText(after.description)).toContain('带上制造业案例');
      expect(
        (await service.list(actor('rep'), 'tasks', { leadId: lead.id })).total,
      ).toBe(1);
      // Overdue: done, with what came of it ...
      const past = new Date(Date.now() - 86_400_000);
      const missed = await service.save(actor('rep'), 'tasks', {
        name: '逾期电话',
        status: 'open',
        dueAt: past.toISOString(),
        leadId: lead.id,
      });
      const ask = async (): Promise<string> => {
        const again = evaluating({
          ...reuse,
          nextStep: { ...reuse.nextStep, inDays: 1, task: 'A2' },
        });
        await again.evaluator.request(actor('rep'), lead.id);
        await again.evaluator.idle();
        expect(again.prompts.at(-1)).toContain('"overdue": true');
        return (await latestEvaluation(service, actor('rep'), lead.id))!.id;
      };
      // (A2: the tasks come latest first, the upcoming one being A1.)
      let id = await ask();
      await expect(
        run.evaluator.decide(actor('rep'), lead.id, id, 'accept', [], {
          mode: 'report',
        }),
      ).rejects.toMatchObject({ code: 'invalidInput' });
      await run.evaluator.decide(actor('rep'), lead.id, id, 'accept', [], {
        mode: 'report',
        outcome: '对方确认下周看演示',
      });
      expect(
        await service.get(actor('rep'), 'tasks', toText(missed.id)),
      ).toMatchObject({ status: 'completed', result: '对方确认下周看演示' });
      // A card already decided is not decided again.
      await expect(
        run.evaluator.decide(actor('rep'), lead.id, card!.id, 'accept'),
      ).rejects.toMatchObject({ code: 'evaluationDecided' });
      // Overdue and not done: moved to the day proposed.
      const late = await service.save(actor('rep'), 'tasks', {
        name: '逾期会议',
        status: 'open',
        dueAt: new Date(+past - 3600_000).toISOString(),
        leadId: lead.id,
      });
      const moveRun = evaluating({
        ...reuse,
        nextStep: { ...reuse.nextStep, inDays: 1, task: 'A3' },
      });
      await moveRun.evaluator.request(actor('rep'), lead.id);
      await moveRun.evaluator.idle();
      id = (await latestEvaluation(service, actor('rep'), lead.id))!.id;
      expect(
        (await latestEvaluation(service, actor('rep'), lead.id))?.ai.result
          ?.nextStep?.taskId,
      ).toBe(late.id);
      await moveRun.evaluator.decide(actor('rep'), lead.id, id, 'accept', [], {
        mode: 'reschedule',
      });
      const moved = await service.get(actor('rep'), 'tasks', toText(late.id));
      expect(new Date(toText(moved.dueAt)).getTime()).toBeGreaterThan(
        Date.now(),
      );
      expect(moved.status).toBe('open');
      // A task done meanwhile: the card about it asks to follow up
      // again rather than plan on it.
      const stale = evaluating(reuse);
      await stale.evaluator.request(actor('rep'), lead.id);
      await stale.evaluator.idle();
      const waiting = await latestEvaluation(service, actor('rep'), lead.id);
      await service.save(
        actor('rep'),
        'tasks',
        { status: 'completed', result: '已经打过' },
        toText(planned.id),
      );
      await expect(
        stale.evaluator.decide(actor('rep'), lead.id, waiting!.id, 'accept'),
      ).rejects.toMatchObject({ code: 'taskChanged' });
      // One not yet due may be told as done too.
      const early = await service.save(actor('rep'), 'leads', {
        name: '提前完成',
        source: 'website',
      });
      const ahead = new Date(Date.now() + 86_400_000);
      const upcoming = await service.save(actor('rep'), 'tasks', {
        name: '明天的电话',
        status: 'open',
        dueAt: ahead.toISOString(),
        leadId: early.id,
      });
      const doneRun = evaluating(reuse);
      await doneRun.evaluator.request(actor('rep'), early.id);
      await doneRun.evaluator.idle();
      const doneCard = await latestEvaluation(service, actor('rep'), early.id);
      await doneRun.evaluator.decide(
        actor('rep'),
        early.id,
        doneCard!.id,
        'accept',
        [],
        { mode: 'report', outcome: '提前打了，对方要报价' },
      );
      expect(
        await service.get(actor('rep'), 'tasks', toText(upcoming.id)),
      ).toMatchObject({
        status: 'completed',
        result: '提前打了，对方要报价',
      });
      // Its outcome recorded, the lead is followed up anew, reading it.
      await doneRun.evaluator.idle();
      const next = await latestEvaluation(service, actor('rep'), early.id);
      expect(next?.id).not.toBe(doneCard!.id);
      expect(next?.status).toBe('pending');
      expect(doneRun.prompts.at(-1)).toContain('提前打了，对方要报价');
      // From the task's own page too; unticked, nothing more runs.
      const second = await service.save(actor('rep'), 'tasks', {
        name: '演示会',
        status: 'open',
        dueAt: ahead.toISOString(),
        leadId: early.id,
      });
      expect(
        await recordOutcome(
          service,
          { leads: doneRun.evaluator },
          actor('rep'),
          toText(second.id),
          { outcome: '演示顺利', followUp: false },
        ),
      ).toEqual({ followUp: false });
      expect(
        (await latestEvaluation(service, actor('rep'), early.id))?.id,
      ).toBe(next?.id);
      const third = await service.save(actor('rep'), 'tasks', {
        name: '回访',
        status: 'open',
        dueAt: ahead.toISOString(),
        leadId: early.id,
      });
      expect(
        await recordOutcome(
          service,
          { leads: doneRun.evaluator },
          actor('rep'),
          toText(third.id),
          { outcome: '确认下周签约' },
        ),
      ).toEqual({ followUp: true });
      await doneRun.evaluator.idle();
      expect(
        await service.get(actor('rep'), 'tasks', toText(third.id)),
      ).toMatchObject({ status: 'completed', result: '确认下周签约' });
      expect(
        (await latestEvaluation(service, actor('rep'), early.id))?.id,
      ).not.toBe(next?.id);
      // Only a planned one: done already, it is refused.
      await expect(
        recordOutcome(
          service,
          { leads: doneRun.evaluator },
          actor('rep'),
          toText(third.id),
          { outcome: '再记一次' },
        ),
      ).rejects.toMatchObject({ code: 'taskChanged' });
      // A cancelled one may be done after all.
      const dropped = await service.save(actor('rep'), 'tasks', {
        name: 'Cancelled then done',
        leadId: early.id,
        status: 'cancelled',
      });
      await recordOutcome(
        service,
        { leads: doneRun.evaluator },
        actor('rep'),
        toText(dropped.id),
        { outcome: '还是做了', followUp: false },
      );
      expect(
        await service.get(actor('rep'), 'tasks', toText(dropped.id)),
      ).toMatchObject({ status: 'completed', result: '还是做了' });
    } finally {
      enabled.mockRestore();
    }
  });

  it('records an unreadable reply as failed, and runs nothing without the AI', async () => {
    const lead = await service.save(actor('rep'), 'leads', {
      name: 'unreadable',
      source: 'website',
    });
    // No model to ask: nothing is queued.
    expect(
      await evaluating(follow).evaluator.request(actor('rep'), lead.id),
    ).toBe(null);
    const enabled = vi
      .spyOn(service, 'assistantEnabled')
      .mockResolvedValue(true);
    try {
      const { evaluator, prompts } = evaluating({ recommendation: 'maybe' });
      await evaluator.request(actor('rep'), lead.id);
      await evaluator.idle();
      // Asked once more for the structure before giving up.
      expect(prompts).toHaveLength(2);
      expect(prompts[1]).toContain('return only the required JSON object');
      expect(
        await latestEvaluation(service, actor('rep'), lead.id),
      ).toMatchObject({ status: 'failed', ai: { error: 'unreadable' } });
    } finally {
      enabled.mockRestore();
    }
  });

  it('writes the verdict in the AI language, shows it on the board and counts what waits', async () => {
    const enabled = vi
      .spyOn(service, 'assistantEnabled')
      .mockResolvedValue(true);
    try {
      const lead = await service.save(actor('rep'), 'leads', {
        name: 'language',
        source: 'website',
      });
      // The rep works in English; the CRM's AI language is Chinese.
      const { evaluator, prompts } = evaluating(follow);
      const running = await evaluator.request(
        { ...actor('rep'), locale: 'en-US' },
        lead.id,
      );
      expect(await aiStates(service, [lead.id])).toEqual({
        [lead.id]: 'running',
      });
      await evaluator.idle();
      expect(prompts[0]).toContain('email in Simplified Chinese.');
      expect(await aiStates(service, [lead.id])).toEqual({
        [lead.id]: 'pending',
      });
      const count = await (await request('/decisions/count', 'rep')).json();
      expect(count.data.count).toBeGreaterThan(0);
      // The list says so for the board's cards.
      const list = await (await request(`/leads?ids=${lead.id}`, 'rep')).json();
      expect(list.meta.ai).toEqual({ [lead.id]: 'pending' });
      expect(running).not.toBeNull();
    } finally {
      enabled.mockRestore();
    }
  });

  it("offers the lead's fields its material states and writes the picked ones", async () => {
    const enabled = vi
      .spyOn(service, 'assistantEnabled')
      .mockResolvedValue(true);
    try {
      const lead = await service.save(actor('rep'), 'leads', {
        name: '网查',
        company: '沃格光电',
        city: '新余',
        source: 'website',
      });
      const { evaluator, prompts } = evaluating({
        ...follow,
        enrich: [
          {
            field: 'website',
            value: 'https://www.wgtech.example',
            source: '首次电话',
          },
          // A web address is no material of the CRM's: there is no web
          // research, so the finding is not kept.
          {
            field: 'jobTitle',
            value: 'CTO',
            source: 'https://www.wgtech.example/about',
          },
          { field: 'industry', value: 'manufacturing', source: null },
          // Not an option: dropped.
          { field: 'employees', value: 'about 2000', source: null },
          { field: 'country', value: 'cn', source: 'javascript:alert(1)' },
          { field: 'state', value: '江西省', source: null },
          // What the lead already holds: dropped; a different city stays,
          // with the lead's own beside it.
          { field: 'city', value: '南昌', source: null },
          {
            field: 'address',
            value: '江西省南昌市红谷滩区丰和大道 1 号',
            source: null,
          },
        ],
      });
      // What the team learned since, from a call and in the feed, goes
      // with it.
      await service.addComment(
        actor('rep'),
        'leads',
        toText(lead.id),
        '已在用 SAP，只做对接',
      );
      await service.save(actor('rep'), 'tasks', {
        name: '首次电话',
        status: 'completed',
        dueAt: '2026-09-30T02:00:00.000Z',
        leadId: lead.id,
        result: '30 万预算只含软件，实施另算',
      });
      await evaluator.request(actor('rep'), lead.id);
      await evaluator.idle();
      // No web research; the comments and tasks go with the lead.
      expect(prompts).toHaveLength(1);
      expect(prompts[0]).toContain('There is no web research');
      expect(prompts[0]).toContain("# The team's comments");
      expect(prompts[0]).toContain('已在用 SAP，只做对接');
      expect(prompts[0]).toContain("# The lead's tasks");
      expect(prompts[0]).toContain('30 万预算只含软件，实施另算');
      const entry = await latestEvaluation(service, actor('rep'), lead.id);
      expect(entry!.ai.result!.enrich).toEqual([
        {
          field: 'website',
          value: 'https://www.wgtech.example',
          source: null,
          basis: '首次电话',
          current: null,
        },
        {
          field: 'industry',
          value: 'manufacturing',
          source: null,
          current: null,
        },
        // A source that is not a web address is not kept.
        { field: 'country', value: 'CN', source: null, current: null },
        { field: 'state', value: 'CN-36', source: null, current: null },
        { field: 'city', value: '南昌', source: null, current: '新余' },
        {
          field: 'address',
          value: '红谷滩区丰和大道 1 号',
          source: null,
          current: null,
        },
      ]);
      // Another rep, who reads the lead but may not edit it, may not fill
      // it: outside their edit scope the lead is not found.
      await expect(
        evaluator.enrich(actor('other'), lead.id, entry!.id, ['website']),
      ).rejects.toMatchObject({ code: 'notFound' });
      await expect(
        evaluator.enrich(actor('rep'), lead.id, entry!.id, ['employees']),
      ).rejects.toMatchObject({ code: 'invalidInput' });
      // The rep keeps their city: only what they picked is written, the
      // province with its country.
      const written = await evaluator.enrich(actor('rep'), lead.id, entry!.id, [
        'website',
        'industry',
        'state',
      ]);
      expect(written.ai.enrichedFields?.sort()).toEqual([
        'country',
        'industry',
        'state',
        'website',
      ]);
      expect(await service.get(actor('rep'), 'leads', lead.id)).toMatchObject({
        website: 'https://www.wgtech.example',
        industry: 'manufacturing',
        country: 'CN',
        state: 'CN-36',
        city: '新余',
      });
      const [update] = (
        await service.historyOf(actor('rep'), 'leads', lead.id, {
          source: 'ai',
        })
      ).data.filter((e) => e.action === 'updated');
      expect(update).toMatchObject({ source: 'assistant' });
      await expect(
        evaluator.enrich(actor('rep'), lead.id, entry!.id, ['city']),
      ).rejects.toMatchObject({ code: 'evaluationDecided' });
    } finally {
      enabled.mockRestore();
    }
  });

  it('plans the first contact on the business day asked, at ten', () => {
    const now = new Date('2026-09-30T08:20:00Z');
    // Today: the next full hour.
    expect(contactTime(0, 'Asia/Shanghai', now).toISOString()).toBe(
      '2026-09-30T09:00:00.000Z',
    );
    // In two days: ten in the morning, Shanghai time.
    expect(contactTime(2, 'Asia/Shanghai', now).toISOString()).toBe(
      '2026-10-02T02:00:00.000Z',
    );
  });

  it('asks for an evaluation and a decision through the routes, as someone who may edit the lead', async () => {
    const lead = await service.save(actor('rep'), 'leads', {
      name: 'route',
      source: 'website',
    });
    const latest = `/leads/${lead.id}/evaluations/latest`;
    expect((await request(latest)).status).toBe(401);
    expect((await request(latest, 'outsider')).status).toBe(403);
    expect(await (await request(latest, 'rep')).json()).toEqual({
      data: null,
    });
    // The routes' container has no model to ask: unavailable.
    expect(
      (await request(`/leads/${lead.id}/evaluate`, 'rep', 'POST', {})).status,
    ).toBe(503);
    expect((await request('/decisions')).status).toBe(401);
    expect((await request('/decisions', 'rep')).status).toBe(200);
    // A lead created from the AI's organising is recorded as such, and
    // counts among the AI's entries.
    const proposed = await (
      await request('/leads?via=capture', 'rep', 'POST', {
        name: 'organised',
        source: 'website',
      })
    ).json();
    const [created] = (
      await service.historyOf(actor('rep'), 'leads', proposed.data.id)
    ).data;
    expect(created).toMatchObject({ action: 'created', source: 'capture' });
    expect(
      (
        await service.historyOf(actor('rep'), 'leads', proposed.data.id, {
          source: 'ai',
        })
      ).data.map((entry) => entry.action),
    ).toContain('created');
  });
  it('keeps what started a follow-up', async () => {
    const enabled = vi
      .spyOn(service, 'assistantEnabled')
      .mockResolvedValue(true);
    try {
      const lead = await service.save(actor('rep'), 'leads', {
        name: '触发',
        company: '触发精工',
        source: 'website',
      });
      for (const trigger of ['taskDone', 'companyChanged'] as const) {
        const run = evaluating(follow);
        await run.evaluator.request(actor('rep'), lead.id, undefined, trigger);
        await run.evaluator.idle();
        // One turn, with no web research, whatever started it.
        expect(run.prompts).toHaveLength(1);
        expect(
          (await latestEvaluation(service, actor('rep'), lead.id))?.ai,
        ).toMatchObject({ trigger, result: { grade: 'A' } });
      }
    } finally {
      enabled.mockRestore();
    }
  });
  it('runs a queued follow-up once, as its task, and hands it back on shutdown', async () => {
    const enabled = vi
      .spyOn(service, 'assistantEnabled')
      .mockResolvedValue(true);
    try {
      const lead = await service.save(actor('rep'), 'leads', {
        name: '排队',
        company: '排队精工',
        source: 'website',
      });
      const { evaluator, prompts } = evaluating(follow);
      const queued: FollowUpPayload[] = [];
      evaluator.useJobs(async (payload) => {
        queued.push(payload);
      });
      const entry = await evaluator.request(actor('rep'), lead.id);
      await evaluator.idle();
      // Queued as a task, nothing run in this process; waiting its turn.
      expect(queued).toEqual([
        { entity: 'leads', entryId: entry!.id, language: 'en-US' },
      ]);
      expect(prompts).toHaveLength(0);
      const waiting = await latestEvaluation(service, actor('rep'), lead.id);
      expect(waiting).toMatchObject({ status: 'running' });
      expect(waiting?.ai.startedAt).toBeUndefined();
      // Shutting down mid-run hands it back, still running, not begun.
      const stopped = new AbortController();
      stopped.abort();
      const stopping = evaluating(follow, { abortable: true });
      await expect(
        stopping.evaluator.runEntry(entry!.id, 'en-US', stopped.signal),
      ).rejects.toBeInstanceOf(JobInterruptedError);
      const handedBack = await latestEvaluation(service, actor('rep'), lead.id);
      expect(handedBack).toMatchObject({ status: 'running' });
      expect(handedBack?.ai.startedAt).toBeUndefined();
      // The task runs it to a card.
      await evaluator.runEntry(
        entry!.id,
        'en-US',
        new AbortController().signal,
      );
      expect(
        await latestEvaluation(service, actor('rep'), lead.id),
      ).toMatchObject({ status: 'pending', ai: { result: { grade: 'A' } } });
      // Replayed after recovery, it does nothing.
      const before = prompts.length;
      await evaluator.runEntry(
        entry!.id,
        'en-US',
        new AbortController().signal,
      );
      expect(prompts).toHaveLength(before);
    } finally {
      enabled.mockRestore();
    }
  });

  it('tells a follow-up waiting its turn from one that died', () => {
    const row = (minutesAgo: number, ai: Record<string, unknown> = {}) => ({
      id: 'e',
      recordId: 'r',
      aiStatus: 'running',
      createdAt: new Date(Date.now() - minutesAgo * 60_000).toISOString(),
      ai: JSON.stringify({ kind: 'evaluation', ...ai }),
    });
    // Waiting an hour behind others: still running.
    expect(readEntry(row(60)).status).toBe('running');
    // Waiting a day: its task was lost.
    expect(readEntry(row(25 * 60)).status).toBe('failed');
    // Begun eleven minutes ago and still going: died with its process.
    expect(
      readEntry(
        row(60, {
          startedAt: new Date(Date.now() - 11 * 60_000).toISOString(),
        }),
      ).status,
    ).toBe('failed');
    expect(
      readEntry(
        row(60, { startedAt: new Date(Date.now() - 60_000).toISOString() }),
      ).status,
    ).toBe('running');
  });
  it('gives the next step to the owner the AI names and keeps its references out of the text', async () => {
    const enabled = vi
      .spyOn(service, 'assistantEnabled')
      .mockResolvedValue(true);
    try {
      const lead = await service.save(actor('rep'), 'leads', {
        name: '换人',
        company: '换人精工',
        source: 'website',
        website: 'https://huanren.test',
        industry: 'manufacturing',
      });
      await service.save(actor('rep'), 'tasks', {
        name: '需求确认电话',
        status: 'completed',
        dueAt: '2026-09-20T02:00:00Z',
        leadId: lead.id,
        result: '客户要先做收购到配送的跟踪',
      });
      const named = evaluating({
        ...follow,
        reasons: ['收购到配送跟踪是主要需求（A1反馈）'],
        nextStep: {
          type: 'task',
          subject: '预算沟通',
          inDays: 2,
          task: null,
          owner: 'manager',
        },
      });
      await named.evaluator.request(actor('rep'), lead.id);
      await named.evaluator.idle();
      // Offered the people it may give the step to, by name.
      expect(named.prompts.at(-1)).toContain('# Available owners');
      const card = await latestEvaluation(service, actor('rep'), lead.id);
      expect(card?.ai.result).toMatchObject({
        reasons: ['收购到配送跟踪是主要需求（「需求确认电话」反馈）'],
        nextStep: { ownerId: 'manager' },
      });
      const decided = await named.evaluator.decide(
        actor('manager'),
        lead.id,
        card!.id,
        'accept',
      );
      expect(
        await service.get(actor('manager'), 'tasks', toText(decided.ai.taskId)),
      ).toMatchObject({ name: '预算沟通', ownerId: 'manager' });
      // A name it may not give it to is left out: the lead's owner keeps it.
      const stranger = evaluating({
        ...follow,
        nextStep: {
          type: 'task',
          subject: '回访',
          inDays: 2,
          task: null,
          owner: '不认识的人',
        },
      });
      await stranger.evaluator.request(actor('rep'), lead.id);
      await stranger.evaluator.idle();
      expect(
        (await latestEvaluation(service, actor('rep'), lead.id))?.ai.result
          ?.nextStep,
      ).toMatchObject({ ownerId: null });
    } finally {
      enabled.mockRestore();
    }
  });
});
describe('lead signals', () => {
  const now = Date.parse('2026-10-10T01:00:00Z');
  const daysAgo = (days: number) =>
    new Date(now - days * 86_400_000).toISOString();

  it('tells what should have happened on a lead and has not', () => {
    // A new lead three days old, nothing done: not contacted.
    expect(leadSignal({ status: 'new', createdAt: daysAgo(3) }, [], now)).toBe(
      'uncontacted',
    );
    // A day old, or with a call planned ahead, or one done: nothing yet.
    expect(leadSignal({ status: 'new', createdAt: daysAgo(1) }, [], now)).toBe(
      undefined,
    );
    expect(
      leadSignal(
        { status: 'new', createdAt: daysAgo(3) },
        [{ status: 'open', dueAt: daysAgo(-1) }],
        now,
      ),
    ).toBe(undefined);
    // Contact made two days ago (a comment, a task done, mail): nothing yet.
    expect(
      leadSignal(
        { status: 'new', createdAt: daysAgo(3) },
        [],
        now,
        undefined,
        Date.parse(daysAgo(2)),
      ),
    ).toBe(undefined);
    // Worked, no contact for eight days, past the default seven: silent; a
    // cancelled task does not count as something happening.
    expect(
      leadSignal(
        { status: 'working', createdAt: daysAgo(40) },
        [{ status: 'cancelled', dueAt: daysAgo(3) }],
        now,
        undefined,
        Date.parse(daysAgo(8)),
      ),
    ).toBe('silent');
    expect(
      leadSignal(
        { status: 'working', createdAt: daysAgo(40) },
        [],
        now,
        undefined,
        Date.parse(daysAgo(5)),
      ),
    ).toBe(undefined);
    // Nurtured, its review task due: due.
    expect(
      leadSignal(
        { status: 'nurturing', createdAt: daysAgo(90) },
        [{ status: 'open', dueAt: daysAgo(1) }],
        now,
      ),
    ).toBe('nurtureDue');
    expect(
      leadSignal(
        { status: 'nurturing', createdAt: daysAgo(90) },
        [{ status: 'open', dueAt: daysAgo(-5) }],
        now,
      ),
    ).toBe(undefined);
    expect(
      leadSignal({ status: 'converted', createdAt: daysAgo(90) }, [], now),
    ).toBe(undefined);
  });

  it('starts a follow-up per signal as the owner, once a week, never over a waiting card', async () => {
    const quiet = await service.save(actor('rep'), 'leads', {
      name: '没人联系',
      company: '信号精工',
      source: 'website',
    });
    const waiting = await service.save(actor('rep'), 'leads', {
      name: '有卡片等着',
      source: 'website',
    });
    for (const id of [quiet.id, waiting.id])
      await database
        .query()
        .updateTable('crmLeads')
        .set({ createdAt: new Date(Date.now() - 3 * 86_400_000).toISOString() })
        .where('id', '=', id)
        .execute();
    await database
      .query()
      .insertInto('crmHistory')
      .values({
        id: 'signal-waiting-card',
        entity: 'leads',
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
    const requests: { by: string; lead: string; trigger: unknown }[] = [];
    // A history id holds at most 36 characters, which a database other than
    // SQLite enforces.
    const entryId = (lead: string, again = false) =>
      `signal-${lead.slice(0, 8)}${again ? '-again' : ''}`;
    const evaluator = {
      available: async () => true,
      request: async (
        by: Actor,
        lead: string,
        _revise: unknown,
        trigger: unknown,
      ) => {
        requests.push({ by: by.id, lead, trigger });
        await database
          .query()
          .insertInto('crmHistory')
          .values({
            id: entryId(lead, requests.length > 1),
            entity: 'leads',
            recordId: lead,
            actorId: by.id,
            action: 'ai',
            source: 'ai',
            aiStatus: 'dismissed',
            ai: JSON.stringify({ kind: 'evaluation', trigger }),
            changes: JSON.stringify({}),
            createdAt: new Date().toISOString(),
          })
          .execute();
        return { id: entryId(lead) };
      },
    } as unknown as LeadEvaluator;
    await scanLeadSignals(service, evaluator, new Date(), 1000);
    expect(requests).toContainEqual({
      by: 'rep',
      lead: quiet.id,
      trigger: 'uncontacted',
    });
    expect(requests.some((r) => r.lead === waiting.id)).toBe(false);
    // The same signal does not start again within the week.
    requests.length = 0;
    await scanLeadSignals(service, evaluator, new Date(), 1000);
    expect(requests.some((r) => r.lead === quiet.id)).toBe(false);
    // Unless that follow-up failed: the next pass tries again.
    await database
      .query()
      .updateTable('crmHistory')
      .set({ aiStatus: 'failed' })
      .where('id', '=', entryId(toText(quiet.id)))
      .execute();
    await database
      .query()
      .deleteFrom('crmHistory')
      .where('id', '=', entryId(toText(quiet.id), true))
      .execute();
    requests.length = 0;
    await scanLeadSignals(service, evaluator, new Date(), 1000);
    expect(requests).toContainEqual({
      by: 'rep',
      lead: quiet.id,
      trigger: 'uncontacted',
    });
  });

  it('follows up what a task marked done belongs to, through the update route', async () => {
    const completed = vi.fn();
    const companyChanged = vi.fn();
    service.taskCompleted = completed;
    service.leadCompanyChanged = companyChanged;
    try {
      const lead = await service.save(actor('rep'), 'leads', {
        name: '路由信号',
        company: '旧公司',
        source: 'website',
      });
      const task = await service.save(actor('rep'), 'tasks', {
        name: '电话',
        status: 'open',
        dueAt: new Date().toISOString(),
        leadId: lead.id,
      });
      expect(
        (
          await request(`/tasks/${toText(task.id)}`, 'rep', 'PATCH', {
            status: 'completed',
          })
        ).status,
      ).toBe(200);
      expect(completed).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'rep' }),
        expect.objectContaining({ id: task.id, leadId: lead.id }),
      );
      // Its company changed by a person: looked up again; another field, not.
      await request(`/leads/${toText(lead.id)}`, 'rep', 'PATCH', {
        jobTitle: '经理',
      });
      expect(companyChanged).not.toHaveBeenCalled();
      await request(`/leads/${toText(lead.id)}`, 'rep', 'PATCH', {
        company: '新公司',
      });
      expect(companyChanged).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'rep' }),
        lead.id,
      );
    } finally {
      service.taskCompleted = undefined;
      service.leadCompanyChanged = undefined;
    }
  });

  it('follows up the deal a task belongs to, else its open lead', async () => {
    const leads = {
      request: vi.fn(async () => ({ id: 'l' })),
      available: async () => true,
    };
    const deals = {
      request: vi.fn(async () => ({ id: 'd' })),
      available: async () => true,
    };
    const company = await service.save(actor('rep'), 'companies', {
      name: '活动归属客户',
    });
    const deal = await service.save(actor('rep'), 'opportunities', {
      name: '活动归属商机',
      companyId: company.id,
    });
    const lead = await service.save(actor('rep'), 'leads', {
      name: '活动归属线索',
      source: 'website',
    });
    const evaluators = {
      leads: leads as unknown as LeadEvaluator,
      opportunities: deals as unknown as OpportunityEvaluator,
    };
    expect(
      await followUpAfterTask(service, evaluators, actor('rep'), {
        opportunityId: deal.id,
        leadId: lead.id,
      }),
    ).toBe(true);
    expect(deals.request).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'rep' }),
      deal.id,
      undefined,
      'taskDone',
      undefined,
    );
    expect(leads.request).not.toHaveBeenCalled();
    expect(
      await followUpAfterTask(service, evaluators, actor('rep'), {
        leadId: lead.id,
      }),
    ).toBe(true);
    expect(leads.request).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'rep' }),
      lead.id,
      undefined,
      'taskDone',
    );
  });
});
describe('the tasks a follow-up reads', () => {
  // A next step carries on a planned task by its reference; one done or
  // called off has no id to carry on, so pointing at it plans a new one.
  it('lets only a planned task be carried on', async () => {
    const company = await service.save(actor('rep'), 'companies', {
      name: '沿用活动客户',
    });
    const opportunity = await service.save(actor('rep'), 'opportunities', {
      name: '沿用活动商机',
      companyId: company.id,
      stage: 'negotiation',
    });
    const at = (days: number) =>
      new Date(Date.now() + days * 86_400_000).toISOString();
    const done = await service.save(actor('rep'), 'tasks', {
      name: '商务谈判',
      status: 'completed',
      dueAt: at(-1),
      opportunityId: opportunity.id,
      result: '条款谈定',
    });
    const planned = await service.save(actor('rep'), 'tasks', {
      name: '跟进法务审核',
      status: 'open',
      dueAt: at(3),
      opportunityId: opportunity.id,
    });
    const { rows, ids, names } = await tasksOf(
      service,
      actor('rep'),
      { opportunityId: toText(opportunity.id) },
      'Asia/Shanghai',
      'zh-CN',
    );
    const refOf = (name: string) =>
      toText(rows.find((row) => row.subject === name)?.ref);
    expect(ids[refOf('跟进法务审核')]).toBe(planned.id);
    expect(ids[refOf('商务谈判')]).toBeUndefined();
    // Both still named, quoted as the AI's language quotes, for a
    // reference left in text.
    expect(names[refOf('商务谈判')]).toBe('「商务谈判」');
    expect(done.id).toBeTruthy();
  });
});
// A follow-up that does not look the company up again keeps the findings
// of the last look-up nobody wrote, so asking again soon after loses none.
describe('unwritten web findings', () => {
  it('carries those of the last look-up until they are written', async () => {
    const lead = await service.save(actor('rep'), 'leads', {
      name: 'Carry lead',
      company: 'Carry Co',
      source: 'website',
    });
    const entry = (
      id: string,
      createdAt: string,
      ai: Record<string, unknown>,
    ) =>
      database
        .query()
        .insertInto('crmHistory')
        .values({
          id,
          entity: 'leads',
          recordId: lead.id,
          actorId: 'rep',
          action: 'ai',
          changes: '{}',
          source: 'ai',
          aiStatus: 'superseded',
          ai: JSON.stringify({ kind: 'evaluation', ...ai }),
          createdAt,
        })
        .execute();
    await entry('carry-1', '2026-10-09T07:00:00.000Z', {
      researchedAt: '2026-10-09T07:00:30.000Z',
      result: {
        enrich: [
          {
            field: 'website',
            value: 'https://carry.example',
            source: 'https://carry.example/about',
            current: null,
          },
          // From the CRM's material, not the web: not carried.
          { field: 'jobTitle', value: 'CTO', source: null, current: null },
        ],
      },
    });
    // A later run that did not search.
    await entry('carry-2', '2026-10-09T07:05:00.000Z', {});
    const found = await unwrittenFindings(service, lead, 'carry-3');
    expect(found.researchedAt).toBe('2026-10-09T07:00:30.000Z');
    expect(found.items.map((item) => item.field)).toEqual(['website']);
    // Written: nothing is carried any more.
    await database
      .query()
      .updateTable('crmHistory')
      .set({
        ai: JSON.stringify({
          kind: 'evaluation',
          researchedAt: '2026-10-09T07:00:30.000Z',
          enrichedAt: '2026-10-09T07:01:00.000Z',
          result: { enrich: [] },
        }),
      })
      .where('id', '=', 'carry-1')
      .execute();
    expect((await unwrittenFindings(service, lead, 'carry-3')).items).toEqual(
      [],
    );
  });
});
