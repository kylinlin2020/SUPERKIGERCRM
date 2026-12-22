import { describe, expect, it } from 'vitest';
import {
  aiLanguageOf,
  aiLanguages,
  fill,
  isAiLanguage,
} from '../../server/locales/crm-ai/languages.js';
import { allAiTexts } from '../../server/locales/crm-ai/texts/index.js';
import {
  crmGuidance,
  guidanceCompany,
} from '../../server/providers/crm/guidance.js';
import {
  planDescription,
  planPartsOf,
} from '../../server/providers/crm/plan.js';

// The AI's working languages: the interface's twelve, each with every word
// the AI's work puts in front of people or of the model
// (server/locales/crm-ai/texts/), and the shipped guidance in each.

// Every string of a texts object by its path.
const strings = (value: unknown, path = ''): [string, string][] =>
  typeof value === 'string'
    ? [[path, value]]
    : Object.entries(value as Record<string, unknown>).flatMap(([key, v]) =>
        strings(v, path ? `${path}.${key}` : key),
      );
const placeholders = (text: string): string[] =>
  [...text.matchAll(/\{\{(\w+)\}\}/gu)].map((match) => match[1]).sort();

describe('the AI languages', () => {
  it('are the interface languages, a locale mapped to the closest', () => {
    expect(aiLanguages).toHaveLength(12);
    expect(isAiLanguage('ja-JP')).toBe(true);
    expect(isAiLanguage('fr-CA')).toBe(false);
    expect(aiLanguageOf('ja-JP')).toBe('ja-JP');
    expect(aiLanguageOf('fr-CA')).toBe('fr-FR');
    expect(aiLanguageOf('zh')).toBe('zh-CN');
    expect(aiLanguageOf('zh-HK')).toBe('zh-TW');
    expect(aiLanguageOf('zh-Hant')).toBe('zh-TW');
    expect(aiLanguageOf('pt-PT')).toBe('pt-BR');
    expect(aiLanguageOf('nl-NL')).toBe('en-US');
    expect(aiLanguageOf(undefined)).toBe('en-US');
  });

  it('give every text in every language, with the placeholders of the English', () => {
    const english = new Map(strings(allAiTexts['en-US']));
    for (const language of aiLanguages) {
      const texts = new Map(strings(allAiTexts[language]));
      expect([...texts.keys()]).toEqual([...english.keys()]);
      for (const [path, text] of texts) {
        expect(text.trim()).not.toBe('');
        // The merge's date may be written from the day or its parts.
        if (path === 'mergeLabels.createdOn') continue;
        expect(placeholders(text)).toEqual(
          placeholders(english.get(path) ?? ''),
        );
      }
    }
  });

  it('ship the guidance in each, its company line read once filled in', () => {
    const days = { uncontacted: 3, stale: 15, closing: 8 };
    for (const language of aiLanguages) {
      const guidance = crmGuidance(days, language);
      for (const day of ['3', '15', '8']) expect(guidance).toContain(day);
      expect(guidance).not.toContain('{{');
      // The template's placeholder is no company.
      expect(guidanceCompany(guidance)).toBeNull();
      const { companyLabel, profile } = allAiTexts[language].guidance;
      const filled = profile.replace(
        new RegExp(`(${companyLabel}\\s*[:：]\\s*)[^\\n]*`, 'u'),
        '$1Loomstack',
      );
      expect(guidanceCompany(filled)).toBe('Loomstack');
    }
  });

  it('head a planned task in each, and read the headings back in any', () => {
    for (const language of aiLanguages) {
      const description = planDescription(
        { prep: ['a'], questions: ['b'] },
        language,
      );
      const { parts } = planPartsOf(`Notes\n\n${description}`);
      expect(Object.keys(parts)).toEqual(['prep', 'questions']);
    }
    expect(fill('{{a}} and {{b}}', { a: 1 })).toBe('1 and {{b}}');
  });
});
