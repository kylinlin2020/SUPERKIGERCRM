import { expect, test, type BrowserContext } from '@playwright/test';

import { demoAdminUsername, setDemoLocale } from './support/demo-mode.js';

// The CRM's core pages on the demo deployment: the overview, the reports
// and the forgot-password page, in each language a visitor chooses. Reads
// only; the deployment's dataset stays as it was.
const origin = process.env.DEMO_TEST_ORIGIN;
test.skip(!origin, 'Set DEMO_TEST_ORIGIN to the dedicated demo deployment.');

const api = () => `${origin}/main/api`;
async function enter(context: BrowserContext) {
  const response = await context.request.post(
    `${api()}/demoMode/accounts/${demoAdminUsername}/signIn`,
    { headers: { Origin: origin! } },
  );
  expect(response.status()).toBe(200);
}

test('the overview greets the reader, counts what needs attention and opens its lists, in English and Chinese', async ({
  page,
  context,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await enter(context);
  await setDemoLocale(context.request, origin!, 'en-US');
  const attention = (
    await (await context.request.get(`${api()}/dashboard?scope=team`)).json()
  ).data.attention as Record<string, number>;
  await page.goto(`${origin}/main/`);
  await expect(
    page.getByRole('heading', {
      level: 1,
      name: /^(Morning|Afternoon|Evening)(, .+)?$|^Good (morning|afternoon|evening)$/u,
    }),
  ).toBeVisible({ timeout: 90_000 });
  await expect(
    page.getByRole('heading', { level: 2, name: 'Needs attention' }),
  ).toBeVisible();
  // Each card counts what the dashboard counts.
  const card = page
    .locator('section button')
    .filter({ hasText: 'Past close date' });
  await expect(card).toContainText(String(attention.overdueOpportunities));
  await card.click();
  await expect(page).toHaveURL(
    `${origin}/main/opportunities?metric=overdueOpportunities`,
  );
  // A visitor's language, chosen through their preferences.
  await setDemoLocale(context.request, origin!, 'zh-CN');
  await page.goto(`${origin}/main/`);
  await expect(
    page.getByRole('heading', { level: 2, name: '需要关注' }),
  ).toBeVisible({ timeout: 90_000 });
  await expect(page.locator('body')).not.toContainText('crm.');
  expect(errors).toEqual([]);
});

test("the reports show the team's figures and the reader's own", async ({
  page,
  context,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await enter(context);
  await setDemoLocale(context.request, origin!, 'en-US');
  await page.goto(`${origin}/main/reports`);
  await expect(
    page.getByRole('heading', { level: 1, name: 'Reports' }),
  ).toBeVisible({ timeout: 90_000 });
  const keyFigures = page.locator('#reports-keyFigures');
  await expect(keyFigures).toContainText('Open pipeline');
  await expect(page.locator('#reports-teamSection')).toBeVisible();
  // The reader's own: the team's section goes.
  const mine = page.waitForResponse(
    (response) =>
      response.url().includes('/api/dashboard?scope=mine') && response.ok(),
  );
  await page.getByRole('button', { name: 'Mine', exact: true }).first().click();
  await mine;
  await expect(page.locator('#reports-teamSection')).toHaveCount(0);
  await expect(keyFigures).toContainText('Open pipeline');
  expect(errors).toEqual([]);
});

test('the forgot-password page answers a signed-out visitor', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const capability = (
    await (
      await page.request.get(`${api()}/authentication/capabilities`)
    ).json()
  ).data.passwordResetAvailable as boolean;
  await page.goto(`${origin}/main/forgot-password`);
  await expect(page.getByText('Forgot password', { exact: true })).toBeVisible({
    timeout: 90_000,
  });
  // Self-service reset as the server allows it: the form, or the way to an
  // administrator.
  if (capability)
    await expect(
      page.getByRole('button', { name: 'Send reset link' }),
    ).toBeVisible();
  else
    await expect(
      page.getByText(
        'Self-service password reset is not enabled. Contact an administrator to reset your password.',
      ),
    ).toBeVisible();
  await page.getByRole('link', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`^${origin}/main/login`, 'u'));
  expect(errors).toEqual([]);
});
