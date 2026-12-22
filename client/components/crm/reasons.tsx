import { toText } from './api.js';
import { isDemoReadOnlyError } from '#lib/demo-mode';
import { reasonFor } from './reason-rules.js';
import { useState, type ReactElement } from 'react';
import { Button } from '#components/ui/button';
import { InlineDate } from './inline-date.js';
import { localDay } from './local-day.js';
import { Textarea } from '#components/ui/textarea';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '#components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from '#components/ui/dropdown-menu';
import { Choice } from './choice.js';
import { ErrorNotice, Status } from './common.js';
import {
  useCrmText,
  useMetadata,
  errorCode,
  type CrmRecord,
  type Data,
  type Entity,
} from './api.js';

// Collects the reason fields for one status change, then hands back the
// patch: {status/stage, ...reasons}. The caller decides what to do with it.
export function ReasonDialog({
  entity,
  stage,
  title,
  busy,
  error,
  onCancel,
  onConfirm,
}: {
  entity: Entity;
  stage: string;
  title: string;
  busy: boolean;
  // Why the last confirm was refused, shown in the dialog that stays open.
  error?: unknown;
  onCancel: () => void;
  onConfirm: (reasons: Data) => void;
}): ReactElement {
  const { text, language } = useCrmText();
  const { data: meta } = useMetadata();
  const [reason, setReason] = useState<Data>({});
  const fields = reasonFor(entity, stage) ?? [];
  const incomplete = fields.some(
    (f) => f.required && !toText(reason[f.key] ?? '').trim(),
  );
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) onCancel();
      }}
    >
      <DialogContent showCloseButton={false} className='sm:max-w-sm'>
        <DialogHeader>
          <DialogTitle>
            {text('moveTo', { stage: text(`options.${stage}`) })}
          </DialogTitle>
          <DialogDescription>
            {text('moveToDetail', { name: title })}
          </DialogDescription>
        </DialogHeader>
        <ErrorNotice error={error} />
        {/* No defaultOpen on the select: a popup opened while the dialog is
            still animating in anchors to where the trigger was mid-transition. */}
        {fields.map((field) =>
          field.type === 'select' ? (
            <div key={field.key} className='grid gap-1.5 text-sm'>
              {text(`fields.${field.key}`)}
              <Choice
                label={text(`fields.${field.key}`)}
                value={toText(reason[field.key] ?? '')}
                onChange={(v) => setReason((r) => ({ ...r, [field.key]: v }))}
                choices={(meta?.settings.options[field.key] ?? []).map(
                  (value) => ({
                    value,
                    label: text(`options.${value}`, { defaultValue: value }),
                  }),
                )}
              />
            </div>
          ) : (
            <label key={field.key} className='grid gap-1.5 text-sm'>
              {text(`fields.${field.key}`)}
              {field.type === 'date' ? (
                <InlineDate
                  language={language}
                  aria-label={text('fields.' + field.key)}
                  value={localDay(toText(reason[field.key] ?? ''))}
                  placeholder={text('taskTime.pickDate')}
                  onPick={(day) =>
                    setReason((r) => ({ ...r, [field.key]: day }))
                  }
                  onClear={() => setReason((r) => ({ ...r, [field.key]: '' }))}
                  clearLabel={text('clearDate')}
                />
              ) : (
                <Textarea
                  rows={3}
                  value={toText(reason[field.key] ?? '')}
                  onChange={(e) =>
                    setReason((r) => ({ ...r, [field.key]: e.target.value }))
                  }
                />
              )}
            </label>
          ),
        )}
        <DialogFooter>
          <Button variant='outline' disabled={busy} onClick={onCancel}>
            {text('cancel')}
          </Button>
          <Button
            disabled={busy || incomplete}
            onClick={() => onConfirm(reason)}
          >
            {busy ? text('saving') : text('confirm')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// An inline status / stage picker for a detail page's summary row: a menu of
// the allowed values, where choosing one that needs a reason opens the reason
// dialog first so the status and its reason arrive in one write.
export function StageField({
  entity,
  record,
  field,
  editable,
  title,
  onSave,
  instead = {},
}: {
  entity: Entity;
  record: CrmRecord;
  field: string;
  editable: boolean;
  title: string;
  onSave: (values: Data) => Promise<void>;
  // A status the page takes over instead of saving it: a planned task
  // made completed records its outcome first.
  instead?: Partial<Record<string, () => void>>;
}): ReactElement {
  const { text } = useCrmText();
  const { data: meta } = useMetadata();
  const [asking, setAsking] = useState<string>();
  const [busy, setBusy] = useState(false);
  // A refused change: in the reason dialog while it is open, else beside
  // the status.
  const [error, setError] = useState<unknown>();
  const options =
    meta?.definitions[entity]?.fields.find((f) => f.key === field)?.options ??
    [];
  const current = toText(record[field]);
  const reasonShown =
    entity === 'leads' && current === 'invalid'
      ? text(`options.${toText(record.invalidReason)}`, {
          defaultValue: toText(record.invalidReason),
        })
      : // A churned company's reason has a row of its own under its
        // status, so it is not said again beside it.
        current === 'lost'
        ? text(`options.${toText(record.lostReason)}`, {
            defaultValue: toText(record.lostReason),
          })
        : current === 'paused'
          ? text(`options.${toText(record.pauseReason)}`, {
              defaultValue: toText(record.pauseReason),
            })
          : '';
  // Moving to a status without a reason clears the reasons this object has,
  // so a stale "price" does not linger on a customer that came back.
  const clearedReasons: Data =
    entity === 'leads'
      ? { invalidReason: null }
      : entity === 'companies'
        ? { churnReason: null }
        : entity === 'opportunities'
          ? { lostReason: null, pauseReason: null, resumeAt: null }
          : {};
  const commit = async (values: Data): Promise<void> => {
    setBusy(true);
    try {
      await onSave(values);
      setError(undefined);
      setAsking(undefined);
    } catch (cause) {
      // Demo Mode reports its refusal itself; the change is simply not made.
      if (isDemoReadOnlyError(cause)) {
        setError(undefined);
        setAsking(undefined);
        return;
      }
      setError(cause);
    } finally {
      setBusy(false);
    }
  };
  // An open deal's stage carries its win probability beside it, read only:
  // the stage sets it, so it is not a field of its own.
  const chance = (stage: string): string =>
    entity === 'opportunities' &&
    !['won', 'lost', 'paused'].includes(stage) &&
    meta?.probabilities[stage] !== undefined
      ? `${Math.round(meta.probabilities[stage] * 100)}%`
      : '';
  const trigger = (
    <span className='flex min-w-0 items-center gap-2'>
      <Status value={current} />
      {chance(current) ? (
        <span
          className='text-sm text-muted-foreground tabular-nums'
          title={`${text('fields.probability')} ${chance(current)}`}
        >
          {chance(current)}
        </span>
      ) : null}
      {reasonShown ? (
        <span className='truncate text-sm text-muted-foreground'>
          {reasonShown}
        </span>
      ) : null}
      {error && !asking ? (
        <span className='text-xs text-destructive'>
          {text(`errors.${errorCode(error).code}`, {
            defaultValue: text('errors.serverError'),
          })}
        </span>
      ) : null}
    </span>
  );
  if (!editable) return <div className='px-2 py-1.5'>{trigger}</div>;
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          aria-label={text(`fields.${field}`)}
          // What the row's pencil opens (Copyable in crm-detail.tsx).
          data-edit-trigger=''
          className='flex w-full items-center rounded-md px-2 py-1.5 text-left transition-colors hover:bg-hover'
        >
          {trigger}
        </DropdownMenuTrigger>
        <DropdownMenuContent align='start'>
          {options
            // "converted" is reached only through conversion.
            .filter((value) => value !== 'converted')
            .map((value) => {
              const needed = reasonFor(entity, value);
              const single = needed?.length === 1 ? needed[0] : undefined;
              // A status whose only reason is a choice gets a submenu, the
              // way the lead page does invalid: the statuses stay on screen
              // and the reason cannot be skipped, because only its items
              // commit. Free-text reasons still go through the dialog.
              if (single?.type === 'select')
                return (
                  <DropdownMenuSub key={value}>
                    <DropdownMenuSubTrigger disabled={value === current}>
                      {text(`options.${value}`)}
                    </DropdownMenuSubTrigger>
                    <DropdownMenuSubContent>
                      {(meta?.settings.options[single.key] ?? []).map(
                        (reason) => (
                          <DropdownMenuItem
                            key={reason}
                            onClick={() =>
                              void commit({
                                [field]: value,
                                [single.key]: reason,
                              })
                            }
                          >
                            {text(`options.${reason}`, {
                              defaultValue: reason,
                            })}
                          </DropdownMenuItem>
                        ),
                      )}
                    </DropdownMenuSubContent>
                  </DropdownMenuSub>
                );
              return (
                <DropdownMenuItem
                  key={value}
                  disabled={value === current}
                  onClick={() => {
                    const takeOver = instead[value];
                    if (takeOver) takeOver();
                    else if (needed) {
                      // The reason dialog opens clean, not with an earlier
                      // change's failure.
                      setError(undefined);
                      setAsking(value);
                    } else void commit({ [field]: value, ...clearedReasons });
                  }}
                >
                  {text(`options.${value}`)}
                  {chance(value) ? (
                    <span className='ml-auto pl-4 text-xs text-muted-foreground tabular-nums'>
                      {chance(value)}
                    </span>
                  ) : null}
                </DropdownMenuItem>
              );
            })}
        </DropdownMenuContent>
      </DropdownMenu>
      {asking && (
        <ReasonDialog
          entity={entity}
          stage={asking}
          title={title}
          busy={busy}
          error={error}
          onCancel={() => {
            setError(undefined);
            setAsking(undefined);
          }}
          onConfirm={(reasons) => void commit({ [field]: asking, ...reasons })}
        />
      )}
    </>
  );
}
