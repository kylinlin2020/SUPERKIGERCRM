import { randomUUID } from 'node:crypto';
import {
  createServiceToken,
  type ServiceToken,
} from '@nocobase/service-provider';
import type { MailService } from '@nocobase/app-plugin-mail/server';
import type { DatabaseConnection, QueryAdapter, Row } from '@nocobase/db';
import type { Knex } from 'knex';
import { readEntry } from '../ai-entries.js';
import type { Actor, ActorOrigin } from '../authorization.js';
import { convertLead } from '../conversion.js';
import { claimLead, releaseLead } from '../lead-pool.js';
import {
  afterCreate,
  afterUpdate,
  beforeUpdate,
  type FollowUpWorkers,
} from '../record-hooks.js';
import { salesDocumentPdfFileName } from '../sales-document-pdf.js';
import {
  asEntity,
  CrmError,
  definitions,
  object,
  toText,
  type Entity,
} from '../schema.js';
import type { CrmService } from '../service.js';
import type { TaskPreparer } from '../task-preparation.js';
import { resolveTitles, titleOf } from '../titles.js';
import { jsonValue } from '../values.js';
import type { WhatsAppService } from '../whatsapp/service.js';

/**
 * Plans: changes an agent proposes, which the person who woke it confirms on
 * a decision card, carried out by the CRM as that person (migration step 2).
 *
 * @temporary(nocobase-official) The projects plugin has the same engine with
 * its own operations only. Replace this with the shared one once it lets an
 * application register its operations; keep the statuses, the routes'
 * shapes and the rows' fields as they are so the swap changes no client.
 * Checklist: rehearsal rolls back and names the refused step; execution is
 * one transaction as the decider; a record changed since the proposal makes
 * the plan stale; a pending plan expires after a day; the outcome is
 * delivered to the agent's conversation.
 */

type PlanOp =
  | 'record.create'
  | 'record.update'
  | 'lead.convert'
  | 'lead.claim'
  | 'lead.release'
  | 'comment.create'
  | 'task.recordOutcome'
  | 'approval.submit'
  | 'approval.withdraw'
  | 'approval.decide'
  | 'suggestion.decide'
  | 'mail.send'
  | 'whatsapp.send';

export interface PlanStepInput {
  op: PlanOp;
  // How a later step names the record this one creates; `$<position>`
  // names it too.
  ref?: string;
  params: Row;
}

interface PlanInput {
  title: string;
  summary?: string;
  steps: PlanStepInput[];
}

// Who proposed it: the agent and its run, and the conversation the outcome
// goes back to.
export interface PlanSource {
  agentId: string | null;
  agentName: string | null;
  runId: string | null;
  conversationId: string | null;
}

export const PLAN_STATUSES = [
  'pending',
  'executing',
  'executed',
  'failed',
  'stale',
  'voided',
  'expired',
  // A newer plan of the person's does what this one would (the same
  // suggestion or approval decided, the same fields changed, mail to the
  // same people): it waits no longer, so the two cannot both be carried out.
  'superseded',
] as const;
export type PlanStatus = (typeof PLAN_STATUSES)[number];

// What a step does to a record, as the rehearsal found it.
interface StepCheck {
  // An email's: the record it concerns, if any (its entity then only a
  // placeholder).
  entity: Entity;
  id: string | null;
  name: string;
  changes: { field: string; from: unknown; to: unknown }[];
  // The record's `updatedAt` when rehearsed: a later one at execution means
  // someone changed it since, and the plan is stale.
  updatedAt?: string | null;
  // An email a step sends, whole, as it goes out: from the person's own
  // mailbox, to whom, what it says.
  mail?: PlanMail;
  // A WhatsApp message a step sends: the customer, the company number it
  // goes from, and the words.
  whatsapp?: PlanWhatsApp;
}

interface PlanMail {
  from: string;
  to: string[];
  cc: string[];
  subject: string;
  text: string;
  // The sales documents sent along as PDFs, by id, and what the card names
  // each by: the document's number and the file name it goes as.
  salesDocumentIds?: string[];
  attachments?: PlanMailAttachment[];
}

interface PlanMailAttachment {
  id: string;
  name: string;
  fileName: string;
}

interface PlanWhatsApp {
  conversationId: string;
  // The customer's name and number, as the conversation names them.
  to: string;
  phone: string | null;
  // The company number it goes from.
  from: string;
  text: string;
}

// The attachments an email's sales documents were uploaded as, by document
// id, kept in its step's result: a retry reuses them instead of uploading
// the same PDF again.
interface AttachmentCache {
  [documentId: string]: { id: string; expiresAt?: string };
}

// What a plan works with besides the CRM: the AI's follow-ups a step
// decides or starts, and the Mail plugin it sends with (each absent
// without its plugin).
interface PlanWorkers extends FollowUpWorkers {
  tasks?: () => TaskPreparer | undefined;
  mail?: () => MailService | undefined;
  // Brings the person's mail into the timeline once a plan sent some.
  mailSent?: (userId: string) => Promise<unknown>;
  whatsapp?: () => WhatsAppService | undefined;
}

// The mailbox an email goes from: the person's own, one that sends.
interface Sender {
  accountId: string;
  identityId: string;
  address: string;
}

// What a step runs with: the mailbox each email goes from, found before the
// transaction opens (the Mail plugin reads outside it), and, carrying the
// plan out, the step's row, which an email's delivery is written to.
interface StepContext {
  senders: Map<number, Sender>;
  // The WhatsApp conversation of each message step, read before the
  // transaction opens (the service reads with connections of its own);
  // absent while the plan is carried out, where sending reads it itself.
  whatsapps?: Map<number, Row>;
  row?: { planId: string; id: string };
}

interface StepExecution {
  actor: Actor;
  query: QueryAdapter;
  params: Row;
  op: PlanOp;
  position: number;
  context: StepContext;
  remember: (id: string) => void;
  after: (callback: () => Promise<void> | void) => void;
}

export interface PlanStepView {
  id: string;
  position: number;
  op: PlanOp;
  ref: string | null;
  params: Row;
  check: StepCheck | null;
  // `unknown`: an email the provider may or may not have taken, so it
  // counts as neither sent nor failed, and is retried with the same
  // idempotency key.
  status: 'pending' | 'done' | 'failed' | 'unknown' | 'removed';
  result: Row | null;
}

export interface PlanView {
  id: string;
  title: string;
  summary: string | null;
  status: PlanStatus;
  revision: number;
  proposerUserId: string;
  agentId: string | null;
  agentName: string | null;
  runId: string | null;
  conversationId: string | null;
  deciderUserId: string | null;
  decidedAt: string | null;
  failure: Row | null;
  expiresAt: string;
  createdAt: string;
  steps: PlanStepView[];
  // The records the steps' values name (a task's company, its deal), by id,
  // titled as the record pages title them, as far as the reader may read
  // them; a value naming a record an earlier step creates ($1) is not here.
  titles: Record<string, string>;
}

// The outcome a decision sends back to the agent's conversation.
export interface PlanOutcome {
  plan: PlanView;
  decision: 'executed' | 'voided' | 'failed' | 'stale';
}

const DAY = 24 * 60 * 60 * 1000;
const MAX_STEPS = 50;
// Sales documents one email carries (the route's schema refuses more too).
const MAX_MAIL_DOCUMENTS = 5;
// Meta's limit on one WhatsApp message's text (the route's schema refuses
// more too).
const MAX_WHATSAPP_TEXT = 4096;

class Rehearsed extends Error {
  constructor(readonly checks: StepCheck[]) {
    super('rehearsed');
  }
}
class StepRefused extends Error {
  constructor(
    readonly position: number,
    readonly cause: unknown,
  ) {
    super('step refused');
  }
}

