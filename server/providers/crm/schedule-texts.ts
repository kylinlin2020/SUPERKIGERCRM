// The CRM's daily checks as the scheduled tasks page shows them: the
// target's label and description, and the schedule's title and
// description (CrmProvider). The scheduler stores one title and one
// description for each, which every visitor reads whatever the interface
// language, so they are kept in English rather than in the AI's working
// language.
export const scheduleTexts = {
  leadTarget: 'Lead signal check',
  leadTargetDescription:
    'The AI follows up leads left uncontacted, gone quiet or due for a nurture review',
  leadTitle: 'Daily lead check',
  leadDescription:
    "Every day, the open leads are checked: a new lead left uncontacted, a working one gone quiet, a nurtured one due for review (the days are the CRM settings' reminders). The AI follows each up once, and the result waits on its owner.",
  poolTarget: 'Lead pool recall',
  poolTargetDescription:
    'Returns stalled leads to the lead pool, telling their owners the day before',
  poolTitle: 'Daily lead pool recall',
  poolDescription:
    "Every morning, while Settings → Defaults → Stalled leads return to the lead pool is on: a lead being worked or nurtured with no contact for the stalled leads' days and nothing planned goes back to the lead pool, at most 200 a pass, and its owner is told; an owner whose lead will have stalled by the next pass is told the day before. Anyone who sells may claim a lead from the pool.",
  dealTarget: 'Opportunity signal check',
  dealTargetDescription:
    'The AI follows up opportunities gone quiet, near or past their expected close date, or due to resume',
  dealTitle: 'Daily opportunity check',
  dealDescription:
    "Every day, the open opportunities are checked: one gone quiet, one whose expected close date is near or past, a paused one due to resume (the days are the CRM settings' reminders). The AI follows each up once, and the result waits on its owner.",
  fileTarget: 'Attachment cleanup',
  fileTargetDescription:
    'Deletes the attachments no record or comment uses any more',
  fileTitle: 'Daily attachment cleanup',
  fileDescription:
    'Every day, the attachments are checked: a file no record lists among its attachments and no comment carries is deleted from the system, its stored file included, 7 days after it was first found unused and once it is 7 days old. One used again meanwhile is kept.',
  searchTarget: 'Search answer cleanup',
  searchTargetDescription:
    'Deletes the conversations asked from the global search that nobody went on with and were left behind',
  searchTitle: 'Daily search answer cleanup',
  searchDescription:
    'An answer asked from the global search shows only in the search dialog and is deleted when it is left, kept as a conversation only when the person goes on asking. Every day, those left behind (a window closed on one) an hour or more are deleted.',
  salesExpiryTarget: 'Sales document expiry',
  salesExpiryTargetDescription:
    'Expires the sales documents past their validity date that are not settled, withdrawing an approval still waiting a week after it',
  salesExpiryTitle: 'Daily sales document expiry',
  salesExpiryDescription:
    'Every day, just after midnight: a sales document whose validity date has passed and that is not accepted, rejected or already expired becomes expired, and its timeline says so. One waiting on an approval is kept for its approver for a week after its date; past that week, the system withdraws the approval and expires the document, and both timelines say so.',
  exchangeTarget: 'Exchange rate sync',
  exchangeTargetDescription:
    "Fetches the Bank of China's spot buying rates into the day's exchange rate history",
  exchangeTitle: 'Daily exchange rate sync',
  exchangeDescription:
    "Every morning at nine, the Bank of China's spot buying rates are fetched and converted against the CRM's base currency, and the exchange rate history gets one record per currency for the day; a record the day already has is updated. A currency the bank quotes no rate for is left as it was.",
  taskTarget: 'Task preparation',
  taskTargetDescription: "The AI prepares the day's timed tasks",
  taskTitle: 'Daily task preparation',
  taskDescription:
    "Every morning, each task still ahead today that has a time of day and concerns a lead, an opportunity or a company is prepared once: its aim, where things stand, the people on the other side, recent news, the questions to ask, what to bring, the risks and the points to cover. Only the task's owner and participants see it.",
  signalTarget: 'Company signals',
  signalTargetDescription:
    'The AI looks on the web for what happened to the companies you sell to: funding, hiring, executives, major business news and risks',
  signalTitle: 'Daily company signal check',
  signalDescription:
    "Every morning, the companies with an open deal or marked as watched are looked up on the web, each at most once a week and at most 20 a pass. Each signal found is kept on the company with its sources, and its owner and its open deals' owners are told. Needs a model that can search the web.",
};
