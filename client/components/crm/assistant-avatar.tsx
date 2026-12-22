import { Sparkles } from 'lucide-react';
import type { ReactElement } from 'react';

// The assistant's avatar: the AI's sparkle, as the dock and the AI buttons
// draw it, on a tint of the primary colour, round and bordered as the
// header's ✨ button (assistant-header-button.tsx), which looks the same. In place of the Agents plugin's AgentAvatar
// (the first letter of the name), which changes with a rename and reads as
// a person's; the work agents have no avatar at all.
const SIZES = {
  sm: 'size-6 [&_svg]:size-3.5',
  default: 'size-8 [&_svg]:size-4',
} as const;

export function AssistantAvatar({
  size = 'default',
  className = '',
}: {
  size?: keyof typeof SIZES;
  className?: string;
}): ReactElement {
  return (
    <span
      aria-hidden='true'
      data-slot='assistant-avatar'
      className={`inline-flex shrink-0 items-center justify-center rounded-full border border-border bg-primary/10 text-primary ${SIZES[size]} ${className}`}
    >
      <Sparkles />
    </span>
  );
}
