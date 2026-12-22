import { expect } from 'vitest';
import { requestOverriddenApiRoutesAnonymously } from '@nocobase/app-testing/server';
import { createStandaloneAppTest } from '../helpers/standalone-app.js';

// Every route under `server/overrides/`, started the way `pnpm start` starts it.
const test = createStandaloneAppTest();

// Overrides that answer without sign-in on purpose, such as a sign-up route: `'POST /auth/sign-up/email'`.
const publicRoutes: readonly string[] = [];

test('every overridden route requires sign-in', async ({ testApp }) => {
  // An override authenticates before anything else, so an anonymous request is refused whatever else is wrong with it.
  const answered = await requestOverriddenApiRoutesAnonymously(testApp);
  expect(
    answered.filter(
      ({ method, path, status }) =>
        status !== 401 && !publicRoutes.includes(`${method} ${path}`),
    ),
  ).toEqual([]);
});
