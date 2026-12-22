import type { ComponentProps } from 'react';
import { format } from 'date-fns';
import { DatePicker } from '../date-picker.js';
import { dateLocale } from './date-locale.js';

export function InlineDate({
  language,
  onPick,
  ...props
}: Omit<ComponentProps<typeof DatePicker>, 'locale' | 'onChange'> & {
  language: string;
  onPick: (day: string) => void;
}) {
  return (
    <DatePicker
      {...props}
      locale={dateLocale(language)}
      onChange={(picked) => onPick(picked ? format(picked, 'yyyy-MM-dd') : '')}
    />
  );
}
