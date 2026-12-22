// Reset password (/settings/users?password=<user id>): a new password, typed
// twice, for the user loaded afresh.
import { useSubmission, useToaster } from '@nocobase/app-client';
import { useAuthentication } from '@nocobase/app-plugin-authentication/client';
import { useMemo, useState, type ReactElement } from 'react';
import { z } from 'zod';

import { FormDialog, TextField } from '../common/shared.js';
import { errorStatus, useAdminText, useFormState } from '../common/hooks.js';
import { useUser, userFailure, useUsersClient } from './data.js';
import { useUserBlock } from './loaded-user.js';
import { PASSWORD_PARAM, useListLink } from './dialog-param.js';

const FORM_ID = 'settings-user-password';

export default function ResetPasswordDialog({
  userId,
  reload,
}: {
  readonly userId: string;
  /** Refreshes the Users list the dialog opened over. */
  readonly reload: () => void;
}): ReactElement {
  const { text } = useAdminText();
  const link = useListLink();
  const client = useUsersClient();
  const toaster = useToaster();
  const { user, error, retry } = useUser(userId);
  const { blocked, closeLabel, markGone } = useUserBlock(
    user,
    error,
    retry,
    reload,
  );
  const schema = useMemo(
    () =>
      z
        .object({
          password: z.string().min(8, text('users.errors.password')),
          confirm: z.string(),
        })
        .refine((values) => values.password === values.confirm, {
          error: text('users.errors.mismatch'),
          path: ['confirm'],
        }),
    [text],
  );
  const form = useFormState(schema, { password: '', confirm: '' }, FORM_ID);
  const [rootError, setRootError] = useState<string>();
  const { session } = useAuthentication();
  // One operation key per reset, so a repeated Save cannot send it twice.
  const submission = useSubmission({
    scope: `${session?.user.id}:settings:user-password:${userId}`,
  });

  async function submit(): Promise<boolean> {
    if (!user) return false;
    const values = form.validate();
    if (!values) return false;
    setRootError(undefined);
    try {
      const done = await submission.run(
        { id: user.id, password: values.password },
        async (key) => {
          await client.resetPassword(user.id, values.password, key);
          return true;
        },
      );
      if (!done) return false;
      toaster.show({
        type: 'success',
        title: text('users.toasts.password', { name: user.name }),
      });
      return true;
    } catch (caught: unknown) {
      if (errorStatus(caught) === 404) {
        markGone();
        return false;
      }
      setRootError(userFailure(caught, text, form.setError, ['password']));
      return false;
    }
  }

  return (
    <FormDialog
      closeTo={link(PASSWORD_PARAM, null)}
      title={text('users.dialogs.passwordTitle')}
      description={
        user
          ? text('users.dialogs.passwordDescription', { name: user.name })
          : undefined
      }
      className='sm:max-w-md'
      formId={FORM_ID}
      submitLabel={text('common.save')}
      submit={submit}
      rootError={rootError}
      blocked={blocked}
      closeLabel={closeLabel}
    >
      <TextField
        formId={FORM_ID}
        name='password'
        type='password'
        autoComplete='new-password'
        label={text('users.fields.newPassword')}
        hint={text('users.hints.password')}
        required
        value={form.values.password}
        onChange={(value) => form.set('password', value)}
        error={form.errors.password}
      />
      <TextField
        formId={FORM_ID}
        name='confirm'
        type='password'
        autoComplete='new-password'
        label={text('users.fields.confirmPassword')}
        required
        value={form.values.confirm}
        onChange={(value) => form.set('confirm', value)}
        error={form.errors.confirm}
      />
    </FormDialog>
  );
}
