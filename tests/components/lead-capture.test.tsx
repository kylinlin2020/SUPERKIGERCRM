import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import type { Field, Metadata } from '../../client/components/crm/api.js';
import { definitions } from '../../server/providers/crm/schema.js';
import { renderCrm } from '../helpers/crm-client.js';

// The AI's lead review checks the required fields of the form it shows. A
// field the server fills in (readOnly) or keeps (serverOwned) is never asked
// for, so it does not make a lead look incomplete.

const { LeadCaptureDialog } =
  await import('../../client/components/crm/lead-capture.js');

const serverKept: Field = {
  key: 'serverKept',
  type: 'text',
  required: true,
  serverOwned: true,
};
const serverFilled: Field = {
  key: 'serverFilled',
  type: 'text',
  required: true,
  readOnly: true,
};
const metadata = {
  definitions: {
    ...definitions,
    leads: {
      ...definitions.leads,
      fields: [...definitions.leads.fields, serverKept, serverFilled],
    },
  },
  permissions: {
    leads: { create: { fields: '*' }, update: { fields: '*' } },
  } as unknown as Metadata['permissions'],
};
const api = vi.fn((call: { method: string; path: string }): unknown => {
  if (call.method === 'POST' && call.path === 'leads/capture')
    return {
      data: {
        leads: [
          {
            input: { name: 'Ada', source: 'website' },
            uncertain: [],
            duplicates: [],
          },
        ],
      },
    };
  return undefined;
});

it('does not count a field the server fills in or keeps as missing', async () => {
  const user = userEvent.setup();
  await renderCrm(
    <LeadCaptureDialog
      draft='Ada, a website lead'
      onDraft={vi.fn()}
      onClose={vi.fn()}
      onForm={vi.fn()}
    />,
    // Option values without a word of the CRM's (a headcount band) read as
    // themselves.
    { api, metadata, strictTranslations: false },
  );
  await user.click(screen.getByRole('button', { name: 'AI organise' }));
  const create = await screen.findByRole('button', { name: 'Create lead' });
  // The genuinely required fields (name, source) are filled: the lead is
  // ready even though the server's fields are empty.
  await waitFor(() => expect(create).toBeEnabled());
});
