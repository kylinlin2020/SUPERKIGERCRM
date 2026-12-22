import { randomUUID } from 'node:crypto';
import type { QueryAdapter } from '@nocobase/db';
import { capability, type Actor } from './authorization.js';
import { lastExchanges, upcomingTasks } from './exchanges.js';
import { CrmError, toText, type CrmRecord } from './schema.js';
import { leadStalled } from './statistics.js';
import { array, sellerRoles, type CrmService } from './service.js';

// The lead pool: the leads nobody owns, for anyone who sells to claim.
// A lead enters it when its owner (or someone who may assign records)
// releases it with a reason, when the daily recall finds it stalled while
// the setting is on, or when someone who may assign records creates it
// without an owner. It leaves when someone claims it, or someone who may
// assign records gives it an owner. Only open leads: a converted or invalid
// lead always has an owner. The AI does not work on a pooled lead, as it
// works as the lead's owner (lead-evaluation.ts, lead-signals.ts).

export const POOL_STATUSES = ['new', 'working', 'nurturing'];
// The most leads one daily recall takes back; the rest wait for the next.
export const RECALL_LIMIT = 200;
const DAY = 86_400_000;

// Whether a lead is in the pool.
export function pooled(lead: CrmRecord | Record<string, unknown>): boolean {
  return !lead.ownerId && POOL_STATUSES.includes(toText(lead.status));
}

// The AI's follow-ups still waiting on the lead's owner, or still being
// worked out, are withdrawn when the lead enters the pool: they would act
// as an owner it no longer has. Each card says why it went.
async function withdrawCards(query: QueryAdapter, leadId: string) {
  const rows = await query
    .selectFrom('crmHistory')
    .select(['id', 'ai'])
    .where('entity', '=', 'leads')
    .where('recordId', '=', leadId)
    .where('action', '=', 'ai')
    .where('aiStatus', 'in', ['pending', 'running'])
    .execute();
  for (const row of rows) {
    let ai: Record<string, unknown> = {};
    try {
      const parsed: unknown =
        typeof row.ai === 'string' ? JSON.parse(row.ai) : row.ai;
      if (parsed && typeof parsed === 'object')
        ai = parsed as Record<string, unknown>;
    } catch {
      /* A card with unreadable details still goes. */
    }
    await query
      .updateTable('crmHistory')
      .set({
        aiStatus: 'superseded',
        ai: JSON.stringify({ ...ai, pooled: true }),
      })
      .where('id', '=', toText(row.id))
      .execute();
  }
}

// Claiming: the lead becomes the claimer's. Anyone who sells and may read
// the lead may claim it, without limits; the update holds only while the
// lead is still in the pool, so of two people claiming at once one gets it
// and the other is told it was taken. Inside `tx` (a plan's step,
// plans/engine.ts) as the actor already prepared; without, in a
// transaction of its own.
export async function claimLead(
  service: CrmService,
  actor: Actor,
  leadId: string,
  tx?: QueryAdapter,
): Promise<CrmRecord> {
  if (!tx)
    return service.mutate(actor, (prepared, query) =>
      claimLead(service, prepared, leadId, query),
    );
  const lead = await service.get(actor, 'leads', leadId, tx);
  if (!POOL_STATUSES.includes(toText(lead.status)))
    throw new CrmError('notInPool', 409);
  if (lead.ownerId)
    throw new CrmError(
      lead.ownerId === actor.id ? 'notInPool' : 'alreadyClaimed',
      409,
    );
  const seller = (await service.users(actor)).some(
    (u) =>
      u.id === actor.id &&
      !u.disabled &&
      sellerRoles.some((role) => array(u.roles).includes(role)),
  );
  if (!seller) throw new CrmError('forbidden', 403);
  const result = await tx
    .updateTable('crmLeads')
    .set({
      ownerId: actor.id,
      pooledAt: null,
      updatedAt: new Date().toISOString(),
    })
    .where('id', '=', leadId)
    .where('ownerId', 'is', null)
    .execute();
  if (!result.updatedCount) throw new CrmError('alreadyClaimed', 409);
  await service.history(tx, actor, 'leads', leadId, 'claimed');
  return service.get(actor, 'leads', leadId, tx);
}

