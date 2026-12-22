import { useEffect, useState, type CSSProperties } from 'react';

import { scrollWithinView } from './scroll-within-view.js';

/**
 * Holds a centred dialog inside what a phone's on-screen keyboard leaves of the screen (mobile.md M6.5). A browser
 * that keeps the layout viewport when the keyboard opens (Safari, and Chrome unless told to resize) would leave a
 * fixed dialog's lower half, its save bar with it, behind the keyboard. While the visual viewport is shorter than the
 * window at no zoom, the dialog is centred in it and no taller than it. Without a keyboard it changes nothing, so the
 * stylesheet's centring holds.
 *
 * Whenever the dialog's scrolling body shrinks, by this or by a browser that resizes the page for its keyboard, the
 * field being typed in is scrolled back into it.
 */
export function useKeyboardFit(
  body: HTMLElement | null,
): CSSProperties | undefined {
  const [visible, setVisible] = useState<{ top: number; height: number }>();
  useEffect(() => {
    const view = window.visualViewport;
    if (!view) return;
    const update = (): void => {
      // A pinch zoom also shrinks the visual viewport; only the keyboard does at scale 1.
      const keyboard =
        Math.abs(view.scale - 1) < 0.01 && view.height < window.innerHeight - 1;
      setVisible(
        keyboard ? { top: view.offsetTop, height: view.height } : undefined,
      );
    };
    update();
    view.addEventListener('resize', update);
    view.addEventListener('scroll', update);
    return () => {
      view.removeEventListener('resize', update);
      view.removeEventListener('scroll', update);
    };
  }, []);
  useEffect(() => {
    if (!body || typeof ResizeObserver === 'undefined') return;
    let height = body.clientHeight;
    const observer = new ResizeObserver(() => {
      const shrank = body.clientHeight < height;
      height = body.clientHeight;
      const field = document.activeElement;
      if (shrank && field instanceof HTMLElement && body.contains(field))
        scrollWithinView(field, { block: 'nearest', behavior: 'auto' });
    });
    observer.observe(body);
    return () => observer.disconnect();
  }, [body]);
  return visible
    ? {
        top: `${String(visible.top + visible.height / 2)}px`,
        maxHeight: `${String(Math.max(visible.height - 16, 0))}px`,
      }
    : undefined;
}
