import { randomUUID } from 'node:crypto';
import { toText } from '../../../server/providers/crm/schema.js';
import { CompanySignals } from '../../../server/providers/crm/company-signals.js';
import { describe, expect, it } from 'vitest';
import { type Row } from '@nocobase/db';
import { ServiceContainer } from '@nocobase/service-provider';
import { entityGrant } from '../../../server/providers/crm/resources.js';
import { fakeModel } from '../../setup/model-fake.js';
import {
  actor,
  authorization,
  database,
  request,
  sentAbout,
  service,
  signals,
  web,
  webSearcher,
  startCrmServer,
} from '../../helpers/crm-server.js';

startCrmServer();

describe('CRM API security and domain rules', () => {
  // Who may approve is the approvals lifecycle's approver rule, which an
  // administrator sets (Settings → Approval process): versioned by the
  // runtime's parameter store, read live, and resolved into the users
  // offered as approvers, each active and holding the approve capability.
  // Company signals (company-signals.ts): a company's news found on the
  // web, kept with the search's own pages, put on its timeline and told to
  // the people selling to it; read by who reads the company, decided by who
  // edits it.
  it("lists a company's signals a page at a time, those dismissed last, and reaches one asked for", async () => {
    const company = await service.save(actor('rep'), 'companies', {
      name: 'Paged Signals Co',
    });
    const companyId = toText(company.id);
    const now = Date.now();
    // Five, one a day back from today, the newest dismissed; the oldest
    // found nine days ago, no longer new.
    const ids: string[] = [];
    for (let i = 0; i < 5; i++) {
      const id = randomUUID();
      ids.push(id);
      const at = new Date(now - i * 86_400_000).toISOString();
      await database
        .query()
        .insertInto('crmSignals')
        .values({
          id,
          companyId,
          type: 'business',
          title: `Event ${String(i)}`,
          summary: '',
          occurredOn: at.slice(0, 10),
          sources: JSON.stringify([]),
          eventKey: `paged:${String(i)}`,
          status: i === 0 ? 'dismissed' : 'new',
          runId: null,
          decidedById: null,
          decidedAt: null,
          createdAt:
            i === 4 ? new Date(now - 9 * 86_400_000).toISOString() : at,
          updatedAt: at,
        })
        .execute();
    }
    const first = await signals.of(actor('rep'), companyId, { pageSize: 2 });
    expect(first).toMatchObject({ total: 5, open: 4, fresh: 3, page: 1 });
    // Those not dismissed first, the newest events first.
    expect(first.signals.map((s) => s.title)).toEqual(['Event 1', 'Event 2']);
    const third = await signals.of(actor('rep'), companyId, {
      page: 3,
      pageSize: 2,
    });
    expect(third.signals.map((s) => s.title)).toEqual(['Event 0']);
    // Opened at one further down: the first page reaches it.
    const reaching = await signals.of(actor('rep'), companyId, {
      pageSize: 2,
      until: ids[4],
    });
    expect(reaching.pageSize).toBe(4);
    expect(reaching.signals.at(-1)?.title).toBe('Event 4');
    expect(
      (
        await request(
          `/companies/${companyId}/signals?pageSize=2&page=2`,
          'rep',
        )
      ).status,
    ).toBe(200);
    expect(
      (await request(`/companies/${companyId}/signals?pageSize=500`, 'rep'))
        .status,
    ).toBe(400);
  });
  it("finds a company's signals on the web, keeping only what its search pages back, once", async ({
    onTestFinished,
  }) => {
    const company = await service.save(actor('rep'), 'companies', {
      name: 'Signal Co',
      website: 'https://signal.example.cn',
    });
    const companyId = toText(company.id);
    const day = (ago: number) =>
      new Date(Date.now() - ago * 86_400_000).toISOString().slice(0, 10);
    const pages = [
      {
        index: 1,
        title: 'Signal Co raises B',
        url: 'https://n.example.cn/b',
        site: 'News',
      },
      {
        index: 2,
        title: 'Signal Co new CTO',
        url: 'https://n.example.cn/cto',
        site: 'News',
      },
    ];
    const events = [
      {
        type: 'funding',
        title: 'Signal Co raised a Series B.',
        summary: 'Led by Example.',
        date: day(3),
        refs: [1],
      },
      // No page behind it: dropped.
      { type: 'hiring', title: 'Hiring 50 people.', date: day(2), refs: [] },
    ];
    // Without a deal or the switch, it is not in the daily check.
    let view = await signals.of(actor('rep'), companyId);
    expect(view).toMatchObject({
      available: true,
      watched: false,
      inDailyCheck: false,
      signals: [],
    });
    expect(
      (await signals.due(new Date(), 100)).map((r) => toText(r.id)),
    ).not.toContain(companyId);
    view = await signals.watch(actor('rep'), companyId, true);
    expect(view).toMatchObject({ watched: true, inDailyCheck: true });
    expect(
      (await signals.due(new Date(), 100)).map((r) => toText(r.id)),
    ).toContain(companyId);

    // Checked now: the answer came back as prose, so it is reshaped without
    // searching, its refs still naming the first answer's pages.
    web.calls = [];
    web.works = [];
    web.answers.push(
      { text: 'Signal Co raised a Series B [ref_1].', pages },
      { text: JSON.stringify({ events }), pages: [] },
    );
    const { found } = await signals.checkNow(actor('rep'), companyId);
    expect(web.calls).toEqual([{ search: true }, { search: false }]);
    // With the Company signals agent's model.
    expect(web.works).toEqual(['signals']);
    expect(found.map((f) => [f.type, f.sources.map((p) => p.url)])).toEqual([
      ['funding', ['https://n.example.cn/b']],
    ]);
    await expect(
      signals.of(actor('outsider'), companyId),
    ).rejects.toMatchObject({
      code: 'forbidden',
      status: 403,
    });
    view = await signals.of(actor('rep'), companyId);
    expect(view.checkedAt).toBeTruthy();
    expect(view.signals.map((s) => s.status)).toEqual(['new']);
    // A line on the company's timeline, from the AI.
    const line = await database
      .query()
      .selectFrom('crmHistory')
      .selectAll()
      .where('recordId', '=', companyId)
      .where('action', '=', 'signal')
      .executeTakeFirstOrThrow();
    expect(toText(line.source)).toBe('ai');
    // Read back whole on the timeline: what was found and where, which are
    // not the company's fields.
    const feed = await service.historyOf(actor('rep'), 'companies', companyId);
    expect(
      feed.data.find((entry) => entry.action === 'signal')?.changes,
    ).toMatchObject({
      type: 'funding',
      title: 'Signal Co raised a Series B.',
      source: { url: 'https://n.example.cn/b' },
    });
    // Checked daily now, so not due again within the week.
    expect(
      (await signals.due(new Date(), 100)).map((r) => toText(r.id)),
    ).not.toContain(companyId);

    // Found again, worded the same: not kept twice; the known one is named
    // to the search.
    web.calls = [];
    web.answers.push({ text: JSON.stringify({ events }), pages });
    expect((await signals.checkNow(actor('rep'), companyId)).found).toEqual([]);
    expect(web.calls).toEqual([{ search: true }]);

    const signalId = view.signals[0]!.id;
    const dismiss = (user?: string) =>
      request(`/signals/${signalId}`, user, 'PATCH', { status: 'dismissed' });
    expect((await dismiss()).status).toBe(401);
    // Another rep can read the company but may edit only their own.
    expect(await signals.of(actor('other'), companyId)).toMatchObject({
      canEdit: false,
      signals: [{ id: signalId }],
    });
    expect((await dismiss('other')).status).toBe(404);

    // A reader without any company edit grant is denied before row filtering.
    const sets = authorization.permissionSets;
    const reader = await sets.create({
      key: 'signal-reader',
      grants: [entityGrant('companies', { view: { records: 'allRecords' } })],
    });
    const assignment = await sets.assign({
      permissionSet: reader.key,
      subject: { type: 'user', id: 'restricted' },
    });
    onTestFinished(async () => {
      await sets.revoke(assignment.id);
      await sets.delete(reader.key);
    });
    expect(await signals.of(actor('restricted'), companyId)).toMatchObject({
      canEdit: false,
      signals: [{ id: signalId }],
    });
    expect((await dismiss('restricted')).status).toBe(403);
    expect(
      (await signals.of(actor('rep'), companyId)).signals[0],
    ).toMatchObject({
      id: signalId,
      status: 'new',
      decidedById: null,
    });
    expect((await dismiss('rep')).status).toBe(200);
    expect((await signals.of(actor('rep'), companyId)).signals[0]!.status).toBe(
      'dismissed',
    );
    // Dismissing is the one decision, which can be undone; marking one
    // seen is no longer offered.
    expect(
      (
        await request(`/signals/${signalId}`, 'rep', 'PATCH', {
          status: 'seen',
        })
      ).status,
    ).toBe(400);
    expect(
      (await request(`/signals/${signalId}`, 'rep', 'PATCH', { status: 'new' }))
        .status,
    ).toBe(200);
    expect(
      (await signals.of(actor('rep'), companyId)).signals[0],
    ).toMatchObject({ status: 'new', decidedById: null });
    expect((await dismiss('rep')).status).toBe(200);
    expect((await request(`/companies/${companyId}/signals`)).status).toBe(401);
    expect(
      (await request(`/companies/${companyId}/signals`, 'rep')).status,
    ).toBe(200);

    // Without a searching service, checking is refused and the daily pass
    // does nothing.
    web.on = false;
    try {
      expect(
        (await request(`/companies/${companyId}/signals/check`, 'rep', 'POST'))
          .status,
      ).toBe(400);
      expect(await signals.scan()).toMatchObject({
        available: false,
        checked: 0,
      });
    } finally {
      web.on = true;
    }
  });
  it('keeps an unreadable signal check due until a readable empty result starts the week', async () => {
    const rep = actor('rep');
    const company = await service.save(rep, 'companies', { name: 'Retry Co' });
    const id = toText(company.id);
    await signals.watch(rep, id, true);
    const day = 86_400_000;
    const previous = new Date(Date.now() - 8 * day).toISOString();
    await database
      .query()
      .updateTable('crmCompanies')
      .set({ signalsCheckedAt: previous })
      .where('id', '=', id)
      .execute();
    const due = async (now: Date) =>
      (await signals.due(now, 1000)).some((row) => toText(row.id) === id);
    const checks = () =>
      database
        .query()
        .selectFrom('crmSignalChecks')
        .select(['status', 'error'])
        .where('companyId', '=', id)
        .orderBy('createdAt')
        .execute();
    web.calls = [];
    web.answers.push(
      { text: 'A report in prose.', pages: [] },
      { text: 'Still unreadable.', pages: [] },
    );
    await expect(signals.checkNow(rep, id)).rejects.toMatchObject({
      code: 'signalsFailed',
      status: 503,
    });
    expect(web.calls).toEqual([{ search: true }, { search: false }]);
    expect(await checks()).toEqual([
      { status: 'failed', error: expect.stringMatching(/unreadable/i) },
    ]);
    expect((await signals.of(rep, id)).checkedAt).toBe(previous);
    expect(await due(new Date())).toBe(true);

    web.answers.push({ text: '{"events":[]}', pages: [] });
    expect((await signals.checkNow(rep, id)).found).toEqual([]);
    expect(await checks()).toMatchObject([
      { status: 'failed' },
      { status: 'nothing' },
    ]);
    const checkedAt = Date.parse((await signals.of(rep, id)).checkedAt!);
    expect(await due(new Date(checkedAt + 7 * day - 1))).toBe(false);
    expect(await due(new Date(checkedAt + 7 * day + 1))).toBe(true);
  });
  it("tells a company's signal to its owner and its open deals' owners", async () => {
    const company = await service.save(actor('manager'), 'companies', {
      name: 'Told Co',
    });
    const companyId = toText(company.id);
    await service
      .save(actor('rep'), 'opportunities', {
        name: 'Told deal',
        companyId,
      })
      .catch(async () =>
        service.save(actor('manager'), 'opportunities', {
          name: 'Told deal',
          companyId,
          ownerId: 'rep',
        }),
      );
    const day = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
    web.answers.push({
      text: JSON.stringify({
        events: [
          {
            type: 'leadership',
            title: 'Told Co named a CIO.',
            date: day,
            refs: [1],
          },
        ],
      }),
      pages: [
        {
          index: 1,
          title: 'CIO',
          url: 'https://n.example.cn/cio',
          site: 'News',
        },
      ],
    });
    // In the daily check by its open deal.
    const due = await signals.due(new Date(), 1000);
    expect(due.map((r) => toText(r.id))).toContain(companyId);
    await signals.checkNow(actor('manager'), companyId);
    const told = sentAbout(companyId);
    expect(told.map(([event]) => event)).toEqual(told.map(() => 'signal'));
    expect(new Set(told.map(([, recipient]) => recipient))).toEqual(
      new Set(['manager', 'rep']),
    );
  });
  // A check starts no deal follow-up of its own: the deals' daily pass takes
  // the news (deal-signals.ts). Each check is logged and listed on the Auto
  // follow-up page's Company signals tab.
  it('looks a new company up on the web for its form, saving nothing', async () => {
    const existing = await service.save(actor('rep'), 'companies', {
      name: 'Profile Co',
    });
    const before = (
      await service.list(actor('admin'), 'companies', { pageSize: 1 })
    ).total;
    web.calls = [];
    web.works = [];
    web.answers.push({
      text: JSON.stringify({
        name: 'Profile Co Ltd',
        website: 'https://profile.example.cn',
        linkedin: 'not a link',
        industry: 'technology',
        employees: '201-500',
        annualRevenue: 50000000,
        currency: 'CNY',
        country: 'CN',
        state: '浙江省',
        city: '杭州',
        description: 'Makes office software for hotel chains.',
        uncertain: ['employees', 'bogus'],
        sources: [2],
      }),
      pages: [
        {
          index: 1,
          title: 'Unrelated',
          url: 'https://n.example.cn/x',
          site: 'News',
        },
        {
          index: 2,
          title: 'About Profile Co',
          url: 'https://profile.example.cn/about',
          site: 'Profile',
        },
      ],
    });
    const response = await request('/companies/capture', 'rep', 'POST', {
      name: 'Profile Co',
      note: 'In Hangzhou',
    });
    expect(response.status).toBe(200);
    const { data } = (await response.json()) as { data: Row };
    expect(web.calls).toEqual([{ search: true }]);
    // Searched with the Form capture agent's own model.
    expect(web.works).toEqual(['capture']);
    // Each value of its field's kind; what is not, left out.
    expect(data.input).toEqual({
      name: 'Profile Co Ltd',
      website: 'https://profile.example.cn',
      industry: 'technology',
      employees: '201-500',
      annualRevenue: 50000000,
      currency: 'CNY',
      country: 'CN',
      state: 'CN-33',
      city: '杭州',
      description: 'Makes office software for hotel chains.',
    });
    expect(data.uncertain).toEqual(['employees']);
    expect((data.sources as Row[]).map((p) => p.url)).toEqual([
      'https://profile.example.cn/about',
    ]);
    expect(data.duplicates).toContainEqual({
      id: existing.id,
      name: 'Profile Co',
    });
    // Nothing saved.
    expect(
      (await service.list(actor('admin'), 'companies', { pageSize: 1 })).total,
    ).toBe(before);
    expect(
      (await request('/companies/capture', undefined, 'POST', { name: 'X' }))
        .status,
    ).toBe(401);
    expect(
      (await request('/companies/capture', 'outsider', 'POST', { name: 'X' }))
        .status,
    ).toBe(403);
    // Without a model to search with, it says so.
    web.on = false;
    try {
      await expect(
        signals.profile(actor('rep'), { name: 'Profile Co' }),
      ).rejects.toMatchObject({ code: 'signalsUnavailable' });
    } finally {
      web.on = true;
    }
  });
  it('reads what the search found into the company form by the form-capture skill, in the language asked for', async () => {
    // The same search, and a model to read its findings with.
    const readerContainer = new ServiceContainer();
    const { calls, prompts } = fakeModel(readerContainer, {
      values: {
        name: '资料科技有限公司',
        website: 'https://profile.example.cn',
        industry: 'technology',
        employees: '201-500',
        annualRevenue: 50000000,
        currency: 'CNY',
        country: 'CN',
        state: '浙江省',
        city: '杭州',
        address: '中国浙江省杭州市西湖区文三路 1 号',
        description: '为连锁酒店做办公软件。',
      },
      uncertain: ['employees', 'bogus'],
      sources: [2],
      said: null,
    });
    const reading = new CompanySignals(service, () => webSearcher(), {
      container: readerContainer,
    });
    const findings = {
      text: 'Profile Co Ltd makes office software for hotel chains [ref_2].',
      pages: [
        {
          index: 1,
          title: 'Unrelated',
          url: 'https://n.example.cn/x',
          site: 'News',
        },
        {
          index: 2,
          title: 'About Profile Co',
          url: 'https://profile.example.cn/about',
          site: 'Profile',
        },
      ],
    };
    web.answers.push(findings);
    const profile = await reading.profile(actor('rep'), {
      name: '资料科技',
      labels: { name: '名称', description: '介绍' },
    });
    // The form's values in Chinese, checked as the form's.
    expect(profile.input).toMatchObject({
      name: '资料科技有限公司',
      state: 'CN-33',
      city: '杭州',
      address: '西湖区文三路 1 号',
      annualRevenue: 50000000,
      description: '为连锁酒店做办公软件。',
    });
    expect(profile.uncertain).toEqual(['employees']);
    expect(profile.sources.map((page) => page.url)).toEqual([
      'https://profile.example.cn/about',
    ]);
    // By the skill, with the form's fields, their labels and the findings.
    expect(calls[0].system).toContain('# Method');
    expect(prompts[0]).toContain(
      'Write every text value in Simplified Chinese',
    );
    expect(prompts[0]).toContain('"label":"名称"');
    expect(prompts[0]).toContain('[ref_2]');
    expect(prompts[0]).toContain('"ref":2');

    // A reading that cannot be read: the search's own answer stands.
    const unread = new ServiceContainer();
    fakeModel(unread, { asText: 'no JSON here' });
    const fallback = new CompanySignals(service, () => webSearcher(), {
      container: unread,
    });
    web.answers.push({
      text: JSON.stringify({ name: 'Fallback Co', uncertain: [], sources: [] }),
      pages: [],
    });
    expect(
      (await fallback.profile(actor('rep'), { name: 'Fallback Co' })).input,
    ).toEqual({ name: 'Fallback Co' });
  });
  it('logs each check and lists them, leaving the deals to their daily pass', async () => {
    const company = await service.save(actor('rep'), 'companies', {
      name: 'Acting Co',
    });
    const companyId = toText(company.id);
    await service.save(actor('rep'), 'opportunities', {
      name: 'Acting deal',
      companyId,
    });
    const day = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
    const answer = (type: string, title: string) => ({
      text: JSON.stringify({
        events: [{ type, title, date: day, refs: [1] }],
      }),
      pages: [
        { index: 1, title, url: `https://n.example.cn/${type}`, site: 'News' },
      ],
    });
    // The Auto follow-up page's figures before these checks, so the ones
    // they add are counted exactly.
    const weekOf = async () =>
      (
        (await (await request('/aiAgents/signals', 'rep')).json()).data as {
          week: Record<string, number>;
        }
      ).week;
    const weekBefore = await weekOf();
    web.answers.push(answer('hiring', 'Acting Co hires 200.'));
    await signals.checkNow(actor('rep'), companyId);
    web.answers.push(answer('leadership', 'Acting Co names a CIO.'));
    await signals.checkNow(actor('rep'), companyId);
    web.answers.push(answer('funding', 'Acting Co raises a Series C.'));
    await signals.checkNow(actor('rep'), companyId);
    // An empty answer reshaped into a readable list with no events.
    web.answers.push({ text: '', pages: [] }, { text: '[]', pages: [] });
    web.calls = [];
    await signals.checkNow(actor('rep'), companyId);
    const checks = await database
      .query()
      .selectFrom('crmSignalChecks')
      .select(['trigger', 'actorId', 'status', 'found', 'followUps'])
      .where('companyId', '=', companyId)
      .orderBy('createdAt')
      .execute();
    expect(
      checks.map((c) => [c.status, Number(c.found), Number(c.followUps)]),
    ).toEqual([
      ['found', 1, 0],
      ['found', 1, 0],
      ['found', 1, 0],
      ['nothing', 0, 0],
    ]);
    expect(
      checks.every((c) => c.trigger === 'asked' && c.actorId === 'rep'),
    ).toBe(true);
    // No follow-up was asked for the deal.
    expect(
      await database
        .query()
        .selectFrom('crmHistory')
        .select('id')
        .where('entity', '=', 'opportunities')
        .where('action', '=', 'ai')
        .where('createdAt', '>=', new Date(Date.now() - 60_000).toISOString())
        .execute()
        .then((rows) => rows.length),
    ).toBe(0);

    // The Auto follow-up page's tab: the checks on the companies the reader
    // reads, the signals found, dismissed and worth acting on as its
    // outcomes.
    const overview = (
      await (await request('/aiAgents/signals?status=found', 'rep')).json()
    ).data as {
      triggers: string[];
      week: Record<string, number>;
      runs: { recordId: string; status: string; summary: string | null }[];
    };
    expect(overview.triggers).toEqual(['daily']);
    expect((await weekOf()).runs).toBe(weekBefore.runs + 4);
    expect((await weekOf()).accepted).toBe(weekBefore.accepted + 3);
    // Hiring is only told: two of the three are worth acting on.
    expect((await weekOf()).pending).toBe(weekBefore.pending + 2);
    const mine = overview.runs.filter((r) => r.recordId === companyId);
    expect(mine.map((r) => r.status)).toEqual(['found', 'found', 'found']);
    expect(mine[0]!.summary).toBe('Acting Co raises a Series C.');
    expect((await request('/aiAgents/signals')).status).toBe(401);

    // Switched off by an administrator: the daily pass does nothing.
    expect(
      (
        await request('/aiAgents/signals/switches', 'rep', 'PUT', {
          enabled: false,
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await request('/aiAgents/signals/switches', 'admin', 'PUT', {
          enabled: false,
        })
      ).status,
    ).toBe(200);
    expect(await signals.scan()).toMatchObject({ available: true, checked: 0 });
    await request('/aiAgents/signals/switches', 'admin', 'PUT', {
      enabled: true,
    });

    // Out of its time budget, the pass starts no further company: those
    // left keep their last check's time, so tomorrow's pass takes them
    // first.
    await signals.watch(actor('rep'), companyId, true);
    await database
      .query()
      .updateTable('crmCompanies')
      .set({ signalsCheckedAt: null })
      .where('id', '=', companyId)
      .execute();
    let tick = 0;
    const late = await signals.scan(new Date(), 100, 1000, () => {
      tick += 5000;
      return tick;
    });
    expect(late).toMatchObject({ checked: 0, stopped: true });
    expect(
      (await signals.due(new Date(), 1000)).map((r) => toText(r.id)),
    ).toContain(companyId);
  });
});