// A value read back from a JSON column.
const json = (value: unknown): Row | null => {
  const parsed = jsonValue(value);
  return parsed && typeof parsed === 'object' ? (parsed as Row) : null;
};
const iso = (value: unknown): string | null =>
  value == null ? null : new Date(toText(value)).toISOString();

export class CrmPlans {
  // Tells the agent's conversation how a decision came out; set by the
  // provider when the Agents plugin is there.
  onDecided?: (outcome: PlanOutcome) => Promise<void>;

  constructor(
    private readonly service: CrmService,
    private readonly workers: PlanWorkers,
  ) {}

  // Rehearses the steps as the person, and keeps the plan when every one of
  // them would go through; otherwise names the step refused and why.
  async create(
    actor: Actor,
    input: PlanInput,
    source: PlanSource,
  ): Promise<PlanView> {
    if (!input.steps.length || input.steps.length > MAX_STEPS)
      throw new CrmError('invalidInput', 400, 'steps');
    // The same plan proposed again in its conversation (a model repeating
    // its command) is the one already waiting, not a second card.
    const same = await this.waitingTwin(actor, input, source);
    if (same) return (await this.named(actor, [same]))[0];
    const checks = await this.rehearse(actor, input.steps);
    const database = this.service.database;
    const planId = await database.transaction(async (connection) => {
      const { query } = connection;
      if (source.conversationId) {
        // Another request may have published the plan during rehearsal.
        await this.lockProposer(connection, actor.id);
        const twin = await this.waitingTwin(actor, input, source, query);
        if (twin) return twin.id;
      }
      const now = new Date();
      const id = randomUUID();
      await query
        .insertInto('crmPlans')
        .values({
          id,
          title: input.title.trim().slice(0, 255),
          summary: input.summary?.trim() || null,
          status: 'pending',
          revision: 1,
          proposerUserId: actor.id,
          agentId: source.agentId,
          agentName: source.agentName,
          runId: source.runId,
          conversationId: source.conversationId,
          deciderUserId: null,
          decidedAt: null,
          failure: null,
          expiresAt: new Date(now.getTime() + DAY).toISOString(),
          createdAt: now.toISOString(),
          updatedAt: now.toISOString(),
        })
        .execute();
      for (const [index, step] of input.steps.entries()) {
        const check = checks[index];
        await query
          .insertInto('crmPlanRows')
          .values({
            id: randomUUID(),
            planId: id,
            position: index + 1,
            op: step.op,
            ref: step.ref ?? null,
            params: JSON.stringify(step.params),
            baseline: JSON.stringify(baselineOf(check)),
            check: JSON.stringify(check),
            status: 'pending',
            result: null,
            targets: check?.id ? `${check.entity}:${check.id}` : null,
          })
          .execute();
      }
      await this.supersede(query, actor, id, input.steps, now);
      return id;
    });
    return this.get(actor, planId);
  }

  // Even the first proposal needs a row to lock. Hold the proposer's row
  // through commit so the next lookup sees the plan and all of its steps.
  private async lockProposer(connection: DatabaseConnection, userId: string) {
    const client = await connection.client<Knex>();
    if (connection.dialect === 'sqlite') {
      // SQLite has one writer. Reserve it before reading, without changing data.
      await client.raw('update crm_plans set id = id where 1 = 0');
      return;
    }
    const proposer = await client<{ id: string }>('user')
      .select('id')
      .where('id', userId)
      .forUpdate()
      .first();
    if (!proposer) throw new CrmError('notFound', 404);
  }

  // The person's other waiting plans that a new one conflicts with, marked
  // replaced by it (`failure.supersededBy`), wherever they were proposed.
  private async supersede(
    query: QueryAdapter,
    actor: Actor,
    id: string,
    steps: PlanStepInput[],
    now: Date,
  ): Promise<void> {
    const keys = new Set(steps.flatMap(conflictKeys));
    if (!keys.size) return;
    const waiting = await query
      .selectFrom('crmPlans')
      .select(['id'])
      .where('proposerUserId', '=', actor.id)
      .where('status', '=', 'pending')
      .where('id', '!=', id)
      .execute();
    for (const plan of waiting) {
      const rows = await query
        .selectFrom('crmPlanRows')
        .select(['op', 'params'])
        .where('planId', '=', plan.id)
        .execute();
      const conflicts = rows.some((row) =>
        conflictKeys({
          op: toText(row.op) as PlanOp,
          params: json(row.params) ?? {},
        }).some((key) => keys.has(key)),
      );
      if (!conflicts) continue;
      await query
        .updateTable('crmPlans')
        .set({
          status: 'superseded',
          failure: JSON.stringify({ code: 'superseded', supersededBy: id }),
          updatedAt: now.toISOString(),
        })
        .where('id', '=', plan.id)
        .where('status', '=', 'pending')
        .execute();
    }
  }

  private async waitingTwin(
    actor: Actor,
    input: PlanInput,
    source: PlanSource,
    query = this.service.database.query(),
  ): Promise<PlanView | null> {
    if (!source.conversationId) return null;
    const rows = await query
      .selectFrom('crmPlans')
      .select(['id'])
      .where('proposerUserId', '=', actor.id)
      .where('conversationId', '=', source.conversationId)
      .where('status', '=', 'pending')
      .where('expiresAt', '>=', new Date().toISOString())
      .where('title', '=', input.title.trim().slice(0, 255))
      .execute();
    const steps = JSON.stringify(
      input.steps.map((step) => [step.op, step.ref ?? null, step.params]),
    );
    for (const row of rows) {
      const plan = await this.load(toText(row.id), query);
      if (plan.status !== 'pending') continue;
      if (
        JSON.stringify(
          plan.steps.map((step) => [step.op, step.ref, step.params]),
        ) === steps
      )
        return plan;
    }
    return null;
  }

  // Runs every step in a transaction that is always rolled back: what each
  // would do, or the first one refused.
  async rehearse(actor: Actor, steps: PlanStepInput[]): Promise<StepCheck[]> {
    try {
      const positioned = steps.map((step, index) => ({
        ...step,
        position: index + 1,
      }));
      const [senders, whatsapps] = await Promise.all([
        this.sendersOf(actor, positioned),
        this.whatsappsOf(actor, positioned),
      ]);
      await this.service.mutate(
        { ...actor, via: 'assistant' },
        async (prepared, query) => {
          const refs = new Map<string, string>();
          const checks: StepCheck[] = [];
          for (const [index, step] of steps.entries())
            checks.push(
              await this.runStep(prepared, query, step, index + 1, refs, {
                senders,
                whatsapps,
              }).catch((error: unknown) => {
                throw new StepRefused(index + 1, error);
              }),
            );
          throw new Rehearsed(checks);
        },
      );
    } catch (error) {
      if (error instanceof Rehearsed) return error.checks;
      if (error instanceof StepRefused) throw refusal(error);
      throw error;
    }
    // mutate always throws above.
    throw new CrmError('invalidInput', 400, 'steps');
  }

  async get(actor: Actor, id: string): Promise<PlanView> {
    const plan = await this.load(id);
    // A plan is its proposer's: the person the agent works for decides it.
    if (plan.proposerUserId !== actor.id) throw new CrmError('notFound', 404);
    return (await this.named(actor, [plan]))[0];
  }

