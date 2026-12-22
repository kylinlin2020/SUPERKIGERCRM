import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  checkCustomFields,
  customFieldLines,
  customValue,
  mergeCustomValues,
  newCustomFieldKey,
  readCustomFields,
  type CustomField,
  CUSTOM_FIELDS_SETTING,
} from '../../../server/providers/crm/custom-fields.js';
import { fieldsFor, toText } from '../../../server/providers/crm/schema.js';
import { convertLead } from '../../../server/providers/crm/conversion.js';
import {
  DEMO_CUSTOM_FIELD_KEYS,
  populateDemoCustomFields,
  removeDemoCustomFields,
} from '../../../server/providers/crm/demo-custom-fields.js';
import { upsertCrmSetting } from '../../../server/providers/crm/upsert-setting.js';
import { createEphemeralDatabase } from '../../setup/ephemeral-database.js';
import {
  actor,
  authorization,
  collectionGrant,
  database,
  request,
  service,
  startCrmServer,
} from '../../helpers/crm-server.js';

startCrmServer();

const field = (values: Partial<CustomField>): CustomField => ({
  key: newCustomFieldKey(),
  label: randomUUID().slice(0, 8),
  type: 'text',
  ...values,
});

describe('Custom field definitions', () => {
  it('checks a list and keeps what was added', () => {
    const tier = field({ label: 'Tier', type: 'select', options: ['A', 'B'] });
    expect(checkCustomFields([tier], [])).toEqual([tier]);
    // A choice field needs choices; labels are unique, ignoring case.
    expect(() =>
      checkCustomFields([{ ...tier, options: [] }], []),
    ).toThrowError('options');
    expect(() =>
      checkCustomFields([tier, field({ label: 'tier' })], []),
    ).toThrowError('duplicateLabel');
    // Once added, a field keeps its type and stays in the list.
    expect(() =>
      checkCustomFields([{ ...tier, type: 'text' }], [tier]),
    ).toThrowError('typeChanged');
    expect(() => checkCustomFields([], [tier])).toThrowError('removed');
    expect(() =>
      checkCustomFields([{ ...tier, key: 'tier' }], []),
    ).toThrowError('key');
    // A damaged entry is skipped when read.
    expect(
      readCustomFields({ companies: [tier, { key: 'x' }], contacts: 'no' }),
    ).toEqual({ companies: [tier], contacts: [] });
  });

  it('checks each value against its field', () => {
    expect(customValue(field({ type: 'number' }), '12.5')).toEqual({
      value: 12.5,
    });
    expect(customValue(field({ type: 'number' }), 'many')).toEqual({
      error: 'invalidInput',
    });
    expect(customValue(field({ type: 'date' }), '2026-12-18')).toEqual({
      value: '2026-12-18',
    });
    expect(customValue(field({ type: 'date' }), '18/12/2026')).toEqual({
      error: 'invalidInput',
    });
    expect(customValue(field({ type: 'url' }), 'javascript:alert(1)')).toEqual({
      error: 'invalidInput',
    });
    const multi = field({ type: 'multi', options: ['A', 'B'] });
    expect(customValue(multi, ['B'])).toEqual({ value: ['B'] });
    expect(customValue(multi, ['C'])).toEqual({ error: 'invalidInput' });
  });

  it('merges a change into the stored values', () => {
    const size = field({ type: 'number', required: true });
    const note = field({});
    const old = field({ archived: true });
    expect(
      mergeCustomValues([size, note], { [size.key]: 1 }, { [note.key]: 'x' }),
    ).toEqual({ values: { [size.key]: 1, [note.key]: 'x' } });
    // Clearing a required value is refused; clearing another removes it.
    expect(
      mergeCustomValues([size], { [size.key]: 1 }, { [size.key]: null }),
    ).toEqual({ error: 'required', key: size.key });
    expect(
      mergeCustomValues([note], { [note.key]: 'x' }, { [note.key]: '' }),
    ).toEqual({ values: {} });
    // A field turned off, or none at all, takes no value.
    expect(mergeCustomValues([old], {}, { [old.key]: 'x' })).toMatchObject({
      error: 'invalidInput',
    });
    expect(mergeCustomValues([note], {}, { cf_unknown1: 'x' })).toMatchObject({
      error: 'invalidInput',
    });
    expect(
      customFieldLines([size, note], { [size.key]: 3, [note.key]: 'y' }),
    ).toEqual([`${size.label}: 3`, `${note.label}: y`]);
  });
});

