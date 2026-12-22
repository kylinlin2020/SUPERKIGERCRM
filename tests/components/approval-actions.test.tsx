import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it } from 'vitest';
import type { Metadata } from '../../client/components/crm/api.js';
import { ApprovalActions } from '../../client/components/crm/approval-actions.js';
import { renderCrm } from '../helpers/crm-client.js';

// An approval's steps (client/components/crm/approval-actions.tsx): the
// confirmation before submitting names the approver it goes to, from the
// CRM's users, which the record titles the page passes do not hold.

const person = (id: string, name: string) => ({
  id,
  name,
  roles: ['sales'],
  disabled: false,
  canApprove: false,
});
const metadata: Partial<Metadata> = {
  userId: 'rep',
  approve: false,
  settingsAccess: false,
  permissions: { approvals: { delete: false } } as Metadata['permissions'],
  users: [person('rep', 'Riley Rep'), person('manager', 'Morgan Manager')],
};

const draft = (approverId: string) => ({
  id: 'approval-1',
  name: 'Discount for Acme',
  status: 'draft',
  ownerId: 'rep',
  approverId,
});

it('names the approver in the confirmation before submitting', async () => {
  const user = userEvent.setup();
  await renderCrm(
    <ApprovalActions
      approval={draft('manager')}
      names={{ 'deal-1': 'Acme / Platform' }}
    />,
    { metadata },
  );
  await user.click(await screen.findByRole('button', { name: /submit/iu }));
  const dialog = await screen.findByRole('dialog');
  expect(
    await within(dialog).findByText(
      /It goes to Morgan Manager for a decision/u,
    ),
  ).toBeTruthy();
});

it('falls back to the word for an approver who is not listed', async () => {
  const user = userEvent.setup();
  await renderCrm(<ApprovalActions approval={draft('gone')} names={{}} />, {
    metadata,
  });
  await user.click(await screen.findByRole('button', { name: /submit/iu }));
  const dialog = await screen.findByRole('dialog');
  expect(
    await within(dialog).findByText(/It goes to Approver for a decision/u),
  ).toBeTruthy();
});
