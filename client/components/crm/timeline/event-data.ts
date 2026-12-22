import { toText } from '../api.js';
import {
  ArrowRightLeft,
  CirclePlus,
  Mail,
  Merge,
  MessageCircle,
  MessageSquareText,
  PencilLine,
  Sparkles,
  Trash2,
  Undo2,
  HandHelping,
  type LucideIcon,
} from 'lucide-react';
import { type Data } from '../api.js';

// What a task's entry says became of it: planned, moved (only its
// time changed), edited, its status changed, or deleted.
export const taskState = (event: Data): string => {
  if (event.action === 'created') return 'planned';
  if (event.action === 'taskDeleted') return 'deleted';
  if (event.action === 'updated') {
    const keys = Object.keys(event.changes ?? {});
    return keys.includes('dueAt') &&
      keys.every((key) => key === 'dueAt' || key === 'endAt')
      ? 'moved'
      : 'edited';
  }
  // Done or called off; a no-show, recorded before that status went,
  // reads as cancelled.
  return toText(event.toValue) === 'noShow'
    ? 'cancelled'
    : toText(event.toValue);
};

// Each kind of entry's icon on the timeline's rail.
export const eventIcons: Record<string, LucideIcon> = {
  created: CirclePlus,
  updated: PencilLine,
  converted: ArrowRightLeft,
  deleted: Trash2,
  ai: Sparkles,
  // A company signal the Company signals agent found: the AI's work too.
  signal: Sparkles,
  // A comment's entries by what they concern, as files' are: added, edited or
  // removed, all under the comment.
  comment: MessageSquareText,
  commentEdited: MessageSquareText,
  commentDeleted: MessageSquareText,
  // A person asking the AI to redo its card, in their words.
  aiRevise: MessageCircle,
  // A customer's WhatsApp messages of a day (whatsapp/service.ts).
  whatsapp: MessageCircle,
  merged: Merge,
  mail: Mail,
  // The lead pool (lead-pool.ts): claimed from it, given back to it.
  claimed: HandHelping,
  released: Undo2,
  recalled: Undo2,
};

// The lead pool's entries, which carry their own particulars: who had the
// lead and why it went back (lead-pool.ts).
export const poolEvents = new Set(['claimed', 'released', 'recalled']);

// An update that changed a deal's contacts alone (who, or their roles):
// under the Contacts tab's icon, as files are under the clip.
export const contactsOnly = (event: Data): boolean => {
  const keys = Object.keys((event.changes as Data | undefined) ?? {}).filter(
    (key) => key !== 'id',
  );
  return (
    event.action === 'updated' && keys.length === 1 && keys[0] === 'contacts'
  );
};

// An update that changed the files alone, which the timeline reads as
// files added or removed rather than as an update.
export const filesOnly = (event: Data): boolean => {
  const keys = Object.keys((event.changes as Data | undefined) ?? {}).filter(
    (key) => key !== 'id',
  );
  return (
    event.action === 'updated' &&
    keys.length === 1 &&
    keys[0] === 'attachments' &&
    Boolean((event.previous as Data | undefined)?.attachments !== undefined)
  );
};

// Status and stage moves, which the timeline draws as field updates.
export const moves = new Set(['status', 'stage']);