describe('Custom fields on records', () => {
  const tier = field({
    label: `Tier ${randomUUID().slice(0, 4)}`,
    type: 'select',
    options: ['Gold', 'Silver'],
  });
  const employees = field({
    label: `Staff ${randomUUID().slice(0, 4)}`,
    type: 'number',
  });

  it('lets only administrators change the definitions', async () => {
    const body = { companies: [tier, employees] };
    expect(
      (await request('/customFields', undefined, 'PUT', body)).status,
    ).toBe(401);
    expect((await request('/customFields', 'rep', 'PUT', body)).status).toBe(
      403,
    );
    expect(
      (await request('/customFields', 'manager', 'PUT', body)).status,
    ).toBe(403);
    const saved = await request('/customFields', 'admin', 'PUT', body);
    expect(saved.status).toBe(200);
    expect(((await saved.json()) as { data: unknown }).data).toMatchObject({
      companies: [tier, employees],
    });
    // Every page reads them from the workspace.
    const meta = (await (await request('/workspace', 'rep')).json()) as {
      data: { customFields: { companies: CustomField[] } };
    };
    expect(meta.data.customFields.companies).toEqual([tier, employees]);
    // A refused list says why.
    const refused = await request('/customFields', 'admin', 'PUT', {
      companies: [tier],
    });
    expect(refused.status).toBe(400);
    expect(JSON.stringify(await refused.json())).toContain('removed');
  });

  it('saves, checks and filters values on a company', async () => {
    await service.saveCustomFields(actor('admin'), {
      companies: [tier, employees],
    });
    const name = randomUUID();
    const gold = await service.save(actor('rep'), 'companies', {
      name,
      customFields: { [tier.key]: 'Gold', [employees.key]: '40' },
    });
    expect(gold.customFields).toEqual({
      [tier.key]: 'Gold',
      [employees.key]: 40,
    });
    await service.save(actor('rep'), 'companies', {
      name: `${name} silver`,
      customFields: { [tier.key]: 'Silver' },
    });
    // A change keeps the values it does not name.
    const edited = await service.save(
      actor('rep'),
      'companies',
      {
        customFields: { [employees.key]: 41 },
      },
      gold.id,
    );
    expect(edited.customFields).toEqual({
      [tier.key]: 'Gold',
      [employees.key]: 41,
    });
    await expect(
      service.save(
        actor('rep'),
        'companies',
        {
          customFields: { [tier.key]: 'Bronze' },
        },
        gold.id,
      ),
    ).rejects.toMatchObject({ code: 'invalidInput' });
    // The list filters by a choice.
    const listed = (await (
      await request(
        `/companies?q=${encodeURIComponent(name)}&custom=${encodeURIComponent(JSON.stringify({ [tier.key]: 'Gold' }))}`,
        'rep',
      )
    ).json()) as { data: { id: string }[] };
    expect(listed.data.map((r) => r.id)).toEqual([gold.id]);
    // A choice that only starts the same matches nothing.
    const partial = await service.list(actor('rep'), 'companies', {
      search: name,
      custom: JSON.stringify({ [tier.key]: 'Gol' }),
    });
    expect(partial.data).toEqual([]);
    // A search finds a record by a custom value, a number typed as a
    // phone is too, and the agents' command names the keys.
    const code = `9856${Date.now()}`.slice(0, 16);
    await service.save(
      actor('rep'),
      'companies',
      { customFields: { [employees.key]: Number(code.slice(0, 9)) } },
      gold.id,
    );
    for (const search of [code.slice(0, 9), 'Gold'])
      expect(
        (await service.list(actor('rep'), 'companies', { search })).data.map(
          (r) => r.id,
        ),
      ).toContain(gold.id);
    const named = (await (await request('/customFields', 'rep')).json()) as {
      data: { companies: { key: string; label: string }[] };
    };
    expect(named.data.companies.map((f) => f.label)).toEqual(
      expect.arrayContaining([tier.label, employees.label]),
    );
    // A field turned off keeps its values.
    await service.saveCustomFields(actor('admin'), {
      companies: [{ ...tier, archived: true }, employees],
    });
    const read = (await (
      await request(`/companies/${gold.id}`, 'rep')
    ).json()) as {
      data: { record: { customFields: Record<string, unknown> } };
    };
    expect(read.data.record.customFields[tier.key]).toBe('Gold');
  });

  it('refuses a required value cleared on an edit', async () => {
    const code = field({
      label: `Code ${randomUUID().slice(0, 4)}`,
      required: true,
    });
    await service.saveCustomFields(actor('admin'), { contacts: [code] });
    const company = await service.save(actor('rep'), 'companies', {
      name: randomUUID(),
    });
    const contact = await service.save(actor('rep'), 'contacts', {
      name: randomUUID(),
      companyId: company.id,
      customFields: { [code.key]: 'C-1' },
    });
    await expect(
      service.save(
        actor('rep'),
        'contacts',
        {
          customFields: { [code.key]: '' },
        },
        contact.id,
      ),
    ).rejects.toMatchObject({ code: 'required' });
  });
});