  // The reader's plans, those waiting first; a record's when `target` names
  // it (`leads:<id>`).
  async list(
    actor: Actor,
    options: {
      status?: PlanStatus;
      target?: string;
      conversationId?: string;
      page: number;
      pageSize: number;
    },
  ): Promise<{ data: PlanView[]; total: number }> {
    // A read writes nothing (a demo site refuses every write): a pending
    // plan past its time is listed as expired, and stored so once someone
    // decides on a plan (decidable).
    const now = new Date().toISOString();
    let select = this.service.database
      .query()
      .selectFrom('crmPlans')
      .select(['id'])
      .where('proposerUserId', '=', actor.id);
    if (options.status === 'pending')
      select = select
        .where('status', '=', 'pending')
        .where('expiresAt', '>=', now);
    else if (options.status === 'expired')
      select = select.where((eb) =>
        eb.or([
          eb('status', '=', 'expired'),
          eb.and([eb('status', '=', 'pending'), eb('expiresAt', '<', now)]),
        ]),
      );
    else if (options.status)
      select = select.where('status', '=', options.status);
    if (options.conversationId)
      select = select.where('conversationId', '=', options.conversationId);
    if (options.target) {
      const planIds = (
        await this.service.database
          .query()
          .selectFrom('crmPlanRows')
          .select('planId')
          .where('targets', '=', options.target)
          .execute()
      ).map((row) => toText(row.planId));
      select = planIds.length
        ? select.where('id', 'in', [...new Set(planIds)])
        : select.where('id', '=', '');
    }
    const ids = await select
      .orderBy('createdAt', 'desc')
      .execute()
      .then((rows) => rows.map((row) => toText(row.id)));
    const plans = await Promise.all(ids.map((id) => this.load(id)));
    // Waiting ones first, then the newest.
    plans.sort(
      (a, b) =>
        Number(b.status === 'pending') - Number(a.status === 'pending') ||
        b.createdAt.localeCompare(a.createdAt),
    );
    const start = (options.page - 1) * options.pageSize;
    return {
      data: await this.named(
        actor,
        plans.slice(start, start + options.pageSize),
      ),
      total: plans.length,
    };
  }

  // Carries the plan out as the person deciding, every step kept in one
  // transaction: one refused rolls them all back. A record changed since the
  // plan was made leaves it stale, carried out by no one.
  async execute(
    actor: Actor,
    id: string,
    input: { revision: number; skip?: number[]; retry?: number[] },
  ): Promise<PlanView> {
    // An email that did not go is sent again on its own, the plan already
    // carried out: nothing else runs a second time.
    if (input.retry?.length)
      return this.retryMail(actor, id, input.revision, input.retry);
    const plan = await this.decidable(actor, id, input.revision);
    const skipped = new Set(input.skip ?? []);
    const steps = plan.steps.filter((step) => !skipped.has(step.position));
    if (!steps.length) throw new CrmError('invalidInput', 400, 'skip');
    const claimed = await this.service.database
      .query()
      .updateTable('crmPlans')
      .set({ status: 'executing', updatedAt: new Date().toISOString() })
      .where('id', '=', id)
      .where('status', '=', 'pending')
      .where('revision', '=', plan.revision)
      .execute();
    if (Number(claimed.updatedCount ?? 0) !== 1)
      throw new CrmError('conflict', 409);
    const stale = await this.staleStep(actor, steps);
    if (stale) return this.close(actor, plan, 'stale', stale);
    // The mailboxes the emails go from, still the person's and sending.
    let senders: Map<number, Sender>;
    try {
      senders = await this.sendersOf(actor, steps);
    } catch (error) {
      if (!(error instanceof StepRefused)) {
        await this.reopen(id);
        throw error;
      }
      return this.close(actor, plan, 'failed', failureOf(error));
    }
    const origin: ActorOrigin = {
      kind: 'plan',
      planId: plan.id,
      agentId: plan.agentId,
      agentName: plan.agentName,
      runId: plan.runId,
    };
    // Whether the transaction committed: a failure after it (sending an
    // email) must not reopen the plan, which would run every step again.
    let committed = false;
    try {
      await this.service.mutate(
        { ...actor, via: 'assistant', origin },
        async (prepared, query) => {
          const refs = new Map<string, string>();
          for (const step of plan.steps) {
            if (skipped.has(step.position)) {
              await query
                .updateTable('crmPlanRows')
                .set({ status: 'removed' })
                .where('id', '=', step.id)
                .execute();
              continue;
            }
            const done = await this.runStep(
              prepared,
              query,
              { op: step.op, ref: step.ref ?? undefined, params: step.params },
              step.position,
              refs,
              { senders, row: { planId: plan.id, id: step.id } },
            ).catch((error: unknown) => {
              throw new StepRefused(step.position, error);
            });
            // An email's or WhatsApp message's outcome is written once
            // it is sent, after the commit; until then its step stays
            // pending, never done.
            if (step.op !== 'mail.send' && step.op !== 'whatsapp.send')
              await query
                .updateTable('crmPlanRows')
                .set({
                  status: 'done',
                  result: JSON.stringify({ entity: done.entity, id: done.id }),
                })
                .where('id', '=', step.id)
                .execute();
          }
          const now = new Date().toISOString();
          await query
            .updateTable('crmPlans')
            .set({
              status: 'executed',
              deciderUserId: actor.id,
              decidedAt: now,
              updatedAt: now,
            })
            .where('id', '=', id)
            .execute();
          committed = true;
        },
      );
    } catch (error) {
      if (!(error instanceof StepRefused)) {
        if (!committed) await this.reopen(id);
        throw error;
      }
      return this.close(actor, plan, 'failed', failureOf(error));
    }
    const executed = await this.get(actor, id);
    await this.tell({ plan: executed, decision: 'executed' });
    return executed;
  }

  // The person changes what a waiting step writes before deciding (a value
  // on the card): the values of a record it creates or updates. The whole
  // plan is rehearsed again with them, so a value the step would be refused
  // for is refused now, naming the step, and the plan keeps its revision;
  // otherwise every step's check is the new rehearsal's and the revision
  // moves on, so a card still showing the old plan cannot carry it out.
  async revise(
    actor: Actor,
    id: string,
    input: { revision: number; position: number; values: Row },
  ): Promise<PlanView> {
    const plan = await this.decidable(actor, id, input.revision);
    const target = plan.steps.find((step) => step.position === input.position);
    if (
      !target ||
      (target.op !== 'record.create' &&
        target.op !== 'record.update' &&
        target.op !== 'lead.release')
    )
      throw new CrmError('invalidInput', 400, 'position');
    // A release's reason is the one thing of it the person may reword; a
    // record's values, any of them.
    const params =
      target.op === 'lead.release'
        ? {
            ...target.params,
            reason: toText(input.values.reason ?? target.params.reason),
          }
        : {
            ...target.params,
            values: { ...object(target.params.values), ...input.values },
          };
    const steps: PlanStepInput[] = plan.steps.map((step) => ({
      op: step.op,
      ...(step.ref ? { ref: step.ref } : {}),
      params: step.position === input.position ? params : step.params,
    }));
    const checks = await this.rehearse(actor, steps);
    const now = new Date().toISOString();
    await this.service.database.transaction(async ({ query }) => {
      const moved = await query
        .updateTable('crmPlans')
        .set({ revision: plan.revision + 1, updatedAt: now })
        .where('id', '=', id)
        .where('status', '=', 'pending')
        .where('revision', '=', plan.revision)
        .execute();
      if (Number(moved.updatedCount ?? 0) !== 1)
        throw new CrmError('conflict', 409);
      for (const [index, step] of plan.steps.entries()) {
        const check = checks[index];
        await query
          .updateTable('crmPlanRows')
          .set({
            ...(step.position === input.position
              ? { params: JSON.stringify(params) }
              : {}),
            baseline: JSON.stringify(baselineOf(check)),
            check: JSON.stringify(check),
            targets: check?.id ? `${check.entity}:${check.id}` : null,
          })
          .where('id', '=', step.id)
          .execute();
      }
    });
    return this.get(actor, id);
  }

