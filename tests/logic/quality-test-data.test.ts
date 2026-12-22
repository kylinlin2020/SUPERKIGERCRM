// @vitest-environment node
import { randomBytes, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { expect, it } from 'vitest';
import {
  DEFAULT_ADMIN_CREDENTIALS,
  signIn,
} from '@nocobase/app-plugin-authentication/testing';
import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import { crmActor } from '../../server/providers/crm/authorization.js';
import { crmToken } from '../../server/providers/crm/index.js';
import {
  definitions,
  stages,
  type Entity,
} from '../../server/providers/crm/schema.js';
import { objectNames } from '../../server/routes/schemas/records.js';
import { aiWorkers } from '../../server/routes/context.js';
import { QUALITY_ENTITIES } from '../../server/test-data/quality/identities.js';
import {
  qualityValues,
  seedQualityData,
  type QualityManifest,
} from '../../server/test-data/quality/seed.js';
import { createStandaloneAppTest } from '../helpers/standalone-app.js';

function relatedWrite(
  entry: QualityManifest['protected'][number],
  action: string | null,
) {
  const { entity, id, markers, readBack } = entry;
  switch (entity) {
    case 'agConversations':
      return { method: 'PATCH', path: readBack, body: { title: markers[0] } };
    case 'notificationInAppItems':
      return { method: 'POST', path: `${readBack}/${id}/markRead`, body: {} };
    case 'crmHistory':
      if (action === 'comment')
        return {
          method: 'PATCH',
          path: '/api/comments/' + id,
          body: { text: markers[0] + ' edited' },
        };
      break;
    case 'crmSignals':
      return {
        method: 'PATCH',
        path: '/api/signals/' + id,
        body: { status: 'dismissed' },
      };
  }
  return undefined;
}

const origin = 'http://127.0.0.1:13999';
const password = randomUUID();
const test = createStandaloneAppTest({
  // Keep the intercepted AI job dispatch and changed records local to one test.
  scope: 'test',
  persistent: true,
  config: {
    // Exercise authorized configuration previews against the isolated store.
    config: { store: { type: 'database' } },
    app: {
      publicOrigin: origin,
      testData: 'quality',
      testDataPassword: password,
    },
    auth: { trustedOrigins: [origin, 'http://localhost'] },
    // Reach the number eligibility check instead of failing on missing encryption keys.
    secrets: { keys: [{ version: 1, key: randomBytes(32).toString('hex') }] },
    users: { initialAdmin: DEFAULT_ADMIN_CREDENTIALS },
  },
});

type Call = (
  key: string,
  method: string,
  path: string,
  body?: Record<string, unknown>,
) => Promise<Response>;

async function checkDemoNumber(manifest: QualityManifest, call: Call) {
  const { numberId } = manifest.bindings.values;
  expect(
    manifest.protected.find(
      (p) => p.entity === 'crmWaNumbers' && p.id === numberId,
    ),
  ).toMatchObject({ write: [] });
  const numberPath = '/api/whatsapp/numbers/{numberId}';
  for (const operation of [
    `PUT ${numberPath}`,
    `DELETE ${numberPath}`,
    `POST ${numberPath}/check`,
  ]) {
    expect(
      manifest.conditions.find((c) => c.on.includes(operation)),
    ).toMatchObject({
      reason: expect.stringMatching(/demo.*Meta/),
      errors: [{ status: 404 }],
    });
    const [method, pattern] = operation.split(' ');
    const path = pattern.replace('{numberId}', numberId);
    const body = method === 'PUT' ? { wabaId: 'quality' } : undefined;
    expect((await call('administrator', method, path, body)).status).toBe(404);
    expect((await call('representative', method, path, body)).status).toBe(403);
  }
}

async function checkAiWrites(
  app: Parameters<typeof aiWorkers>[0],
  manifest: QualityManifest,
  call: Call,
) {
  const crm = app.container.resolve(crmToken);
  const keys = manifest.identities.map((i) => i.key);
  const mismatches: string[] = [];
  // Exercise the real API up to job dispatch. No model or worker runs.
  const workers = aiWorkers(app);
  const jobs: string[] = [];
  for (const worker of [
    workers.leads(),
    workers.opportunities(),
    workers.tasks(),
  ])
    worker!.useJobs(async ({ entryId }) => {
      jobs.push(entryId);
    });
  crm.aiCheck = async () => true;
  for (const table of ['crmLeads', 'crmOpportunities', 'crmTasks']) {
    const action = table === 'crmTasks' ? 'prepare' : 'evaluate';
    for (const row of manifest.entities[table]) {
      const entry = manifest.protected.find(
        (p) => p.id === row.id && p.on?.[0].endsWith('/' + action),
      )!;
      const path = `${entry.readBack}/${action}`;
      for (const key of keys) {
        const response = await call(key, 'POST', path, {});
        const result = await response.json();
        const label = `${key} ${path} ${row.kind}`;
        if (
          key === row.ownerKey &&
          ['won', 'lost', 'completed'].includes(String(row.kind))
        ) {
          expect(response.status).toBe(400);
          expect(result).toMatchObject({
            error: {
              reason:
                action === 'prepare' ? 'TASK_NOT_OPEN' : 'OPPORTUNITY_CLOSED',
            },
          });
        }
        if (response.ok) {
          expect(response.status).toBe(201);
          expect(result).toMatchObject({
            data: { id: jobs.pop(), recordId: row.id },
          });
        } else {
          expect([400, 403, 404]).toContain(response.status);
        }
        if (entry.write.includes(key) !== response.ok)
          mismatches.push(`${label}: HTTP ${response.status}`);
      }
    }
  }
  expect(jobs).toEqual([]);
  expect(mismatches).toEqual([]);
}

type ApiDocument = {
  paths: Record<string, Record<string, { 'x-cli'?: { action?: string } }>>;
};

// A delete must use the spare record and its delete permissions. Falling
// back to the normal binding or the base edit list changes the expected caller.
function deleteTargets(manifest: QualityManifest) {
  return QUALITY_ENTITIES.map((entity) => {
    const { param } = objectNames[entity];
    const path = `/api/${entity}/{${param}}`;
    const operation = `DELETE ${path}`;
    const rows = manifest.entities[definitions[entity].table];
    const spare = rows.find(
      (row) => row.ownerKey === 'representative' && row.kind === 'spare',
    );
    if (!spare?.id) throw new Error(`No spare record for ${operation}.`);
    expect(manifest.bindings.paths[operation]).toEqual({ [param]: spare.id });
    const overrides = manifest.protected
      .filter((entry) => entry.on?.includes(operation))
      .map((entry) => entry.id);
    expect(overrides.sort()).toEqual(rows.map((row) => row.id).sort());
    return { method: 'DELETE', path, targets: [spare.id] };
  });
}

const matches = (pattern: string, op: { path: string; key: string }) =>
  [op.key, op.path].some((key) =>
    pattern.endsWith('*')
      ? key.startsWith(pattern.slice(0, -1))
      : key === pattern,
  );

function checkManifestOperations(
  manifest: QualityManifest,
  document: ApiDocument,
) {
  const operations = Object.entries(document.paths).flatMap(([path, methods]) =>
    Object.entries(methods).map(([method, operation]) => ({
      path,
      key: method.toUpperCase() + ' ' + path,
      action: operation['x-cli']?.action,
    })),
  );
  for (const op of operations) {
    if (
      op.action &&
      !manifest.authentication.signedInActions.includes(op.action)
    )
      continue;
    expect(
      manifest.declarations.some(
        (d) =>
          (d.action || (d.access && d.reason)) &&
          d.on.some((pattern) => matches(pattern, op)),
      ),
    ).toBe(true);
  }
  // The scanner indexes markers by the base record, then applies matching overrides.
  const base = manifest.protected.filter((entry) => !entry.on);
  const ids = new Set(base.map((entry) => entry.id));
  expect(ids.size).toBe(base.length);
  for (const entry of manifest.protected) expect(ids.has(entry.id)).toBe(true);
  for (const { path } of deleteTargets(manifest))
    expect(document.paths[path]?.delete).toBeDefined();
  const patterns = new Set([
    ...Object.keys(manifest.bindings.paths),
    ...manifest.protected.flatMap((entry) => entry.on ?? []),
    ...manifest.declarations.flatMap((entry) => entry.on),
    ...manifest.conditions.flatMap((entry) => entry.on),
    ...manifest.disposableIdentities.map((entry) => entry.operation),
  ]);
  expect(
    [...patterns].filter(
      (pattern) => !operations.some((op) => matches(pattern, op)),
    ),
  ).toEqual([]);
}

test(
  'builds the quality dataset at startup, matching what the API enforces',
  { timeout: 300_000 },
  async ({ app, testApp }) => {
    const manifest = JSON.parse(
      await readFile(app.paths.storage('quality/manifest.json'), 'utf8'),
    ) as QualityManifest;
    const identity = (key: string) => {
      const found = manifest.identities.find((i) => i.key === key);
      if (!found) throw new Error(`No ${key} identity.`);
      return found;
    };
    expect(manifest.identities.map((i) => i.key)).toEqual([
      'administrator',
      'manager',
      'otherManager',
      'representative',
      'otherRepresentative',
      'member',
    ]);
    expect(identity('representative').grants).toEqual(
      expect.arrayContaining([
        'crm.leads/view',
        'crm.sales/sendWhatsApp',
        'page:mail.workspace/access',
        'page:crm-whatsapp/access',
        'crm.leads/edit.related',
        'crm.approvals/delete.related',
      ]),
    );
    expect(identity('representative').grants).not.toContain(
      'crm.sales/approve',
    );
    expect(identity('manager').grants).toEqual(
      expect.arrayContaining([
        'crm.leads/edit',
        'crm.leads/delete.related',
        'crm.sales/approve',
      ]),
    );
    expect(identity('member').grants).toEqual([
      'agents.agents/view',
      'crm.colleagues/view',
    ]);
    const admin = identity('administrator').grants;
    expect(admin).toEqual(
      expect.arrayContaining([
        'config.application/read',
        'config.application/update',
        'user/read',
        'agents.agents/view',
        'page:mail.workspace/access',
        'settings:mail.admin/manage',
        'mail:mail.management/view',
        'mail:mail.management/process',
        'settings:crm/manage',
        'user/manage',
      ]),
    );
    expect(new Set(admin).size).toBe(admin.length);
    expect(admin).not.toContain('agents.runs/self');
    // Four owners, a record of each kind apiece and a spare nothing refers to.
    for (const table of [
      'crmCompanies',
      'crmContacts',
      'crmLeads',
      'crmOpportunities',
      'crmTasks',
      'crmApprovals',
    ])
      expect(
        manifest.entities[table].filter((r) =>
          ['main', 'spare'].includes(String(r.kind)),
        ),
      ).toHaveLength(8);
    expect(manifest.counts).toMatchObject({
      crmLeads: 10,
      crmCompanies: 8,
      crmContacts: 8,
      crmOpportunities: 8 + stages.length,
      crmTasks: 10,
      crmApprovals: 13,
    });
    expect(
      new Set(manifest.entities.crmOpportunities.map((r) => r.stage)),
    ).toEqual(new Set(stages));
    expect(
      manifest.entities.crmLeads.find((r) => r.kind === 'converted'),
    ).toMatchObject({
      convertedCompanyId: manifest.bindings.values.companyId,
      convertedOpportunityId: manifest.bindings.values.opportunityId,
      convertedContactId: manifest.bindings.values.contactId,
    });
    expect(manifest.disposableIdentities).toHaveLength(8);
    const serialized = JSON.stringify(manifest);
    expect(serialized).not.toContain(password);
    const leadOf = (owner: string) =>
      manifest.protected.find(
        (p) =>
          p.entity === 'crmLeads' &&
          !p.on &&
          manifest.entities.crmLeads.some(
            (row) =>
              row.id === p.id && row.ownerKey === owner && row.kind === 'main',
          ),
      );
    expect(leadOf('representative')?.write).toEqual([
      'administrator',
      'manager',
      'otherManager',
      'representative',
    ]);
    // A company other records point at is deleted by nobody; its spare is.
    const deleters = (table: string, kind: string) =>
      manifest.protected.find(
        (p) =>
          p.entity === table &&
          p.on?.[0]?.startsWith('DELETE') &&
          manifest.entities[table].some(
            (row) =>
              row.id === p.id &&
              row.ownerKey === 'manager' &&
              row.kind === kind,
          ),
      )?.write;
    expect(deleters('crmCompanies', 'main')).toEqual([]);
    expect(deleters('crmCompanies', 'spare')).toEqual([
      'administrator',
      'manager',
    ]);

    // Every list agrees with what the API does, for every record and identity.
    const keys = manifest.identities.map((i) => i.key);
    const sessions = new Map(
      await Promise.all(
        keys.map(
          async (key) =>
            [
              key,
              await signIn(testApp, {
                email: identity(key).signIn.email,
                password,
              }),
            ] as const,
        ),
      ),
    );
    const call: Call = (key, method, path, body) =>
      sessions.get(key)!.fetch(path.replace(/^\/api/, ''), {
        method,
        headers: {
          'content-type': 'application/json',
          Origin: origin,
          'Idempotency-Key': `${Date.now()}.${randomUUID()}`,
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
    const crm = app.container.resolve(crmToken);
    const authz = app.container.resolve(authorizationToken);
    const query = crm.database.query();
    for (const [table, rows] of Object.entries(manifest.entities)) {
      let select = query.selectFrom(table).selectAll();
      if (
        [
          'agAgents',
          'agSkills',
          'agSkillVersions',
          'authorizationPermissionSets',
          'authorizationPermissionSetAssignments',
        ].includes(table)
      )
        select = select.where(
          'id',
          'in',
          rows.map((r) => r.id),
        );
      const persisted = await select.execute();
      expect(persisted.length).toEqual(manifest.counts[table]);
      for (const {
        kind: _kind,
        ownerKey: _ownerKey,
        participantId,
        contactId,
        ...fields
      } of rows) {
        const found = persisted.find((r) => r.id === fields.id);
        expect(found).toMatchObject(fields);
        if (participantId)
          expect(JSON.stringify(found?.internalParticipants)).toContain(
            participantId,
          );
        if (contactId)
          expect(
            JSON.stringify(
              table === 'crmOpportunities' ? found?.contacts : found?.contactId,
            ),
          ).toContain(contactId);
      }
    }
    const apiKeys = await query
      .selectFrom('apikey')
      .select(['key', 'enabled'])
      .execute();
    expect(apiKeys).toHaveLength(5);
    expect(
      apiKeys.every(
        (row) => !row.enabled && !serialized.includes(String(row.key)),
      ),
    ).toBe(true);
    const invitations = await query
      .selectFrom('userInvitations')
      .select('tokenHash')
      .execute();
    expect(invitations).toHaveLength(4);
    expect(
      invitations.every((row) => !serialized.includes(String(row.tokenHash))),
    ).toBe(true);
    const again = await seedQualityData(app, password);
    expect(again.reused).toBe(true);
    expect(again.manifest).toEqual(manifest);
    const deliveries = await query
      .selectFrom('notificationDeliveries')
      .select(['channelType', 'status', 'nextRunAt'])
      .execute();
    expect(deliveries.map((r) => r.status).sort()).toEqual([
      'accepted',
      'failed',
    ]);
    expect(
      deliveries.every((r) => r.channelType === 'in-app' && !r.nextRunAt),
    ).toBe(true);
    for (const table of [
      'mailOutbox',
      'mailSubmissions',
      'agRuns',
      'agRunRequests',
      'mailCredentials',
    ])
      expect(
        await query.selectFrom(table).selectAll().limit(1).execute(),
      ).toEqual([]);
    const document = (await (
      await call('administrator', 'GET', '/api/swagger')
    ).json()) as ApiDocument;
    checkManifestOperations(manifest, document);
    const mismatches: string[] = [];
    const agree = (what: string, allowed: boolean, ok: boolean) => {
      if (allowed !== ok)
        mismatches.push(`${what}: ${allowed ? 'refused' : 'allowed'}`);
    };
    // Check framework actions against actual routes, independently of how
    // the seed resolves grants. CRM routes have their own record checks below.
    for (const [path, methods] of Object.entries(document.paths)) {
      const action = methods.get?.['x-cli']?.action;
      if (!action || action.startsWith('crm.') || path.includes('{')) continue;
      for (const { key, grants } of manifest.identities) {
        const response = await call(key, 'GET', path);
        expect([200, 401, 403]).toContain(response.status);
        agree(`${key} GET ${path}`, grants.includes(action), response.ok);
      }
    }
    const expectedRevision = app.config.revisions?.().store;
    for (const { key, grants } of manifest.identities) {
      const preview = await call(key, 'PATCH', '/api/config', {
        expectedRevision,
        dryRun: true,
        changes: [{ op: 'set', path: 'logging.level', value: 'warn' }],
      });
      expect(preview.status).toBe(key === 'administrator' ? 200 : 403);
      agree(
        `${key} PATCH /api/config`,
        grants.includes('config.application/update'),
        preview.ok,
      );
      const colleagues = await call(key, 'GET', '/api/colleagues');
      expect(colleagues.ok).toBe(grants.includes('crm.leads/view'));
    }
    expect(app.config.revisions?.().store).toBe(expectedRevision);
    // The scanner recognizes IDs in paths and read queries. Check foreign
    // IDs in write bodies directly with a real, signed-in nonowner.
    for (const action of ['update', 'delete']) {
      const path = '/api/auth/api-key/' + action;
      const { keyId } = manifest.bindings.paths['POST ' + path];
      const payload =
        action === 'update' ? { keyId, name: 'Other key' } : { keyId };
      expect((await call('representative', 'POST', path, payload)).status).toBe(
        404,
      );
      expect(
        (
          await call(
            'member',
            'GET',
            '/api/auth/api-key/get?id=' + String(keyId),
          )
        ).status,
      ).toBe(200);
    }
    // No run exists. A colleague may read the lead suggestion, but only
    // the person doing the task may see its private preparation.
    const show = (key: string, id: string) =>
      call(key, 'POST', `/api/decisions/${id}/show`);
    const leadEntry = manifest.bindings.values.entryId;
    const taskEntry = String(
      manifest.bindings.paths['POST /api/decisions/{entryId}/show'].entryId,
    );
    expect((await show('member', leadEntry)).status).toBe(403);
    expect((await show('member', taskEntry)).status).toBe(403);
    expect((await show('otherRepresentative', taskEntry)).status).toBe(404);
    for (const response of [
      await show('representative', taskEntry),
      await show('otherRepresentative', leadEntry),
    ]) {
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ data: { shown: false } });
    }
    // Both sales roles see all approvals, but only the named approver
    // sees the AI review. Compare actual IDs rather than just HTTP status.
    const approvals = manifest.entities.crmApprovals;
    const reviewed =
      manifest.bindings.paths['/api/approvals/{approvalId}/approve'].approvalId;
    const review = manifest.protected.find(
      (entry) =>
        entry.entity === 'crmHistory' &&
        entry.readBack === `/api/approvals/${String(reviewed)}/history`,
    )!;
    for (const key of keys) {
      const list = await call(key, 'GET', '/api/approvals?pageSize=50');
      const latest = await call(
        key,
        'GET',
        `/api/approvals/${String(reviewed)}/reviews/latest`,
      );
      const card = await show(key, review.id);
      if (key === 'member') {
        expect([list.status, latest.status, card.status]).toEqual([
          403, 403, 403,
        ]);
        continue;
      }
      expect(list.status).toBe(200);
      const body = (await list.json()) as { data: { id: string }[] };
      expect(body.data.map((row) => row.id).sort()).toEqual(
        approvals.map((row) => row.id).sort(),
      );
      expect(latest.status).toBe(200);
      expect((await latest.text()).includes(review.markers[0])).toBe(
        key === 'manager',
      );
      expect(card.status).toBe(key === 'manager' ? 200 : 404);
    }
    // Linking changes the current contact and the destination lead.
    const chat =
      manifest.bindings.paths['/api/whatsapp/conversations*'].conversationId;
    const link = `/api/whatsapp/conversations/${String(chat)}/link`;
    const target = { leadId: manifest.bindings.values.leadId };
    expect(
      (await call('otherRepresentative', 'POST', link, target)).status,
    ).toBe(404);
    expect((await call('representative', 'POST', link, target)).ok).toBe(true);
    // Better Auth clears the caller's cookies even if already signed out.
    const anonymous = await testApp.fetch(
      new Request(origin + testApp.publicBasePath + '/api/auth/sign-out', {
        method: 'POST',
        headers: { Origin: origin, 'content-type': 'application/json' },
        body: '{}',
      }),
    );
    expect(anonymous.status).toBe(200);
    expect(await anonymous.json()).toEqual({ success: true });
    expect((await call('representative', 'GET', '/api/workspace')).status).toBe(
      200,
    );
    expect(manifest.bindings.values.scheduleId).toBeTruthy();
    expect(manifest.bindings.writes.userId).toBeTruthy();
    expect(manifest.identities.map((i) => i.id)).not.toContain(
      manifest.bindings.writes.userId,
    );
    const rowOf = (table: string, id: string) => {
      const row = manifest.entities[table].find((r) => r.id === id);
      if (!row) throw new Error(`No ${table} ${id} in the manifest.`);
      return row;
    };
    for (const entry of manifest.protected) {
      const row = rowOf(entry.entity, entry.id);
      const entity = Object.keys(objectNames).find(
        (name) => definitions[name as Entity].table === entry.entity,
      ) as Entity;
      if (!entity) {
        for (const key of keys) {
          const response = await call(key, 'GET', entry.readBack);
          expect(response.status).toBeLessThan(500);
          const body = await response.text();
          agree(
            key + ' reading ' + entry.entity + ' ' + entry.markers[0],
            entry.read.includes(key),
            response.ok && body.includes(entry.markers[0]),
          );
          const action = relatedWrite(entry, row.action);
          if (action) {
            const write = await call(
              key,
              action.method,
              action.path,
              action.body,
            );
            expect(write.status).toBeLessThan(500);
            agree(
              key + ' editing ' + entry.entity,
              entry.write.includes(key),
              write.ok,
            );
          }
        }
        continue;
      }
      const path = `/api/${entity}/${entry.id}`;
      const label = `${entry.entity} ${row.ownerKey} ${row.kind}`;
      if (!entry.on) {
        expect(entry.readBack).toBe(path);
        for (const key of keys) {
          const read = await call(key, 'GET', path);
          agree(`${key} reading ${label}`, entry.read.includes(key), read.ok);
          if (read.ok) expect(await read.text()).toContain(entry.markers[0]);
          const write = await call(key, 'PATCH', path, {
            name: entry.markers[0],
          });
          agree(`${key} editing ${label}`, entry.write.includes(key), write.ok);
        }
      } else if (entry.on[0].endsWith('/comments')) {
        for (const key of keys) {
          const comment = await call(key, 'POST', `${path}/comments`, {
            text: 'Quality check',
          });
          agree(
            `${key} commenting on ${label}`,
            entry.write.includes(key),
            comment.ok,
          );
        }
      } else if (entry.on[0].endsWith('/claim')) {
        expect(manifest.bindings.paths[entry.on[0]].leadId).toBe(entry.id);
        for (const key of keys) {
          const claimed = await call(key, 'POST', path + '/claim');
          agree(
            key + ' claiming a pooled lead',
            entry.write.includes(key),
            claimed.ok,
          );
          if (claimed.ok)
            expect(
              (
                await call(key, 'POST', path + '/release', {
                  reason: 'Quality check',
                })
              ).ok,
            ).toBe(true);
        }
      } else if (entry.on[0].startsWith('POST') && entity === 'approvals') {
        // Try every outsider first so a successful transition cannot mask
        // an authorization failure behind the new state.
        const operation = entry.on.find((op) => op.endsWith('/' + row.kind));
        if (!operation) continue;
        expect(manifest.bindings.paths[operation.slice(5)].approvalId).toBe(
          entry.id,
        );
        for (const key of [
          ...keys.filter((k) => !entry.write.includes(k)),
          ...entry.write,
        ]) {
          const decision = await call(key, 'POST', path + '/' + row.kind, {
            comment: 'Quality decision',
          });
          expect(decision.status).toBeLessThan(500);
          agree(key + ' ' + operation, entry.write.includes(key), decision.ok);
        }
      } else if (entry.on[0].startsWith('DELETE')) {
        // Refusals on the record itself; each allowed deletion on a copy of
        // it, so the dataset stays whole for the remaining checks.
        for (const key of keys.filter((k) => !entry.write.includes(k))) {
          const removed = await call(key, 'DELETE', path);
          agree(`${key} deleting ${label}`, false, removed.ok);
        }
        const owner = String(row.ownerKey ?? 'manager');
        const ownerId = String(row.ownerId ?? row.createdById);
        for (const key of entry.write) {
          const copy = await crm.save(
            crmActor(authz, { id: String(row.createdById) }),
            entity,
            qualityValues(
              entity,
              owner,
              ownerId,
              {
                companies: row.companyId ?? undefined,
                opportunities: row.opportunityId ?? undefined,
              },
              'probe',
            ),
          );
          const removed = await call(
            key,
            'DELETE',
            `/api/${entity}/${copy.id}`,
          );
          agree(`${key} deleting a copy of ${label}`, true, removed.ok);
        }
      }
    }
    expect(mismatches).toEqual([]);
    await checkDemoNumber(manifest, call);
    // Run last because new AI requests supersede the fixture history.
    await checkAiWrites(app, manifest, call);
  },
);

// Studio supplies its scanner separately. Give its writes a fresh app and
// forward every request through the app's own base path and authentication.
const engine = process.env.QUALITY_PERMISSION_ENGINE;
if (engine)
  test('Studio reads the complete quality manifest', async ({
    app,
    testApp,
  }) => {
    const { scanPermissions } = await import(pathToFileURL(engine).href);
    const manifest = JSON.parse(
      await readFile(app.paths.storage('quality/manifest.json'), 'utf8'),
    ) as QualityManifest;
    const report = await scanPermissions({
      manifest,
      secrets: { QUALITY_SEED_PASSWORD: password },
      origin,
      request: (path: string, init: RequestInit) =>
        testApp.fetch(
          new Request(origin + testApp.publicBasePath + path, init),
        ),
    });
    // This checks manifest compatibility. Keep the separate authorization
    // findings visible without logging response bodies or session data.
    console.info('Permission scan', report.summary);
    expect(report.identities).toEqual(
      manifest.identities.map(({ key }) =>
        expect.objectContaining({ key, signedIn: true }),
      ),
    );
    const sessions = report.log
      .filter(
        (r: { target: string; status: number }) =>
          r.target === manifest.authentication.session.path && r.status === 200,
      )
      .map((r: { identity: string }) => r.identity);
    for (const { key } of manifest.disposableIdentities)
      expect(sessions).toContain(key);
    expect(report.coverage).toMatchObject({ unused: [], uncovered: [] });
    expect(report.coverage.operations).toBeGreaterThan(0);
    expect(report.summary.failed).toBe(0);
    const unexplained = report.results.filter(
      (r: { method: string; path: string; outcome: string }) =>
        r.outcome === 'unverified' &&
        !manifest.conditions.some((condition) =>
          condition.on.some((pattern) =>
            matches(pattern, { path: r.path, key: r.method + ' ' + r.path }),
          ),
        ),
    );
    expect(unexplained.map((r: { path: string }) => r.path)).toEqual([]);
    expect(report.results).toContainEqual(
      expect.objectContaining({
        method: 'POST',
        path: '/api/whatsapp/conversations/{conversationId}/link',
        outcome: 'passed',
        checks: expect.arrayContaining([
          expect.objectContaining({
            identity: 'otherRepresentative',
            status: 404,
          }),
          expect.objectContaining({ identity: 'representative', status: 200 }),
        ]),
      }),
    );
    expect(report.results).toContainEqual(
      expect.objectContaining({
        path: '/api/decisions/{entryId}/show',
        method: 'POST',
        outcome: 'passed',
        checks: expect.arrayContaining([
          expect.objectContaining({ identity: 'anonymous', status: 401 }),
          expect.objectContaining({
            identity: 'otherRepresentative',
            status: 404,
          }),
          expect.objectContaining({ identity: 'representative', status: 200 }),
        ]),
      }),
    );
    for (const target of deleteTargets(manifest))
      expect(report.results).toContainEqual(
        expect.objectContaining({ ...target, outcome: 'passed' }),
      );
  }, 180_000);

test('refuses a database holding business data it did not write', async ({
  app,
  testApp,
}) => {
  const manifest = JSON.parse(
    await readFile(app.paths.storage('quality/manifest.json'), 'utf8'),
  ) as QualityManifest;
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const created = await admin.fetch('/companies', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      Origin: origin,
      'Idempotency-Key': `${Date.now()}.${randomUUID()}`,
    },
    body: JSON.stringify({
      name: 'A real company',
      status: 'prospect',
      source: 'website',
      // A company needs a salesperson as its owner.
      ownerId: manifest.identities.find((i) => i.key === 'manager')?.id,
    }),
  });
  expect(created.status).toBe(201);
  await expect(seedQualityData(app, password)).rejects.toThrow(
    /isolated database without other business data \(crmCompanies\)/,
  );
});

