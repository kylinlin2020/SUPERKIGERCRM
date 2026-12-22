import type { DemoMore } from './types.js';

// The dataset's second round in English (demo.ts appends it after the
// first): sixteen more real companies, their people, notes and deals, and
// twenty-two more leads, in the order demo.ts lays them out; then the
// WhatsApp conversations with them, in the order of the schedule's last
// ones (demo-whatsapp.ts).
export const enMore: DemoMore = {
  companies: [
    {
      name: 'Inovance Technology',
      domain: 'inovance',
      website: 'https://www.inovance.com',
      description:
        'Inovance Technology is a Shenzhen-based industrial automation company whose products include drives, servo systems, PLCs and electric drive systems for new energy vehicles.\n\nWe work with its supply chain management department. It has several hundred component suppliers, and incoming inspection issues and corrective action reports go back and forth by email and spreadsheet, so issues close slowly and supplier quality is hard to compare.\n\nThe department wants a supplier quality collaboration platform: suppliers receive quality issues and submit 8D reports in a portal, quality engineers review them online, and each supplier gets a quarterly quality score. The department bought Standard from us earlier for an R&D project register and is pleased with it; this new project comes from the same team.',
      address:
        "Bao'an District, Shenzhen\nInovance Technology, supply chain management",
    },
    {
      name: 'WuXi AppTec',
      domain: 'wuxiapptec',
      website: 'https://www.wuxiapptec.com',
      description:
        'WuXi AppTec is a Shanghai-based provider of research and manufacturing services to pharmaceutical and biotech companies worldwide.\n\nWe work with one of its laboratory operations teams. The lab’s instruments, calibration plans and consumable stock are spread across several spreadsheets, calibration reminders are manual, and consumables often run out unexpectedly.\n\nThe team wants one platform for the equipment register, calibration and maintenance plans, consumable requests and low-stock alerts, with a complete record of every change for audits. The deal is in technical validation, with the customer’s IT and quality departments both evaluating.',
      address: 'Pudong New Area, Shanghai\nWuXi AppTec, laboratory operations',
    },
    {
      name: 'Robam Appliances',
      domain: 'robam',
      website: 'https://www.robam.com',
      description:
        "Robam Appliances is a Hangzhou-based kitchen appliance brand making range hoods, gas hobs and combination steam ovens.\n\nIts customer service department handles installation and after-sales orders nationwide. Its work order system was custom-built years ago, every new field needs the original vendor, and service partners' fees are reconciled by hand at month end.\n\nThe department wants an after-sales work order system it can maintain itself, with dispatch, visits, spare parts requests and partner settlement all online. Earlier they evaluated a small in-store sales training project with us, which stopped when its budget was not approved; the work order system has its own approved project.",
      address: 'Linping District, Hangzhou\nRobam Appliances, customer service',
    },
    {
      name: 'Gold Mantis',
      domain: 'goldmantis',
      website: 'https://www.goldmantis.com',
      description:
        'Gold Mantis is a Suzhou-based building decoration company working on public buildings, hotels and housing.\n\nIts bidding centre recently went live with our bid library, which keeps qualifications, references and bid templates in one place, and is pleased with it.\n\nNow the project management department wants site progress, materials and change orders on one platform too, with project managers reporting from their phones and management seeing overall progress. The need is at an early stage, and the customer wants to see a few construction case studies first.',
      address: 'Suzhou Industrial Park\nGold Mantis, project management',
    },
    {
      name: 'Nanjing Pharmaceutical',
      domain: 'njyy',
      website: 'https://www.njyy.com',
      description:
        "Nanjing Pharmaceutical is a Nanjing-based pharmaceutical distributor, working in wholesale, retail pharmacy chains and pharmaceutical logistics.\n\nA few months ago its quality management department built a store quality check app on our Standard edition: pharmacies check themselves every month and regional quality officers spot-check them, and it runs smoothly.\n\nNow they want the temperature and humidity checks in cold-chain warehouses and the handover records in transport managed in one place too, with every cold-chain batch traceable to the people who handled it and its temperature record, for the regulator's inspections. The proposal and price are agreed, and the contract is going through both sides' signing.",
      address:
        'Gulou District, Nanjing\nNanjing Pharmaceutical, quality management',
    },
    {
      name: 'Bank of Chengdu',
      domain: 'bocd',
      website: 'https://www.bocd.com.cn',
      description:
        "Bank of Chengdu is a city commercial bank headquartered in Chengdu, with most of its branches in Sichuan and branches in Chongqing, Xi'an and other cities.\n\nIts operations management department bought our branch inspection app earlier, for checking branches' security and service standards.\n\nThis year the department proposed a branch operations platform bringing together inspections, equipment repairs, operational error logging and their follow-up, signing in through the bank's own identity system. The project went to tender and the technical scoring is done, but a budget adjustment moved the purchase to next year and the project is paused.",
      address:
        'Jinjiang District, Chengdu\nBank of Chengdu, operations management',
    },
    {
      name: 'Vipshop',
      domain: 'vip',
      website: 'https://www.vip.com',
      description:
        'Vipshop is a Guangzhou-based online discount retailer for brands.\n\nIts merchant operations team onboards new brand suppliers: checking their documents, signing contracts and preparing the first products for sale, all driven today by email and shared spreadsheets with little visibility.\n\nThe team wants a supplier onboarding portal where suppliers upload their documents and follow the review themselves, while the team splits the steps between its members. Earlier the customer service department evaluated our quality dashboard and did not go ahead on price; this time a different team got in touch.',
      address: 'Haizhu District, Guangzhou\nVipshop, merchant operations',
    },
    {
      name: 'Li Auto',
      domain: 'lixiang',
      website: 'https://www.lixiang.com',
      description:
        "Li Auto is a Beijing-based new energy vehicle maker.\n\nIts after-sales department runs the service centres nationwide. Their repair orders, parts transfers and technical support requests sit in several systems, so headquarters struggles to see how each centre is doing.\n\nThe department wants one platform for service centre work orders: centres raise repair and technical support requests, experts at headquarters answer them online, parts transfers go through approval, and management sees each centre's response times. The proposal is in, and the customer is reviewing it internally. Earlier they evaluated a test-drive booking app and chose another vendor.",
      address: 'Shunyi District, Beijing\nLi Auto, after-sales',
    },
    {
      name: 'Hikvision',
      domain: 'hikvision',
      website: 'https://www.hikvision.com',
      description:
        "Hikvision is a Hangzhou-based maker of IoT and video products.\n\nIts IT department built an internal IT service desk on our Professional edition earlier: staff report faults, request accounts and borrow equipment online, and it runs smoothly.\n\nNow the channel management department wants distributors' project registrations on the same platform: distributors register projects in a portal and regional managers approve them, so two partners do not chase the same project. The IT department recommended us, and the deal is in technical validation.",
      address: 'Binjiang District, Hangzhou\nHikvision, channel management',
    },
    {
      name: 'Mindray',
      domain: 'mindray',
      website: 'https://www.mindray.com',
      description:
        'Mindray is a Shenzhen-based medical device company working in patient monitoring and life support, in-vitro diagnostics and medical imaging.\n\nIts domestic service department installs and maintains equipment at hospitals. Installation and maintenance orders, engineer rosters and spare parts are kept in several spreadsheets and an old system, and service reports are put together by hand.\n\nThe department wants one platform for installation and maintenance orders: engineers take jobs and upload service reports on their phones, spare parts go through approval, and service records add up by hospital and device. Its training team had us build a training registration plugin before. Both sides are now discussing the price and how it is deployed.',
      address: 'Nanshan District, Shenzhen\nMindray, domestic service',
    },
    {
      name: 'China Pacific Insurance (CPIC)',
      domain: 'cpic',
      website: 'https://www.cpic.com.cn',
      description:
        'China Pacific Insurance (CPIC) is a Shanghai-based insurance group working in life and property insurance and asset management.\n\nWe work with the operations department of one provincial branch. The branch has several sub-branches, and its routine operations checks, expense filings and internal notices are kept in different places; it wants them on one operations platform.\n\nThe project is expected to go to tender, and the customer has high requirements for on-premises deployment, permissions and audit. Earlier they evaluated a claims document collection app, which overlapped with the group’s claims system and did not go ahead.',
      address: 'Huangpu District, Shanghai\nCPIC, branch operations',
    },
    {
      name: 'Tongcheng Travel',
      domain: 'ly',
      website: 'https://www.ly.com',
      description:
        'Tongcheng Travel is a Suzhou-based online travel platform.\n\nTwo months ago its procurement department went live with our supplier contract register: contract expiries, renewals and payment dates are reminded automatically, and the department is pleased with it.\n\nNow they want purchase requests and their approvals on the same platform, joined up with the contract register. The customer has just raised it and is still writing down the approval rules.',
      address: 'Suzhou Industrial Park\nTongcheng Travel, procurement',
    },
    {
      name: 'CVTE',
      domain: 'cvte',
      website: 'https://www.cvte.com',
      description:
        'CVTE is a Guangzhou-based maker of display and interactive products, with brands of education and meeting room displays.\n\nIts after-sales department manages service partners nationwide. Partner details, dispatch and service fee settlement are totalled in spreadsheets, which gets harder as the network grows.\n\nThe department wants one platform for its service partners: their details, dispatch, service ratings and fee settlement all online. The proposal is in, and the customer is comparing two vendors.',
      address: 'Huangpu District, Guangzhou\nCVTE, after-sales',
    },
    {
      name: 'BOE Technology',
      domain: 'boe',
      website: 'https://www.boe.com',
      description:
        "BOE Technology is a Beijing-based maker of display devices and IoT products, with production bases in several cities.\n\nOne of its R&D centres recently went live with our lab sample management: sample requests, transfers and test results can all be traced.\n\nNow the equipment department at a production base wants equipment checks on the same platform: check plans issued automatically, issues turned into repair orders, and equipment status by line. The deal is at proof of concept, and the customer wants two lines' data running in the test environment.",
      address:
        'Chaoyang District, Beijing\nBOE Technology, production base equipment department',
    },
    {
      name: 'Jinling Hotel',
      domain: 'jinlinghotel',
      website: 'https://www.jinlinghotel.com',
      description:
        'Jinling Hotel is a Nanjing-based hotel company that runs hotels and manages hotels for others.\n\nIts engineering department bought our room maintenance app last year: the front desk and housekeeping report faults and engineering dispatches the repairs, and it has run smoothly ever since.\n\nThe renewal is now due, and the customer wants to extend the app to equipment checks in public areas at the same time; the renewal contract is going through approval.',
      address: 'Gulou District, Nanjing\nJinling Hotel, engineering',
    },
    {
      name: 'Kelun Pharmaceutical',
      domain: 'kelun',
      website: 'https://www.kelun.com',
      description:
        'Kelun Pharmaceutical is a Chengdu-based drug maker whose products include large-volume injections, antibiotics and innovative drugs.\n\nIts quality department manages GMP documents and staff training. Drafting, approving and issuing documents and the training records sit in several systems, and preparing for an inspection takes a long time.\n\nThe department wants one platform for GMP documents and training: documents go through approval, and once effective they push training out automatically, with every training and exam record traceable by person. Earlier they evaluated an equipment calibration reminder app, which did not go ahead because the timing was wrong. The customer has just got in touch.',
      address:
        'Xindu District, Chengdu\nKelun Pharmaceutical, quality department',
    },
  ],
  people: [
    [
      { name: 'Eliza Turner', mailbox: 'eliza.turner' },
      { name: 'Callum Brooks', mailbox: 'callum.brooks' },
    ],
    [
      { name: 'Harriet Bennett', mailbox: 'harriet.bennett' },
      { name: 'Lucas Hayes', mailbox: 'lucas.hayes' },
    ],
    [
      { name: 'Claire Watson', mailbox: 'claire.watson' },
      { name: 'Owen Parker', mailbox: 'owen.parker' },
    ],
    [
      { name: 'Abigail Hart', mailbox: 'abigail.hart' },
      { name: 'Henry Cole', mailbox: 'henry.cole' },
    ],
    [
      { name: 'Victoria Hale', mailbox: 'victoria.hale' },
      { name: 'Samuel Knight', mailbox: 'samuel.knight' },
    ],
    [
      { name: 'Lucy Ellis', mailbox: 'lucy.ellis' },
      { name: 'George Barnes', mailbox: 'george.barnes' },
    ],
    [
      { name: 'Zoe Russell', mailbox: 'zoe.russell' },
      { name: 'Jack Hudson', mailbox: 'jack.hudson' },
    ],
    [
      { name: 'Ella Spencer', mailbox: 'ella.spencer' },
      { name: 'Leo Walker', mailbox: 'leo.walker' },
    ],
    [
      { name: 'Ruby Fleming', mailbox: 'ruby.fleming' },
      { name: 'Isaac Harper', mailbox: 'isaac.harper' },
    ],
    [
      { name: 'Alice Lawson', mailbox: 'alice.lawson' },
      { name: 'Oscar Doyle', mailbox: 'oscar.doyle' },
    ],
    [
      { name: 'Ivy Murray', mailbox: 'ivy.murray' },
      { name: 'Harry Pearson', mailbox: 'harry.pearson' },
    ],
    [
      { name: 'Mia Bishop', mailbox: 'mia.bishop' },
      { name: 'Noah Chapman', mailbox: 'noah.chapman' },
    ],
    [
      { name: 'Lily Ford', mailbox: 'lily.ford' },
      { name: 'Jacob Gibson', mailbox: 'jacob.gibson' },
    ],
    [
      { name: 'Freya Holland', mailbox: 'freya.holland' },
      { name: 'Simon Jenkins', mailbox: 'simon.jenkins' },
    ],
    [
      { name: 'Rose Kemp', mailbox: 'rose.kemp' },
      { name: 'Peter Lambert', mailbox: 'peter.lambert' },
    ],
    [
      { name: 'Holly Marsh', mailbox: 'holly.marsh' },
      { name: 'Victor Norris', mailbox: 'victor.norris' },
    ],
  ],
  companyNotes: [
    [
      {
        heading: 'Requirements interview',
        body: 'Went through how incoming quality issues are handled with Eliza Turner of supply chain management: a quality engineer opens the issue, the supplier submits an 8D report, and the engineer reviews and closes it. An issue takes three weeks on average to close, most of it spent on emails back and forth.\n\nThe customer wants suppliers to reply and upload attachments in the portal directly, and a quality score for each supplier every quarter. Next: the proposal and quotation.',
        reply:
          'Find out first how many supplier accounts the portal needs; it decides how it is licensed.',
      },
    ],
    [
      {
        heading: 'Technical session',
        body: 'Held a technical session with the lab operations team, IT and quality. Quality cares most about the audit trail: every change to an equipment or consumable record must be kept and exportable for auditors.\n\nIT asked about deployment and sign-in, and wants staff to sign in through their existing identity system. We agreed to open the validation environment next week, with Lucas Hayes running the technical validation.',
      },
    ],
    [
      {
        heading: 'Price discussion',
        body: "Claire Watson says the proposal passed the department's review and is now held up on price: procurement wants the total lower, with the first year's support included.\n\nI explained what support covers, and offered to include the first year's support with a two-year term. The customer will discuss it with procurement again.",
        reply:
          'A two-year term is fine; keep the discount within 10%, or it needs an exception.',
      },
    ],
    [
      {
        heading: 'First conversation',
        body: 'Abigail Hart of the bidding centre introduced Henry Cole of project management. He wants site weekly reports, material deliveries and change orders online, filled in by project managers on their phones, with management seeing overall progress.\n\nThe customer wants to see a few construction case studies before deciding on a formal selection.',
      },
    ],
    [
      {
        heading: 'Contract review',
        body: "Victoria Hale confirmed the proposal and price for the cold-chain inspection and traceability platform, and the contract is going through both sides' signing. The customer wants the contract to state how long temperature and humidity data is kept and in what format it is exported; legal confirmed both can go in an annex.\n\nImplementation is planned to start within two weeks of signing.",
        reply:
          "Check the schedule with the delivery team early; we're short of people before month end.",
      },
    ],
    [
      {
        heading: 'Tender postponed',
        body: "Lucy Ellis let us know that the branch operations platform's purchase has moved to next year because of a budget adjustment; the technical scores stand.\n\nShe asked us to keep supporting the existing branch inspection app meanwhile, and to get in touch when the tender restarts next year.",
        reply:
          'Keep in touch once a month, and follow up as soon as next year’s budget is out.',
      },
    ],
    [
      {
        heading: 'First contact',
        body: "Zoe Russell of Vipshop's merchant operations team got in touch and walked us through how new brand suppliers are onboarded and where it hurts. They want suppliers to upload their own documents and follow the review.\n\nBooked an online demo for next week.",
      },
    ],
    [
      {
        heading: 'Proposal review',
        body: 'Presented the service centre work order proposal to Ella Spencer, head of after-sales, and Leo Walker, their technical lead, focusing on how centres raise technical support requests and experts at headquarters answer them.\n\nLeo asked many integration questions, especially about syncing work orders with their existing DMS. The customer will finish its internal review within two weeks.',
        reply:
          'Ask the implementation team for an interface note and send it to the customer before the review.',
      },
    ],
    [
      {
        heading: 'Validation starts',
        body: "The IT department recommended Ruby Fleming of channel management to evaluate the project registration system. We opened a validation space in the IT service desk's environment, and Isaac Harper is running the technical validation.\n\nThe customer wants three scenarios working within two weeks: distributor registration, regional approval and the check for duplicate registrations.",
      },
    ],
    [
      {
        heading: 'Deployment discussion',
        body: "Alice Lawson and Oscar Doyle want the installation and maintenance platform in the company's own data centre, with engineers using it on their phones from outside.\n\nWe proposed on-premises deployment with external access, which the customer liked. On price the customer wants a little more off, which we are discussing.",
      },
    ],
    [
      {
        heading: 'Getting to know the need',
        body: "First formal conversation with Ivy Murray of the branch's operations department. She walked us through the branch's structure and how operations checks work; the tender is expected in the first half of next year.\n\nThe customer has high requirements for permission separation and audit logs, and wants a security briefing from us.",
      },
    ],
    [
      {
        heading: 'Go-live follow-up',
        body: 'Followed up with Mia Bishop a month after the supplier contract register went live. Procurement says the expiry reminders are very useful and have already got several renewals handled early.\n\nThe customer wants purchase requests and approvals in too, joined up with the register. I booked a session with Noah Chapman next week to write down the approval rules.',
      },
    ],
    [
      {
        heading: 'Proposal sent',
        body: "Lily Ford has the service partner proposal, and the customer is comparing two vendors. She cares most about statements generated automatically for partners' settlements, and whether partners can keep their own details up to date.\n\nWe can do both, and the proposal now says so.",
      },
    ],
    [
      {
        heading: 'Proof of concept',
        body: "Freya Holland of the equipment department confirmed the scope: two lines' check plans, issue work orders and an equipment status dashboard. Simon Jenkins is preparing the test data.\n\nColleagues at the R&D centre using lab sample management also recommended us, so the customer is reassured about the platform's stability.",
        reply:
          'Have the customer confirm the acceptance criteria in writing, so the scope does not keep moving.',
      },
    ],
    [
      {
        heading: 'Renewal',
        body: 'Rose Kemp confirmed a one-year renewal of the maintenance app, and wants equipment checks in public areas added. The renewal keeps last year’s price, and the checks are quoted separately.\n\nThe contract is going through the hotel’s approval.',
      },
    ],
    [
      {
        heading: 'First contact',
        body: "Holly Marsh of Kelun Pharmaceutical's quality department left her details after our online session. She described how GMP documents and training are managed today, and wants to see our pharmaceutical case studies first.\n\nBooked a call next week to go into detail.",
      },
    ],
  ],
  deals: [
    'Supplier quality collaboration platform (Professional + implementation)',
    'R&D project register (Standard)',
    'Lab equipment and consumables (Enterprise)',
    'After-sales work order system (Professional)',
    'In-store sales training app',
    'Construction project collaboration (Professional + implementation)',
    'Cold-chain inspection and traceability (Enterprise)',
    'Store quality check app (Standard)',
    'Branch operations platform (Enterprise)',
    'Supplier onboarding portal',
    'Service centre work order platform (Enterprise + implementation)',
    'Test-drive booking app',
    'Channel project registration (Professional)',
    'Internal IT service desk (Professional)',
    'Installation and maintenance platform (Enterprise)',
    'Branch operations collaboration (Enterprise)',
    'Claims document collection app',
    'Supplier contract register (Professional)',
    'Contract register extension: purchase approvals',
    'Service partner management (Professional + implementation)',
    'Equipment check platform (Enterprise)',
    'Lab sample management (Professional)',
    'Room maintenance app (Standard)',
    'Maintenance app annual renewal',
    'GMP document and training platform',
    'Equipment calibration reminder app',
    'Branch inspection app (Standard)',
    'Customer service quality dashboard',
    'Bid library (Standard)',
    'Training registration plugin development',
  ],
  leads: [
    {
      name: 'Amelia Clarke',
      mailbox: 'amelia.clarke',
      company: 'Li-Ning',
      message:
        'Website enquiry:\n\nHello, I work in one of Li-Ning’s regional retail operations teams, looking after store displays and routine checks. Display checks are photos posted in group chats today, and it is hard to follow what gets fixed.\n\nCould your platform handle store checks and follow-up? Our region has about 60 stores. A demo would be great.',
      companyDescription:
        'Li-Ning is a Beijing-based sportswear brand with stores across China.\n\nAmelia Clarke works in a regional retail operations team, looking after displays and checks at about 60 stores, and wants the checks and their follow-up online.',
      address:
        'Tongzhou District, Beijing\nLi-Ning, regional retail operations',
    },
    {
      name: 'Benjamin Lowe',
      mailbox: 'benjamin.lowe',
      company: 'NIO',
      message:
        'Trade show visitor: the operations lead of one of NIO’s city delivery centres, interested in delivery bookings and internal work orders.\n\nThe centre handles many delivery appointments a day, and getting cars ready, the pre-delivery inspection and talking to customers involve several roles; he wants them in one system. Left his card; no first call yet.',
      companyDescription:
        'NIO is a Shanghai-based new energy vehicle maker.\n\nBenjamin Lowe runs operations at a city delivery centre and asked at the trade show about delivery bookings and internal work orders.',
      address: 'Jiading District, Shanghai\nNIO, city delivery centre',
    },
    {
      name: 'Charlotte Young',
      mailbox: 'charlotte.young',
      company: 'HEYTEA',
      message:
        'We called her back after she downloaded the white paper on digital store operations.\n\nShe works in HEYTEA’s store operations support team. Store equipment repairs and supplier visits are arranged by phone and group chat today, and she wants to see whether a repair and supplier work order system would help. She is happy to talk on WhatsApp first.',
      companyDescription:
        'HEYTEA is a Shenzhen-based tea drinks brand with stores in many cities in China and abroad.\n\nCharlotte Young works in store operations support, arranging store equipment repairs and supplier visits.',
      address: 'Nanshan District, Shenzhen\nHEYTEA, store operations support',
    },
    {
      name: 'Dylan Moore',
      mailbox: 'dylan.moore',
      company: 'DJI',
      message:
        'Hello, I work in DJI’s administration team, looking after fixed assets and lending office equipment. I found your product through a search and would like to know the prices and about on-premises deployment.\n\nWe have no budget this year and plan a project next year, so this is to get informed.',
      companyDescription:
        'DJI is a Shenzhen-based maker of drones and imaging equipment.\n\nDylan Moore looks after fixed assets and equipment lending in the administration team, plans a project next year, and is getting informed for now.',
      address: 'Nanshan District, Shenzhen\nDJI, administration',
    },
    {
      name: 'Eleanor Webb',
      mailbox: 'eleanor.webb',
      company: 'BGI Genomics',
      message:
        'Website enquiry:\n\nWe are an operations group in one of BGI Genomics’ laboratories. Sample receipt, transfers and handovers are recorded in spreadsheets, and we would like to know whether your platform can keep a sample register with traceable handovers. Please send me some material.',
      companyDescription:
        'BGI Genomics is a Shenzhen-based genetic testing company.\n\nEleanor Webb works in a laboratory operations group and wants one system for sample receipt, transfers and handovers.',
      address:
        'Yantian District, Shenzhen\nBGI Genomics, laboratory operations',
    },
    {
      name: 'Felix Stone',
      mailbox: 'felix.stone',
      company: 'Geely Auto',
      message:
        'Outbound call: reached the project management office of one of Geely Auto’s research institutes.\n\nTest vehicles and test tasks are scheduled in spreadsheets, and vehicle clashes and late tasks are sorted out by hand. He is interested in scheduling with clash checks and agreed to a demo.',
      companyDescription:
        'Geely Auto is a Hangzhou-based car maker.\n\nFelix Stone works in a research institute’s project management office, scheduling test vehicles and tasks, and wants less manual coordination.',
      address:
        'Binjiang District, Hangzhou\nGeely Auto, research institute PMO',
    },
    {
      name: 'Georgia Reid',
      mailbox: 'georgia.reid',
      company: 'Nongfu Spring',
      message:
        'Partner referral: a Nongfu Spring sales region wants its distributor visit records and display checks online.\n\nThe partner says she has time this month and asked us to contact her directly; no first call yet.',
      companyDescription:
        'Nongfu Spring is a Hangzhou-based bottled water and drinks company.\n\nGeorgia Reid works in a sales region that wants distributor visits and display checks recorded online; referred by a partner.',
      address: 'Xihu District, Hangzhou\nNongfu Spring, sales region',
    },
    {
      name: 'Harrison Cook',
      mailbox: 'harrison.cook',
      company: 'Hengtong Optic-Electric',
      message:
        'Hello, I lead the overseas project delivery team at Hengtong Optic-Electric, referred by one of your customers.\n\nOur team is about 20 people, and the project register, delivery progress and monthly reports are all in spreadsheets. The budget is small, so I would like to know whether Standard is enough and how it is priced.',
      companyDescription:
        'Hengtong Optic-Electric is a Suzhou-based maker of optical fibre and power cables.\n\nHarrison Cook leads an overseas project delivery team of about 20 that wants one system for its project register, delivery progress and reports, on a limited budget.',
      address:
        'Wujiang District, Suzhou\nHengtong Optic-Electric, overseas project delivery',
    },
    {
      name: 'Isabella Grey',
      mailbox: 'isabella.grey',
      company: 'DSBJ',
      message:
        'Trade show visitor: DSBJ’s quality department, interested in incoming inspection and handling non-conforming parts.\n\nShe said this year’s budget is spent, so they will try the community edition first and consider a purchase next year.',
      companyDescription:
        'DSBJ (Dongshan Precision) is a Suzhou-based precision manufacturer of circuit boards and components.\n\nIsabella Grey works in the quality department, focusing on incoming inspection and non-conforming parts; she is trying the community edition and plans a purchase next year.',
      address: 'Wuzhong District, Suzhou\nDSBJ, quality department',
    },
    {
      name: 'Jordan Fox',
      mailbox: 'jordan.fox',
      company: 'Tuniu',
      message:
        'Website enquiry:\n\nHello, we are Tuniu’s corporate travel team and can book flights and hotels for your staff’s business trips. We would like to work with your administration department.',
      companyDescription:
        'Tuniu is a Nanjing-based online travel platform.\n\nThis enquiry is Tuniu’s corporate travel team promoting its own service, not a need for our product.',
      address: 'Xuanwu District, Nanjing\nTuniu, corporate travel',
    },
    {
      name: 'Katie Lloyd',
      mailbox: 'katie.lloyd',
      company: 'Simcere Pharmaceutical',
      message:
        'Website enquiry after a search:\n\nI work in clinical operations at Simcere Pharmaceutical. Project meeting minutes, supplier contracts and payment milestones are in several places, and we want one register. Could you tell me about your approach?',
      companyDescription:
        'Simcere Pharmaceutical is a Nanjing-based innovative drug company.\n\nKatie Lloyd works in clinical operations and wants project meetings, supplier contracts and payment milestones managed together.',
      address:
        'Xuanwu District, Nanjing\nSimcere Pharmaceutical, clinical operations',
    },
    {
      name: 'Liam Carter',
      mailbox: 'liam.carter',
      company: 'Sichuan Airlines',
      message:
        'Online session sign-up: Sichuan Airlines’ maintenance engineering department, interested in lending and calibrating tools.\n\nHe left his details on the form, noting “tool lending and calibration due reminders”.',
      companyDescription:
        'Sichuan Airlines is an airline based in Chengdu.\n\nLiam Carter works in maintenance engineering and is interested in tool lending and reminders when calibration is due.',
      address:
        'Shuangliu District, Chengdu\nSichuan Airlines, maintenance engineering',
    },
    {
      name: 'Madeline Scott',
      mailbox: 'madeline.scott',
      company: 'Huaxi Securities',
      message:
        'Outbound call: reached the operations lead of a Huaxi Securities branch.\n\nClient event sign-ups and compliance records are kept in spreadsheets. She is interested but has no budget this year and will evaluate next year; she agreed to receive material and prices first.',
      companyDescription:
        'Huaxi Securities is a Chengdu-based securities firm.\n\nMadeline Scott leads operations at a branch, interested in client event sign-ups and compliance records, and plans to evaluate next year.',
      address: 'High-tech Zone, Chengdu\nHuaxi Securities, branch',
    },
    {
      name: 'Mason Hill',
      mailbox: 'mason.hill',
      company: 'XPeng',
      message:
        'Trade show visitor: XPeng’s after-sales training department, interested in technician training sign-ups, exams and certificates.\n\nA good conversation on the stand; he would like a demo soon.',
      companyDescription:
        'XPeng is a Guangzhou-based new energy vehicle maker.\n\nMason Hill works in after-sales training and wants technician training sign-ups, exams and certificates managed together.',
      address: 'Tianhe District, Guangzhou\nXPeng, after-sales training',
    },
    {
      name: 'Nora Evans',
      mailbox: 'nora.evans',
      company: 'Kingfa',
      message:
        'Website enquiry after a search:\n\nWe are Kingfa’s R&D centre. Customer sample requests, preparation and shipping are approved by email today, and we would like to know whether this can become an online process.',
      companyDescription:
        'Kingfa is a Guangzhou-based maker of chemical new materials.\n\nNora Evans works in the R&D centre and wants customer sample requests, preparation and shipping as an online process.',
      address: 'Huangpu District, Guangzhou\nKingfa, R&D centre',
    },
    {
      name: 'Patrick Dale',
      mailbox: 'patrick.dale',
      company: 'Baiyunshan',
      message:
        'Referred by our partner Digital China: a Baiyunshan sales region wants academic event filings and expense approvals on one platform.\n\nHe is happy to discuss the need on WhatsApp first.',
      companyDescription:
        'Baiyunshan is a Guangzhou-based pharmaceutical company with several traditional Chinese medicine and health brands.\n\nPatrick Dale works in a sales region that wants academic event filings and expense approvals on one platform; referred by a partner.',
      address: 'Baiyun District, Guangzhou\nBaiyunshan, sales region',
    },
    {
      name: 'Rebecca Rowe',
      mailbox: 'rebecca.rowe',
      company: 'United Imaging',
      message:
        'Downloaded the white paper on digital service management; the form says: overseas service team, interested in installation orders and engineer dispatch.\n\nNote: the overseas service system is to be upgraded next year; getting informed first.',
      companyDescription:
        'United Imaging is a Shanghai-based maker of medical imaging equipment.\n\nRebecca Rowe works in the overseas service team, interested in installation orders and engineer dispatch, with a system upgrade planned next year.',
      address: 'Jiading District, Shanghai\nUnited Imaging, overseas service',
    },
    {
      name: 'Sean Booth',
      mailbox: 'sean.booth',
      company: 'YTO Express',
      message:
        'Outbound call: reached the administration lead of a YTO Express sorting centre.\n\nHe said such systems are bought centrally by headquarters, the sorting centre makes no choice of its own, and there is no need.',
      companyDescription:
        'YTO Express is a Shanghai-based express delivery company.\n\nSean Booth leads administration at a sorting centre; systems are bought centrally by headquarters, and the centre has no need of its own.',
      address: 'Qingpu District, Shanghai\nYTO Express, sorting centre',
    },
    {
      name: 'Tessa Wood',
      mailbox: 'tessa.wood',
      company: 'Focus Media',
      message:
        'Website enquiry:\n\nHello, I work in sales operations at one of Focus Media’s regional companies. Media inventory scheduling and client contracts are kept in two separate spreadsheets, and we would like one system for both.',
      companyDescription:
        'Focus Media is a Shanghai-based building media company.\n\nTessa Wood works in sales operations at a regional company and wants media scheduling and client contracts in one system.',
      address:
        'Changning District, Shanghai\nFocus Media, regional sales operations',
    },
    {
      name: 'Toby Hunt',
      mailbox: 'toby.hunt',
      company: 'Lianjia',
      message:
        'Employee referral: the administration supervisor of a Lianjia city branch wants store supply requests and office repairs online.\n\nOur colleague says he has seen our introduction and is waiting for us to call.',
      companyDescription:
        'Lianjia is a Beijing-based real estate brokerage brand.\n\nToby Hunt supervises administration at a city branch and wants store supply requests and office repairs online; referred by a colleague.',
      address: 'Haidian District, Beijing\nLianjia, city branch administration',
    },
    {
      name: 'Violet Field',
      mailbox: 'violet.field',
      company: 'TAL Education',
      message:
        'Message after our online session:\n\nI work in teaching operations for one of TAL Education’s business lines. Course scheduling and teachers’ hours are totalled in spreadsheets, and checking hours every month takes a long time. I would like a demo to see whether it can be done automatically.',
      companyDescription:
        'TAL Education is a Beijing-based education technology company.\n\nViolet Field works in teaching operations for a business line and wants course scheduling and teachers’ hours totalled automatically.',
      address: 'Haidian District, Beijing\nTAL Education, teaching operations',
    },
    {
      name: 'William Page',
      mailbox: 'william.page',
      company: 'Songcheng Performance',
      message:
        'Website enquiry:\n\nWe are the engineering department of one of Songcheng Performance’s parks and want the maintenance records of our show equipment in a system. We have downloaded the community edition to try and will ask if we have questions.',
      companyDescription:
        'Songcheng Performance is a Hangzhou-based cultural performance company running several theme parks and shows.\n\nWilliam Page works in a park’s engineering department, interested in maintenance records for show equipment, and is trying the community edition.',
      address:
        'Xihu District, Hangzhou\nSongcheng Performance, park engineering',
    },
  ],
  invalidLeadTasks: [
    {
      name: 'Reply to the website enquiry',
      result:
        'Replied to Jordan Fox that our business travel is arranged centrally and we have no need for a partnership.\n\nThis is their own promotion, not a purchase; the lead is marked invalid.',
    },
    {
      name: 'Call to find out the need',
      result:
        'Spoke to Sean Booth by phone: such systems are bought centrally by headquarters, and the sorting centre makes no choice of its own.\n\nThere is nothing to follow up; the lead is marked invalid.',
    },
  ],
  whatsapp: [
    // Nanjing Pharmaceutical's decision maker, about the contract.
    {
      messages: [
        'Our legal team has read the contract. The annex keeps temperature and humidity data for five years; we would like seven.',
        'Hi Victoria, seven years is fine. I will have the annex updated and send it to you.',
        'Thanks. Also, we need two signed originals by post.',
        'Noted. We will courier the originals once they are signed and stamped, and send you the tracking number.',
        'The revised annex is in your inbox.',
        'The originals went out today; the SF Express tracking number is in your inbox.',
      ],
    },
    // Li Auto's technical lead, about the proposal.
    {
      messages: [
        'I read the proposal. Is the work order sync real-time or scheduled?',
        'Hi Leo, both are possible: real-time if your DMS has callbacks, otherwise we pull every five minutes.',
        'Our DMS has callbacks, so real-time. Could you send the interface documentation?',
        'The interface note is in your inbox, with the field mapping table.',
        'Got it. Our engineers will go through it before the review.',
        'Great. Ask me anything, or we can set up a meeting with our implementation team.',
      ],
    },
    // Mindray's decision maker, about the price.
    {
      messages: [
        'Hi Alice, the deployment is now on-premises with external access as you asked, and the quotation is updated.',
        'Thanks. Procurement would still like a little more off the price.',
        "Understood. With a two-year term we can include the first year's support; I'll send you both options side by side.",
        'The comparison is in your inbox, for you and procurement to see which suits you better.',
      ],
    },
    // Robam's decision maker, about the price.
    {
      messages: [
        "Hi Claire, the two-year option and the first year's support are written up and in your inbox.",
        'Thanks, I will go through them with procurement this week.',
        'Procurement asks how many on-site visits the support includes.',
        'The first year includes two on-site check-ups, with remote support the rest of the time and a four-hour response on working days.',
      ],
    },
    // BOE's technical lead, about the proof of concept.
    {
      messages: [
        "The two lines' check plan data is ready and in your inbox.",
        'Hi Simon, got it. We will import it into the test environment today; shall we look at it together tomorrow morning?',
        'Yes, ten o’clock tomorrow.',
        'The import is done; the link and account are in your inbox. See you at ten.',
      ],
    },
    // The HEYTEA lead, at work.
    {
      messages: [
        "Hi, this is Charlotte Young from HEYTEA's store operations support; I left my number earlier.",
        'Hi Charlotte, thanks for getting in touch! How do store repairs work today?',
        'Stores phone us or post in a group chat, we call the supplier out, and it is hard to follow whether the repair was done.',
        "That's a good fit for repair work orders: stores report by scanning a code, and suppliers take the job and record the result in a portal. I'll send you a proposal and a case study.",
      ],
    },
    // The Baiyunshan lead, referred by the partner.
    {
      messages: [
        'Hello, a colleague at Digital China suggested I contact you about a system for academic event filings.',
        'Hi Patrick, thanks for getting in touch! How do event filings and expense approvals work today?',
        'Event filings are in spreadsheets, expense approvals on paper, and totalling them at month end is painful.',
        'I see. Both can be one process: once an event is approved, the expense request starts from it, and month end totals itself. Shall we book an online demo next week?',
      ],
    },
  ],
};
