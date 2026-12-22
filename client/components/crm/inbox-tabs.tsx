import {
  categoriesOfRegistry,
  IN_APP_NOTIFICATION_CLIENT_NAMESPACE,
  inboxFilterParams,
  readInboxFilter,
  useInboxUnreadCount,
  type InboxRegistry,
  type InboxView,
} from '@nocobase/app-plugin-notification-in-app/client';
import { useTranslation } from '@nocobase/i18n/client';
import { Bell, Sparkles } from 'lucide-react';
import type { ReactElement } from 'react';
import { useSearchParams } from 'react-router';
import { toText } from './api.js';
import { isDecided, useDecisions } from './inbox-decisions-data.js';
import { LinkTabs } from './link-tabs.js';

// The inbox's two views as tabs over its list, in place of the plugin's rail
// (client/pages/inbox.tsx hides the rail and the list's kind filter, and
// passes these as the list's footer, which the plugin draws in the bar at the
// list's top): AI suggestions (the plugin's To do) first, then Notifications
// (its All), drawn as the application's tabs (LinkTabs, a record page's),
// each with its count in muted figures, the unread notifications and the suggestions
// waiting on the reader. Named by the plugin's own view keys, which the CRM's
// locale files override, so the names stay those of one place. Picking a tab
// sets the address as the rail does: the view, no kind or category, nothing
// selected, Notifications too as `view=all`, since the page opens on the
// suggestions without one. Shown only to whoever sees the suggestions (useCrmInboxRegistry):
// for anyone else the inbox is its notifications alone, with no tabs.
export function CrmInboxTabs({
  registry,
}: {
  registry: InboxRegistry;
}): ReactElement {
  const { t } = useTranslation(IN_APP_NOTIFICATION_CLIENT_NAMESPACE);
  const [params] = useSearchParams();
  const categories = categoriesOfRegistry(registry);
  const { view } = readInboxFilter(params, categories);
  // The suggestions' own list, which the To do view shows, so no request of
  // its own: those of them still waiting.
  const decisions = useDecisions();
  const waiting = (decisions.data?.data ?? []).filter(
    (entry) => !isDecided(entry),
  ).length;
  const unread = useInboxUnreadCount().data ?? 0;
  // Each tab's address: its view, no kind or category, nothing selected.
  const to = (next: InboxView): string => {
    const current = new URLSearchParams(params);
    current.delete('item');
    const nextParams = inboxFilterParams(
      current,
      { view: next, kind: 'all', category: null },
      categories,
    );
    // Notifications named in the address, which the plugin leaves out as
    // its default: without a view the page opens on the suggestions
    // (client/pages/inbox.tsx), and the plugin reads `all` as its own.
    if (next === 'all') nextParams.set('view', 'all');
    const search = nextParams.toString();
    return search ? `?${search}` : '?';
  };
  const tabs = [
    {
      view: 'todo',
      label: t('inbox.views.todo'),
      icon: Sparkles,
      count: waiting,
    },
    { view: 'all', label: t('inbox.views.all'), icon: Bell, count: unread },
  ] as const;
  return (
    // As tall as the bar over a suggestion's record beside the list
    // (RecordPaneFrame), so the two rules meet in one line.
    <div data-crm-inbox-tabs='' className='w-full min-w-0 [&_[role=tab]]:h-11'>
      <LinkTabs
        // The rule runs the list's whole width, the tabs inset as its cards.
        className='px-4'
        tabs={tabs.map((tab) => ({
          to: to(tab.view),
          label: toText(tab.label),
          icon: tab.icon,
          selected: (view === 'todo') === (tab.view === 'todo'),
          extra:
            tab.count > 0 ? (
              <span className='text-xs text-muted-foreground tabular-nums'>
                {tab.count}
              </span>
            ) : null,
        }))}
      />
    </div>
  );
}
