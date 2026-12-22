import { useSyncServerLocale } from '@nocobase/app-plugin-i18n/client';
import {
  Fragment,
  lazy,
  Suspense,
  useState,
  type ComponentProps,
  useMemo,
  type CSSProperties,
  type ReactElement,
} from 'react';
import type { AppClientRegisteredRoute } from '@nocobase/app-client/plugins';
import { Outlet, useLocation } from 'react-router';

import { BrandWatermark } from '#components/brand-watermark';
import { Breadcrumbs } from '#components/breadcrumbs';

import { PersonalSettingsDialog } from '../routing/personal-settings-dialog.js';
import { RouteTreeProvider } from '../routing/route-context.js';
import { RouteLeaveBoundary } from '../routing/route-leave-boundary.js';

import {
  AppAsideOutlet,
  AppLayoutProviders,
  PageBreadcrumbProvider,
  PersonalSettingsBackground,
} from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { LayoutHeader } from './components/layout-header.js';
import {
  AppSidebar,
  AppSidebarProvider,
  AppSidebarToggle,
} from './components/app-sidebar.js';
import {
  NavigationMenu,
  type NavigationBadge,
} from './components/navigation-menu.js';
// Application changes: what the counts beside "Inbox", "Tasks", "Approvals",
// "Mailbox" and "Auto follow-up" read (waiting-count.ts, mail-unread.ts),
// passed to the template's menu in its `badges`.
import {
  useApprovalsToDecide,
  useTasksDue,
  useInboxCount,
  useRunningAgents,
} from '../components/crm/waiting-count.js';
import { useCrmText } from '../components/crm/api.js';
import { useMailUnreadCount } from '../components/crm/mail-unread.js';
import { useChatPanel } from '@nocobase/app-plugin-agents/client/chat';
import { useGlobalSearch } from '../components/crm/global-search-state.js';
import { hideAssistantDock } from '../components/crm/dock-visibility.js';
import { useIsMobile } from '#hooks/use-mobile';
import {
  SearchHeaderButton,
  SearchNavButton,
} from '../components/crm/search-buttons.js';
import { AppBrand } from './components/app-brand.js';
import { HeaderActions } from './components/header-actions.js';
import { AppSidebarFooter } from './components/sidebar-footer.js';
import { SettingsBack } from './components/settings-back.js';
import { PersonalSettingsIdentity } from './components/personal-settings-identity.js';
import {
  buildPersonalSettingsNavigation,
  buildSettingsNavigation,
  matchRouteTree,
  useRouteNavigation,
  selectedNavigationId,
} from '../routing/route-navigation.js';
import { SETTINGS_HOME } from '#lib/navigation-transform';
import {
  isPersonalSettingsPath,
  isSettingsPath,
  useRememberSettingsReturn,
  withSettingsShell,
} from '../routing/settings-shell.js';

// The width the shell gives its pages, published to them so a child page layer keeps the same width. Outside the
// shell the variable is unset, so a layer in a standalone page (`layout: 'none'`) spans the width that page gives it.
const CONTENT_WIDTH = {
  '--app-layout-content-width': 'var(--app-content-max-width)',
} as CSSProperties;
const FULL_WIDTH = { '--app-layout-content-width': 'none' } as CSSProperties;

export interface AppLayoutProps {
  readonly routes: readonly AppClientRegisteredRoute[];
}

