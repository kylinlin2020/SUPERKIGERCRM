import path from 'node:path';
import { describeMigration } from '@nocobase/app-testing/server';
import { describe, expect, it } from 'vitest';
import { toText } from '../../../server/providers/crm/schema.js';
import { actor, service, startCrmServer } from '../../helpers/crm-server.js';

startCrmServer();

const tradeFields = ['incoterms', 'paymentTerms', 'expectedShipDate'] as const;
const day = (value: unknown): string => toText(value).slice(0, 10);

describeMigration('202612190001_crm_opportunity_trade_terms', {
  sources: [
    {
      packageName: 'crm-trade-terms-test',
      directory: path.resolve(
        import.meta.dirname,
        '../../../database/main/migrations',
      ),
    },
  ],
  // A deal that exists before the fields do: the migration only adds
  // columns, so the row must survive it and, rolled back, stay without them.
  before: async ({ connection }) => {
    const at = new Date().toISOString();
    await connection.query
      .insertInto('crmOpportunities')
      .values({
        id: 'trade-terms',
        name: 'Trade terms',
        companyId: 'company',
        ownerId: 'rep',
        createdById: 'rep',
        createdAt: at,
        updatedAt: at,
        stage: 'contact',
        source: 'website',
      })
      .execute();
  },
  up: async ({ connection, expectCollection }) => {
    for (const name of tradeFields)
      await expectCollection('crmOpportunities').toHaveField(name, {
        nullable: true,
      });
    const read = () =>
      connection.query
        .selectFrom('crmOpportunities')
        .select([...tradeFields])
        .where('id', '=', 'trade-terms')
        .executeTakeFirstOrThrow();
    // An existing row takes them empty. They were dropped by the rollback
    // before a reapply, so this holds on both runs.
    expect(await read()).toEqual({
      incoterms: null,
      paymentTerms: null,
      expectedShipDate: null,
    });
    const ship = new Date('2026-12-31T00:00:00.000Z');
    await connection.query
      .updateTable('crmOpportunities')
      .set({ incoterms: 'FOB', paymentTerms: 'T/T', expectedShipDate: ship })
      .where('id', '=', 'trade-terms')
      .execute();
    const saved = await read();
    expect(saved.incoterms).toBe('FOB');
    expect(saved.paymentTerms).toBe('T/T');
    expect(new Date(toText(saved.expectedShipDate)).toISOString()).toBe(
      ship.toISOString(),
    );
  },
  down: async ({ expectCollection }) => {
    for (const name of tradeFields)
      await expectCollection('crmOpportunities').not.toHaveField(name);
  },
});

describe('opportunity trade terms', () => {
  it('saves and reads the Incoterms rule, payment terms and expected ship date', async () => {
    const company = await service.save(actor('rep'), 'companies', {
      name: 'Trade Co',
    });
    const deal = await service.save(actor('rep'), 'opportunities', {
      name: 'Trade deal',
      companyId: company.id,
      incoterms: 'CIF',
      paymentTerms: 'L/C at sight',
      expectedShipDate: '2027-01-15',
    });
    expect(deal).toMatchObject({
      incoterms: 'CIF',
      paymentTerms: 'L/C at sight',
    });
    expect(day(deal.expectedShipDate)).toBe('2027-01-15');
    const read = await service.get(
      actor('rep'),
      'opportunities',
      toText(deal.id),
    );
    expect(read).toMatchObject({
      incoterms: 'CIF',
      paymentTerms: 'L/C at sight',
    });
    expect(day(read.expectedShipDate)).toBe('2027-01-15');
    // Not an Incoterms rule, not a date: refused by the field.
    await expect(
      service.save(
        actor('rep'),
        'opportunities',
        { incoterms: 'XYZ' },
        toText(deal.id),
      ),
    ).rejects.toMatchObject({ code: 'invalidInput', field: 'incoterms' });
    await expect(
      service.save(
        actor('rep'),
        'opportunities',
        { expectedShipDate: 'not-a-date' },
        toText(deal.id),
      ),
    ).rejects.toMatchObject({
      code: 'invalidInput',
      field: 'expectedShipDate',
    });
    // All three are optional, so they clear.
    const cleared = await service.save(
      actor('rep'),
      'opportunities',
      { incoterms: null, paymentTerms: null, expectedShipDate: null },
      toText(deal.id),
    );
    expect(cleared).toMatchObject({
      incoterms: null,
      paymentTerms: null,
      expectedShipDate: null,
    });
  });
});
