// The AI's words in each of its languages (../languages.ts), one file a
// language in the shape of en-US.ts. Import-free but for one another, so
// the browser bundle can take them (plan.ts and guidance.ts are shared with
// the client).
import type { AiLanguage } from '../languages.js';
import { deDE } from './de-DE.js';
import { enUS, type AiTexts } from './en-US.js';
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

export type { AiTexts } from './en-US.js';

export const allAiTexts: Readonly<Record<AiLanguage, AiTexts>> = {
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

export const aiTexts = (language: AiLanguage): AiTexts => allAiTexts[language];
