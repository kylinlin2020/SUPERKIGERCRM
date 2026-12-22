// What the CRM adds to the Users list it ejected from the Users plugin
// (client/overrides/@nocobase/app-plugin-users/pages/users/users.tsx, with
// client/pages/settings/accounts/): the Invite button, Reset password and
// Delete in a row's actions menu, each offered only to whoever holds the
// users plugin's action, and a deletion the CRM refuses saying why.
import { apiClientToken } from '@nocobase/app-client';
import {
  AuthenticationProvider,
  authenticationClientToken,
} from '@nocobase/app-plugin-authentication/client';
import {
  AuthorizationClient,
  authorizationClientToken,
  type AuthorizationSnapshot,
} from '@nocobase/app-plugin-authorization/client';
import {
  answerApi,
  renderWithApp,
  type ApiCall,
} from '@nocobase/app-testing/client';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router';
import { expect, it, vi } from 'vitest';
import packageMetadata from '../../package.json' with { type: 'json' };
import enUS from '../../client/locales/en-US.js';
import { defineClientPlugin } from '@nocobase/app-client/plugins';
import usersPlugin from '@nocobase/app-plugin-users/client';
import UsersPage from '../../client/overrides/@nocobase/app-plugin-users/pages/users/users.js';

// The Users plugin's translations alone, without its routes and providers.
const usersLocales = defineClientPlugin({
  packageName: '@nocobase/app-plugin-users',
  locales: usersPlugin().locales,
});

const alice = {
  id: 'alice',
  name: 'Alice',
  email: 'alice@example.test',
  disabledAt: null,
  roleScopes: { app: ['crm-sales-manager'] },
};
const users = enUS.crm.admin.users;

function setup(
  permissions: AuthorizationSnapshot,
  remove: () => Response | object = () => new Response(null, { status: 204 }),
  route = '/settings/users',
  invite: () => Response | object = () => ({ data: [] }),
) {
  const api = vi.fn(({ method, path }: ApiCall) => {
    if (path === 'authorization/permissions') return { data: permissions };
    if (path === 'users/options')
      return {
        data: {
          roleScopes: [
            {
              key: 'app',
              label: 'Roles',
              selection: 'multiple',
              requiredOnCreate: true,
              options: [
                {
                  value: 'crm-sales-manager',
                  label: 'crm-sales-manager',
                  labelI18nKey: 'crm.options.sales-manager',
                  labelI18nNs: packageMetadata.name,
                },
              ],
            },
          ],
        },
      };
    if (method === 'POST' && path === 'users/invitations') return invite();
    if (path === 'users/invitations') return { data: [] };
    if (method === 'DELETE' && path === 'users/alice') return remove();
    if (path === 'users') return { data: [alice], meta: { total: 1 } };
    return new Response(null, { status: 404 });
  });
  const view = renderWithApp(
    <AuthenticationProvider>
      <Routes>
        <Route path='/settings/users' element={<UsersPage />} />
      </Routes>
    </AuthenticationProvider>,
    {
      route,
      // The copy translates in the plugin's namespace, the CRM's additions in its own (APP_NS).
      plugins: [usersLocales()],
      namespace: '@nocobase/app-plugin-users',
      application: { namespace: packageMetadata.name, resources: enUS },
      fetch: answerApi(api),
      services: (app) => {
        app.container.instance(authenticationClientToken, {
          getSession: async () => ({ data: null }),
        });
        app.container.singleton(
          authorizationClientToken,
          (resolver) =>
            new AuthorizationClient(resolver.resolve(apiClientToken)),
        );
      },
    },
  );
  return { api, view };
}

const everything: AuthorizationSnapshot = {
  unrestricted: true,
  permissions: [],
};

const ACTIONS = 'Actions for Alice';

it('offers inviting, a password reset and deletion to whoever may', async () => {
  const user = userEvent.setup();
  setup(everything);
  expect(await screen.findByRole('link', { name: 'Alice' })).toBeVisible();
  // The role's label, not its key.
  expect(await screen.findByText('Sales manager')).toBeVisible();
  expect(
    // Drawn as a button, as New user is, with the link's address.
    (await screen.findByRole('button', { name: users.invite })).getAttribute(
      'href',
    ),
  ).toContain('/settings/users?invite=1');
  // In the row's menu after the page's own Disable and Revoke sessions,
  // Delete last.
  await user.click(screen.getByRole('button', { name: ACTIONS }));
  const items = (await screen.findAllByRole('menuitem')).map(
    (item) => item.textContent,
  );
  expect(items.slice(-2)).toEqual([
    users.actions.password,
    users.actions.delete,
  ]);
  expect(
    screen
      .getByRole('menuitem', { name: users.actions.password })
      .getAttribute('href'),
  ).toContain('/settings/users?password=alice');
});

// Invite and Reset password open over the list from its address (the
// list's own parameters, since User management became the Users plugin's in
// template 2.0.0-beta.7), and close back to the list.
it('opens Invite and Reset password from the list address', async () => {
  const user = userEvent.setup();
  setup(everything, undefined, '/settings/users?invite=1');
  const invite = await screen.findByRole('dialog', {
    name: users.dialogs.inviteTitle,
  });
  await user.click(within(invite).getByRole('button', { name: /Cancel/u }));
  await waitFor(() =>
    expect(
      screen.queryByRole('dialog', { name: users.dialogs.inviteTitle }),
    ).toBeNull(),
  );
});