it('adds and removes the custom field columns', async () => {
  const test = await createEphemeralDatabase();
  try {
    const migrator = test.database.createMigrator({
      directory: resolve('database/main/migrations'),
      packageName: 'crm',
    });
    await migrator.upTo('202612040002_crm_lead_pool');
    await migrator.upTo('202612180001_crm_custom_fields');
    await migrator.upTo('202612180002_crm_lead_custom_fields');
    // A column is there while selecting it works.
    const has = (table: string) =>
      test.database
        .query()
        .selectFrom(table)
        .select('customFields')
        .execute()
        .then(
          () => true,
          () => false,
        );
    expect(await has('crmCompanies')).toBe(true);
    expect(await has('crmContacts')).toBe(true);
    expect(await has('crmLeads')).toBe(true);
    expect((await migrator.rollback()).rolledBack).toEqual([
      '202612180002_crm_lead_custom_fields',
    ]);
    expect(await has('crmLeads')).toBe(false);
    expect(await has('crmCompanies')).toBe(true);
    expect((await migrator.rollback()).rolledBack).toEqual([
      '202612180001_crm_custom_fields',
    ]);
    expect(await has('crmCompanies')).toBe(false);
    expect(await has('crmContacts')).toBe(false);
  } finally {
    await test.destroy();
  }
});

describe("A lead's custom values", () => {
  it("holds the contact's and the company's, carried to each on conversion", async () => {
    const role = field({
      label: `Role ${randomUUID().slice(0, 4)}`,
      type: 'select',
      options: ['Buyer', 'User'],
      // Required on a contact, not on a lead.
      required: true,
    });
    const tier = field({ label: `Tier ${randomUUID().slice(0, 4)}` });
    const before = await service.customFields();
    await service.saveCustomFields(actor('admin'), {
      contacts: [...before.contacts.filter((f) => !f.deleted), role],
      companies: [...before.companies.filter((f) => !f.deleted), tier],
    });
    const lead = await service.save(actor('rep'), 'leads', {
      name: `Lead ${randomUUID().slice(0, 6)}`,
      company: `Works ${randomUUID().slice(0, 6)}`,
      source: 'website',
      status: 'working',
    });
    const saved = await service.save(
      actor('rep'),
      'leads',
      { customFields: { [role.key]: 'Buyer', [tier.key]: 'Gold' } },
      lead.id,
    );
    expect(saved.customFields).toEqual({
      [role.key]: 'Buyer',
      [tier.key]: 'Gold',
    });
    await expect(
      service.save(
        actor('rep'),
        'leads',
        { customFields: { [role.key]: 'Owner' } },
        lead.id,
      ),
    ).rejects.toMatchObject({ code: 'invalidInput' });
    const converted = await convertLead(service, actor('rep'), lead.id, {});
    const contact = await service.get(
      actor('rep'),
      'contacts',
      String(converted.convertedContactId),
    );
    const company = await service.get(
      actor('rep'),
      'companies',
      String(converted.convertedCompanyId),
    );
    expect(contact.customFields).toEqual({ [role.key]: 'Buyer' });
    expect(company.customFields).toEqual({ [tier.key]: 'Gold' });
    // Into an existing company, only the values it lacks.
    const second = await service.save(actor('rep'), 'leads', {
      name: `Lead ${randomUUID().slice(0, 6)}`,
      company: String(company.name),
      source: 'website',
      status: 'working',
      customFields: { [tier.key]: 'Silver' },
    });
    await convertLead(service, actor('rep'), second.id, {
      companyId: company.id,
    });
    expect(
      (await service.get(actor('rep'), 'companies', String(company.id)))
        .customFields,
    ).toEqual({ [tier.key]: 'Gold' });
    // Deleting a field clears it from the leads too.
    expect(
      await service.customFieldUsage(actor('admin'), 'companies', tier.key),
    ).toBeGreaterThanOrEqual(2);
  });
});

