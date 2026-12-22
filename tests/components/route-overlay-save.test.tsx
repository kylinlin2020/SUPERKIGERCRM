import type {
  AppClientRegisteredRoute,
  AppClientRouteComponentModule,
} from '@nocobase/app-client/plugins';
import { apiClientToken } from '@nocobase/app-client';
import {
  AuthorizationClient,
  authorizationClientToken,
} from '@nocobase/app-plugin-authorization/client';
import { renderWithApp } from '@nocobase/app-testing/client';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Link, Outlet, Routes, useLocation } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { FORM_SUBMIT_EVENT } from '../../client/components/discard-guard';
import { FeedbackForm } from '../../client/components/feedback-form';
import { RouteDialog } from '../../client/components/route-dialog';
import { useRouteOverlay } from '../../client/components/use-route-overlay';
import { FormDialog } from '../../client/pages/settings/common/shared';
import { renderRouteTree } from '../../client/routing/route-tree.tsx';
import packageMetadata from '../../package.json' with { type: 'json' };
import enUS from '../../client/locales/en-US.js';

// Loading a lazy route can take longer than Testing Library's one-second default on a loaded CI runner.
const LOAD = { timeout: 10_000 };

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

// Each case hands the page the save it should run.
const saved = () => Promise.resolve(true);
let save: () => Promise<boolean> = saved;
beforeEach(() => {
  save = saved;
});

function Location() {
  return <output data-testid='location'>{useLocation().pathname}</output>;
}

function ListPage() {
  return (
    <main>
      <h1>Items</h1>
      <Link to='plain'>Open plain form</Link>
      <Link to='feedback'>Open feedback form</Link>
      <Outlet />
    </main>
  );
}

/** A settings dialog with a plain `<form>`, as inviting a user or resetting a password. */
function PlainFormPage() {
  return (
    <FormDialog
      title='Invite person'
      formId='invite-person'
      submitLabel='Send invite'
      submit={() => save()}
    >
      <label>
        Email
        <input name='email' />
      </label>
    </FormDialog>
  );
}

function FeedbackFormBody() {
  const { close } = useRouteOverlay();
  return (
    <FeedbackForm
      id='rename-item'
      onSubmit={async () => {
        if (await save()) await close();
      }}
    >
      <label>
        Name
        <input name='name' />
      </label>
    </FeedbackForm>
  );
}

/** A route dialog whose `FeedbackForm` closes it from its `onSubmit` once the save succeeded. */
function FeedbackFormPage() {
  return (
    <RouteDialog
      title='Rename item'
      footer={
        <button type='submit' form='rename-item'>
          Save name
        </button>
      }
    >
      <FeedbackFormBody />
    </RouteDialog>
  );
}

function page(
  name: string,
  path: string,
  load: () => Promise<AppClientRouteComponentModule>,
  extra: Partial<AppClientRegisteredRoute> = {},
): AppClientRegisteredRoute {
  return {
    id: `test:${name}`,
    name,
    path,
    auth: 'required',
    authz: 'skip',
    packageName: packageMetadata.name,
    source: 'application',
    componentLoader: load,
    ...extra,
  };
}

async function openDialog(link: string, name: string) {
  const user = userEvent.setup();
  await renderWithApp(
    <>
      <Routes>
        {renderRouteTree([
          page('items', '/items', async () => ({ default: ListPage }), {
            children: [
              page('plain', '/items/plain', async () => ({
                default: PlainFormPage,
              })),
              page('feedback', '/items/feedback', async () => ({
                default: FeedbackFormPage,
              })),
            ],
          }),
        ])}
      </Routes>
      <Location />
    </>,
    {
      namespace: packageMetadata.name,
      namespaces: { [packageMetadata.name]: enUS },
      route: '/items',
      services(app: import('@nocobase/app-client').ClientApplication) {
        app.container.singleton(
          authorizationClientToken,
          (resolver) =>
            new AuthorizationClient(resolver.resolve(apiClientToken)),
        );
      },
    },
  );
  await screen.findByRole('heading', { name: 'Items' }, LOAD);
  await user.click(screen.getByRole('link', { name: link }));
  const dialog = await screen.findByRole('dialog', { name }, LOAD);
  return { user, dialog };
}

const cases = [
  {
    kind: 'a plain settings form',
    link: 'Open plain form',
    title: 'Invite person',
    field: 'Email',
    submit: 'Send invite',
    path: '/items/plain',
  },
  {
    kind: 'a FeedbackForm',
    link: 'Open feedback form',
    title: 'Rename item',
    field: 'Name',
    submit: 'Save name',
    path: '/items/feedback',
  },
] as const;

describe.each(cases)('a route dialog saving $kind', (form) => {
  it('stays open on Esc while saving and closes without a discard question once saved', async () => {
    const pending = deferred<boolean>();
    save = vi.fn(() => pending.promise);
    const { user, dialog } = await openDialog(form.link, form.title);
    await user.type(within(dialog).getByLabelText(form.field), 'changed');
    await user.click(screen.getByRole('button', { name: form.submit }));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));

    await user.keyboard('{Escape}');
    expect(screen.getByRole('dialog', { name: form.title })).toBeVisible();
    expect(screen.getByTestId('location')).toHaveTextContent(form.path);

    await act(async () => pending.resolve(true));
    await waitFor(() =>
      expect(screen.getByTestId('location')).toHaveTextContent(/^\/items$/u),
    );
    expect(screen.queryByRole('dialog', { name: form.title })).toBeNull();
    expect(
      screen.queryByRole('alertdialog', { name: 'Discard changes?' }),
    ).toBeNull();
  });

  it('still asks to discard the input when leaving after a failed save', async () => {
    save = vi.fn(() => Promise.resolve(false));
    const { user, dialog } = await openDialog(form.link, form.title);
    await user.type(within(dialog).getByLabelText(form.field), 'changed');
    // The save's end, which the form announces a task after the save settles.
    const ended = new Promise<void>((done) => {
      const listen = (event: Event): void => {
        if ((event as CustomEvent<{ phase?: string }>).detail?.phase !== 'end')
          return;
        document.removeEventListener(FORM_SUBMIT_EVENT, listen);
        done();
      };
      document.addEventListener(FORM_SUBMIT_EVENT, listen);
    });
    await user.click(screen.getByRole('button', { name: form.submit }));
    await act(() => ended);
    expect(save).toHaveBeenCalledTimes(1);
    await user.keyboard('{Escape}');
    expect(
      await screen.findByRole('alertdialog', { name: 'Discard changes?' }),
    ).toBeVisible();
    expect(screen.getByTestId('location')).toHaveTextContent(form.path);
  });
});
