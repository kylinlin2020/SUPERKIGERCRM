import { ApiClientError } from '@nocobase/app-client';
import type { ApiCall } from '@nocobase/app-testing/client';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it, vi } from 'vitest';
import { defaultSettings } from '../../server/providers/crm/schema.js';
import { renderCrm } from '../helpers/crm-client.js';

// A dialog opened after an earlier failure opens clean; when its own confirm
// fails, the reason shows once, in the dialog, not again behind it.

const { default: GuidancePage } =
  await import('../../client/pages/crm-guidance.js');
const { StageField } = await import('../../client/components/crm/reasons.js');

// Every save is refused with a reason the CRM has no wording for; the
// settings read are the shipped ones.
const api = vi.fn((call: ApiCall): unknown => {
  if (call.method === 'GET' && call.path === 'systemSettings')
    return { data: defaultSettings };
  if (call.method !== 'GET')
    return Response.json(
      { error: { reason: 'SOMETHING_NEW', domain: 'crm' } },
      { status: 409 },
    );
  return undefined;
});
const options = {
  api,
  // The refusal's own reason has no wording; the fallback shows instead.
  strictTranslations: false,
};
const SERVER_ERROR = /Something went wrong\. Please try again\./u;
const refusal = (): ApiClientError =>
  new ApiClientError('failed', {
    status: 409,
    payload: { error: { reason: 'SOMETHING_NEW', domain: 'crm' } },
    method: 'PUT',
    url: '/api/x',
  });

beforeEach(() => {
  api.mockClear();
});

it('opens the restore confirmation without the failed save before it', async () => {
  const user = userEvent.setup();
  await renderCrm(<GuidancePage />, options);
  const box = await screen.findByRole('textbox', { name: 'Business guidance' });
  await user.clear(box);
  await user.type(box, 'Our own guidance');
  await user.click(screen.getByRole('button', { name: 'Save' }));
  expect(await screen.findByText(SERVER_ERROR)).toBeTruthy();

  await user.click(screen.getByRole('button', { name: 'Restore the default' }));
  const dialog = await screen.findByRole('dialog');
  expect(within(dialog).queryByText(SERVER_ERROR)).toBeNull();
  expect(screen.queryByText(SERVER_ERROR)).toBeNull();

  await user.click(
    within(dialog).getByRole('button', { name: 'Restore the default' }),
  );
  expect(await within(dialog).findByText(SERVER_ERROR)).toBeTruthy();
  expect(screen.getAllByText(SERVER_ERROR)).toHaveLength(1);
  expect((box as HTMLTextAreaElement).value).toBe('Our own guidance');
});

it('opens the reason dialog without an earlier stage change failure', async () => {
  const user = userEvent.setup();
  const onSave = vi.fn().mockRejectedValue(refusal());
  await renderCrm(
    <StageField
      entity='opportunities'
      record={{ id: 'o1', stage: 'contact' }}
      field='stage'
      editable
      title='Acme / Platform'
      onSave={onSave}
    />,
    options,
  );
  await user.click(await screen.findByRole('button', { name: 'Stage' }));
  await user.click(await screen.findByRole('menuitem', { name: /Proposal/u }));
  expect(await screen.findByText(SERVER_ERROR)).toBeTruthy();

  await user.click(screen.getByRole('button', { name: 'Stage' }));
  await user.click(await screen.findByRole('menuitem', { name: /Paused/u }));
  const dialog = await screen.findByRole('dialog');
  expect(screen.queryByText(SERVER_ERROR)).toBeNull();

  await user.click(within(dialog).getAllByRole('combobox')[0]);
  await user.click((await screen.findAllByRole('option'))[1]);
  await user.click(within(dialog).getByRole('button', { name: 'Confirm' }));
  expect(await within(dialog).findByText(SERVER_ERROR)).toBeTruthy();
  expect(screen.getAllByText(SERVER_ERROR)).toHaveLength(1);
});
