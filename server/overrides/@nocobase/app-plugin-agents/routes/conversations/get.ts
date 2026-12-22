// Ejected from @nocobase/app-plugin-agents@2.0.0-beta.29: server/routes/conversations/get.ts (sha256:e2c0d704ce98) units: agentsListConversations
import type { AppPluginApplication } from '@nocobase/app-server/plugins';
import { databaseManagerToken } from '@nocobase/db';
import { z } from 'zod';
import { Hono } from 'hono';
import {
  defineApiRoutes,
  type AppApiRouteContribution,
  apiErrorResponses,
  apiValidator,
  cliRoute,
  describeRoute,
  listResponse,
} from '@nocobase/app-server/router';

import {
  errorHandler,
  chatRoutes,
  agentsGuards,
} from '@nocobase/app-plugin-agents/server/route-kit';
import { agentsToken } from '@nocobase/app-plugin-agents/server/tokens';
const {
  personOrRunSecurity,
  tags,
  ConversationListQuerySchema,
  ConversationSummarySchema,
  PageTokenMetaSchema,
} = chatRoutes;

const Preview = z.object({
  role: z.enum(['user', 'assistant']),
  text: z.string(),
});
const Summary = z.intersection(
  ConversationSummarySchema,
  z.object({ preview: Preview.nullable() }),
);

/** GET /api/agents/conversations. */
const agentsListConversations: AppApiRouteContribution<AppPluginApplication> =
  defineApiRoutes(({ container }) => {
    const services = container.resolve(agentsToken);
    const { conversations, me } = chatRoutes.chatRequestHelpers(services);

    return new Hono().onError(errorHandler).get(
      '/agents/conversations',
      agentsGuards(container).personOrOnlineAgent,
      describeRoute({
        tags,
        security: personOrRunSecurity,
        summary: "List the caller's conversations",
        operationId: 'agentsListConversations',
        ...cliRoute({
          command: 'conversation list',
          identities: ['person'],
          flags: {
            q: { name: 'query' },
            agentId: { name: 'agent' },
            pageSize: { name: 'limit' },
          },
          columns: ['id', 'title', 'agent.name', 'lastMessageAt', 'read'],
        }),
        description:
          "The conversations the caller started, newest message first, a page at a time; a conversation is its owner's alone. The runToken scheme accepts OnlineAgent execution credentials, or other issued credentials admitted by the application. Other scoped credentials are refused.",
        responses: {
          200: listResponse(Summary, PageTokenMetaSchema),
          ...apiErrorResponses,
        },
      }),
      apiValidator('query', ConversationListQuerySchema),
      async (context) => {
        const query = context.req.valid('query');
        const page = await conversations.list(me(context), {
          archived:
            query.archived === 'all' ? 'all' : query.archived === 'true',
          ...(query.q ? { q: query.q } : {}),
          ...(query.agentId ? { agentId: query.agentId } : {}),
          ...(query.mode ? { mode: query.mode } : {}),
          ...(query.source ? { source: query.source } : {}),
          ...(query.linkKind ? { linkKind: query.linkKind } : {}),
          ...(query.linkTargetId ? { linkTargetId: query.linkTargetId } : {}),
          ...(query.pageToken ? { pageToken: query.pageToken } : {}),
          pageSize: query.pageSize,
        });
        // The message route requires a person. Never expand the list for
        // issued credentials, a run, or a shared conversation. Limit the
        // lookup to the five messages ending at each returned sequence.
        const caller = context.get('caller');
        const auth = caller.onlineContext?.credentials as
          { credential?: unknown } | undefined;
        const previews = new Map<string, z.infer<typeof Preview>>();
        const items = page.items.filter((item) => item.lastSeq);
        if (
          auth &&
          !auth.credential &&
          !caller.run &&
          !caller.keyScope &&
          items.length
        ) {
          const rows = await container
            .resolve(databaseManagerToken)
            .query()
            .selectFrom('agConversationMessages as m')
            .innerJoin('agConversations as c', 'c.id', 'm.conversationId')
            .select(['m.conversationId', 'm.role', 'm.searchText'])
            .where('c.userId', '=', me(context))
            .where('m.role', 'in', ['user', 'assistant'])
            .where((eb) =>
              eb.or(
                items.map((item) =>
                  eb.and([
                    eb('m.conversationId', '=', item.id),
                    eb.between(
                      'm.seq',
                      Math.max(1, item.lastSeq! - 4),
                      item.lastSeq!,
                    ),
                  ]),
                ),
              ),
            )
            .orderBy('m.seq', 'desc')
            .execute();
          for (const { conversationId, role, searchText } of rows) {
            if (
              typeof conversationId !== 'string' ||
              previews.has(conversationId) ||
              (role !== 'user' && role !== 'assistant')
            )
              continue;
            // The plugin indexes public message text. Skip CRM news just
            // as the panel does, and keep tool payloads out of the list.
            const text = typeof searchText === 'string' ? searchText : '';
            if (role === 'user' && text.trimStart().startsWith('<crm-news>'))
              continue;
            previews.set(conversationId, { role, text: text.slice(0, 512) });
          }
        }
        context.header('Cache-Control', 'private, no-store');
        return context.json({
          data: page.items.map((item) => ({
            ...item,
            preview: previews.get(item.id) ?? null,
          })),
          meta: page.nextCursor ? { nextPageToken: page.nextCursor } : {},
        });
      },
    );
  });

export default agentsListConversations;
