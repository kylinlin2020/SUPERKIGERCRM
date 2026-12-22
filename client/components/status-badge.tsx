import type { ComponentProps, ReactElement } from 'react';
import { cn } from 'cn';
import { Badge } from '#components/ui/badge';

const tones = {
  ai: 'bg-primary/10 text-primary dark:bg-primary/20',
  destructive: 'bg-destructive/10 text-destructive dark:bg-destructive/20',
  secondary: 'bg-secondary text-secondary-foreground',
  neutral: 'bg-muted text-muted-foreground',
  // Informational hints use the brand color. Active CRM states use --status-info.
  info: 'bg-primary/8 text-primary dark:bg-primary/15',
  statusInfo: 'bg-info/10 text-info dark:bg-info/20',
  warning: 'bg-(--status-warning-background) text-(--status-warning)',
  success: 'bg-(--status-success-background) text-(--status-success)',
  // Application change: what kind of thing a row is (a contact's role, a
  // WhatsApp number's mode) rather than where it stands, as the CRM's `muted`
  // Badge variant: a tint of the text colour rather than the muted surface.
  muted: 'bg-foreground/7 text-muted-foreground',
};

/**
 * Quiet semantic status labels, a light ground and coloured text without an outline; reserve solid primary fills for
 * actions. Every badge has one compact size (`client/styles.css`); `size='sm'` is still accepted and draws the same.
 */
export function StatusBadge({
  tone = 'neutral',
  size,
  className,
  ...props
}: Omit<ComponentProps<typeof Badge>, 'variant'> & {
  readonly tone?: keyof typeof tones;
  readonly size?: 'sm';
}): ReactElement {
  return (
    <Badge
      {...props}
      data-size={size}
      variant='secondary'
      className={cn(tones[tone], className)}
    />
  );
}
