import type { ReactElement } from 'react';
import { StatusBadge } from '#components/status-badge';
import { useVerdictLabel } from './verdict-label.js';
import type { AnyVerdict } from './lead-evaluation.js';
// A verdict as a tag ("Follow up · Grade A"), purple while it waits.
export function VerdictBadge({
  verdict,
  pending = true,
}: {
  verdict: AnyVerdict;
  pending?: boolean;
}): ReactElement {
  const label = useVerdictLabel();
  return (
    <StatusBadge tone={pending ? 'ai' : 'muted'}>{label(verdict)}</StatusBadge>
  );
}
