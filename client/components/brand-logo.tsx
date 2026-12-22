import { resolveAssetUrl } from '@nocobase/app-client';
import type { HTMLAttributes, ReactElement } from 'react';

// The SUPERKIGER wordmark and its square K mark (public/assets), drawn as a
// mask over the current text colour: one drawing serves light and dark, and
// no coloured image is shipped. The mask keeps the artwork's transparency.
const WORDMARK = resolveAssetUrl('/assets/logo.png');
const MARK = resolveAssetUrl('/assets/logo-mark.png');
// The wordmark's trimmed proportions (837 x 96).
const WORDMARK_ASPECT = '837 / 96';

function BrandMask({
  url,
  aspectRatio,
  className,
  style,
  ...props
}: HTMLAttributes<HTMLSpanElement> & {
  readonly url: string;
  readonly aspectRatio: string;
}): ReactElement {
  return (
    <span
      {...props}
      className={`inline-block shrink-0 bg-current ${className ?? ''}`}
      style={{
        aspectRatio,
        WebkitMaskImage: `url(${url})`,
        maskImage: `url(${url})`,
        WebkitMaskRepeat: 'no-repeat',
        maskRepeat: 'no-repeat',
        WebkitMaskSize: 'contain',
        maskSize: 'contain',
        WebkitMaskPosition: 'center',
        maskPosition: 'center',
        ...style,
      }}
    />
  );
}

export function NocoCrmLogo(
  props: HTMLAttributes<HTMLSpanElement>,
): ReactElement {
  return <BrandMask url={WORDMARK} aspectRatio={WORDMARK_ASPECT} {...props} />;
}

export function NocoCrmMark(
  props: HTMLAttributes<HTMLSpanElement>,
): ReactElement {
  return <BrandMask url={MARK} aspectRatio='1 / 1' {...props} />;
}
