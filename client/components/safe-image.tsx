import type { ComponentPropsWithoutRef, ReactElement } from 'react';

// Markdown written by a model, or by whoever wrote the text it read, must not
// make the browser fetch another origin on its own: an image URL can carry
// CRM data out in its query string the moment it renders, which is how the
// published prompt-injection leaks against AI CRMs exfiltrated records. Only
// images of this page's own origin, and inline `data:` and `blob:` images
// (charts, attachment previews), load; any other image is shown as a link
// the reader can see and choose to open. `index.html` sets the same limit as
// the page's `img-src` policy, which also covers report previews.
function imageAction(source: string): 'image' | 'link' | 'blocked' {
  if (/^(data:image\/|blob:)/i.test(source)) return 'image';
  try {
    const url = new URL(source, window.location.href);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return 'blocked';
    return url.origin === window.location.origin ? 'image' : 'link';
  } catch {
    return 'blocked';
  }
}

export function SafeImage({
  src,
  alt,
  ...props
}: ComponentPropsWithoutRef<'img'>): ReactElement | null {
  const source = typeof src === 'string' ? src : undefined;
  if (!source) return null;
  const action = imageAction(source);
  if (action === 'image') return <img src={source} alt={alt} {...props} />;
  if (action === 'blocked') return alt ? <span>{alt}</span> : null;
  return (
    <a href={source} target='_blank' rel='noopener noreferrer nofollow'>
      {alt || source}
    </a>
  );
}
