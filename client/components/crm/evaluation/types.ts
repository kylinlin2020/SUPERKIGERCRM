// The AI's follow-up recommendation for a lead, as the server keeps it in the lead's
// activity feed (server/providers/crm/ai-entries.ts).
export interface Verdict {
  recommendation: 'follow' | 'nurture' | 'convert' | 'invalid';
  grade: 'A' | 'B' | 'C' | null;
  summary: string;
  // What it found, as a short paragraph (absent from cards before it).
  brief?: string | null;
  reasons: string[];
  edition: string | null;
  invalidReason: string | null;
  // `taskId`: a task already planned that the step carries on;
  // `ownerId`: whom the AI gave it to, when it named someone.
  nextStep: {
    type: string;
    subject: string;
    inDays: number;
    taskId?: string | null;
    ownerId?: string | null;
  } | null;
  questions: string[];
  // Following up: what to prepare. Converting: the opportunity to open.
  // Nurturing: when to look again. Against the previous recommendation:
  // what changed. Absent from recommendations made before the follow-up
  // skill replaced the evaluation.
  prep?: string[];
  opportunity?: {
    name: string;
    amount: number | null;
    // Its currency, when the AI named one; else the CRM's default.
    currency?: string | null;
  } | null;
  reviewInDays?: number | null;
  changes?: string[];
  // Following up by email: the draft, which the CRM never sends.
  email?: { subject: string; body: string } | null;
  enrich?: {
    field: string;
    value: string;
    // The page it was found on, for the web.
    source: string | null;
    // The CRM's own material it came from, when not the web.
    basis?: string;
    current: string | null;
  }[];
}

// The AI's follow-up recommendation for a deal (opportunity-evaluation.ts):
// move it to the stage the evidence supports, keep at it, pause or lose it.
export interface DealVerdict {
  recommendation: 'advance' | 'continue' | 'pause' | 'lose';
  confidence: 'high' | 'medium' | 'low' | null;
  stage: string | null;
  summary: string;
  // What it found, as a short paragraph (absent from cards before it).
  brief?: string | null;
  reasons: string[];
  risks: string[];
  nextStep: Verdict['nextStep'];
  prep: string[];
  questions: string[];
  email: { subject: string; body: string } | null;
  updates: {
    field:
      | 'amount'
      | 'currency'
      | 'expectedCloseAt'
      | 'businessType'
      | 'source'
      | 'description';
    value: string;
    reason: string;
    current: string | null;
  }[];
  pauseReason: string | null;
  resumeInDays: number | null;
  lostReason: string | null;
  revisitInDays: number | null;
  changes: string[];
  // What the web says about the deal's company, for its fields.
  enrich?: Verdict['enrich'];
  // Approvals to request before promising the customer what needs them.
  approvals?: { topic: string; name: string; description: string }[];
  // Every commercial term in the material, checked by the server against
  // the deal's approvals: within the standards, approved, awaiting one, or
  // needing one.
  // The customer's people with a part in the deal: a role to set or change,
  // a contact to add, or a person to create, each written with the accept.
  contacts?: {
    name: string;
    role: string;
    contactId: string | null;
    contactName?: string;
    currentRole: string | null;
    jobTitle: string | null;
    phone: string | null;
    email: string | null;
    reason: string;
  }[];
  terms?: {
    topic: string;
    term: string;
    status: 'standard' | 'approved' | 'pending' | 'rejected' | 'needed';
    approval?: string;
  }[];
}

export type AnyVerdict = Verdict | DealVerdict;

// The records the AI follows up.
export type FollowedEntity = 'leads' | 'opportunities';

export interface EvaluationEntry {
  id: string;
  status:
    'running' | 'pending' | 'accepted' | 'dismissed' | 'failed' | 'superseded';
  createdAt: string;
  ai: {
    result?: AnyVerdict;
    error?: string;
    researchedAt?: string;
    decidedById?: string;
    decidedAt?: string;
    enrichedFields?: string[];
    submittedApprovals?: { index: number; id: string }[];
    keptContacts?: { index: number; contactId: string }[];
    enrichedById?: string;
    enrichedAt?: string;
    // Withdrawn as its lead went to the lead pool (lead-pool.ts).
    pooled?: boolean;
    // A card redone as a person asked: the card it replaced, what they
    // asked and who.
    revises?: string;
    instruction?: string;
    instructedById?: string;
    // A deal's fields the person kept with an accept.
    updatedFields?: string[];
    // What started a follow-up the system ran on its own.
    trigger?: string;
    // A lead's web look-up of its company (lead-research.ts): what it found,
    // its points citing the pages as [ref_n]; or why one due was not made.
    research?: {
      at: string;
      text: string;
      pages: { index: number; title: string; url: string; site: string }[];
    };
    researchMiss?: 'unavailable' | 'failed';
    // When a running follow-up began; absent while it waits its turn.
    startedAt?: string;
    // A deal's follow-up started by its approvals' decisions: those
    // submitted together, each with what became of it.
    decidedApprovals?: { id: string; name: string; status: string }[];
  };
}

// The task a waiting card's accept creates: what the verdict proposes,
// or what the person set here.
export interface Plan {
  name: string;
  // An instant (ISO).
  dueAt: string;
  ownerId: string;
  // Markdown, as the task will hold it.
  description: string;
  // An overdue task the step carries on: done, with what came of it,
  // or not yet, and moved.
  mode?: 'report' | 'reschedule';
  outcome?: string;
  // Its outcome recorded, whether the AI follows the lead up anew.
  followUp?: boolean;
}
