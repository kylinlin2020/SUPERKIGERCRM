import type { ApiCall } from '@nocobase/app-testing/client';
import { act, screen } from '@testing-library/react';
import { useState, type ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderCrm } from '../helpers/crm-client.js';

// An AI agent's suggestion in a conversation is its own card, the one the
// record's timeline and the inbox show; a card replaced since says so.

// The cards' panels stand in for the verdict, review and preparation
// panels (tested on their own): each says which entry it draws, and the
// verdict's remembers the one it was first drawn for, as its own state
// does, to show when a card is drawn afresh.
vi.mock('../../client/components/crm/lead-evaluation.js', () => ({
  VerdictPanel: ({
    entry,
    heading,
  }: {
    entry: { id: string };
    heading: ReactNode;
  }) => {
    // oxlint-disable-next-line react/hook-use-state -- Keep the first value.
    const [first] = useState(entry.id);
    return (
      <div>
        {heading}
        <p>verdict {entry.id}</p>
        <p>drawn for {first}</p>
      </div>
    );
  },
}));
vi.mock('../../client/components/crm/approval-review.js', () => ({
  ReviewPanel: ({ entry }: { entry: { id: string } }) => (
    <p>review {entry.id}</p>
  ),
}));
vi.mock('../../client/components/crm/task-preparation.js', () => ({
  PrepPanel: ({ entry }: { entry: { id: string } }) => <p>prep {entry.id}</p>,
}));

const { SuggestionCard } =
  await import('../../client/components/crm/agent-chat/suggestion-card.js');

// What GET answers, by path.
let data: Record<string, unknown> = {};
const api = vi.fn((call: ApiCall): unknown =>
  call.method === 'GET' && call.path in data
    ? { data: data[call.path] }
    : undefined,
);
const reads = (path: string) =>
  api.mock.calls.filter(([call]) => call.path === path).length;

const renderCard = (node: ReactNode) =>
  renderCrm(<>{node}</>, { api, locale: 'zh-CN' });

const entry = (id: string, revises?: string, status = 'pending') => ({
  id,
  status,
  createdAt: '2026-10-16T06:00:00.000Z',
  ai: revises ? { revises } : {},
});

beforeEach(() => {
  api.mockClear();
  data = {
    'leads/lead-1': {
      record: { id: 'lead-1', name: '杜楠', company: '振华重工' },
      permissions: { edit: true, delete: false, approve: false },
    },
    'approvals/ap-1': {
      record: { id: 'ap-1', name: '九折' },
      permissions: { edit: false, delete: false, approve: true },
    },
  };
});
afterEach(() => {
  vi.useRealTimers();
});

describe('a suggestion in a conversation', () => {
  it("is the record's own card, named as its record is everywhere", async () => {
    data['leads/lead-1/evaluations/latest'] = entry('e1');
    await renderCard(
      <SuggestionCard entity='leads' recordId='lead-1' entryId='e1' />,
    );
    expect(await screen.findByText('verdict e1')).toBeTruthy();
    // Named as a lead is everywhere: the person and the company.
    expect(screen.getByRole('link', { name: '杜楠 / 振华重工' })).toBeTruthy();
  });

  it('stays shown once redone, and says when it was replaced otherwise', async () => {
    data['leads/lead-1/evaluations/latest'] = entry('e2', 'e1');
    await renderCard(
      <SuggestionCard entity='leads' recordId='lead-1' entryId='e1' />,
    );
    expect(await screen.findByText('verdict e2')).toBeTruthy();
  });

  it('says a card replaced since by another is no longer the one', async () => {
    data['leads/lead-1/evaluations/latest'] = entry('e3');
    await renderCard(
      <SuggestionCard entity='leads' recordId='lead-1' entryId='e1' />,
    );
    expect(await screen.findByText(/这条建议已被新的建议替换/u)).toBeTruthy();
  });

  // Asked for or redone here, the card is read again while the AI works,
  // and the one that replaces it is drawn afresh.
  it('is read again while the AI works, and drawn afresh once redone', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const path = 'leads/lead-1/evaluations/latest';
    data[path] = entry('e1', undefined, 'running');
    await renderCard(
      <SuggestionCard entity='leads' recordId='lead-1' entryId='e1' />,
    );
    expect(await screen.findByText('drawn for e1')).toBeTruthy();
    expect(reads(path)).toBe(1);
    // Running: read again four seconds on, finding the card that replaces
    // it, which is drawn afresh.
    data[path] = entry('e2', 'e1');
    await act(() => vi.advanceTimersByTimeAsync(4000));
    expect(await screen.findByText('verdict e2')).toBeTruthy();
    expect(screen.getByText('drawn for e2')).toBeTruthy();
    expect(reads(path)).toBe(2);
    // Waiting on the person: not read again.
    await act(() => vi.advanceTimersByTimeAsync(8000));
    expect(reads(path)).toBe(2);
  });

  it("shows an approval's review as its approver's card", async () => {
    data['approvals/ap-1/reviews/latest'] = entry('r1');
    await renderCard(
      <SuggestionCard entity='approvals' recordId='ap-1' entryId='r1' />,
    );
    expect(await screen.findByText('review r1')).toBeTruthy();
  });
});