  async void(actor: Actor, id: string, revision: number): Promise<PlanView> {
    const plan = await this.decidable(actor, id, revision);
    return this.close(actor, plan, 'voided', null);
  }

  // Pending plans a day old expire; stored before every decision.
  async expireDue(): Promise<number> {
    const now = new Date().toISOString();
    const result = await this.service.database
      .query()
      .updateTable('crmPlans')
      .set({ status: 'expired', updatedAt: now })
      .where('status', '=', 'pending')
      .where('expiresAt', '<', now)
      .execute();
    return Number(result.updatedCount ?? 0);
  }

  private async decidable(
    actor: Actor,
    id: string,
    revision: number,
  ): Promise<PlanView> {
    await this.expireDue();
    const plan = await this.get(actor, id);
    if (plan.status !== 'pending')
      throw new CrmError(
        plan.status === 'expired' ? 'planExpired' : 'planDecided',
        409,
      );
    if (plan.revision !== revision) throw new CrmError('conflict', 409);
    return plan;
  }

  // Ends a plan that did not run (voided, stale, failed) and tells the
  // conversation.
  private async close(
    actor: Actor,
    plan: PlanView,
    status: 'voided' | 'stale' | 'failed',
    failure: Row | null,
  ): Promise<PlanView> {
    const now = new Date().toISOString();
    const result = await this.service.database
      .query()
      .updateTable('crmPlans')
      .set({
        status,
        deciderUserId: actor.id,
        decidedAt: now,
        failure: failure ? JSON.stringify(failure) : null,
        updatedAt: now,
      })
      .where('id', '=', plan.id)
      .where('status', '=', status === 'voided' ? 'pending' : 'executing')
      .where('revision', '=', plan.revision)
      .execute();
    if (Number(result.updatedCount ?? 0) !== 1)
      throw new CrmError('conflict', 409);
    const closed = await this.get(actor, plan.id);
    await this.tell({ plan: closed, decision: status });
    return closed;
  }

  private async reopen(id: string): Promise<void> {
    await this.service.database
      .query()
      .updateTable('crmPlans')
      .set({ status: 'pending', updatedAt: new Date().toISOString() })
      .where('id', '=', id)
      .where('status', '=', 'executing')
      .execute();
  }

  private async tell(outcome: PlanOutcome): Promise<void> {
    await this.onDecided?.(outcome).catch(() => undefined);
  }

  // The first step whose record changed since the plan was made.
  private async staleStep(
    actor: Actor,
    steps: PlanStepView[],
  ): Promise<Row | null> {
    for (const step of steps) {
      const baseline = step.check ? baselineOf(step.check) : null;
      if (!baseline?.updatedAt) continue;
      const current = await this.service
        .get(actor, baseline.entity, baseline.id)
        .catch(() => null);
      if (!current || iso(current.updatedAt) !== baseline.updatedAt)
        return { position: step.position, code: 'stale' };
    }
    return null;
  }

  // Read the plan and its steps together on the caller's connection.
  private async load(
    id: string,
    query = this.service.database.query(),
  ): Promise<PlanView> {
    const plan = await query
      .selectFrom('crmPlans')
      .selectAll()
      .where('id', '=', id)
      .executeTakeFirst();
    if (!plan) throw new CrmError('notFound', 404);
    const rows = await query
      .selectFrom('crmPlanRows')
      .selectAll()
      .where('planId', '=', id)
      .orderBy('position', 'asc')
      .execute();
    return {
      id: toText(plan.id),
      title: toText(plan.title),
      summary: plan.summary == null ? null : toText(plan.summary),
      // Expired once its time has passed, whether or not stored so yet.
      status:
        toText(plan.status) === 'pending' &&
        (iso(plan.expiresAt) ?? '') < new Date().toISOString()
          ? 'expired'
          : (toText(plan.status) as PlanStatus),
      revision: Number(plan.revision),
      proposerUserId: toText(plan.proposerUserId),
      agentId: plan.agentId == null ? null : toText(plan.agentId),
      agentName: plan.agentName == null ? null : toText(plan.agentName),
      runId: plan.runId == null ? null : toText(plan.runId),
      conversationId:
        plan.conversationId == null ? null : toText(plan.conversationId),
      deciderUserId:
        plan.deciderUserId == null ? null : toText(plan.deciderUserId),
      decidedAt: iso(plan.decidedAt),
      failure: json(plan.failure),
      expiresAt: iso(plan.expiresAt) ?? '',
      createdAt: iso(plan.createdAt) ?? '',
      steps: rows.map((row) => ({
        id: toText(row.id),
        position: Number(row.position),
        op: toText(row.op) as PlanOp,
        ref: row.ref == null ? null : toText(row.ref),
        params: json(row.params) ?? {},
        check: json(row.check) as StepCheck | null,
        status: toText(row.status) as PlanStepView['status'],
        result: json(row.result),
      })),
      titles: {},
    };
  }

  // The plans with the titles of the records their steps' values name
  // (relation fields, old and new), resolved in one round for them all as
  // the reader may read them, so the card links each by its name.
  private async named(actor: Actor, plans: PlanView[]): Promise<PlanView[]> {
    const named = new Map<PlanView, Set<string>>();
    const extra: Partial<Record<Entity, string[]>> = {};
    for (const plan of plans) {
      const ids = new Set<string>();
      for (const step of plan.steps) {
        const fields = definitions[step.check?.entity as Entity]?.fields ?? [];
        for (const change of step.check?.changes ?? []) {
          const relation = fields.find((f) => f.key === change.field)?.relation;
          if (!relation || relation === 'users') continue;
          for (const value of [change.from, change.to].flat()) {
            const id = typeof value === 'string' ? value : '';
            if (!id || id.startsWith('$')) continue;
            ids.add(id);
            (extra[relation] ??= []).push(id);
          }
        }
      }
      named.set(plan, ids);
    }
    const { titles } = Object.keys(extra).length
      ? await resolveTitles(this.service, actor, {}, extra)
      : { titles: {} as Record<string, string> };
    return plans.map((plan) => ({
      ...plan,
      titles: Object.fromEntries(
        [...(named.get(plan) ?? [])]
          .filter((id) => id in titles)
          .map((id) => [id, titles[id]]),
      ),
    }));
  }

  // The mailbox each email of the steps goes from, as the person: the one
  // the step names, else their first that sends. Read before the
  // transaction opens, the Mail plugin reading with connections of its own.
  private async sendersOf(
    actor: Actor,
    steps: { op: PlanOp; params: Row; position: number }[],
  ): Promise<Map<number, Sender>> {
    const senders = new Map<number, Sender>();
    for (const step of steps) {
      if (step.op !== 'mail.send') continue;
      try {
        senders.set(step.position, await this.senderOf(actor, step.params));
      } catch (error) {
        throw new StepRefused(step.position, error);
      }
    }
    return senders;
  }

