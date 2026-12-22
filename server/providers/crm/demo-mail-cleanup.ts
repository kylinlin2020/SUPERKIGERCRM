import type { MailService } from '@nocobase/app-plugin-mail/server';

export interface DemoMailboxAccount {
  id: string;
  userId: string;
  status?: string;
}

/** Where the wait reports a slow removal; a Pino-style logger fits. */
export interface DemoMailboxRemovalLogger {
  info(details: Record<string, unknown>, message: string): void;
}

export interface DemoMailboxRemovalOptions {
  timeoutMs?: number;
  intervalMs?: number;
  /** How often a slow wait logs what is still pending. */
  reportEveryMs?: number;
  logger?: DemoMailboxRemovalLogger;
}

// Ten minutes: removal usually finishes within a minute, but on the global
// Studio site a first daily attempt once ran past three minutes. The wait
// logs its progress so a slow removal can be told from a stalled one.
const REMOVAL_TIMEOUT_MS = 600_000;
const REMOVAL_INTERVAL_MS = 500;
const REMOVAL_REPORT_MS = 30_000;

/** Submits each demo mailbox to Mail's removal queue, then waits for it to go. */
export async function removeDemoMailboxes(
  mail: Pick<MailService, 'removeAccount' | 'listAccounts'>,
  accounts: readonly DemoMailboxAccount[],
  options: DemoMailboxRemovalOptions = {},
): Promise<void> {
  for (const account of accounts) {
    // Already queued, by an earlier attempt or another reset: Mail is removing it.
    if (account.status === 'removing') continue;
    try {
      await mail.removeAccount({ actorId: account.userId }, account.id);
    } catch (error) {
      // Mail finished removing it between the snapshot and this call.
      if (!isMailAccountNotFound(error)) throw error;
    }
  }
  await waitForDemoMailboxRemoval(mail, accounts, options);
}

/**
 * Mail owns deletion and retries; absence, not `removing`, releases the address.
 * `removalFailed` only says the last attempt failed: Mail retries it, so it is
 * reported on timeout rather than ending the wait.
 */
export async function waitForDemoMailboxRemoval(
  mail: Pick<MailService, 'listAccounts'>,
  accounts: readonly DemoMailboxAccount[],
  {
    timeoutMs = REMOVAL_TIMEOUT_MS,
    intervalMs = REMOVAL_INTERVAL_MS,
    reportEveryMs = REMOVAL_REPORT_MS,
    logger,
  }: DemoMailboxRemovalOptions = {},
): Promise<void> {
  const pending = new Map<string, Set<string>>();
  for (const account of accounts) {
    const ids = pending.get(account.userId) ?? new Set<string>();
    ids.add(account.id);
    pending.set(account.userId, ids);
  }
  const failing = new Set<string>();
  const statuses = new Map<string, string>();
  const start = performance.now();
  let reported = 0;
  const elapsed = () => Math.round(performance.now() - start);
  while (pending.size) {
    for (const [userId, ids] of pending) {
      const current = (await mail.listAccounts({ actorId: userId })).filter(
        (account) => ids.has(account.id),
      );
      for (const id of ids) statuses.delete(id);
      for (const account of current) {
        statuses.set(account.id, String(account.status));
        if (account.removalFailed) failing.add(account.id);
        else failing.delete(account.id);
      }
      const remaining = new Set(current.map((account) => account.id));
      if (remaining.size) pending.set(userId, remaining);
      else pending.delete(userId);
    }
    if (!pending.size) {
      if (reported)
        logger?.info(
          { elapsedMs: elapsed(), accounts: accounts.length },
          'Demo mailboxes removed',
        );
      return;
    }
    if (elapsed() >= (reported + 1) * reportEveryMs) {
      reported = Math.floor(elapsed() / reportEveryMs);
      logger?.info(
        {
          elapsedMs: elapsed(),
          pending: [...statuses].map(([id, status]) => ({
            id,
            status,
            removalFailed: failing.has(id),
          })),
        },
        'Waiting for Mail to remove demo mailboxes',
      );
    }
    if (performance.now() - start >= timeoutMs) {
      const ids = [...pending.values()].flatMap((set) => [...set]);
      const failed = ids.filter((id) => failing.has(id));
      throw new Error(
        `Demo mailbox cleanup timed out after ${timeoutMs}ms; pending account IDs: ${ids.join(', ')}` +
          (failed.length
            ? `; Mail reported removalFailed for: ${failed.join(', ')}`
            : '') +
          '. Check Mail background workers and logs before retrying reset.',
      );
    }
    await new Promise((resolve) => setTimeout(resolve, intervalMs));
  }
}

function isMailAccountNotFound(error: unknown): boolean {
  return (
    error instanceof Error &&
    (error as { reason?: unknown }).reason === 'MAIL_ACCOUNT_NOT_FOUND'
  );
}
