import type { ApiCall } from '@nocobase/app-testing/client';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  RecordMailPanel,
  type MailScope,
} from '../../client/components/crm/record-mail.js';
import { defaultSettings } from '../../server/providers/crm/schema.js';
import { crmMetadata, renderCrm } from '../helpers/crm-client.js';

// A record's Mail tab: the line naming whose mail it lists, and the empty
// state, for a reader with a connected mailbox; and the record's
// conversations in colleagues' mailboxes, listed after the reader's own.

// The record's timeline entries of mail in colleagues' mailboxes
// (colleagues-mail.ts reads them), when a test has some.
let history: unknown[] = [];
const api = vi.fn(({ method, path }: ApiCall) =>
  method === 'GET' && path === 'leads/l1/history'
    ? { data: history }
    : undefined,
);
const chen = {
  id: 'chen',
  name: 'Chen',
  roles: ['sales'],
  disabled: false,
  canApprove: false,
};
const colleagueMail = {
  id: 'h1',
  action: 'mail',
  actorId: 'chen',
  sourceKey: 'acc:c1',
  changes: { subject: 'Re: data migration', count: 2, lastFrom: 'Zheng Liang' },
  occurredAt: '2026-10-10T03:00:00.000Z',
};

// The Mail plugin is not registered here: stand-ins for its client and the
// CRM's hooks that read its mailboxes and open its composer.
vi.mock('@nocobase/app-plugin-mail/client', async (importOriginal) => ({
  ...(await importOriginal<
    typeof import('@nocobase/app-plugin-mail/client')
  >()),
  useMailClient: () => ({}),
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
    accounts: [{ id: 'acc-1' }],
    providers: [],
    senders: [],
    loading: false,
  }),
  useRecordMessages: () => ({ data: [], isLoading: false, error: null }),
  useMailSent: () => () => undefined,
}));

function show(
  addresses: string[],
  more: { domain?: string; scope?: MailScope; record?: boolean } = {},
) {
  return renderCrm(
    <RecordMailPanel
      target={{ addresses, domain: more.domain }}
      scope={more.scope}
      record={more.record ? { entity: 'leads', id: 'l1' } : undefined}
    />,
    {
      api,
      metadata: {
        settings: { ...defaultSettings, timeZone: 'UTC' },
        users: [...crmMetadata().users, chen],
      },
      // The conversation list's labels are the Mail plugin's, whose
      // namespace is not registered here; they fall back to their default
      // wording.
      strictTranslations: false,
    },
  );
}

beforeEach(() => {
  history = [];
  api.mockClear();
});

describe('a record’s Mail tab', () => {
  it("lists the conversations in colleagues' mailboxes, in place of an empty list of the reader's own", async () => {
    history = [colleagueMail];
    await show(['zheng@lead.example'], { record: true });
    expect(
      await screen.findByText(/^In colleagues' mailboxes: 1\./),
    ).toBeInTheDocument();
    expect(screen.getByText('Re: data migration')).toBeInTheDocument();
    expect(screen.getByText('Zheng Liang')).toBeInTheDocument();
    expect(screen.getByText(/In Chen's mailbox$/)).toBeInTheDocument();
    // The reader's own mailboxes hold none, but there is mail to show.
    expect(
      screen.queryByText('Your mailboxes have no mail with this record yet.'),
    ).not.toBeInTheDocument();
  });

  it("says why a colleague's conversation does not open when it is clicked", async () => {
    history = [colleagueMail];
    const view = await show(['zheng@lead.example'], { record: true });
    await userEvent.click(
      await screen.findByRole('button', { name: /Re: data migration/ }),
    );
    expect(view.toasts()).toMatchObject([
      {
        type: 'info',
        title:
          "This conversation is in Chen's mailbox, so only Chen can open it.",
      },
    ]);
  });

  it('names the addresses it looks for', async () => {
    await show(['zhang@wg.example']);
    expect(await screen.findByText(/^Your mail with /)).toHaveTextContent(
      'zhang@wg.example',
    );
    expect(
      screen.getByText('Your mailboxes have no mail with this record yet.'),
    ).toBeInTheDocument();
  });

  it('names nobody when the record has no address, and says so once', async () => {
    await show([]);
    expect(
      await screen.findByText('This record has no email address to look for.'),
    ).toBeInTheDocument();
    expect(screen.queryByText(/^Your mail with /)).not.toBeInTheDocument();
    expect(screen.getByText('Write email')).toBeInTheDocument();
  });

  it('names a company by its name, its contacts and its domain, the addresses on hover', async () => {
    await show(['xu@zhixing-edu.example', 'jet@gmail.com'], {
      domain: 'zhixing-edu.example',
      scope: { kind: 'company', name: 'Zhixing' },
    });
    const line = await screen.findByText(/^Your mail with /);
    expect(line).toHaveTextContent(
      'Your mail with Zhixing · 2 contacts and everyone at @zhixing-edu.example',
    );
    expect(line).toHaveAttribute(
      'title',
      'xu@zhixing-edu.example, jet@gmail.com, @zhixing-edu.example',
    );
  });

  it("names a deal by its contacts, or its company's while it names none", async () => {
    const deal = await show(['a@x.example', 'b@x.example'], {
      scope: { kind: 'opportunity', fromCompany: false },
    });
    expect(
      await screen.findByText("Your mail with the deal's 2 contacts"),
    ).toBeInTheDocument();
    deal.unmount();
    await show(['a@x.example'], {
      scope: { kind: 'opportunity', fromCompany: true },
    });
    expect(
      await screen.findByText(/^Your mail with the company's 1 contacts?$/),
    ).toBeInTheDocument();
  });
});
