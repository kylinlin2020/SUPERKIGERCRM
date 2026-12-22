import { useEffect, useRef, type ReactElement } from 'react';
import { Button } from '#components/ui/button';
import { Spinner } from '#components/ui/spinner';
import { useCrmText } from './api.js';

// The end of a list that pages: the next page loads as this scrolls into
// view (within any scrolling column or popover, which clip what the
// viewport sees), a spinner showing while it does, so there is no button to
// press. Where the browser cannot tell (no IntersectionObserver), it is a
// button after all. Lists that expand what they hold (a calendar day, an
// attachment list) keep their own button; tables keep their pages. A page
// that failed (`failed`) is not asked for again by itself: the end says it
// could not load more, with a button to try again.
export function AutoLoadMore({
  hasMore,
  loading,
  onLoad,
  failed = false,
  className = '',
}: {
  hasMore: boolean;
  loading: boolean;
  onLoad: () => void;
  failed?: boolean;
  className?: string;
}): ReactElement | null {
  const { text } = useCrmText();
  const endRef = useRef<HTMLDivElement>(null);
  // The latest callback, so the observer need not restart when it changes.
  const loadRef = useRef(onLoad);
  useEffect(() => {
    loadRef.current = onLoad;
  });
  const observed = typeof IntersectionObserver !== 'undefined';
  useEffect(() => {
    const node = endRef.current;
    if (!node || !hasMore || loading || failed || !observed) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) loadRef.current();
      },
      { rootMargin: '200px' },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [hasMore, loading, failed, observed]);
  if (!hasMore && !loading) return null;
  if (failed && !loading)
    return (
      <div
        role='alert'
        className={`flex items-center justify-center gap-2 py-2 text-sm text-muted-foreground ${className}`}
      >
        {text('loadMoreFailed')}
        <Button variant='ghost' size='sm' onClick={onLoad}>
          {text('globalSearch.retry')}
        </Button>
      </div>
    );
  return (
    <div ref={endRef} className={`flex justify-center py-2 ${className}`}>
      {loading ? (
        <Spinner aria-label={text('loadMore')} />
      ) : (
        !observed && (
          <Button variant='ghost' size='sm' onClick={onLoad}>
            {text('loadMore')}
          </Button>
        )
      )}
    </div>
  );
}
