import type { ReactElement } from 'react';
import { useCrmText } from './api.js';

// Where an AI suggestion stands, in a word beside the chip's name (waiting,
// accepted, ignored, replaced, failed), in the chip's own AI colour at full
// strength so it stays above 3:1 on the chip's tint in every theme (a lighter
// primary fell to 2.7:1); the word's normal weight sets it off the bold name,
// and only a failure reads in the destructive colour.
export function AiStatusWord({
  status,
}: {
  readonly status: string;
}): ReactElement {
  const { text } = useCrmText();
  return (
    <span
      className={`shrink-0 ${
        status === 'failed' ? 'text-destructive' : 'text-primary'
      }`}
    >
      {text(`aiChip.status.${status}`, {
        defaultValue: text('aiChip.status.done'),
      })}
    </span>
  );
}
