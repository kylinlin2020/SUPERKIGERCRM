import type { ApiCall } from '@nocobase/app-testing/client';
import { cleanup, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderCrm } from '../helpers/crm-client.js';

// A country and its province are picked from lists that narrow as the name
// is typed, and cleared with a button; Taiwan, Hong Kong and Macao are named
// as parts of China, by the CRM's own words rather than the browser's.

// A country's provinces, as the geography route answers them.
const api = vi.fn((call: ApiCall): unknown =>
  call.method === 'GET' &&
  call.path === 'geography/subdivisions' &&
  call.query?.country === 'CN'
    ? {
        data: [
          { value: 'CN-32', label: 'Jiangsu' },
          { value: 'CN-33', label: 'Zhejiang' },
          { value: 'CN-44', label: 'Guangdong' },
        ],
      }
    : undefined,
);
// A country's name is the CRM's own only for a few (regionNames), read with
// the browser's name as the default; the others are deliberately absent.
const answers = { api, strictTranslations: false };

const { CountryChoice, CountryLabel, SubdivisionChoice } =
  await import('../../client/components/crm/geography.js');

const codes = ['CN', 'DE', 'HK', 'MO', 'TW', 'US'];

beforeEach(() => {
  api.mockClear();
});

describe('country names', () => {
  it('names Taiwan, Hong Kong and Macao as parts of China', async () => {
    const { container } = await renderCrm(
      <>
        <CountryLabel code='TW' />|<CountryLabel code='HK' />|
        <CountryLabel code='MO' />|<CountryLabel code='DE' />
      </>,
      answers,
    );
    expect(container.textContent).toBe(
      'Taiwan, China|Hong Kong, China|Macao, China|Germany',
    );
    cleanup();
    const { container: zh } = await renderCrm(
      <>
        <CountryLabel code='TW' />|<CountryLabel code='HK' />|
        <CountryLabel code='MO' />|<CountryLabel code='DE' />
      </>,
      { ...answers, locale: 'zh-CN' },
    );
    expect(zh.textContent).toBe('中国台湾|中国香港|中国澳门|德国');
  });
});

describe('CountryChoice', () => {
  it('narrows the countries as a name is typed and picks one', async () => {
    const onChange = vi.fn();
    await renderCrm(
      <CountryChoice
        label='Country'
        value=''
        codes={codes}
        onChange={onChange}
      />,
      answers,
    );
    const input = screen.getByRole('combobox', { name: 'Country' });
    await userEvent.type(input, 'chin');
    const options = await screen.findAllByRole('option');
    expect(options.map((option) => option.textContent)).toEqual([
      'China',
      'Hong Kong, China',
      'Macao, China',
      'Taiwan, China',
    ]);
    await userEvent.click(
      screen.getByRole('option', { name: 'Taiwan, China' }),
    );
    expect(onChange).toHaveBeenCalledWith('TW');
  });

  it('shows the chosen country and clears it', async () => {
    const onChange = vi.fn();
    await renderCrm(
      <CountryChoice
        label='Country'
        value='HK'
        codes={codes}
        onChange={onChange}
      />,
      { ...answers, locale: 'zh-CN' },
    );
    expect(screen.getByRole('combobox', { name: 'Country' })).toHaveValue(
      '中国香港',
    );
    await userEvent.click(screen.getByRole('button', { name: '清除选择' }));
    expect(onChange).toHaveBeenCalledWith('');
  });
});

describe('SubdivisionChoice', () => {
  it('waits for a country, then searches its provinces', async () => {
    const onChange = vi.fn();
    // The form the choice sits in, whose country is chosen after it.
    function Form() {
      const [country, setCountry] = useState('');
      return (
        <>
          <button type='button' onClick={() => setCountry('CN')}>
            China
          </button>
          <SubdivisionChoice
            label='Province'
            value=''
            country={country}
            onChange={onChange}
          />
        </>
      );
    }
    await renderCrm(<Form />, answers);
    const empty = screen.getByRole('combobox', { name: 'Province' });
    expect(empty).toBeDisabled();
    expect(empty).toHaveAttribute('placeholder', 'Select a country first');
    await userEvent.click(screen.getByRole('button', { name: 'China' }));
    const input = screen.getByRole('combobox', { name: 'Province' });
    await userEvent.type(input, 'zhe');
    expect(
      (await screen.findAllByRole('option')).map((o) => o.textContent),
    ).toEqual(['Zhejiang']);
    await userEvent.click(screen.getByRole('option', { name: 'Zhejiang' }));
    expect(onChange).toHaveBeenCalledWith('CN-33');
  });
});
