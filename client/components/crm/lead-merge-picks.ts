import { toText, type CrmRecord } from './api.js';

// The owner goes to another person only for whoever may assign leads;
// anyone may keep the kept lead's owner or take the lead themselves.
export function mergeOwnerAllowed(
  side: CrmRecord,
  keepId: string,
  [a, b]: readonly [CrmRecord, CrmRecord],
  meta: { assign?: boolean; userId?: string } | undefined,
): boolean {
  return (
    Boolean(meta?.assign) ||
    toText(side.id) === keepId ||
    side.ownerId === meta?.userId ||
    side.ownerId === (toText(a.id) === keepId ? a : b).ownerId
  );
}

// The lead a field's value is taken from: the reader's pick over the
// proposal's, an owner the reader may not choose falling back to the kept
// lead's. The dialog shows it and the merge sends it.
export function mergePick(
  key: string,
  data: { leads: readonly CrmRecord[]; picks: Record<string, string> },
  keepId: string,
  choices: Record<string, string>,
  meta: { assign?: boolean; userId?: string } | undefined,
): string {
  const chosen = choices[key] ?? data.picks[key] ?? keepId;
  if (key !== 'ownerId') return chosen;
  const [a, b] = data.leads as [CrmRecord, CrmRecord];
  const side =
    chosen === toText(a.id) ? a : chosen === toText(b.id) ? b : undefined;
  return side && !mergeOwnerAllowed(side, keepId, [a, b], meta)
    ? keepId
    : chosen;
}
