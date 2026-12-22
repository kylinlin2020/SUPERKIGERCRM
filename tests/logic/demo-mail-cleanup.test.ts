import { describe, expect, it, vi } from 'vitest';
import {
  removeDemoMailboxes,
  waitForDemoMailboxRemoval,
} from '../../server/providers/crm/demo-mail-cleanup.js';

type Listed = { id: string; status?: string; removalFailed?: boolean };

// A Mail stand-in whose listAccounts answers with the next snapshot per call.
function fakeMail(snapshots: Listed[][]) {
  let call = 0;
  return {
    removeAccount: vi.fn(async () => undefined),
    listAccounts: vi.fn(
      async () => snapshots[Math.min(call++, snapshots.length - 1)] ?? [],
    ),
  };
}

const fast = { intervalMs: 1 };

describe('demo mailbox cleanup', () => {
  it('waits until removed accounts disappear', async () => {
    const mail = fakeMail([[{ id: 'a' }], [{ id: 'a' }], []]);
    await waitForDemoMailboxRemoval(mail, [{ id: 'a', userId: 'u' }], fast);
    expect(mail.listAccounts).toHaveBeenCalledTimes(3);
  });

  it('keeps waiting through a removal that failed once and Mail retries', async () => {
    const mail = fakeMail([
      [{ id: 'a', removalFailed: true }],
      [{ id: 'a', removalFailed: true }],
      [{ id: 'a' }],
      [],
    ]);
    await expect(
      waitForDemoMailboxRemoval(mail, [{ id: 'a', userId: 'u' }], fast),
    ).resolves.toBeUndefined();
  });

  it('names pending and failing accounts on timeout', async () => {
    const mail = fakeMail([
      [{ id: 'a', removalFailed: true }, { id: 'b' }, { id: 'other' }],
    ]);
    const wait = waitForDemoMailboxRemoval(
      mail,
      [
        { id: 'a', userId: 'u' },
        { id: 'b', userId: 'u' },
      ],
      { timeoutMs: 5, intervalMs: 1 },
    );
    await expect(wait).rejects.toThrow(/pending account IDs: a, b/u);
    await expect(wait).rejects.toThrow(/removalFailed for: a\./u);
  });

  it('does not resubmit accounts already being removed', async () => {
    const mail = fakeMail([[]]);
    await removeDemoMailboxes(
      mail,
      [
        { id: 'a', userId: 'u1', status: 'removing' },
        { id: 'b', userId: 'u2', status: 'active' },
      ],
      fast,
    );
    expect(mail.removeAccount).toHaveBeenCalledTimes(1);
    expect(mail.removeAccount).toHaveBeenCalledWith({ actorId: 'u2' }, 'b');
  });

  it('treats an account Mail already removed as gone', async () => {
    const mail = fakeMail([[]]);
    mail.removeAccount.mockRejectedValueOnce(
      Object.assign(new Error('Mail account was not found.'), {
        reason: 'MAIL_ACCOUNT_NOT_FOUND',
      }),
    );
    await expect(
      removeDemoMailboxes(
        mail,
        [{ id: 'a', userId: 'u', status: 'active' }],
        fast,
      ),
    ).resolves.toBeUndefined();
  });

  it('propagates other removal errors', async () => {
    const mail = fakeMail([[]]);
    mail.removeAccount.mockRejectedValueOnce(new Error('database down'));
    await expect(
      removeDemoMailboxes(
        mail,
        [{ id: 'a', userId: 'u', status: 'active' }],
        fast,
      ),
    ).rejects.toThrow('database down');
  });

  it('logs what is still pending while a removal is slow, then how long it took', async () => {
    const both = [
      { id: 'a', status: 'removing', removalFailed: true },
      { id: 'b', status: 'removing' },
    ];
    // The first poll comes before any report is due.
    const mail = fakeMail([both, both, [{ id: 'b', status: 'removing' }], []]);
    const logger = { info: vi.fn() };
    await waitForDemoMailboxRemoval(
      mail,
      [
        { id: 'a', userId: 'u' },
        { id: 'b', userId: 'u' },
      ],
      { intervalMs: 5, reportEveryMs: 1, logger },
    );
    expect(logger.info.mock.calls).toEqual([
      [
        expect.objectContaining({
          pending: [
            { id: 'a', status: 'removing', removalFailed: true },
            { id: 'b', status: 'removing', removalFailed: false },
          ],
        }),
        'Waiting for Mail to remove demo mailboxes',
      ],
      [
        expect.objectContaining({
          pending: [{ id: 'b', status: 'removing', removalFailed: false }],
        }),
        'Waiting for Mail to remove demo mailboxes',
      ],
      [expect.objectContaining({ accounts: 2 }), 'Demo mailboxes removed'],
    ]);
  });

  it('logs nothing when removal finishes before the first report', async () => {
    const mail = fakeMail([[{ id: 'a', status: 'removing' }], []]);
    const logger = { info: vi.fn() };
    await waitForDemoMailboxRemoval(mail, [{ id: 'a', userId: 'u' }], {
      ...fast,
      logger,
    });
    expect(logger.info).not.toHaveBeenCalled();
  });
});
