import type {
  Expression,
  ExpressionBuilder,
  QueryAdapter,
  Row,
  SqlBool,
} from '@nocobase/db';
import type { CrmService, ListOptions } from './service.js';
import type { RecordWrite } from './record-write.js';
import { conditions, outputFields, type Actor } from './authorization.js';
import {
  definitions,
  object,
  toText,
  type CrmRecord,
  type Entity,
} from './schema.js';
import { jsonValue } from './values.js';
import { repliesUnder } from './comments.js';
import { doesTask } from './task-participants.js';
import { randomUUID } from 'node:crypto';
import { readEntry } from './ai-entries.js';

// A detail page's related lists and history come this many at a time.
export const RELATED_PAGE = 20;
// What of a task its lead, company, opportunity or contact is told on its
// timeline: added, moved (its due time), handed to another owner, completed
// or cancelled, and deleted. Its other edits stay on the task.
const TOLD = ['dueAt', 'ownerId'];
const TOLD_STATUSES = ['completed', 'cancelled'];

export interface HistoryOptions {
  page?: number;
  pageSize?: number;
  source?: string;
  // Only the comments, for the comments beside a record's particulars.
  action?: string;
}

// Whether a field kept its value through a save: instants compare as the
// same moment, and JSON values (participants, contact roles) by content.
function sameValue(before: unknown, after: unknown): boolean {
  const plain = (value: unknown): unknown =>
    value instanceof Date ? value.toISOString() : (value ?? null);
  return JSON.stringify(plain(before)) === JSON.stringify(plain(after));
}

export async function recordSave({
  actor,
  tx,
  entity,
  input,
  previous,
  supplied,
}: RecordWrite): Promise<void> {
  // One entry per save. A status or stage move is not a second row: it is the
  // same save, labelled by what changed and carrying the old and new value.
  const movedField =
    entity === 'opportunities' ? 'stage' : definitions[entity].statusField;
  const moved =
    previous && movedField && previous[movedField] !== input[movedField]
      ? movedField
      : undefined;
  // An update records the fields that actually changed, each with the
  // value it held before, so the history can show "old → new"; a field the
  // save resent unchanged is not a change.
  const changedKeys = previous
    ? Object.keys(supplied).filter(
        (key) => !sameValue(previous[key], input[key]),
      )
    : Object.keys(supplied);
  // A save that changed nothing leaves no entry.
  if (!previous || moved || changedKeys.length)
    await writeHistory(
      tx,
      actor,
      entity,
      toText(input.id),
      !previous ? 'created' : (moved ?? 'updated'),
      moved ? previous?.[moved] : undefined,
      moved ? input[moved] : undefined,
      previous
        ? Object.fromEntries(changedKeys.map((key) => [key, input[key]]))
        : supplied,
      previous
        ? Object.fromEntries(
            changedKeys.map((key) => [key, previous[key] ?? null]),
          )
        : undefined,
    );
}

