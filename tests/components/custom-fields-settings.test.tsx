import type { ApiCall } from '@nocobase/app-testing/client';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Metadata } from '../../client/components/crm/api.js';
import CustomFieldsPage from '../../client/pages/settings/custom-fields.js';
import { crmText, renderCrm } from '../helpers/crm-client.js';

// Settings → Custom fields: each object's fields in a table, added and
// edited in a dialog and saved as the whole list.
const { text } = await crmText();
const region = {
  key: 'cf_region01',
  label: 'Region',
  type: 'select',
  options: ['North', 'South'],
};
const api = vi.fn((call: ApiCall): unknown =>
  call.method === 'PUT' && call.path === 'customFields'
    ? { data: { companies: [region], contacts: [] } }
    : undefined,
);
const saves = () =>
  api.mock.calls
    .map(([call]) => call)
    .filter((call) => call.method === 'PUT' && call.path === 'customFields');
const renderPage = () =>
  renderCrm(<CustomFieldsPage />, {
    api,
    metadata: {
      customFields: { companies: [region], contacts: [] },
      definitions: {
        companies: {
          fields: [
            { key: 'name', type: 'text' },
            { key: 'website', type: 'url' },
          ],
        },
      },
    } as unknown as Partial<Metadata>,
  });

beforeEach(() => {
  api.mockClear();
});

describe('the custom fields settings', () => {
  it('lists the fields and adds one to the end of the list', async () => {
    renderPage();
    const row = (await screen.findByText('Region')).closest('tr')!;
    expect(within(row).getByText(/North, South/)).toBeTruthy();
    await userEvent.click(
      screen.getByRole('button', { name: text('customFields.add') }),
    );
    const dialog = await screen.findByRole('dialog');
    // A name is asked for before anything is sent.
    await userEvent.click(
      within(dialog).getByRole('button', { name: text('save') }),
    );
    expect(await within(dialog).findByText(text('requiredField'))).toBeTruthy();
    expect(saves()).toEqual([]);
    // A name another field has is refused too, ignoring case.
    const name = within(dialog).getByLabelText(text('customFields.label'), {
      exact: false,
    });
    await userEvent.type(name, 'region');
    await userEvent.click(
      within(dialog).getByRole('button', { name: text('save') }),
    );
    expect(
      await within(dialog).findByText(
        text('customFields.errors.duplicateLabel'),
      ),
    ).toBeTruthy();
    // And so is the name of one of the object's own fields.
    await userEvent.clear(name);
    await userEvent.type(name, text('fields.website'));
    await userEvent.click(
      within(dialog).getByRole('button', { name: text('save') }),
    );
    expect(
      await within(dialog).findByText(text('customFields.errors.builtInLabel')),
    ).toBeTruthy();
    await userEvent.clear(name);
    await userEvent.type(name, 'Employees');
    await userEvent.click(
      within(dialog).getByRole('button', { name: text('save') }),
    );
    await waitFor(() => expect(saves()).toHaveLength(1));
    const sent = saves()[0]!.json as { companies: Record<string, unknown>[] };
    expect(sent.companies[0]).toEqual(region);
    expect(sent.companies[1]).toMatchObject({
      label: 'Employees',
      type: 'text',
    });
    expect(String(sent.companies[1]!.key)).toMatch(/^cf_[a-z0-9]{8}$/);
  });

  it('turns a field off from its actions, keeping it in the list', async () => {
    renderPage();
    const row = (await screen.findByText('Region')).closest('tr')!;
    await userEvent.click(
      within(row).getByRole('button', { name: text('customFields.actions') }),
    );
    await userEvent.click(
      await screen.findByRole('menuitem', {
        name: text('customFields.turnOff'),
      }),
    );
    await waitFor(() => expect(saves()).toHaveLength(1));
    expect(saves()[0]!.json).toEqual({
      companies: [{ ...region, archived: true }],
    });
  });
});

describe('deleting a custom field', () => {
  it('asks first, saying how many values go', async () => {
    const off = region;
    const deletes = vi.fn((call: ApiCall): unknown => {
      if (call.path === `customFields/companies/${region.key}/usage`)
        return { data: { count: 3 } };
      if (call.method === 'DELETE')
        return {
          data: { companies: [{ ...off, deleted: true }], contacts: [] },
        };
      return undefined;
    });
    renderCrm(<CustomFieldsPage />, {
      api: deletes,
      metadata: {
        customFields: { companies: [off], contacts: [] },
      } as unknown as Partial<Metadata>,
    });
    const row = (await screen.findByText('Region')).closest('tr')!;
    await userEvent.click(
      within(row).getByRole('button', { name: text('customFields.actions') }),
    );
    await userEvent.click(
      await screen.findByRole('menuitem', {
        name: text('customFields.delete'),
      }),
    );
    const dialog = await screen.findByRole('alertdialog');
    expect(
      await within(dialog).findByText(
        text('customFields.deleteHint', { count: 3 }),
      ),
    ).toBeTruthy();
    await userEvent.click(
      within(dialog).getByRole('button', { name: text('customFields.delete') }),
    );
    await waitFor(() =>
      expect(
        deletes.mock.calls.some(
          ([call]) =>
            call.method === 'DELETE' &&
            call.path === `customFields/companies/${region.key}`,
        ),
      ).toBe(true),
    );
  });
});
