import type { DemoAiRuns } from './types.js';

// The team's AI work over the weeks before the import (demo.ts), in English: what the
// CRM's agents answered when run on this dataset's records with the
// configured model on 2026-12-02 (lead and deal follow-ups, task
// preparations), recorded as their cards keep them. The dates they name are
// written as days from the import's ({{date:N}}, {{iso:N}}), so they read
// right whenever it is imported; the records' ids they held are left out.
// Regenerate by running the agents again rather than editing by hand.
export const enAiRuns: DemoAiRuns = {
  formatDay: (month, day) =>
    `${day} ${['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'][month - 1]}`,
  leads: [
    {
      index: 0,
      trigger: 'created',
      day: -16,
      hour: 10,
      minute: 3,
      status: 'accepted',
      result: {
        recommendation: 'convert',
        grade: 'A',
        invalidReason: null,
        summary:
          'Need, budget, decider and next quarter clear; open it as an Enterprise opportunity',
        brief:
          'The discovery call confirmed roughly 200 production reporters across the pilot factories, a leaning to Enterprise deployed privately with an initial budget of RMB 300,000, the head of the IT centre as decider and the production manager on the evaluation, and a start next quarter. Shanghai Electric is already a company in the CRM and already has an open production management platform opportunity in proposal, so link this lead to that company and opportunity rather than creating a new one. Both open tasks are past due; the case studies and price range were sent and accepted. Prepare the Enterprise proposal around the production dashboard, check process followed to closure and quality issue assignment, with the production manager in the demo.',
        reasons: [
          'Approved budget RMB 300,000, start next quarter (comment)',
          'IT centre head decides; production manager evaluates (comment)',
          'Already a customer with an open production platform opportunity (CRM)',
        ],
        edition: 'Enterprise',
        nextStep: {
          type: 'task',
          subject: 'Send manufacturing case studies and a price range',
          inDays: 2,
        },
        prep: [
          'Have the case studies and Enterprise range sent',
          'Demo production dashboard and check closure flow',
          'Agree date with production manager attending',
        ],
        questions: [
          'Were case studies and price range accepted?',
          'Which pilot factories and go-live date?',
          'MES and ERP integration scope and timing?',
        ],
        opportunity: {
          name: 'Production management platform (Enterprise)',
          amount: null,
          currency: 'CNY',
        },
        reviewInDays: null,
        changes: [],
        email: null,
        enrich: [
          {
            field: 'website',
            value: 'https://www.shanghai-electric.com',
            source: 'https://www.shanghai-electric.com/listed_en/jtjj/',
            current: null,
          },
        ],
      },
    },
    {
      index: 1,
      trigger: 'created',
      day: -7,
      hour: 10,
      minute: 3,
      status: 'accepted',
      result: {
        recommendation: 'convert',
        grade: 'A',
        invalidReason: null,
        summary:
          'University confirmed interest; convert and merge into its existing opportunity.',
        brief:
          "The company and an admission-and-scheduling opportunity already exist in the CRM under Sophie Bennett, and Ryan's team has confirmed interest with the director of academic affairs leading evaluation. The need (admissions, scheduling, notices), the decision maker and the Professional edition are clear, so it should be converted and linked to the existing company and opportunity rather than started afresh. Two demo tasks are overdue: write up the demo feedback and confirm the demo time and attendees, agreed for Thursday afternoon with clash warnings and the student timetable first. Prepare the Professional quotation and the adjusted prototype for the director's teaching-hour rules.",
        reasons: [
          'Team confirmed interest; director leads evaluation (demo feedback task)',
          'Existing company and open opportunity in CRM (CRM records)',
          'Need: admissions, scheduling, notices on one platform (original message)',
        ],
        edition: 'Professional',
        nextStep: {
          type: 'task',
          subject: 'Confirm the demo time and attendees',
          inDays: 0,
        },
        prep: [
          "Bring adjusted prototype for director's rules",
          'Prepare Professional quotation',
        ],
        questions: ['Was the demo held; what did they say?'],
        opportunity: {
          name: 'Admissions and course scheduling platform (Professional)',
          amount: 50000,
          currency: 'CNY',
        },
        reviewInDays: null,
        changes: [],
        email: null,
        enrich: [
          {
            field: 'website',
            value: 'https://www.xjtlu.edu.cn',
            source: 'https://www.xjtlu.edu.cn/en/jobs-and-careers#1',
            current: null,
          },
        ],
      },
    },
    {
      index: 2,
      trigger: 'created',
      day: -1,
      hour: 10,
      minute: 3,
      status: 'dismissed',
      result: {
        recommendation: 'invalid',
        grade: null,
        invalidReason: 'duplicate',
        summary:
          'Same company already has an open opportunity under Sophie Bennett.',
        brief:
          'Chloe Adams writes that Intime already runs store inspections on Community and now wants membership and supplier collaboration with SSO. The CRM already holds Intime as a customer with three open opportunities under Sophie Bennett, one of them exactly this membership and supplier collaboration upgrade to Professional, plus a won inspection app. This lead is a duplicate: it should be merged into the existing lead or linked to the Intime company and handed to Sophie Bennett, who should answer the pricing, SSO and data-migration questions. No further follow-up from Daniel Brooks.',
        reasons: [
          'Intime is already a customer with a won inspection app (CRM company record)',
          "Open opportunity 'Membership and supplier collaboration (upgrade to Professional)' exists (CRM opportunity)",
          "Same need, same company: duplicate of Sophie Bennett's records (CRM company record)",
        ],
        edition: 'Professional',
        nextStep: null,
        prep: [],
        questions: [],
        opportunity: null,
        reviewInDays: null,
        changes: [],
        email: null,
        enrich: [],
      },
    },
    {
      index: 3,
      trigger: 'uncontacted',
      day: -4,
      hour: 9,
      minute: 0,
      status: 'dismissed',
      result: {
        recommendation: 'invalid',
        grade: null,
        invalidReason: 'duplicate',
        summary:
          'Same SF Express company already has an open lead (Kevin Liang).',
        brief:
          'A second lead at SF Express is already in the CRM: Kevin Liang, also new and owned by Super Admin. Both describe SF Express staff and the same company, so this looks like a duplicate rather than a new opportunity. Suggest merging into that lead, or linking to the SF Express company and handing both to one owner, before any discovery call. The qualification call Nathan Reed asked for should not be booked until the duplicate is settled.',
        reasons: [
          'SF Express lead Kevin Liang already open (related records)',
          'Trade-show lead asks for a qualification call (original message)',
          'No Loomstack evidence at SF Express (web research)',
        ],
        edition: null,
        nextStep: null,
        prep: [],
        questions: [],
        opportunity: null,
        reviewInDays: null,
        changes: [],
        email: null,
        enrich: [
          {
            field: 'website',
            value: 'www.sf-express.com',
            source:
              'https://simplywall.st/stocks/cn/transportation/szse-002352/sf-holding-shares/information#1',
            current: null,
          },
          {
            field: 'companyDescription',
            value:
              "S.F. Holding Co., Ltd. is one of China's largest integrated logistics providers, listed in Shenzhen and Hong Kong, offering express delivery, heavy freight, cold chain, same-city delivery and international freight forwarding. It is headquartered in Shenzhen, Guangdong.",
            source:
              'https://stockanalysis.com/quote/she/002352/company/#main#1',
            current:
              "SF Express is one of China's largest express delivery and logistics companies, headquartered in Shenzhen.\n\nNathan Reed is an operations manager whose team looks after contract logistics customers. He asked at the trade show about a workspace for coordinating customer requests with his team.",
          },
        ],
      },
    },
    {
      index: 4,
      trigger: 'created',
      day: -2,
      hour: 10,
      minute: 3,
      status: 'accepted',
      result: {
        recommendation: 'follow',
        grade: 'B',
        invalidReason: null,
        summary:
          "Retail IT manager preparing next year's digital plan; first contact not yet made",
        brief:
          "Hannah Price, IT Manager at Freshippo (Hema), downloaded the internal-systems white paper and gave the purpose as learning about application platforms for next year's digital plan. No conversation has happened yet; the first-conversation task was cancelled and the next task (a phase review) is due on {{date:19}}, which is too late for a first contact. The company fits the target customer (large retail chain with its own tech division) but the scenario, budget, decision maker and timing are all unknown. Prepare a first call to establish the system she wants to build, the users, the current tooling, deployment needs and the digital-plan timing.",
        reasons: [
          "Only downloaded the white paper; purpose is next year's digital plan (original message)",
          'No contact yet; first-conversation task was cancelled (tasks)',
          'Large retail chain with its own technology division (web research)',
        ],
        edition: null,
        nextStep: {
          type: 'email',
          subject: 'Your Loomstack white paper',
          inDays: 1,
        },
        prep: [
          'Open on her digital plan for next year',
          'Bring the white paper and one retail internal-system example',
          "Note the company's new front-warehouse and NB expansion",
        ],
        questions: [
          'Which systems does the digital plan cover?',
          'Who would use them, and how many people?',
          'On-premises or cloud; any domestic database need?',
        ],
        opportunity: null,
        reviewInDays: null,
        changes: [],
        email: {
          subject: "Your Loomstack white paper and next year's digital plan",
          body: "Dear Hannah Price,\n\nThank you for downloading our white paper on building internal business systems with Loomstack, and for telling us it relates to next year's digital plan.\n\nLoomstack is an open-source, AI-driven platform for building internal enterprise systems; the free Community edition covers data modelling, a WYSIWYG interface, workflows and AI employees, while the commercial editions add custom branding, external data sources, SSO, approvals, version management and on-premises deployment with domestic Chinese databases such as Kingbase and OceanBase.\n\nWould you be free for a short call next week, for example Tuesday at 3 pm, to talk through which systems your plan covers and what deployment you need? I will send the meeting link once we agree a time.\n\nBest regards,\nSophie Bennett",
        },
        enrich: [
          {
            field: 'website',
            value: 'www.freshippo.com',
            source: 'https://www.freshippo.com/hippo/about?lang=cn',
            current: null,
          },
          {
            field: 'address',
            value: 'Lujiazui Riverside Center N2, Pudong New Area',
            source: 'https://quanzhi.com/job/66a2bb0084c47b0618f4f1fb',
            current: 'Shanghai\nFreshippo (Hema)',
          },
          {
            field: 'companyDescription',
            value:
              "Freshippo (Hema) is Alibaba Group's new-retail supermarket chain, operating fresh-food stores that double as warehouses for 30–60 minute app delivery. It is headquartered in Shanghai and is expanding its Freshippo and discount store formats across China.",
            source: 'https://www.freshippo.com/hippo/about?lang=cn',
            current:
              "Freshippo (Hema) is a fresh-food grocery retailer headquartered in Shanghai, with stores in many Chinese cities and online ordering with home delivery.\n\nWe know little about the contact's team yet. The white paper form gave the purpose as preparing next year's digital plan.",
          },
        ],
      },
    },
    {
      index: 5,
      trigger: 'customerReplied',
      day: -2,
      hour: 15,
      minute: 20,
      status: 'accepted',
      result: {
        recommendation: 'follow',
        grade: 'A',
        invalidReason: null,
        summary:
          'Marcus confirmed a Thursday 2pm call; send an email confirming it and answering his questions',
        brief:
          "Marcus sent September's orders and stock (about 3,000 rows) and asked whether the import can merge dealers' names spelt differently; on WhatsApp he asked whether month-end statements across six warehouses are generated automatically, and after a missed call he agreed to Thursday at 2 pm. The latest message is unanswered, so confirm the Thursday slot in writing and answer both questions there. There is still a follow-up task due today at 16:00, which the customer's Thursday slot should replace. Prepare the import and statement demo, and still to learn: users and volume, on-premises or cloud, go-live timing and the actual budget figure.",
        reasons: [
          'Six warehouses, dealer reconciliation in one system (WhatsApp)',
          'About 3,000 rows of orders and stock sent to import (email of {{date:-2}})',
          'Agreed a call Thursday at 2 pm (WhatsApp)',
        ],
        edition: 'Professional',
        nextStep: {
          type: 'email',
          subject: 'Thursday 2 pm call confirmed',
          inDays: 1,
        },
        prep: [
          'Prepare import demo with near-duplicate dealer names',
          'Prepare six-warehouse month-end statement example',
          'Have the feed distributor case ready',
        ],
        questions: [
          'How many users and order volume?',
          'On-premises or cloud, any domestic database?',
          'When does it need to go live, is it approved?',
        ],
        opportunity: null,
        reviewInDays: null,
        changes: [],
        email: {
          subject: 'Thursday 2 pm call confirmed',
          body: "Hi Marcus Bell,\n\nThank you for sending September's orders and stock; about 3,000 rows is a good sample to work with.\n\nOn the dealer names spelt differently: the large-volume import in the Standard edition and above can match and merge near-duplicate dealer names, and we will show you how on your file.\n\nOn reconciliation: by default the system can total by dealer and by warehouse and export a month-end statement, and we will go through your six-warehouse setup on Thursday.\n\nI have confirmed our call for Thursday at 2 pm; the meeting link follows.\n\nBest regards,\nOliver Hayes",
        },
        enrich: [
          {
            field: 'website',
            value: 'www.tongwei.com.cn',
            source:
              'https://simplywall.st/stocks/cn/semiconductors/shse-600438/tongweiltd-shares/information#1',
            current: null,
          },
          {
            field: 'address',
            value: 'No. 588, Middle Section of Tianfu Avenue, High-tech Zone',
            source:
              'https://simplywall.st/stocks/cn/semiconductors/shse-600438/tongweiltd-shares/information#1',
            current: 'Chengdu\nTongwei, feed business',
          },
        ],
      },
    },
    {
      index: 6,
      trigger: 'taskDone',
      day: -6,
      hour: 17,
      minute: 10,
      status: 'dismissed',
      result: {
        recommendation: 'invalid',
        grade: null,
        invalidReason: 'duplicate',
        summary:
          'Existing customer with open deals owned by Oliver Hayes; duplicate.',
        brief:
          "United Family Healthcare is already a company (customer) with several opportunities under Oliver Hayes, including an open Hospital workflow platform (Enterprise) in negotiation and a Custom patient follow-up app in contact, plus two won deals. Laura's request for one administrative approval platform across the hospitals and clinics covers exactly that ground, so this lead duplicates work already in hand and should be merged or handed over rather than followed up in parallel. Pass the requirements and the customer's offer of Thursday or Friday morning to Oliver Hayes so the existing owner answers her.",
        reasons: [
          'Same hospital group is a company with open deals (CRM records)',
          'Overlapping workflow platform deal in negotiation (CRM opportunity)',
          'New lead from same group arrived {{date:-7}} (WhatsApp)',
        ],
        edition: 'Enterprise',
        nextStep: null,
        prep: [],
        questions: [],
        opportunity: null,
        reviewInDays: null,
        changes: [],
        email: null,
        enrich: [
          {
            field: 'website',
            value: 'https://beijing.ufh.com.cn',
            source:
              'https://beijing.ufh.com.cn/?gclid=EAIaIQobChMIwPu5t4qs3AIVAQAAAB0BAAAAEAAYACAAEgJVzfD_BwE&matchtype=b&utm_campaign=LC_US_New_York&utm_content=_Egyptians&utm_device=m&utm_medium=cpc&utm_source=google_adwords&utm_term=%2Begyptian+%2Bnew+%2Byork&lang=en',
            current: null,
          },
          {
            field: 'companyDescription',
            value:
              'United Family Healthcare is a private healthcare network in China, with hospitals and clinics including Beijing United Family Hospital and clinics in Guangzhou. It provides international-standard care and has been expanding further in Beijing.',
            source:
              'https://beijing.ufh.com.cn/?gclid=EAIaIQobChMIwPu5t4qs3AIVAQAAAB0BAAAAEAAYACAAEgJVzfD_BwE&matchtype=b&utm_campaign=LC_US_New_York&utm_content=_Egyptians&utm_device=m&utm_medium=cpc&utm_source=google_adwords&utm_term=%2Begyptian+%2Bnew+%2Byork&lang=en',
            current:
              "United Family Healthcare is a private healthcare network headquartered in Beijing, with hospitals and clinics in several Chinese cities.\n\nLaura Hughes leads the workflow platform selection in the IT department; the project's requirements include support for a domestic database.\n\nThe decision goes through the group's IT committee and is expected next quarter.",
          },
        ],
      },
    },
    {
      index: 7,
      trigger: 'taskDone',
      day: -3,
      hour: 17,
      minute: 10,
      status: 'accepted',
      result: {
        recommendation: 'follow',
        grade: 'A',
        invalidReason: null,
        summary:
          'Integrator wants per-project Professional licences; demo agreed, confirm attendees and answer licence questions.',
        brief:
          'Kevin Foster leads an enterprise solutions team at Kingsoft Office and wants Loomstack as a delivery platform for client applications; on WhatsApp he said per-project licensing suits them and that their technical lead Ethan Walsh would be in touch. The demo was agreed for next Tuesday at 2 pm online, and the open question left with them is who attends. The latest follow-up task is overdue, so first confirm whether that contact happened and what was said, then run the demo around their per-project delivery model.',
        reasons: [
          'Wants a platform for client applications (original message)',
          'Per-project licensing suits them (WhatsApp of {{date:-6}})',
          'Demo agreed for next Tuesday 2 pm online (email of {{date:-4}})',
        ],
        edition: 'Professional',
        nextStep: { type: 'task', subject: 'Next follow-up', inDays: 1 },
        prep: [
          'Recap demo agreed for next Tuesday 2 pm online',
          'Confirm who attends from their side (Ethan Walsh?)',
          'Prepare per-project delivery demo on Professional',
        ],
        questions: [
          'Was the follow-up done, what did they say?',
          'Who will join the demo?',
          'How many client projects this year?',
        ],
        opportunity: null,
        reviewInDays: null,
        changes: [],
        email: null,
        enrich: [
          {
            field: 'website',
            value: 'https://www.wps.cn',
            source: 'https://www.wps.cn/KINGSOFT',
            current: null,
          },
          {
            field: 'address',
            value:
              'Kingsoft Building, No. 33 Xiaoying West Road, Haidian District',
            source: 'https://www.wps.cn/KINGSOFT',
            current:
              'Haidian District, Beijing\nKingsoft Office, enterprise solutions team',
          },
        ],
      },
    },
    {
      index: 8,
      trigger: 'created',
      day: -9,
      hour: 10,
      minute: 3,
      status: 'accepted',
      result: {
        recommendation: 'nurture',
        grade: 'C',
        invalidReason: null,
        summary:
          'Budget waits for next quarter; price list and comparison already sent.',
        brief:
          "Rachel Morgan is comparing three platforms for course management and teacher evaluation, and the budget is decided at next quarter's planning meeting. The owner answered her pricing and self-hosting question on {{date:-9}} with the price list and a feature comparison, so nothing from her side is outstanding. Nothing new has come in since, so keep her warm and review at the start of next quarter, checking for any new message and for news at the company. No demo was wanted yet, so do not press for one.",
        reasons: [
          "Budget waits for next quarter's planning meeting (original message)",
          'Comparing three platforms, no demo needed yet (original message)',
          'Price list and comparison sent, no reply since (email of {{date:-9}})',
        ],
        edition: 'Professional',
        nextStep: null,
        prep: [],
        questions: [],
        opportunity: null,
        reviewInDays: 90,
        changes: [],
        email: null,
        enrich: [],
      },
    },
    {
      index: 9,
      trigger: 'created',
      day: -13,
      hour: 10,
      minute: 3,
      status: 'accepted',
      result: {
        recommendation: 'nurture',
        grade: 'C',
        invalidReason: null,
        summary:
          'Trial works, but project approval comes next month; revisit then.',
        brief:
          "Adam confirmed on {{date:-20}} that the Community trial works and that his internal project should be approved next month, after which he will come back about a commercial edition. On WhatsApp he added that once the project is approved they will talk properly. His own subtask question has already been answered with the tree-table setup, so nothing is left unanswered. No action now: review at the start of next quarter, watch for news of the approval and of Luxshare's IT hiring, and keep in light touch with case material.",
        reasons: [
          "Trial processes work; commercial talk after approval (customer's email of {{date:-20}})",
          "Project not approved yet; expects it next month (customer's email of {{date:-20}})",
          'He will come back once it is approved (WhatsApp of {{date:-13}})',
        ],
        edition: null,
        nextStep: null,
        prep: [],
        questions: [],
        opportunity: null,
        reviewInDays: 90,
        changes: [],
        email: null,
        enrich: [
          {
            field: 'website',
            value: 'www.luxshare-ict.com',
            source:
              'https://simplywall.st/stocks/th/tech/set-luxshare80/luxshare-precision-industry-shares/information#1',
            current: null,
          },
          {
            field: 'city',
            value: 'Dongguan',
            source:
              'https://simplywall.st/stocks/th/tech/set-luxshare80/luxshare-precision-industry-shares/information#1',
            current: 'Shenzhen',
          },
        ],
      },
    },
    {
      index: 10,
      trigger: 'created',
      day: -8,
      hour: 10,
      minute: 3,
      status: 'accepted',
      result: {
        recommendation: 'nurture',
        grade: 'C',
        invalidReason: null,
        summary:
          'Early research, budget next year; she asked to talk next quarter.',
        brief:
          "Megan Ward confirmed the case studies were relevant and said plainly, by email on {{date:-25}} and again on WhatsApp, that she would talk next quarter, with her department's formal budget planned for next year. No need, budget, decision maker or timing is confirmed beyond that, so this is nurture rather than convert. Keep the quarterly case-study rhythm she asked for and review at the start of next quarter, checking for new IT or digitalisation developments at Vanke and any new reply from her.",
        reasons: [
          'Said "let\'s talk next quarter"; budget planned next year (email of {{date:-25}})',
          'Wants quarterly case studies, no frequent calls (original message)',
          'Vanke is seeking bond extensions; caution on spend (web research ref_7, ref_8)',
        ],
        edition: null,
        nextStep: {
          type: 'task',
          subject: 'Nurture review and quarterly case study',
          inDays: 30,
        },
        prep: [
          'Pick a property/construction management case study',
          'Recap what she asked for: quarterly updates, no calls',
          "Note Vanke's bond and reorganisation news",
        ],
        questions: [
          "Is next year's budget approved yet?",
          'Who else evaluates the platform?',
          'Any deployment or data requirements?',
        ],
        opportunity: null,
        reviewInDays: 30,
        changes: [],
        email: null,
        enrich: [],
      },
    },
    {
      index: 11,
      trigger: 'created',
      day: -8,
      hour: 10,
      minute: 3,
      status: 'accepted',
      result: {
        recommendation: 'invalid',
        grade: null,
        invalidReason: 'notTarget',
        summary:
          'He seeks freelance plugin work, not a purchase; already declined by mail and WhatsApp.',
        brief:
          'Tyler Grant wrote from a personal address asking for freelance or contract Loomstack plugin development work, attaching his CV. He is not an enterprise buyer and there is no system, budget or project, so this is not a target customer. The reply of {{date:-10}} pointed him to recruiting and the partner programme, and WhatsApp on {{date:-8}} told him there are no openings and to follow the careers and partner pages. No further follow-up is needed; the lead is correctly marked invalid as not a target customer.',
        reasons: [
          'Asks for freelance or contract plugin work (his email of {{date:-11}})',
          "'Do you have any freelance or contract work?' (his WhatsApp of {{date:-8}})",
          'Already told no openings, pointed to careers pages (WhatsApp of {{date:-8}})',
        ],
        edition: null,
        nextStep: null,
        prep: [],
        questions: [],
        opportunity: null,
        reviewInDays: null,
        changes: [],
        email: null,
        enrich: [
          {
            field: 'website',
            value: 'https://www.deloitte.com/cn',
            source:
              'https://www.deloitte.com/cn/en/about/about-deloitte-china.html?icid=bn_about-deloitte-china#1',
            current: null,
          },
          {
            field: 'address',
            value:
              "30th Floor, Bund Center, 222 Yan'an East Road, Huangpu District",
            source:
              'https://cecp.must.edu.mo/job/article/view/id-39948.html?locale=zh_MO#1',
            current: 'Shanghai',
          },
        ],
      },
    },
    {
      index: 12,
      trigger: 'created',
      day: -13,
      hour: 10,
      minute: 3,
      status: 'accepted',
      result: {
        recommendation: 'invalid',
        grade: null,
        invalidReason: 'badContact',
        summary:
          "Phone doesn't exist and email bounced; no way to reach this contact.",
        brief:
          'The trade show badge scan for Hengli Group yielded a phone number that does not exist and an email that bounced, and the follow-up email to the badge address bounced too. The overdue contact-check task already recorded that outcome and the lead was marked invalid for bad contact details. There is no working phone or email and no other person named, so no further follow-up is planned; should a valid contact at the company turn up later, it would be a fresh lead. No duplicate or related record exists in the CRM to merge with.',
        reasons: [
          'Badge phone does not exist, email bounced (original message)',
          'Contact-check task confirmed both unreachable (Check the contact details by phone)',
          'No working phone or email, no other name given (original message)',
        ],
        edition: null,
        nextStep: null,
        prep: [],
        questions: [],
        opportunity: null,
        reviewInDays: null,
        changes: [],
        email: null,
        enrich: [],
      },
    },
    {
      index: 13,
      trigger: 'created',
      day: -4,
      hour: 10,
      minute: 3,
      status: 'accepted',
      result: {
        recommendation: 'follow',
        grade: 'A',
        invalidReason: null,
        summary:
          "Technical lead of Kingsoft Office's solutions team evaluating plugin development and source code.",
        brief:
          "Ethan Walsh joined the same Kingsoft Office evaluation as Kevin Foster on the technical side, asking whether TypeScript plugins can be built and released independently, whether Enterprise includes the source code, how to set up the development environment and how plugins stay compatible across upgrades. The mail already answered packaging and source rights, the agreement is with him and he said he would come back with questions after studying it; WhatsApp shows the same, with the developer docs link and example repository promised to him. The next follow-up task is due in two days; prepare it around the environment setup and plugin compatibility questions, and confirm whether Kevin Foster's lead should be linked or merged with his.",
        reasons: [
          'Technical lead evaluating plugins and source code (original message)',
          'Needs Professional-or-higher rights for client delivery (email of {{date:-4}})',
          'Will review the agreement and return next week (WhatsApp)',
        ],
        edition: 'Professional',
        nextStep: {
          type: 'task',
          subject: 'Follow-up call on plugin development',
          inDays: 2,
        },
        prep: [
          'Send the developer docs link and example plugin repository promised',
          'Bring the environment setup and upgrade-compatibility detail',
          'Ask what questions came out of the agreement review',
        ],
        questions: [
          'Any questions from the licence agreement?',
          'Where does the client deployment run (on-prem, which database)?',
          'Who else joins the evaluation from your side?',
        ],
        opportunity: null,
        reviewInDays: null,
        changes: [],
        email: null,
        enrich: [
          {
            field: 'jobTitle',
            value: 'Head of engineering',
            source: null,
            basis: 'email of {{date:-4}}',
            current: 'Head of IT',
          },
        ],
      },
    },
    {
      index: 14,
      trigger: 'uncontacted',
      day: -3,
      hour: 9,
      minute: 0,
      status: 'accepted',
      result: {
        recommendation: 'follow',
        grade: 'B',
        invalidReason: null,
        summary:
          'Partner referral: clear AI ticket scenario, but no contact and no budget or timing confirmed.',
        brief:
          "COFCO came in through Digital China with a clear scenario: a customer service team wants AI employees to read order data, answer distributors' repeated questions and open tickets. It is a large state-owned group, so the edition need and the decision chain are still open, and the referrer says they have time this month. The earlier first-conversation task was cancelled, so plan a fresh first contact by email, since the lead has an address and no call has happened; ask about users, current tools, timing and who decides. The web look-up shows nothing about COFCO using Loomstack.",
        reasons: [
          'AI employees to answer distributor questions (original message)',
          'Large state-owned group, IT manager named (original message)',
          'Referrer says they have time this month (original message)',
        ],
        edition: 'Professional',
        nextStep: {
          type: 'email',
          subject: 'AI ticket answering for distributors',
          inDays: 0,
        },
        prep: [
          'Open with the AI ticket scenario from the referral',
          'Nothing to show yet; offer a short demo of AI employees',
        ],
        questions: [
          'How many service staff and distributors?',
          'What do they use now for orders and tickets?',
          'Which deployment and data rules apply?',
        ],
        opportunity: null,
        reviewInDays: null,
        changes: [],
        email: {
          subject: 'AI employees for your distributor service questions',
          body: "Dear Natalie Shaw,\n\nThank you for getting in touch through Digital China; we understand your customer service team answers many repeated questions from distributors about orders and shipping.\n\nLoomstack's AI employees can read your order data, answer the common questions and open tickets, so only the complex cases reach your people; this is available from the Professional edition upwards, which also covers SSO, approvals and version management for building applications for clients.\n\nWould a short online call this week or early next week suit you, so we can show how this would work with your order data?\n\nI will send the meeting link once a time is agreed. In the meantime, may I ask roughly how many service staff and distributors are involved, and what you use today for orders and tickets?\n\nKind regards,\nDaniel Brooks",
        },
        enrich: [
          {
            field: 'website',
            value: 'https://www.cofco.com',
            source:
              'https://www.cofco.com/cn/News/Allnews/Press/2026/1113/57877.html',
            current: null,
          },
        ],
      },
    },
    {
      index: 15,
      trigger: 'created',
      day: -2,
      hour: 10,
      minute: 3,
      status: 'accepted',
      result: {
        recommendation: 'follow',
        grade: 'B',
        invalidReason: null,
        summary:
          'Trial started and reports question open; customer asks about instalments or one year',
        brief:
          "Brian's team has already imported its customer and project spreadsheets into the trial, the month-end reports are the open question, and a twenty-minute walkthrough was promised for today. His last email says the Standard quotation is above the department budget and asks about instalments or starting with one year — those terms are not published, so they need a sales manager's approval before anything is promised. Answer the budget email and confirm the walkthrough time, then find out who signs off the purchase.",
        reasons: [
          'Imported spreadsheets into the trial, found it very easy (WhatsApp)',
          'Asks if month-end reports can be generated automatically (WhatsApp)',
          'Standard quote above department budget; asks instalments (email {{date:-2}})',
        ],
        edition: 'Standard',
        nextStep: {
          type: 'task',
          subject: 'Trial walkthrough and budget talk',
          inDays: 1,
        },
        prep: [
          'Open on their imported customer and project data',
          'Show month-end reports generating on the last day',
        ],
        questions: [
          'Who signs off the purchase besides you?',
          'Is the project approved for this year?',
          'Any on-premises or database requirement?',
        ],
        opportunity: null,
        reviewInDays: null,
        changes: [],
        email: null,
        enrich: [
          {
            field: 'website',
            value: 'https://www.zpmc.com',
            source: 'https://www.zpmc.com/static/v/service_manual.pdf#1#2#1',
            current: null,
          },
        ],
      },
    },
  ],
  opportunities: [
    {
      index: 0,
      trigger: 'opened',
      day: -1,
      hour: 10,
      minute: 5,
      status: 'accepted',
      result: {
        recommendation: 'continue',
        confidence: 'medium',
        stage: null,
        summary:
          "Customer's Dameng and plant-visit requests are unanswered; answer before the overdue follow-up.",
        brief:
          "The deal is at Proposal with a formal quote out and procurement engaged, but the customer's messages of {{date:-1}} ask whether the database can run on their existing Dameng instance and invite us to the plant next Wednesday afternoon; both are unanswered. The 18% discount approval is still pending, so nothing beyond it may be promised. Answer both questions, book the plant visit, and get the discount decision moving.",
        reasons: [
          'Formal quote of CN¥280,000 sent and under review (email of {{date:-5}})',
          'Group review passed; moved to procurement (WhatsApp of {{date:-11}})',
          'IT asks about Dameng and a plant visit next Wednesday (WhatsApp of {{date:-1}})',
        ],
        risks: [
          '18% discount still pending; competitor ~15% below us',
          'Mr Liu (final say on pilot) is not a contact on the deal',
          'Dameng support on Enterprise not yet confirmed to the customer',
        ],
        nextStep: {
          type: 'email',
          subject: 'Dameng support and plant visit',
          inDays: 0,
        },
        prep: [
          'Confirm Enterprise support for Dameng (listed domestic DBs: Kingbase, OceanBase)',
          'Bring the pilot plan and acceptance criteria',
          'Take the server list for three plants',
        ],
        questions: [
          'Can the database run on our existing Dameng instance?',
          'Who from production and IT will join at the plant?',
          'When does procurement want the contract terms?',
        ],
        email: {
          subject:
            "Re: Production management platform — Dameng and next Wednesday's visit",
          body: 'Dear Sarah Collins,\n\nThank you for the server list review. On the database: Enterprise supports domestic Chinese databases including Kingbase and OceanBase; I am checking the exact Dameng version with our engineers and will confirm it to you in writing before the visit, so please treat it as to be confirmed rather than settled yet.\n\nWe would be glad to come to the plant next Wednesday afternoon to walk your team through the plan, the pilot approach and the acceptance criteria.\n\nI will bring the deployment list for the three plants and the one-month pilot plan so production can review them on site.\n\nBest regards,\nSophie Bennett',
        },
        updates: [],
        pauseReason: null,
        resumeInDays: null,
        lostReason: null,
        revisitInDays: null,
        changes: [],
        enrich: [],
        approvals: [
          {
            topic: 'commitment',
            name: 'Phase one implemented in two months',
            description:
              'The customer asked whether implementation can be done in two months; committing to a delivery date needs approval, the standard promising no fixed go-live date, and it is worth requesting because it is a condition of their procurement (WhatsApp of {{date:-16}}).',
          },
          {
            topic: 'commitment',
            name: 'One-month pilot at plant one before going live, with acceptance criteria',
            description:
              "The customer's Mr Liu wants a one-month pilot at plant one before roll-out; this is a delivery commitment beyond the standard promise-nothing-on-dates, and it is worth requesting because it is the condition for proceeding (WhatsApp of {{date:-6}}).",
          },
          {
            topic: 'other',
            name: 'Ongoing maintenance at 18% of the licence fee per year from the second year',
            description:
              'The customer asked how maintenance is charged from year two and the owner stated 18% of the licence fee a year including upgrades and remote support; pricing of renewals is not on the website and must be checked with a sales manager, so it is worth requesting confirmation (WhatsApp of {{date:-10}}).',
          },
        ],
        terms: [
          {
            topic: 'discount',
            term: 'An 18% discount off the first-phase contract',
            status: 'pending',
            approval: 'Shanghai Electric Enterprise discount exception',
          },
          {
            topic: 'commitment',
            term: 'Phase one implemented in two months',
            status: 'needed',
          },
          {
            topic: 'commitment',
            term: 'One-month pilot at plant one before going live, with acceptance criteria',
            status: 'needed',
          },
          {
            topic: 'other',
            term: 'Ongoing maintenance at 18% of the licence fee per year from the second year',
            status: 'needed',
          },
        ],
        contacts: [
          {
            name: 'Mr Liu',
            role: 'decisionMaker',
            contactId: null,
            currentRole: null,
            jobTitle: null,
            phone: null,
            email: null,
            reason:
              'Sarah Collins says Mr Liu wants a one-month pilot before going live and she will go over the quote with him (WhatsApp of 22 and {{date:-6}})',
          },
        ],
      },
    },
    {
      index: 1,
      trigger: 'opened',
      day: -1,
      hour: 10,
      minute: 5,
      status: 'accepted',
      result: {
        recommendation: 'continue',
        confidence: 'high',
        stage: null,
        summary: 'Contract review done; stamping queued for early next week.',
        brief:
          "Legal has finished and the contract is in the customer's stamping queue, expected back early next week, and Jessica wants the upgrade the evening it returns. The 60-day payment terms are already approved and the data migration and support wording was settled as legal asked, so nothing beyond the standard is outstanding. The main gap is the timing: stamping was said to take a few days and the expected close date is {{date:5}}, so the final terms discussion on {{date:0}} should confirm the sealing date and lock in the {{date:6}} upgrade slot with Michael.",
        reasons: [
          "Legal finished the contract with no comments (Jessica's WhatsApp of {{date:-6}})",
          "Stamping in the queue, likely early next week (Jessica's WhatsApp of {{date:-3}})",
          'Upgrade booked the evening after the contract returns (WhatsApp {{date:-3}})',
        ],
        risks: [
          'Procurement sign-off takes three to five working days (comment {{date:-7}})',
          'Close date {{date:5}} may slip if stamping drags',
          'Contract not yet back, so not won',
        ],
        nextStep: {
          type: 'task',
          subject: 'Final terms discussion',
          inDays: 0,
        },
        prep: [
          'Confirm expected stamping date with Jessica or procurement',
          'Have updated contract and 60-day terms confirmation to hand',
          'Line up Michael and the engineer for the {{date:6}} upgrade',
        ],
        questions: [
          'Has procurement signed off and when is stamping due?',
          'Can the signed scan come back before {{date:5}}?',
          'Is the evening after signing still good for the upgrade?',
        ],
        email: null,
        updates: [],
        pauseReason: null,
        resumeInDays: null,
        lostReason: null,
        revisitInDays: null,
        changes: [],
        enrich: [],
        approvals: [],
        terms: [
          {
            topic: 'paymentTerms',
            term: 'Payment 60 days after the invoice',
            status: 'approved',
            approval: 'Intime Department Store payment terms review',
          },
        ],
        contacts: [],
      },
    },
    {
      index: 2,
      trigger: 'opened',
      day: -2,
      hour: 10,
      minute: 5,
      status: 'accepted',
      result: {
        recommendation: 'continue',
        confidence: 'medium',
        stage: null,
        summary:
          "Customer's legal review is under way; get the 30/40/30 terms and the discount approved first.",
        brief:
          'Amanda Ross accepted a three-year term and said she would check payment terms with finance; her finance team then asked for 30/40/30 payment milestones, which we said works for us and sent as a revised contract. Our security questionnaire went back to Peter Lawson and their security team is reviewing it. Nothing can be promised on the payment split or the extended training until they are approved, and the expected close date has already passed, so confirm the legal timeline and adjust the date.',
        reasons: [
          'Finance asked for 30/40/30 payment milestones (WhatsApp, {{date:-4}})',
          'Legal is reviewing the revised contract this week (WhatsApp, {{date:-2}})',
          'Three-year term accepted; 10% offered (customer email, {{date:-3}})',
        ],
        risks: [
          'Expected close date {{date:-3}} has passed',
          '30/40/30 and four-day training beyond standard, unapproved',
          'Security review by their team still open',
        ],
        nextStep: {
          type: 'task',
          subject: 'Purchase decision follow-up',
          inDays: 0,
        },
        prep: [
          'Bring revised contract and the 30/40/30 milestone wording',
          'Have security questionnaire answers ready for Peter Lawson',
          'Prepare a new expected close date after their legal review',
        ],
        questions: [
          'Has the purchase decision follow-up been done? What did Amanda say?',
          'When will legal finish reviewing the revised contract?',
          'Any open points from your security team?',
        ],
        email: null,
        updates: [],
        pauseReason: null,
        resumeInDays: null,
        lostReason: null,
        revisitInDays: null,
        changes: [],
        enrich: [],
        approvals: [
          {
            topic: 'paymentTerms',
            name: 'Payment milestones 30/40/30 in the contract',
            description:
              "Customer's finance team wants payment split 30/40/30 across milestones; the standard is payment in full within 30 days, and 30/40/30 stretches payment over the project, so it is worth approving to keep the deal moving (customer's WhatsApp of {{date:-4}}).",
          },
          {
            topic: 'commitment',
            name: 'Onboarding training extended from two days to four',
            description:
              "Customer was offered four days of onboarding training instead of the standard two; doubling the training entitlement is a services commitment beyond the listed services, worth requesting to close the price gap (owner's email of {{date:-4}}).",
          },
        ],
        terms: [
          {
            topic: 'discount',
            term: '10% off the annual fee on a three-year term',
            status: 'standard',
          },
          {
            topic: 'paymentTerms',
            term: 'payment milestones 30/40/30 in the contract',
            status: 'needed',
          },
          {
            topic: 'commitment',
            term: 'onboarding training extended from two days to four',
            status: 'needed',
          },
          {
            topic: 'contractTerms',
            term: 'three-year term',
            status: 'standard',
          },
        ],
        contacts: [],
      },
    },
    {
      index: 3,
      trigger: 'opened',
      day: -2,
      hour: 10,
      minute: 5,
      status: 'accepted',
      result: {
        recommendation: 'continue',
        confidence: 'medium',
        stage: null,
        summary:
          'Overdue demo preparation needs its result recorded or rescheduling.',
        brief:
          "The partner has confirmed the plugin development approach and the technical lead's trial is going well, but the deployment test on the end customer's internal network is still unverified and the three-licence contract terms approval is pending. The demo preparation task is overdue with no completion recorded, and several open tasks are scheduled far out. First settle what happened with the demo, then keep the technical workshop of {{date:2}} and the contract review moving. Note that the customer's emails and WhatsApp largely concern the branch performance app opportunity, not this one.",
        reasons: [
          'Plugin approach confirmed; deployment test outstanding (comment {{date:-9}})',
          'Contract terms approval still pending since {{date:-2}} (approval)',
          'Trial going well; M365 sign-in and import issues answered (Steven 26-{{date:-4}})',
        ],
        risks: [
          'Deployment on end customer network unverified (comment)',
          'Source-code ownership term still unapproved',
          'Several open tasks dated far beyond the {{date:20}} close date',
        ],
        nextStep: { type: 'task', subject: 'Demo preparation', inDays: 2 },
        prep: [
          'Confirm whether demo was held and capture feedback',
          'Bring scenario demo materials with customer sample data',
        ],
        questions: [
          'Was the demo held, and what did the customer say?',
          'When can the end-customer deployment test be scheduled?',
          "Who on Digital China's side reviews the contract terms?",
        ],
        email: null,
        updates: [],
        pauseReason: null,
        resumeInDays: null,
        lostReason: null,
        revisitInDays: null,
        changes: [],
        enrich: [],
        approvals: [],
        terms: [
          {
            topic: 'contractTerms',
            term: 'Contract must state whether Digital China or the end customer holds the licence bought for each project',
            status: 'standard',
          },
          {
            topic: 'contractTerms',
            term: 'Contract must state whether Digital China may keep developing for the end customer after delivery',
            status: 'standard',
          },
          {
            topic: 'contractTerms',
            term: 'Digital China owns the source code and the plugins its team writes and may reuse them in other projects',
            status: 'pending',
            approval: 'Digital China client project licence terms review',
          },
        ],
        contacts: [],
      },
    },
    {
      index: 4,
      trigger: 'opened',
      day: -2,
      hour: 10,
      minute: 5,
      status: 'accepted',
      result: {
        recommendation: 'continue',
        confidence: 'medium',
        stage: null,
        summary:
          'Lisa Warren picked Wednesday 2 pm and brings academic affairs; demo task is due',
        brief:
          "Lisa Warren accepted Wednesday 2 pm for the scheduling demo and will bring the head of academic affairs, replying to your questions on per-school permissions (to be shown in the demo). The product demo task is still open and due {{date:5}}; that is the next step, and it should lock in Wednesday 2 pm. The POC agreed on {{date:-10}} (one school, two weeks, real timetables) and the head of academic affairs' involvement are the strongest signals so far; the technical evaluator Andrew Pierce is not reachable and no budget has been discussed.",
        reasons: [
          'Lisa Warren chose Wednesday 2 pm and brings academic affairs (her email of {{date:-2}})',
          'Single-school two-week POC agreed with real timetables (comment of {{date:-10}})',
          'Head of IT is the decision maker and is engaged (contacts)',
        ],
        risks: [
          'Technical evaluator Andrew Pierce is not reachable',
          'Budget and purchasing process not discussed yet',
          'Pilot acceptance task is overdue with no result recorded',
        ],
        nextStep: { type: 'task', subject: 'Scheduling demo', inDays: 5 },
        prep: [
          'Demo on classroom clashes and teaching-hour limits',
          'Show per-school roles and data scopes',
          'POC scope: one school, two weeks, real timetables',
        ],
        questions: [
          'Who signs off the purchase and how is it procured?',
          'What budget range is set for this platform?',
          'Who on the technical side will assess plugins and deployment?',
        ],
        email: null,
        updates: [],
        pauseReason: null,
        resumeInDays: null,
        lostReason: null,
        revisitInDays: null,
        changes: [],
        enrich: [],
        approvals: [],
        terms: [],
        contacts: [
          {
            name: 'Head of academic affairs',
            role: 'influencer',
            contactId: null,
            currentRole: null,
            jobTitle: 'Head of academic affairs',
            phone: null,
            email: null,
            reason:
              "Wants a lightweight POC first and will join the demo (comment of {{date:-10}}; Lisa Warren's email of {{date:-2}})",
          },
        ],
      },
    },
    {
      index: 5,
      trigger: 'customerReplied',
      day: -19,
      hour: 15,
      minute: 20,
      status: 'dismissed',
      result: {
        recommendation: 'pause',
        confidence: 'low',
        stage: null,
        summary:
          'Contract signed and live; customer wants after-sales talk at year-end.',
        brief:
          'The upgrade was signed and rolled out: thank-you mail, onboarding, live workbench, retrospective with delivery complete and requests for a next phase (WhatsApp 17–{{date:-2}}, comments). The customer now says the contractor accounts work and asks to talk about an after-sales module at the end of the year. Nothing is being negotiated, so pause until then and prepare for the after-sales conversation; the only gap is the stale expected close date and amount that do not reflect a signed Professional upgrade.',
        reasons: [
          'Signed and go-live done; reports praised (delivery retrospective comment)',
          "'We may add an after-sales module at the end of the year; let's talk then' (WhatsApp {{date:-2}})",
          'Contractor accounts set up and working (WhatsApp {{date:-2}})',
        ],
        risks: [
          'Expected close date {{iso:-18}} has passed though the deal is live',
          'Amount 45,000 lower than the 50,000 Professional price; basis unknown',
        ],
        nextStep: null,
        prep: [],
        questions: [],
        email: null,
        updates: [
          {
            field: 'expectedCloseAt',
            value: '{{iso:-2}}',
            reason:
              'Contract signed, onboarding and go-live done by end November (mail of 16-{{date:-15}}; WhatsApp of {{date:-2}})',
            current: '{{iso:-18}}',
          },
        ],
        pauseReason: 'waitingOnCustomer',
        resumeInDays: 30,
        lostReason: null,
        revisitInDays: null,
        changes: [],
        enrich: [],
        approvals: [],
        terms: [],
        contacts: [],
      },
    },
    {
      index: 6,
      trigger: 'taskDone',
      day: -4,
      hour: 17,
      minute: 10,
      status: 'accepted',
      result: {
        recommendation: 'continue',
        confidence: 'low',
        stage: null,
        summary:
          'Contract terms done and stamping queued, but the signed paper is not back yet',
        brief:
          "The customer's legal team finished the contract without comments and it is queued for stamping, with the kickoff, invoice details and the no-downtime upgrade slot already discussed. The one thing missing is the signed contract back in hand, so the deal cannot be marked won and the kickoff meeting has not happened. Chase the stamped scan and confirm the Monday 10 am kickoff once the paper is back; the 60-day payment terms that finance asked for are still unapproved.",
        reasons: [
          "Legal finished with no comments; stamping queued (customer's WhatsApp, 26 and {{date:-3}})",
          'Kickoff proposed Monday 10 am, never confirmed (customer email, {{date:-2}})',
          'Requirement to sign before month end for budget (customer email, {{date:-2}})',
        ],
        risks: [
          'Signed contract not back; stamping may slip',
          '60-day payment terms requested, not approved',
          'Kickoff never confirmed, so the start may drift',
        ],
        nextStep: {
          type: 'email',
          subject: 'Stamped contract and kickoff',
          inDays: 1,
        },
        prep: [
          'Confirm stamping status before writing',
          'Have the kickoff invitation ready to send',
        ],
        questions: [
          'Has the contract been stamped and scanned?',
          'Can we hold Monday 10 am for the kickoff?',
        ],
        email: {
          subject: 'Stamped contract and Monday kickoff',
          body: 'Hi Jessica Lane,\n\nThank you for confirming that the contract went for stamping — please send the scan as soon as it is stamped so we can schedule the upgrade for the evening after it comes back.\n\nYou suggested a kickoff on Monday at 10 am; let me know if that still suits and whether it should be on site or online, and I will send the invitation with the meeting link.\n\nWe will go through the milestones and acceptance criteria at the kickoff, and our engineer will confirm the data backup with Michael the day before the upgrade.\n\nBest regards,\nSophie Bennett',
        },
        updates: [],
        pauseReason: null,
        resumeInDays: null,
        lostReason: null,
        revisitInDays: null,
        changes: [],
        enrich: [],
        approvals: [
          {
            topic: 'paymentTerms',
            name: 'Payment on 60-day terms for the upgrade',
            description:
              "Finance wants to pay the upgrade on 60-day terms; the standard is payment in full within 30 days; worth requesting as it is the customer's finance condition and the customer is a long-standing Community user upgrading to Professional (opportunity description)",
          },
        ],
        terms: [
          {
            topic: 'paymentTerms',
            term: 'Payment on 60-day terms for the upgrade',
            status: 'needed',
          },
        ],
        contacts: [],
      },
    },
    {
      index: 7,
      trigger: 'opened',
      day: -7,
      hour: 10,
      minute: 5,
      status: 'accepted',
      result: {
        recommendation: 'pause',
        confidence: 'medium',
        stage: null,
        summary:
          'Budget moved to next cycle; customer will restart when it opens.',
        brief:
          "The customer's procurement for this platform has moved to the next budget cycle and Melissa Burke wrote on {{date:-8}} that it is on hold and she will reach out when the new cycle opens; WhatsApp on {{date:-7}} put it at probably not before the first quarter of next year. The six-week go-live commitment asked for the contract remains unapproved and is a condition of this deal, but nothing can be agreed while it is paused. The dashboard and safety-training work are separate opportunities of the company's own, not to be folded into this one. Keep in touch monthly as the customer suggested, and pick up the commitment approval before the contract stage when the budget is approved.",
        reasons: [
          "Procurement moved to next budget cycle, project on hold (customer's email of {{date:-8}})",
          'Budget not before Q1 next year; still prefers our solution (WhatsApp, {{date:-7}})',
          'Six-week go-live commitment still in internal review (opportunity description)',
        ],
        risks: [
          'Six-week go-live commitment is beyond standard and unapproved',
          "Restart date uncertain: 'probably not before Q1'",
          'No activity planned to keep the relationship warm until Q1',
        ],
        nextStep: null,
        prep: [],
        questions: [],
        email: null,
        updates: [],
        pauseReason: 'budgetDeferred',
        resumeInDays: 30,
        lostReason: null,
        revisitInDays: null,
        changes: [],
        enrich: [],
        approvals: [
          {
            topic: 'commitment',
            name: 'Contract to commit to the inspection dashboard going live within six weeks',
            description:
              'The customer wants the contract to commit to the inspection dashboard going live within six weeks; the standard is that commitments to a go-live date or to when custom features are delivered need approval; worth requesting because the deal hangs on it and the implementation team is said to be ready (opportunity description)',
          },
        ],
        terms: [
          {
            topic: 'commitment',
            term: 'Contract to commit to the inspection dashboard going live within six weeks',
            status: 'needed',
          },
        ],
        contacts: [],
      },
    },
    {
      index: 8,
      trigger: 'silent',
      day: -23,
      hour: 9,
      minute: 0,
      status: 'accepted',
      result: {
        recommendation: 'lose',
        confidence: null,
        stage: null,
        summary:
          'The customer decided to build the distributor system in-house.',
        brief:
          "The group's head of IT wrote on {{date:-23}} that the distributor management system will be built in-house, and on {{date:-20}} confirmed by WhatsApp it would extend the existing enterprise portal instead of running the system separately. The nightly statement change the customer later asked for belongs to the separate Distributor portal (Enterprise) opportunity, which is already won and signed off; nothing here has reopened. The few other signs are quarterly keep-in-touch only, so close this one out as a loss to an in-house build and revisit only if an independent project appears.",
        reasons: [
          "Customer decided to build in-house (Victoria Stone's email of {{date:-23}})",
          'It will extend the existing portal instead (WhatsApp, {{date:-20}})',
          'The later statement work is on the won Enterprise portal',
        ],
        risks: [
          'Next follow-up suggested in the CRM (expected close {{date:-22}}) has passed',
          'Keep-in-touch promised quarterly; no task set for it',
        ],
        nextStep: null,
        prep: [],
        questions: [],
        email: null,
        updates: [],
        pauseReason: null,
        resumeInDays: null,
        lostReason: 'other',
        revisitInDays: 180,
        changes: [],
        enrich: [],
        approvals: [],
        terms: [],
        contacts: [],
      },
    },
    {
      index: 9,
      trigger: 'customerReplied',
      day: -5,
      hour: 15,
      minute: 20,
      status: 'accepted',
      result: {
        recommendation: 'lose',
        confidence: null,
        stage: null,
        summary:
          'Customer declined the services renewal; their IT team maintains the system itself.',
        brief:
          'Sarah Collins wrote on {{date:-5}} that management decided not to renew the implementation services because their own IT team now maintains the system, while upgrades and support continue. This deal is only the services renewal, so there is nothing left to negotiate; the new production platform is a separate opportunity already at proposal. The only value in reopening is a future services need, which she said they will come back for.',
        reasons: [
          'Management decided not to renew implementation services (email of {{date:-5}})',
          'Their own IT team now maintains the system (email of {{date:-5}})',
          'Upgrades and support continue as before (email of {{date:-5}})',
        ],
        risks: [
          'Expected close date {{date:-4}} has already passed',
          'Renewal value is lost for this year; future services unquantified',
          'Service revenues shift to the platform project',
        ],
        nextStep: null,
        prep: [],
        questions: [],
        email: null,
        updates: [],
        pauseReason: null,
        resumeInDays: null,
        lostReason: 'noDecision',
        revisitInDays: 180,
        changes: [],
        enrich: [],
        approvals: [
          {
            topic: 'commitment',
            name: 'One-month pilot at plant one before going live',
            description:
              "The customer (Sarah Collins' WhatsApp of {{date:-6}}, asking for Mr Liu) wants a one-month pilot at plant one before rollout; the standard is no delivery commitment to a go-live or pilot schedule without approval; it is worth requesting because it is the condition Mr Liu attaches to moving to the other plants (WhatsApp of {{date:-6}}).",
          },
          {
            topic: 'commitment',
            name: 'Phase-one implementation completed in two months',
            description:
              'The customer asked whether implementation can be done in two months (WhatsApp of {{date:-16}}) and the owner answered it was possible if forms and checklists are settled in week one; a delivery commitment to when custom features are delivered needs approval.',
          },
          {
            topic: 'other',
            name: 'One week of on-site consultants included in the implementation fee at no extra charge',
            description:
              'The customer asked whether on-site work is charged separately and was told a week on site is included (WhatsApp of {{date:-16}}); including free on-site service goes beyond the standard per-project service quote and is worth requesting because it is a conceded scope of service.',
          },
        ],
        terms: [
          {
            topic: 'commitment',
            term: 'One-month pilot at plant one before going live',
            status: 'needed',
          },
          {
            topic: 'commitment',
            term: 'Phase-one implementation completed in two months',
            status: 'needed',
          },
          {
            topic: 'other',
            term: 'One week of on-site consultants included in the implementation fee at no extra charge',
            status: 'needed',
          },
        ],
        contacts: [],
      },
    },
    {
      index: 24,
      trigger: 'opened',
      day: -2,
      hour: 10,
      minute: 5,
      status: 'accepted',
      result: {
        recommendation: 'continue',
        confidence: 'medium',
        stage: null,
        summary:
          'Requirements are confirmed and the budget is moving; the six-week go-live approval is still pending.',
        brief:
          "Melissa Burke's message of {{date:-3}} and the WhatsApp exchange of 25–{{date:-2}} confirmed the dashboard's data source, the three measures, about 40 users and that its budget is being requested; the requirements list has been accepted and a training and exam system was added. The go-live commitment approval is pending, so the six-week promise cannot be made yet, and the closest open task is the phase review on {{date:8}}. Use that review to confirm the requirements list, cover the go-live conditions (pilot equipment registers within a week, a dedicated contact, full process in phase two) and agree how the two quotes will be sent.",
        reasons: [
          'Requirements list accepted (WhatsApp, {{date:-2}})',
          'Data source, three measures, ~40 users confirmed (customer email, {{date:-3}})',
          'Dashboard fits department budget and can start now (WhatsApp, {{date:-7}})',
        ],
        risks: [
          'Six-week go-live commitment not yet approved',
          'Second quote for the training system should not delay the dashboard',
        ],
        nextStep: { type: 'task', subject: 'Phase review', inDays: 8 },
        prep: [
          'Bring confirmed requirements list and the Professional quote',
          'State the six-week go-live conditions from the approval',
          'Agree how dashboard and training quotes are sent',
        ],
        questions: [
          'Who is the dedicated contact for the project?',
          'When can pilot-site equipment registers be shared?',
          'Will the dashboard be signed separately from training?',
        ],
        email: null,
        updates: [],
        pauseReason: null,
        resumeInDays: null,
        lostReason: null,
        revisitInDays: null,
        changes: [],
        enrich: [],
        approvals: [],
        terms: [
          {
            topic: 'commitment',
            term: 'Contract to state the inspection dashboard goes live within six weeks of signing, with a daily service-fee deduction for any delay',
            status: 'pending',
            approval: 'NARI Technology go-live commitment review',
          },
        ],
        contacts: [],
      },
    },
    {
      index: 25,
      trigger: 'opened',
      day: -1,
      hour: 10,
      minute: 5,
      status: 'accepted',
      result: {
        recommendation: 'continue',
        confidence: 'medium',
        stage: null,
        summary:
          'New safety training request, quoted but not yet quoted; offer to send quote due.',
        brief:
          "The safety department asked on {{date:-2}} for a training and exam system and to be quoted together with the inspection dashboard; that is a separate but linked purchase and the material states no stage evidence for this deal itself. The only thing outstanding is the quote we promised this week, and the customer's {{date:-1}} email reply has not yet been answered. The six-week go-live commitment is beyond standard and needs approval before it is promised.",
        reasons: [
          'Safety staff asked for a training/exam system (WhatsApp {{date:-2}})',
        ],
        risks: [
          'Quote promised this week, not yet sent',
          'Six-week go-live commitment needs approval',
        ],
        nextStep: {
          type: 'email',
          subject: 'Safety training system quote',
          inDays: 1,
        },
        prep: ['Bring training template demo and requirement list'],
        questions: [
          'How many staff need training and exams?',
          'Is this a standalone purchase from the dashboard?',
        ],
        email: {
          subject: 'Safety training system: quote and next steps',
          body: "Hi Robert Neal,\n\nThanks for the introduction and for confirming the requirements list. To be clear on the earlier point: the system can be built on Loomstack's Standard edition, at RMB 5,000, with implementation quoted separately; the Standard edition uses a template for safety training, exams and certificates.\n\nI'll send the quote this week. Can we talk by phone tomorrow afternoon to confirm the scope?\n\nBest regards,\nSuper Admin",
        },
        updates: [],
        pauseReason: null,
        resumeInDays: null,
        lostReason: null,
        revisitInDays: null,
        changes: [],
        enrich: [],
        approvals: [
          {
            topic: 'commitment',
            name: 'Contract to commit to the inspection dashboard going live within six weeks',
            description:
              "The customer wants the contract to commit to the inspection dashboard going live within six weeks; the standard is that commitments to a go-live date need approval, and promising a delivery date is worth requesting because it locks in the pilot and the next budget cycle (the customer's contact, opportunity description)",
          },
        ],
        terms: [
          {
            topic: 'commitment',
            term: 'Contract to commit to the inspection dashboard going live within six weeks',
            status: 'needed',
          },
        ],
        contacts: [],
      },
    },
    {
      index: 26,
      trigger: 'opened',
      day: -2,
      hour: 10,
      minute: 5,
      status: 'accepted',
      result: {
        recommendation: 'advance',
        confidence: 'medium',
        stage: 'qualification',
        summary:
          'Requirements call booked for Friday; stage evidence is there but terms need approval.',
        brief:
          "Amanda Ross accepted Friday at 3 pm for the requirements call and is bringing the head nurse of the follow-up centre. The deal holds the system, its differentiators (role-based permissions, six-year audit log, Kingbase) and the deployment need, so it can move to Qualification, but the requirements call has not happened yet. The 30/40/30 payment milestones the customer's finance asked for go beyond the standard and must be approved before anything is promised, and the contract has been sent for their legal review. Prepare the call around the follow-up centre's current process and the three key requirements, and take a technical colleague to start assessing the Kingbase and audit-log fit.",
        reasons: [
          'System, key requirements and deployment stated (description)',
          "Requirements call agreed for Friday 3 pm (Amanda's email of {{date:-2}})",
          'Decision maker Amanda Ross is engaged on the deal',
        ],
        risks: [
          '30/40/30 payment terms unapproved, cannot be promised',
          'Contract with legal for review, not signed',
          'Only one contact per role; head nurse not yet a contact',
        ],
        nextStep: {
          type: 'task',
          subject: 'Requirements call with follow-up centre head nurse',
          inDays: 2,
        },
        prep: [
          'Recap the call agreed for Friday at 3 pm',
          "Map the follow-up centre's current process",
          'Demo role-based permissions and audit log',
        ],
        questions: [
          'How does the follow-up centre track patients today?',
          'Which roles need which fields hidden?',
          'What go-live date and budget range apply?',
        ],
        email: null,
        updates: [],
        pauseReason: null,
        resumeInDays: null,
        lostReason: null,
        revisitInDays: null,
        changes: [],
        enrich: [],
        approvals: [
          {
            topic: 'paymentTerms',
            name: 'Payment milestones in the contract at 30/40/30',
            description:
              "Customer's finance wants contract payments staged 30/40/30 (WhatsApp, {{date:-4}}); the standard is payment in full within 30 days, so staged milestones need approval as a payment term; worth requesting because the customer's finance and legal are already reviewing the revised contract on this basis.",
          },
        ],
        terms: [
          {
            topic: 'discount',
            term: '10% off the annual fee on a three-year term',
            status: 'standard',
          },
          {
            topic: 'paymentTerms',
            term: 'Payment milestones in the contract at 30/40/30',
            status: 'needed',
          },
          {
            topic: 'contractTerms',
            term: 'Three-year term',
            status: 'standard',
          },
        ],
        contacts: [],
      },
    },
    {
      index: 27,
      trigger: 'opened',
      day: -2,
      hour: 10,
      minute: 5,
      status: 'accepted',
      result: {
        recommendation: 'continue',
        confidence: 'medium',
        stage: null,
        summary:
          'Customer confirmed Wednesday 2 pm demo; send invite and prepare scheduling demo',
        brief:
          'Lisa Warren confirmed Wednesday at 2 pm and is bringing the head of academic affairs, so the scheduling demo is on. There is also a separate Professional opportunity for admissions and scheduling on the same account, so the two must be told apart or merged. Send the invite and prepare a demo covering per-school permissions, classroom clashes, teaching-hour limits and the mobile view; confirm who owns which deal and whether Andrew Pierce joins.',
        reasons: [
          'Lisa accepts the demo and brings academic affairs (her email of {{date:-2}})',
          'Per-school permissions asked for, to show in demo (her email of {{date:-4}})',
          'Daily sync and mobile view confirmed as needs (her email of {{date:-5}})',
        ],
        risks: [
          'Separate Professional deal covers the same scope; duplicate risk',
          'Technical evaluator Andrew Pierce not reachable',
          'Quote promised Monday not shown as sent',
        ],
        nextStep: {
          type: 'email',
          subject: 'Demo invite and agenda',
          inDays: 1,
        },
        prep: [
          'Demo environment with per-school data scopes',
          'Scheduling scenario: clashes and teaching-hour limits',
          'Mobile dashboard view for head of admissions',
        ],
        questions: [
          'Who joins from academic affairs?',
          'Will Andrew Pierce join the technical review?',
          'Is this the same need as the Professional deal?',
        ],
        email: {
          subject:
            'Re: Admissions and course scheduling platform (Professional): demo on Wednesday at 2 pm',
          body: 'Hi Lisa Warren,\n\nThank you for confirming Wednesday at 2 pm; that time works for us, and the meeting link follows.\n\nWe will show the scheduling side you asked for, checking clashes by classroom, teacher and teaching hours, and how permissions follow the school so each school sees only its own programmes and data. We will also cover the daily sync of admissions figures and the mobile view the head of admissions asked for.\n\nIt will be good to have your head of academic affairs with us; please let me know if Andrew Pierce can join the technical part.\n\nLooking forward to speaking on Wednesday.\n\nBest regards,\nSophie Bennett',
        },
        updates: [],
        pauseReason: null,
        resumeInDays: null,
        lostReason: null,
        revisitInDays: null,
        changes: [],
        enrich: [],
        approvals: [],
        terms: [],
        contacts: [
          {
            name: 'Head of academic affairs',
            role: 'influencer',
            contactId: null,
            currentRole: null,
            jobTitle: 'Head of academic affairs',
            phone: null,
            email: null,
            reason:
              'Lisa Warren brings them to the demo (her email of {{date:-2}}); name not given',
          },
        ],
      },
    },
    {
      index: 28,
      trigger: 'opened',
      day: -4,
      hour: 10,
      minute: 5,
      status: 'accepted',
      result: {
        recommendation: 'advance',
        confidence: 'medium',
        stage: 'proposal',
        summary:
          'Quote confirmed and internal approval started; move to Proposal.',
        brief:
          'The branch performance app has run end to end in the validation environment, with load testing and scoring workflows done, and the customer confirmed a CN¥50,000 quotation is now in their internal approval, about a week. That is enough to move from Validation to Proposal; the price is agreed but no contract terms have been negotiated yet, so it does not go further. The pilot acceptance task is due {{date:70}}, after the expected close date, so bring the acceptance and contract talks forward. No open risk on edition or scope beyond the phone approvals and export watermark already listed.',
        reasons: [
          "Validation done: three branches imported, results matched (customer's email of {{date:-7}})",
          "Quotation confirmed and in the customer's internal approval (email of {{date:-4}})",
          'Client plans to go live early next month (email of {{date:-6}})',
        ],
        risks: [
          'Pilot acceptance task due after the expected close date',
          'Phone approvals and report watermark not yet confirmed in scope',
        ],
        nextStep: {
          type: 'task',
          subject: 'Pilot acceptance and contract terms',
          inDays: 7,
        },
        prep: [
          "Confirm the quotation's edition and licence scope",
          'Bring the scoring workflow example already sent',
          'Have the licence-per-server answer ready for branches',
        ],
        questions: [
          'Has the internal approval of the quotation started?',
          'When does the client want to sign and take invoicing?',
          'Are phone approvals and the export watermark in scope?',
        ],
        email: null,
        updates: [
          {
            field: 'expectedCloseAt',
            value: '{{iso:29}}',
            reason:
              "Customer says the client plans to go live early next month and the owner offered to sign this month and invoice before year end (customer's email of {{date:-6}}, owner's email of {{date:-5}})",
            current: '{{iso:32}}',
          },
        ],
        pauseReason: null,
        resumeInDays: null,
        lostReason: null,
        revisitInDays: null,
        changes: [],
        enrich: [],
        approvals: [],
        terms: [
          {
            topic: 'paymentTerms',
            term: 'Invoiced before the year end so the client can sign this month',
            status: 'standard',
          },
          {
            topic: 'other',
            term: 'Licence per server: adding two more branches within a year needs no extra licence',
            status: 'standard',
          },
        ],
        contacts: [],
      },
    },
    {
      index: 29,
      trigger: 'opened',
      day: -1,
      hour: 10,
      minute: 5,
      status: 'accepted',
      result: {
        recommendation: 'continue',
        confidence: 'high',
        stage: null,
        summary:
          'Contract with both legal changes sent and going for stamping; wait for the signed copy.',
        brief:
          "Jessica's WhatsApp of {{date:-6}} says legal has finished the contract with no comments and it goes for stamping, and on {{date:-3}} she said stamping is in the queue, probably early next week; the updated contract with both changes was sent on {{date:-1}}. The stage qualifies for Contract, but the 60-day payment terms still have no approval, and the signed contract has not come back, so nothing is won yet. Prepare to confirm when the stamped scan arrives, keep the 60-day terms within what is approved, and line up the after-10pm upgrade with Michael.",
        reasons: [
          "Legal finished the contract, no comments, going for stamping (Jessica's WhatsApp, {{date:-6}})",
          'Stamping in the queue, probably early next week (WhatsApp, {{date:-3}})',
          "Both legal wording changes sent in the updated contract (owner's email, {{date:-1}})",
        ],
        risks: [
          '60-day payment terms not approved yet',
          'Signed contract not back; do not mark won yet',
          'Contract and supplier-portal replies answered late, {{date:-1}}',
        ],
        nextStep: {
          type: 'task',
          subject: 'Proposal details confirmation',
          inDays: 13,
        },
        prep: [
          'Ask Jessica for the stamped scan',
          'Have the 60-day terms request ready for approval',
          'Line up the after-10pm upgrade and data backup with Michael',
        ],
        questions: [
          'When does the stamped contract come back?',
          'Who signs off the 60-day payment terms on their side?',
        ],
        email: null,
        updates: [],
        pauseReason: null,
        resumeInDays: null,
        lostReason: null,
        revisitInDays: null,
        changes: [],
        enrich: [],
        approvals: [
          {
            topic: 'paymentTerms',
            name: '60-day payment terms for the upgrade',
            description:
              'Finance wants to pay the upgrade on 60-day terms; the standard is payment in full within 30 days; the deal is a referral and the customer has already taken the contract to stamping, so it is worth requesting to close (the opportunity description)',
          },
        ],
        terms: [
          {
            topic: 'paymentTerms',
            term: '60-day payment terms for the upgrade',
            status: 'needed',
          },
        ],
        contacts: [],
      },
    },
  ],
  tasks: [
    {
      record: 'leads',
      index: 12,
      nth: 0,
      day: -11,
      hour: 7,
      minute: 30,
      status: 'accepted',
      result: {
        summary:
          'Confirm whether Jason Palmer at Hengli Group can be reached at all, by another number.',
        brief:
          'The lead came from a trade-show badge scan. Sophie Bennett emailed the badge address on {{date:-13}} and it bounced; the phone number does not exist, so no real exchange has happened. The lead is already marked invalid, and this call is the last attempt to find a working contact.',
        people: [
          {
            name: 'Jason Palmer',
            note: 'IT Manager at Hengli Group; nothing confirmed about his role or needs',
          },
        ],
        company: null,
        questions: [
          'Is Jason Palmer still at Hengli Group, and on what number?',
          'Who else at Hengli Group handles IT systems?',
          "Was the badge scan perhaps a colleague's details?",
        ],
        bring: [
          'The badge details and the bounced email as reference',
          'Nothing to quote: no needs or edition discussed yet',
        ],
        risks: [
          'Number and email both fail, so the lead stays invalid; ask for a switchboard or another contact',
          'No needs are known; do not discuss editions or pricing on this call',
        ],
        agenda: [
          'Introduce yourself and check you have the right person',
          'Confirm his role and a working phone and email',
          'Ask what systems Hengli Group is looking at',
          'Agree the next step and who owns it',
        ],
      },
    },
    {
      record: 'leads',
      index: 1,
      nth: 1,
      day: -4,
      hour: 7,
      minute: 30,
      status: 'accepted',
      result: {
        summary:
          'Agree next steps and dates after the demo: scheduling and per-school permissions.',
        brief:
          'XJTLU wants admissions, scheduling and notices on one platform, with scheduling the priority. Sophie promised a scheduling and permissions demo; Lisa Warren confirmed Wednesday at 2 pm and will bring the head of academic affairs. The team has also promised a dashboard plugin quotation on Monday, which is not yet sent.',
        people: [
          {
            name: 'Lisa Warren',
            note: 'Head of IT, main contact; wants permissions scoped by school',
          },
          {
            name: 'Andrew Pierce',
            note: 'Technical Manager; no exchange on record, role unclear',
          },
        ],
        company: null,
        questions: [
          'What does the head of academic affairs care about most in scheduling?',
          'Who from the registry and admissions will join the demo?',
          'Which rules govern teaching-hour limits and shared courses?',
          'When do they want the dashboard plugin quotation?',
        ],
        bring: [
          'Scheduling prototype with clash warnings',
          'Professional vs Enterprise comparison',
          'Demo environment with per-school data scopes',
        ],
        risks: [
          'Dashboard quotation promised for Monday, not yet sent: confirm or send before demo',
          'Customer asked for per-school permissions: show data scopes, promise nothing else',
          'Ryan Cooper not confirmed among attendees: check who joins',
        ],
        agenda: [
          'Open with the admissions flow and per-school permissions',
          'Show clash warnings and teaching-hour limits first',
          'Show student and staff timetable views',
          'Answer questions from the head of academic affairs',
          'Agree next step, owner and date',
        ],
      },
    },
    {
      record: 'opportunities',
      index: 2,
      nth: 1,
      day: -2,
      hour: 7,
      minute: 30,
      status: 'pending',
      result: {
        summary:
          'Confirm the purchase decision, payment terms and worries, agree next steps',
        brief:
          "The customer ranked us first but found CN¥360,000 above budget and asked for room on price. On {{date:-4}} Oliver offered 10% off the annual fee and four training days on a three-year term; Amanda said a three-year term is possible and is checking payment terms with finance, but has not replied yet. The payment milestones were agreed at 30/40/30, the revised contract is with their legal team, and Peter's security review is still pending.",
        people: [
          {
            name: 'Amanda Ross',
            note: 'Head of IT, decision maker; asks about price and payment terms',
          },
          {
            name: 'Peter Lawson',
            note: 'Technical manager, evaluator; reviewing security, may ask questions',
          },
        ],
        company: null,
        questions: [
          'Has finance approved the 30/40/30 payment terms?',
          'Is the three-year term and the 10% discount acceptable?',
          "What did Peter's security team conclude?",
          'Who sits on the IT committee and what do they need to approve?',
        ],
        bring: [
          'Latest contract and the 10% discount offer',
          'Filled security questionnaire and certification documents',
          'Deployment notes on audit logs, SSO and Kingbase',
          'Reference case from the healthcare sector if one exists',
        ],
        risks: [
          'Price above budget: confirm the discount is approved before committing',
          "Security review open: ask for Peter's findings and a date",
          'Contract terms not agreed: legal review may change them',
        ],
        agenda: [
          'Recap last conversation and price offer',
          'Clarify budget and payment terms with finance',
          'Confirm security review status and next steps',
          'Agree on-site session date and attendees',
          'Set the next step and owner',
        ],
      },
    },
    {
      record: 'leads',
      index: 5,
      nth: 0,
      day: 0,
      hour: 6,
      minute: 30,
      status: 'pending',
      result: {
        summary: 'Confirm the needs and worries, agree next steps and a date.',
        brief:
          'Discovery found the team wants orders, regional stock and dealer reconciliation in one system, with route planning later. Templates for a month of orders and stock were sent last week; Marcus returned about 3,000 rows and asked whether the import can merge dealers whose names are spelt differently. On {{date:-1}} he asked whether month-end statements can be generated automatically, and agreed to Thursday at 2 pm for a call.',
        people: [
          {
            name: 'Marcus Bell',
            note: "Head of IT; leads the region's digital work, decides quickly, watches cost.",
          },
        ],
        company: null,
        questions: [
          'Can the import merge dealers whose names are spelt differently?',
          'Who else joins the call, and what do they care about?',
          'What else has not been answered from the requirements?',
        ],
        bring: [
          'Latest version of the proposal or quotation',
          'Feed distributor case for the month-end statements',
        ],
        risks: [
          'Duplicate dealer names in the import could break reconciliation; confirm the matching rule.',
          'No proposal has been sent yet; keep to the published editions.',
          'Budget and decision process were said to be confirmed but are not written down; re-confirm.',
        ],
        agenda: [
          'Open: recap the requirements and the import templates',
          'Answer the dealer name question and the month-end statements',
          'Agree what worries them and what is still unanswered',
          'Review the proposal and pricing',
          'Confirm the next step and date; note who joins from their side',
        ],
      },
    },
    {
      record: 'opportunities',
      index: 0,
      nth: 0,
      day: 0,
      hour: 6,
      minute: 30,
      status: 'pending',
      result: {
        summary:
          'Confirm their open questions, the pending estimate and pilot plan, and agree next steps and timing.',
        brief:
          'They asked for a formal quote; we sent CN¥280,000 with a one-month pilot at plant one and a server list. On {{date:-1}} they asked whether the database can run on their existing Dameng instance and asked us to visit the plant next Wednesday afternoon. Our second-phase estimate and the deployment guide are still owed, and the Enterprise discount exception is still pending.',
        people: [
          {
            name: 'Sarah Collins',
            note: 'Head of IT, decision maker; rates per-server licensing; wants the pilot plan in the proposal',
          },
          {
            name: 'James Porter',
            note: 'Technical manager, evaluator; set up the self-hosted environment, PostgreSQL 14 and Kubernetes',
          },
        ],
        company: null,
        questions: [
          'Does their Dameng version have a supported path, and who checks it?',
          'Who from their side joins the plant visit, and does Mr Liu attend?',
          'What is their procurement timeline now the review has passed?',
          'What does production care about beyond the server list?',
        ],
        bring: [
          'Latest proposal with the pilot plan and acceptance criteria',
          'Detailed server list and deployment guide',
          'Dameng compatibility answer from our engineers',
          'Status of the Enterprise discount approval',
        ],
        risks: [
          'Price estimate and deployment guide still owed; send before the call',
          'Discount approval pending; promise nothing on price until approved',
          'Dameng support unconfirmed; answer before the plant visit',
        ],
        agenda: [
          'Open with the Dameng database question and who answers it',
          'Confirm the pilot at plant one: dates, criteria and who joins',
          'Fix the plant visit for next Wednesday afternoon',
          'Agree when the second-phase estimate and procurement steps come',
        ],
      },
    },
    {
      record: 'opportunities',
      index: 0,
      nth: 1,
      day: 0,
      hour: 6,
      minute: 30,
      status: 'pending',
      result: {
        summary:
          'Agree next steps and dates after their Thursday procurement decision.',
        brief:
          "The customer reviewed the CN¥280,000 Enterprise and implementation quotation; Sarah said they would decide at Thursday's meeting after the second-phase estimate arrives. On {{date:-1}} IT asked whether the database can run on their existing Dameng instance and invited an on-site visit next Wednesday afternoon. Update: phase one scope and acceptance criteria were agreed on {{date:-6}}, but procurement is now entering and our discount exception is still pending.",
        people: [
          {
            name: 'Sarah Collins',
            note: 'Head of IT and decision maker; values per-server licensing and raises items with Mr Liu.',
          },
          {
            name: 'James Porter',
            note: 'Technical manager and evaluator; asked about self-hosted setup and the Dameng question.',
          },
        ],
        company: null,
        questions: [
          "What did Thursday's meeting decide on the quotation?",
          'Can they run on their existing Dameng instance, and what version is it?',
          'What does Mr Liu need for the pilot at plant one?',
          'Will the discount exception be approved before we commit a price?',
        ],
        bring: [
          'Latest proposal with the one-month pilot plan and acceptance criteria',
          'Detailed server list for all three plants',
          'Second-phase estimate promised to Sarah',
          'Deployment guide for the self-hosted setup',
        ],
        risks: [
          'Discount exception still pending: promise nothing on price until approved.',
          'Second-phase estimate was promised and not sent yet: confirm it or give a date.',
          'Dameng support unknown: do not confirm without checking technical support.',
        ],
        agenda: [
          'Open with their Thursday meeting outcome',
          'Answer the Dameng database question',
          'Confirm the pilot plan and plant-one start date',
          'Agree the second-phase estimate timeline',
          'Fix the on-site visit and who attends',
        ],
      },
    },
    {
      record: 'opportunities',
      index: 1,
      nth: 0,
      day: 0,
      hour: 6,
      minute: 30,
      status: 'pending',
      result: {
        summary:
          'Agree the final contract terms, signing date and upgrade date.',
        brief:
          'Legal finished the contract with no comments and it went for stamping this week; the customer expects it back early this week and wants the upgrade that evening. Sophie sent the updated contract on {{date:-1}} (data migration and support for existing apps adjusted as their legal asked) and asked for confirmation before signing. Budget gets released if signing happens before the end of the month, and the 60-day payment terms are approved; the first invoice amount still has to be stated in the contract.',
        people: [
          {
            name: 'Jessica Lane',
            note: 'Head of IT, decision maker; budget depends on signing this month.',
          },
          {
            name: 'Michael Dunn',
            note: 'Technical manager, evaluator; will confirm the data backup with our engineer.',
          },
        ],
        company: null,
        questions: [
          'Has the stamped contract come back, and when will it be signed?',
          'Who signs on their side, and can signing happen before month end?',
          'Is the first invoice amount agreed so it can go in the contract?',
          'Who joins from their side, and is procurement in the call?',
        ],
        bring: [
          'Latest contract version with both legal changes',
          'First invoice amount and 60-day terms record',
          'Upgrade and data migration plan, no downtime after 10 pm',
        ],
        risks: [
          'Signing may slip past month end and lose the budget: agree a signing date now.',
          'First invoice wording not yet in the contract: settle the amount today.',
          'Stamping only due early this week: confirm it is back before promising an upgrade evening.',
        ],
        agenda: [
          'Confirm the updated contract is accepted',
          'Agree the signing date and who signs',
          'Fix the first invoice amount and payment terms',
          'Agree the upgrade evening and backup timing',
          'Confirm next steps and owners',
        ],
      },
    },
    {
      record: 'opportunities',
      index: 1,
      nth: 1,
      day: 0,
      hour: 6,
      minute: 30,
      status: 'pending',
      result: {
        summary:
          'Agree the SSO and upgrade plan and the dates that follow the contract.',
        brief:
          "Jessica says the contract has cleared legal and is queued for stamping, probably early next week; the team confirmed the upgrade needs no downtime, runs after 10 pm, and the data backup is confirmed with Michael the day before. Our last note said the updated contract went to Jessica on {{date:-1}} with legal's two wording changes, awaiting her confirmation. Still open: the signed scan, the first invoice amount in the contract, the first payment (already in approval), and the kickoff contacts. One contradiction to flag: Jessica wrote if we can sign before the end of the month, yet the contract only went out on {{date:-1}}.",
        people: [
          {
            name: 'Jessica Lane',
            note: 'Head of IT, decision maker; wants signing this month to fit the budget.',
          },
          {
            name: 'Michael Dunn',
            note: 'Technical manager, evaluator; owns the SSO and backup check.',
          },
        ],
        company: null,
        questions: [
          'When will the stamped contract come back?',
          'Which directory and SSO protocol does IT run?',
          'Who joins from IT and store operations for SSO and kickoff?',
          'Does the first invoice amount match the contract?',
        ],
        bring: [
          "Latest contract with legal's two changes",
          'Upgrade and SSO plan with the night-time window',
        ],
        risks: [
          'Stamping may slip past month-end budget: ask for a firm date',
          'Payment terms approval is done: state the first invoice amount in the contract',
          'Key contact on leave, technical lead covering: confirm names again',
        ],
        agenda: [
          'Confirm the stamping date and signature route',
          'Agree the SSO scope and the directory owner',
          'Agree the upgrade date and night window',
          'Fix the invoice amount and billing details',
          'Name the kickoff contacts and next check-in',
        ],
      },
    },
  ],
};