export function AppLayout({
  routes: registered,
}: AppLayoutProps): ReactElement {
  // The browser decides what it renders; this tells the server the same language so its messages match.
  useSyncServerLocale();

  const { t } = useTranslation();
  const { pathname } = useLocation();
  // The router already gathers settings pages under the Settings group; a layout given the registered routes does too.
  const routes = useMemo(() => withSettingsShell(registered), [registered]);
  const { items, denied, loading } = useRouteNavigation(routes);
  const access = useMemo(() => ({ denied, loading }), [denied, loading]);
  // System and personal settings pages replace the application's menu with their own, the way back first; elsewhere
  // the single System settings entry stands apart at the bottom of the menu, and personal settings open from the
  // account menu.
  const hasPersonalSettings = routes.some(
    (route) => route.surface === 'personalSettings',
  );
  const Background = hasPersonalSettings
    ? PersonalSettingsBackground
    : Fragment;
  const inPersonalSettings =
    hasPersonalSettings && isPersonalSettingsPath(pathname);
  const inSettings =
    (routes.some((route) => route.surface === 'systemSettings') &&
      isSettingsPath(pathname)) ||
    inPersonalSettings;
  const settingsItems = useMemo(
    () =>
      !inSettings || loading
        ? []
        : inPersonalSettings
          ? buildPersonalSettingsNavigation(routes, denied)
          : buildSettingsNavigation(routes, denied),
    [inSettings, inPersonalSettings, loading, routes, denied],
  );
  const settingsEntry = items.filter(
    (item) => item.route.name === SETTINGS_HOME,
  );
  const menuItems = inSettings
    ? settingsItems
    : items.filter((item) => item.route.name !== SETTINGS_HOME);
  const selectedKey = selectedNavigationId(
    routes,
    pathname,
    denied,
    inSettings ? settingsItems : undefined,
  );
  // Application change: the template's brand tint and watermark on the
  // overview alone; the record pages keep a plain ground.
  const brandSurface = pathname === '/';
  // A page within the theme's maximum content width unless its route spans the whole column (`layout: 'fullWidth'`).
  const fullWidth = useMemo(
    () =>
      matchRouteTree(routes, pathname)?.some(
        ({ route }) => route.layout === 'fullWidth',
      ) ?? false,
    [routes, pathname],
  );
  const navigationLabel = inPersonalSettings
    ? t('settings.personal.navigation')
    : inSettings
      ? t('settings.navigation', { defaultValue: 'Settings navigation' })
      : t('navigation.label', { defaultValue: 'Application navigation' });

  return (
    // The shell owns the business route tree used by its pages and navigation; the plugins' layout providers (such as
    // the Agent panel's) wrap all of it, so the header, the pages and the asides share them.
    <AppLayoutProviders>
      <RouteTreeProvider routes={routes} access={access}>
        <PageBreadcrumbProvider>
          <AppSidebarProvider>
            <AppSidebar
              // Application change: the search beside the brand
              // (search-dialog.tsx); in the collapsed sidebar, under the
              // overview.
              action={inSettings ? undefined : <SearchHeaderButton />}
              label={navigationLabel}
              footer={
                <>
                  {/* The System settings entry stays in view at the bottom of the sidebar, outside the scrolling menu. */}
                  {!inSettings && settingsEntry.length ? (
                    <div className='shrink-0 border-t border-sidebar-border'>
                      <NavigationMenu
                        items={settingsEntry}
                        label={t('settings.title')}
                        selectedKey={undefined}
                      />
                    </div>
                  ) : null}
                  <AppSidebarFooter />
                </>
              }
            >
              {inSettings ? <SettingsBack /> : null}
              {inPersonalSettings ? <PersonalSettingsIdentity /> : null}
              {/* Application change: in the business menu, Search under the
                  overview in the collapsed sidebar, which opens the global
                  search's dialog (search-dialog.tsx), and the CRM's counts. */}
              {inSettings ? (
                <NavigationMenu
                  items={menuItems}
                  label={navigationLabel}
                  selectedKey={selectedKey}
                  sections
                />
              ) : (
                <BusinessMenu
                  items={menuItems}
                  label={navigationLabel}
                  selectedKey={selectedKey}
                  sections
                />
              )}
            </AppSidebar>
            {/* Application change: crm-page-main lets the assistant panel push header and page aside (styles.css). */}
            <div className='crm-page-main flex min-w-0 flex-1 flex-col'>
              <LayoutHeader className='sticky top-0 z-40 justify-between gap-2'>
                {/* Application change: on a phone the brand sits closer to
                    the sidebar's toggle, the toggle's own padding being gap
                    enough. `group/header-start` lets the brand see whether the
                    trail offers a way back. */}
                <div className='group/header-start flex min-w-0 items-center gap-1.5 sm:gap-3'>
                  <AppSidebarToggle />
                  {/* Application change, kept where template 1.0.0-beta.92
                      dropped the phone header's brand: below md (the
                      breakpoint the trail and the sidebar use) the header shows
                      the brand, a size smaller below sm, on a page without a
                      parent, and the trail's back arrow with the page's title
                      in its place on a page with one, never both: with the
                      demo entry and the actions beside them they are wider than
                      the screen. The brand draws smaller still when even it is
                      (app-brand.tsx). */}
                  <div className='min-w-0 md:hidden group-has-[[data-breadcrumb-back]]/header-start:hidden'>
                    <AppBrand small />
                  </div>
                  <div className='hidden h-5 w-px shrink-0 bg-border md:block' />
                  {/* The current page's trail: the route tree's, or the one the page declares (`usePageBreadcrumb`). */}
                  <Breadcrumbs
                    className='hidden md:block group-has-[[data-breadcrumb-back]]/header-start:block'
                    denied={denied}
                  />
                </div>
                <HeaderActions />
              </LayoutHeader>
              {/* Application change: the global search's dialog, which ⌘K or
                  the menu's Search opens (search-dialog.tsx). */}
              <SearchHost />
              {/* The content row: the page, and beside it the asides plugins register (such as the Agent panel),
            which take the width they need while the page narrows. */}
              <div className='relative flex min-h-0 flex-1'>
                <main
                  className={
                    brandSurface
                      ? 'app-brand-surface relative isolate min-h-0 min-w-0 flex-1 overflow-hidden'
                      : 'relative min-h-0 min-w-0 flex-1 overflow-hidden'
                  }
                >
                  {brandSurface ? (
                    <BrandWatermark className='-z-10 text-primary' />
                  ) : null}
                  {/* main only positions; the page scrolls in here, so a child page layer laid over main is neither
            moved by the page's scrolling nor stretched by its height. */}
                  <div className='h-full overflow-y-auto'>
                    <Background>
                      <RememberSettingsReturn inSettings={inSettings} />
                      {/* Every page, a plugin's included, renders here: this is where it takes the theme's maximum
                    content width (`--app-content-max-width`, 1440px, which the CRM held here as its own change
                    from 2026-12-02 until template 2.0.0-beta.13), or the whole column on a full-width route. The
                    child page layers inside it re-apply the same width. It stays unpositioned, so those layers keep
                    anchoring to main, and full height, so a page can fill it (a board). */}
                      <div
                        className='mx-auto h-full w-full max-w-(--app-layout-content-width)'
                        data-slot='app-content'
                        style={fullWidth ? FULL_WIDTH : CONTENT_WIDTH}
                      >
                        <RouteLeaveBoundary hidden={loading}>
                          <Outlet />
                        </RouteLeaveBoundary>
                      </div>
                    </Background>
                  </div>
                  {/* Application change: the assistant's entry, floating over
                      the bottom of this column (assistant-dock.tsx). */}
                  <DockHost pathname={pathname} />
                </main>
                <AppAsideOutlet />
                {/* Application change: the assistant's panel, inside the
                    Agents plugin's chat state that wraps this layout, where
                    the header button and the dock read it too
                    (agent-chat/panel.tsx). */}
                <PanelHost />
              </div>
            </div>
            {hasPersonalSettings && <PersonalSettingsDialog />}
          </AppSidebarProvider>
        </PageBreadcrumbProvider>
      </RouteTreeProvider>
    </AppLayoutProviders>
  );
}

