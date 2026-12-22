import { authorizationToken } from '@nocobase/app-plugin-authorization';
import {
  knowledgeAccessToken,
  type KnowledgeAccessResolver,
  type KnowledgeReader,
} from '@nocobase/app-plugin-knowledge/server';
import type {
  KnowledgeAccess,
  SpaceRef,
} from '@nocobase/app-plugin-knowledge/shared/knowledge';
import type { Application } from '@nocobase/app-server/application';
import { ServiceProvider } from '@nocobase/service-provider';

import {
  approvalCapabilitySets,
  capability,
  crmActor,
} from './crm/authorization.js';

// The CRM's knowledge space: the plugin's default scope, created by
// 202612210001_kb_default_space. The plugin keeps no spaces of its own; the
// application names them here.
const SPACE: SpaceRef = { scope: 'default', scopeId: '' };

const same = (a: SpaceRef, b: SpaceRef): boolean =>
  a.scope === b.scope && (a.scopeId ?? '') === (b.scopeId ?? '');

const NONE: KnowledgeAccess = {
  read: false,
  propose: false,
  edit: false,
  manage: false,
};

/**
 * Binds the knowledge base's access port (server/plugins.ts registers the
 * plugin, which has no roles or spaces of its own):
 *
 * - every signed-in person reads and proposes in the CRM's space;
 * - a sales manager (whoever may approve) edits, and decides proposals;
 * - whoever manages the settings also manages access to the space;
 * - agents are capped at proposing, as the plugin's own default does.
 */
export default class KnowledgeAccessProvider extends ServiceProvider<Application> {
  name = 'crm/knowledge-access';

  register(): void {
    this.app.container.singleton(knowledgeAccessToken, () => {
      const authz = this.app.container.resolve(authorizationToken);
      // One answer per reader (the plugin asks once per request).
      const answerOf = (reader: KnowledgeReader) => {
        let answer: Promise<KnowledgeAccess> | undefined;
        const decide = async (): Promise<KnowledgeAccess> => {
          if (reader.actor)
            return { read: true, propose: true, edit: false, manage: false };
          const actor = crmActor(authz, { id: reader.userId });
          const [approvable, assignments, manages] = await Promise.all([
            approvalCapabilitySets(authz),
            authz.permissionSets.listAssignments(),
            capability(actor, 'manage', 'settings'),
          ]);
          // The same assignments the approval directory reads: a manager is
          // whoever holds a set that grants approval, and root's protected
          // set is included by approvalCapabilitySets.
          const manager = assignments.some(
            ({ subject, permissionSet }) =>
              approvable.has(permissionSet) &&
              ((subject.type === 'user' && subject.id === actor.id) ||
                (subject.type === 'authenticated' && subject.id === '*')),
          );
          return {
            read: true,
            propose: true,
            edit: manager || manages,
            manage: manages,
          };
        };
        return () => (answer ??= decide());
      };
      const resolver: KnowledgeAccessResolver = {
        space: (ref) => (same(ref, SPACE) ? SPACE : null),
        inherits: () => [],
        title: () => Promise.resolve(null),
        names: () => Promise.resolve(new Map()),
        forReader: (reader) => {
          const access = answerOf(reader);
          return {
            access: async (ref) => (same(ref, SPACE) ? access() : NONE),
          };
        },
      };
      return resolver;
    });
  }
}
