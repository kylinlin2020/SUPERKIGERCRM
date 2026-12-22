// The languages the CRM's AI works in (CrmSettings.aiLanguage): the
// interface's twelve (client/locales/index.ts). Only English and Simplified
// Chinese until 2026-12-03. No imports, so the browser bundle can take it.

export const aiLanguages = [
  'en-US',
  'zh-CN',
  'zh-TW',
  'ja-JP',
  'es-ES',
  'pt-BR',
  'fr-FR',
  'de-DE',
  'vi-VN',
  'id-ID',
  'ko-KR',
  'ru-RU',
] as const;
export type AiLanguage = (typeof aiLanguages)[number];

export const isAiLanguage = (value: unknown): value is AiLanguage =>
  (aiLanguages as readonly unknown[]).includes(value);

// The AI language closest to a locale: itself, else the one of its language
// (Chinese by script: Traditional for Hant, Taiwan, Hong Kong and Macau),
// else English.
export function aiLanguageOf(locale: string | null | undefined): AiLanguage {
  if (isAiLanguage(locale)) return locale;
  const tag = (locale ?? '').toLowerCase();
  if (tag.startsWith('zh'))
    return /hant|-tw|-hk|-mo/u.test(tag) ? 'zh-TW' : 'zh-CN';
  const language = tag.split(/[-_]/u)[0];
  return (
    aiLanguages.find((code) => code.toLowerCase().startsWith(`${language}-`)) ??
    'en-US'
  );
}

// Each language as the model is told to write in it.
export const languageNames: Readonly<Record<AiLanguage, string>> = {
  'en-US': 'English',
  'zh-CN': 'Simplified Chinese',
  'zh-TW': 'Traditional Chinese',
  'ja-JP': 'Japanese',
  'es-ES': 'Spanish',
  'pt-BR': 'Brazilian Portuguese',
  'fr-FR': 'French',
  'de-DE': 'German',
  'vi-VN': 'Vietnamese',
  'id-ID': 'Indonesian',
  'ko-KR': 'Korean',
  'ru-RU': 'Russian',
};

// A text with its {{name}} placeholders filled.
export const fill = (
  template: string,
  values: Readonly<Record<string, string | number>>,
): string =>
  template.replace(/\{\{(\w+)\}\}/gu, (whole, name: string) =>
    name in values ? String(values[name]) : whole,
  );
