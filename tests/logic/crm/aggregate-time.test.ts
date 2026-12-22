import { describe, expect, it } from 'vitest';

import {
  aggregateInstant,
  aggregateIso,
} from '../../../server/providers/crm/aggregate-time.js';

const at = Date.parse('2026-12-18T16:05:46.749Z');

describe('aggregateInstant', () => {
  it('keeps a Date from PostgreSQL or SQLite as it is', () => {
    expect(aggregateInstant('postgres', new Date(at))).toBe(at);
    expect(aggregateInstant('sqlite', new Date(at))).toBe(at);
  });

  it("reads MySQL's local reading of the stored UTC wall time back as UTC", () => {
    // What the driver builds from 2026-12-18 16:05:46.749 in any host zone.
    const local = new Date(2026, 11, 18, 16, 5, 46, 749);
    expect(aggregateInstant('mysql', local)).toBe(at);
  });

  it('reads text without a zone as UTC and keeps a zone it carries', () => {
    expect(aggregateInstant('sqlite', '2026-12-18 16:05:46.749')).toBe(at);
    expect(aggregateInstant('sqlite', '2026-12-18T16:05:46.749Z')).toBe(at);
    expect(aggregateInstant('sqlite', '2026-12-19T00:05:46.749+08:00')).toBe(
      at,
    );
  });

  it('gives 0 or null when there is no time', () => {
    expect(aggregateInstant('mysql', null)).toBe(0);
    expect(aggregateInstant('mysql', '')).toBe(0);
    expect(aggregateInstant('mysql', new Date(Number.NaN))).toBe(0);
    expect(aggregateIso('mysql', null)).toBeNull();
    expect(aggregateIso('postgres', new Date(at))).toBe(
      '2026-12-18T16:05:46.749Z',
    );
  });
});