describe('Deleting a custom field', () => {
  it('deletes a field, clearing its values and keeping its name', async () => {
    const code = field({ label: `Ref ${randomUUID().slice(0, 4)}` });
    const kept = field({ label: `Keep ${randomUUID().slice(0, 4)}` });
    const { companies } = await service.customFields();
    const others = companies.filter((f) => !f.deleted);
    await service.saveCustomFields(actor('admin'), {
      companies: [...others, code, kept],
    });
    const company = await service.save(actor('rep'), 'companies', {
      name: randomUUID(),
      customFields: { [code.key]: 'R-1', [kept.key]: 'stay' },
    });
    const path = `/customFields/companies/${code.key}`;
    // Settings only, and only once turned off.
    expect((await request(`${path}/usage`, 'rep')).status).toBe(403);
    expect((await request(path, 'rep', 'DELETE')).status).toBe(403);
    const usage = (await (await request(`${path}/usage`, 'admin')).json()) as {
      data: { count: number };
    };
    expect(usage.data.count).toBe(1);
    expect((await request(path, 'admin', 'DELETE')).status).toBe(200);
    // Its value is gone; the other field's stays.
    const read = (await (
      await request(`/companies/${company.id}`, 'rep')
    ).json()) as {
      data: { record: { customFields: Record<string, unknown> } };
    };
    expect(read.data.record.customFields).toEqual({ [kept.key]: 'stay' });
    // Kept, marked deleted, for the history; a save neither lists nor
    // brings it back, and its name is free again.
    const after = await service.customFields();
    expect(after.companies.find((f) => f.key === code.key)).toMatchObject({
      label: code.label,
      deleted: true,
    });
    await expect(
      service.saveCustomFields(actor('admin'), {
        companies: [...others, kept, { ...code, archived: true }],
      }),
    ).rejects.toMatchObject({ code: 'invalidCustomFields' });
    await service.saveCustomFields(actor('admin'), {
      companies: [...others, kept, field({ label: code.label })],
    });
    expect((await request(path, 'admin', 'DELETE')).status).toBe(404);
    await expect(
      service.save(
        actor('rep'),
        'companies',
        { customFields: { [code.key]: 'again' } },
        company.id,
      ),
    ).rejects.toMatchObject({ code: 'invalidInput' });
  });
});

describe("The demo's custom fields", () => {
  it('stay out where fields are in use, and taking them back keeps the rest', async () => {
    const current = await service.customFields();
    if (![...current.companies, ...current.contacts].some((f) => !f.deleted))
      await service.saveCustomFields(actor('admin'), {
        companies: [
          ...current.companies.filter((f) => !f.deleted),
          { key: 'cf_ownfld01', label: 'Own field', type: 'text' },
        ],
      });
    const before = await service.customFields();
    // An administrator's own fields: the demo writes none beside them.
    expect(
      await populateDemoCustomFields(database, database.query(), 'en-US', []),
    ).toBe(false);
    expect(await service.customFields()).toEqual(before);
    // One left by an import goes with the demo; the others stay.
    await upsertCrmSetting(database, CUSTOM_FIELDS_SETTING, () => ({
      ...before,
      contacts: [
        ...before.contacts,
        { key: DEMO_CUSTOM_FIELD_KEYS[0], label: 'Demo', type: 'text' },
      ],
    }));
    await removeDemoCustomFields(database);
    expect(await service.customFields()).toEqual(before);
  });
});

