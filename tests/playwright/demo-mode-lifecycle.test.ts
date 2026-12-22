import { expect, test, type Page } from '@playwright/test';
import { demoCounts } from '../helpers/demo-counts.js';
import { demoAdminUsername, setDemoLocale } from './support/demo-mode.js';

// Destructive lifecycle verification is restricted to the isolated local copy.
const origin = process.env.DEMO_TEST_ORIGIN;
const local =
  origin && ['127.0.0.1', 'localhost'].includes(new URL(origin).hostname);
test.skip(
  !local || process.env.DEMO_TEST_LIFECYCLE !== 'true',
  'Requires an explicitly enabled local demo copy.',
);

// The plugin's Demo data page is read-only for every account: it reports
// the state and the daily reset, and offers no data operation, which an
// administrator runs through the API (or `pnpm nocobase demo-mode data`).
const expectReadOnlyPage = async (page: Page) => {
  for (const name of ['重置', '清空', '生成'])
    await expect(page.getByRole('button', { name, exact: true })).toHaveCount(
      0,
    );
};

test('reset regenerates the existing story, preserves sessions and leaves business writes blocked', async ({
  page,
  context,
  playwright,
}) => {
  test.setTimeout(600_000);
  const api = `${origin}/main/api`;
  const sales = await playwright.request.newContext();
  expect(
    (
      await sales.post(`${api}/demoMode/accounts/wangxiaofang/signIn`, {
        headers: { Origin: origin! },
      })
    ).status(),
  ).toBe(200);
  expect(
    (
      await context.request.post(
        `${api}/demoMode/accounts/${demoAdminUsername}/signIn`,
        {
          headers: { Origin: origin! },
        },
      )
    ).status(),
  ).toBe(200);
  await setDemoLocale(context.request, origin!, 'zh-CN');
  const before = (
    await (await context.request.get(`${api}/leads`)).json()
  ).data.map((row: { id: string }) => row.id);
  const accountsBefore = (
    await (await context.request.get(`${api}/demoMode/accounts`)).json()
  ).data
    .map((account: { username: string }) => account.username)
    .sort();
  const status = async () =>
    (
      await (
        await context.request.get(`${api}/demoMode/data`, { maxRetries: 2 })
      ).json()
    ).data;
  const failures: string[] = [];
  page.on('pageerror', (e) => failures.push(e.message));
  await page.goto(`${origin}/main/settings/demo-data`);
  await expect(page.getByText('每日重置', { exact: true })).toBeVisible({
    timeout: 90_000,
  });
  await expectReadOnlyPage(page);
  expect(
    (
      await context.request.post(`${api}/demoMode/data/reset`, {
        headers: { Origin: origin! },
        data: {},
      })
    ).status(),
  ).toBe(200);
  await expect
    .poll(
      async () => {
        const data = await status();
        expect(data.failure).toBeNull();
        return data.state;
      },
      { timeout: 240_000, intervals: [500, 1000] },
    )
    .toBe('ready');
  await page.reload();
  await expect(page.getByText('已就绪', { exact: true })).toBeVisible({
    timeout: 90_000,
  });
  const after = (
    await (await context.request.get(`${api}/leads?pageSize=100`)).json()
  ).data;
  // The Chinese dataset, as the reset regenerates it.
  const expected = demoCounts('zh-CN');
  expect(after).toHaveLength(expected.crmLeads);
  expect(after.every((row: { id: string }) => !before.includes(row.id))).toBe(
    true,
  );
  expect((await sales.get(`${api}/leads`)).status()).toBe(200);
  expect(
    (
      await sales.post(`${api}/demoMode/data/reset`, {
        headers: { Origin: origin! },
        data: {},
      })
    ).status(),
  ).toBe(403);
  const blocked = await context.request.post(`${api}/leads`, {
    headers: { Origin: origin! },
    data: { name: 'Forbidden' },
  });
  expect(blocked.status()).toBe(400);
  expect((await blocked.json()).error.reason).toBe('DEMO_READ_ONLY');
  expect(
    (await (await context.request.get(`${api}/demoMode/accounts`)).json()).data
      .map((account: { username: string }) => account.username)
      .sort(),
  ).toEqual(accountsBefore);
  const firstCounts = (await status()).counts;
  // A second reset must work too, without losing identities or leaking old rows.
  expect(
    (
      await context.request.post(`${api}/demoMode/data/reset`, {
        headers: { Origin: origin! },
        data: { language: 'zh-CN' },
      })
    ).status(),
  ).toBe(200);
  await expect
    .poll(
      async () => {
        const data = await status();
        expect(data.failure).toBeNull();
        return data.state;
      },
      { timeout: 240_000, intervals: [500, 1000] },
    )
    .toBe('ready');
  const secondCounts = (await status()).counts;
  expect(secondCounts).toEqual(firstCounts);
  expect(secondCounts).toMatchObject(expected);
  expect((await sales.get(`${api}/leads`)).status()).toBe(200);
  expect(failures).toEqual([]);
  await page.screenshot({
    path: 'storage/demo-mode-verification/reset-success.png',
    fullPage: true,
  });
  await sales.dispose();
});

