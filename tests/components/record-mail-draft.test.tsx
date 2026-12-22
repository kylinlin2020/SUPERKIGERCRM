import type { ApiCall } from '@nocobase/app-testing/client';
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { crmEn } from '../../client/locales/crm/index.js';
import { defaultSettings } from '../../server/providers/crm/schema.js';
import { renderCrm } from '../helpers/crm-client.js';

// The AI's draft of a mail (mail-composer.tsx): the subject and message
// fields it fills in, kept busy while the AI writes, and the two failures
// said apart (the AI not configured, anything else); and a record's Mail tab
// opening the editor from the message it shows and handing the draft to the
// composer, which the person then edits and sends.

const state = {
  api: vi.fn<(call: ApiCall) => unknown>(),
  mode: 'ok' as 'ok' | 'failed' | 'unavailable' | 'pending',
};
let pending: { resolve: (value: unknown) => void } | undefined;

const failure = (status: number, error: Record<string, unknown>) =>
  new Response(JSON.stringify({ error }), {
    status,
    headers: { 'content-type': 'application/json' },
  });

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
  from: { address: 'ana@x.example', name: 'Ana' },
  text: 'Hello from Ana',
};

// The Mail plugin is not registered here: stand-ins for its client, its
// conversation view and the CRM's hooks that read its mailboxes. The CRM's
// composer hook is replaced, the AI draft editor beside it kept real.
const compose = vi.hoisted(() => vi.fn());
vi.mock('@nocobase/app-plugin-mail/client', async (importOriginal) => ({
  ...(await importOriginal<
    typeof import('@nocobase/app-plugin-mail/client')
  >()),
  useMailClient: () => ({
    listConversationMessages: async () => ({ items: [message] }),
  }),
}));
vi.mock('@nocobase/app-plugin-mail/client/components', () => ({
  MailConversationView: ({
    messages,
  }: {
    messages: (typeof message)[];
  }) => (
    <ul>
      {messages.map((one) => (
        <li key={one.id}>{one.text}</li>
      ))}
    </ul>
  ),
}));
vi.mock('../../client/components/crm/mail-composer.js', async (importOriginal) => ({
  ...(await importOriginal<
    typeof import('../../client/components/crm/mail-composer.js')
  >()),
  useMailComposer: () => ({
    available: true,
    compose,
    composer: null,
  }),
}));
vi.mock('../../client/components/crm/mail.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../client/components/crm/mail.js')>()),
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
const { AiDraftEditor } = await import(
  '../../client/components/crm/mail-composer.js'
);
const { RecordMailPanel } = await import(
  '../../client/components/crm/record-mail.js'
);

beforeEach(() => {
  state.mode = 'ok';
  pending = undefined;
  compose.mockReset();
  state.api.mockReset();
  state.api.mockImplementation(({ path, method }: ApiCall) => {
    if (path !== 'mail/draft' || method !== 'POST') return undefined;
    if (state.mode === 'failed')
      return failure(500, { message: 'boom', reason: 'INTERNAL_ERROR' });
    if (state.mode === 'unavailable')
      return failure(503, {
        message: 'AI unavailable',
        reason: 'AI_UNAVAILABLE',
        domain: 'crm',
      });
    if (state.mode === 'pending')
      return new Promise((resolve) => {
        pending = { resolve };
      });
    return { data: { subject: 'Re: Quote', text: 'Thanks for the quote.' } };
  });
});

const showEditor = (
  context?: { text?: string; subject?: string },
  onUse = vi.fn(),
) =>
  renderCrm(
    <AiDraftEditor context={context} onUse={onUse} onClose={() => undefined} />,
    {
      api: state.api,
      metadata: { settings: { ...defaultSettings, timeZone: 'UTC' } },
    },
  );

