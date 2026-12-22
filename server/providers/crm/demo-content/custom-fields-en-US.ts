import type { DemoCustomFieldsText } from './types.js';

export const customFieldsEnUS: DemoCustomFieldsText = {
  labels: {
    taxId: 'Tax ID',
    background: 'Relationship background',
    budget: 'Annual IT budget (CNY k)',
    firstContact: 'First contact date',
    tier: 'Account tier',
    modules: 'Modules of interest',
    rfp: 'RFP link',
    handle: 'Preferred name',
    preferences: 'Communication preferences',
    birthday: 'Birthday',
    role: 'Buying role',
    topics: 'Topics of interest',
    homepage: 'Personal website',
  },
  tiers: ['Tier A', 'Tier B', 'Tier C'],
  modules: ['CRM', 'Project management', 'Approvals', 'Reporting', 'Mobile'],
  budgetPerTenThousand: 10,
  backgrounds: {
    website:
      'Found us through our website and booked a demo. The {city} team is running the evaluation and wants to start with {module}.',
    marketing:
      'Came in through a marketing campaign webinar. The {city} office asked for a follow-up on {module} after the session.',
    exhibition:
      'Met at an industry trade show. Their {city} team stopped by the booth and asked for a deeper look at {module}.',
    search:
      'Found us while searching for a replacement system. The {city} team is comparing vendors, with {module} as the first priority.',
    ai: 'Picked up by AI capture from an inbound conversation. The {city} team confirmed interest in {module} on the first call.',
    customerReferral:
      'Referred by an existing customer. The {city} team trusts the reference and wants to pilot {module} first.',
    employeeReferral:
      'Introduced by one of our colleagues. The {city} team is open to a short pilot of {module}.',
    partner:
      'Brought in by a partner who handles their IT. The {city} team plans to roll out {module} with the partner’s help.',
    outbound:
      'Reached through outbound prospecting. After a few calls the {city} team agreed to evaluate {module}.',
    other:
      'Long-standing contact of the sales team. The {city} team is now looking at {module}.',
  },
  roles: ['Decision maker', 'Influencer', 'End user', 'Gatekeeper'],
  topics: [
    'AI',
    'Digital transformation',
    'Data security',
    'Global expansion',
    'Cost reduction',
  ],
  preferences: [
    'Prefers email; replies within a day. Avoid calls before 10am.',
    'Likes short calls with a clear agenda sent the day before.',
    'Responds fastest on the phone; send a written summary afterwards.',
    'Wants numbers and case studies, not slides. Book meetings well ahead.',
    'Busy during month-end close; reach out in the first two weeks.',
    'Prefers video meetings with the whole team on the call.',
  ],
  handle: {
    from: 'nickname',
    names: {
      James: 'Jim',
      William: 'Will',
      Robert: 'Rob',
      Michael: 'Mike',
      Daniel: 'Dan',
      Thomas: 'Tom',
      Christopher: 'Chris',
      Matthew: 'Matt',
      Andrew: 'Andy',
      Benjamin: 'Ben',
      Nicholas: 'Nick',
      Jonathan: 'Jon',
      Samuel: 'Sam',
      Alexander: 'Alex',
      Katherine: 'Kate',
      Catherine: 'Cathy',
      Elizabeth: 'Liz',
      Jennifer: 'Jen',
      Rebecca: 'Becky',
      Natalie: 'Nat',
      Victoria: 'Vicky',
      Margaret: 'Maggie',
      Patricia: 'Trish',
      Samantha: 'Sam',
      Jessica: 'Jess',
      Olivia: 'Liv',
      Abigail: 'Abby',
      Kimberly: 'Kim',
      Stephanie: 'Steph',
      Gregory: 'Greg',
      Timothy: 'Tim',
      Richard: 'Rick',
      Edward: 'Ed',
      Peter: 'Pete',
      Joseph: 'Joe',
    },
  },
};
