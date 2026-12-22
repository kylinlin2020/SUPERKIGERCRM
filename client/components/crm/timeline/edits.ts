import { toText } from '../api.js';
import { type Data } from '../api.js';

// One person's edits one after another on the timeline read as one entry:
// edits of the same fields whenever they were made, and their updates
// within half an hour of each other whatever the fields, as one save of
// all the fields they changed, each from the value before the first edit
// to the last (status moves only when they move the same field). The timeline
// tells what the record became, not each attempt at getting it right. Only
// the record's own entries, from the same source (an AI proposal confirmed
// stays apart from a person's own edit).
const MERGE_WINDOW = 30 * 60 * 1000;

const editedKeys = (event: Data): string =>
  Object.keys((event.changes as Data | undefined) ?? {})
    .sort()
    .join(',');

const sameEdit = (newer: Data, older: Data): boolean =>
  (newer.action === 'updated' || newer.action === 'status') &&
  newer.action === older.action &&
  newer.entity === older.entity &&
  newer.recordId === older.recordId &&
  newer.actorId === older.actorId &&
  toText(newer.source) === toText(older.source) &&
  (editedKeys(newer) === editedKeys(older) ||
    (newer.action === 'updated' &&
      new Date(toText(newer.mergedFrom ?? newer.createdAt)).getTime() -
        new Date(toText(older.createdAt)).getTime() <=
        MERGE_WINDOW));

export function collapseEdits(events: Data[]): Data[] {
  const kept: Data[] = [];
  // The feed comes newest first: an older entry folds into the one kept
  // above it, adding the fields only it changed and handing it what each
  // field held before. The time between edits is measured from the older
  // of the two, so a long run of edits a few minutes apart stays one.
  for (const event of events) {
    const newer = kept[kept.length - 1];
    if (newer && sameEdit(newer, event)) {
      const olderPrevious = event.previous as Data | undefined;
      const newerPrevious = newer.previous as Data | undefined;
      kept[kept.length - 1] = {
        ...newer,
        changes: {
          ...(event.changes ?? {}),
          ...(newer.changes ?? {}),
        },
        previous:
          olderPrevious || newerPrevious
            ? { ...(newerPrevious ?? {}), ...(olderPrevious ?? {}) }
            : undefined,
        fromValue: event.fromValue ?? newer.fromValue,
        // The run's edges: its time stays the latest edit's, the window
        // reaches back from its oldest.
        mergedFrom: event.createdAt,
      };
    } else kept.push(event);
  }
  return kept;
}
