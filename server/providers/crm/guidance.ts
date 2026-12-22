import {
  aiLanguageOf,
  aiLanguages,
  fill,
} from '../../locales/crm-ai/languages.js';
import { aiTexts, allAiTexts } from '../../locales/crm-ai/texts/index.js';
import type { CrmSettings } from './schema.js';

// The business guidance the CRM's AI works from: how this deployment
// sells, what counts as progress, when to follow up and when to ask for
// approval. Every conversation with an agent gets it as the CRM's rules
// (crm-agents/rules.ts), and every background run as its system prompt
// (ai-model.ts). This is the one shipped; an administrator may write the
// deployment's own over it on the settings page (businessGuidance). The
// shipped one is a template: the company's profile is left for the
// administrator to fill in, under the follow-up rules every deployment
// shares. The demo dataset writes its fictional company's guidance over it
// (demo-content/guidance.ts).
// The follow-up thresholds come from the CRM's settings (the reminders
// section), so the chat holds to the same days as the daily checks and the
// dashboard.
export interface GuidanceDays {
  uncontacted: number;
  stale: number;
  closing: number;
}
// The guidance in the CRM's AI language (CrmSettings.aiLanguage), each of
// the twelve its own (texts/, guidance), English for any other; every
// language says the same.
export const crmGuidance = (
  days: GuidanceDays = { uncontacted: 2, stale: 7, closing: 7 },
  language = 'en-US',
): string => {
  const { guidance } = aiTexts(aiLanguageOf(language));
  return `${guidance.profile}\n\n${followUpRules(days, language)}\n\n${guidance.boundaries}`;
};

// How leads and opportunities are followed up and when to ask for approval,
// the same for every company; the demo's guidance shares it.
export const followUpRules = (days: GuidanceDays, language: string): string =>
  fill(aiTexts(aiLanguageOf(language)).guidance.followUp, {
    uncontacted: days.uncontacted,
    stale: days.stale,
    closing: days.closing,
  });

// The guidance the AI works from: what an administrator wrote on the
// settings page, else the shipped one with the settings' reminders' days, in
// their AI language; the defaults without settings. The settings page shows
// the shipped one through it too, so it has no imports the browser lacks.
export const settingsGuidance = (
  settings: Pick<
    CrmSettings,
    | 'uncontactedDays'
    | 'leadStaleDays'
    | 'closeReminderDays'
    | 'aiLanguage'
    | 'businessGuidance'
  > | null,
): string =>
  settings?.businessGuidance?.trim()
    ? settings.businessGuidance
    : settings
      ? crmGuidance(
          {
            uncontacted: settings.uncontactedDays,
            stale: settings.leadStaleDays,
            closing: settings.closeReminderDays,
          },
          settings.aiLanguage,
        )
      : crmGuidance();

// The selling company's name as the guidance's company line gives it
// ("- Company: Loomstack (…)", "- 公司名称：Loomstack（…）", in any of the AI's
// languages), for the lead research's question whether a lead's company
// already uses it; none while the template's placeholder stands or the
// guidance has no such line.
const escape = (text: string): string =>
  text.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
const companyLine = new RegExp(
  `^\\s*[-*]\\s*(?:${[
    ...new Set(
      aiLanguages.map((code) => allAiTexts[code].guidance.companyLabel),
    ),
  ]
    .map(escape)
    .join('|')})\\s*[:：]\\s*([^(（\\n]*)`,
  'imu',
);
export const guidanceCompany = (guidance: string): string | null => {
  const name = companyLine.exec(guidance)?.[1]?.trim();
  return name || null;
};
