import { useState } from 'react';
import { useCrmApi, useCrmQuery, useMetadata, useRefresh } from './api.js';
import type { EvaluationEntry, FollowedEntity } from './lead-evaluation.js';

// Asking the AI to follow a record up (again), behind EvaluateButton and
// EvaluateMenuItem (lead-evaluation.tsx): whether it may be asked, whether the AI has
// followed the record up before, and asking.
export interface FollowUpRequest {
  // Whose follow-up it asks: the lead's or the deal's.
  readonly entity: FollowedEntity;
  // Whether it may be asked now: a model to ask, and the record's to ask
  // about.
  readonly available: boolean;
  // The record's to ask about but no model to ask: the buttons stay,
  // greyed (ai-buttons.tsx).
  readonly needsModel: boolean;
  // Why it may not be asked although there is a model: a lead in the lead
  // pool, followed up once someone claims it. The buttons stay, greyed.
  readonly blockedBy?: 'pool';
  readonly asked: boolean;
  readonly busy: boolean;
  readonly ask: () => void;
}
export function useFollowUpRequest(
  entity: FollowedEntity,
  recordId: string,
  onError: (error: unknown) => void,
  allowed = true,
  // A lead in the lead pool, which has no owner for the AI to work as.
  pooled = false,
): FollowUpRequest {
  const { data: meta } = useMetadata();
  const api = useCrmApi();
  const refresh = useRefresh();
  const [busy, setBusy] = useState(false);
  const { data: entry } = useCrmQuery<EvaluationEntry | null>(
    `${entity}/${recordId}/evaluations/latest`,
    // Only where it may be asked for: a record page of another kind passes
    // its own id, which names no deal. With or without a model, so the
    // first run's button gives way to the chip either way.
    Boolean(meta) && allowed,
  );
  return {
    entity,
    available: Boolean(meta?.assistant) && allowed && !pooled,
    needsModel: Boolean(meta) && (!meta?.assistant || pooled) && allowed,
    blockedBy: pooled && meta?.assistant ? 'pool' : undefined,
    asked: Boolean(entry),
    busy: busy || entry?.status === 'running',
    ask: () => {
      setBusy(true);
      onError(undefined);
      api(`${entity}/${recordId}/evaluate`, 'POST', {})
        .then(() => refresh())
        .catch(onError)
        .finally(() => setBusy(false));
    },
  };
}
