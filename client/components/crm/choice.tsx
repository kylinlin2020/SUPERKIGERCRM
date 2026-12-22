import type { ReactElement } from 'react';
import { useCrmText } from './api.js';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#components/ui/select';

export function Choice({
  value,
  onChange,
  choices,
  label,
  disabled,
  emptyLabel,
  defaultOpen,
  onOpenChange,
  variant = 'default',
  below = false,
  compact = false,
}: {
  value: string;
  onChange: (v: string) => void;
  choices: { value: string; label: string }[];
  label: string;
  disabled?: boolean;
  emptyLabel?: string;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  // "inline": a quiet trigger for a pick that sits inside a list row — no
  // border until hovered, small type — so the row does not read as a form.
  // "tag": the pick drawn as the grey tag it is read as (a contact's role on
  // a deal), with the chevron saying it can be changed.
  variant?: 'default' | 'inline' | 'tag';
  // Drop the list under the trigger instead of over it: a picker beside
  // other text (a currency next to its amount) must not cover that text.
  below?: boolean;
  // As wide as its value rather than a full field: a short code (a currency)
  // edited in place keeps the width it is read at.
  compact?: boolean;
}): ReactElement {
  const { text } = useCrmText();
  const items = [
    { value: '', label: emptyLabel ?? text('choose') },
    ...choices,
  ];
  return (
    <Select
      value={value || ''}
      items={items}
      onValueChange={(v) => onChange(v ?? '')}
      disabled={disabled}
      defaultOpen={defaultOpen}
      onOpenChange={onOpenChange ? (open) => onOpenChange(open) : undefined}
    >
      <SelectTrigger
        className={
          variant === 'inline'
            ? 'h-7 w-full min-w-0 border-transparent bg-transparent text-xs hover:border-border hover:bg-hover data-[size=default]:h-7'
            : variant === 'tag'
              ? 'h-5.5 w-auto min-w-0 gap-0.5 rounded-md border-transparent bg-foreground/7 px-1.5 py-0 text-xs font-medium text-muted-foreground hover:bg-foreground/12 data-[size=default]:h-5.5 [&_svg]:size-3'
              : compact
                ? 'w-auto min-w-0'
                : 'w-full min-w-32'
        }
        aria-label={label}
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent
        // A tag is narrower than its choices, so its list opens below it at
        // a width of its own.
        alignItemWithTrigger={!below && variant !== 'tag'}
        align={below ? 'start' : variant === 'tag' ? 'end' : 'center'}
        className={
          variant === 'tag' ? 'min-w-40' : compact ? 'min-w-32' : undefined
        }
      >
        {items.map((item) => (
          <SelectItem key={item.value} value={item.value}>
            {item.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
