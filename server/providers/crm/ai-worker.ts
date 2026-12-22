import { companySignalsToken } from './company-signals.js';
import { customFieldLines } from './custom-fields.js';
import {
  keptResearch,
  RESEARCH_FRESH_MS,
  type LeadResearch,
  type ResearchMiss,
} from './lead-research.js';
import { WebSearchError } from './web-research.js';
import type { Row } from '@nocobase/db';
import type { ServiceResolver } from '@nocobase/service-provider';
import { randomUUID } from 'node:crypto';
import type { ZodType } from 'zod';
import { EVALUATION, readEntry, type EvaluationEntry } from './ai-entries.js';
import { jsonIn, RUN_TURN_MS, type openSession } from './ai-model.js';
import type { Actor } from './authorization.js';
import { within, type FollowUpPayload } from './follow-up-jobs.js';
import { CrmError, object, toText } from './schema.js';
import type { CrmService } from './service.js';

// A verdict as the model wrote it, with the values that must be strings
// made so: a model asked for "value": "50000" sometimes writes the number,
// and the whole verdict would be refused for it (Qwen, 2026-10-02).
export function stringValues(reply: unknown): unknown {
  if (!reply || typeof reply !== 'object') return reply;
  const out: Row = { ...(reply as Row) };
  for (const key of ['updates', 'enrich'])
    if (Array.isArray(out[key]))
      out[key] = (out[key] as unknown[]).map((item) =>
        item &&
        typeof item === 'object' &&
        typeof (item as Row).value === 'number'
          ? { ...(item as Row), value: String((item as Row).value) }
          : item,
      );
  return out;
}

// Keep both turns in the same session, giving each its own timeout.
export async function askWorker<T>(
  session: NonNullable<Awaited<ReturnType<typeof openSession>>>,
  shape: ZodType<T>,
  prompt: string,
  retry: string,
  signal?: AbortSignal,
) {
  const ask = async (content: string) =>
    shape.safeParse(
      stringValues(
        jsonIn(await session.ask(content, within(RUN_TURN_MS, signal))),
      ),
    );
  const first = await ask(prompt);
  return first.success ? first : ask(retry);
}

export abstract class AiWorker<V> {
  protected abstract readonly entity: FollowUpPayload['entity'];
  protected abstract run(
    id: string,
    recordId: string,
    ownerId: string,
    language?: string,
    signal?: AbortSignal,
  ): Promise<void>;
  private queue: Promise<void> = Promise.resolve();
  private dispatch?: (payload: FollowUpPayload) => Promise<void>;

  constructor(
    protected readonly service: CrmService,
    protected readonly container: ServiceResolver,
  ) {}

  // Whether evaluations can run: there is a model to ask (ai-model.ts).
  async available(): Promise<boolean> {
    return this.service.assistantEnabled();
  }

