// Ejected from @nocobase/app-plugin-users@2.0.0-beta.28: client/pages/users/users.tsx (sha256:b35840844af2) units: settingsUsers
import { useApiClient, useSubmission, useToaster } from '@nocobase/app-client';
import {
  UsersClient,
  useUserPermission,
  useUsersList,
  type ManagedUser,
  type UserFormOutletContext,
} from '@nocobase/app-plugin-users/client';
import { APP_NS, useTranslation } from '@nocobase/i18n/client';
import type { ColumnDef } from '@tanstack/react-table';
import { PlusIcon } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactElement,
} from 'react';
import { Link, Outlet, useLocation, useResolvedPath } from 'react-router';

import { BackButton } from '#components/back-button';
import { DataTable, DataTableColumnHeader } from '#components/data-table';
import { type FilterDimension, FilterMenu } from '#components/filter-menu';
import { PageContainer } from '#components/page-container';
import { PageHeader } from '#components/page-header';
import { RecordLink } from '#components/record-link';
import { RowActions } from '#components/row-actions';
import { StatusBadge } from '#components/status-badge';
import { Button } from '#components/ui/button';
import { cn } from 'cn';

// Application change (NocoCRM): what the plugin's list leaves out. Invite users beside New user, Reset password and
// Delete in a row's menu, the pending invitations under the table (pages/settings/accounts/), and the filters in the
// header's Filters menu with the search box among them, as every CRM list has them. The list's data, URL and paging
// stay the plugin's (`useUsersList`); the table is the CRM's own DataTable, so the page looks like the CRM's lists.
import InviteUsersDialog from '../../../../../pages/settings/accounts/invite.js';
import ResetPasswordDialog from '../../../../../pages/settings/accounts/password.js';
import {
  INVITE_PARAM,
  PASSWORD_PARAM,
} from '../../../../../pages/settings/accounts/dialog-param.js';
import {
  InviteUsersButton,
  PendingInvitations,
} from '../../../../../pages/settings/accounts/user-extras.js';
import { useUserExtras } from '../../../../../pages/settings/accounts/user-row-extras.js';
import {
  ConfirmAction,
  SettingsError,
} from '../../../../../pages/settings/shared.js';

/** A row of the list: what `GET /users` returns. Widen it with the fields an application's list route adds. */
type User = ManagedUser;

// The account states the status filter offers, as the URL and the server take them.
const STATUSES = ['enabled', 'disabled'] as const;

function UserName({ user }: { readonly user: User }): ReactElement {
  const canUpdate = useUserPermission('update', user.id);
  const canAssign = useUserPermission('assign-role', user.id);
  const location = useLocation();
  return canUpdate || canAssign ? (
    <RecordLink to={{ pathname: `${user.id}/edit`, search: location.search }}>
      {user.name}
    </RecordLink>
  ) : (
    <span className='font-medium'>{user.name}</span>
  );
}

/**
 * A row's actions: the plugin's Disable, Enable and Revoke sessions, then the CRM's Reset password and Delete
 * (user-row-extras.tsx), Delete last as destructive. The plugin's `UserActions` takes no further actions, hence this
 * copy of it.
 */
