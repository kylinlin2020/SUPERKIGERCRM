import type { ReactElement, ReactNode } from 'react';
import { useCrmText } from './api.js';

// Shared by follow-ups, approval reviews and task preparation. Keep this
// independent of the editors each card needs.
export function Row({
  label,
  children,
  wide = false,
}: {
  label: string;
  children: ReactNode;
  // A value with a layout of its own (an email draft) under its label,
  // across the whole list rather than in the values' column.
  wide?: boolean;
}): ReactElement {
  const { language } = useCrmText();
  return (
    <>
      <dt className={`text-muted-foreground ${wide ? 'col-span-2' : ''}`}>
        {label}
        {language.startsWith('zh') ? '：' : ':'}
      </dt>
      <dd className={`min-w-0 ${wide ? 'col-span-2' : ''}`}>{children}</dd>
    </>
  );
}
