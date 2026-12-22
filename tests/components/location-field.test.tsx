import type { ApiCall } from '@nocobase/app-testing/client';
import { cleanup, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { crmText, renderCrm } from '../helpers/crm-client.js';

const { text } = await crmText();

// A record's location reads as one line, as an address is written, and is
// edited in a pop-up: a province found by name fills country and province,
// the city and street are typed, and all are saved together.

// The places a search finds and the provinces of a country, as the
// geography routes answer them; a save answers with what it was given.
const api = vi.fn((call: ApiCall): unknown => {
  if (call.method === 'GET' && call.path === 'geography/places')
    return {
      data: [{ country: 'CN', state: 'CN-32', label: 'Jiangsu, China' }],
    };
  if (
    call.method === 'GET' &&
    call.path === 'geography/subdivisions' &&
    call.query?.country === 'CN'
  )
    return {
      data: [
        { value: 'CN-32', label: 'Jiangsu' },
        { value: 'CN-33', label: 'Zhejiang' },
      ],
    };
  if (call.method === 'PATCH') return { data: {} };
  return undefined;
});

const { LocationField } =
  await import('../../client/components/crm/location-field.js');

const record = {
  id: 'lead-1',
  country: 'CN',
  state: 'CN-33',
  city: 'Hangzhou',
  address: '592 Linping Ave',
};

// A country's name is the CRM's own only for a few (regionNames), read with
// the browser's name as the default; the others are deliberately absent.
const options = { api, strictTranslations: false };

beforeEach(() => {
  api.mockClear();
});

describe('LocationField', () => {
  it('reads as an address is written in each language', async () => {
    const { container } = await renderCrm(
      <LocationField
        entity='leads'
        record={record}
        editable={false}
        label='Region'
        countries={['CN']}
      />,
      options,
    );
    // The region first, the street under it.
    await waitFor(() =>
      expect(container.textContent).toBe(
        'Hangzhou, Zhejiang, China592 Linping Ave',
      ),
    );
    cleanup();
    const { container: zh } = await renderCrm(
      <LocationField
        entity='leads'
        record={record}
        editable={false}
        label='Region'
        countries={['CN']}
      />,
      { ...options, locale: 'zh-CN' },
    );
    await waitFor(() =>
      expect(zh.textContent).toBe('中国 Zhejiang Hangzhou592 Linping Ave'),
    );
  });

  it('fills country and province from a search, and saves them all together', async () => {
    await renderCrm(
      <LocationField
        entity='leads'
        record={record}
        editable
        label='Region'
        countries={['CN']}
      />,
      options,
    );
    await userEvent.click(
      await screen.findByRole('button', { name: 'Region' }),
    );
    await userEvent.type(
      screen.getByRole('textbox', { name: text('regionSearch') }),
      'jiang',
    );
    await userEvent.click(
      await screen.findByRole('button', { name: 'Jiangsu, China' }),
    );
    const city = screen.getByRole('textbox', { name: text('fields.city') });
    await userEvent.clear(city);
    // Enter in the city saves, as an inline field does.
    await userEvent.type(city, 'Suzhou{Enter}');
    await waitFor(() =>
      expect(api).toHaveBeenCalledWith({
        method: 'PATCH',
        path: 'leads/lead-1',
        json: {
          country: 'CN',
          state: 'CN-32',
          city: 'Suzhou',
          address: '592 Linping Ave',
        },
      }),
    );
  });
});
