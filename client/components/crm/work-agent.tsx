import type { ReactElement } from 'react';
import { useCrmText } from './api.js';
import { useWorkAgentName, type Work } from './work-agent-name.js';

// A sentence naming the agent (`{{agent}}` in the text at `textKey`), its
// name set off from the words around it and named as an agent, "<name>
// Agent" (`agentWork.words.actor`), with no avatar: plain words that wrap as
// a sentence does, their spaces kept, level with the words around them. The
// assistant alone has an avatar (assistant-avatar.tsx).
export function AgentSentence({
  textKey,
  name,
  nameClassName = 'font-medium text-foreground',
  asAgent = true,
}: {
  textKey: string;
  name: string;
  // The name in bold black among the words, by default; in a button, a
  // chip or a tooltip, their own colour.
  nameClassName?: string;
  // "<name> Agent", by default; a button's, a chip's or a tooltip's words
  // ("Run <name>") keep the name alone.
  asAgent?: boolean;
}): ReactElement {
  const { text } = useCrmText();
  // The name's place marked by a character no text holds (U+E000, from the
  // private use area), the words split around it.
  const [before = '', after = ''] = String(
    text(textKey, { agent: '\ue000' }),
  ).split('\ue000');
  return (
    <span>
      {before}
      <span className={nameClassName}>
        {asAgent ? text('agentWork.words.actor', { agent: name }) : name}
      </span>
      {after}
    </span>
  );
}

// "Proposed by <agent> Agent", beside the merge proposal. Nothing without
// the agent. The captures and a task's outcome name no agent (since
// 2026-12-03: their "Organised by" line went, the AI button saying enough).
export function WorkAgentLabel({
  work,
  className = '',
}: {
  work: Work;
  className?: string;
}): ReactElement | null {
  const name = useWorkAgentName(work);
  if (!name) return null;
  return (
    <span
      className={`inline-flex items-center gap-1 text-xs text-muted-foreground ${className}`}
    >
      <AgentSentence textKey='agentWork.by.propose' name={name} />
    </span>
  );
}

// A record's AI words naming its work's agent (`agentWork.words.<wordKey>`):
// its buttons, chips, cards, progress and timeline lines.
// The AI's own words (`fallback`) while the work has no agent of its own.
// For an attribute or a pin's title, which take text alone, useAgentWords.
export function AgentWords({
  work,
  wordKey,
  fallback,
  inButton = false,
  bare = false,
}: {
  work: Work;
  wordKey: string;
  fallback: string;
  // In a button, a chip or a tooltip: the name alone, in their colour, the
  // AI's sparkle leading them.
  inButton?: boolean;
  // In the words' own weight and colour: who did an entry on the timeline,
  // named where a person is named there.
  bare?: boolean;
}): ReactElement {
  const { text } = useCrmText();
  const name = useWorkAgentName(work);
  return name ? (
    <AgentSentence
      textKey={`agentWork.words.${wordKey}`}
      name={name}
      {...(inButton
        ? { nameClassName: 'font-medium', asAgent: false }
        : bare
          ? { nameClassName: '' }
          : {})}
    />
  ) : (
    <>{text(fallback)}</>
  );
}
