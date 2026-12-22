import { crmNoticeRenderer } from './inbox-notices.js';
import { useCan } from '@nocobase/app-plugin-authorization/client';
import { useMemo } from 'react';
import {
  infoCategory,
  todayCategory,
  type InboxCollectionCategory,
  type InboxCollectionInput,
  type InboxCollectionState,
  type InboxRegistry,
} from '@nocobase/app-plugin-notification-in-app/client';
import { useCrmText } from './api.js';
import {
  DECISIONS_CATEGORY,
  DECISION_PARAM,
  useDecisions,
} from './inbox-decisions-data.js';
import { DecisionDetail, DecisionList } from './inbox-decisions-view.js';
import { queryListState } from './list-state.js';

// The AI's suggestions as a category of the inbox (inbox-decisions-data.ts
// says what they are).

// The inbox's registry: the AI's suggestions, for whoever may see them (the
// assistant on and the page grant crm-decisions, which the permission sets
// still give), then the in-app notifications. The changes agents suggest in
// conversations are not here: they are decided in their conversation and on
// the records they change (plan-card.tsx). The notifications are grouped
// as the plugin's default registry groups them, today's (the viewer's own
// day) then the earlier ones; its decision category is left out: nothing in
// the CRM sends a notice of kind decision.
export function useCrmInboxRegistry(): {
  registry: InboxRegistry;
  key: string;
  // Whether the suggestions show, and with them the inbox's tabs.
  suggestions: boolean;
} {
  const { text } = useCrmText();
  const { can } = useCan({
    resource: { type: 'page', id: 'crm-decisions' },
    action: 'access',
  });
  // What the AI suggested shows with or without a model to ask now: a
  // deployment without one (an external demo) shows the demo's.
  const shown = can;
  const label = text('inbox.suggestions');
  const registry = useMemo<InboxRegistry>(
    () => ({
      // The CRM's notifications drawn with who, when and their record.
      renderers: [crmNoticeRenderer],
      feeds: [],
      categories: [
        ...(shown ? [decisionsCategory(label)] : []),
        todayCategory,
        infoCategory,
      ],
    }),
    [shown, label],
  );
  // The categories are fixed for a mounted inbox, whose collections are
  // hooks: a change remounts it.
  return {
    registry,
    key: shown ? 'suggestions' : 'notifications',
    suggestions: shown,
  };
}

function decisionsCategory(label: string): InboxCollectionCategory {
  return {
    type: 'collection',
    id: DECISIONS_CATEGORY,
    label: () => label,
    param: DECISION_PARAM,
    params: [],
    // Only To do: in All the group would follow every notification loaded.
    views: ['todo'],
    useCollection: useDecisionsCollection,
    Detail: DecisionDetail,
  };
}

function useDecisionsCollection({
  selectedId,
  onSelect,
}: InboxCollectionInput): InboxCollectionState {
  const query = useDecisions();
  const items = useMemo(() => query.data?.data ?? [], [query.data]);
  // Only a pick or a deep link loads the record, timeline and mail.
  const list = (
    <DecisionList
      items={items}
      selectedId={selectedId}
      onSelect={onSelect}
      state={queryListState(query, items.length, false)}
      onRetry={() => void query.refetch()}
      busy={query.isFetching}
    />
  );
  return {
    // Shown while there is any, handled or not, so that the way to the
    // handled ones stays in reach when nothing waits.
    count: items.length,
    loaded: !query.isLoading,
    // The plugin's page counts beside To do only the in-app items that wait;
    // the menu's count beside the inbox adds what waits here
    // (waiting-count.ts).
    group: list,
    list,
  };
}
