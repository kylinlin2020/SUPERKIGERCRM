import { describe, expect, it } from 'vitest';
import { SEARCH_KINDS } from '../../../server/providers/crm/search.js';

// The kinds the global search looks in (server/providers/crm/search.ts):
// every CRM record, the documents, receipts and products too, and never the
// exchange rates, which are a settings card rather than records.
describe('the global search kinds', () => {
  it('searches every record kind, documents, payments and products included', () => {
    for (const kind of [
      'leads',
      'opportunities',
      'companies',
      'contacts',
      'tasks',
      'approvals',
      'salesDocuments',
      'payments',
      'products',
    ])
      expect(SEARCH_KINDS).toContain(kind);
  });

  it('never searches the exchange rates', () => {
    expect(SEARCH_KINDS).not.toContain('exchangeRates');
  });
});
