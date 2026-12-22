// Application change: each language named as a reader looking for it
// expects. The framework names a language with Intl.DisplayNames, by its
// region when two share it ("Chinese (China)", "Chinese (Taiwan)"), in
// lower case where the language writes its name so mid-sentence
// ("español", "français"), and Indonesian as "Indonesia", the country, and
// offers no option to name them otherwise. The two Chinese and Indonesian
// take their own names (locales/language-names.ts: the Chinese by script
// in their own writing since 2026-12-03, before which they were Intl's
// script names, "Chinese (Simplified)" in each one's own), and every name
// starts with a capital, as a menu item does.
import { languageNames } from '../locales/language-names';

export const labelOf = (definition: {
  readonly locale: string;
  readonly label: string;
}): string => {
  const name = languageNames[definition.locale] ?? definition.label;
  return name.charAt(0).toLocaleUpperCase(definition.locale) + name.slice(1);
};
