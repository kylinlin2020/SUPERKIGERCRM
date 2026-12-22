import { fireEvent, screen, waitFor } from '@testing-library/react';
import { useLocation } from 'react-router';
import { describe, it, expect, vi } from 'vitest';
import type { ReactElement } from 'react';
import { RecordLink } from '../../client/components/crm/common.js';
import { RecordDrawerContext } from '../../client/components/crm/record-drawer.js';
import { renderCrm } from '../helpers/crm-client.js';

const record = { id: 'acc-1', name: 'Acme' };

function Where(): ReactElement {
  return <p data-testid='where'>{useLocation().pathname}</p>;
}

describe('RecordLink', () => {
  it('navigates like a plain link where no drawer is available', async () => {
    await renderCrm(
      <>
        <RecordLink entity='companies' record={record} />
        <Where />
      </>,
    );
    const link = await screen.findByRole('link', { name: /Acme/ });
    expect(link).toHaveAttribute('href', '/companies/acc-1');
    fireEvent.click(link);
    await waitFor(() =>
      expect(screen.getByTestId('where')).toHaveTextContent('/companies/acc-1'),
    );
  });

  it('opens the drawer on a plain click and keeps the href for new tabs', async () => {
    const open = vi.fn();
    await renderCrm(
      <RecordDrawerContext.Provider
        value={{ open, close: vi.fn(), inDrawer: false }}
      >
        <RecordLink entity='companies' record={record} />
        <Where />
      </RecordDrawerContext.Provider>,
    );
    const link = await screen.findByRole('link', { name: /Acme/ });
    expect(link).toHaveAttribute('href', '/companies/acc-1');
    fireEvent.click(link);
    expect(open).toHaveBeenCalledWith('companies', 'acc-1');
    // The page did not navigate: the drawer took the click.
    expect(screen.getByTestId('where')).toHaveTextContent('/');
    // A modified click is the browser's (new tab): the drawer stays out.
    fireEvent.click(link, { metaKey: true });
    expect(open).toHaveBeenCalledTimes(1);
  });
});
