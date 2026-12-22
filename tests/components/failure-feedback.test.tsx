import type { ApiCall } from '@nocobase/app-testing/client';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it, vi } from 'vitest';
import type { Metadata } from '../../client/components/crm/api.js';
import { renderCrm } from '../helpers/crm-client.js';

// What a form or confirmation shows when its save is refused: the reason in
// place, the dialog left open to retry, nothing changed behind it.

// Whether a save is refused, for a reason the CRM has no words for, or
// taken; a company's signals, as the Watch button reads them.
let refuse = false;
const api = vi.fn((call: ApiCall): unknown => {
  if (call.method === 'GET' && call.path === 'companies/c1/signals')
    return {
      data: { canEdit: true, watched: false, available: true, signals: [] },
    };
  if (call.method === 'GET') return undefined;
  return refuse
    ? Response.json(
        { error: { reason: 'SOMETHING_NEW', domain: 'crm' } },
        { status: 409 },
      )
    : { data: {} };
});
// The approvals' delete is the reader's; the rest is the fixture's sales rep.
const metadata = {
  permissions: {
    approvals: { delete: { fields: '*' } },
  } as unknown as Metadata['permissions'],
};

const { ApprovalActions } =
  await import('../../client/components/crm/approval-actions.js');
const { InlineField } = await import('../../client/components/crm/inline.js');
const { ImportDialog } =
  await import('../../client/components/crm/import-export.js');
const { WatchButton } =
  await import('../../client/components/crm/company-signals.js');

const options = { api, metadata };
// A reason the CRM has no words for renders a key no namespace owns, which
// the strict runtime would fail before the fallback shows.
const unworded = { ...options, strictTranslations: false };
// What was sent other than a read.
const writes = () =>
  api.mock.calls.map(([call]) => call).filter((call) => call.method !== 'GET');
const SERVER_ERROR = /Something went wrong\. Please try again\./u;

beforeEach(() => {
  refuse = false;
  api.mockClear();
});

it('keeps the delete confirmation open with the reason it was refused', async () => {
  refuse = true;
  const onDeleted = vi.fn();
  const user = userEvent.setup();
  await renderCrm(
    <ApprovalActions
      approval={{ id: 'a1', name: 'Discount', status: 'draft', ownerId: 'rep' }}
      names={{}}
      withDelete
      onDeleted={onDeleted}
    />,
    unworded,
  );
  await user.click(await screen.findByRole('button', { name: /delete/iu }));
  const dialog = await screen.findByRole('dialog');
  await user.click(within(dialog).getByRole('button', { name: 'Confirm' }));
  expect(await within(dialog).findByText(SERVER_ERROR)).toBeTruthy();
  expect(screen.getByRole('dialog')).toBe(dialog);
  expect(onDeleted).not.toHaveBeenCalled();
});

it('says an in-place save failed even for a reason it has no words for', async () => {
  refuse = true;
  const user = userEvent.setup();
  await renderCrm(
    <InlineField
      entity='leads'
      record={{ id: 'l1', name: 'Ada' }}
      field={{ key: 'name', type: 'text' }}
      editable
      label='Name'
    />,
    unworded,
  );
  await user.dblClick(await screen.findByRole('button', { name: 'Name' }));
  const input = screen.getByRole('textbox', { name: 'Name' });
  await user.clear(input);
  await user.type(input, 'Ada Lovelace{Enter}');
  expect(await screen.findByText(SERVER_ERROR)).toBeTruthy();
});

it('does not save on the Enter that confirms an input method candidate', async () => {
  const user = userEvent.setup();
  await renderCrm(
    <InlineField
      entity='leads'
      record={{ id: 'l1', name: 'Ada' }}
      field={{ key: 'name', type: 'text' }}
      editable
      label='Name'
    />,
    options,
  );
  await user.dblClick(await screen.findByRole('button', { name: 'Name' }));
  const input = screen.getByRole('textbox', { name: 'Name' });
  fireEvent.change(input, { target: { value: '艾达' } });
  fireEvent.keyDown(input, { key: 'Enter', isComposing: true });
  expect(writes()).toEqual([]);
  fireEvent.keyDown(input, { key: 'Enter' });
  await waitFor(() =>
    expect(writes()).toEqual([
      { method: 'PATCH', path: 'leads/l1', json: { name: '艾达' } },
    ]),
  );
});

it('previews each value under its own column and words a bad file', async () => {
  const user = userEvent.setup();
  await renderCrm(<ImportDialog entity='leads' onClose={vi.fn()} />, options);
  const picker = await screen.findByLabelText('Import CSV');
  await user.upload(
    picker,
    new File(['name,phone,email\nAda,,ada@example.com\n'], 'leads.csv', {
      type: 'text/csv',
    }),
  );
  const table = await screen.findByRole('table');
  const [head, row] = within(table).getAllByRole('row');
  const columns = within(head).getAllByRole('columnheader');
  const cells = within(row).getAllByRole('cell');
  expect(columns).toHaveLength(3);
  expect(cells.map((c) => c.textContent)).toEqual([
    'Ada',
    '',
    'ada@example.com',
  ]);

  await user.upload(
    picker,
    new File(['name,unknown\nAda,1\n'], 'bad.csv', { type: 'text/csv' }),
  );
  expect(
    await screen.findByText(/Each column header must be a field key/u),
  ).toBeTruthy();
  expect(screen.queryByRole('table')).toBeNull();
});

it('tells why watching a company did not change', async () => {
  refuse = true;
  const user = userEvent.setup();
  const rendered = await renderCrm(<WatchButton companyId='c1' />, unworded);
  const button = await screen.findByRole('button', { name: /watch/iu });
  await user.click(button);
  await waitFor(() =>
    expect(rendered.toasts().map((t) => t.title)).toContainEqual(
      expect.stringMatching(SERVER_ERROR),
    ),
  );
  expect(button.getAttribute('aria-pressed')).toBe('false');
});