test('clear keeps its administrator signed in and able to generate the dataset again', async ({
  page,
  context,
  playwright,
}) => {
  test.setTimeout(300_000);
  const api = `${origin}/main/api`;
  expect(
    (
      await context.request.post(
        `${api}/demoMode/accounts/${demoAdminUsername}/signIn`,
        {
          headers: { Origin: origin! },
        },
      )
    ).status(),
  ).toBe(200);
  await setDemoLocale(context.request, origin!, 'zh-CN');
  await page.goto(`${origin}/main/settings/demo-data?tab=schedule`);
  await expect(page.getByText('每日重置', { exact: true })).toBeVisible({
    timeout: 90_000,
  });
  await expect(page.getByText('已就绪', { exact: true })).toBeVisible();
  await expectReadOnlyPage(page);
  expect(
    (
      await context.request.post(`${api}/demoMode/data/clear`, {
        headers: { Origin: origin! },
        data: {},
        timeout: 180_000,
      })
    ).status(),
  ).toBe(200);
  expect(
    (await context.request.get(`${api}/demoMode/configuration`)).status(),
  ).toBe(200);
  const empty = await context.request.get(`${api}/leads`);
  expect(empty.status()).toBe(200);
  expect((await empty.json()).data).toEqual([]);
  const accountsAfterClear = (
    await (await context.request.get(`${api}/demoMode/accounts`)).json()
  ).data as { username: string }[];
  expect(
    accountsAfterClear.some(
      (account) => account.username === demoAdminUsername,
    ),
  ).toBe(true);
  // The preserved administrator remains enterable without dataset records.
  const fresh = await playwright.request.newContext();
  expect(
    (
      await fresh.post(`${api}/demoMode/accounts/${demoAdminUsername}/signIn`, {
        headers: { Origin: origin! },
      })
    ).status(),
  ).toBe(200);
  expect((await fresh.get(`${api}/demoMode/data`)).status()).toBe(200);
  await fresh.dispose();
  expect(
    (
      await context.request.post(`${api}/demoMode/data/import`, {
        headers: { Origin: origin! },
        data: { language: 'zh-CN' },
      })
    ).status(),
  ).toBe(200);
  await expect
    .poll(
      async () => {
        const data = (
          await (
            await context.request.get(`${api}/demoMode/data`, { maxRetries: 2 })
          ).json()
        ).data;
        expect(data.failure).toBeNull();
        return data.state;
      },
      { timeout: 180_000, intervals: [500, 1000] },
    )
    .toBe('ready');
  await page.reload();
  await expect(page.getByText('已就绪', { exact: true })).toBeVisible({
    timeout: 90_000,
  });
  expect(
    (
      await (await context.request.get(`${api}/demoMode/accounts`)).json()
    ).data.map((account: { username: string }) => account.username),
  ).toEqual(expect.arrayContaining([demoAdminUsername, 'wangxiaofang']));
  await page.screenshot({
    path: 'storage/demo-mode-verification/beta2-clear-regenerate.png',
    fullPage: true,
  });
});
