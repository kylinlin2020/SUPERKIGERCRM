import type { ApiCall } from '@nocobase/app-testing/client';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { HistoryFeed } from '../../client/components/crm/timeline/history-feed.js';
import { crmText, renderCrm } from '../helpers/crm-client.js';

// A record's timeline sent to an entry not on its first page
// (HistoryFeed in client/pages/crm-detail.tsx) reads the next pages until
// the entry arrives; a page that fails stops it there, with the way to try
// again, rather than asking again and again.

const { text } = await crmText();

// Whether the timeline's later pages can be read; the second page holds
// the entry asked for.
let historyUp = false;
const api = vi.fn((call: ApiCall): unknown => {
  if (call.method !== 'GET' || call.path !== 'leads/l1/history')
    return undefined;
  if (!historyUp)
    return Response.json({ error: { message: 'offline' } }, { status: 503 });
  return {
    data: Array.from({ length: 29 }, (_, index) => ({
      id: `h${String(index + 2)}`,
      action: 'create',
      createdAt: '2026-11-01T00:00:00.000Z',
    })),
    meta: { page: 2 },
  };
});

beforeEach(() => {
  historyUp = false;
  api.mockClear();
});

describe('a timeline sent to an entry further down', () => {
  it('stops at a page that failed, offering to try again', async () => {
    // What bringing the entry into view measures, which jsdom lacks; taken
    // back after the test.
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe(): void {}
        unobserve(): void {}
        disconnect(): void {}
      },
    );
    document.elementFromPoint = () => null;
    onTestFinished(() => {
      vi.unstubAllGlobals();
      Reflect.deleteProperty(document, 'elementFromPoint');
    });
    await renderCrm(
      <HistoryFeed
        entity='leads'
        id='l1'
        record={{ id: 'l1', name: 'Zhou Wei' }}
        initial={{
          data: [
            {
              id: 'h1',
              action: 'create',
              createdAt: '2026-12-01T00:00:00.000Z',
            },
          ],
          total: 30,
        }}
        names={{}}
        focusId='h25'
      />,
      // An entry's action is worded only where it has its own words
      // (events.<action>), read with a default otherwise.
      { api, strictTranslations: false },
    );
    const pages = (): number =>
      api.mock.calls.filter(([call]) => call.path === 'leads/l1/history')
        .length;
    // Stopped at the failed page with the way to try again, having asked
    // for it once.
    const retry = await screen.findByRole('button', {
      name: text('globalSearch.retry'),
    });
    expect(retry.closest('[role="alert"]')?.textContent).toContain(
      text('loadMoreFailed'),
    );
    expect(pages()).toBe(1);
    // Tried again once the page can be read: the entry asked for arrives.
    historyUp = true;
    fireEvent.click(retry);
    await waitFor(() =>
      expect(document.getElementById('feed-h25')).not.toBeNull(),
    );
    expect(pages()).toBe(2);
    expect(
      screen.queryByRole('button', { name: text('globalSearch.retry') }),
    ).toBe(null);
  });
});