  // The caller has checked access to the record and who may ask for this work.
  protected async start(
    by: Actor,
    recordId: string,
    owner: string,
    revise?: { entryId: unknown; instruction: unknown },
    trigger?: string,
    decidedApprovals?: EvaluationEntry<V>['ai']['decidedApprovals'],
  ): Promise<EvaluationEntry<V>> {
    const id = randomUUID();
    const now = Date.now();
    const createdAt = new Date(now).toISOString();
    let revision: { entryId: string; instruction: string } | undefined;
    if (revise) {
      const instruction = toText(revise.instruction).trim();
      if (!instruction || instruction.length > 1000)
        throw new CrmError('invalidInput', 400, 'instruction');
      const row = await this.service.database
        .query()
        .selectFrom('crmHistory')
        .selectAll()
        .where('id', '=', toText(revise.entryId))
        .where('entity', '=', this.entity)
        .where('recordId', '=', recordId)
        .where('action', '=', 'ai')
        .executeTakeFirst();
      const followUp =
        this.entity === 'leads' || this.entity === 'opportunities';
      if (!row && followUp) throw new CrmError('notFound', 404);
      if (!row || readEntry(row).status !== 'pending')
        throw new CrmError('evaluationDecided', 409);
      revision = { entryId: toText(row.id), instruction };
      if (followUp)
        await this.service.database
          .query()
          .insertInto('crmHistory')
          .values({
            id: randomUUID(),
            entity: this.entity,
            recordId,
            actorId: by.id,
            action: 'aiRevise',
            source: null,
            changes: JSON.stringify({ text: instruction, entryId: row.id }),
            createdAt: new Date(now - 1).toISOString(),
          })
          .execute();
    }
    // One card waits at a time: a newer one replaces it.
    await this.service.database
      .query()
      .updateTable('crmHistory')
      .set({ aiStatus: 'superseded' })
      .where('entity', '=', this.entity)
      .where('recordId', '=', recordId)
      .where('action', '=', 'ai')
      .where('aiStatus', 'in', ['pending', 'running'])
      .execute();
    const ai = {
      kind: EVALUATION,
      ...(revision
        ? {
            revises: revision.entryId,
            instruction: revision.instruction,
            instructedById: by.id,
          }
        : {}),
      ...(trigger ? { trigger } : {}),
      ...(decidedApprovals?.length ? { decidedApprovals } : {}),
    } as const;
    await this.service.database
      .query()
      .insertInto('crmHistory')
      .values({
        id,
        entity: this.entity,
        recordId,
        actorId: by.id,
        action: 'ai',
        source: 'ai',
        aiStatus: 'running',
        ai: JSON.stringify(ai),
        changes: JSON.stringify({}),
        createdAt,
      })
      .execute();

    await this.enqueue(
      id,
      recordId,
      owner,
      owner === by.id ? by.locale : undefined,
    );
    return { id, recordId, status: 'running', createdAt, ai };
  }

  protected async entry(id: string) {
    const row = await this.service.database
      .query()
      .selectFrom('crmHistory')
      .selectAll()
      .where('id', '=', id)
      .executeTakeFirst();
    return row ? readEntry<V>(row) : undefined;
  }

  // Waits for everything queued in this process so far (tests, which run
  // without the jobs service).
  async idle(): Promise<void> {
    await this.queue;
  }

  // Where follow-ups go once the application's jobs service runs them
  // (follow-up-jobs.ts, set by CrmProvider); without it, as in tests, they
  // queue in this process one at a time.
  useJobs(dispatch: (payload: FollowUpPayload) => Promise<void>): void {
    this.dispatch = dispatch;
  }

  private async enqueue(
    id: string,
    recordId: string,
    owner: string,
    language: string | undefined,
  ): Promise<void> {
    if (this.dispatch)
      try {
        await this.dispatch({
          entity: this.entity,
          entryId: id,
          language: language ?? null,
        });
        return;
      } catch {
        // The jobs service is not taking tasks (starting or stopping): run
        // it here rather than leave the card running with nothing behind it.
      }
    this.queue = this.queue.then(() =>
      this.run(id, recordId, owner, language).catch(() => undefined),
    );
  }

