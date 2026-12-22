import type { QueryAdapter, Row } from '@nocobase/db';
import type { Actor } from './authorization.js';
import type { CrmService, CrmMessage } from './service.js';
import { CrmError, object, asEntity, toText, type Entity } from './schema.js';
import { LIST_LIMIT, LONG_TEXT_LIMIT } from './limits.js';
import { jsonValue } from './values.js';
import { array } from './record-fields.js';
import { randomUUID } from 'node:crypto';
// A comment's stored changes: its text and, when it has any, the colleagues it
// mentions and the files attached to it (ids of `crmFiles`).
function commentChanges(
  text: string,
  mentions: readonly string[],
  attachments: readonly string[] = [],
): { text: string; mentions?: string[]; attachments?: string[] } {
  return {
    text,
    ...(mentions.length ? { mentions: [...mentions] } : {}),
    ...(attachments.length ? { attachments: [...attachments] } : {}),
  };
}
// A comment's text: within a long text's length, and something to say
// unless files say it.
function commentText(value: unknown, files = false): string {
  const text = typeof value === 'string' ? value.trim() : '';
  if ((!text && !files) || text.length > LONG_TEXT_LIMIT)
    throw new CrmError('invalidInput', 400, 'text');
  return text;
}

// Every reply under the given comments, at any depth, oldest first.
export async function repliesUnder(
  query: QueryAdapter,
  ids: readonly string[],
): Promise<Row[]> {
  const found: Row[] = [];
  let level = [...ids];
  for (let depth = 0; level.length && depth < 50; depth += 1) {
    const rows = await query
      .selectFrom('crmHistory')
      .selectAll()
      .where('replyToId', 'in', level)
      .where('action', '=', 'comment')
      .execute();
    found.push(...rows);
    level = rows.map((row) => toText(row.id));
  }
  return found.sort(
    (left, right) =>
      toText(left.createdAt).localeCompare(toText(right.createdAt)) ||
      toText(left.id).localeCompare(toText(right.id)),
  );
}

