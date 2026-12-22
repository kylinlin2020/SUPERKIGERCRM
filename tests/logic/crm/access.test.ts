import { randomUUID } from 'node:crypto';
import { fieldsFor, entities } from '../../../server/providers/crm/schema.js';
import { describe, expect, it } from 'vitest';
import {
  capability,
  provisionCrm,
  recordMarker,
  roleKey,
  salesDocumentGrants,
  withoutActionsPageGrant,
  withoutSkillGrants,
  translateLegacyGrants,
} from '../../../server/providers/crm/authorization.js';
import {
  crmPages,
  crmPermissionSet,
  MAIL_WORKSPACE_PAGE,
  entityGrant,
  pageGrant,
  salesGrant,
} from '../../../server/providers/crm/resources.js';
import { CrmService } from '../../../server/providers/crm/service.js';
import { createCrmUserRoleScope } from '../../../server/providers/crm/user-roles.js';
import {
  actor,
  authorization,
  collectionGrant,
  database,
  request,
  router,
  runSalesSetsSeed,
  service,
  startCrmServer,
} from '../../helpers/crm-server.js';

startCrmServer();

describe('CRM API security and domain rules', () => {
  it('serves the workspace without model choices when the stored selection is malformed', async () => {
    const id = 'ai-assistant-models';
    await database
      .query()
      .insertInto('crmSettings')
      .values({
        id,
        value: '{',
        updatedAt: new Date(),
      })
      .execute();
    try {
      const response = await request('/workspace', 'admin');
      expect(response.status).toBe(200);
      expect(await response.json()).toMatchObject({
        data: { assistantModels: [] },
      });
    } finally {
      await database
        .query()
        .deleteFrom('crmSettings')
        .where('id', '=', id)
        .execute();
    }
  });
  it('rejects anonymous and unpermitted requests and serves permitted users', async () => {
    expect((await request('/leads')).status).toBe(401);
    expect((await request('/leads', 'outsider')).status).toBe(403);
    expect((await request('/leads', 'rep')).status).toBe(200);
    expect((await request('/systemSettings', 'rep')).status).toBe(403);
    expect((await request('/systemSettings', 'manager')).status).toBe(403);
    expect((await request('/workspace')).status).toBe(401);
    expect((await request('/workspace', 'outsider')).status).toBe(403);
    expect((await request('/workspace', 'admin')).status).toBe(200);
    expect(
      await actor('admin').scope.can({
        resource: { type: 'settings', id: 'crm' },
        action: 'manage',
      }),
    ).toBe(true);
    expect(
      await actor('rep').scope.can({
        resource: { type: 'settings', id: 'crm' },
        action: 'manage',
      }),
    ).toBe(false);
    // A write needs no header of the CRM's own (the session cookie is
    // SameSite=Lax): a lead without a name is refused for the name, in the
    // standard error body.
    const unnamed = await router.request('/leads', {
      method: 'POST',
      headers: { 'x-test-user': 'rep' },
      body: '{}',
    });
    expect(unnamed.status).toBe(400);
    expect(await unnamed.json()).toMatchObject({
      error: {
        status: 'INVALID_ARGUMENT',
        domain: 'crm',
        fieldViolations: [{ field: 'name' }],
      },
    });
    expect((await router.request('/unrelated')).status).toBe(404);
  });
  it.for([
    {
      key: 'company-reader',
      grant: entityGrant('companies', { view: { records: 'recordsIOwn' } }),
      companies: { read: { all: false }, create: false },
      settingsAccess: false,
    },
    {
      key: 'company-creator',
      grant: entityGrant('companies', { create: {} }),
      companies: { read: false, create: expect.any(Object) },
      settingsAccess: false,
    },
    {
      key: 'settings-manager',
      grant: {
        resource: { type: 'crm', id: 'settings' },
        actions: [{ action: 'manage' }],
      },
      companies: { read: false, create: false },
      settingsAccess: true,
    },
  ])(
    'opens the workspace for a $key without lead access',
    async ({ key, grant, companies, settingsAccess }, { onTestFinished }) => {
      const sets = authorization.permissionSets;
      await sets.create({ key, grants: [grant] });
      const assignment = await sets.assign({
        permissionSet: key,
        subject: { type: 'user', id: 'outsider' },
      });
      onTestFinished(async () => {
        await sets.revoke(assignment.id);
        await sets.delete(key);
      });

      const response = await request('/workspace', 'outsider');
      expect(response.status).toBe(200);
      expect(await response.json()).toMatchObject({
        data: {
          permissions: { companies, leads: { read: false } },
          settingsAccess,
          users: [],
        },
      });
      expect((await request('/leads', 'outsider')).status).toBe(403);
      expect((await request('/companies', 'outsider')).status).toBe(
        companies.read ? 200 : 403,
      );
      expect((await request('/systemSettings', 'outsider')).status).toBe(
        settingsAccess ? 200 : 403,
      );
    },
  );
  it('offers the assistant only while there is a model and refuses the retired AI switch', async () => {
    // The tests set up no model to ask, so the pages offer no assistant
    // entry.
    const meta = (await (await request('/workspace', 'admin')).json()) as {
      data: { assistant: boolean; settings: Record<string, unknown> };
    };
    expect(meta.data.assistant).toBe(false);
    expect(meta.data.settings).not.toHaveProperty('aiEnabled');
    // The settings as they are, without the option lists, which are not
    // sent back; a retired setting such as the old AI switch is refused.
    const { data: current } = (await (
      await request('/systemSettings', 'admin')
    ).json()) as { data: Record<string, unknown> };
    const { options: _options, ...settings } = current;
    const retired = await request('/systemSettings', 'admin', 'PUT', {
      ...settings,
      aiEnabled: false,
    });
    expect(retired.status).toBe(400);
    expect(await retired.json()).toMatchObject({
      error: { reason: 'INVALID_INPUT' },
    });
    expect(
      (await request('/systemSettings', 'admin', 'PUT', settings)).status,
    ).toBe(200);
    const after = (await (await request('/workspace', 'admin')).json()) as {
      data: { settings: Record<string, unknown> };
    };
    expect(after.data.settings).not.toHaveProperty('aiEnabled');
    // The AI's language is one of the interface's twelve, English by
    // default, and a save tells the provider (which registers the
    // assistant's prompt again).
    expect(after.data.settings.aiLanguage).toBe('en-US');
    expect(
      (
        await request('/systemSettings', 'admin', 'PUT', {
          aiLanguage: 'fr-CA',
        })
      ).status,
    ).toBe(400);
    const announced: string[] = [];
    service.settingsSaved = (saved) => announced.push(saved.aiLanguage);
    try {
      await request('/systemSettings', 'admin', 'PUT', {
        aiLanguage: 'zh-CN',
      });
      expect(announced).toEqual(['zh-CN']);
    } finally {
      service.settingsSaved = undefined;
      // The tests after find the language as it was.
      await request('/systemSettings', 'admin', 'PUT', {
        aiLanguage: after.data.settings.aiLanguage,
      });
    }
  });
  it("starts with the currency of the application's language", () => {
    const at = (defaultLocale: string) =>
      new CrmService(database, authorization, undefined, { defaultLocale })
        .defaults.currency;
    expect(at('zh-CN')).toBe('CNY');
    expect(at('ja-JP')).toBe('JPY');
    expect(at('de-DE')).toBe('EUR');
    expect(at('fr-FR')).toBe('EUR');
    expect(at('es-ES')).toBe('EUR');
    // Where the language's own currency is not offered, and in English.
    expect(at('zh-TW')).toBe('USD');
    expect(at('pt-BR')).toBe('USD');
    expect(at('ko-KR')).toBe('USD');
    expect(at('ru-RU')).toBe('USD');
    expect(at('en-US')).toBe('USD');
    expect(at('')).toBe('USD');
  });
  it("starts in the business time zone of the application's language", () => {
    const at = (defaultLocale: string) =>
      new CrmService(database, authorization, undefined, { defaultLocale })
        .defaults.timeZone;
    expect(at('zh-CN')).toBe('Asia/Shanghai');
    expect(at('zh-TW')).toBe('Asia/Taipei');
    expect(at('ja-JP')).toBe('Asia/Tokyo');
    expect(at('de-DE')).toBe('Europe/Berlin');
    expect(at('fr-FR')).toBe('Europe/Paris');
    expect(at('es-ES')).toBe('Europe/Madrid');
    expect(at('pt-BR')).toBe('America/Sao_Paulo');
    expect(at('id-ID')).toBe('Asia/Jakarta');
    expect(at('vi-VN')).toBe('Asia/Ho_Chi_Minh');
    expect(at('ko-KR')).toBe('Asia/Seoul');
    expect(at('ru-RU')).toBe('Europe/Moscow');
    expect(at('en-US')).toBe('America/New_York');
    expect(at('')).toBe('America/New_York');
  });
  it("writes the AI's work in the application's language until a language is chosen", async ({
    onTestFinished,
  }) => {
    const chinese = new CrmService(database, authorization, undefined, {
      defaultLocale: 'zh-CN',
    });
    const english = new CrmService(database, authorization, undefined, {
      defaultLocale: 'en-US',
    });
    // A company's own choice stands whatever the application's language;
    // the tests after find the language as it was.
    const before = (await service.settings()).aiLanguage;
    onTestFinished(async () => {
      await service.saveSettings(actor('admin'), { aiLanguage: before });
    });
    expect(
      (
        await request('/systemSettings', 'admin', 'PUT', {
          aiLanguage: 'zh-CN',
        })
      ).status,
    ).toBe(200);
    const chosen = (await service.settings()).aiLanguage;
    expect(chosen).toBe('zh-CN');
    expect((await english.settings()).aiLanguage).toBe(chosen);
    // Before anyone chose, the application's language decides; the row is
    // removed inside a transaction rolled back after.
    const rollback = new Error('rollback');
    await database
      .transaction(async ({ query }) => {
        await query
          .deleteFrom('crmSettings')
          .where('id', '=', 'business')
          .execute();
        expect((await chinese.settings(query)).aiLanguage).toBe('zh-CN');
        expect((await english.settings(query)).aiLanguage).toBe('en-US');
        expect((await service.settings(query)).aiLanguage).toBe('en-US');
        expect(chinese.defaults.aiLanguage).toBe('zh-CN');
        throw rollback;
      })
      .catch((error: unknown) => {
        if (error !== rollback) throw error;
      });
    expect((await service.settings()).aiLanguage).toBe(chosen);
  });
  it("switches the assistant's ask box at the bottom of pages for everyone", async () => {
    const settings = async (id: string) =>
      (
        (await (await request('/workspace', id)).json()) as {
          data: { settings: { assistantDock: unknown } };
        }
      ).data.settings;
    expect((await settings('rep')).assistantDock).toBe(true);
    try {
      expect(
        (
          await request('/systemSettings', 'admin', 'PUT', {
            assistantDock: false,
          })
        ).status,
      ).toBe(200);
      // Every reader of the workspace sees it off.
      expect((await settings('rep')).assistantDock).toBe(false);
      expect(
        (
          await request('/systemSettings', 'admin', 'PUT', {
            assistantDock: 'no',
          })
        ).status,
      ).toBe(400);
      expect(
        (
          await request('/systemSettings', 'rep', 'PUT', {
            assistantDock: true,
          })
        ).status,
      ).toBe(403);
    } finally {
      await request('/systemSettings', 'admin', 'PUT', { assistantDock: true });
    }
  });
  it.each([
    ['graphic.svg', 'image/svg+xml', false],
    ['graphic.png', 'image/svg+xml', false],
    ['graphic.SVG', 'image/png', false],
    ['photo.png', 'image/png', true],
    ['report.pdf', 'application/pdf', true],
    ['notes.txt', 'text/plain', true],
    ['notes.md', 'text/markdown', true],
  ] as const)(
    'restricts inline attachment content for %s',
    async (filename, mimeType, inline) => {
      const id = randomUUID();
      const query = database.query();
      await query
        .insertInto('crmFiles')
        .values({
          id,
          disk: 'local',
          key: id,
          filename,
          mimeType,
          createdAt: new Date(),
          updatedAt: new Date(),
        })
        .execute();
      await query
        .insertInto('crmFileUploads')
        .values({ id, ownerId: 'rep' })
        .execute();
      const path = `/attachments/${id}/content?inline=1`;
      expect((await request(path)).status).toBe(401);
      expect((await request(path, 'other')).status).toBe(404);
      const response = await request(path, 'rep');
      expect(response.status).toBe(200);
      expect(response.headers.get('content-type')).toBe(
        inline ? mimeType : 'application/octet-stream',
      );
      expect(response.headers.get('content-disposition')).toBe(
        `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${filename}`,
      );
      if (inline)
        expect(response.headers.get('content-security-policy')).toBe(
          "sandbox; default-src 'none'",
        );
      expect(response.headers.get('x-content-type-options')).toBe('nosniff');
      expect(response.headers.get('cache-control')).toBe('private, no-store');
      expect(await response.text()).toBe(id);
    },
  );
  it('does not let a guessed private file ID become a readable attachment', async () => {
    const query = database.query();
    await query
      .insertInto('crmFiles')
      .values({
        id: 'private-file',
        disk: 'local',
        key: 'test',
        filename: 'private.txt',
        createdAt: new Date(),
        updatedAt: new Date(),
      })
      .execute();
    await query
      .insertInto('crmFileUploads')
      .values({ id: 'private-file', ownerId: 'other' })
      .execute();
    expect(await service.canReadFile(actor('rep'), 'private-file')).toBe(false);
    expect(
      (await request('/attachments/private-file/content', 'rep')).status,
    ).toBe(404);
    await expect(
      service.save(actor('rep'), 'leads', {
        name: 'Guessed attachment',
        attachments: ['private-file'],
      }),
    ).rejects.toMatchObject({ code: 'notFound' });
    const shared = await service.save(actor('other'), 'leads', {
      name: 'Shared file',
      attachments: ['private-file'],
    });
    expect(await service.canReadFile(actor('rep'), 'private-file')).toBe(true);
    await service.save(actor('rep'), 'leads', {
      name: 'Allowed attachment',
      attachments: ['private-file'],
    });
    expect(shared.attachments).toEqual(['private-file']);
  });
  it('declares the CRM permissions as business operations the permission sets reference', async () => {
    // Every object is a composite with the four operations, listed in the
    // CRM's subsection; the capabilities are a composite of their own.
    const defined = authorization.compositeResources.list();
    for (const entity of entities) {
      const resource = defined.find((d) => d.name === `crm.${entity}`);
      expect(
        authorization.ui.placementOf({
          type: 'composite',
          id: `crm.${entity}`,
        })?.section,
      ).toBe('crm');
      expect(resource?.actions.map((a) => a.name)).toEqual([
        'view',
        'create',
        'edit',
        'delete',
      ]);
      // View, edit and delete offer record scopes; create has none.
      expect(resource!.actions[0]!.dataScopes?.map((d) => d.key)).toEqual([
        'records',
      ]);
      expect(resource!.actions[1]!.dataScopes ?? []).toEqual([]);
    }
    expect(
      defined.find((d) => d.name === 'crm.sales')?.actions.map((a) => a.name),
    ).toEqual(['assign', 'approve', 'export', 'sendWhatsApp']);
    // The provisioned sets grant the operations and the pages, nothing raw.
    const rep = await authorization.permissionSets.get(
      roleKey('sales-representative'),
    );
    const types = new Set(rep!.grants.map((g) => g.resource.type));
    expect([...types].sort()).toEqual(['composite', 'page']);
    expect(
      rep!.grants
        .filter((g) => g.resource.type === 'page')
        .map((g) => g.resource.id)
        .sort(),
    ).toEqual([...crmPages.map((p) => p.name), MAIL_WORKSPACE_PAGE].sort());
    // A salesperson's only capability: replying on WhatsApp.
    expect(
      rep!.grants
        .find((g) => g.resource.id === 'crm.sales')
        ?.actions.map((a) => a.action),
    ).toEqual(['sendWhatsApp']);
    const leads = rep!.grants.find((g) => g.resource.id === 'crm.leads');
    expect(leads?.actions.map((a) => a.action)).toEqual([
      'view',
      'create',
      'edit',
    ]);
    expect(
      (
        leads?.actions.find((a) => a.action === 'edit')?.policy as {
          scopes?: Record<string, unknown>;
        }
      )?.scopes?.records,
    ).toBe('recordsIOwn');
    const manager = await authorization.permissionSets.get(
      roleKey('sales-manager'),
    );
    expect(
      manager!.grants
        .find((g) => g.resource.id === 'crm.sales')
        ?.actions.map((a) => a.action),
    ).toEqual(['assign', 'approve', 'export', 'sendWhatsApp']);
    // The administrator is the plugin's root set: unrestricted by
    // declaration, so it carries no CRM grants and is offered as the role.
    expect((await authorization.permissionSets.get('root'))?.grants).toEqual(
      [],
    );
    expect(authorization.permissionSets.protection('root')?.unrestricted).toBe(
      true,
    );
    expect(
      (await service.users(actor('admin'))).find((u) => u.id === 'admin')
        ?.roles,
    ).toEqual(['system-administrator']);
    // An installation from before, with the administrator as a set of the
    // CRM's own, moves its holders to root once and drops the set.
    await authorization.permissionSets.create({
      key: 'crm-system-administrator',
      title: 'Administrator / 管理员',
      grants: [],
    });
    await authorization.permissionSets.assign({
      permissionSet: 'crm-system-administrator',
      subject: { type: 'user', id: 'legacy-admin' },
    });
    await database
      .query()
      .deleteFrom('crmSettings')
      .where('id', '=', 'authz-root-v1')
      .execute();
    await provisionCrm(authorization, database);
    expect(
      await authorization.permissionSets.get('crm-system-administrator'),
    ).toBeUndefined();
    const moved = (
      await authorization.permissionSets.listAssignments('root')
    ).find((a) => a.subject.id === 'legacy-admin');
    expect(moved).toBeDefined();
    // Leave "admin" the only administrator for the tests that rely on it.
    await authorization.permissionSets.revoke(moved!.id);
    // A set that still grants the former "manage" capability on the
    // operations is renamed to export once.
    const managerSet = (await authorization.permissionSets.get(
      roleKey('sales-manager'),
    ))!;
    await authorization.permissionSets.update(managerSet.key, {
      ...managerSet,
      grants: managerSet.grants.map((g) =>
        g.resource.id === 'crm.sales'
          ? {
              ...g,
              actions: g.actions.map((a) =>
                a.action === 'export' ? { ...a, action: 'manage' } : a,
              ),
            }
          : g,
      ),
    });
    await database
      .query()
      .deleteFrom('crmSettings')
      .where('id', '=', 'authz-export-v1')
      .execute();
    await provisionCrm(authorization, database);
    expect(
      (await authorization.permissionSets.get(roleKey('sales-manager')))!.grants
        .find((g) => g.resource.id === 'crm.sales')
        ?.actions.map((a) => a.action),
    ).toEqual(['assign', 'approve', 'export', 'sendWhatsApp']);
    // Sets provisioned before replying on WhatsApp get the capability once:
    // added to a manager's operations grant, and a salesperson's own.
    for (const role of ['sales-manager', 'sales-representative']) {
      const set = (await authorization.permissionSets.get(roleKey(role)))!;
      await authorization.permissionSets.update(set.key, {
        ...set,
        grants: set.grants.flatMap((g) => {
          if (g.resource.id !== 'crm.sales') return [g];
          const kept = g.actions.filter((a) => a.action !== 'sendWhatsApp');
          return kept.length ? [{ ...g, actions: kept }] : [];
        }),
      });
    }
    await database
      .query()
      .deleteFrom('crmSettings')
      .where('id', '=', 'crm-whatsapp-send-v1')
      .execute();
    await provisionCrm(authorization, database);
    for (const [role, actions] of [
      ['sales-manager', ['assign', 'approve', 'export', 'sendWhatsApp']],
      ['sales-representative', ['sendWhatsApp']],
    ] as const)
      expect(
        (await authorization.permissionSets.get(roleKey(role)))!.grants
          .find((g) => g.resource.id === 'crm.sales')
          ?.actions.map((a) => a.action),
      ).toEqual(actions);
    // A set provisioned before the operations existed is translated into
    // them once, keeping its scopes; grants the CRM does not own stay.
    const legacy = translateLegacyGrants([
      collectionGrant('crmLeads', {
        read: { fields: '*', recordAccess: ['allRecords'] },
        create: { fields: '*' },
        update: { fields: '*', recordAccess: ['recordsIOwn'] },
      }),
      collectionGrant('crmApprovals', {
        read: { fields: '*', recordAccess: ['allRecords'] },
        delete: { recordAccess: ['recordsICreated'] },
      }),
      { resource: { type: 'page', id: '*' }, actions: [{ action: 'access' }] },
      {
        resource: { type: 'crm', id: 'sales' },
        actions: [
          { action: 'assign' },
          { action: 'approve' },
          { action: 'manage' },
        ],
      },
      {
        resource: { type: 'settings', id: '*' },
        actions: [{ action: 'read' }],
      },
    ]);
    expect(legacy).toEqual([
      ...crmPages.map((p) => pageGrant(p.name)),
      entityGrant('leads', {
        view: { records: 'allRecords' },
        create: {},
        edit: { records: 'recordsIOwn' },
      }),
      entityGrant('approvals', {
        view: { records: 'allRecords' },
        delete: { records: 'recordsICreated' },
      }),
      salesGrant('assign', 'approve', 'export'),
      {
        resource: { type: 'settings', id: '*' },
        actions: [{ action: 'read' }],
      },
    ]);
    // Already translated grants are left alone.
    expect(translateLegacyGrants(legacy!)).toBeUndefined();
    // A set stored while business operations were the type `resource` is
    // rewritten once into `composite` grants with the same ids, actions and
    // record scopes, which the new core reads again.
    const current = (await authorization.permissionSets.get(
      roleKey('sales-representative'),
    ))!;
    await authorization.permissionSets.update(current.key, {
      ...current,
      grants: current.grants.map((g) =>
        g.resource.type === 'composite'
          ? {
              resource: { type: 'resource', id: g.resource.id },
              actions: g.actions.map(({ action, policy }) => ({
                action,
                policy: {
                  type: 'resource',
                  ...(policy as { scopes?: Record<string, unknown> })?.scopes,
                },
              })),
            }
          : g,
      ),
    });
    await database
      .query()
      .deleteFrom('crmSettings')
      .where('id', '=', 'authz-composite-v1')
      .execute();
    await provisionCrm(authorization, database);
    expect(
      (await authorization.permissionSets.get(roleKey('sales-representative')))!
        .grants,
    ).toEqual(current.grants);
    expect(
      await actor('rep').scope.can({
        resource: { type: 'composite', id: 'crm.leads' },
        action: 'create',
      }),
    ).toBe(true);
  });
  it('creates the sales sets once at installation and never restores one at boot', async () => {
    // The seed wrote both sets as the declarations build them, titles and
    // grants included.
    for (const role of ['sales-representative', 'sales-manager']) {
      const set = (await authorization.permissionSets.get(roleKey(role)))!;
      const declared = crmPermissionSet(role);
      expect(set.title).toEqual(declared.title);
      expect(set.grants).toEqual(declared.grants);
    }
    // Run again over existing sets, it leaves an administrator's edit alone.
    const rep = (await authorization.permissionSets.get(
      roleKey('sales-representative'),
    ))!;
    const edited = rep.grants.filter(
      (g) => !(g.resource.type === 'page' && g.resource.id === 'crm-decisions'),
    );
    await authorization.permissionSets.update(rep.key, {
      ...rep,
      grants: edited,
    });
    await runSalesSetsSeed();
    expect((await authorization.permissionSets.get(rep.key))!.grants).toEqual(
      edited,
    );
    // A set an administrator deleted is not brought back by boot.
    const manager = (await authorization.permissionSets.get(
      roleKey('sales-manager'),
    ))!;
    const holders = await authorization.permissionSets.listAssignments(
      manager.key,
    );
    for (const holder of holders)
      await authorization.permissionSets.revoke(holder.id);
    await authorization.permissionSets.delete(manager.key);
    await provisionCrm(authorization, database);
    expect(await authorization.permissionSets.get(manager.key)).toBeUndefined();
    // Put both back as they were for the tests that follow.
    await authorization.permissionSets.update(rep.key, rep);
    await runSalesSetsSeed();
    for (const holder of holders)
      await authorization.permissionSets.assign({
        permissionSet: manager.key,
        subject: holder.subject,
      });
  });
  it('searches every kind the reader may read, word by word, in the global search', async () => {
    const lead = await service.save(actor('rep'), 'leads', {
      name: 'Zhou Searchable',
      company: 'Orbit Kitchen Supplies',
      email: 'zhou@orbit-kitchen.test',
    });
    const company = await service.save(actor('rep'), 'companies', {
      name: 'Orbit Kitchen Group',
      ownerId: 'rep',
    });
    expect((await request('/search?q=orbit')).status).toBe(401);
    expect((await request('/search?q=', 'rep')).status).toBe(400);
    const body = (await (
      await request('/search?q=kitchen%20orbit', 'rep')
    ).json()) as {
      data: { entity: string; total: number; rows: { id: string }[] }[];
    };
    // Words in any order; grouped by kind in the search's order.
    expect(body.data.map((group) => group.entity)).toEqual([
      'leads',
      'companies',
    ]);
    expect(body.data[0]?.rows.map((row) => row.id)).toEqual([lead.id]);
    expect(body.data[1]?.rows.map((row) => row.id)).toEqual([company.id]);
    // A word must match: one that matches nothing empties the result.
    expect(
      (
        (await (await request('/search?q=orbit%20nowhere', 'rep')).json()) as {
          data: unknown[];
        }
      ).data,
    ).toEqual([]);
    // The LIKE wildcards are no wildcards: "%" matches nothing by itself.
    expect(
      (
        (await (await request('/search?q=%25', 'rep')).json()) as {
          data: unknown[];
        }
      ).data,
    ).toEqual([]);
    // A reader without the CRM's lists is refused nothing and finds nothing.
    const outsider = await request('/search?q=orbit', 'outsider');
    if (outsider.status === 200)
      expect(((await outsider.json()) as { data: unknown[] }).data).toEqual([]);
    else expect(outsider.status).toBe(403);
  });
  it('enforces field permissions in records, history, export, search and updates', async ({
    onTestFinished,
  }) => {
    const readable = fieldsFor('leads').filter(
      (field) => !['email', 'message', 'attachments'].includes(field),
    );
    await authorization.permissionSets.create({
      key: 'limited',
      grants: [
        collectionGrant('crmLeads', {
          read: { fields: readable, recordAccess: ['allRecords'] },
          update: { fields: ['name'], recordAccess: ['allRecords'] },
        }),
      ],
    });
    const assignment = await authorization.permissionSets.assign({
      permissionSet: 'limited',
      subject: { type: 'user', id: 'restricted' },
    });
    onTestFinished(async () => {
      await authorization.permissionSets.revoke(assignment.id);
      await authorization.permissionSets.delete('limited');
    });
    const record = await service.save(actor('rep'), 'leads', {
      name: 'Restricted sample',
      email: 'secret-canary@example.test',
      message: 'Hidden comment',
    });
    const read = await service.get(actor('restricted'), 'leads', record.id);
    expect(read.email).toBeUndefined();
    expect(read.message).toBeUndefined();
    expect(
      (
        await service.list(actor('restricted'), 'leads', {
          search: 'secret-canary',
        })
      ).total,
    ).toBe(0);
    expect(
      JSON.stringify(
        await request('/leads?search=secret-canary', 'restricted').then((r) =>
          r.json(),
        ),
      ),
    ).not.toContain('secret-canary');
    // Export is for managers and administrators only.
    expect((await request('/leads/export', 'rep')).status).toBe(403);
    expect((await request('/leads/export', 'manager')).status).toBe(200);
    await expect(
      service.save(
        actor('restricted'),
        'leads',
        { email: 'leak@example.test' },
        record.id,
      ),
    ).rejects.toMatchObject({ code: 'forbidden' });
    expect(
      (
        await service.save(
          actor('restricted'),
          'leads',
          { name: 'Permitted change' },
          record.id,
        )
      ).name,
    ).toBe('Permitted change');
    expect((await service.get(actor('rep'), 'leads', record.id)).email).toBe(
      'secret-canary@example.test',
    );
    expect(await service.canReadFile(actor('restricted'), 'private-file')).toBe(
      false,
    );
  });
  it('exposes the CRM roles per user to the Users page and keeps the last administrator', async ({
    onTestFinished,
  }) => {
    await authorization.permissionSets.create({
      key: 'member',
      title: 'Member',
      grants: [],
    });
    const scope = createCrmUserRoleScope(authorization);
    const connection = database.connection();
    // Role removal needs its own user: later tests rely on the shared sales
    // representatives retaining their access, including when an assertion fails.
    const userId = 'role-scope-user';
    await database
      .query()
      .insertInto('user')
      .values({
        id: userId,
        name: 'Role scope user',
        username: userId,
        email: `${userId}@example.test`,
      })
      .execute();
    onTestFinished(async () => {
      await scope.replace(userId, [], connection);
      await database
        .query()
        .deleteFrom('user')
        .where('id', '=', userId)
        .execute();
    });
    expect((await scope.options()).map((o) => o.value)).toEqual([
      'member',
      'crm-sales-representative',
      'crm-sales-manager',
      'root',
    ]);
    expect(await scope.get('rep', connection)).toEqual([
      'crm-sales-representative',
    ]);
    expect(await scope.findUserIds('crm-sales-manager', connection)).toEqual([
      'manager',
    ]);
    // The chosen roles replace the held ones; a user may hold several, and
    // their grants add up.
    await scope.replace(userId, 'crm-sales-manager', connection);
    expect(await scope.get(userId, connection)).toEqual(['crm-sales-manager']);
    await scope.replace(
      userId,
      ['crm-sales-manager', 'crm-sales-representative'],
      connection,
    );
    expect(await scope.get(userId, connection)).toEqual([
      'crm-sales-representative',
      'crm-sales-manager',
    ]);
    expect(
      (await service.users(actor('admin'))).find((u) => u.id === userId)?.roles,
    ).toEqual(['sales-representative', 'sales-manager']);
    expect(await capability(actor(userId), 'assign')).toBe(true);
    await scope.replace(userId, ['crm-sales-representative'], connection);
    expect(await scope.get(userId, connection)).toEqual([
      'crm-sales-representative',
    ]);
    await expect(
      scope.replace(userId, 'editor', connection),
    ).rejects.toMatchObject({ code: 'INVALID_ROLE_SCOPE_VALUE' });
    expect(scope.defaultValue).toEqual(['member']);
    await scope.replace(userId, ['member'], connection);
    expect(await scope.get(userId, connection)).toEqual(['member']);
    expect(await capability(actor(userId), 'assign')).toBe(false);
    await scope.replace(userId, [], connection);
    expect(await scope.get(userId, connection)).toEqual([]);
    expect(await capability(actor(userId), 'assign')).toBe(false);
    // The only administrator stays one, and stays enabled.
    await expect(
      scope.replace('admin', 'crm-sales-manager', connection),
    ).rejects.toMatchObject({ code: 'LAST_ADMINISTRATOR' });
    await expect(scope.replace('admin', [], connection)).rejects.toMatchObject({
      code: 'LAST_ADMINISTRATOR',
    });
    await expect(
      scope.assertCanDisable?.('admin', connection),
    ).rejects.toMatchObject({ code: 'LAST_ADMINISTRATOR' });
    // Deleting: never the last administrator, nor someone a CRM record still
    // names; someone else loses their CRM roles with the company.
    await expect(
      scope.assertCanDelete?.('admin', 'admin', connection),
    ).rejects.toMatchObject({ code: 'LAST_ADMINISTRATOR' });
    await service.save(actor('rep'), 'leads', {
      name: 'Held by rep',
      source: 'website',
    });
    await expect(
      scope.assertCanDelete?.('rep', 'admin', connection),
    ).rejects.toMatchObject({ code: 'USER_HAS_CRM_RECORDS' });
    await expect(
      scope.assertCanDelete?.('outsider', 'admin', connection),
    ).resolves.toBeUndefined();
    await expect(
      scope.assertCanDisable?.('rep', connection),
    ).resolves.toBeUndefined();
  });
});

