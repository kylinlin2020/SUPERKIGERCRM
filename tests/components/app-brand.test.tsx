import {
  TestI18nProvider,
  createTestI18nRuntime,
} from '@nocobase/i18n/testing';
import { render, screen } from '@testing-library/react';
import type { ReactElement, ReactNode } from 'react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';

import { AppBrand } from '../../client/layouts/components/app-brand.js';
import enUS from '../../client/locales/en-US.js';

// The header's brand: the SUPERKIGER wordmark, and the K mark alone when
// the sidebar is collapsed. Both are masks over the text colour.

const runtime = await createTestI18nRuntime({
  application: { namespace: '@nocobase/app-template-default', resources: enUS },
});

function Wrapper({ children }: { readonly children: ReactNode }): ReactElement {
  return (
    <TestI18nProvider runtime={runtime}>
      <MemoryRouter>{children}</MemoryRouter>
    </TestI18nProvider>
  );
}

describe('AppBrand', () => {
  it('links home with the wordmark, in the text colour', () => {
    render(<AppBrand />, { wrapper: Wrapper });
    const link = screen.getByRole('link', {
      name: enUS['navigation.brandHome'],
    });
    expect(link).toHaveAttribute('href', '/');
    expect(link.querySelector('svg')).toBeNull();
    // No images: the PNG is a mask over the current text colour, so one
    // drawing serves light and dark.
    expect(link.querySelector('img')).toBeNull();
    const mask = link.querySelector('span');
    expect(mask).toHaveClass('bg-current');
    expect(mask?.getAttribute('style')).toMatch(/aspect-ratio/);
    expect(link).not.toHaveTextContent('NocoCRM');
  });

  it('shows the mark alone when compact', () => {
    render(<AppBrand compact />, { wrapper: Wrapper });
    const link = screen.getByRole('link', {
      name: enUS['navigation.brandHome'],
    });
    expect(link.querySelector('span')).toHaveClass('size-6');
  });
});
