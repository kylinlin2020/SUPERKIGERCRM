import type {
  DatabaseManager,
  ExpressionBuilder,
  QueryAdapter,
} from '@nocobase/db';
import { aggregateInstant } from './aggregate-time.js';

// When a record was last in touch with its customer, as the dashboard's
// risks, the statistics and the daily checks read it: the latest of a task
// of it completed, a comment written on it, and mail exchanged with its people
// (a `mail` timeline entry, mail-timeline.ts) or on WhatsApp (a `whatsapp`
// entry, whatsapp/service.ts). Read over the whole database,
// not the reader's scope: a colleague's call still means the customer was
// reached. Without any, a record counts from its creation.

export type ExchangeEntity = 'leads' | 'companies' | 'opportunities';

const TASK_LINK: Record<ExchangeEntity, string> = {
  leads: 'leadId',
  companies: 'companyId',
  opportunities: 'opportunityId',
};

function latest(
  map: Map<string, number>,
  dialect: string,
  id: unknown,
  at: unknown,
): void {
  const key = typeof id === 'string' ? id : '';
  const when = aggregateInstant(dialect, at);
  if (!key || !when) return;
  if (when > (map.get(key) ?? 0)) map.set(key, when);
}

// A removed comment with replies keeps its row. removeComment stamps
// editedAt and clears previous. An ordinary edit always keeps previous.
// Filter before grouping, without comparing JSON or reading comment bodies.
export function liveActivity(eb: ExpressionBuilder) {
  return eb.or([
    eb('action', '!=', 'comment'),
    eb('editedAt', 'is', null),
    eb('previous', 'is not', null),
  ]);
}

// The time of each record's latest exchange, by its id; a record with none
// is absent.
export async function lastExchanges(
  database: DatabaseManager,
  entity: ExchangeEntity,
): Promise<Map<string, number>> {
  const query = database.query();
  const dialect = database.connection().dialect;
  const last = new Map<string, number>();
  const link = TASK_LINK[entity];
  const tasks = await query
    .selectFrom('crmTasks')
    .select((eb) => [link, eb.fn.max('completedAt').as('completedAt')])
    .groupBy(link)
    .where('status', '=', 'completed')
    .where(link, 'is not', null)
    .execute();
  for (const task of tasks) latest(last, dialect, task[link], task.completedAt);
  const entries = await query
    .selectFrom('crmHistory')
    .select((eb) => [
      'recordId',
      'action',
      eb.fn.max('createdAt').as('createdAt'),
      eb.fn.max('occurredAt').as('occurredAt'),
    ])
    .groupBy(['recordId', 'action'])
    .where('entity', '=', entity)
    .where('action', 'in', ['comment', 'mail', 'whatsapp'])
    .where(liveActivity)
    .execute();
  for (const entry of entries)
    latest(
      last,
      dialect,
      entry.recordId,
      entry.action === 'comment' ? entry.createdAt : entry.occurredAt,
    );
  return last;
}

// The records with an open task still to come (due from now on), which
// keeps a lead off the stalled list: something is planned.
export async function upcomingTasks(
  query: QueryAdapter,
  entity: ExchangeEntity,
  now = new Date(),
): Promise<Set<string>> {
  const link = TASK_LINK[entity];
  const rows = await query
    .selectFrom('crmTasks')
    .select([link])
    .distinct()
    .where('status', '=', 'open')
    .where(link, 'is not', null)
    .where('dueAt', '>=', now.toISOString())
    .execute();
  return new Set(rows.map((row) => String(row[link])));
}
