import { toText } from './api.js';
import { useState, type ReactElement, type ReactNode } from 'react';
import {
  useCrmApi,
  useCrmText,
  useMetadata,
  useRefresh,
  arrayValues,
  type Entity,
  type Data,
  type CrmRecord,
} from './api.js';
import { FileCards } from './comment-files.js';
import { useCommentFileList } from './comment-uploads.js';
import { ConfirmDialog } from './confirm-dialog.js';

// The lead's own uploads plus everything attached to its tasks, so the tab
// answers "what documents exist for this lead" rather than "what is on this row".
// Each file remembers which record holds it, because removing one has to unlink
// it from that record, not from the lead.
export function RecordAttachments({
  entity,
  record,
  tasks,
  opportunities = [],
  approvals = [],
  editable,
  onError,
  uploader,
}: {
  entity: Entity;
  record: CrmRecord;
  tasks: Data[];
  // A company's or contact's opportunities: their proposals and contracts
  // are the files most often wanted from the customer's side.
  opportunities?: Data[];
  // An opportunity's approval requests, whose files back the decision.
  approvals?: Data[];
  editable: boolean;
  onError: (error: unknown) => void;
  // The upload zone, rendered under the record's own group so adding a
  // file happens where those files are listed.
  uploader?: ReactNode;
}): ReactElement {
  const api = useCrmApi();
  const refresh = useRefresh();
  const { text } = useCrmText();
  const { data: meta } = useMetadata();
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState('');
  // The comments' files, removed only by editing their comment; one shown
  // among the record's own or a linked record's is listed there.
  const commentFiles = useCommentFileList(entity, toText(record.id));
  const sources = new Map<string, { entity: Entity; record: Data }>();
  for (const id of arrayValues(record.attachments))
    sources.set(toText(id), { entity, record });
  for (const task of tasks)
    for (const id of arrayValues(task.attachments))
      sources.set(toText(id), { entity: 'tasks', record: task });
  for (const opportunity of opportunities)
    for (const id of arrayValues(opportunity.attachments))
      sources.set(toText(id), { entity: 'opportunities', record: opportunity });
  for (const approval of approvals)
    for (const id of arrayValues(approval.attachments))
      sources.set(toText(id), { entity: 'approvals', record: approval });
  const remove = (id: string): void => {
    const source = sources.get(id);
    if (!source) return;
    void (async () => {
      setBusy(true);
      try {
        await api(
          `${toText(source.entity)}/${toText(source.record.id)}`,
          'PATCH',
          {
            attachments: arrayValues(source.record.attachments)
              .map(toText)
              .filter((file) => file !== id),
          },
        );
        await refresh();
        setPending('');
      } catch (cause) {
        onError(cause);
      } finally {
        setBusy(false);
      }
    })();
  };
  const pendingSource = pending ? sources.get(pending) : undefined;
  const own = [...sources.entries()]
    .filter(([, source]) => source.entity === entity)
    .map(([id]) => id);
  // An object without an attachments field (a contact) shows only the
  // linked groups: there is nothing of its own to list or upload to.
  const hasOwnFiles = 'attachments' in record;
  // The linked groups, each shown when the record has any such links.
  const linked: {
    entity: Entity;
    label: string;
    records: Data[];
  }[] = [
    {
      entity: 'tasks',
      label: 'attachmentsFromTasks',
      records: tasks,
    },
    {
      entity: 'opportunities',
      label: 'attachmentsFromOpportunities',
      records: opportunities,
    },
    {
      entity: 'approvals',
      label: 'attachmentsFromApprovals',
      records: approvals,
    },
  ];
  const filesFrom = (source: Entity): string[] =>
    [...sources.entries()]
      .filter(([, s]) => s.entity === source)
      .map(([id]) => id);
  return (
    <div className='space-y-6'>
      {/* Two groups rather than one mixed list, both always shown: which
          record a file belongs to decides what removing it changes, and an
          empty group still tells the reader where an upload would land. */}
      {hasOwnFiles && (
        <div className='space-y-2'>
          <p className='text-xs font-medium text-muted-foreground'>
            {text('attachmentsOwn', {
              entity: text(`entity.${toText(entity)}`),
            })}
          </p>
          {uploader}
          <FileCards
            rows
            ids={own}
            onRemove={editable ? setPending : undefined}
            empty={text('noAttachments')}
            className=''
          />
        </div>
      )}
      {!hasOwnFiles &&
        !commentFiles.length &&
        !linked.some((g) => filesFrom(g.entity).length > 0) && (
          <p className='text-sm text-muted-foreground'>
            {text('noAttachments')}
          </p>
        )}
      {linked
        // A group with no files says nothing: left out.
        .filter(
          (group) =>
            group.entity !== entity && filesFrom(group.entity).length > 0,
        )
        .map((group) => (
          <div key={group.entity} className='space-y-2'>
            <p className='text-xs font-medium text-muted-foreground'>
              {text(group.label)}
            </p>
            <FileCards
              rows
              ids={filesFrom(group.entity)}
              onRemove={editable ? setPending : undefined}
              className=''
              // The record it came from, by name, on hover.
              detail={(id: string) =>
                toText(sources.get(id)?.record.name ?? '')
              }
            />
          </div>
        ))}
      {commentFiles.some((file) => !sources.has(file.fileId)) ? (
        <div className='space-y-2'>
          <p className='text-xs font-medium text-muted-foreground'>
            {text('attachmentsFromComments')}
          </p>
          <FileCards
            rows
            ids={[
              ...new Set(
                commentFiles
                  .filter((file) => !sources.has(file.fileId))
                  .map((file) => file.fileId),
              ),
            ]}
            className=''
            // Who attached it, as the timeline names the comment's writer.
            detail={(fileId) => {
              const writer = commentFiles.find(
                (file) => file.fileId === fileId,
              )?.actorId;
              return meta?.users.find((user) => user.id === writer)?.name;
            }}
          />
        </div>
      ) : null}
      {pending && (
        <ConfirmDialog
          title={text('removeFileTitle')}
          description={
            // Say which record when the file is not this one's own, because
            // the record being changed is not the one the user is looking at.
            pendingSource && pendingSource.entity !== entity
              ? `${toText(
                  text('removeFileFromRecord', {
                    entity: text(`entity.${toText(pendingSource.entity)}`),
                    name: toText(pendingSource.record.name),
                  }),
                )} ${toText(text('removeFileHint'))}`
              : text('removeFileHint')
          }
          busy={busy}
          onCancel={() => setPending('')}
          onConfirm={() => remove(pending)}
        />
      )}
    </div>
  );
}
