import type { Row } from '@nocobase/db';
import type { Actor } from './authorization.js';
import { asEntity, toText } from './schema.js';
import { crmNotificationEventOf } from './notification-templates.js';
import type { CrmService } from './service.js';
import { jsonValue } from './values.js';

// What the CRM knows about the in-app notifications it sent a reader, for the
// inbox's detail (the template's InboxSource `notices`): each by its
// notification's id, from the in-app plugin's item, what happened (its kind),
// on which record (its route target), when, and, for a comment that mentioned
// the reader or a reply in a thread they wrote in (its source, sent with
// notify() by CrmProvider's deliver), the comment itself, who wrote it and the
// comment its thread hangs from. One sent before 1.0.0-beta.93, by the CRM's
// former outbox, is known by its record alone. A notification is the reader's
// alone, and the comment is given only while they may still read the record.

export interface CrmNotice {
  notificationId: string;
  source: 'crm';
  kind: 'info';
  type: string;
  subject: { type: string; id: string; label: null };
  decisionKey: null;
  data: Row;
  count: 1;
  resolvedAt: null;
  outcome: null;
}

export async function noticesOf(
  service: CrmService,
  actor: Actor,
  notificationIds: readonly string[],
): Promise<CrmNotice[]> {
  const ids = [...new Set(notificationIds.filter(Boolean))].slice(0, 200);
  if (!ids.length) return [];
  const query = service.database.query();
  const notices: CrmNotice[] = [];
  // Without the in-app plugin's table, they stay plain notifications.
  const items = await query
    .selectFrom('notificationInAppItems')
    .select([
      'notificationId',
      'target',
      'createdAt',
      'kind',
      'sourceType',
      'sourceId',
    ])
    .where('userId', '=', actor.id)
    .where('notificationId', 'in', ids)
    .execute()
    .catch(() => []);
  for (const item of items) {
    const target = (jsonValue(item.target) ?? {}) as Row;
    // A record's page, /<entity>/<id>, or /crm/<entity>/<id> as a notice
    // sent before 2026-10-19 names it.
    const match = /^(?:\/crm)?\/([a-z]+)\/([^/?#]+)/.exec(toText(target.path));
    if (!match || !CRM_ENTITIES.has(match[1] ?? '')) continue;
    const entity = match[1] ?? '';
    const recordId = match[2] ?? '';
    const comment =
      item.sourceType === 'crm.comment'
        ? await commentOf(
            service,
            actor,
            entity,
            recordId,
            toText(item.sourceId),
          )
        : null;
    notices.push({
      notificationId: toText(item.notificationId),
      source: 'crm',
      kind: 'info',
      type: crmNotificationEventOf(toText(item.kind)) ?? '',
      subject: { type: entity, id: recordId, label: null },
      decisionKey: null,
      data: {
        entity,
        recordId,
        actorId:
          comment?.authorId ??
          (await causedBy(
            service,
            actor,
            entity,
            recordId,
            crmNotificationEventOf(toText(item.kind)) ?? '',
            toText(item.createdAt),
          )),
        at: toText(item.createdAt),
        comment: comment && withoutAuthor(comment),
      },
      count: 1,
      resolvedAt: null,
      outcome: null,
    });
  }
  return notices;
}

// Who caused a notification that is not a comment's, for the inbox's detail
// to name: an approval's applicant for a submission or a withdrawal, its
// approver for a decision; for a change of hands or of a task's
// participants, whoever last changed the record by then (a minute's grace,
// the message being sent once the change committed), unless it was the
// reader. None for a reminder or a signal, which nobody caused, nor for a
// record the reader may no longer read.
async function causedBy(
  service: CrmService,
  actor: Actor,
  entity: string,
  recordId: string,
  event: string,
  at: string,
): Promise<string | null> {
  // Nor for the lead pool's: the daily recall is nobody's doing, and its
  // timeline says who gave a lead back (lead-pool.ts).
  if (!event || ['starting', 'signal', 'pooled', 'poolSoon'].includes(event))
    return null;
  let record: Row;
  try {
    record = await service.get(actor, asEntity(entity), recordId);
  } catch {
    return null;
  }
  if (entity === 'approvals') {
    const id = ['approved', 'rejected'].includes(event)
      ? record.approverId
      : record.ownerId;
    return id && toText(id) !== actor.id ? toText(id) : null;
  }
  const until = Date.parse(at);
  if (!Number.isFinite(until)) return null;
  const change = await service.database
    .query()
    .selectFrom('crmHistory')
    .select('actorId')
    .where('recordId', '=', recordId)
    .where('action', 'in', [
      'created',
      'updated',
      'status',
      'stage',
      'converted',
    ])
    .where('actorId', '!=', actor.id)
    .where('createdAt', '<=', new Date(until + 60000).toISOString())
    .orderBy('createdAt', 'desc')
    .limit(1)
    .executeTakeFirst();
  return change?.actorId ? toText(change.actorId) : null;
}

const CRM_ENTITIES = new Set([
  'leads',
  'opportunities',
  'companies',
  'contacts',
  'tasks',
  'approvals',
]);

interface NoticeComment {
  id: string;
  thread: string;
  text: string;
  files: number;
  reply: boolean;
  authorId: string;
}

const withoutAuthor = ({ authorId: _author, ...comment }: NoticeComment) =>
  comment;

// The comment a mention or a reply notification is about, with the comment
// its thread hangs from (the timeline lists threads by it), while the reader
// may still read the record; none for a deleted comment.
async function commentOf(
  service: CrmService,
  actor: Actor,
  entity: string,
  recordId: string,
  commentId: string,
): Promise<NoticeComment | null> {
  try {
    await service.get(actor, asEntity(entity), recordId);
  } catch {
    // A record the reader may no longer read: said without the comment.
    return null;
  }
  const query = service.database.query();
  const entry = await query
    .selectFrom('crmHistory')
    .select(['id', 'changes', 'actorId', 'createdAt', 'replyToId'])
    .where('id', '=', commentId)
    .where('recordId', '=', recordId)
    .where('action', '=', 'comment')
    .executeTakeFirst();
  if (!entry) return null;
  const changes = (jsonValue(entry.changes) ?? {}) as Row;
  // A reply may answer another reply.
  let thread = toText(entry.id);
  let parent = entry.replyToId ? toText(entry.replyToId) : '';
  for (let step = 0; parent && step < 20; step += 1) {
    thread = parent;
    const up = await query
      .selectFrom('crmHistory')
      .select(['replyToId'])
      .where('id', '=', parent)
      .executeTakeFirst();
    parent = up?.replyToId ? toText(up.replyToId) : '';
  }
  if (changes.deleted) return null;
  return {
    id: toText(entry.id),
    thread,
    text: toText(changes.text ?? ''),
    files: Array.isArray(changes.attachments) ? changes.attachments.length : 0,
    reply: Boolean(entry.replyToId),
    authorId: toText(entry.actorId),
  };
}
