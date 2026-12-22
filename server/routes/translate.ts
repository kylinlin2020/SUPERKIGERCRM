import type { Application } from '@nocobase/app-server/application';
import {
  ApiError,
  apiErrorResponse,
  apiErrorResponses,
  apiValidator,
  dataResponse,
  describeRoute,
} from '@nocobase/app-server/router';
import type { Hono } from 'hono';
import { translate } from '../providers/crm/translation.js';
import { aiAccess } from './ai-access.js';
import type { CrmEnv } from './context.js';
import { CRM_ERROR_DOMAIN } from './errors.js';
import { TranslateInput, TranslationSchema } from './schemas/translate.js';

// The AI translation of what a customer wrote (translation.ts): one POST,
// reading and writing no record. The guard (context.ts) has signed the caller
// in; the route checks that the CRM is theirs to use.
export function registerTranslationRoutes(
  app: Application,
  router: Hono<CrmEnv>,
): void {
  router.post(
    '/translate',
    describeRoute({
      tags: ['Ai'],
      summary: 'Translate a text',
      operationId: 'translateText',
      description:
        "The AI translates a text into one of the interface's twelve languages (Simplified Chinese by default), keeping its paragraphs and line breaks, and answers the translation alone; nothing is saved. For whoever reads the CRM's records or manages its settings. Without a model set up, 503 UNAVAILABLE with reason AI_UNAVAILABLE.",
      responses: {
        '200': dataResponse(
          TranslationSchema,
          'The translated text and the language it was translated into.',
        ),
        ...apiErrorResponses,
        '503': apiErrorResponse(
          503,
          'No AI model is set up (AI_UNAVAILABLE), or the model failed.',
        ),
      },
    }),
    aiAccess,
    apiValidator('json', TranslateInput),
    async (c) => {
      const translation = await translate(app.container, c.req.valid('json'));
      if (!translation)
        throw new ApiError({
          status: 'UNAVAILABLE',
          reason: 'AI_UNAVAILABLE',
          domain: CRM_ERROR_DOMAIN,
          message:
            'No AI model is set up, so the text cannot be translated. An administrator adds one on the Model services page.',
        });
      return c.json({ data: translation });
    },
  );
}
