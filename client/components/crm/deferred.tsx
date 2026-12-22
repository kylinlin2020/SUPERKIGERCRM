import { lazy, Suspense, type ComponentType } from 'react';
import { Spinner } from '#components/ui/spinner';

// A record stays on screen while the selected tab or editor loads.
export function deferred<P extends object>(
  load: () => Promise<ComponentType<P>>,
) {
  const Component = lazy(async () => ({ default: await load() }));
  return function Deferred(props: P) {
    return (
      <Suspense fallback={<Spinner />}>
        <Component {...props} />
      </Suspense>
    );
  };
}