export class CrmComments {
  constructor(
    private readonly service: CrmService,
    private readonly notify: (
      message: CrmMessage & { actorId: string },
    ) => Promise<boolean>,
  ) {}
  // Comments: what a person (or the AI, confirmed) writes into a record's
  // activity feed, stored with its history as action 'comment' and the text in
  // `changes`. Anyone who may read the record may add one; only the author
  // may change or remove it, and only while they may still read the record.
  async addComment(
    actor: Actor,
    entity: Entity,
    id: string,
    text: unknown,
    // The colleagues the comment @-mentions, by id; each is told once the comment
    // is saved (mentioned()).
    mentions?: unknown,
    // The comment or reply of the same record it answers: a reply hangs
    // under what it answers, a reply to a reply under that reply.
    replyTo?: unknown,
    // Files uploaded for it, by id, which the record's readers may then
    // open (canReadFile) and its attachments tab lists.
    attachments?: unknown,
  ): Promise<Row> {
    const files = await this.commentFileIds(actor, attachments);
    const body = commentText(text, files.length > 0);
    await this.service.get(actor, entity, id);
    const mentioned = await this.mentionIds(actor, mentions);
    const thread = replyTo ? await this.thread(entity, id, replyTo) : null;
    const comment = {
      id: randomUUID(),
      entity,
      recordId: id,
      actorId: actor.id,
      action: 'comment',
      fromValue: null,
      toValue: null,
      changes: JSON.stringify(commentChanges(body, mentioned, files)),
      previous: null,
      source: actor.via ?? null,
      origin: actor.origin ? JSON.stringify(actor.origin) : null,
      replyToId: thread?.parentId ?? null,
      createdAt: new Date().toISOString(),
    };
    await this.service.database.transaction(async ({ query }) => {
      await query.insertInto('crmHistory').values(comment).execute();
      // Writing down what happened with a new lead is working it.
      if (entity === 'leads')
        await this.service.leadWorked(query, actor, id, comment.createdAt);
    });
    this.mentioned(actor, entity, id, comment.id, mentioned);
    // A reply tells the thread: whoever wrote the comment and whoever replied
    // before, but not whom the reply mentions, who is told so already.
    if (thread)
      for (const recipientId of thread.people.filter(
        (person) => !mentioned.includes(person),
      ))
        void this.notify({
          entity,
          recordId: id,
          recipientId,
          actorId: actor.id,
          event: 'replied',
          key: `record-notification:${entity}:${id}:replied:${recipientId}:${comment.id}`,
          commentId: comment.id,
        }).catch(() => undefined);
    return {
      ...comment,
      changes: commentChanges(body, mentioned, files),
      editedAt: null,
    };
  }
  // The files a comment carries: a list of file ids, each one the writer may
  // read (their own upload, or a file already on what they read); those it
  // carried before (`kept`) stay without asking again.
  private async commentFileIds(
    actor: Actor,
    value: unknown,
    kept: readonly string[] = [],
  ): Promise<string[]> {
    if (value === undefined || value === null) return [];
    if (!Array.isArray(value) || value.length > LIST_LIMIT)
      throw new CrmError('invalidInput', 400, 'attachments');
    const ids = [...new Set(value.map(toText).filter(Boolean))];
    for (const fileId of ids)
      if (
        !kept.includes(fileId) &&
        !(await this.service.canReadFile(actor, fileId))
      )
        throw new CrmError('notFound', 404, 'attachments');
    return ids;
  }
  // A comment written inside a transaction already open (a plan's steps,
  // plans/engine.ts): plain text with mentions, read through that
  // transaction, the colleagues it names told only once it commits (through
  // the prepared actor's `after`), so a rolled-back rehearsal tells no one.
  async addCommentIn(
    actor: Actor,
    query: QueryAdapter,
    entity: Entity,
    id: string,
    text: unknown,
    mentions?: unknown,
  ): Promise<Row> {
    const body = commentText(text, false);
    await this.service.get(actor, entity, id, query);
    const active = new Set(
      (actor.users ?? (await this.service.users(actor)))
        .filter((user) => !user.disabled)
        .map((user) => toText(user.id)),
    );
    const mentioned = [
      ...new Set(
        (Array.isArray(mentions) ? mentions : [])
          .map((person) => toText(person))
          .filter((person) => person && person !== actor.id),
      ),
    ]
      .filter((person) => active.has(person))
      .slice(0, 20);
    const comment = {
      id: randomUUID(),
      entity,
      recordId: id,
      actorId: actor.id,
      action: 'comment',
      fromValue: null,
      toValue: null,
      changes: JSON.stringify(commentChanges(body, mentioned, [])),
      previous: null,
      source: actor.via ?? null,
      origin: actor.origin ? JSON.stringify(actor.origin) : null,
      replyToId: null,
      createdAt: new Date().toISOString(),
    };
    await query.insertInto('crmHistory').values(comment).execute();
    if (entity === 'leads')
      await this.service.leadWorked(query, actor, id, comment.createdAt);
    actor.after?.(() => {
      this.mentioned(actor, entity, id, comment.id, mentioned);
      return Promise.resolve();
    });
    return {
      ...comment,
      changes: commentChanges(body, mentioned, []),
      editedAt: null,
    };
  }
  // The files on a record's comments and replies, newest first, each with
  // the comment that carries it and who wrote it: the record's attachments
  // tab lists them beside its own.
  async commentFiles(
    actor: Actor,
    entity: Entity,
    id: string,
  ): Promise<{ fileId: string; commentId: string; actorId: string }[]> {
    await this.service.get(actor, entity, id);
    const rows = await this.service.database
      .query()
      .selectFrom('crmHistory')
      .select(['id', 'actorId', 'changes', 'createdAt'])
      .where('entity', '=', entity)
      .where('recordId', '=', id)
      .where('action', '=', 'comment')
      .orderBy('createdAt', 'desc')
      .execute();
    return rows.flatMap((row) =>
      array(object(jsonValue(row.changes) ?? {}).attachments).map((fileId) => ({
        fileId: toText(fileId),
        commentId: toText(row.id),
        actorId: toText(row.actorId),
      })),
    );
  }
  // The thread a reply joins: what it answers, which must be a comment or a
  // reply of the same record, and everyone who has written in that thread,
  // from its comment down.
  private async thread(
    entity: Entity,
    recordId: string,
    replyTo: unknown,
  ): Promise<{ parentId: string; people: string[] }> {
    const query = this.service.database.query();
    const parent = await query
      .selectFrom('crmHistory')
      .select(['id', 'replyToId'])
      .where('id', '=', toText(replyTo))
      .where('entity', '=', entity)
      .where('recordId', '=', recordId)
      .where('action', '=', 'comment')
      .executeTakeFirst();
    if (!parent) throw new CrmError('notFound', 404);
    // Up to the comment the thread hangs from.
    let root = parent;
    for (let depth = 0; root.replyToId && depth < 50; depth += 1) {
      const up = await query
        .selectFrom('crmHistory')
        .select(['id', 'replyToId'])
        .where('id', '=', toText(root.replyToId))
        .executeTakeFirst();
      if (!up) break;
      root = up;
    }
    const writers = await query
      .selectFrom('crmHistory')
      .select('actorId')
      .where('id', 'in', [
        toText(root.id),
        ...(await repliesUnder(query, [toText(root.id)])).map((row) =>
          toText(row.id),
        ),
      ])
      .execute();
    return {
      parentId: toText(parent.id),
      people: [
        ...new Set(writers.map((row) => toText(row.actorId)).filter(Boolean)),
      ],
    };
  }
  // The colleagues a comment may mention: active accounts other than the
  // writer, each once, at most twenty. Whether one may read the record is
  // not asked here: a message to someone who may not is never delivered
  // (CrmProvider's deliver reads the record as its recipient).
  private async mentionIds(actor: Actor, raw: unknown): Promise<string[]> {
    const ids = [
      ...new Set(
        (Array.isArray(raw) ? raw : [])
          .map((id) => toText(id))
          .filter((id) => id && id !== actor.id),
      ),
    ].slice(0, 20);
    if (!ids.length) return [];
    const rows = await this.service.database
      .query()
      .selectFrom('user')
      .select(['id', 'disabledAt'])
      .where('id', 'in', ids)
      .execute();
    const active = new Set(
      rows.filter((row) => row.disabledAt == null).map((row) => toText(row.id)),
    );
    return ids.filter((id) => active.has(id));
  }
  // Tells each colleague a comment newly mentions, once the comment is saved; the
  // comment's id keys the message, so one mention is one message.
  private mentioned(
    actor: Actor,
    entity: Entity,
    recordId: string,
    commentId: string,
    recipients: readonly string[],
  ): void {
    for (const recipientId of recipients)
      void this.notify({
        entity,
        recordId,
        recipientId,
        actorId: actor.id,
        event: 'mentioned',
        key: `record-notification:${entity}:${recordId}:mentioned:${recipientId}:${commentId}`,
        commentId,
      }).catch(() => undefined);
  }
  async editComment(
    actor: Actor,
    commentId: string,
    text: unknown,
    mentions?: unknown,
    // Its files as they now stand; left out, they stay as they were.
    attachments?: unknown,
  ): Promise<Row> {
    const comment = await this.ownComment(actor, commentId);
    if (object(jsonValue(comment.changes) ?? {}).deleted)
      throw new CrmError('notFound', 404);
    const editedAt = new Date().toISOString();
    const previous = object(jsonValue(comment.changes) ?? {});
    const had = array(previous.attachments).map(toText);
    const files =
      attachments === undefined
        ? had
        : await this.commentFileIds(actor, attachments, had);
    const body = commentText(text, files.length > 0);
    const mentioned = await this.mentionIds(actor, mentions);
    // Only those the edit adds are told; who was mentioned already was told
    // when they were.
    const before = new Set(
      (Array.isArray(previous.mentions) ? previous.mentions : []).map(toText),
    );
    // The comment changes in place; the feed also says, at the time of the
    // edit, who changed a comment and to what.
    await this.service.database.transaction(async ({ query }) => {
      await query
        .updateTable('crmHistory')
        .set({
          changes: JSON.stringify(commentChanges(body, mentioned, files)),
          previous: JSON.stringify({ text: toText(previous.text ?? '') }),
          editedAt,
        })
        .where('id', '=', commentId)
        .execute();
      await query
        .insertInto('crmHistory')
        .values({
          id: randomUUID(),
          entity: comment.entity,
          recordId: comment.recordId,
          actorId: actor.id,
          action: 'commentEdited',
          fromValue: null,
          toValue: null,
          // Which comment: the timeline's "edited a comment" leads to it.
          changes: JSON.stringify({ text: body, commentId }),
          previous: null,
          source: actor.via ?? null,
          origin: actor.origin ? JSON.stringify(actor.origin) : null,
          createdAt: editedAt,
        })
        .execute();
    });
    this.mentioned(
      actor,
      asEntity(toText(comment.entity)),
      toText(comment.recordId),
      commentId,
      mentioned.filter((id) => !before.has(id)),
    );
    return {
      ...comment,
      changes: commentChanges(body, mentioned, files),
      editedAt,
    };
  }
  // Removing a comment leaves its place in the feed to say one was removed,
  // by whom and when, without the text its author took back.
  // A comment or a reply with replies under it keeps its place for them: its
  // text goes and it reads as deleted. One without goes, and with it each
  // deleted place above it that is left with nothing under it.
  async removeComment(actor: Actor, commentId: string): Promise<void> {
    const comment = await this.ownComment(actor, commentId);
    const under = await this.service.database
      .query()
      .selectFrom('crmHistory')
      .select('id')
      .where('replyToId', '=', commentId)
      .execute();
    if (under.length) {
      await this.service.database
        .query()
        .updateTable('crmHistory')
        .set({
          changes: JSON.stringify({ text: '', deleted: true }),
          previous: null,
          editedAt: new Date().toISOString(),
        })
        .where('id', '=', commentId)
        .execute();
      return;
    }
    await this.service.database.transaction(async ({ query }) => {
      await query
        .deleteFrom('crmHistory')
        .where('id', '=', commentId)
        .execute();
      if (comment.replyToId) {
        let parentId = toText(comment.replyToId);
        for (let depth = 0; parentId && depth < 50; depth += 1) {
          const parent = await query
            .selectFrom('crmHistory')
            .select(['id', 'changes', 'replyToId'])
            .where('id', '=', parentId)
            .executeTakeFirst();
          const left = await query
            .selectFrom('crmHistory')
            .select('id')
            .where('replyToId', '=', parentId)
            .execute();
          if (
            !parent ||
            left.length ||
            !object(jsonValue(parent.changes) ?? {}).deleted
          )
            break;
          await query
            .deleteFrom('crmHistory')
            .where('id', '=', parentId)
            .execute();
          parentId = toText(parent.replyToId ?? '');
        }
        // A reply's removal is the thread's own affair, not the timeline's.
        return;
      }
      await query
        .insertInto('crmHistory')
        .values({
          id: randomUUID(),
          entity: comment.entity,
          recordId: comment.recordId,
          actorId: actor.id,
          action: 'commentDeleted',
          fromValue: null,
          toValue: null,
          changes: JSON.stringify({}),
          previous: null,
          source: actor.via ?? null,
          origin: actor.origin ? JSON.stringify(actor.origin) : null,
          createdAt: new Date().toISOString(),
        })
        .execute();
    });
  }
  // A comment the actor wrote on a record they may still read; any other
  // entry, or someone else's comment, is refused.
  private async ownComment(actor: Actor, commentId: string): Promise<Row> {
    const comment = await this.service.database
      .query()
      .selectFrom('crmHistory')
      .selectAll()
      .where('id', '=', commentId)
      .where('action', '=', 'comment')
      .executeTakeFirst();
    if (!comment) throw new CrmError('notFound', 404);
    await this.service.get(
      actor,
      asEntity(toText(comment.entity)),
      toText(comment.recordId),
    );
    if (comment.actorId !== actor.id) throw new CrmError('forbidden', 403);
    return comment;
  }
}