describe('the AI draft editor', () => {
  it('fills the subject and message with the draft, from what is there', async () => {
    await showEditor({ text: 'Ana asks about the invoice.' });
    await userEvent.click(
      screen.getByRole('button', { name: crmEn.mail.aiDraft }),
    );
    expect(
      await screen.findByDisplayValue('Re: Quote'),
    ).toBeTruthy();
    expect(screen.getByDisplayValue('Thanks for the quote.')).toBeTruthy();
    expect(state.api).toHaveBeenCalledWith(
      expect.objectContaining({
        path: 'mail/draft',
        method: 'POST',
        json: { text: 'Ana asks about the invoice.' },
      }),
    );
  });

  it('keeps the button busy and disabled while the AI writes', async () => {
    state.mode = 'pending';
    await showEditor({ text: 'Ana asks about the invoice.' });
    await userEvent.click(
      screen.getByRole('button', { name: crmEn.mail.aiDraft }),
    );
    // The spinner's own label ("Loading") leads the button's name.
    const busy = await screen.findByRole('button', {
      name: new RegExp(crmEn.mail.aiDrafting, 'u'),
    });
    expect(busy).toBeDisabled();
    await act(async () => {
      pending?.resolve({
        data: { subject: 'Re: Quote', text: 'Thanks for the quote.' },
      });
    });
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: crmEn.mail.aiDraft }),
      ).not.toBeDisabled(),
    );
    expect(screen.getByDisplayValue('Thanks for the quote.')).toBeTruthy();
  });

  it('says the AI is not configured on a 503', async () => {
    state.mode = 'unavailable';
    await showEditor({ text: 'Ana asks about the invoice.' });
    await userEvent.click(
      screen.getByRole('button', { name: crmEn.mail.aiDraft }),
    );
    expect(
      await screen.findByText(crmEn.mail.aiUnavailable),
    ).toBeTruthy();
  });

  it('says the draft failed otherwise', async () => {
    state.mode = 'failed';
    await showEditor({ text: 'Ana asks about the invoice.' });
    await userEvent.click(
      screen.getByRole('button', { name: crmEn.mail.aiDraft }),
    );
    expect(await screen.findByText(crmEn.mail.aiFailed)).toBeTruthy();
  });

  it('cannot draft from nothing, nor from a subject alone', async () => {
    const view = await showEditor();
    expect(
      screen.getByRole('button', { name: crmEn.mail.aiDraft }),
    ).toBeDisabled();
    view.unmount();
    await showEditor({ subject: 'Quote' });
    expect(
      screen.getByRole('button', { name: crmEn.mail.aiDraft }),
    ).toBeDisabled();
  });
});

describe("a record's Mail tab drafting a reply", () => {
  it('opens the editor from the message and hands the draft to the composer', async () => {
    await renderCrm(
      <RecordMailPanel target={{ addresses: ['ana@x.example'] }} />,
      {
        api: state.api,
        metadata: { settings: { ...defaultSettings, timeZone: 'UTC' } },
        // The conversation labels are the Mail plugin's, whose namespace is
        // not registered here; they fall back to their default wording.
        strictTranslations: false,
      },
    );
    await userEvent.click(screen.getByRole('button', { name: /Quote/u }));
    expect(await screen.findByText('Hello from Ana')).toBeTruthy();
    await userEvent.click(
      screen.getByRole('button', { name: crmEn.mail.aiReply }),
    );
    // The editor starts from the message being answered.
    expect(screen.getByLabelText(crmEn.emailStep.subject)).toHaveValue(
      'Quote',
    );
    expect(screen.getByLabelText(crmEn.emailStep.body)).toHaveValue(
      'Hello from Ana',
    );
    await userEvent.click(
      screen.getByRole('button', { name: crmEn.mail.aiDraft }),
    );
    await screen.findByDisplayValue('Re: Quote');
    await userEvent.click(
      screen.getByRole('button', { name: crmEn.mail.aiUseDraft }),
    );
    expect(compose).toHaveBeenCalledWith(
      expect.objectContaining({
        mode: 'reply',
        relatedMessageId: 'm1',
        to: 'ana@x.example',
        subject: 'Re: Quote',
        text: 'Thanks for the quote.',
      }),
      expect.any(Function),
    );
  });
});
