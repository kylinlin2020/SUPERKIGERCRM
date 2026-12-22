// Bounded retries for a transaction the database rolled back on a deadlock
// or a serialization failure, the two failures that mean "run it again",
// not "it was refused".
//
// PostgreSQL reports them as SQLSTATE 40P01 (deadlock_detected) and 40001
// (serialization_failure); MySQL as 1213 (ER_LOCK_DEADLOCK) and 1205
// (ER_LOCK_WAIT_TIMEOUT), with its code or its errno (the driver keeps both,
// and a wrapper may keep only one). SQLite has one writer and waits for it,
// so it has no deadlock to retry.
//
// Only an idempotent transaction function may be retried: the rolled-back
// attempt left nothing in the database, and the next attempt starts from
// the state before it, but anything the function did outside the
// transaction (an in-memory value, work queued for after commit) must not
// survive the failed attempt. CrmService.mutate resets its after-commit work
// for each attempt for that reason.
export const TRANSACTION_ATTEMPTS = 3;

// The SQLSTATEs and MySQL numbers worth another attempt.
const RETRYABLE_CODES = new Set([
  '40P01',
  '40001',
  'ER_LOCK_DEADLOCK',
  'ER_LOCK_WAIT_TIMEOUT',
]);
const RETRYABLE_ERRNOS = new Set([1213, 1205]);

// Whether an error is a deadlock or a serialization failure. The drivers put
// the code on the error itself; a wrapper (knex) may keep it on the cause.
export function isRetryableTransactionError(error: unknown): boolean {
  let current: unknown = error;
  for (let depth = 0; current && depth < 3; depth++) {
    if (typeof current !== 'object') return false;
    const { code, errno, cause } = current as {
      code?: unknown;
      errno?: unknown;
      cause?: unknown;
    };
    if (typeof code === 'string' && RETRYABLE_CODES.has(code)) return true;
    if (typeof errno === 'number' && RETRYABLE_ERRNOS.has(errno)) return true;
    if (typeof errno === 'string' && RETRYABLE_ERRNOS.has(Number(errno)))
      return true;
    current = cause;
  }
  return false;
}

// Runs a transaction function again when the database ended it on one of
// those failures, at most the given number of times in all, and answers the
// last failure when every attempt met one. Any other error is answered as
// it is, at once: a refusal is not a reason to run the work again.
export async function withTransactionRetry<T>(
  work: () => Promise<T>,
  attempts = TRANSACTION_ATTEMPTS,
): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await work();
    } catch (error) {
      if (!isRetryableTransactionError(error) || attempt >= attempts)
        throw error;
    }
  }
}
