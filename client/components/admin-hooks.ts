import { ApiClientError } from '@nocobase/app-client';
import { useAuthentication } from '@nocobase/app-plugin-authentication/client';
import { useCallback, useMemo } from 'react';
import { useCrmText } from './crm/api.js';

/** The pages' copy: `admin.<key>` in the CRM's namespace (client/locales/crm/admin.ts). */
export function useAdminText(): {
  readonly text: (key: string, options?: Record<string, unknown>) => string;
  readonly language: string;
} {
  const { text, language } = useCrmText();
  const adminText = useCallback(
    (key: string, options: Record<string, unknown> = {}) =>
      text(`admin.${key}`, options),
    [text],
  );
  return { text: adminText, language };
}

export function errorStatus(error: unknown): number {
  return error instanceof ApiClientError ? error.status : 0;
}

/**
 * The start of every query key these pages use: the signed-in user scopes the cache, so a browser that signs in as
 * someone else never shows the previous person's users, keys or sets.
 */
export function useAdminQueryKey(): readonly string[] {
  const { session } = useAuthentication();
  const userId = session?.user.id ?? 'anonymous';
  return useMemo(() => ['admin', userId], [userId]);
}