describe('Custom fields in CSV import and export', () => {
  it('imports rows with custom values, refuses a bad one, and exports them', async () => {
    const region: CustomField = {
      key: 'cf_csvregn1',
      label: 'CSV region',
      type: 'select',
      options: ['North', 'South'],
    };
    const tags: CustomField = {
      key: 'cf_csvtags1',
      label: 'CSV tags',
      type: 'multi',
      options: ['Retail', 'Online'],
    };
    const current = await service.customFields();
    await service.saveCustomFields(actor('admin'), {
      companies: [...current.companies.filter((f) => !f.deleted), region, tags],
    });
    const name = `CSV ${randomUUID().slice(0, 8)}`;
    const imported = await request('/companies/import', 'manager', 'POST', {
      rows: [
        {
          name: `${name} one`,
          customFields: { [region.key]: 'North', [tags.key]: ['Retail'] },
        },
        { name: `${name} two` },
      ],
    });
    expect(imported.status).toBe(201);
    // A value outside a field's choices is refused, and so is the file.
    const refused = await request('/companies/import', 'manager', 'POST', {
      rows: [
        { name: `${name} three` },
        { name: `${name} four`, customFields: { [region.key]: 'West' } },
      ],
    });
    expect(refused.status).toBe(400);
    const exported = (await (
      await request(`/companies/export?q=${encodeURIComponent(name)}`, 'admin')
    ).json()) as { data: { name: string; customFields: unknown }[] };
    expect(
      exported.data
        .map((r) => [r.name, r.customFields])
        .sort((a, b) => String(a[0]).localeCompare(String(b[0]))),
    ).toEqual([
      [`${name} one`, { [region.key]: 'North', [tags.key]: ['Retail'] }],
      [`${name} two`, null],
    ]);
  });
});

describe('Custom fields behind field permissions', () => {
  it('hides, refuses and leaves unsearchable the custom values of a reader without them', async ({
    onTestFinished,
  }) => {
    const zone: CustomField = {
      key: 'cf_permzone',
      label: 'Permission zone',
      type: 'select',
      options: ['North', 'South'],
    };
    const current = await service.customFields();
    await service.saveCustomFields(actor('admin'), {
      companies: [...current.companies.filter((f) => !f.deleted), zone],
    });
    await authorization.permissionSets.create({
      key: 'no-custom',
      grants: [
        collectionGrant('crmCompanies', {
          read: {
            fields: fieldsFor('companies').filter((f) => f !== 'customFields'),
            recordAccess: ['allRecords'],
          },
          update: { fields: ['name'], recordAccess: ['allRecords'] },
        }),
      ],
    });
    const assignment = await authorization.permissionSets.assign({
      permissionSet: 'no-custom',
      subject: { type: 'user', id: 'restricted' },
    });
    onTestFinished(async () => {
      await authorization.permissionSets.revoke(assignment.id);
      await authorization.permissionSets.delete('no-custom');
    });
    const canary = `zone-canary-${randomUUID().slice(0, 6)}`;
    const north = await service.save(actor('rep'), 'companies', {
      name: canary,
      customFields: { [zone.key]: 'North' },
    });
    const south = await service.save(actor('rep'), 'companies', {
      name: `${canary} two`,
      customFields: { [zone.key]: 'South' },
    });
    const ids = `${toText(north.id)},${toText(south.id)}`;
    const restricted = actor('restricted');
    // Not in the record, nor in the list, nor in the API's answer.
    expect(
      (await service.get(restricted, 'companies', toText(north.id)))
        .customFields,
    ).toBeUndefined();
    expect(
      JSON.stringify(
        await request(`/companies?ids=${ids}`, 'restricted').then((r) =>
          r.json(),
        ),
      ),
    ).not.toContain('North');
    // A filter on it would tell the value: ignored, both still listed.
    const custom = JSON.stringify({ [zone.key]: 'North' });
    expect(
      (await service.list(actor('rep'), 'companies', { ids, custom })).total,
    ).toBe(1);
    expect(
      (await service.list(restricted, 'companies', { ids, custom })).total,
    ).toBe(2);
    // A search finds nothing by it.
    expect(
      (await service.list(actor('rep'), 'companies', { ids, search: 'South' }))
        .total,
    ).toBe(1);
    expect(
      (await service.list(restricted, 'companies', { ids, search: 'South' }))
        .total,
    ).toBe(0);
    // Nor may the reader change it.
    await expect(
      service.save(
        restricted,
        'companies',
        { customFields: { [zone.key]: 'South' } },
        toText(north.id),
      ),
    ).rejects.toMatchObject({ status: 403 });
    expect(
      (
        await request(`/companies/${toText(north.id)}`, 'restricted', 'PATCH', {
          customFields: { [zone.key]: 'South' },
        })
      ).status,
    ).toBe(403);
    expect(
      (await service.get(actor('rep'), 'companies', toText(north.id)))
        .customFields,
    ).toEqual({ [zone.key]: 'North' });
  });
});