it('refuses to start the dataset outside an isolated instance', async () => {
  const { default: TestDataProvider } =
    await import('../../server/test-data/provider.js');
  const start = (settings: Record<string, unknown>) => {
    const values: Record<string, unknown> = {
      'app.testData': 'quality',
      'app.publicOrigin': origin,
      'drive.disks.local.driver': 'fs',
      'drive.default': 'local',
      'database.default': 'main',
      'app.testDataPassword': password,
      ...settings,
    };
    const app = {
      config: { get: (key: string) => values[key] },
      container: { has: () => false },
    };
    return new TestDataProvider(app as never).ready();
  };
  await expect(start({ 'app.testData': undefined })).resolves.toBeUndefined();
  await expect(
    start({ 'app.publicOrigin': 'https://crm.example.com' }),
  ).rejects.toThrow(/127\.0\.0\.1/);
  await expect(start({ 'app.sampleData': true })).rejects.toThrow(
    /sampleData=false/,
  );
  await expect(start({ 'drive.disks.local.driver': 's3' })).rejects.toThrow(
    /driver=fs/,
  );
  await expect(start({ 'drive.default': 's3' })).rejects.toThrow(/local disk/);
  await expect(start({ 'jobs.default': 'redis' })).rejects.toThrow(
    /memory workers/,
  );
  await expect(start({ 'app.testDataPassword': 'short' })).rejects.toThrow(
    /QUALITY_SEED_PASSWORD/,
  );
  for (const database of [
    undefined,
    { dialect: 'sqlite', filename: 'crm.sqlite' },
    { dialect: 'sqlite', database: 'crm.sqlite', filename: 'quality.sqlite' },
    { dialect: 'postgres', host: 'prod.example.com', database: 'quality' },
    { dialect: 'postgres', host: '127.0.0.1', database: 'crm' },
  ])
    await expect(
      start({ 'database.connections.main': database }),
    ).rejects.toThrow(/local test database/);
  const perf = {
    'app.testData': 'perf',
    'app.testDataIsolated': true,
    'database.connections.main': {
      dialect: 'postgres',
      host: '127.0.0.1',
      database: 'perf',
    },
  };
  await expect(
    start({ ...perf, 'app.testDataIsolated': undefined }),
  ).rejects.toThrow(/APP_TEST_DATA_ISOLATED/);
  await expect(
    start({ ...perf, 'app.publicOrigin': 'https://crm.example.com' }),
  ).rejects.toThrow(/127\.0\.0\.1/);
  await expect(start({ ...perf, 'server.host': '0.0.0.0' })).rejects.toThrow(
    /loopback listener/,
  );
  // The PostgreSQL harness isolates schemas. A test schema alone must never
  // qualify a shared database for performance writes.
  for (const target of [
    { database: 'production' },
    { database: 'postgres', schema: 'nbt_08h5531_12345_1_1_abcdef_0' },
  ])
    await expect(
      start({
        ...perf,
        'database.connections.main': {
          ...perf['database.connections.main'],
          ...target,
        },
      }),
    ).rejects.toThrow(/local test database/);
});
