import { expect, type APIRequestContext } from '@playwright/test';

// Use the deployment's existing administrator, independently of dataset accounts.
export const demoAdminUsername =
  process.env.DEMO_TEST_ADMIN_USERNAME ?? 'nocobase';

// A demo visitor's language belongs to their cookies, set through the
// preferences API the language menu calls. Local storage loses to the
// server's answer as soon as the application loads its preferences, so a
// test sets it here rather than in the browser's storage. (The colour scheme
// is the browser's own in the CRM, client/theme/, and stays in its storage.)
export async function setDemoLocale(
  request: APIRequestContext,
  origin: string,
  locale: 'en-US' | 'zh-CN',
) {
  const response = await request.put(
    `${origin}/main/api/users/me/preferences/i18n.locale`,
    { headers: { Origin: origin }, data: { value: locale } },
  );
  expect(response.status()).toBe(200);
}
