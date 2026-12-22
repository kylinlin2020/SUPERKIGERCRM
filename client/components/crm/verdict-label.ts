import { useCrmText } from './api.js';
import type { AnyVerdict, DealVerdict } from './evaluation/types.js';

export const isDeal = (verdict: AnyVerdict): verdict is DealVerdict =>
  ['advance', 'continue', 'pause', 'lose'].includes(verdict.recommendation);
// "Follow up · Grade A", "Advance to Validation · Likely": the verdict in a
// few words, for the card and the activity feed.
export function useVerdictLabel(): (verdict: AnyVerdict) => string {
  const { text } = useCrmText();
  return (verdict) =>
    (isDeal(verdict)
      ? [
          verdict.recommendation === 'advance' && verdict.stage
            ? text('evaluation.deal.advanceTo', {
                stage: text(`options.${verdict.stage}`),
              })
            : text(`evaluation.deal.${verdict.recommendation}`),
          verdict.confidence
            ? text(`evaluation.deal.confidence.${verdict.confidence}`)
            : '',
        ]
      : [
          text(`evaluation.${verdict.recommendation}`),
          verdict.grade
            ? text('evaluation.grade', { grade: verdict.grade })
            : '',
        ]
    )
      .filter(Boolean)
      .join(' · ');
}
