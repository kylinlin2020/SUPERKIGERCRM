import {
  Banknote,
  Building2,
  FileText,
  Handshake,
  ListChecks,
  Package,
  Radar,
  SquareCheckBig,
  UserRound,
  type LucideIcon,
} from 'lucide-react';
import type { MappedEntity } from './api.js';

// Each record kind's menu icon (client/routes.ts), for wherever a record is
// named by its kind: the global search's groups, a WhatsApp customer's link.
export const ENTITY_ICONS: Record<MappedEntity, LucideIcon> = {
  leads: Radar,
  opportunities: Handshake,
  companies: Building2,
  contacts: UserRound,
  tasks: SquareCheckBig,
  approvals: ListChecks,
  salesDocuments: FileText,
  payments: Banknote,
  products: Package,
  // The exchange rates are a settings card, never a search group or page;
  // the entry keeps the map complete if the server lists them as entities.
  exchangeRates: Banknote,
};