describe('CRM skills', () => {
  // Puts both sales sets back as they were once the test ends, with their
  // grants in the same order, for the tests after it.
  const keepSalesSets = async (
    onTestFinished: (fn: () => Promise<void>) => void,
  ): Promise<void> => {
    const sets = await Promise.all(
      ['sales-representative', 'sales-manager'].map(
        async (role) =>
          (await authorization.permissionSets.get(roleKey(role)))!,
      ),
    );
    onTestFinished(async () => {
      for (const set of sets)
        await authorization.permissionSets.update(set.key, set);
    });
  };
  it('snapshots the current WhatsApp reply permission for a sales representative', async () => {
    const role = (await authorization.permissionSets.get(
      roleKey('sales-representative'),
    ))!;
    const allowed = () =>
      service.mutate(actor('rep'), (prepared) =>
        capability(prepared, 'sendWhatsApp'),
      );
    expect(await allowed()).toBe(true);
    try {
      await authorization.permissionSets.update(role.key, {
        ...role,
        grants: role.grants.filter(
          (grant) => grant.resource.id !== 'crm.sales',
        ),
      });
      await provisionCrm(authorization, database);
      expect(await allowed()).toBe(false);
    } finally {
      await authorization.permissionSets.update(role.key, role);
    }
  });

  it('gives existing sales roles the waiting-on-me page once', async ({
    onTestFinished,
  }) => {
    await keepSalesSets(onTestFinished);
    for (const role of ['sales-representative', 'sales-manager']) {
      const set = (await authorization.permissionSets.get(roleKey(role)))!;
      await authorization.permissionSets.update(set.key, {
        ...set,
        grants: set.grants.filter(
          (g) =>
            !(g.resource.type === 'page' && g.resource.id === 'crm-decisions'),
        ),
      });
    }
    // Without resetting the marker, an administrator's removal survives boot.
    await provisionCrm(authorization, database);
    for (const role of ['sales-representative', 'sales-manager'])
      expect(
        (await authorization.permissionSets.get(roleKey(role)))!.grants.some(
          (g) =>
            g.resource.type === 'page' && g.resource.id === 'crm-decisions',
        ),
      ).toBe(false);
    await database
      .query()
      .deleteFrom('crmSettings')
      .where('id', '=', 'crm-decisions-v1')
      .execute();
    await provisionCrm(authorization, database);
    for (const role of ['sales-representative', 'sales-manager'])
      expect(
        (await authorization.permissionSets.get(roleKey(role)))!.grants.some(
          (g) =>
            g.resource.type === 'page' && g.resource.id === 'crm-decisions',
        ),
      ).toBe(true);
  });

  it('gives existing sales roles mail once, and drops the removed notification page', async ({
    onTestFinished,
  }) => {
    await keepSalesSets(onTestFinished);
    for (const role of ['sales-representative', 'sales-manager']) {
      const set = (await authorization.permissionSets.get(roleKey(role)))!;
      await authorization.permissionSets.update(set.key, {
        ...set,
        grants: [
          ...set.grants.filter(
            (g) =>
              !(
                g.resource.type === 'page' && g.resource.id === 'mail.workspace'
              ),
          ),
          {
            resource: { type: 'page', id: 'crm-notifications' },
            actions: [{ action: 'access' }],
          },
        ],
      });
    }
    await database
      .query()
      .deleteFrom('crmSettings')
      .where('id', '=', 'crm-mail-v1')
      .execute();
    await provisionCrm(authorization, database);
    for (const role of ['sales-representative', 'sales-manager']) {
      const ids = (await authorization.permissionSets.get(
        roleKey(role),
      ))!.grants.flatMap((g) =>
        g.resource.type === 'page' ? [g.resource.id] : [],
      );
      expect(ids).toContain('mail.workspace');
      expect(ids).not.toContain('crm-notifications');
    }
    // A new installation's sets carry it from the start.
    expect(
      crmPermissionSet('sales-representative').grants.some(
        (g) => g.resource.type === 'page' && g.resource.id === 'mail.workspace',
      ),
    ).toBe(true);
  });

  it('takes the grant of the removed crm-actions page out of every set, and nothing else', async ({
    onTestFinished,
  }) => {
    await keepSalesSets(onTestFinished);
    const dead = pageGrant('crm-actions');
    const kept = pageGrant('crm-decisions');
    // It drops that page grant alone, and leaves a set without one as it is.
    expect(withoutActionsPageGrant([dead, kept])).toEqual([kept]);
    expect(withoutActionsPageGrant([kept])).toBeUndefined();
    // No route declares crm-actions any more, and exchange rates never had a
    // page (their history is a card of the settings page).
    expect(crmPages.map((page) => page.name)).not.toContain('crm-actions');
    expect(crmPages.map((page) => page.name)).not.toContain(
      'crm-exchangeRates',
    );
    // An installation from before: every set still holds the dead grant.
    for (const role of ['sales-representative', 'sales-manager']) {
      const set = (await authorization.permissionSets.get(roleKey(role)))!;
      await authorization.permissionSets.update(set.key, {
        ...set,
        grants: [dead, ...set.grants],
      });
    }
    const customKey = `dead-page-${randomUUID()}`;
    await authorization.permissionSets.create({
      key: customKey,
      title: 'Dead page',
      grants: [dead, kept],
    });
    onTestFinished(async () => {
      if (await authorization.permissionSets.get(customKey))
        await authorization.permissionSets.delete(customKey);
    });
    await database
      .query()
      .deleteFrom('crmSettings')
      .where('id', '=', 'crm-actions-removed-v1')
      .execute();
    await provisionCrm(authorization, database);
    for (const key of [
      roleKey('sales-representative'),
      roleKey('sales-manager'),
      customKey,
    ]) {
      const ids = (await authorization.permissionSets.get(key))!.grants.map(
        (g) => `${g.resource.type}:${g.resource.id}`,
      );
      expect(ids).not.toContain('page:crm-actions');
      expect(ids).toContain('page:crm-decisions');
    }
    // The marker is recorded, so a later boot leaves an administrator's
    // grants alone.
    expect(
      await database
        .query()
        .selectFrom('crmSettings')
        .select('id')
        .where('id', '=', 'crm-actions-removed-v1')
        .executeTakeFirst(),
    ).toBeDefined();
  });

  it('boots on when another instance recorded a migration marker first', async () => {
    const id = `concurrent-marker-${randomUUID()}`;
    await recordMarker(database, id);
    // The second instance's insert loses the primary-key race: the conflict
    // is the other instance's marker, not a failure.
    await expect(recordMarker(database, id)).resolves.toBeUndefined();
    expect(
      await database
        .query()
        .selectFrom('crmSettings')
        .select('id')
        .where('id', '=', id)
        .execute(),
    ).toHaveLength(1);
    await database
      .query()
      .deleteFrom('crmSettings')
      .where('id', '=', id)
      .execute();
  });

  it('gives existing sales roles the sales documents, products and payments once', async ({
    onTestFinished,
  }) => {
    await keepSalesSets(onTestFinished);
    const added = ['salesDocuments', 'products', 'payments'] as const;
    const named = (
      grants: readonly { resource: { type: string; id: string } }[],
    ) => grants.map((g) => `${g.resource.type}:${g.resource.id}`);
    // An installation from before these objects: their grants taken out.
    for (const role of ['sales-representative', 'sales-manager']) {
      const set = (await authorization.permissionSets.get(roleKey(role)))!;
      await authorization.permissionSets.update(set.key, {
        ...set,
        grants: set.grants.filter(
          (g) =>
            !(
              (g.resource.type === 'composite' || g.resource.type === 'page') &&
              added.some((entity) =>
                [`crm.${entity}`, `crm-${entity}`].includes(g.resource.id),
              )
            ),
        ),
      });
    }
    await database
      .query()
      .deleteFrom('crmSettings')
      .where('id', '=', 'crm-sales-documents-v1')
      .execute();
    await provisionCrm(authorization, database);
    for (const [role, manager] of [
      ['sales-representative', false],
      ['sales-manager', true],
    ] as const) {
      const set = (await authorization.permissionSets.get(roleKey(role)))!;
      const ids = named(set.grants);
      for (const entity of added) {
        expect(ids).toContain(`composite:crm.${entity}`);
        expect(ids).toContain(`page:crm-${entity}`);
        const grant = set.grants.find(
          (g) =>
            g.resource.type === 'composite' &&
            g.resource.id === `crm.${entity}`,
        )!;
        expect(grant.actions.map((a) => a.action)).toEqual(
          manager
            ? ['view', 'create', 'edit', 'delete']
            : ['view', 'create', 'edit'],
        );
        expect(
          (
            grant.actions.find((a) => a.action === 'edit')!.policy as {
              scopes?: Record<string, unknown>;
            }
          ).scopes?.records,
        ).toBe(manager ? 'allRecords' : 'recordsIOwn');
      }
      // Exchange rates are settings data, edited on the settings page: no
      // sales set holds them.
      expect(ids).not.toContain('composite:crm.exchangeRates');
      expect(ids).not.toContain('page:crm-exchangeRates');
      // Nothing is added twice.
      expect(salesDocumentGrants(set.grants, role)).toBeUndefined();
    }
    // The marker keeps later boots from changing an administrator's edits.
    const rep = named(
      (await authorization.permissionSets.get(roleKey('sales-representative')))!
        .grants,
    );
    await provisionCrm(authorization, database);
    expect(
      named(
        (await authorization.permissionSets.get(
          roleKey('sales-representative'),
        ))!.grants,
      ),
    ).toEqual(rep);
  });

  it('takes the removed sales skills page and its editing out of every set', () => {
    const page = pageGrant('crm-skills');
    const kept = pageGrant('crm-decisions');
    const sales = salesGrant('assign', 'export');
    expect(
      withoutSkillGrants([
        page,
        kept,
        {
          ...sales,
          actions: [...sales.actions, { action: 'manageSkills' }],
        },
        {
          resource: { type: 'composite', id: 'crm.sales' },
          actions: [{ action: 'manageSkills' }],
        },
      ]),
    ).toEqual([kept, sales]);
    // A set with neither is left as it is.
    expect(withoutSkillGrants([kept, sales])).toBeUndefined();
  });
});
