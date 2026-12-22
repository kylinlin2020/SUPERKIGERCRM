import { lazy, Suspense, type ComponentProps } from 'react';
import { markdownLine } from './line-breaks.js';

const Renderer = lazy(async () => ({
  default: (await import('./markdown.js')).Markdown,
}));

export function Markdown(props: ComponentProps<typeof Renderer>) {
  // Plain record notes need no parser. Accept only paragraphs, optionally
  // preceded by the bold field label. Any possible markup goes to GFM.
  const [, label, body] = /^(?:\*\*([^*\n]+)\*\*(?= |：))?([\s\S]*)$/.exec(
    props.children,
  )!;
  if (
    props.compact &&
    !/[\\`*_~<>[\]&@|\r\t]|https?:|www\.|^(?: {2}| ?(?:[-+=#]|\d+[.)]))/im.test(
      (label ?? '') + body,
    )
  ) {
    return (
      <div className={props.className}>
        {body.split(/\n{2,}/).map((paragraph, index) => (
          <p
            // oxlint-disable-next-line react/no-array-index-key -- These plain paragraphs can repeat and have no state.
            key={index}
            className='my-1.5 whitespace-pre-line first:mt-0 last:mb-0'
          >
            {index === 0 && label && <strong>{label}</strong>}
            {paragraph}
          </p>
        ))}
      </div>
    );
  }
  return (
    <Suspense fallback={markdownLine(props.children)}>
      <Renderer {...props} />
    </Suspense>
  );
}
