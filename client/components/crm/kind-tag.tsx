import type { ReactElement } from 'react';
import { StatusBadge } from '#components/status-badge';
import { toText, useCrmText } from './api.js';

// An approval's topic says what kind of thing a row is,
// not where it stands, so it takes the muted colour beside a status's.
export function KindTag({ value }: { value: unknown }): ReactElement {
  const { text } = useCrmText();
  const kind = toText(value ?? '');
  return (
    <StatusBadge tone='muted'>
      {text(`options.${kind}`, { defaultValue: kind })}
    </StatusBadge>
  );
}
