import type { ApiCall } from '@nocobase/app-testing/client';
import { act, screen } from '@testing-library/react';
import { useEffect, useReducer, type ReactElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MoreVersion, useMore } from '../../client/components/crm/api.js';
import { AutoLoadMore } from '../../client/components/crm/auto-load.js';
import { crmText, renderCrm } from '../helpers/crm-client.js';

// A list that grows a page at a time (useMore, client/components/crm/api.ts)
// and its end (AutoLoadMore): a page that fails says so and is not asked
// for again by itself, and the list starts afresh when its first page is
// read again, rather than keep the pages read before it.

const { text } = await crmText();

// The next pages, as each test answers them: a page, a failure, or one
// that has not arrived yet.
const request = vi.fn<(call: ApiCall) => unknown>();

type More = ReturnType<typeof useMore>;
// The hook's latest result, and a way to render it again with what the
// test changed since.
const hookRef: { current: More; rerender: () => void } = {
  current: undefined as unknown as More,
  rerender: () => undefined,
};
// `outer` leaves rendering again to a component around it.
function Probe({
  use,
  outer = false,
}: {
  use: () => More;
  outer?: boolean;
}): ReactElement | null {
  const [, bump] = useReducer((count: number) => count + 1, 0);
  const result = use();
  useEffect(() => {
    hookRef.current = result;
    if (!outer) hookRef.rerender = bump;
  });
  return null;
}
// Renders the hook in the CRM's test application, whose API client sends
// its requests to `request`.
const renderMore = async (use: () => More) => {
  await renderCrm(<Probe use={use} />, { api: request });
  return {
    result: hookRef,
    rerender: () => act(() => hookRef.rerender()),
  };
};

const row = (id: string) => ({ id, name: id });
const page = (ids: string[], at: number) => ({
  data: ids.map(row),
  meta: { page: at, titles: {} },
});

describe('a list that grows a page at a time', () => {
  beforeEach(() => {
    request.mockReset();
    hookRef.rerender = () => undefined;
  });

  it('says when the next page failed, and asks again only when told', async () => {
    request.mockReturnValueOnce(
      Response.json({ error: { message: 'offline' } }, { status: 503 }),
    );
    const first = { data: [row('a')], total: 3 };
    const { result } = await renderMore(() =>
      useMore('tasks?leadId=l1', first),
    );
    await act(() => result.current.loadMore());
    expect(result.current.failed).toBe(true);
    expect(result.current.loading).toBe(false);
    expect(request).toHaveBeenCalledTimes(1);
    request.mockResolvedValueOnce(page(['b'], 2));
    await act(() => result.current.loadMore());
    expect(result.current.failed).toBe(false);
    expect(result.current.records.map((r) => r.id)).toEqual(['a', 'b']);
  });

  it('starts afresh when the first page is read again', async () => {
    request.mockResolvedValueOnce(page(['b'], 2));
    let first = { data: [row('a')], total: 3 };
    const { result, rerender } = await renderMore(() =>
      useMore('tasks?leadId=l1', first),
    );
    await act(() => result.current.loadMore());
    expect(result.current.records.map((r) => r.id)).toEqual(['a', 'b']);
    // The same page, as a re-render gives it: the extra page stays.
    await rerender();
    expect(result.current.records).toHaveLength(2);
    // Refreshed: a new first page, the pages after it to read again.
    first = { data: [row('z'), row('a')], total: 4 };
    await rerender();
    expect(result.current.records.map((r) => r.id)).toEqual(['z', 'a']);
  });

  it('starts afresh when the record is read again with the same first page', async () => {
    request.mockResolvedValueOnce(page(['b'], 2));
    // The query keeps the same array when the first page did not change.
    const data = [row('a')];
    let first = { data, total: 2, version: 1 };
    const { result, rerender } = await renderMore(() =>
      useMore('tasks?leadId=l1', first),
    );
    await act(() => result.current.loadMore());
    expect(result.current.records.map((r) => r.id)).toEqual(['a', 'b']);
    // 'b' was deleted: read again, the same first page, one record left.
    first = { data, total: 1, version: 2 };
    await rerender();
    expect(result.current.records.map((r) => r.id)).toEqual(['a']);
    expect(result.current.hasMore).toBe(false);
  });

  it('takes the reading from the record page around it', async () => {
    request.mockResolvedValueOnce(page(['b'], 2));
    const data = [row('a')];
    let readAt = 1;
    // The record page's reading, around the list.
    function Read({ children }: { children: ReactElement }): ReactElement {
      const [, bump] = useReducer((count: number) => count + 1, 0);
      useEffect(() => {
        hookRef.rerender = bump;
      });
      return (
        <MoreVersion.Provider value={readAt}>{children}</MoreVersion.Provider>
      );
    }
    await renderCrm(
      <Read>
        <Probe
          outer
          use={() => useMore('leads/l1/history', { data, total: 2 })}
        />
      </Read>,
      { api: request },
    );
    const result = hookRef;
    const rerender = () => act(() => hookRef.rerender());
    await act(() => result.current.loadMore());
    expect(result.current.records).toHaveLength(2);
    readAt = 2;
    await rerender();
    expect(result.current.records.map((r) => r.id)).toEqual(['a']);
  });

  it('drops a page that arrives after the list started afresh', async () => {
    let answer: (value: unknown) => void = () => undefined;
    request.mockReturnValueOnce(
      new Promise((resolve) => {
        answer = resolve;
      }),
    );
    let first = { data: [row('a')], total: 3 };
    const { result, rerender } = await renderMore(() =>
      useMore('tasks?leadId=l1', first),
    );
    let loading: Promise<void> = Promise.resolve();
    act(() => {
      loading = result.current.loadMore();
    });
    first = { data: [row('z')], total: 3 };
    await rerender();
    await act(async () => {
      answer(page(['b'], 2));
      await loading;
    });
    expect(result.current.records.map((r) => r.id)).toEqual(['z']);
    expect(result.current.loading).toBe(false);
  });

  it('ends in a retry, not a spinner or another request, once a page failed', async () => {
    const onLoad = vi.fn();
    await renderCrm(
      <AutoLoadMore hasMore loading={false} failed onLoad={onLoad} />,
    );
    expect(screen.getByRole('alert').textContent).toContain(
      text('loadMoreFailed'),
    );
    expect(onLoad).not.toHaveBeenCalled();
    act(() => screen.getByRole('button').click());
    expect(onLoad).toHaveBeenCalledTimes(1);
  });
});
