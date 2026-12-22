import {
  defineMigration,
  type MigrationContext,
  type MigrationDefinition,
} from '@nocobase/db';

// The exchange rate history (server/providers/crm/schema.ts, exchangeRates):
// one rate of a currency against the base currency from its effective date,
// where it came from and a note. The service reads the latest record of each
// currency effective today in its exchangeRates (service.ts); the settings'
// rates stand for a currency with no record.
//
// The rate is double, not decimal, as the documents' amounts are: the service
// accepts and stores JavaScript numbers exactly and bounds them (finite,
// above 0 up to 1e9), while a fixed scale would round what it accepted.
const migration: MigrationDefinition = defineMigration({
  name: '202612190007_crm_exchange_rates',
  async up({ builder }: MigrationContext): Promise<void> {
    await builder.createCollection('crmExchangeRates', (c) => {
      c.string('id', { length: 36, nullable: false });
      c.primary('id');
      // The display name.
      c.string('name', { nullable: false });
      c.string('ownerId', { length: 64, nullable: false });
      c.index('ownerId');
      c.string('createdById', { length: 64, nullable: false });
      c.datetimeTz('createdAt', { nullable: false });
      c.datetimeTz('updatedAt', { nullable: false });
      c.string('currency', { length: 3, nullable: false });
      c.double('rate', { nullable: false });
      // The day the rate takes effect, kept as a date at midnight UTC like
      // every date field.
      c.datetimeTz('effectiveAt', { nullable: false });
      // Reading a currency's latest rate up to a day orders exactly this
      // pair.
      c.index(['currency', 'effectiveAt'], {
        name: 'crm_exchange_rates_currency',
      });
      // Where it came from (manual, PBOC, a bank) and a note.
      c.string('source');
      c.text('note');
    });
  },
  async down({ builder }: MigrationContext): Promise<void> {
    await builder.dropCollection('crmExchangeRates');
  },
});

export default migration;
