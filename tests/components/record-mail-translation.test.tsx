import type { ApiCall } from '@nocobase/app-testing/client';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { crmEn } from '../../client/locales/crm/index.js';
import { defaultSettings } from '../../server/providers/crm/schema.js';
import { renderCrm } from '../helpers/crm-client.js';

// A record's Mail tab, translating the mail body it shows: the translation
// under the reader's request, folded away again, and the two failures said
// apart (the AI not configured, anything else). The mail itself is never
// changed; the translation lives in the page's state alone.

const state = {
  api: vi.fn<(call: ApiCall) => unknown>(),
  mode: 'ok' as 'ok' | 'failed' | 'unavailable',
};
const message = {
  id: 'm1',
  accountId: 'acc-1',
  conversationId: 'c1',
  providerMessageId: 'imap:m1',
  folderIds: [],
  labelIds: [],
  to: [],
  cc: [],
  bcc: [],
  replyTo: [],
  references: [],
  attachments: [],
  subject: 'Quote',
  read: true,
  starred: false,
  draft: false,
  hasAttachments: false,
  todo: false,
  receivedAt: '2026-10-09T01:00:00.000Z',
  text: 'Hello from Ana',
};

const failure = (status: number, error: Record<string, unknown>) =>
  new Response(JSON.stringify({ error }), {
    status,
    headers: { 'content-type': 'application/json' },
  });

// The Mail plugin is not registered here: stand-ins for its client, its
// conversation view and the CRM's hooks that read its mailboxes.
vi.mock('@nocobase/app-plugin-mail/client', async (importOriginal) => ({
  ...(await importOriginal<
    typeof import('@nocobase/app-plugin-mail/client')
  >()),
  useMailClient: () => ({
    listConversationMessages: async () => ({ items: [message] }),
  }),
}));
// The plugin's conversation view, reduced to the bodies it shows.
vi.mock('@nocobase/app-plugin-mail/client/components', () => ({
  MailConversationView: ({ messages }: { messages: (typeof message)[] }) => (
    <ul>
      {messages.map((one) => (
        <li key={one.id}>{one.text}</li>
      ))}
    </ul>
  ),
}));
vi.mock('../../client/components/crm/mail-composer.js', () => ({
  useMailComposer: () => ({
    available: true,
    compose: () => undefined,
    composer: null,
  }),
}));
vi.mock('../../client/components/crm/mail.js', async (importOriginal) => ({
  ...(await importOriginal<
    typeof import('../../client/components/crm/mail.js')
  >()),
  useMailSetup: () => ({
    can: true,
    accounts: [{ id: 'acc-1', provider: { type: 'gmail', name: 'gmail' } }],
    providers: [],
    senders: [],
    loading: false,
  }),
  useRecordMessages: () => ({
    data: [{ key: 'acc-1:c1', latest: message, count: 1, unread: false }],
    isLoading: false,
    error: null,
  }),
  useMailSent: () => () => undefined,
}));
const { RecordMailPanel } =
  await import('../../client/components/crm/record-mail.js');

beforeEach(() => {
  state.mode = 'ok';
  state.api.mockReset();
  state.api.mockImplementation(({ path, method }: ApiCall) => {
    if (path !== 'translate' || method !== 'POST') return undefined;
    if (state.mode === 'failed')
      return failure(500, { message: 'boom', reason: 'INTERNAL_ERROR' });
    if (state.mode === 'unavailable')
      return failure(503, {
        message: 'AI unavailable',
        reason: 'AI_UNAVAILABLE',
        domain: 'crm',
      });
    return { data: { text: '你好，Ana', target: 'en-US' } };
  });
});

// The row opened, its conversation read.
async function openConversation(): Promise<void> {
  await renderCrm(
    <RecordMailPanel target={{ addresses: ['ana@x.example'] }} />,
    {
      api: state.api,
      metadata: { settings: { ...defaultSettings, timeZone: 'UTC' } },
      // The conversation labels are the Mail plugin's, whose namespace is not
      // registered here; they fall back to their default wording.
      strictTranslations: false,
    },
  );
  await userEvent.click(screen.getByRole('button', { name: /Quote/u }));
  expect(await screen.findByText('Hello from Ana')).toBeTruthy();
}

describe('translating a mail', () => {
  it('shows the translation under the mail, hiding it on request, the mail unchanged', async () => {
    await openConversation();
    await userEvent.click(
      screen.getByRole('button', { name: crmEn.translation.action }),
    );
    expect(await screen.findByText('你好，Ana')).toBeTruthy();
    expect(state.api).toHaveBeenCalledWith(
      expect.objectContaining({
        path: 'translate',
        method: 'POST',
        json: { text: 'Hello from Ana', target: 'en-US' },
      }),
    );
    // The mail keeps its own words.
    expect(screen.getByText('Hello from Ana')).toBeTruthy();
    await userEvent.click(
      screen.getByRole('button', { name: crmEn.translation.hide }),
    );
    expect(screen.queryByText('你好，Ana')).toBeNull();
  });

  it('says when the translation failed', async () => {
    state.mode = 'failed';
    await openConversation();
    await userEvent.click(
      screen.getByRole('button', { name: crmEn.translation.action }),
    );
    expect(await screen.findByText(crmEn.translation.failed)).toBeTruthy();
    expect(screen.getByText('Hello from Ana')).toBeTruthy();
  });

  it('says the AI is not configured on a 503', async () => {
    state.mode = 'unavailable';
    await openConversation();
    await userEvent.click(
      screen.getByRole('button', { name: crmEn.translation.action }),
    );
    expect(await screen.findByText(crmEn.translation.unavailable)).toBeTruthy();
  });
});
