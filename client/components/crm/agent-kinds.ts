import {
  Activity,
  ClipboardList,
  ScanSearch,
  ShieldCheck,
  TrendingUp,
  type LucideIcon,
} from 'lucide-react';
import type { Data } from './api.js';

// The CRM's work agents (server/providers/crm/agents.ts, each its own agent
// of the Agents plugin, crm-agents/work-agents.ts), as the Agents page's
// overview cards and each agent's page (pages/crm-agents.tsx) name and draw
// them. The company signals' check (company-signals.ts) last: its runs are
// checks of companies, its outcomes signals seen or dismissed.
export type AgentName =
  'leads' | 'opportunities' | 'approvals' | 'tasks' | 'signals';

export const AGENTS: readonly AgentName[] = [
  'leads',
  'opportunities',
  'approvals',
  'tasks',
  'signals',
];

// Each agent's address under /agents: the kind of record it works on, the
// company work's `companies` (its address was `signals` until 2026-10-16,
// when the agent became Company research, Company signals since
// 2026-12-03; that address leads there).
export const SLUGS: Record<AgentName, string> = {
  leads: 'leads',
  opportunities: 'opportunities',
  approvals: 'approvals',
  tasks: 'tasks',
  signals: 'companies',
};

// The form capture's address under /agents: the forms it fills
// (crm-agents.tsx, CapturePage). It has no switch, triggers or runs, so it
// is none of AGENTS.
export const CAPTURE_SLUG = 'forms';

export const ICONS: Record<AgentName, LucideIcon> = {
  leads: ScanSearch,
  opportunities: TrendingUp,
  approvals: ShieldCheck,
  tasks: ClipboardList,
  signals: Activity,
};

// What GET /api/aiAgents/:agent answers: its switches, the triggers it has,
// how its runs fared over the last week and month and over all of them
// (whose `pending` is what waits now), and its runs, newest first.
export interface Overview {
  agent: AgentName;
  switches: { enabled: boolean; triggers: Record<string, boolean> };
  triggers: string[];
  week: Data;
  month: Data;
  all: Data;
  total: number;
  page: number;
  pageSize: number;
  runs: Data[];
}
