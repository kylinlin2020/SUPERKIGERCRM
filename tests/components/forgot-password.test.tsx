import type { ApiCall } from '@nocobase/app-testing/client';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import ForgotPasswordPage from '../../client/pages/auth/forgot-password.js';
import enUS from '../../client/locales/system/en-US.js';
import zhCN from '../../client/locales/system/zh-CN.js';
import { renderCrm } from '../helpers/crm-client.js';

// The forgot-password page (client/pages/auth/forgot-password.tsx): it asks
// the server whether self-service reset is on, then either takes an email
// and asks the authentication client to send the link, or says to ask an
// administrator; a failed check offers to try again.

// What the server says of password reset, by test.
let capability: unknown;
const api = vi.fn((call: ApiCall): unknown =>
  call.method === 'GET' && call.path === 'authentication/capabilities'
    ? capability
    : undefined,
);
const requestPasswordReset = vi.fn(async () => ({ data: { status: true } }));

beforeEach(() => {
  capability = { data: { passwordResetAvailable: true } };
  api.mockClear();
  requestPasswordReset.mockClear();
});

const renderPage = (locale: 'en-US' | 'zh-CN' = 'en-US') =>
  renderCrm(<ForgotPasswordPage />, {
    route: '/forgot-password',
    locale,
    user: null,
    api,
    auth: { requestPasswordReset },
  });

describe('forgot password', () => {
  it('sends the reset link to the email given and says it went', async () => {
    const user = userEvent.setup();
    await renderPage();
    expect(
      await screen.findByText(enUS['auth.forgotDescription']),
    ).toBeVisible();
    await user.type(
      await screen.findByLabelText(enUS['auth.email']),
      'riley@example.com',
    );
    await user.click(
      screen.getByRole('button', { name: enUS['auth.sendResetLink'] }),
    );
    expect(await screen.findByText(enUS['auth.resetSent'])).toBeVisible();
    expect(requestPasswordReset).toHaveBeenCalledTimes(1);
    expect(requestPasswordReset.mock.calls[0]).toEqual([
      {
        email: 'riley@example.com',
        redirectTo: expect.stringMatching(/\/main\/reset-password$/u),
      },
      { throw: true },
    ]);
    // The way back to signing in.
    expect(
      screen.getByRole('link', { name: enUS['auth.signIn'] }),
    ).toHaveAttribute('href', '/login');
  });

  it('tells the reader to ask an administrator while self-service reset is off', async () => {
    capability = { data: { passwordResetAvailable: false } };
    await renderPage();
    expect(
      await screen.findByText(enUS['auth.passwordResetUnavailable']),
    ).toBeVisible();
    expect(screen.queryByLabelText(enUS['auth.email'])).toBeNull();
    expect(screen.queryByText(enUS['auth.forgotDescription'])).toBeNull();
    expect(requestPasswordReset).not.toHaveBeenCalled();
  });

  it('offers to check again when the check fails, and shows the form once it answers', async () => {
    const user = userEvent.setup();
    capability = Response.json(
      { error: { message: 'Unavailable' } },
      { status: 503 },
    );
    await renderPage();
    expect(
      await screen.findByText(enUS['auth.capabilityLoadFailed']),
    ).toBeVisible();
    capability = { data: { passwordResetAvailable: true } };
    await user.click(screen.getByRole('button', { name: enUS['auth.retry'] }));
    expect(await screen.findByLabelText(enUS['auth.email'])).toBeVisible();
    await waitFor(() =>
      expect(
        api.mock.calls.filter(
          ([call]) => call.path === 'authentication/capabilities',
        ),
      ).toHaveLength(2),
    );
  });

  it('reads in Chinese for a Chinese reader', async () => {
    await renderPage('zh-CN');
    expect(await screen.findByText(zhCN['auth.forgotTitle'])).toBeVisible();
    expect(
      await screen.findByRole('button', { name: zhCN['auth.sendResetLink'] }),
    ).toBeVisible();
  });
});
