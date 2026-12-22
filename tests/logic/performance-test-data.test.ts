// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { expect, vi } from 'vitest';
import {
  DEFAULT_ADMIN_CREDENTIALS,
  signIn,
} from '@nocobase/app-plugin-authentication/testing';
import { crmToken } from '../../server/providers/crm/index.js';
import { definitions, entities } from '../../server/providers/crm/schema.js';
import { objectNames } from '../../server/routes/schemas/records.js';
import { seedPerformanceData } from '../../server/test-data/perf/seed.js';
import { createStandaloneAppTest } from '../helpers/standalone-app.js';

// Only replace the sizes, before the startup provider loads the generators.
// Keep all four approval states and cross the 250-row insert boundary.
const full = vi.hoisted(() => process.env.PERFORMANCE_TEST_FULL === '1');
vi.mock(import('../../server/test-data/perf/volumes.js'), async (original) => {
  return full
    ? original()
    : {
        volumes: {
          companies: 32,
          contacts: 96,
          leads: 160,
          opportunities: 96,
          tasks: 320,
          approvals: 16,
        },
        threads: 32,
        chats: 16,
      };
});

const origin = 'http://127.0.0.1:13999';
const password = randomUUID();
const test = createStandaloneAppTest({
  persistent: true,
  config: {
    app: {
      publicOrigin: origin,
      testData: 'perf',
      testDataIsolated: true,
      testDataPassword: password,
    },
    auth: {
      secret: randomUUID(),
      trustedOrigins: [origin, 'http://localhost'],
    },
    users: { initialAdmin: DEFAULT_ADMIN_CREDENTIALS },
  },
});

type Output = Awaited<ReturnType<typeof seedPerformanceData>>;

test(
  'seeds a linked performance baseline with usable routes and verifies it on repeat startup',
  { timeout: 120_000 },
  async ({ app, testApp }) => {
    const baseline = await vi.importActual<
      typeof import('../../server/test-data/perf/volumes.js')
    >('../../server/test-data/perf/volumes.js');
    expect(baseline.volumes).toEqual({
      companies: 2000,
      contacts: 6000,
      leads: 10000,
      opportunities: 6000,
      tasks: 20000,
      approvals: 400,
    });
    expect(baseline.threads).toBe(2000);
    expect(baseline.chats).toBe(1000);
    const read = (name: string) =>
      readFile(app.paths.storage('performance/' + name + '.json'), 'utf8');
    const raw = await read('manifest');
    const manifest = JSON.parse(raw) as Output['manifest'];
    const { params, routeBindings, missing } = JSON.parse(
      await read('params'),
    ) as Output['parameters'];
    expect(raw.includes(password)).toBe(false);
    expect(manifest.seed).toBe(1367);
    expect(manifest.tableCounts).toMatchObject(
      full
        ? {
            crmCompanies: 2000,
            crmContacts: 6000,
            crmLeads: 10000,
            crmOpportunities: 6000,
            crmTasks: 20000,
            crmApprovals: 400,
            crmHistory: 88800,
            mailMessages: 10000,
            crmWaMessages: 10000,
            agConversations: 1000,
            apikey: 2,
          }
        : {
            crmCompanies: 32,
            crmContacts: 96,
            crmLeads: 160,
            crmOpportunities: 96,
            crmTasks: 320,
            crmApprovals: 16,
            crmHistory: 1440,
            mailMessages: 160,
            crmWaMessages: 160,
            agConversations: 16,
            apikey: 2,
          },
    );
    for (const [table, rows] of Object.entries(manifest.entities))
      expect(rows.length).toBe(manifest.counts[table]);
    expect(manifest.entities.apikey.some((row) => 'key' in row)).toBe(false);
    expect(missing.token).toBeTruthy();
    const admin = manifest.identities.find((p) => p.role === 'root')!;
    const session = await signIn(testApp, { ...admin.signIn, password });
    expect(session.user.id).toBe(admin.id);
    const get = async (path: string) => {
      const response = await session.fetch('/' + path);
      expect(response.status).toBe(200);
      return ((await response.json()) as { data: unknown }).data;
    };
    for (const entity of entities) {
      const recordId = params[objectNames[entity].param];
      expect(manifest.entities[definitions[entity].table][0].id).toBe(recordId);
      const route = 'crm:crm-record-' + entity;
      expect(routeBindings[route].id).toBe(recordId);
      expect(routeBindings[route + '-tab']).toEqual({
        id: recordId,
        tab: 'history',
      });
      expect(await get(entity + '/' + recordId)).toMatchObject({
        record: { id: recordId },
        // Related tasks and correspondence can also appear on the timeline.
        history: expect.arrayContaining([
          expect.objectContaining({ entity, recordId, action: 'comment' }),
        ]),
      });
    }
    expect(manifest.entities.crmOpportunities[0]).toMatchObject({
      companyId: params.companyId,
      contacts: [{ contactId: params.contactId }],
    });
    expect(manifest.entities.crmTasks[0]).toMatchObject({
      opportunityId: params.opportunityId,
      companyId: params.companyId,
    });
    expect(manifest.entities.crmApprovals[0]).toMatchObject({
      opportunityId: params.opportunityId,
      status: 'pending',
    });
    const chat =
      routeBindings['crm:crm-agent-chat-conversation'].conversationId;
    for (const [path, id] of [
      ['users', params.userId],
      ['agents/skills', params.skillId],
      ['agents/conversations', chat],
      ['whatsapp/conversations', params.conversationId],
      ['apiKeys', params.keyId],
      ['mail/accounts/' + params.accountId + '/messages', params.messageId],
    ])
      expect(await get(path + '/' + id)).toMatchObject({ id });
    expect(await get('systemApiKeys/' + params.identityId)).toMatchObject({
      identityId: params.identityId,
    });
    expect(
      await get('authorization/permissionSets/' + params.roleKey),
    ).toMatchObject({ key: params.roleKey });
    expect(await get('authorization/defaultAccess')).toMatchObject([
      { key: params.defaultAccessKey },
    ]);
    expect(
      routeBindings[
        '@nocobase/app-plugin-authorization:settingsDefaultAccessEdit'
      ].key,
    ).toBe(params.defaultAccessKey);
    expect(await get('whatsapp/numbers')).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: params.numberId }),
      ]),
    );
    expect(await get('contacts/' + params.contactId + '/mail')).toHaveLength(5);
    const query = app.container.resolve(crmToken).database.query();
    expect(
      await query
        .selectFrom('apikey')
        .select('id')
        .where('enabled', '=', true)
        .execute(),
    ).toEqual([]);
    const second = await seedPerformanceData(app, password);
    expect(second.reused).toBe(true);
    expect(JSON.stringify(second.manifest) === raw.trim()).toBe(true);
    expect(second.parameters.params).toEqual(params);

    // The marker never authorizes unrelated rows or silently repairs links.
    await query
      .updateTable('crmContacts')
      .set({ companyId: manifest.entities.crmCompanies[1].id })
      .where('id', '=', params.contactId)
      .execute();
    await expect(seedPerformanceData(app, password)).rejects.toThrow(
      /relationship in crmContacts/,
    );
  },
);