// The results replace the form, so Done leaves at once; a failed send keeps
// the typed addresses, and leaving them then asks first.
async function fillInvite(user: ReturnType<typeof userEvent.setup>) {
  const invite = await screen.findByRole('dialog', {
    name: users.dialogs.inviteTitle,
  });
  await user.type(
    within(invite).getByLabelText(/Email addresses/u),
    'bob@example.test',
  );
  await user.click(
    await within(invite).findByRole('checkbox', { name: 'Sales manager' }),
  );
  await user.click(within(invite).getByRole('button', { name: 'Send' }));
}

it('closes the invitation results with Done, keeping the link to copy until then', async () => {
  const user = userEvent.setup();
  const { api } = setup(
    everything,
    undefined,
    '/settings/users?invite=1',
    () => ({
      data: [
        {
          email: 'bob@example.test',
          outcome: 'invited',
          invitationId: 'invitation-1',
          emailSent: false,
          inviteUrl: 'https://crm.example.test/invite/token-1',
        },
      ],
    }),
  );
  await fillInvite(user);
  const results = await screen.findByRole('dialog', { name: 'Invitations' });
  expect(
    within(results).getByRole('textbox', { name: 'Copy link' }),
  ).toHaveValue('https://crm.example.test/invite/token-1');
  expect(within(results).getByRole('button', { name: 'Copy' })).toBeVisible();
  await user.click(within(results).getByRole('button', { name: 'Done' }));
  await waitFor(() =>
    expect(screen.queryByRole('dialog', { name: 'Invitations' })).toBeNull(),
  );
  expect(
    screen.queryByRole('alertdialog', { name: 'Discard changes?' }),
  ).toBeNull();
  expect(api).toHaveBeenCalledWith(
    expect.objectContaining({ method: 'POST', path: 'users/invitations' }),
  );
});

it('still asks before leaving the addresses of an invitation that failed to send', async () => {
  const user = userEvent.setup();
  setup(
    everything,
    undefined,
    '/settings/users?invite=1',
    () =>
      new Response(
        JSON.stringify({
          error: { code: 'INTERNAL_ERROR', message: 'Simulated failure' },
        }),
        { status: 500, headers: { 'content-type': 'application/json' } },
      ),
  );
  await fillInvite(user);
  const invite = screen.getByRole('dialog', {
    name: users.dialogs.inviteTitle,
  });
  expect(await within(invite).findByRole('alert')).toBeVisible();
  await user.click(within(invite).getByRole('button', { name: /Cancel/u }));
  expect(
    await screen.findByRole('alertdialog', { name: 'Discard changes?' }),
  ).toBeVisible();
  expect(within(invite).getByLabelText(/Email addresses/u)).toHaveValue(
    'bob@example.test',
  );
});

it('opens Reset password for the user the address names', async () => {
  setup(everything, undefined, '/settings/users?password=alice');
  expect(
    await screen.findByRole('dialog', { name: users.dialogs.passwordTitle }),
  ).toBeVisible();
});

it('deletes a user once confirmed, and says why when the CRM refuses', async () => {
  const user = userEvent.setup();
  let refuse = true;
  const { api } = setup(everything, () =>
    refuse
      ? Response.json(
          { error: { code: 'BAD_REQUEST', message: 'holds records' } },
          { status: 400 },
        )
      : new Response(null, { status: 204 }),
  );
  await screen.findByRole('link', { name: 'Alice' });
  await user.click(screen.getByRole('button', { name: ACTIONS }));
  await user.click(
    await screen.findByRole('menuitem', { name: users.actions.delete }),
  );
  const dialog = await screen.findByRole('alertdialog');
  expect(
    within(dialog).getByText(
      users.confirm.deleteTitle.replace('{{name}}', 'Alice'),
    ),
  ).toBeVisible();
  await user.click(
    within(dialog).getByRole('button', { name: users.actions.delete }),
  );
  expect(
    await within(dialog).findByText(users.errors.holdsRecords),
  ).toBeVisible();
  refuse = false;
  await user.click(
    within(dialog).getByRole('button', { name: users.actions.delete }),
  );
  await waitFor(() =>
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument(),
  );
  expect(
    api.mock.calls.filter(
      ([call]) => call.method === 'DELETE' && call.path === 'users/alice',
    ),
  ).toHaveLength(2);
});

it('offers none of them without the users plugin actions', async () => {
  setup({
    unrestricted: false,
    permissions: [
      { resource: { type: 'user', id: '*' }, action: 'read', allowed: true },
    ],
  } as unknown as AuthorizationSnapshot);
  await screen.findByText('Alice');
  expect(screen.queryByRole('button', { name: users.invite })).toBeNull();
  // No action on the row at all: no menu.
  expect(screen.queryByRole('button', { name: ACTIONS })).toBeNull();
});
