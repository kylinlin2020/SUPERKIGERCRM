// The print labels in each of the twelve languages the CRM offers (the
// same list as ../index.ts), one file a language in the shape of en-US.ts.
// Static tables rather than i18n resources: the printable page and the PDF
// definition are rendered synchronously, so their labels cannot wait on a
// locale module to load.
import type { PrintLabels } from './en-US.js';
import { deDE } from './de-DE.js';
import { enUS } from './en-US.js';
import { esES } from './es-ES.js';
import { frFR } from './fr-FR.js';
import { idID } from './id-ID.js';
import { jaJP } from './ja-JP.js';
import { koKR } from './ko-KR.js';
import { ptBR } from './pt-BR.js';
import { ruRU } from './ru-RU.js';
import { viVN } from './vi-VN.js';
import { zhCN } from './zh-CN.js';
import { zhTW } from './zh-TW.js';

export type { PrintLabels } from './en-US.js';

// The languages a printable page and PDF are written in, as ?lang names
// them: the application's own (../index.ts).
export const PRINT_LOCALES = [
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
export type PrintLocale = (typeof PRINT_LOCALES)[number];

export const isPrintLocale = (value: unknown): value is PrintLocale =>
  typeof value === 'string' &&
  (PRINT_LOCALES as readonly string[]).includes(value);

export const printLabels: Readonly<Record<PrintLocale, PrintLabels>> = {
  'en-US': enUS,
  'zh-CN': zhCN,
  'zh-TW': zhTW,
  'ja-JP': jaJP,
  'es-ES': esES,
  'pt-BR': ptBR,
  'fr-FR': frFR,
  'de-DE': deDE,
  'vi-VN': viVN,
  'id-ID': idID,
  'ko-KR': koKR,
  'ru-RU': ruRU,
};
