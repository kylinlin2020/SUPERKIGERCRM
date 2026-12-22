// The twelve languages the CRM's pages come in (client/locales/index.ts).
// The interface language is asked for as it is; a language outside them, or
// one named without its region, translates into Simplified Chinese.
const TRANSLATION_LANGUAGES = [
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

export function translateTarget(language: string): string {
  if ((TRANSLATION_LANGUAGES as readonly string[]).includes(language))
    return language;
  const base = language.split('-')[0]?.toLowerCase();
  return (
    TRANSLATION_LANGUAGES.find((code) => code.split('-')[0] === base) ?? 'zh-CN'
  );
}