function UserActions({
  user,
  reload,
}: {
  readonly user: User;
  readonly reload: (updated?: User) => void;
}): ReactElement {
  const { t } = useTranslation('@nocobase/app-plugin-users');
  const api = useApiClient();
  const toaster = useToaster();
  const client = useMemo(() => new UsersClient(api), [api]);
  const canDisable = useUserPermission('disable', user.id);
  const canEnable = useUserPermission('enable', user.id);
  const canRevoke = useUserPermission('revoke-sessions', user.id);
  const extras = useUserExtras(user, () => reload());
  const [action, setAction] = useState<
    'disable' | 'enable' | 'revokeSessions'
  >();
  const [requestBusy, setRequestBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  const submission = useSubmission();
  const busy = requestBusy || submission.submitting;
  const run = async () => {
    if (!action) return;
    setRequestBusy(true);
    setError(undefined);
    try {
      const outcome = await submission.run(
        { action, id: user.id },
        async (key) => ({
          updated:
            action === 'disable'
              ? await client.disable<User>(user.id, key)
              : action === 'enable'
                ? await client.enable<User>(user.id, key)
                : (await client.revokeSessions(user.id, key), undefined),
        }),
      );
      if (!outcome) return;
      toaster.show({
        type: 'success',
        title: t(`management.userActionSaved.${action}`, { name: user.name }),
      });
      setAction(undefined);
      reload(outcome.updated ?? undefined);
    } catch (next) {
      setError(next);
    } finally {
      setRequestBusy(false);
    }
  };
  return (
    <>
      <RowActions
        label={t('management.actionsFor', { name: user.name })}
        actions={[
          !user.disabledAt &&
            canDisable && {
              key: 'disable',
              label: t('management.disable'),
              onClick: () => setAction('disable'),
            },
          Boolean(user.disabledAt) &&
            canEnable && {
              key: 'enable',
              label: t('management.enable'),
              onClick: () => setAction('enable'),
            },
          canRevoke && {
            key: 'revokeSessions',
            label: t('management.revokeSessions'),
            onClick: () => setAction('revokeSessions'),
          },
          ...extras.actions,
        ]}
      />
      {extras.dialogs}
      <ConfirmAction
        open={Boolean(action)}
        title={t(
          `management.${action === 'disable' ? 'disableTitle' : action === 'enable' ? 'enableTitle' : 'revokeTitle'}`,
          { name: user.name },
        )}
        description={
          <>
            <p>
              {t(
                action === 'disable'
                  ? 'management.disableHint'
                  : action === 'enable'
                    ? 'management.enableHint'
                    : 'management.revokeHint',
              )}
            </p>
            <SettingsError error={error} />
          </>
        }
        confirmLabel={t(`management.${action ?? 'confirm'}`)}
        busy={busy}
        onCancel={() => setAction(undefined)}
        onConfirm={() => void run()}
      />
    </>
  );
}

/**
 * User management at `/settings/users`: the users table with the Filters menu (search, Status, Role) and sorting by
 * name, the New user dialog and Edit user drawer opening over it, and the CRM's Invite and Reset password dialogs,
 * opened by the list's own search parameters (accounts/dialog-param.ts).
 */
export default function UsersPage(): ReactElement {
  // The plugin's namespace, written out so that an application's locale checks see these keys are the plugin's.
  const { t } = useTranslation('@nocobase/app-plugin-users');
  const list = useUsersList<User>();
  const { reload, assignedRoles, table } = list;
  const location = useLocation();
  const dialogParams = new URLSearchParams(location.search);
  const listPath = useResolvedPath('.').pathname;
  // Focus that the plugin returns to its search box (back from a drawer, after an update) lands on the Filters
  // button, the search box being inside its menu.
  const filtersRef = useRef<HTMLDivElement>(null);
  const focusFilters = useCallback(
    () => filtersRef.current?.querySelector<HTMLElement>('button')?.focus(),
    [],
  );
  const previousPathRef = useRef(location.pathname);
  useEffect(() => {
    const returned =
      previousPathRef.current !== location.pathname &&
      location.pathname === listPath;
    previousPathRef.current = location.pathname;
    if (!returned) return;
    const frame = requestAnimationFrame(() => {
      if (
        document.activeElement === document.body ||
        !document.activeElement?.isConnected
      )
        focusFilters();
    });
    return () => cancelAnimationFrame(frame);
  }, [focusFilters, listPath, location.pathname]);
  const reloadRow = useCallback(
    (updated?: User) => {
      reload(updated);
      if (updated && location.pathname === listPath)
        requestAnimationFrame(focusFilters);
    },
    [reload, location.pathname, listPath, focusFilters],
  );
  const columns = useMemo<ColumnDef<User>[]>(
    () => [
      {
        accessorKey: 'name',
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title={t('management.name')} />
        ),
        enableHiding: false,
        cell: ({ row }) => <UserName user={row.original} />,
      },
      {
        accessorKey: 'email',
        header: t('management.email'),
        enableSorting: false,
        cell: ({ row }) => (
          <span className='block max-w-64 truncate' title={row.original.email}>
            {row.original.email}
          </span>
        ),
      },
      {
        id: 'status',
        header: t('management.status'),
        enableSorting: false,
        cell: ({ row }) => (
          <StatusBadge tone={row.original.disabledAt ? 'neutral' : 'success'}>
            {t(
              row.original.disabledAt
                ? 'management.disabled'
                : 'management.enabled',
            )}
          </StatusBadge>
        ),
      },
      {
        id: 'roles',
        header: t('management.assignedRoles'),
        enableSorting: false,
        cell: ({ row }) => assignedRoles(row.original),
      },
      {
        id: 'actions',
        header: () => (
          <span className='sr-only'>{t('management.actions')}</span>
        ),
        enableSorting: false,
        cell: ({ row }) => (
          <UserActions user={row.original} reload={reloadRow} />
        ),
      },
    ],
    [t, reloadRow, assignedRoles],
  );
  // Invite users beside New user, shown as New user is, once the list has answered.
  const answered =
    table.listState === 'empty' ||
    table.listState === 'ready' ||
    table.listState === 'no-results' ||
    table.listState === 'refresh-failed';
  const filterDimensions: FilterDimension[] = [
    {
      key: 'status',
      label: t('management.status'),
      options: STATUSES.map((value) => ({
        value,
        label: t(`management.${value}`),
      })),
      value: list.status === 'all' ? null : list.status,
      onChange: (value) => list.setStatus(value ?? 'all'),
    },
    {
      key: 'role',
      label: t('management.assignedRoles'),
      options: list.role.choices,
      value: list.role.selected === 'all' ? null : list.role.selected,
      onChange: (value) => list.role.select(value ?? 'all'),
    },
  ];
  const outlet: UserFormOutletContext<User> = { reload: reloadRow };
  return (
    <>
      <PageContainer>
        {list.returnTo && (
          <BackButton to={list.returnTo}>
            {t('management.backToSource')}
          </BackButton>
        )}
        <PageHeader
          title={t('management.users')}
          // The CRM's wording, which says what a new account starts with.
          description={t('settings.usersDescription', { ns: APP_NS })}
          actions={
            <>
              <div ref={filtersRef} className='contents'>
                <FilterMenu
                  dimensions={filterDimensions}
                  keyword={{
                    applied:
                      new URLSearchParams(location.search).get('q') ?? '',
                    inputProps: {
                      value: list.search.value,
                      onCompositionStart: () => list.search.setComposing(true),
                      onCompositionEnd: () => list.search.setComposing(false),
                      onChange: (event) =>
                        list.search.setValue(event.target.value),
                    },
                    onClear: () => list.search.setValue(''),
                    placeholder: t('management.userSearch'),
                  }}
                  onClear={table.clearFilters}
                />
              </div>
              {answered ? (
                <>
                  <InviteUsersButton />
                  {list.canCreate ? (
                    <Button
                      nativeButton={false}
                      render={
                        <Link
                          to={{ pathname: 'create', search: location.search }}
                        />
                      }
                    >
                      <PlusIcon />
                      {t('management.newUser')}
                    </Button>
                  ) : null}
                </>
              ) : undefined}
            </>
          }
        />
        {table.roleFilterIncomplete && (
          <p role='alert' className='text-sm text-destructive'>
            {t('management.roleFilterIncomplete')}
          </p>
        )}
        <SettingsError error={table.optionsError} retry={table.reloadOptions} />
        <DataTable<User>
          columns={columns}
          data={list.rows}
          getRowId={(row) => row.id}
          manualPagination
          rowCount={table.rowCount}
          paginationState={table.paginationState}
          onPaginationChange={table.onPaginationChange}
          sortingState={table.sortingState}
          onSortingChange={table.onSortingChange}
          sortableColumns={table.sortableColumns}
          pageSizeOptions={table.pageSizeOptions}
          manualSorting
          showSelectedCount={false}
          loading={table.loading}
          loadingIdentity={table.loadingIdentity}
          listState={table.listState}
          onRetry={table.retry}
          onClearFilters={table.clearFilters}
        />
        {list.rows.length > 0 || table.total !== undefined ? (
          // A previous query's total keeps its line but is never shown as the current one.
          <p
            className={cn(
              'text-sm text-muted-foreground',
              table.total === undefined && 'invisible',
            )}
            aria-hidden={table.total === undefined || undefined}
          >
            {t('management.total', { count: table.total ?? 0 })}
          </p>
        ) : null}
        <PendingInvitations />
      </PageContainer>
      <Outlet context={outlet} />
      {dialogParams.has(INVITE_PARAM) ? <InviteUsersDialog /> : null}
      {dialogParams.get(PASSWORD_PARAM) ? (
        <ResetPasswordDialog
          userId={dialogParams.get(PASSWORD_PARAM) ?? ''}
          reload={reloadRow}
        />
      ) : null}
    </>
  );
}
