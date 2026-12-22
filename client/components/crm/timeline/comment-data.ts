import { toText } from '../api.js';
import { arrayValues, type Data } from '../api.js';

// A comment's text, as its entry keeps it.
export const commentText = (event: { changes?: unknown }): string =>
  toText((event.changes as Data | undefined)?.text ?? '');

// A comment deleted while it had replies: its place kept for them.
export const commentGone = (event: { changes?: unknown }): boolean =>
  Boolean((event.changes as Data | undefined)?.deleted);

// The files attached to a comment, by id.
export const commentFilesOf = (event: { changes?: unknown }): string[] =>
  arrayValues((event.changes as Data | undefined)?.attachments).map(toText);
