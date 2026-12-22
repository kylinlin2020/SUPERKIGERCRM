import {
  defineMigration,
  type MigrationContext,
  type MigrationDefinition,
} from '@nocobase/db';

// The product catalog a sales document's lines can be taken from
// (server/providers/crm/schema.ts, products): a product identified by its
// SKU, with its specification, customs code, unit of measure, currency and
// unit price, a description and whether it is still offered. Its SKU is
// unique, which the index keeps; the service answers a second one as a
// conflict on the field.
//
// The unit price is double, not decimal, as the documents' amounts are: the
// service accepts and stores JavaScript numbers exactly and bounds them
// (finite, 0 … 1e14), while a fixed scale would round what it accepted.
const migration: MigrationDefinition = defineMigration({
  name: '202612190005_crm_products',
  async up({ builder }: MigrationContext): Promise<void> {
    await builder.createCollection('crmProducts', (c) => {
      c.string('id', { length: 36, nullable: false });
      c.primary('id');
      // The display name.
      c.string('name', { nullable: false });
      c.string('ownerId', { length: 64, nullable: false });
      c.index('ownerId');
      c.string('createdById', { length: 64, nullable: false });
      c.datetimeTz('createdAt', { nullable: false });
      c.datetimeTz('updatedAt', { nullable: false });
      // The stock-keeping unit identifies the product.
      c.string('sku', { nullable: false });
      c.unique('sku');
      c.string('spec');
      // A customs code and a unit of measure (PCS, SET, KG) are short
      // labels: the service checks their length too.
      c.string('hsCode', { length: 20 });
      c.string('unit', { length: 20 });
      c.string('currency', { length: 3, nullable: false });
      c.double('unitPrice', { nullable: false });
      c.text('description');
      c.boolean('active', { nullable: false, defaultValue: true });
    });
  },
  async down({ builder }: MigrationContext): Promise<void> {
    await builder.dropCollection('crmProducts');
  },
});

export default migration;
