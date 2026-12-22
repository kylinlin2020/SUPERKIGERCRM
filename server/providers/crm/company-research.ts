import {
  languageNames,
  type AiLanguage,
} from '../../locales/crm-ai/languages.js';
import { readEntry } from './ai-entries.js';
import { RESEARCH_FRESH_MS, type LeadResearch } from './lead-research.js';
import { toText, type CrmRecord } from './schema.js';
import type { CrmService } from './service.js';
import { jsonValue } from './values.js';

// An opportunity follow-up's web look-up of the deal's company
// (opportunity-evaluation.ts), as a lead follow-up looks its lead's company
// up (lead-research.ts): only the company's particulars, its news being
// the company signals' (company-signals.ts), which the follow-up reads as
// well. Asked with the opportunity follow-up agent's own model searching
// the web (company-signals.ts's `lookUp`), and only while the company's
// particulars are incomplete: what it finds is offered on the card for the
// company's fields, written only when a person picks it.

// The company's particulars a look-up may fill.
export const COMPANY_PARTICULARS = [
  'website',
  'industry',
  'employees',
  'country',
  'state',
  'city',
  'address',
  'description',
] as const;
// Those whose absence makes the particulars incomplete: the region and the
// street are often left out of a company that is otherwise known.
const NEEDED = [
  'website',
  'industry',
  'employees',
  'country',
  'city',
  'description',
] as const;
// What names the company: a person changing it means another company, or
// the same one found differently, to look up again.
const IDENTITY = ['name', 'website'];

const blank = (value: unknown) =>
  value === null || value === undefined || toText(value).trim() === '';

// Whether the company's particulars leave something to look up.
export function particularsIncomplete(company: CrmRecord): boolean {
  return NEEDED.some((key) => blank(company[key]));
}

// What the company's look-ups so far tell: when it was last looked up, by
// a follow-up of any of its deals or of a lead converted into it; the
// latest look-up kept; and when a person last changed its name or website.
// `currentId` is the run itself, left out.
export async function companyResearchHistory(
  service: CrmService,
  companyId: string,
  currentId: string,
): Promise<{ lastAt?: number; changedAt?: number; latest?: LeadResearch }> {
  const query = service.database.query();
  const [deals, leads] = await Promise.all([
    query
      .selectFrom('crmOpportunities')
      .select('id')
      .where('companyId', '=', companyId)
      .execute(),
    query
      .selectFrom('crmLeads')
      .select('id')
      .where('convertedCompanyId', '=', companyId)
      .execute(),
  ]);
  let lastAt = 0;
  let latest: LeadResearch | undefined;
  for (const [entity, ids] of [
    ['opportunities', deals.map((row) => toText(row.id))],
    ['leads', leads.map((row) => toText(row.id))],
  ] as const) {
    if (!ids.length) continue;
    const rows = await query
      .selectFrom('crmHistory')
      .selectAll()
      .where('entity', '=', entity)
      .where('recordId', 'in', ids)
      .where('action', '=', 'ai')
      .execute();
    for (const row of rows) {
      if (toText(row.id) === currentId) continue;
      const { ai } = readEntry(row);
      const at = ai.researchedAt ? Date.parse(ai.researchedAt) : NaN;
      if (!Number.isFinite(at)) continue;
      lastAt = Math.max(lastAt, at);
      if (ai.research?.text && (!latest || Date.parse(latest.at) < at))
        latest = ai.research;
    }
  }
  let changedAt = 0;
  for (const row of await query
    .selectFrom('crmHistory')
    .select(['changes', 'createdAt'])
    .where('entity', '=', 'companies')
    .where('recordId', '=', companyId)
    .where('action', '=', 'updated')
    .execute()) {
    const changes = jsonValue(row.changes);
    if (
      changes &&
      typeof changes === 'object' &&
      IDENTITY.some((key) => key in changes)
    )
      changedAt = Math.max(changedAt, Date.parse(toText(row.createdAt)));
  }
  return {
    ...(lastAt ? { lastAt } : {}),
    ...(changedAt ? { changedAt } : {}),
    ...(latest ? { latest } : {}),
  };
}

// Whether this follow-up looks the company up: never for a revision (it
// changes the card as asked) or while the particulars are complete; else
// when it was never looked up, when a person changed its name or website
// since, or when the last look-up is over 90 days old.
export function companyResearchDue(input: {
  revision: boolean;
  incomplete: boolean;
  lastAt?: number | undefined;
  changedAt?: number | undefined;
  now: number;
}): boolean {
  const { revision, incomplete, lastAt, changedAt, now } = input;
  if (revision || !incomplete) return false;
  if (!lastAt) return true;
  if (changedAt && changedAt > lastAt) return true;
  return now - lastAt > RESEARCH_FRESH_MS;
}

// The look-up's question: the company as the CRM holds it (with where it
// is and what it does, to tell it from others of the name), asking only
// who it is, cited by [ref_n].
export function companyQuestion(
  company: CrmRecord,
  input: { language: AiLanguage },
): string {
  const name = toText(company.name ?? '').trim();
  const known = [
    !blank(company.website) && `Its website: ${toText(company.website)}`,
    ...(['industry', 'city', 'country'] as const).map(
      (key) =>
        !blank(company[key]) &&
        `${key[0].toUpperCase()}${key.slice(1)}: ${toText(company[key])}`,
    ),
  ].filter(Boolean);
  return [
    `Look up this company on the web: ${name}`,
    known.join('\n'),
    `Find, about ${name} itself: its official name and website, industry, number of employees, headquarters and address, and what it does.`,
    'Prefer its own website, its filings and reputable sources, and use only pages about this company. Leave out a page that may be about another company of the same name, and say so when you cannot tell which company is meant. Do not look up any person. Never guess; for what you cannot find, say it was not found.',
    `Write the whole answer in ${languageNames[input.language]}, whatever language the pages are in, as short points.`,
    'After each point cite the pages that state it as [ref_n].',
  ]
    .filter(Boolean)
    .join('\n');
}
