// The words the CRM's AI work puts in front of people or of the model, in
// English: the shape every language's file follows (texts/index.ts), each
// picked by the AI language setting. {{name}} marks a value filled in.

export const enUS = {
  // What an opportunity is called when it is saved without a name, after
  // its company's name, as the forms and the conversion dialog suggest
  // (client/locales/crm, opportunitySuffix).
  opportunitySuffix: ' opportunity',
  // The headings of a planned task's description, by part (plan.ts).
  planHeadings: {
    prep: 'To prepare',
    questions: 'To ask',
    email: 'Email draft',
  },
  // The names of the values a record carries, as the model reads and
  // repeats them (approval review, task preparation, opportunity
  // follow-up); the interface's own names for them.
  stageNames: {
    contact: 'Initial contact',
    qualification: 'Qualification',
    validation: 'Validation',
    proposal: 'Proposal',
    negotiation: 'Negotiation',
    contract: 'Contract',
    won: 'Won',
    lost: 'Lost',
    paused: 'Paused',
  },
  topicNames: {
    discount: 'Discount',
    paymentTerms: 'Payment terms',
    contractTerms: 'Contract terms',
    commitment: 'Business commitment',
    other: 'Other',
  },
  statusNames: {
    draft: 'Draft',
    pending: 'Pending',
    approved: 'Approved',
    rejected: 'Rejected',
    withdrawn: 'Withdrawn',
  },
  roleNames: {
    decisionMaker: 'Decision maker',
    champion: 'Champion',
    evaluator: 'Evaluator',
    influencer: 'Influencer',
    user: 'End user',
    blocker: 'Blocker',
    other: 'Other',
  },
  // The opportunity follow-up (opportunity-evaluation.ts).
  dealWords: {
    // What the model writes in `changes` when nothing changed, and for a
    // side that has nothing.
    noChange: 'No change',
    none: 'None',
    // After a term the code found beyond the standard with no approval
    // covering it, as the description of the approval it proposes.
    termNeedsApproval:
      '. Beyond the approval standards: do not promise it before it is approved.',
    // The task planned after a pause (to resume) or a loss (to revisit),
    // after the deal's name.
    resume: 'resume',
    revisit: 'revisit',
  },
  // The lead follow-up (lead-evaluation.ts).
  leadWords: {
    // The review task a nurtured lead gets, after the company name.
    nurtureReview: 'nurture review',
    // A task's name where the model left its reference (A1…) in a text.
    taskNameQuote: '“{{name}}”',
    // What `changes` says when nothing changed.
    noChange: 'No change',
    // A side of a change that had or has no value.
    none: 'None',
    // An example of an edition's name.
    editionExample: 'Professional',
    // How a suggested value names the CRM material it came from.
    originalMessage: 'original message',
    comment: 'comment',
  },
  // The headings of a task's result as the AI writes it up (feedback.ts).
  feedbackHeadings: {
    feedback: 'Their feedback',
    facts: 'Facts confirmed',
    agreed: 'Agreed',
    next: 'Next steps',
  },
  // The AI's proposal for merging two leads (lead-merge.ts): the names it
  // gives the two, which the model reuses in what it writes.
  mergeLabels: {
    callIt: 'Refer to as',
    unsaved: 'the newly organised lead',
    thisLead: 'this lead',
    otherLead: 'the other lead',
    unsavedSummary:
      'Just organised by the AI from text a salesperson pasted; not yet saved as a lead, with no tasks or comments',
    // A lead named by the day it was created: {{day}} as YYYY-MM-DD,
    // {{year}}, {{month}} and {{date}} as numbers.
    createdOn: 'the lead created on {{day}}',
    // A saved lead's dates and how much history it has.
    leadSummary:
      'Created {{created}}, updated {{updated}}; {{tasks}} tasks, {{comments}} comments',
  },
  // The business guidance shipped with the CRM (guidance.ts), until an
  // administrator writes over it: the company's profile for them to fill
  // in, then the follow-up rules and the record boundaries every
  // deployment shares. The profile's first item is the company's name,
  // headed `- {{companyLabel}}:` with a placeholder in brackets, which the
  // lead research reads (guidanceCompany). {{uncontacted}}, {{stale}} and
  // {{closing}} are the reminders' days.
  guidance: {
    companyLabel: 'Company',
    profile: `# Company profile
- Company: (fill in)
- Products and services: (fill in what you sell and what it solves for customers)
- Editions and prices: (fill in the editions and prices that may be quoted to customers; the AI quotes no price that is not written here)
- Target customers: (fill in the industries, sizes and situations that fit best)
- Typical decision roles: (for example the head of IT, the business owner, procurement and legal)`,
    followUp: `# Follow-up and approvals
- The conditions for moving an opportunity to each stage are in the opportunity follow-up skill; without enough evidence the stage does not move, and the next step is a task that gets the evidence.
- A new lead not contacted for more than {{uncontacted}} days: suggest creating a first-contact task.
- A lead or opportunity with no contact (no task done, comment or mail) for more than {{stale}} days: suggest scheduling the next conversation.
- An expected close date within {{closing}} days while the opportunity is still open: suggest confirming progress or moving the date.
- When a customer asks for conditions beyond the approval standards (see the opportunity follow-up and approval review skills), suggest submitting an approval, and promise the customer nothing until it is approved.
- Task titles: what to do, without the company's name (the task is linked to its record, which shows beside it), e.g. "Solution demo".
- What was discussed is written as a comment, and a task's result when it is done: the key points in the customer's own words and the facts confirmed; inferences are marked separately; it ends with the next step and who owns it.`,
    boundaries: `# Record boundaries
- Do not guess the budget, the decision maker, competitors or the project's progress; an inference must be marked "Assumption", with its basis stated.
- Do not quote prices the company profile does not list, and do not promise features or release dates that do not exist yet.
- Opportunity names: the product or service the customer wants, with its edition where there is one; amounts follow the prices in the company profile, and stay empty where it lists none.
- Every create, update, delete, lead conversion and approval action waits for the user's confirmation.`,
  },
};

// Every language's file has exactly this shape, its own words in it.
type Shape<T> = T extends string ? string : { [K in keyof T]: Shape<T[K]> };
export type AiTexts = Shape<typeof enUS>;