// Releasing: the owner gives their lead back to the pool, saying why;
// someone who may assign records may release anyone's, and its owner is
// told. The AI's cards waiting on the owner go with it. `tx` as for
// claiming.
export async function releaseLead(
  service: CrmService,
  actor: Actor,
  leadId: string,
  reason: unknown,
  tx?: QueryAdapter,
): Promise<CrmRecord> {
  const why = toText(reason ?? '').trim();
  if (!why) throw new CrmError('required', 400, 'reason');
  if (why.length > 500) throw new CrmError('invalidInput', 400, 'reason');
  if (!tx)
    return service.mutate(actor, (prepared, query) =>
      releaseLead(service, prepared, leadId, why, query),
    );
  const lead = await service.get(actor, 'leads', leadId, tx);
  if (!POOL_STATUSES.includes(toText(lead.status)))
    throw new CrmError('notPoolable', 409);
  if (!lead.ownerId) throw new CrmError('inPool', 409);
  const owner = toText(lead.ownerId);
  if (owner !== actor.id && !(await capability(actor, 'assign')))
    throw new CrmError('forbidden', 403);
  const at = new Date().toISOString();
  const result = await tx
    .updateTable('crmLeads')
    .set({ ownerId: null, pooledAt: at, updatedAt: at })
    .where('id', '=', leadId)
    .where('ownerId', '=', owner)
    .execute();
  if (!result.updatedCount) throw new CrmError('conflict', 409);
  await service.history(
    tx,
    actor,
    'leads',
    leadId,
    'released',
    undefined,
    undefined,
    { reason: why, ownerId: owner },
  );
  await withdrawCards(tx, leadId);
  if (owner !== actor.id)
    service.afterCommit(actor, () =>
      service.notifyPool(leadId, owner, 'pooled', actor.id, at),
    );
  return service.get(actor, 'leads', leadId, tx);
}

export interface RecallPass {
  // The open leads with an owner that were looked at.
  checked: number;
  // Owners told their lead returns to the pool tomorrow.
  warned: number;
  recalled: number;
}

// The daily recall (the scheduler's `crm.lead-pool-recall`), while the
// setting is on: a stalled lead (statistics.ts, the overview's rule) goes
// back to the pool and its owner is told; a lead that will be stalled by
// the next pass has its owner told the day before, once for each time it
// goes quiet, so a contact or a planned task that day keeps it. At most
// `limit` leads a pass, the longest quiet first.
export async function recallStalledLeads(
  service: CrmService,
  now = new Date(),
  limit = RECALL_LIMIT,
): Promise<RecallPass> {
  const pass: RecallPass = { checked: 0, warned: 0, recalled: 0 };
  const settings = await service.settings();
  if (!settings.leadPoolRecall) return pass;
  const query = service.database.query();
  const leads = await query
    .selectFrom('crmLeads')
    .select(['id', 'status', 'ownerId', 'createdAt'])
    .where('status', 'in', ['working', 'nurturing'])
    .where('ownerId', 'is not', null)
    .execute();
  pass.checked = leads.length;
  if (!leads.length) return pass;
  const last = await lastExchanges(service.database, 'leads');
  const upcoming = await upcomingTasks(query, 'leads', now);
  const quietSince = (lead: (typeof leads)[number]): number =>
    Math.max(
      last.get(toText(lead.id)) ?? 0,
      new Date(lead.createdAt as string | Date).getTime() || 0,
    );
  const days = settings.leadStaleDays;
  const due = leads
    .filter((lead) => leadStalled(lead, last, upcoming, now.getTime(), days))
    .sort((a, b) => quietSince(a) - quietSince(b))
    .slice(0, limit);
  for (const lead of due) {
    const id = toText(lead.id);
    const owner = toText(lead.ownerId);
    const at = new Date().toISOString();
    const taken = await service.database.transaction(async ({ query: tx }) => {
      const result = await tx
        .updateTable('crmLeads')
        .set({ ownerId: null, pooledAt: at, updatedAt: at })
        .where('id', '=', id)
        .where('ownerId', '=', owner)
        .execute();
      if (!result.updatedCount) return false;
      // The timeline's line, the system's doing, with the days it went
      // quiet for.
      await tx
        .insertInto('crmHistory')
        .values({
          id: randomUUID(),
          entity: 'leads',
          recordId: id,
          actorId: 'system',
          action: 'recalled',
          fromValue: null,
          toValue: null,
          changes: JSON.stringify({ days, ownerId: owner }),
          previous: null,
          source: null,
          origin: null,
          createdAt: at,
        })
        .execute();
      await withdrawCards(tx, id);
      return true;
    });
    if (!taken) continue;
    pass.recalled += 1;
    await service
      .notifyPool(id, owner, 'pooled', 'system', at)
      .catch(() => false);
  }
  // Tomorrow's: quiet long enough to be stalled by this time tomorrow,
  // not yet today. The key is the quiet spell, so the owner hears once.
  const tomorrow = now.getTime() + DAY;
  for (const lead of leads) {
    if (leadStalled(lead, last, upcoming, now.getTime(), days)) continue;
    if (!leadStalled(lead, last, upcoming, tomorrow, days)) continue;
    const sent = await service
      .notifyPool(
        toText(lead.id),
        toText(lead.ownerId),
        'poolSoon',
        'system',
        String(quietSince(lead)),
      )
      .catch(() => false);
    if (sent) pass.warned += 1;
  }
  return pass;
}
