import type { ReactElement } from 'react';
import type {
  InboxDetailToolbarInput,
  InboxPartProps,
} from '@nocobase/app-plugin-notification-in-app/client';
import { Maximize2 } from 'lucide-react';
import { Link } from 'react-router';
import { Button } from '#components/ui/button';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '#components/ui/tooltip';
import { useCrmText } from './api.js';
import { RecordPaneFrame } from './inbox-decisions-view.js';
import { noticeRecordOf } from './inbox-notice-record.js';

// The body of the inbox's detail pane while one of the CRM's notifications is
// picked, under the pane's header: the record it is about, as an AI
// suggestion's pane draws its record (RecordPaneFrame), its timeline at the
// comment or the reply a mention or a reply notification is about, without
// the bar that pane has: the header above already says what happened and
// opens its page from its tools (NoticeOpenButton). The header's own back button returns to the
// list on a narrow screen.
export function CrmNoticeDetail({
  entry,
}: InboxPartProps<boolean>): ReactElement | null {
  const data = noticeRecordOf(entry);
  if (!data) return null;
  // The comment or the reply itself, its thread unfolded around it.
  const focus = data.comment?.id || data.comment?.thread || undefined;
  return (
    <RecordPaneFrame
      entity={data.entity}
      recordId={data.recordId}
      focus={focus}
      paneKey={entry.item.id}
      bar={false}
    />
  );
}

// The way to the record's full page in the detail pane's header, before its
// read and delete buttons, for a notification whose record the pane shows:
// the header leaves out its title, which led there (client/pages/inbox.tsx).
// At the comment a mention or a reply is about, as the timeline below is.
export function NoticeOpenButton({
  entry,
}: InboxDetailToolbarInput): ReactElement | null {
  const { text } = useCrmText();
  const data = noticeRecordOf(entry);
  if (!data) return null;
  const focus = data.comment?.id || data.comment?.thread || undefined;
  const search = focus ? `?focus=${encodeURIComponent(focus)}` : '';
  const label = text('openFullPage');
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            variant='ghost'
            size='icon-sm'
            aria-label={label}
            nativeButton={false}
            render={
              <Link to={`/${data.entity}/${data.recordId}/history${search}`} />
            }
          />
        }
      >
        <Maximize2 />
      </TooltipTrigger>
      <TooltipContent side='bottom'>{label}</TooltipContent>
    </Tooltip>
  );
}
