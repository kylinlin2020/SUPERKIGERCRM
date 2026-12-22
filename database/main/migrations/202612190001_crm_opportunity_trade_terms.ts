import {
  defineMigration,
  type MigrationContext,
  type MigrationDefinition,
} from '@nocobase/db';

// The trade terms of an opportunity (server/providers/crm/schema.ts): the
// Incoterms 2020 rule it is quoted under, how it is paid (T/T, L/C, ...) and
// when the goods are expected to ship. All optional.
//
// expectedShipDate is datetimeTz, as every CRM timestamp written by the
// application is (202609150001_crm_datetime_tz): the service stores dates as
// zoned ISO instants, which a naive datetime column refuses.
const migration: MigrationDefinition = defineMigration({
  name: '202612190001_crm_opportunity_trade_terms',
  async up({ builder }: MigrationContext): Promise<void> {
    await builder.alterCollection('crmOpportunities', (collection) => {
      collection.string('incoterms').nullable();
      collection.string('paymentTerms').nullable();
      collection.datetimeTz('expectedShipDate').nullable();
    });
  },
  async down({ builder }: MigrationContext): Promise<void> {
    await builder.alterCollection('crmOpportunities', (collection) => {
      collection.dropField('expectedShipDate');
      collection.dropField('paymentTerms');
      collection.dropField('incoterms');
    });
  },
});

export default migration;
