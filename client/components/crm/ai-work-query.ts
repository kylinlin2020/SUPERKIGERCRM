import { useEffect, useRef } from 'react';
import { useCrmQuery, useRefresh } from './api.js';

// The latest of the AI's suggestion cards on a record (a follow-up, an
// approval's review, a task's preparation), for the chip atop the record
// (AiWorkStatusChip in ai-work.tsx).
// The latest one of a record, read again every few seconds while the AI
// works on it; when it finishes, the page (the record's timeline) catches up.
export function useLatestAiWork<T extends { status: string }>(
  path: string,
  enabled = true,
) {
  const refresh = useRefresh();
  const query = useCrmQuery<T | null>(path, enabled, {
    refetchInterval: (data) => (data?.status === 'running' ? 4000 : false),
  });
  const status = query.data?.status;
  const lastStatusRef = useRef(status);
  useEffect(() => {
    if (lastStatusRef.current === 'running' && status !== 'running')
      void refresh();
    lastStatusRef.current = status;
  }, [status, refresh]);
  return query;
}
