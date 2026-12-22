import { toText, type CrmRecord, type Metadata } from './api.js';

// Who may do what with the lead pool on the pages (lead-pool.tsx), as the
// server decides it (server/providers/crm/lead-pool.ts).

const OPEN = ['new', 'working', 'nurturing'];
const SELLERS = ['sales-representative', 'sales-manager'];

// Whether the lead is in the pool.
export function inPool(lead: CrmRecord | undefined): boolean {
  return Boolean(lead) && !lead?.ownerId && OPEN.includes(toText(lead?.status));
}

// Whether the reader may claim: they sell, so may own a lead.
export function canClaim(meta: Metadata | undefined): boolean {
  const me = meta?.users.find((u) => u.id === meta.userId);
  return Boolean(
    me && !me.disabled && me.roles.some((r) => SELLERS.includes(r)),
  );
}

// Whether the reader may give the lead back: their own, or anyone's for
// whoever may assign records; an open lead with an owner.
export function canRelease(
  meta: Metadata | undefined,
  lead: CrmRecord,
): boolean {
  return (
    Boolean(meta) &&
    Boolean(lead.ownerId) &&
    OPEN.includes(toText(lead.status)) &&
    (lead.ownerId === meta?.userId || Boolean(meta?.assign))
  );
}

// The key an AI card's status is worded by: a card withdrawn as its lead
// went to the lead pool says so, not that a newer one replaced it.
export const statusKey = (status: string, ai?: { pooled?: boolean }): string =>
  status === 'superseded' && ai?.pooled ? 'pooled' : status;