function RememberSettingsReturn({
  inSettings,
}: {
  readonly inSettings: boolean;
}): null {
  // The layout's own answer for this location, so a page the application owns under a disabled surface is remembered.
  useRememberSettingsReturn(() => inSettings);
  return null;
}

// Application change: settings have a separate menu. Mount polling and
// realtime subscriptions only for the menu that renders their badges.
function BusinessMenu(
  props: ComponentProps<typeof NavigationMenu>,
): ReactElement {
  // Application change: the count beside the inbox in the menu and in the
  // tab's title.
  const inbox = useInboxCount();
  // And beside Approvals, those waiting on the reader's decision.
  const toDecide = useApprovalsToDecide();
  // And beside Tasks, the reader's due by the end of today, overdue too.
  const tasksDue = useTasksDue();
  // And beside Auto follow-up, the four agents' runs under way, as a live
  // badge.
  const running = useRunningAgents();
  const { text: crmText } = useCrmText();
  const runningCount = Object.values(running).reduce(
    (sum, count) => sum + count,
    0,
  );
  const runningBadges: Record<string, NavigationBadge> =
    runningCount > 0
      ? {
          'crm-agents': {
            count: runningCount,
            live: true as const,
            hint: crmText('agents.runningHint', { count: runningCount }),
          },
        }
      : {};
  const unreadMail = useMailUnreadCount();

  return (
    <NavigationMenu
      {...props}
      after={{ home: <SearchNavButton /> }}
      badges={{
        inbox,
        'crm-tasks': tasksDue,
        'crm-approvals': toDecide,
        ...runningBadges,
        'crm-mail': unreadMail,
      }}
    />
  );
}

const AgentPanel = lazy(async () => ({
  default: (await import('../components/crm/agent-chat/panel.js')).AgentPanel,
}));
const SearchDialog = lazy(async () => ({
  default: (await import('../components/crm/search-dialog.js'))
    .GlobalSearchDialog,
}));
const AssistantDock = lazy(async () => ({
  default: (await import('../components/crm/assistant-dock.js')).AssistantDock,
}));

function PanelHost() {
  const { open } = useChatPanel();
  return open ? (
    <Suspense fallback={null}>
      <AgentPanel />
    </Suspense>
  ) : null;
}

function SearchHost() {
  const search = useGlobalSearch();
  const [loaded, setLoaded] = useState(false);
  if (search?.open && !loaded) setLoaded(true);
  // Keep the shortcut target before the first open, and the dialog after
  // that for focus restoration and its exit animation.
  return (
    <>
      <span data-crm-search-host hidden />
      {loaded && (
        <Suspense fallback={null}>
          <SearchDialog />
        </Suspense>
      )}
    </>
  );
}

function DockHost({ pathname }: { pathname: string }) {
  const mobile = useIsMobile();
  if (mobile || hideAssistantDock(pathname)) return null;
  return (
    <Suspense fallback={null}>
      <AssistantDock />
    </Suspense>
  );
}