  // A follow-up task's run (follow-up-jobs.ts): the card, still running,
  // filled as the current owner or approver; nothing when it is no longer running
  // (decided, superseded, or already done by a task run before), so a
  // replayed task does no harm.
  async runEntry(
    entryId: string,
    language: string | null,
    signal: AbortSignal,
  ): Promise<void> {
    const row = await this.service.database
      .query()
      .selectFrom('crmHistory')
      .selectAll()
      .where('id', '=', entryId)
      .where('entity', '=', this.entity)
      .executeTakeFirst();
    if (!row || toText(row.aiStatus) !== 'running') return;

    const recordId = toText(row.recordId);
    const query = this.service.database.query();
    const record =
      this.entity === 'approvals'
        ? await query
            .selectFrom('crmApprovals')
            .select('approverId')
            .where('id', '=', recordId)
            .executeTakeFirst()
        : await query
            .selectFrom(
              this.entity === 'tasks'
                ? 'crmTasks'
                : this.entity === 'leads'
                  ? 'crmLeads'
                  : 'crmOpportunities',
            )
            .select('ownerId')
            .where('id', '=', recordId)
            .executeTakeFirst();
    if (!record || (this.entity === 'approvals' && !record.approverId)) {
      const ai =
        this.entity === 'leads' || this.entity === 'opportunities'
          ? readEntry<V>(row).ai
          : ({ kind: EVALUATION } as const);
      await this.finish(entryId, 'failed', { ...ai, error: 'notFound' });
      return;
    }
    if (this.entity === 'leads' && !record.ownerId) {
      await this.finish(entryId, 'superseded', {
        ...readEntry<V>(row).ai,
        pooled: true,
      });
      return;
    }
    const owner =
      this.entity === 'approvals'
        ? record.approverId
        : record.ownerId || row.actorId;
    await this.run(
      entryId,
      recordId,
      toText(owner),
      language ?? undefined,
      signal,
    );
  }

  protected async finish(
    id: string,
    status: EvaluationEntry['status'],
    ai: EvaluationEntry<V>['ai'],
  ): Promise<void> {
    const { updatedCount } = await this.service.database
      .query()
      .updateTable('crmHistory')
      .set({ aiStatus: status, ai: JSON.stringify(ai) })
      .where('id', '=', id)
      .where('aiStatus', '=', 'running')
      .execute();
    if (!updatedCount) return;
    // A conversation that asked for it hears what it came to.
    await this.service.aiFinished?.(id).catch(() => undefined);
  }
}

// Only include contacts the actor can read. Mail reachability is needed only
// by the opportunity follow-up when it chooses a greeting.
export async function dealPeople(
  service: CrmService,
  actor: Actor,
  deal: Row,
  roles: Record<string, string>,
  forMail = false,
) {
  const links: unknown[] = Array.isArray(deal.contacts) ? deal.contacts : [];
  const custom = (await service.customFields()).contacts;
  const people = await Promise.all(
    links.map(async (value) => {
      const link = object(value);
      const contact = await service
        .get(actor, 'contacts', toText(link.contactId))
        .catch(() => null);
      if (!contact) return null;
      return {
        name: forMail ? (contact.name ?? null) : contact.name,
        jobTitle: contact.jobTitle ?? null,
        role: roles[toText(link.role)] ?? toText(link.role),
        // The administrator's own fields, "Label: value" each.
        customFields: customFieldLines(custom, contact.customFields),
        ...(forMail
          ? {
              primary: Boolean(link.primary),
              reachable: Boolean(contact.email),
            }
          : {}),
      };
    }),
  );
  return people.filter((person) => person !== null);
}

export async function researchCompany(
  container: ServiceResolver,
  work: 'leads' | 'opportunities',
  question: string,
  warn: (message: string) => void,
  signal?: AbortSignal,
): Promise<{ research?: LeadResearch; researchMiss?: ResearchMiss }> {
  const signals = container.has(companySignalsToken)
    ? container.resolve(companySignalsToken)
    : null;
  try {
    const answer = await signals?.lookUp(question, work);
    if (answer?.text.trim())
      return { research: keptResearch(answer, new Date()) };
    return { researchMiss: answer ? 'failed' : 'unavailable' };
  } catch (error) {
    if (signal?.aborted) throw error;
    warn(error instanceof WebSearchError ? error.message : String(error));
    return { researchMiss: 'failed' };
  }
}

export function recentResearch(research?: LeadResearch, latest?: LeadResearch) {
  if (research) return { ...research, fresh: true };
  return latest && Date.now() - Date.parse(latest.at) <= RESEARCH_FRESH_MS
    ? { ...latest, fresh: false }
    : null;
}