  private async senderOf(actor: Actor, params: Row): Promise<Sender> {
    const mail = this.workers.mail?.();
    if (!mail) throw new CrmError('noMailbox', 409);
    const context = { actorId: actor.id, locale: actor.locale };
    const [accounts, providers] = await Promise.all([
      mail.listAccounts(context),
      mail.listProviders(),
    ]);
    // As the mail pages offer them (client mail.tsx, sendable).
    const sending = accounts.filter(
      (account) =>
        account.status === 'active' &&
        providers.some(
          (provider) =>
            provider.type === account.provider.type &&
            provider.name === account.provider.name &&
            provider.capabilities.send === true,
        ),
    );
    const wanted = toText(params.accountId ?? '').trim();
    const account = wanted
      ? sending.find((item) => item.id === wanted)
      : sending[0];
    if (!account)
      throw new CrmError('noMailbox', 409, wanted ? 'accountId' : undefined);
    const identities = await mail.listIdentities(context, account.id);
    const identity =
      identities.find((item) => item.isPrimary && item.canSend) ??
      identities.find((item) => item.canSend);
    if (!identity) throw new CrmError('noMailbox', 409);
    return {
      accountId: account.id,
      identityId: identity.id,
      address: identity.address,
    };
  }

  // The WhatsApp conversation each message step writes to, read as the
  // person before the transaction opens (the service reads with
  // connections of its own, which SQLite cannot open inside one): one they
  // may not read, or none by that id, refuses the step as sending would.
  private async whatsappsOf(
    actor: Actor,
    steps: { op: PlanOp; params: Row; position: number }[],
  ): Promise<Map<number, Row>> {
    const conversations = new Map<number, Row>();
    if (!steps.some((step) => step.op === 'whatsapp.send'))
      return conversations;
    const service = this.workers.whatsapp?.();
    for (const step of steps) {
      if (step.op !== 'whatsapp.send') continue;
      if (!service)
        throw new StepRefused(
          step.position,
          new CrmError('whatsappUnavailable', 409),
        );
      const id = toText(step.params.conversationId).trim();
      if (!id)
        throw new StepRefused(
          step.position,
          new CrmError('required', 400, 'conversationId'),
        );
      try {
        conversations.set(
          step.position,
          await service.conversation(actor, id, { pageSize: 1 }),
        );
      } catch (error) {
        throw new StepRefused(step.position, error);
      }
    }
    return conversations;
  }

  // Sends again the emails of a carried-out plan that did not go: only
  // steps that failed or whose delivery is unknown, each taken by one
  // conditional update so two retries cannot both run it. Attachments
  // uploaded before are read from the step's result and reused.
  private async retryMail(
    actor: Actor,
    id: string,
    revision: number,
    positions: number[],
  ): Promise<PlanView> {
    const plan = await this.get(actor, id);
    if (plan.revision !== revision) throw new CrmError('conflict', 409);
    if (plan.status !== 'executed') throw new CrmError('planDecided', 409);
    const wanted = [...new Set(positions)];
    const steps = wanted.map((position) => {
      const step = plan.steps.find((item) => item.position === position);
      if (
        !step ||
        step.op !== 'mail.send' ||
        (step.status !== 'failed' && step.status !== 'unknown')
      )
        throw new CrmError('invalidInput', 400, 'retry');
      return step;
    });
    for (const step of steps) {
      const claimed = await this.service.database
        .query()
        .updateTable('crmPlanRows')
        .set({ status: 'pending' })
        .where('id', '=', step.id)
        .where('status', 'in', ['failed', 'unknown'])
        .execute();
      if (Number(claimed.updatedCount ?? 0) !== 1)
        throw new CrmError('conflict', 409);
      let sender: Sender;
      try {
        sender = await this.senderOf(actor, step.params);
      } catch (error) {
        // What was uploaded before stays on the step for the next try.
        await this.saveStep(step.id, 'failed', {
          code: error instanceof CrmError ? error.code : 'noMailbox',
          ...cachedAttachments(attachmentsOf(step.result)),
        });
        continue;
      }
      try {
        await this.sendMail(actor, sender, mailOf(step.params, sender), {
          planId: plan.id,
          id: step.id,
        });
      } catch (error) {
        await this.saveStep(step.id, 'failed', {
          code: error instanceof CrmError ? error.code : 'mailFailed',
          ...cachedAttachments(attachmentsOf(step.result)),
        });
      }
    }
    return this.get(actor, id);
  }

  // Sends a confirmed plan's email once its changes are committed, as the
  // person, and writes how that went on its step: sent (or queued by the
  // provider), failed (the step can be retried), or unknown (the provider
  // did not say; a retry sends with the same idempotency key, so a mail that
  // did go is not sent twice). The rest of the plan stands either way.
  private async sendMail(
    actor: Actor,
    sender: Sender,
    mail: PlanMail,
    row: { planId: string; id: string },
  ): Promise<void> {
    // What earlier attempts uploaded for this step, if any.
    const stored = json(
      (
        await this.service.database
          .query()
          .selectFrom('crmPlanRows')
          .select('result')
          .where('id', '=', row.id)
          .executeTakeFirst()
      )?.result,
    );
    const attachments = attachmentsOf(stored);
    let result: Row;
    let status: PlanStepView['status'] = 'done';
    try {
      const service = this.workers.mail?.();
      if (!service) throw new CrmError('noMailbox', 409);
      const context = { actorId: actor.id, locale: actor.locale };
      const attachmentIds = await this.uploadAttachments(
        actor,
        service,
        context,
        mail.salesDocumentIds ?? [],
        row.id,
        attachments,
      );
      const submission = await service.sendMessage(context, {
        accountId: sender.accountId,
        identityId: sender.identityId,
        to: mail.to.map((address) => ({ address })),
        cc: mail.cc.map((address) => ({ address })),
        subject: mail.subject,
        text: mail.text,
        ...(attachmentIds.length ? { attachmentIds } : {}),
        // One delivery per step, however often this runs.
        idempotencyKey: `crm-plan:${row.planId}:${row.id}`,
      });
      const delivery = toText(submission.status);
      if (delivery === 'failed' || delivery === 'cancelled')
        throw new CrmError('mailFailed', 502);
      if (
        delivery === 'unknown' ||
        delivery === 'pending' ||
        delivery === 'submitting'
      ) {
        // The provider did not say: neither sent nor failed.
        status = 'unknown';
        result = {
          submissionId: submission.id,
          delivery,
          ...cachedAttachments(attachments),
        };
      } else {
        result = { submissionId: submission.id, delivery };
        await this.workers.mailSent?.(actor.id).catch(() => undefined);
      }
    } catch (error) {
      status = 'failed';
      result = {
        code: error instanceof CrmError ? error.code : 'mailFailed',
        ...cachedAttachments(attachments),
      };
    }
    await this.saveStep(row.id, status, result);
  }

  // Sends a confirmed plan's WhatsApp message once its changes are
  // committed, through the WhatsApp service as the person, which checks
  // that they may read the conversation and hold sendWhatsApp. Its outcome
  // is written on the step: sent, or failed with the reason; the rest of
  // the plan stands either way. The service keeps every message it tried,
  // so a failed one shows in the conversation too, but it has no
  // idempotency key: the CRM never sends a step again (no retry), and a
  // message whose send was interrupted between Meta's answer and this
  // write is settled only by reading the conversation.
  private async sendWhatsApp(
    actor: Actor,
    service: WhatsAppService,
    conversationId: string,
    text: string,
    row: { id: string },
  ): Promise<void> {
    let status: PlanStepView['status'] = 'done';
    let result: Row;
    try {
      const conversation = await service.send(actor, conversationId, { text });
      const messages = Array.isArray(conversation.messages)
        ? (conversation.messages as Row[])
        : [];
      // The message just written: the newest sent from the CRM.
      const sent = [...messages]
        .reverse()
        .find(
          (message) =>
            toText(message.direction) === 'out' &&
            toText(message.origin) === 'crm',
        );
      const messageId = sent ? toText(sent.id) : '';
      const meta = sent ? toText(sent.errorCode ?? '') : '';
      if (sent && toText(sent.status) === 'failed') {
        status = 'failed';
        result = {
          code: meta === 'meta_131047' ? 'windowClosed' : 'whatsappFailed',
          ...(meta ? { detail: meta } : {}),
          ...(messageId ? { messageId } : {}),
        };
      } else {
        result = {
          ...(messageId ? { messageId } : {}),
          ...(sent?.status ? { delivery: toText(sent.status) } : {}),
        };
      }
    } catch (error) {
      status = 'failed';
      result = {
        code: error instanceof CrmError ? error.code : 'whatsappFailed',
      };
    }
    await this.saveStep(row.id, status, result);
  }

