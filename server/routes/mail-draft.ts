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
import { draftMail } from '../providers/crm/mail-draft.js';
import { aiAccess } from './ai-access.js';
import type { CrmEnv } from './context.js';
import { CRM_ERROR_DOMAIN } from './errors.js';
import { MailDraftInput, MailDraftSchema } from './schemas/mail-draft.js';

// The AI draft of a reply to a customer's mail (mail-draft.ts): one POST,
// reading and writing no record. The guard (context.ts) has signed the
// caller in; the route checks that the CRM is theirs to use.
export function registerMailDraftRoutes(
  app: Application,
  router: Hono<CrmEnv>,
): void {
  router.post(
    '/mail/draft',
    describeRoute({
      tags: ['Ai'],
      summary: 'Draft a mail reply',
      operationId: 'draftMailReply',
      description:
        "The AI drafts a reply the salesperson can send as it is, from the customer message or conversation, its subject and what the salesperson asked for (tone, points to make), in the language asked or the message language. It invents no price, delivery date, promise or fact, and words what is uncertain as waiting for confirmation. Nothing is sent or saved. For whoever reads the CRM's records or manages its settings. Without a model set up, 503 UNAVAILABLE with reason AI_UNAVAILABLE.",
      responses: {
        '200': dataResponse(MailDraftSchema, "The reply's subject and text."),
        ...apiErrorResponses,
        // A 502 for a model answer that is no usable draft is not in the
        // document: apiErrorResponse knows only the statuses of the table
        // (http-api.md), and the translation's route leaves its 502 out too.
        '503': apiErrorResponse(
          503,
          'No AI model is set up (AI_UNAVAILABLE), or the model failed.',
        ),
      },
    }),
    aiAccess,
    apiValidator('json', MailDraftInput),
    async (c) => {
      const draft = await draftMail(app.container, c.req.valid('json'));
      if (!draft)
        throw new ApiError({
          status: 'UNAVAILABLE',
          reason: 'AI_UNAVAILABLE',
          domain: CRM_ERROR_DOMAIN,
          message:
            'No AI model is set up, so no reply can be drafted. An administrator adds one on the Model services page.',
        });
      return c.json({ data: draft });
    },
  );
}
