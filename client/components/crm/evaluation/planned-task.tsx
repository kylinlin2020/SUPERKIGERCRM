import { isDeal } from '../verdict-label.js';
import {
  Fragment,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactElement,
  type ReactNode,
} from 'react';
import { CalendarPlus } from 'lucide-react';
import { Button } from '#components/ui/button';
import { Textarea } from '#components/ui/textarea';
import { LongText } from '../common.js';
import { OutcomeBox } from '../outcome.js';
import { Choice } from '../choice.js';
import { Input } from '#components/ui/input';
import { contactTime } from '../../../../server/providers/crm/zone-time.js';
import {
  mergePlanDescription,
  planDescription,
  type PlanPart,
} from '../../../../server/providers/crm/plan.js';
import { LONG_TEXT_LIMIT } from '../../../../server/providers/crm/limits.js';
import {
  localDate,
  toText,
  useCrmText,
  useMetadata,
  useRecord,
  type CrmRecord,
} from '../api.js';
import { deferred } from '../deferred.js';
import { type AnyVerdict, type FollowedEntity, type Plan } from './types.js';
import { stepsNext, carriedChanges } from './planning.js';

const DateTimeInput = deferred(
  async () => (await import('../datetime-input.js')).DateTimeInput,
);

// The task accepting creates, laid out as the task it will be:
// its title, when and whose, each changeable before accepting; the
// preparation, questions and email draft go into its description. A lead
// to follow up gets the next step, one to nurture its review task; a deal
// its next step, or the task to resume it (paused) or look in again (lost).
export function PlannedTask({
  verdict,
  entity,
  recordId,
  plan,
  onPlan,
  disabled,
  existing,
  overdue = false,
}: {
  verdict: AnyVerdict;
  entity: FollowedEntity;
  recordId: string;
  plan: Partial<Plan>;
  onPlan: (plan: Partial<Plan>) => void;
  disabled: boolean;
  // The planned task the step carries on, and whether its time has gone.
  existing?: CrmRecord;
  overdue?: boolean;
}): ReactElement | null {
  const { data: meta } = useMetadata();
  const { text, language } = useCrmText();
  const { data: followed } = useRecord(entity, recordId);
  // The field open for editing, and the plan as it was when it opened, for
  // Escape to go back to.
  const [editing, setEditing] = useState<keyof Plan | null>(null);
  // The start's date and time popup holds focus while open, so leaving the
  // text for it is not leaving the field; closing it is.
  const timePopupRef = useRef(false);
  const [before, setBefore] = useState<Partial<Plan>>({});
  if (!meta) return null;
  const follow = stepsNext(verdict);
  const record = followed?.record;
  // A task to come back to the record: when, and what it is called (the
  // server names it so when the name is left as it is).
  const later = isDeal(verdict)
    ? verdict.recommendation === 'pause'
      ? { inDays: verdict.resumeInDays, name: 'evaluation.deal.resumeName' }
      : { inDays: verdict.revisitInDays, name: 'evaluation.deal.revisitName' }
    : { inDays: verdict.reviewInDays, name: 'evaluation.reviewName' };
  // What the server plans when nothing here is changed.
  // Carrying on a task: its own values, its time moved only when it is
  // overdue, what to prepare added to what it says.
  // Under the headings in the AI's language, as the server writes them.
  const added = follow
    ? planDescription(verdict, meta.settings.aiLanguage)
    : '';
  const proposed: Plan = existing
    ? {
        name: toText(existing.name),
        dueAt: overdue
          ? contactTime(
              verdict.nextStep?.inDays ?? 0,
              meta.settings.timeZone,
            ).toISOString()
          : toText(existing.dueAt),
        ownerId: toText(verdict.nextStep?.ownerId || existing.ownerId),
        // This follow-up's parts in place of an earlier one's.
        description: mergePlanDescription(
          toText(existing.description),
          verdict,
          meta.settings.aiLanguage,
        ),
      }
    : {
        name: follow
          ? (verdict.nextStep?.subject ?? '')
          : `${toText(
              entity === 'leads'
                ? record?.company || record?.name
                : record?.name,
            )} ${toText(text(later.name))}`,
        dueAt: contactTime(
          (follow ? verdict.nextStep?.inDays : later.inDays) ?? 0,
          meta.settings.timeZone,
        ).toISOString(),
        // Whom the AI gave it to, else the record's owner.
        ownerId: toText(
          (follow && verdict.nextStep?.ownerId) ||
            record?.ownerId ||
            meta.userId,
        ),
        // A review task starts with none; a follow-up with what to prepare,
        // ask and send.
        description: added,
      };
  const value = { ...proposed, ...plan };
  // Done or not yet: done by default once its time has gone.
  const mode = plan.mode ?? (overdue ? 'report' : 'reschedule');
  // Telling what came of the task: it is shown as it was.
  const reporting = Boolean(existing) && mode === 'report';
  const set = (key: keyof Plan, next: string): void =>
    onPlan({ ...plan, [key]: next });
  // Sellers own tasks, as the task form offers them.
  const owners = meta.users
    .filter(
      (u) =>
        !u.disabled &&
        u.roles.some((r) =>
          ['sales-representative', 'sales-manager'].includes(r),
        ),
    )
    .map((u) => ({ value: u.id, label: u.name }));
  const open = (key: keyof Plan): void => {
    setBefore(plan);
    setEditing(key);
  };
  const close = (): void => setEditing(null);
  // A text input's keys: Enter (outside a long text) keeps the value,
  // Escape takes it back.
  const keys = (event: KeyboardEvent<HTMLElement>, multiline = false) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      onPlan(before);
      close();
    } else if (
      event.key === 'Enter' &&
      !multiline &&
      !event.nativeEvent.isComposing
    ) {
      event.preventDefault();
      close();
    }
  };
  // One row: its value as it reads, opened for editing by a double-click,
  // or Enter or F2 with focus, as every field of a record is.
  const row = (
    key: keyof Plan,
    label: string,
    shown: ReactNode,
    editor: ReactNode,
    editableField = true,
  ): ReactNode => {
    const canEdit = editableField && !reporting;
    return (
      <Fragment key={key}>
        <dt
          className={`text-muted-foreground ${key === 'description' ? 'self-start pt-1' : ''}`}
        >
          {label}
        </dt>
        <dd className='min-w-0'>
          {editing === key ? (
            editor
          ) : (
            <div
              role={canEdit && !disabled ? 'button' : undefined}
              tabIndex={canEdit && !disabled ? 0 : undefined}
              aria-label={canEdit && !disabled ? label : undefined}
              className={`-mx-2 min-h-7 rounded-md px-2 py-1 ${
                canEdit && !disabled
                  ? 'cursor-text transition-colors hover:bg-hover focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none'
                  : ''
              }`}
              onDoubleClick={canEdit && !disabled ? () => open(key) : undefined}
              onKeyDown={(event) => {
                if (
                  canEdit &&
                  !disabled &&
                  (event.key === 'Enter' || event.key === 'F2')
                ) {
                  event.preventDefault();
                  open(key);
                }
              }}
            >
              {shown}
            </div>
          )}
        </dd>
      </Fragment>
    );
  };
  return (
    <div className='grid gap-2 rounded-lg border border-border bg-background/60 p-3'>
      <p className='flex items-center gap-1.5 font-medium'>
        <CalendarPlus className='size-4 text-muted-foreground' />
        {text(
          !existing
            ? 'evaluation.plannedTask'
            : overdue
              ? 'evaluation.overdueTask'
              : 'evaluation.existingTask',
        )}
      </p>
      {/* What accepting changes on the task, or that it changes
          nothing. */}
      {existing && !reporting
        ? (() => {
            const changes = carriedChanges(existing, verdict, plan, overdue);
            if (changes.none)
              return (
                <p className='text-muted-foreground'>
                  {text('evaluation.noChange')}
                </p>
              );
            const colon = language.startsWith('zh') ? '：' : ': ';
            const items = [
              ...changes.fields.map(
                (key) =>
                  `${toText(text(key === 'ownerId' ? 'fields.ownerId' : `fields.${key}`))} ${toText(text('evaluation.change.changed'))}`,
              ),
              ...(changes.edited
                ? [
                    `${toText(text('fields.description'))} ${toText(text('evaluation.change.changed'))}`,
                  ]
                : (
                    Object.entries(changes.parts) as [
                      PlanPart,
                      'added' | 'changed' | 'kept',
                    ][]
                  ).map(
                    ([part, change]) =>
                      `${toText(text(`evaluation.${part}`))} ${toText(text(`evaluation.change.${change}`))}`,
                  )),
            ];
            return (
              <p className='text-muted-foreground'>
                {text('evaluation.afterAccept')}
                {colon}
                {items.join(' · ')}
              </p>
            );
          })()
        : null}
      {/* A task already planned: done (and what came of it), or not
          yet (prepared for, or, overdue, moved). */}
      {existing ? (
        // A segmented choice, as the timeline's filter: the one chosen
        // raised on white and bold, the other muted.
        <div
          role='radiogroup'
          aria-label={toText(text('evaluation.doneOrNot'))}
          className='flex w-fit gap-1 rounded-lg bg-muted p-0.5'
        >
          {(['report', 'reschedule'] as const).map((choice) => (
            <Button
              key={choice}
              type='button'
              size='sm'
              variant='ghost'
              role='radio'
              aria-checked={mode === choice}
              disabled={disabled}
              className={`h-7 px-3 ${
                mode === choice
                  ? 'bg-background font-medium text-foreground shadow-sm hover:bg-background'
                  : 'text-muted-foreground'
              }`}
              onClick={() => onPlan({ ...plan, mode: choice })}
            >
              {text(
                `evaluation.${
                  choice === 'report'
                    ? 'done'
                    : overdue
                      ? 'notDone'
                      : 'notDoneYet'
                }`,
              )}
            </Button>
          ))}
        </div>
      ) : null}
      {/* The task as it stands, always: changeable when it is to be
          planned or moved, only read when its outcome is being told. */}
      <dl className='grid grid-cols-[max-content_minmax(0,1fr)] items-center gap-x-3 gap-y-0.5'>
        {row(
          'name',
          toText(text('fields.name')),
          value.name,
          <Input
            autoFocus
            value={value.name}
            maxLength={255}
            aria-label={toText(text('fields.name'))}
            onChange={(event) => set('name', event.target.value)}
            onBlur={close}
            onKeyDown={(event) => keys(event)}
          />,
        )}
        {row(
          'dueAt',
          toText(text('fields.dueAt')),
          localDate(
            reporting && existing ? toText(existing.dueAt) : value.dueAt,
            language,
            meta.settings.timeZone,
          ),
          <div
            onBlur={(event) => {
              if (
                !timePopupRef.current &&
                !event.currentTarget.contains(event.relatedTarget)
              )
                close();
            }}
          >
            <DateTimeInput
              autoFocus
              label={toText(text('fields.dueAt'))}
              value={value.dueAt}
              onChange={(at) => {
                if (at) set('dueAt', at);
              }}
              onOpenChange={(isOpen) => {
                timePopupRef.current = isOpen;
                if (!isOpen) close();
              }}
              onKeyDown={(event) => keys(event)}
            />
          </div>,
        )}
        {/* Another owner only for whoever may assign records. */}
        {row(
          'ownerId',
          toText(text('fields.ownerId')),
          owners.find((o) => o.value === value.ownerId)?.label ??
            meta.users.find((u) => u.id === value.ownerId)?.name ??
            '',
          <Choice
            label={toText(text('fields.ownerId'))}
            value={value.ownerId}
            choices={owners}
            defaultOpen
            onOpenChange={(isOpen) => !isOpen && close()}
            onChange={(v) => {
              if (v) set('ownerId', v);
              close();
            }}
          />,
          meta.assign,
        )}
        {/* What the task will hold, Markdown, as it will be saved. */}
        {row(
          'description',
          toText(text('fields.description')),
          value.description ? (
            <LongText value={value.description} />
          ) : (
            <span className='text-muted-foreground'>—</span>
          ),
          <Textarea
            autoFocus
            value={value.description}
            maxLength={LONG_TEXT_LIMIT}
            aria-label={toText(text('fields.description'))}
            onChange={(event) => set('description', event.target.value)}
            onBlur={close}
            onKeyDown={(event) => keys(event, true)}
            className='max-h-72 min-h-16 bg-background'
          />,
        )}
      </dl>
      {reporting && existing ? (
        <OutcomeBox
          taskId={toText(existing.id)}
          value={toText(plan.outcome)}
          onChange={(outcome) => onPlan({ ...plan, outcome })}
          disabled={disabled}
          followUp={plan.followUp ?? true}
          onFollowUp={(followUp) => onPlan({ ...plan, followUp })}
          followUpBy={entity}
        />
      ) : null}
    </div>
  );
}
