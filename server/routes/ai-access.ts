import type { MiddlewareHandler } from 'hono';
import {
  capability,
  conditions,
  type Actor,
} from '../providers/crm/authorization.js';
import { CrmError } from '../providers/crm/schema.js';
import type { CrmEnv } from './context.js';

// Who may use the CRM's AI through a route of its own (the translation, the
// mail draft): a reader of the records a customer conversation can belong
// to, or whoever manages the CRM's settings. A signed-in person the
// administrator gave no CRM role is refused.

// Whether the actor may read one of the record kinds a customer
// conversation belongs to; reading none of them, they are not using the CRM.
async function canReadAny(actor: Actor): Promise<boolean> {
  for (const entity of [
    'leads',
    'contacts',
    'companies',
    'opportunities',
  ] as const) {
    try {
      await conditions(actor, entity, 'read');
      return true;
    } catch (error) {
      if (!(error instanceof CrmError && error.code === 'forbidden'))
        throw error;
    }
  }
  return false;
}

export const aiAccess: MiddlewareHandler<CrmEnv> = async (c, next) => {
  const actor = c.get('actor');
  if (
    !(await capability(actor, 'manage', 'settings')) &&
    !(await canReadAny(actor))
  )
    throw new CrmError('forbidden', 403);
  await next();
};