  // The sales documents as PDFs, uploaded as the person so the email can
  // carry them: each read with their own access and laid out as its
  // printable PDF, under the file name a download would have. One uploaded
  // for this step before is reused while it lasts, and each upload is
  // written to the step's result at once, so a retry after a failure
  // uploads nothing again. A document they may no longer read, or one that
  // cannot be drawn or uploaded, throws, and sendMail sends nothing.
  private async uploadAttachments(
    actor: Actor,
    service: MailService,
    context: { actorId: string; locale?: string },
    salesDocumentIds: string[],
    rowId: string,
    attachments: AttachmentCache,
  ): Promise<string[]> {
    const attachmentIds: string[] = [];
    const now = new Date().toISOString();
    for (const documentId of salesDocumentIds) {
      const kept = attachments[documentId];
      if (kept && (!kept.expiresAt || kept.expiresAt > now)) {
        attachmentIds.push(kept.id);
        continue;
      }
      const { filename, buffer } = await this.service.printSalesDocumentPdf(
        actor,
        documentId,
        { lang: actor.locale },
      );
      const uploaded = await service.uploadAttachment(context, {
        fileName: filename,
        contentType: 'application/pdf',
        size: buffer.length,
        stream: new Blob([new Uint8Array(buffer)]).stream(),
      });
      attachments[documentId] = {
        id: uploaded.id,
        ...(uploaded.expiresAt ? { expiresAt: toText(uploaded.expiresAt) } : {}),
      };
      attachmentIds.push(uploaded.id);
      await this.saveAttachments(rowId, attachments);
    }
    return attachmentIds;
  }

  // The step's outcome, as the card and a retry read it.
  private async saveStep(
    rowId: string,
    status: PlanStepView['status'],
    result: Row,
  ): Promise<void> {
    await this.service.database
      .query()
      .updateTable('crmPlanRows')
      .set({ status, result: JSON.stringify(result) })
      .where('id', '=', rowId)
      .execute();
  }

  // What has been uploaded for a step so far, written before the mail goes.
  private async saveAttachments(
    rowId: string,
    attachments: AttachmentCache,
  ): Promise<void> {
    await this.service.database
      .query()
      .updateTable('crmPlanRows')
      .set({ result: JSON.stringify({ attachments }) })
      .where('id', '=', rowId)
      .execute();
  }

  // What the attachments are, for the card: each document read as the
  // person (so one they may not read throws), named by its number and the
  // PDF's file name.
  private async attachmentNames(
    actor: Actor,
    salesDocumentIds: string[],
    query: QueryAdapter,
  ): Promise<PlanMailAttachment[]> {
    const attachments: PlanMailAttachment[] = [];
    for (const id of salesDocumentIds) {
      const document = await this.service.get(
        actor,
        'salesDocuments',
        id,
        query,
      );
      attachments.push({
        id,
        name: toText(document.number) || toText(document.name) || id,
        fileName: salesDocumentPdfFileName(document),
      });
    }
    return attachments;
  }

  // One step, inside the transaction `query` belongs to, as `actor`; what
  // it does to its record. What the change starts besides (a follow-up, a
  // notification, an email) waits for the commit through the prepared
  // actor.
  private async runStep(
    actor: Actor,
    query: QueryAdapter,
    step: PlanStepInput,
    position: number,
    refs: Map<string, string>,
    context: StepContext,
  ): Promise<StepCheck> {
    const params = resolveRefs(step.params, refs);
    const remember = (id: string) => {
      refs.set(`$${toText(position)}`, id);
      if (step.ref)
        refs.set(step.ref.startsWith('$') ? step.ref : `$${step.ref}`, id);
    };
    const after = (callback: () => Promise<void> | void) =>
      actor.after?.(async () => {
        await callback();
      });
    return this.handlers[step.op]({
      actor,
      query,
      params,
      remember,
      after,
      context,
      position,
      op: step.op,
    });
  }

  private async changeApproval({
    actor,
    query,
    params,
    op,
  }: StepExecution): Promise<StepCheck> {
    const id = toText(params.approvalId);
    const before = await this.service.get(actor, 'approvals', id, query);
    const record = await this.service.approvalAction(
      actor,
      id,
      op === 'approval.submit' ? 'submit' : 'withdraw',
      toText(params.comment ?? ''),
      query,
    );
    return checkOf('approvals', before, { status: record.status });
  }

