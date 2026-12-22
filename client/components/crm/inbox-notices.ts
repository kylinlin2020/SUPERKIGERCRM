import {
  Bell,
  Building2,
  Handshake,
  ListChecks,
  Radar,
  SquareCheckBig,
  UserRound,
  type LucideIcon,
} from 'lucide-react';
import {
  defineInboxRenderer,
  type InboxNotice,
  type InboxSource,
} from '@nocobase/app-plugin-notification-in-app/client';
import { CrmNoticeDetail } from './inbox-notice-detail.js';
import { showsRecord } from './inbox-notice-record.js';
import {
  relativeTime,
  sentence,
  toText,
  useCrmText,
  useMetadata,
} from './api.js';

// The inbox's knowledge of the notifications the CRM sends (the server's
// notices.ts): the in-app plugin's InboxSource asks the CRM about each in-app
// item by its notification id, and this renderer draws those it knows — the
// record's kind on the card; picked, the record under the detail pane's
// header, at the comment it concerns (inbox-notice-detail.tsx).
// An item the CRM did not send keeps the inbox's plain rendering.

export const crmInboxSource: InboxSource = {
  id: 'crm',
  notices: async (notificationIds, { api, signal }) => {
    if (!notificationIds.length) return [];
    const response = await api.request<{ data?: unknown }>({
      path: `notices?ids=${encodeURIComponent(notificationIds.join(','))}`,
      signal,
    });
    // What it does not know stays a plain notification.
    return Array.isArray(response?.data)
      ? (response.data as InboxNotice[])
      : [];
  },
};

// The record's menu icon.
const ICONS: Record<string, LucideIcon> = {
  leads: Radar,
  opportunities: Handshake,
  companies: Building2,
  contacts: UserRound,
  tasks: SquareCheckBig,
  approvals: ListChecks,
};

export const crmNoticeRenderer = defineInboxRenderer<boolean>({
  source: 'crm',
  icon: (entry) => ICONS[entry.notice?.subject?.type ?? ''] ?? Bell,
  useWording() {
    const { text, language } = useCrmText();
    const { data: meta } = useMetadata();
    return {
      // The record's kind, as the card names it. The detail's header, which
      // shows the record below and leaves out its own title
      // (client/pages/inbox.tsx), says in its place what happened, who
      // caused it (notices.ts, none for a reminder or a signal) and when.
      label: (entry, where) => {
        if (where !== 'detail' || !showsRecord(entry))
          return sentence(
            toText(text(`entity.${entry.notice?.subject?.type ?? ''}`)),
          );
        const actorId = toText(entry.notice?.data?.actorId);
        const who = actorId
          ? meta?.users.find((user) => user.id === actorId)?.name
          : undefined;
        const when = relativeTime(
          entry.item.createdAt,
          language,
          Date.now(),
          text('justNow'),
        );
        return [entry.item.title, who, when].filter(Boolean).join(' · ');
      },
      // The sentence is the record's name: on the card, and in the detail
      // pane only when no record is shown under its header, whose heading
      // names it (the model, true then; the card is given none).
      text: ({ item }, recordShown) => ({
        title: item.title ?? '',
        sentence:
          !recordShown && item.body && item.body !== item.title
            ? item.body
            : null,
      }),
    };
  },
  useModel: showsRecord,
  Body: CrmNoticeDetail,
});
