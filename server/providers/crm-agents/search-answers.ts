import type { Agents } from '@nocobase/app-plugin-agents/server/tokens';
import { toText } from '../crm/schema.js';
import type { CrmService } from '../crm/service.js';
import { jsonValue } from '../crm/values.js';

// The global search's AI answers (search-dialog.tsx): a question asked from
// the search is a conversation of its own, source SEARCH_SOURCE, answered
// in the dialog and listed nowhere (the conversation lists leave the source
// out). It stays only when the person goes on asking in it, which makes it
// an ordinary conversation of the source `crm`; otherwise it is deleted
// when they leave the answer, and one left behind (a window closed on it)
// by the daily sweep. The CRM owns the source change. The plugin deletes
// the conversation and its related data as its owner.

type Conversations = Pick<Agents['conversations'], 'delete'>;

// Deletes one conversation as its owner. One already gone (a second
// discard, or the sweep beside it) counts as done rather than failed:
// false then, true when this call deleted it.
async function deleteConversation(
  conversations: Conversations,
  userId: string,
  conversationId: string,
): Promise<boolean> {
  try {
    await conversations.delete(userId, conversationId);
    return true;
  } catch (error) {
    if ((error as { code?: unknown } | null)?.code === 'CONVERSATION_NOT_FOUND')
      return false;
    throw error;
  }
}

export const SEARCH_SOURCE = 'crm-search';
// What a kept one becomes: the CRM's own conversations.
const KEPT_SOURCE = 'crm';
// One left behind is swept once it is this old.
const STALE_MS = 60 * 60 * 1000;
// Where answers kept before they changed source were listed.
const LEGACY_KEPT_ROW = 'search-answers';

// The person goes on asking: the conversation stays theirs, as one of the
// CRM's.
export async function keepSearchAnswer(
  service: CrmService,
  userId: string,
  conversationId: string,
): Promise<boolean> {
  const query = service.database.query();
  const conversation = await query
    .selectFrom('agConversations')
    .select('source')
    .where('id', '=', conversationId)
    .where('userId', '=', userId)
    .executeTakeFirst();
  if (!conversation) return false;
  if (toText(conversation.source) === SEARCH_SOURCE)
    await query
      .updateTable('agConversations')
      .set({ source: KEPT_SOURCE })
      .where('id', '=', conversationId)
      .execute();
  return true;
}

// The person leaves the answer: the conversation goes.
export async function discardSearchAnswer(
  service: CrmService,
  conversations: Conversations,
  userId: string,
  conversationId: string,
): Promise<void> {
  const conversation = await service.database
    .query()
    .selectFrom('agConversations')
    .select('id')
    .where('id', '=', conversationId)
    .where('userId', '=', userId)
    .where('source', '=', SEARCH_SOURCE)
    .executeTakeFirst();
  if (conversation)
    await deleteConversation(conversations, userId, conversationId);
}

// The daily sweep: every answer nobody kept, left an hour or more. One that
// cannot be deleted is reported to `failed` and left for the next pass; the
// rest are still swept.
export async function sweepSearchAnswers(
  service: CrmService,
  conversations: Conversations,
  now = new Date(),
  failed?: (error: unknown, conversationId: string) => void,
): Promise<{ deleted: number; failed: number }> {
  const query = service.database.query();
  // Answers kept while they kept their source, listed in a settings row,
  // become the CRM's conversations first.
  const legacy = await query
    .selectFrom('crmSettings')
    .select('value')
    .where('id', '=', LEGACY_KEPT_ROW)
    .executeTakeFirst();
  if (legacy) {
    const value = jsonValue(legacy.value);
    const kept = Array.isArray(value) ? value.map(toText) : [];
    if (kept.length)
      await query
        .updateTable('agConversations')
        .set({ source: KEPT_SOURCE })
        .where('id', 'in', kept)
        .where('source', '=', SEARCH_SOURCE)
        .execute();
    await query
      .deleteFrom('crmSettings')
      .where('id', '=', LEGACY_KEPT_ROW)
      .execute();
  }
  const left = await query
    .selectFrom('agConversations')
    .select(['id', 'userId', 'createdAt'])
    .where('source', '=', SEARCH_SOURCE)
    .execute();
  let deleted = 0;
  let failures = 0;
  for (const conversation of left) {
    const at = Date.parse(toText(conversation.createdAt));
    if (!Number.isFinite(at) || now.getTime() - at < STALE_MS) continue;
    const id = toText(conversation.id);
    try {
      if (
        await deleteConversation(conversations, toText(conversation.userId), id)
      )
        deleted++;
    } catch (error) {
      failures++;
      failed?.(error, id);
    }
  }
  return { deleted, failed: failures };
}
