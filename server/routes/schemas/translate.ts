import { z } from 'zod';
import { aiLanguages } from '../../locales/crm-ai/languages.js';
import {
  TRANSLATION_TEXT_LIMIT,
  type Translation,
} from '../../providers/crm/translation.js';

// The AI translate route: a text in any language, and the language to put it
// in (one of the interface's twelve).

export const TranslateInput = z
  .strictObject({
    text: z
      .string()
      .min(1)
      .max(TRANSLATION_TEXT_LIMIT)
      .meta({ description: 'The text to translate, 1 to 4000 characters.' }),
    target: z.enum(aiLanguages).optional().meta({
      description:
        "The language to translate into, one of the interface's twelve; Simplified Chinese (`zh-CN`) by default.",
    }),
  })
  .meta({ ref: 'CrmTranslateInput' });

export const TranslationSchema: z.ZodType<Translation> = z
  .object({
    text: z.string().meta({
      description: 'The translated text, its paragraphs and line breaks kept.',
    }),
    target: z.enum(aiLanguages).meta({
      description: 'The language it was translated into.',
    }),
  })
  .meta({ ref: 'CrmTranslation' });
