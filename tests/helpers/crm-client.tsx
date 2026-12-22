// The shared fixture of the CRM's component and page tests: the component
// renders in a started test application (renderWithApp), with the CRM's
// real translations, a signed-in user and the CRM's own hooks (useCrmText,
// useCrmQuery, useCrmApi, useMetadata, useRefresh) as the application has
// them; only the API is answered, through answerApi, call by call. A test
// answers what its component asks for and nothing else, so a request it
// did not expect fails the call that sent it.
import {
  AuthenticationProvider,
  authenticationClientToken,
} from '@nocobase/app-plugin-authentication/client';
import {
  AuthorizationClient,
  authorizationClientToken,
  type AuthorizationSnapshot,
} from '@nocobase/app-plugin-authorization/client';
import { apiClientToken } from '@nocobase/app-client';
import {
  answerApi,
  renderWithApp,
  type ApiCall,
  type RenderWithAppOptions,
} from '@nocobase/app-testing/client';
import { createTestI18nRuntime } from '@nocobase/i18n/testing';
import type { ReactElement } from 'react';

import type { Metadata } from '../../client/components/crm/api.js';
import enUS from '../../client/locales/en-US.js';
import zhCN from '../../client/locales/zh-CN.js';
import {
  definitions,
  defaultSettings,
} from '../../server/providers/crm/schema.js';

export type CrmLocale = 'en-US' | 'zh-CN';

// The CRM's namespace (the package's name, client/runtime.ts) and its real
// wording in the two languages the CRM writes itself.
export const CRM_NAMESPACE = 'crm';
export const crmLocales = {
  'en-US': async () => ({ default: enUS }),
  'zh-CN': async () => ({ default: zhCN }),
};

// The signed-in user the fixture renders for: the CRM's sales rep.
export const crmUser = { id: 'rep', name: 'Riley Rep' };

// What GET /workspace answers unless a test says otherwise: an ordinary
// sales rep who may do everything on every object, with the CRM's own
// definitions and settings. A test overrides the parts it is about.
export function crmMetadata(overrides: Partial<Metadata> = {}): Metadata {
  return {
    definitions,
    probabilities: {},
    permissions: {} as Metadata['permissions'],
    settings: { ...defaultSettings, timeZone: 'Asia/Shanghai' },
    userId: crmUser.id,
    users: [
      {
        id: crmUser.id,
        name: crmUser.name,
        roles: ['sales'],
        disabled: false,
        canApprove: false,
      },
    ],
    export: false,
    assign: false,
    approve: false,
    sendWhatsApp: false,
    settingsAccess: false,
    assistant: false,
    chat: false,
    ...overrides,
  };
}

export interface RenderCrmOptions extends Omit<
  RenderWithAppOptions,
  'fetch' | 'namespace' | 'namespaces' | 'locale'
> {
  // Answers the component's API calls, as answerApi takes them; GET
  // /workspace falls back to `metadata` when this returns undefined.
  readonly api?: (call: ApiCall) => unknown;
  // What GET /workspace answers, over crmMetadata()'s defaults.
  readonly metadata?: Partial<Metadata>;
  readonly locale?: CrmLocale;
  // The signed-in user; `null` renders signed out.
  readonly user?: { id: string; name?: string } | null;
  // What GET authorization/permissions answers, for the page grants and
  // capabilities useCan checks; none by default.
  readonly grants?: AuthorizationSnapshot['permissions'];
  // Other namespaces the component reads besides the CRM's.
  readonly namespaces?: RenderWithAppOptions['namespaces'];
  // Sees each request as sent, before it is answered: for a body answerApi
  // does not read, such as an upload's form data.
  readonly onRequest?: (request: Request) => void;
  // Further methods of the authentication client, besides the session, for
  // a page that calls them (the password reset request).
  readonly auth?: Readonly<Record<string, unknown>>;
}

// Renders `ui` inside the CRM's test application. Every request the
// component sends goes to `api`; a call it returns nothing for, other than
// GET /workspace, answers 404, as a route the server does not have.
export function renderCrm(ui: ReactElement, options: RenderCrmOptions = {}) {
  const {
    api,
    metadata,
    locale = 'en-US',
    user = crmUser,
    grants = [],
    namespaces,
    services,
    onRequest,
    auth,
    ...rest
  } = options;
  const workspace = crmMetadata(metadata);
  const session = user
    ? { data: { user, session: { id: `${user.id}-session` } }, error: null }
    : { data: null, error: null };
  const answer = answerApi(async (call) => {
    const answered = await api?.(call);
    if (answered !== undefined) return answered;
    if (call.method === 'GET' && call.path === 'workspace')
      return { data: workspace };
    if (call.method === 'GET' && call.path === 'authorization/permissions')
      return {
        data: { unrestricted: false, permissions: grants },
      } satisfies { data: AuthorizationSnapshot };
    return new Response(
      JSON.stringify({ error: { message: `No answer for ${call.path}` } }),
      { status: 404, headers: { 'content-type': 'application/json' } },
    );
  });
  return renderWithApp(<AuthenticationProvider>{ui}</AuthenticationProvider>, {
    ...rest,
    locale,
    namespace: CRM_NAMESPACE,
    namespaces: { [CRM_NAMESPACE]: crmLocales, ...namespaces },
    fetch: (request) => {
      onRequest?.(request.clone());
      return answer(request);
    },
    services: (app) => {
      services?.(app);
      app.container.instance(authenticationClientToken, {
        ...auth,
        getSession: async () => session,
        useSession: {
          get: () => session,
          subscribe: () => () => undefined,
        },
      } as never);
      app.container.singleton(
        authorizationClientToken,
        (resolver) => new AuthorizationClient(resolver.resolve(apiClientToken)),
      );
    },
  });
}

// The CRM's real wording outside a render, as useCrmText gives it to a
// component: for tests that check a function taking `text` or compare what
// a component shows with the wording of a key.
export async function crmText(locale: CrmLocale = 'en-US'): Promise<{
  text: (key: string, options?: Record<string, unknown>) => string;
  language: CrmLocale;
}> {
  const runtime = await createTestI18nRuntime({
    locale,
    namespaces: { [CRM_NAMESPACE]: crmLocales },
  });
  const t = runtime.getFixedT(CRM_NAMESPACE, locale);
  return {
    text: (key, options = {}) =>
      String(t(`crm.${key}`, { ns: CRM_NAMESPACE, ...options })),
    language: locale,
  };
}
