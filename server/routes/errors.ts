import { ApiError, type ApiErrorStatus } from '@nocobase/app-server/router';
import { CrmError } from '../providers/crm/schema.js';

// The CRM's errors in the standard error body (references/http-api.md). The
// services throw CrmError with a camelCase code the client's locale keys use
// (`errors.<code>`); the routes answer it as an ApiError of domain `crm`
// whose reason is that code in UPPER_SNAKE_CASE, which the client turns back
// (errorCode in client/components/crm/api.ts).

export const CRM_ERROR_DOMAIN = 'crm';

// `taskChanged` → `TASK_CHANGED`.
export const reasonOf = (code: string): string =>
  code.replace(/([a-z0-9])([A-Z])/gu, '$1_$2').toUpperCase();

// A conflict with what someone else just did (a lead another person claimed
// a moment before, lead-pool.ts).
const ABORTED = new Set(['conflict', 'alreadyClaimed']);

// The status the CRM's own status stands for.
function statusOf(error: CrmError): ApiErrorStatus {
  if (ABORTED.has(error.code)) return 'ABORTED';
  switch (error.status) {
    case 401:
      return 'UNAUTHENTICATED';
    case 403:
      return 'PERMISSION_DENIED';
    case 404:
      return 'NOT_FOUND';
    case 409:
      if (error.code === 'numberExists') return 'ALREADY_EXISTS';
      // The assistant cannot take the work now: a dependency is down.
      return error.code === 'assistantUnavailable'
        ? 'UNAVAILABLE'
        : 'FAILED_PRECONDITION';
    // The model provider failed.
    case 502:
    case 503:
      return 'UNAVAILABLE';
    // The users plugin refused what the demo import asked of it; its
    // explanation travels in metadata.detail.
    case 500:
      return 'FAILED_PRECONDITION';
    default:
      return 'INVALID_ARGUMENT';
  }
}

export function crmApiError(error: CrmError): ApiError {
  const status = statusOf(error);
  return new ApiError({
    status,
    // A 502 keeps its own status: UNAVAILABLE is 503 otherwise.
    ...(error.status === 502 ? { httpStatus: 502 as const } : {}),
    reason: reasonOf(error.code),
    domain: CRM_ERROR_DOMAIN,
    message: `The CRM refused the request: ${error.code}${error.field ? ` (${error.field})` : ''}.`,
    ...(error.field && status === 'INVALID_ARGUMENT'
      ? {
          fieldViolations: [
            { field: error.field, description: `Refused: ${error.code}.` },
          ],
        }
      : {}),
    ...(error.field || error.detail || error.metadata
      ? {
          metadata: {
            ...(error.metadata ?? {}),
            ...(error.field ? { field: error.field } : {}),
            ...(error.detail ? { detail: error.detail } : {}),
          },
        }
      : {}),
  });
}

// What a route throws that the CRM recognises, as an ApiError; anything
// else is left for the application's handler (a 500 INTERNAL_ERROR).
export function toApiError(error: unknown): unknown {
  if (error instanceof CrmError) return crmApiError(error);
  return error;
}
