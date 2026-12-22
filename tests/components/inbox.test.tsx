import notificationInApp from '@nocobase/app-plugin-notification-in-app/client';
import { renderWithApp } from '@nocobase/app-testing/client';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import metadata from '../../package.json' with { type: 'json' };
import enUS from '../../client/locales/en-US.js';

// The CRM's /inbox (client/pages/inbox.tsx): the in-app notification plugin's
// inbox page, since template 2.0.0-beta.7, with the CRM's registry and
// source. The AI's suggestions are left out here (their registry is the
// plugin's notifications alone), so the page lists the plugin's messages.

vi.mock('../../client/components/crm/inbox-decisions.js', async () => {
  const { infoCategory } =
    await import('@nocobase/app-plugin-notification-in-app/client');
  return {
    useCrmInboxRegistry: () => ({
      registry: { renderers: [], feeds: [], categories: [infoCategory] },
      key: 'notifications',
    }),
  };
});

const { default: InboxPage } = await import('../../client/pages/inbox.js');

const messages = [
  {
    id: 'm1',
    deliveryId: 'd1',
    notificationId: 'n1',
    title: 'Weekly report is ready',
    body: 'The sales report for week 40 is ready.',
    createdAt: '2026-10-01T08:00:00.000Z',
  },
  {
    id: 'm2',
    deliveryId: 'd2',
    notificationId: 'n2',
    title: 'Backup finished',
    body: 'All databases were backed up.',
    readAt: '2026-10-01T09:00:00.000Z',
    createdAt: '2026-10-01T07:00:00.000Z',
  },
];

const json = (body: unknown) =>
  new Response(JSON.stringify(body), {
    headers: { 'content-type': 'application/json' },
  });

it("lists the plugin's messages and marks one read when it is opened", async () => {
  const requests: string[] = [];
  await renderWithApp(<InboxPage />, {
    plugins: [notificationInApp({ inboxRoute: false, headerButton: false })],
    route: '/inbox',
    locale: 'en-US',
    namespace: metadata.name,
    namespaces: {
      [metadata.name]: { 'en-US': async () => ({ default: enUS }) },
    },
    strictTranslations: false,
    fetch: (request) => {
      const url = new URL(request.url);
      requests.push(`${request.method} ${url.pathname}`);
      if (url.pathname.endsWith('/unreadCount'))
        return json({ data: { count: 1 } });
      if (url.pathname.endsWith('/notificationInApp/messages'))
        return json({ data: messages, meta: {} });
      // What the CRM knows of the items (none of them is the CRM's) and what
      // waits on the reader.
      if (url.pathname.endsWith('/notices')) return json({ data: [] });
      if (url.pathname.endsWith('/decisions'))
        return json({ data: [], meta: { total: 0, pending: 0 } });
      return json({
        data: { ...messages[0], readAt: '2026-10-01T10:00:00.000Z' },
      });
    },
  });
  expect(await screen.findByText('Backup finished')).toBeInTheDocument();
  fireEvent.click(screen.getAllByText('Weekly report is ready')[0]!);
  await waitFor(() =>
    expect(requests).toContain(
      'POST /api/notificationInApp/messages/m1/markRead',
    ),
  );
});
