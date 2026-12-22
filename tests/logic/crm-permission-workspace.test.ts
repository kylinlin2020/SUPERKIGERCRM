// The role editor shows only the business operations the application opts
// into (client/pages/settings/permission-workspace.ts), so
// every operation the CRM registers on the server has to be listed there, or
// an administrator can no longer grant or see it.
import { expect, it } from 'vitest';
import { permissionWorkspaceSelection } from '../../client/pages/settings/permission-workspace.js';
import {
  CRM_SALES_RESOURCE,
  capabilityActions,
  entityActions,
  entityResourceName,
} from '../../server/providers/crm/resources.js';
import { entities } from '../../server/providers/crm/schema.js';

function selected(id: string) {
  return permissionWorkspaceSelection.business.find(
    (entry) => entry.type === 'composite' && entry.id === id,
  )?.actions;
}

it("lists every object's operations", () => {
  for (const entity of entities)
    expect(selected(entityResourceName(entity))).toEqual([...entityActions]);
});

it('lists every sales capability', () => {
  expect(selected(CRM_SALES_RESOURCE)).toEqual([...capabilityActions]);
});

// The exchange rate history is a settings card, not a page, but its records
// are an object of their own, written through the standard record API.
it('lists the exchange rates object', () => {
  expect(selected('crm.exchangeRates')).toEqual([
    'view',
    'create',
    'edit',
    'delete',
  ]);
});