  private readonly handlers: Record<
    PlanOp,
    (args: StepExecution) => Promise<StepCheck>
  > = {
    'record.create': async ({ actor, query, params, remember, after }) => {
      const entity = asEntity(toText(params.entity));
      const values = object(params.values);
      const record = await this.service.save(
        actor,
        entity,
        values,
        undefined,
        query,
      );
      remember(record.id);
      after(() =>
        afterCreate(
          this.service,
          this.workers,
          actor,
          entity,
          record,
          params.followUp !== false,
        ),
      );
      return {
        entity,
        id: null,
        name: toText(record.name),
        changes: Object.entries(values).map(([field, to]) => ({
          field,
          from: null,
          to,
        })),
      };
    },
    'record.update': async ({ actor, query, params, after }) => {
      const entity = asEntity(toText(params.entity));
      const id = toText(params.id);
      const values = object(params.values);
      const before = await this.service.get(actor, entity, id, query, 'update');
      const hooked = await beforeUpdate(this.service, actor, entity, id, query);
      const record = await this.service.save(actor, entity, values, id, query);
      after(() => afterUpdate(this.service, actor, entity, id, hooked, record));
      return checkOf(entity, before, values);
    },
    'lead.convert': async ({ actor, query, params, after }) => {
      const id = toText(params.leadId);
      const before = await this.service.get(actor, 'leads', id, query);
      const lead = await convertLead(
        this.service,
        actor,
        id,
        object(params.conversion),
        query,
      );
      if (lead.convertedOpportunityId && params.followUp !== false)
        after(() =>
          this.service.opportunityOpened?.(
            actor,
            toText(lead.convertedOpportunityId),
          ),
        );
      return checkOf('leads', before, { status: 'converted' });
    },
    'lead.claim': async ({ actor, query, params }) => {
      const id = toText(params.leadId);
      const before = await this.service.get(actor, 'leads', id, query);
      await claimLead(this.service, actor, id, query);
      return checkOf('leads', before, { ownerId: actor.id });
    },
    'lead.release': async ({ actor, query, params }) => {
      const id = toText(params.leadId);
      const before = await this.service.get(actor, 'leads', id, query);
      await releaseLead(this.service, actor, id, params.reason, query);
      const check = checkOf('leads', before, { ownerId: null });
      check.changes.push({
        field: 'reason',
        from: null,
        to: toText(params.reason).trim(),
      });
      return check;
    },
    'comment.create': async ({ actor, query, params }) => {
      const entity = asEntity(toText(params.entity));
      const id = toText(params.id);
      const record = await this.service.get(actor, entity, id, query);
      await this.service.addCommentIn(
        actor,
        query,
        entity,
        id,
        params.text,
        params.mentions,
      );
      return {
        entity,
        id,
        name: toText(record.name),
        changes: [{ field: 'comment', from: null, to: params.text }],
      };
    },
    'task.recordOutcome': async ({ actor, query, params, after }) => {
      const id = toText(params.taskId);
      const before = await this.service.get(
        actor,
        'tasks',
        id,
        query,
        'update',
      );
      if (before.status !== 'open') throw new CrmError('taskChanged', 409);
      const values: Row = {
        status: 'completed',
        ...(toText(params.outcome ?? '').trim()
          ? { result: toText(params.outcome).trim() }
          : {}),
      };
      const record = await this.service.save(actor, 'tasks', values, id, query);
      if (params.followUp !== false)
        after(() => this.service.taskCompleted?.(actor, record));
      return checkOf('tasks', before, values);
    },
    'approval.submit': (args) => this.changeApproval(args),
    'approval.withdraw': (args) => this.changeApproval(args),
    'approval.decide': async ({ actor, query, params }) => {
      const id = toText(params.approvalId);
      const decision = toText(params.decision);
      if (decision !== 'approve' && decision !== 'reject')
        throw new CrmError('invalidInput', 400, 'decision');
      const comment = toText(params.comment ?? '').trim();
      const before = await this.service.get(actor, 'approvals', id, query);
      const record = await this.service.approvalAction(
        actor,
        id,
        decision,
        comment,
        query,
      );
      const check = checkOf('approvals', before, { status: record.status });
      if (comment)
        check.changes.push({ field: 'comment', from: null, to: comment });
      return check;
    },
    'suggestion.decide': async ({ actor, query, params }) => {
      const entity = toText(params.entity);
      if (!['leads', 'opportunities', 'tasks'].includes(entity))
        throw new CrmError('invalidInput', 400, 'entity');
      const id = toText(params.recordId);
      const decision = params.decision === 'dismiss' ? 'dismiss' : 'accept';
      const before = await this.service.get(actor, entity as Entity, id, query);
      const entry = await pendingSuggestion(
        query,
        entity,
        id,
        toText(params.entryId ?? ''),
      );
      const settings = await this.service.settings(query);
      let taskId: unknown;
      if (entity === 'tasks') {
        const preparer = this.workers.tasks?.();
        if (!preparer) throw new CrmError('aiDisabled', 409);
        await preparer.decideIn(actor, query, settings, {
          taskId: id,
          entryId: entry.id,
          decision,
        });
      } else if (entity === 'leads') {
        const evaluator = this.workers.leads();
        if (!evaluator) throw new CrmError('aiDisabled', 409);
        const verdict = object(entry.ai.result);
        taskId = (
          await evaluator.decideIn(actor, query, settings, {
            leadId: id,
            entryId: entry.id,
            decision,
            // The web findings, all ticked as on the card.
            fields: entry.ai.enrichedAt ? [] : fieldsOf(verdict.enrich),
          })
        ).ai.taskId;
      } else {
        const evaluator = this.workers.opportunities();
        if (!evaluator) throw new CrmError('aiDisabled', 409);
        const verdict = object(entry.ai.result);
        taskId = (
          await evaluator.decideIn(actor, query, settings, {
            opportunityId: id,
            entryId: entry.id,
            decision,
            // The card's own: every update and finding ticked, every
            // approval kept with its default approver, every contact.
            fields: [
              ...fieldsOf(verdict.updates),
              ...(entry.ai.enrichedAt ? [] : fieldsOf(verdict.enrich)),
            ],
            approvals: Array.isArray(verdict.approvals)
              ? verdict.approvals.map((_, index) => ({ index }))
              : [],
          })
        ).ai.taskId;
      }
      const after = await this.service.get(actor, entity as Entity, id, query);
      const fields = new Set(
        definitions[entity as Entity].fields.map((field) => field.key),
      );
      const check = checkOf(
        entity as Entity,
        before,
        Object.fromEntries(
          Object.entries(after).filter(([field]) => fields.has(field)),
        ),
      );
      const task = taskId
        ? await this.service
            .get(actor, 'tasks', toText(taskId), query)
            .catch(() => null)
        : null;
      check.changes = [
        {
          field: 'suggestion',
          from: null,
          to: toText(object(entry.ai.result).summary ?? ''),
        },
        ...check.changes,
        ...(task
          ? [{ field: 'nextTask', from: null, to: toText(task.name) }]
          : []),
      ];
      return check;
    },
    'mail.send': async ({ actor, query, params, after, context, position }) => {
      const sender = context.senders.get(position);
      if (!sender) throw new CrmError('noMailbox', 409);
      const mail = mailOf(params, sender);
      const entity = params.entity ? asEntity(toText(params.entity)) : null;
      const record =
        entity && params.recordId
          ? await this.service.get(
              actor,
              entity,
              toText(params.recordId),
              query,
            )
          : null;
      const row = context.row;
      if (row) after(() => this.sendMail(actor, sender, mail, row));
      // The card names the attachments, read as the person: one they may
      // not read refuses the plan here. Carrying it out reads them again
      // to send, where a failure fails the email alone.
      if (!row && mail.salesDocumentIds)
        mail.attachments = await this.attachmentNames(
          actor,
          mail.salesDocumentIds,
          query,
        );
      return {
        entity: entity ?? 'contacts',
        id: record ? toText(record.id) : null,
        name: record ? toText(record.name) : '',
        changes: [],
        mail,
      };
    },
    'whatsapp.send': async ({
      actor,
      query,
      params,
      after,
      context,
      position,
    }) => {
      const whatsapp = this.workers.whatsapp?.();
      if (!whatsapp) throw new CrmError('whatsappUnavailable', 409);
      const conversationId = toText(params.conversationId).trim();
      if (!conversationId)
        throw new CrmError('required', 400, 'conversationId');
      const text = toText(params.text ?? '').trim();
      if (!text) throw new CrmError('required', 400, 'text');
      if (text.length > MAX_WHATSAPP_TEXT)
        throw new CrmError('invalidInput', 400, 'text');
      const entity = params.entity ? asEntity(toText(params.entity)) : null;
      const record =
        entity && params.recordId
          ? await this.service.get(
              actor,
              entity,
              toText(params.recordId),
              query,
            )
          : null;
      const row = context.row;
      if (row) {
        // Sent once the changes are committed, as an email is, and its
        // outcome written on its step: the rest of the plan stands.
        after(() =>
          this.sendWhatsApp(actor, whatsapp, conversationId, text, row),
        );
        return {
          entity: entity ?? 'contacts',
          id: record ? toText(record.id) : null,
          name: record ? toText(record.name) : '',
          changes: [],
        };
      }
      // Read before the transaction opened: what the card shows, the
      // customer and the words, and that the person may read it at all.
      const conversation = context.whatsapps?.get(position);
      if (!conversation) throw new CrmError('notFound', 404);
      const contact = object(conversation.contact);
      const number = conversation.number ? object(conversation.number) : null;
      const linked = conversation.record ? object(conversation.record) : null;
      return {
        entity:
          entity ?? (linked ? (toText(linked.entity) as Entity) : 'contacts'),
        id: record ? toText(record.id) : linked ? toText(linked.id) : null,
        name: record ? toText(record.name) : linked ? toText(linked.name) : '',
        changes: [],
        whatsapp: {
          conversationId,
          to: toText(contact.name),
          phone: contact.phone == null ? null : toText(contact.phone),
          from: number ? toText(number.phone) : '',
          text,
        },
      };
    },
  };
}