export async function writeHistory(
  query: QueryAdapter,
  actor: Actor,
  entity: Entity,
  recordId: string,
  action: string,
  fromValue?: unknown,
  toValue?: unknown,
  changes?: Row,
  // The values the changed fields held before an update.
  previousValues?: Row,
): Promise<void> {
  await query
    .insertInto('crmHistory')
    .values({
      id: randomUUID(),
      entity,
      recordId,
      actorId: actor.id,
      action,
      fromValue: fromValue == null ? null : toText(fromValue),
      toValue: toValue == null ? null : toText(toValue),
      changes: JSON.stringify(changes ?? {}),
      previous: previousValues ? JSON.stringify(previousValues) : null,
      source: actor.via ?? null,
      origin: actor.origin ? JSON.stringify(actor.origin) : null,
      createdAt: new Date().toISOString(),
    })
    .execute();
}
export async function recordHistory(
  service: CrmService,
  actor: Actor,
  entity: Entity,
  id: string,
  subject: CrmRecord,
  options: HistoryOptions,
  linkedApprovals?: Promise<CrmRecord[]>,
) {
  // Mail from before the record existed (mail-timeline.ts reaches 180
  // days back) is one entry at the end of its story, `mailBefore`, its
  // conversations inside, rather than one entry per conversation, under
  // which a customer's long correspondence would bury the record's own.
  const born = Date.parse(toText(subject.createdAt ?? ''));
  const createdAt = Number.isNaN(born)
    ? undefined
    : new Date(born).toISOString();
  // The mail alone (a Mail tab's colleagues' conversations) is never
  // folded: every conversation is wanted.
  const foldsMail =
    Boolean(createdAt) &&
    options.action !== 'comment' &&
    options.source !== 'mail';
  // An approval's AI review is its approver's working draft: it reads
  // with the approver's access (precedents on companies the applicant may
  // not see) and leans on a decision not yet made, so no one else reads it.
  // A task's preparation likewise the people doing it: it reads their
  // mail.
  const hideReviews =
    (entity === 'approvals' && subject.approverId !== actor.id) ||
    (entity === 'tasks' && !doesTask(subject, actor.id));
  const readable = outputFields(
    entity,
    await conditions(actor, entity, 'read'),
  );
  const page = Math.max(1, options.page ?? 1);
  const pageSize = Math.min(
    1000,
    Math.max(1, options.pageSize ?? RELATED_PAGE),
  );
  const query = service.database.query();
  // The tasks linked to the record that the reader may see: their
  // planning, edits and outcome are part of the record's story (one
  // deleted is told on the record itself, as taskDeleted). Not for
  // the comments alone.
  const link = (
    {
      leads: 'leadId',
      companies: 'companyId',
      opportunities: 'opportunityId',
    } as Partial<Record<Entity, keyof ListOptions>>
  )[entity];
  const tasks = new Map<string, CrmRecord>();
  if (link && options.action !== 'comment')
    for (const task of await service.recentRecords(actor, 'tasks', {
      [link]: id,
    }))
      tasks.set(toText(task.id), task);
  const taskIds = [...tasks.keys()];
  // A deal's approvals the reader may read: submitted, decided and
  // withdrawn are part of the deal's story too. Only their status
  // changes: an approval's AI review stays its approver's.
  const approvals = new Map<string, CrmRecord>();
  if (entity === 'opportunities' && options.action !== 'comment')
    for (const approval of await (linkedApprovals ??
      service.recentRecords(actor, 'approvals', {
        opportunityId: id,
      })))
      approvals.set(toText(approval.id), approval);
  const approvalIds = [...approvals.keys()];
  const taskFields = taskIds.length
    ? outputFields('tasks', await conditions(actor, 'tasks', 'read'))
    : [];
  const readableOf = (values: Row): Row =>
    Object.fromEntries(
      Object.entries(values).filter(
        ([key]) => TOLD.includes(key) && taskFields.includes(key),
      ),
    );
  // The record's own entries, and those of its tasks that tell.
  const ofRecord = (eb: ExpressionBuilder): Expression<SqlBool> => {
    const own = eb.and([
      eb('entity', '=', entity),
      eb('recordId', '=', id),
      // A reply is read with its comment (below), not as an entry of its
      // own; the comments alone (an AI's reading) take them all.
      ...(options.action === 'comment' ? [] : [eb('replyToId', 'is', null)]),
      ...(foldsMail
        ? [
            eb.or([
              eb('action', '!=', 'mail'),
              eb('createdAt', '>=', createdAt),
            ]),
          ]
        : []),
    ]);
    const linked = [
      ...(taskIds.length
        ? [
            eb.and([
              eb('entity', '=', 'tasks'),
              eb('recordId', 'in', taskIds),
              eb('action', 'in', ['created', 'status', 'updated']),
            ]),
          ]
        : []),
      ...(approvalIds.length
        ? [
            eb.and([
              eb('entity', '=', 'approvals'),
              eb('recordId', 'in', approvalIds),
              eb('action', '=', 'status'),
            ]),
          ]
        : []),
    ];
    return linked.length ? eb.or([own, ...linked]) : own;
  };
  // People's own changes carry no source; the AI's carry `ai` (its own
  // work) or `assistant` (its proposal, confirmed).
  const scoped = <
    Q extends { where(column: string, op: string, value: unknown): Q },
  >(
    select: Q,
  ): Q => {
    const sourced =
      options.source === 'ai'
        ? select.where('source', 'in', ['ai', 'assistant', 'capture'])
        : options.source === 'user'
          ? select.where('source', 'is', null)
          : options.source === 'mail'
            ? select.where('action', '=', 'mail')
            : select;
    const shown = hideReviews
      ? sourced.where('action', 'not in', ['ai', 'aiRevise'])
      : sourced;
    return options.action === 'comment'
      ? shown.where('action', '=', 'comment')
      : shown;
  };
  // A task's edit tells the record only when it changes who has it
  // or when it is (TOLD), and a change of status only to done or called
  // off; its other edits stay on the task. Which
  // fields an edit changed is read from its JSON, so a record with
  // tasks is filtered and paged here rather than by the database (a
  // record's history is short).
  const told = (event: Row): boolean =>
    event.entity !== 'tasks' ||
    entity === 'tasks' ||
    event.action === 'created' ||
    (event.action === 'status' &&
      TOLD_STATUSES.includes(toText(event.toValue))) ||
    (event.action === 'updated' &&
      Object.keys(object(jsonValue(event.changes) ?? {})).some((key) =>
        TOLD.includes(key),
      ));
  const ordered = scoped(
    query.selectFrom('crmHistory').selectAll().where(ofRecord),
  )
    .orderBy('createdAt', 'desc')
    .orderBy('id', 'asc');
  let rows: Row[];
  let total: number;
  if (taskIds.length) {
    const all = (await ordered.execute()).filter(told);
    total = all.length;
    rows = all.slice((page - 1) * pageSize, page * pageSize);
  } else {
    const count = await scoped(
      query
        .selectFrom('crmHistory')
        .select((eb) => [eb.fn.countAll().as('total')])
        .where(ofRecord),
    ).executeTakeFirst();
    total = Number(count?.total ?? 0);
    rows = await ordered
      .limit(pageSize)
      .offset((page - 1) * pageSize)
      .execute();
  }
  // The earlier mail, newest first (its latest gives the entry its time),
  // unless the reader filtered to the AI's or people's entries, which leave
  // mail out anyway.
  const earlier =
    foldsMail && !options.source
      ? await query
          .selectFrom('crmHistory')
          .selectAll()
          .where('entity', '=', entity)
          .where('recordId', '=', id)
          .where('action', '=', 'mail')
          .where('createdAt', '<', createdAt!)
          .orderBy('createdAt', 'desc')
          .orderBy('id', 'asc')
          .execute()
      : [];
  // It comes after every other entry: on the page where the list ends.
  const position = total;
  if (earlier.length) total += 1;
  const data: Row[] = rows.map((event) =>
    // One of the deal's approvals changing status: the approval as it now
    // reads, and its decision comment once decided.
    event.entity === 'approvals' && entity !== 'approvals'
      ? (() => {
          const approval = approvals.get(toText(event.recordId))!;
          return {
            ...event,
            changes: {},
            previous: null,
            ai: null,
            approval: {
              id: approval.id,
              name: approval.name,
              topic: approval.topic,
              status: approval.status,
              decisionComment: approval.decisionComment ?? null,
            },
          };
        })()
      : // A task's entry: the task as it now reads (name, status, due
        // time, result) and, for a new due time, the one before.
        // (Not the task's own history, whose entries are its own.)
        event.entity === 'tasks' && entity !== 'tasks'
        ? (() => {
            const task = tasks.get(toText(event.recordId))!;
            const changes = object(jsonValue(event.changes) ?? {});
            const previous = object(jsonValue(event.previous) ?? {});
            return {
              ...event,
              // When it is due; for an edit, the fields it changed
              // that the record is told of and the reader may read, before
              // and after.
              changes:
                event.action === 'created'
                  ? { dueAt: changes.dueAt ?? null }
                  : event.action === 'updated'
                    ? readableOf(changes)
                    : {},
              previous:
                event.action === 'updated' ? readableOf(previous) : null,
              ai: null,
              task: {
                id: task.id,
                name: task.name,
                status: task.status,
                dueAt: task.dueAt ?? null,
                result: task.result ?? null,
              },
            };
          })()
        : // A comment's text is the comment, not a field of the record; an edit
          // entry carries the text as changed, and a person's instruction to
          // the AI to redo a card (aiRevise) its words, a mail
          // conversation (mail-timeline.ts) its summary, a customer's
          // WhatsApp day (whatsapp/service.ts) its counts, and a company
          // signal (company-signals.ts) what was found and where, and a
          // shipment (sales-documents.ts) the products it moved and what is
          // left of them.
          event.action === 'comment' ||
            event.action === 'mail' ||
            event.action === 'whatsapp' ||
            event.action === 'signal' ||
            event.action === 'ship' ||
            event.action === 'commentEdited' ||
            event.action === 'aiRevise' ||
            event.action === 'taskDeleted'
          ? {
              ...event,
              changes: object(jsonValue(event.changes) ?? {}),
              previous:
                event.previous == null
                  ? null
                  : object(jsonValue(event.previous) ?? {}),
              ai: null,
            }
          : {
              ...event,
              changes:
                event.action === 'merged'
                  ? (() => {
                      // A merge (lead-merge.ts): the lead merged in, by its
                      // readable fields, and what came over with it.
                      const merge = object(jsonValue(event.changes) ?? {});
                      return {
                        lead: Object.fromEntries(
                          Object.entries(object(merge.lead ?? {})).filter(
                            ([key]) => key === 'id' || readable.includes(key),
                          ),
                        ),
                        tasks: merge.tasks ?? 0,
                        comments: merge.comments ?? 0,
                        // A lead not yet saved, merged from the capture review.
                        ...(merge.captured ? { captured: true } : {}),
                      };
                    })()
                  : Object.fromEntries(
                      Object.entries(
                        object(jsonValue(event.changes) ?? {}),
                      ).filter(
                        ([key]) =>
                          readable.includes(key) ||
                          // The lead pool's particulars, which are no
                          // field of the lead: why it was released, how
                          // long it was quiet before the recall
                          // (lead-pool.ts).
                          (event.action === 'released' && key === 'reason') ||
                          (event.action === 'recalled' && key === 'days'),
                      ),
                    ),
              // Null for entries written before earlier values were kept.
              previous:
                event.previous == null
                  ? null
                  : Object.fromEntries(
                      Object.entries(
                        object(jsonValue(event.previous) ?? {}),
                      ).filter(([key]) => readable.includes(key)),
                    ),
              ...(!readable.includes(definitions[entity].statusField ?? '')
                ? { fromValue: null, toValue: null }
                : {}),
              // The AI's own work: what it concluded and where that stands.
              ...(event.action === 'ai'
                ? (() => {
                    const entry = readEntry(event);
                    return { aiStatus: entry.status, ai: entry.ai };
                  })()
                : { ai: null }),
            },
  );
  // Each comment's replies at any depth, oldest first, each naming what it
  // answers (the page draws the tree).
  const commentIds = data
    .filter((row) => row.action === 'comment' && options.action !== 'comment')
    .map((row) => toText(row.id));
  if (commentIds.length) {
    const replies = await repliesUnder(query, commentIds);
    const parentOf = new Map(
      replies.map((reply) => [toText(reply.id), toText(reply.replyToId)]),
    );
    const rootOf = (id: string): string => {
      let at = id;
      for (let depth = 0; parentOf.has(at) && depth < 50; depth += 1)
        at = parentOf.get(at)!;
      return at;
    };
    const byComment = new Map<string, Row[]>();
    for (const reply of replies) {
      const root = rootOf(toText(reply.id));
      byComment.set(root, [
        ...(byComment.get(root) ?? []),
        {
          id: reply.id,
          replyToId: reply.replyToId,
          actorId: reply.actorId,
          createdAt: reply.createdAt,
          editedAt: reply.editedAt ?? null,
          source: reply.source ?? null,
          changes: object(jsonValue(reply.changes) ?? {}),
        },
      ]);
    }
    for (const row of data)
      if (row.action === 'comment')
        row.replies = byComment.get(toText(row.id)) ?? [];
  }
  if (
    earlier.length &&
    position >= (page - 1) * pageSize &&
    position < page * pageSize
  )
    data.push({
      id: `mailBefore:${id}`,
      entity,
      recordId: id,
      actorId: null,
      action: 'mailBefore',
      source: 'mail',
      // When the latest of them took place.
      createdAt: earlier[0].createdAt,
      // How many; the Mail tab lists them.
      changes: { count: earlier.length },
      previous: null,
      ai: null,
    });
  return { data, total, page, pageSize };
}
