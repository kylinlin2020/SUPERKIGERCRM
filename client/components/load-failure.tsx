import { useAuthentication } from '@nocobase/app-plugin-authentication/client';
import { AlertCircleIcon } from 'lucide-react';
import { type ReactElement } from 'react';
import { Link } from 'react-router';
import {
  Alert,
  AlertAction,
  AlertDescription,
  AlertTitle,
} from '#components/ui/alert';
import { Button } from '#components/ui/button';
import { errorStatus, useAdminText } from './admin-hooks.js';

/**
 * A failed load in the page (guideline S4): 401 offers signing in again, 403 and 404 explain without a retry, anything
 * else offers Retry. `back` is where a missing record's page leads.
 */
export function LoadFailure({
  error,
  what,
  onRetry,
  back,
  notFound = false,
}: {
  readonly error: unknown;
  /** The record is gone though nothing failed, as a user missing from the list. */
  readonly notFound?: boolean;
  readonly what: string;
  readonly onRetry?: () => void;
  readonly back?: { readonly to: string; readonly label: string };
}): ReactElement {
  const { text } = useAdminText();
  const { refresh } = useAuthentication();
  const status = notFound ? 404 : errorStatus(error);
  const action =
    status === 401 ? (
      <Button variant='outline' size='sm' onClick={() => void refresh()}>
        {text('common.signInAgain')}
      </Button>
    ) : status === 404 && back ? (
      <Button
        variant='outline'
        size='sm'
        nativeButton={false}
        render={<Link to={back.to} />}
      >
        {back.label}
      </Button>
    ) : status === 403 || status === 404 || !onRetry ? null : (
      <Button variant='outline' size='sm' onClick={onRetry}>
        {text('common.retry')}
      </Button>
    );
  return (
    <Alert variant='destructive'>
      <AlertCircleIcon />
      <AlertTitle>{text('common.loadFailed', { what })}</AlertTitle>
      <AlertDescription>
        {status === 401
          ? text('common.sessionEnded')
          : status === 403
            ? text('common.forbidden', { what })
            : status === 404
              ? text('common.notFound')
              : text('common.network')}
      </AlertDescription>
      {action ? <AlertAction>{action}</AlertAction> : null}
    </Alert>
  );
}