// The waiting suggestion a step decides: the one it names, else the
// record's newest.
async function pendingSuggestion(
  query: QueryAdapter,
  entity: string,
  recordId: string,
  entryId: string,
) {
  let select = query
    .selectFrom('crmHistory')
    .selectAll()
    .where('entity', '=', entity)
    .where('recordId', '=', recordId)
    .where('action', '=', 'ai');
  select = entryId
    ? select.where('id', '=', entryId)
    : select.where('aiStatus', '=', 'pending');
  const row = await select.orderBy('createdAt', 'desc').executeTakeFirst();
  if (!row) throw new CrmError('evaluationDecided', 409);
  const entry = readEntry<Row>(row);
  if (entry.status !== 'pending' || !entry.ai.result)
    throw new CrmError('evaluationDecided', 409);
  return entry;
}

// The fields a card's list proposes (`{ field }` each).
function fieldsOf(items: unknown): string[] {
  return Array.isArray(items)
    ? items.map((item) => toText(object(item).field)).filter(Boolean)
    : [];
}

// Addresses as a step gives them: a list, or one string split at commas.
function addressesOf(value: unknown): string[] {
  const items = Array.isArray(value)
    ? value
    : toText(value ?? '').split(/[,;]/u);
  return items
    .map((item) =>
      typeof item === 'object' && item
        ? toText(object(item).address ?? '')
        : toText(item),
    )
    .map((item) => item.trim())
    .filter(Boolean);
}

// Ids a step gives as a list: each once, in order, empty ones left out.
function idsOf(value: unknown): string[] {
  const items = Array.isArray(value) ? value : [];
  return [...new Set(items.map((item) => toText(item).trim()).filter(Boolean))];
}

// The email a `mail.send` step sends, whole: from the mailbox found for it,
// to whom, what it says. Throws what would refuse it.
function mailOf(params: Row, sender: Sender): PlanMail {
  const salesDocumentIds = idsOf(params.salesDocumentIds);
  if (salesDocumentIds.length > MAX_MAIL_DOCUMENTS)
    throw new CrmError('invalidInput', 400, 'salesDocumentIds');
  const mail: PlanMail = {
    from: sender.address,
    to: addressesOf(params.to),
    cc: addressesOf(params.cc),
    subject: toText(params.subject ?? '').trim(),
    text: toText(params.text ?? '').trim(),
    ...(salesDocumentIds.length ? { salesDocumentIds } : {}),
  };
  if (!mail.to.length) throw new CrmError('required', 400, 'to');
  if (!mail.subject) throw new CrmError('required', 400, 'subject');
  if (!mail.text) throw new CrmError('required', 400, 'text');
  return mail;
}

// What a step's stored result says was uploaded for it, by document id.
function attachmentsOf(result: Row | null): AttachmentCache {
  const attachments: AttachmentCache = {};
  const stored = result?.attachments;
  if (!stored || typeof stored !== 'object' || Array.isArray(stored))
    return attachments;
  for (const [documentId, value] of Object.entries(stored as Row)) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) continue;
    const entry = value as Row;
    const id = toText(entry.id);
    if (!id) continue;
    attachments[documentId] = {
      id,
      ...(entry.expiresAt ? { expiresAt: toText(entry.expiresAt) } : {}),
    };
  }
  return attachments;
}

// The attachment cache as a step's result keeps it, when there is one.
function cachedAttachments(attachments: AttachmentCache): Row {
  return Object.keys(attachments).length ? { attachments } : {};
}

// What a step decides or changes that another plan's step must not do as
// well: a field of a record, a suggestion, an approval's state, mail to an
// address. A record a step creates conflicts with nothing, nor does a
// comment; a value naming a record the plan creates (`$1`) is left out.
function conflictKeys(step: Pick<PlanStepInput, 'op' | 'params'>): string[] {
  const p = step.params;
  const known = (...parts: unknown[]): string | null => {
    const texts = parts.map((part) => toText(part ?? ''));
    return texts.some((text) => !text || text.startsWith('$'))
      ? null
      : texts.join(':');
  };
  const keys: (string | null)[] = [];
  switch (step.op) {
    case 'record.update':
      for (const field of Object.keys(object(p.values)))
        keys.push(known(p.entity, p.id, field));
      break;
    case 'task.recordOutcome':
      keys.push(known('tasks', p.taskId, 'status'));
      break;
    case 'lead.convert':
      keys.push(known('leads', p.leadId, 'status'));
      break;
    case 'lead.claim':
    case 'lead.release':
      keys.push(known('leads', p.leadId, 'ownerId'));
      break;
    case 'approval.submit':
    case 'approval.withdraw':
    case 'approval.decide':
      keys.push(known('approvals', p.approvalId, 'status'));
      break;
    case 'suggestion.decide':
      keys.push(known('suggestion', p.entity, p.recordId));
      break;
    case 'mail.send':
      for (const address of [...addressesOf(p.to), ...addressesOf(p.cc)])
        keys.push(known('mail', address.toLowerCase()));
      break;
    // Two waiting plans writing to the same conversation would send both
    // messages: as two emails to the same address, the newer replaces the
    // older.
    case 'whatsapp.send':
      keys.push(known('whatsapp', p.conversationId));
      break;
    default:
      break;
  }
  return keys.filter((key): key is string => Boolean(key));
}

// A later step names a record an earlier one created by `$<position>` or
// its ref, wherever an id goes.
function resolveRefs(value: Row, refs: Map<string, string>): Row {
  const walk = (item: unknown): unknown => {
    if (typeof item === 'string' && refs.has(item)) return refs.get(item);
    if (Array.isArray(item)) return item.map(walk);
    if (item && typeof item === 'object')
      return Object.fromEntries(
        Object.entries(item).map(([key, inner]) => [key, walk(inner)]),
      );
    return item;
  };
  return walk(value) as Row;
}

// What a change does to an existing record: each field that differs.
function checkOf(entity: Entity, before: Row, values: Row): StepCheck {
  return {
    entity,
    id: toText(before.id),
    // A lead by its title, as everywhere else ("Name / Company"); the other
    // records' titles need their company looked up, so their own name.
    name: entity === 'leads' ? titleOf(entity, before) : toText(before.name),
    changes: Object.entries(values)
      .filter(
        ([field, to]) =>
          JSON.stringify(before[field] ?? null) !== JSON.stringify(to ?? null),
      )
      .map(([field, to]) => ({ field, from: before[field] ?? null, to })),
    updatedAt: iso(before.updatedAt),
  };
}

function baselineOf(
  check: StepCheck | undefined,
): { entity: Entity; id: string; updatedAt: string } | null {
  return check?.id && check.updatedAt
    ? { entity: check.entity, id: check.id, updatedAt: check.updatedAt }
    : null;
}

function failureOf(error: StepRefused): Row {
  const cause = error.cause;
  return cause instanceof CrmError
    ? {
        position: error.position,
        code: cause.code,
        ...(cause.field ? { field: cause.field } : {}),
        ...(cause.detail ? { detail: cause.detail } : {}),
      }
    : { position: error.position, code: 'serverError' };
}

// A refused step, as the agent reads it: which step, and the CRM's reason.
function refusal(error: StepRefused): unknown {
  const cause = error.cause;
  if (!(cause instanceof CrmError)) return cause;
  return new CrmError(
    'planStepRefused',
    400,
    `steps.${toText(error.position)}`,
    `${cause.code}${cause.field ? `: ${cause.field}` : ''}`,
  );
}

export const crmPlansToken: ServiceToken<CrmPlans> =
  createServiceToken<CrmPlans>('crm/plans');
