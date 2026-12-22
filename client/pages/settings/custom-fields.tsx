import { useState, type ReactElement } from 'react';
import { GripVertical, Plus } from 'lucide-react';

import { PageContainer } from '../../components/page-container.js';
import { PageHeader } from '../../components/page-header.js';
import { RowActions } from '../../components/row-actions.js';
import { StatusBadge } from '../../components/status-badge.js';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '../../components/ui/alert-dialog.js';
import { Button } from '../../components/ui/button.js';
import { Checkbox } from '../../components/ui/checkbox.js';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../../components/ui/dialog.js';
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldError,
  FieldLabel,
} from '../../components/ui/field.js';
import { Input } from '../../components/ui/input.js';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../../components/ui/select.js';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '../../components/ui/table.js';
import { Tabs, TabsList, TabsTrigger } from '../../components/ui/tabs.js';
import { Textarea } from '../../components/ui/textarea.js';
import { ErrorNotice, Loading } from '../../components/crm/common.js';
import {
  errorCode,
  fieldLabelKey,
  toText,
  useCrmApi,
  useCrmQuery,
  useCrmText,
  useMetadata,
  useRefresh,
} from '../../components/crm/api.js';
import { customFieldsOf } from '../../components/crm/custom-field-values.js';
import {
  CUSTOM_FIELD_LIMIT,
  CUSTOM_OPTION_LIMIT,
  customFieldTypes,
  newCustomFieldKey,
  type CustomField,
  type CustomFieldEntity,
  type CustomFieldType,
} from '../../../server/providers/crm/custom-fields.js';
import { TEXT_LIMIT } from '../../../server/providers/crm/limits.js';

// Settings → Custom fields: the fields an administrator adds to companies
// and contacts (server/providers/crm/custom-fields.ts). Each object's list
// is saved whole (PUT /api/customFields), in the order shown: a field is
// added, edited, moved, or turned off and on again; never removed, so its
// values stay, and its type is fixed once added, as its values were
// written for it. The pages read the definitions from the workspace.

const OBJECTS: readonly CustomFieldEntity[] = ['companies', 'contacts'];

export default function CustomFieldsPage(): ReactElement {
  const { text } = useCrmText();
  const meta = useMetadata();
  const [object, setObject] = useState<CustomFieldEntity>('companies');
  // The field being edited, or a new one.
  const [editing, setEditing] = useState<CustomField | 'new'>();
  // The turned-off field being deleted, after its confirmation.
  const [deleting, setDeleting] = useState<CustomField>();
  const save = useSaveFields(object);
  const fields = customFieldsOf(meta.data, object, { archived: true });
  // A field moved to another place in the list, saved at once: dragged by
  // its handle onto a row (it takes that row's place), or moved up or down
  // from its actions, which a touch screen and the keyboard use, native
  // dragging being a mouse's only (as the deal board's).
  const moveTo = (from: number, to: number): void => {
    if (from === to || to < 0 || to >= fields.length) return;
    const next = [...fields];
    const [item] = next.splice(from, 1);
    if (item) next.splice(to, 0, item);
    void save.run(next);
  };
  const move = (index: number, by: -1 | 1): void => moveTo(index, index + by);
  const [dragged, setDragged] = useState<number>();
  const [over, setOver] = useState<number>();
  const toggle = (field: CustomField): void =>
    void save.run(
      fields.map((f) =>
        f.key === field.key ? { ...f, archived: !f.archived || undefined } : f,
      ),
    );
  return (
    <PageContainer>
      <PageHeader
        title={text('customFields.title')}
        description={text('customFields.description')}
        actions={
          <Button
            onClick={() => setEditing('new')}
            disabled={!meta.data || fields.length >= CUSTOM_FIELD_LIMIT}
          >
            <Plus />
            {text('customFields.add')}
          </Button>
        }
      />
      {meta.isLoading ? (
        <Loading />
      ) : !meta.data ? (
        <ErrorNotice error={meta.error} />
      ) : (
        <div className='space-y-4'>
          <Tabs
            value={object}
            onValueChange={(value) => setObject(value as CustomFieldEntity)}
          >
            <TabsList>
              {OBJECTS.map((o) => (
                <TabsTrigger key={o} value={o}>
                  {text(`entities.${o}`)}
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>
          <ErrorNotice error={save.error} />
          {fields.length ? (
            <div className='overflow-hidden rounded-lg border'>
              <Table>
                <TableHeader>
                  <TableRow className='hover:bg-transparent'>
                    <TableHead className='hidden w-8 sm:table-cell'>
                      <span className='sr-only'>
                        {text('customFields.drag')}
                      </span>
                    </TableHead>
                    <TableHead>{text('customFields.label')}</TableHead>
                    <TableHead>{text('customFields.type')}</TableHead>
                    <TableHead className='hidden sm:table-cell'>
                      {text('customFields.required')}
                    </TableHead>
                    <TableHead>{text('customFields.status')}</TableHead>
                    <TableHead className='w-12'>
                      <span className='sr-only'>
                        {text('customFields.actions')}
                      </span>
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {fields.map((field, index) => (
                    <TableRow
                      key={field.key}
                      draggable={!save.busy}
                      onDragStart={(e) => {
                        e.dataTransfer.effectAllowed = 'move';
                        e.dataTransfer.setData('text/plain', field.key);
                        setDragged(index);
                      }}
                      onDragOver={(e) => {
                        if (dragged === undefined) return;
                        e.preventDefault();
                        e.dataTransfer.dropEffect = 'move';
                        setOver(index);
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        if (dragged !== undefined) moveTo(dragged, index);
                        setDragged(undefined);
                        setOver(undefined);
                      }}
                      onDragEnd={() => {
                        setDragged(undefined);
                        setOver(undefined);
                      }}
                      // Where it will land: a line above the row it takes
                      // the place of when moving up, below when moving down.
                      className={
                        dragged === index
                          ? 'opacity-50'
                          : over === index && dragged !== undefined
                            ? dragged > index
                              ? 'shadow-[inset_0_2px_0_var(--primary)]'
                              : 'shadow-[inset_0_-2px_0_var(--primary)]'
                            : undefined
                      }
                    >
                      <TableCell className='hidden w-8 cursor-grab text-muted-foreground active:cursor-grabbing sm:table-cell'>
                        <GripVertical aria-hidden='true' className='size-4' />
                      </TableCell>
                      <TableCell
                        className='max-w-60 truncate font-medium'
                        title={field.label}
                      >
                        {field.label}
                      </TableCell>
                      <TableCell
                        className='max-w-60 truncate'
                        title={field.options?.join(', ')}
                      >
                        {text(`customFields.types.${field.type}`)}
                        {field.options && (
                          <span className='text-muted-foreground'>
                            {' · '}
                            {field.options.join(', ')}
                          </span>
                        )}
                      </TableCell>
                      <TableCell className='hidden sm:table-cell'>
                        {field.required ? text('yes') : text('no')}
                      </TableCell>
                      <TableCell>
                        <StatusBadge
                          tone={field.archived ? 'neutral' : 'success'}
                        >
                          {field.archived
                            ? text('customFields.off')
                            : text('customFields.on')}
                        </StatusBadge>
                      </TableCell>
                      <TableCell>
                        <RowActions
                          label={toText(text('customFields.actions'))}
                          actions={[
                            {
                              key: 'edit',
                              label: text('customFields.edit'),
                              disabled: save.busy,
                              onClick: () => setEditing(field),
                            },
                            index > 0 && {
                              key: 'up',
                              label: text('customFields.moveUp'),
                              disabled: save.busy,
                              onClick: () => move(index, -1),
                            },
                            index < fields.length - 1 && {
                              key: 'down',
                              label: text('customFields.moveDown'),
                              disabled: save.busy,
                              onClick: () => move(index, 1),
                            },
                            {
                              key: 'toggle',
                              label: field.archived
                                ? text('customFields.turnOn')
                                : text('customFields.turnOff'),
                              disabled: save.busy,
                              onClick: () => toggle(field),
                            },
                            // Its confirmation says how many values go.
                            {
                              key: 'delete',
                              label: text('customFields.delete'),
                              destructive: true,
                              disabled: save.busy,
                              onClick: () => setDeleting(field),
                            },
                          ]}
                        />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          ) : (
            <p className='rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground'>
              {text('customFields.empty')}
            </p>
          )}
          <p className='text-sm text-muted-foreground'>
            {text('customFields.offHint')}
          </p>
        </div>
      )}
      {editing && (
        <FieldDialog
          // A new dialog for each field, so its draft starts from it.
          key={editing === 'new' ? 'new' : editing.key}
          object={object}
          field={editing === 'new' ? undefined : editing}
          fields={fields}
          onClose={() => setEditing(undefined)}
        />
      )}
      {deleting && (
        <DeleteFieldDialog
          key={deleting.key}
          object={object}
          field={deleting}
          onClose={() => setDeleting(undefined)}
        />
      )}
    </PageContainer>
  );
}

// An object's whole list saved, then the workspace read again, whose
// definitions every page uses.
function useSaveFields(object: CustomFieldEntity) {
  const api = useCrmApi();
  const refresh = useRefresh();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  const run = async (fields: CustomField[]): Promise<boolean> => {
    setBusy(true);
    setError(undefined);
    try {
      await api('customFields', 'PUT', { [object]: fields });
      await refresh();
      return true;
    } catch (cause) {
      setError(cause);
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, run, setError };
}

// Deleting a field turned off: how many records hold a value of it, asked
// first, and that those values are cleared for good.
function DeleteFieldDialog({
  object,
  field,
  onClose,
}: {
  object: CustomFieldEntity;
  field: CustomField;
  onClose: () => void;
}): ReactElement {
  const { text } = useCrmText();
  const api = useCrmApi();
  const refresh = useRefresh();
  const path = `customFields/${object}/${field.key}`;
  const usage = useCrmQuery<{ count: number }>(`${path}/usage`);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  const confirm = async (): Promise<void> => {
    setBusy(true);
    setError(undefined);
    try {
      await api(path, 'DELETE');
      await refresh();
      onClose();
    } catch (cause) {
      setError(cause);
    } finally {
      setBusy(false);
    }
  };
  return (
    <AlertDialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) onClose();
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            {text('customFields.deleteTitle', { name: field.label })}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {!usage.data
              ? text('loading')
              : usage.data.count
                ? text('customFields.deleteHint', { count: usage.data.count })
                : text('customFields.deleteHintEmpty')}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <ErrorNotice error={error ?? usage.error} />
        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy}>
            {text('cancel')}
          </AlertDialogCancel>
          <AlertDialogAction
            variant='destructive'
            disabled={busy || !usage.data}
            onClick={() => void confirm()}
          >
            {busy ? text('saving') : text('customFields.delete')}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function FieldDialog({
  object,
  field,
  fields,
  onClose,
}: {
  object: CustomFieldEntity;
  field?: CustomField;
  fields: CustomField[];
  onClose: () => void;
}): ReactElement {
  const { text } = useCrmText();
  const meta = useMetadata();
  const save = useSaveFields(object);
  const [label, setLabel] = useState(field?.label ?? '');
  const [type, setType] = useState<CustomFieldType>(field?.type ?? 'text');
  const [options, setOptions] = useState((field?.options ?? []).join('\n'));
  const [required, setRequired] = useState(Boolean(field?.required));
  const [problems, setProblems] = useState<Record<string, string>>({});
  const choices = type === 'select' || type === 'multi';
  // What is wrong, said under the field, before any request.
  const check = (): Record<string, string> => {
    const found: Record<string, string> = {};
    const name = label.trim();
    if (!name) found.label = toText(text('requiredField'));
    else if (
      fields.some(
        (f) =>
          f.key !== field?.key && f.label.toLowerCase() === name.toLowerCase(),
      )
    )
      found.label = toText(text('customFields.errors.duplicateLabel'));
    // Nor the name of one of the object's own fields, as the interface
    // names it: the field's row would read the same as that one's.
    else if (
      (meta.data?.definitions[object].fields ?? []).some(
        (f) =>
          toText(text(fieldLabelKey(object, f.key))).toLowerCase() ===
          name.toLowerCase(),
      )
    )
      found.label = toText(text('customFields.errors.builtInLabel'));
    if (choices) {
      const items = optionList(options);
      if (!items.length) found.options = toText(text('requiredField'));
      else if (items.length > CUSTOM_OPTION_LIMIT)
        found.options = toText(text('customFields.errors.options'));
      else if (items.some((o) => o.length > TEXT_LIMIT))
        found.options = toText(text('customFields.errors.options'));
    }
    return found;
  };
  const submit = async (): Promise<void> => {
    const found = check();
    setProblems(found);
    if (Object.keys(found).length) return;
    const next: CustomField = {
      key: field?.key ?? newCustomFieldKey(),
      label: label.trim(),
      type,
      ...(choices ? { options: optionList(options) } : {}),
      ...(required ? { required: true } : {}),
      ...(field?.archived ? { archived: true } : {}),
    };
    const saved = await save.run(
      field
        ? fields.map((f) => (f.key === field.key ? next : f))
        : [...fields, next],
    );
    if (saved) onClose();
  };
  // The server's reason, said under the field it is about.
  const refused = save.error ? errorCode(save.error) : undefined;
  const reason =
    refused?.code === 'invalidCustomFields' ? refused.field : undefined;
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !save.busy) onClose();
      }}
    >
      <DialogContent className='sm:max-w-lg'>
        <DialogHeader>
          <DialogTitle>
            {field ? text('customFields.edit') : text('customFields.add')}
          </DialogTitle>
          <DialogDescription>{text(`entities.${object}`)}</DialogDescription>
        </DialogHeader>
        <form
          id='custom-field-form'
          noValidate
          className='space-y-4'
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          {reason ? (
            <p className='text-sm text-destructive'>
              {text(`customFields.errors.${reason}`, {
                defaultValue: toText(text('errors.invalidInput')),
              })}
            </p>
          ) : (
            <ErrorNotice error={save.error} />
          )}
          <Field data-invalid={problems.label ? true : undefined}>
            <FieldLabel htmlFor='custom-field-label'>
              {text('customFields.label')}
              <span aria-hidden='true' className='text-destructive'>
                *
              </span>
            </FieldLabel>
            <Input
              id='custom-field-label'
              value={label}
              maxLength={TEXT_LIMIT}
              aria-required='true'
              aria-invalid={problems.label ? true : undefined}
              onChange={(e) => {
                setLabel(e.target.value);
                setProblems(({ label: _l, ...rest }) => rest);
              }}
            />
            {problems.label && (
              <FieldError errors={[{ message: problems.label }]} />
            )}
          </Field>
          <Field>
            <FieldLabel htmlFor='custom-field-type'>
              {text('customFields.type')}
            </FieldLabel>
            <Select
              value={type}
              // The names the closed control shows for its value.
              items={customFieldTypes.map((t) => ({
                value: t,
                label: toText(text(`customFields.types.${t}`)),
              }))}
              disabled={Boolean(field)}
              onValueChange={(value) => setType(value as CustomFieldType)}
            >
              <SelectTrigger id='custom-field-type' className='w-full'>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {customFieldTypes.map((t) => (
                  <SelectItem key={t} value={t}>
                    {text(`customFields.types.${t}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {field && (
              <FieldDescription>
                {text('customFields.typeLocked')}
              </FieldDescription>
            )}
          </Field>
          {choices && (
            <Field data-invalid={problems.options ? true : undefined}>
              <FieldLabel htmlFor='custom-field-options'>
                {text('customFields.options')}
                <span aria-hidden='true' className='text-destructive'>
                  *
                </span>
              </FieldLabel>
              <Textarea
                id='custom-field-options'
                rows={5}
                value={options}
                aria-required='true'
                aria-invalid={problems.options ? true : undefined}
                onChange={(e) => {
                  setOptions(e.target.value);
                  setProblems(({ options: _o, ...rest }) => rest);
                }}
              />
              <FieldDescription>
                {text('customFields.optionsHint')}
              </FieldDescription>
              {problems.options && (
                <FieldError errors={[{ message: problems.options }]} />
              )}
            </Field>
          )}
          <Field orientation='horizontal'>
            <Checkbox
              id='custom-field-required'
              checked={required}
              onCheckedChange={(v) => setRequired(v === true)}
            />
            <FieldContent>
              <FieldLabel htmlFor='custom-field-required'>
                {text('customFields.required')}
              </FieldLabel>
              <FieldDescription>
                {text('customFields.requiredHint')}
              </FieldDescription>
            </FieldContent>
          </Field>
        </form>
        <DialogFooter>
          <Button variant='outline' disabled={save.busy} onClick={onClose}>
            {text('cancel')}
          </Button>
          <Button type='submit' form='custom-field-form' disabled={save.busy}>
            {save.busy ? text('saving') : text('save')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// The choices as typed, one a line, trimmed, blank and repeated ones left
// out.
const optionList = (value: string): string[] => [
  ...new Set(
    value
      .split('\n')
      .map((o) => o.trim())
      .filter(Boolean),
  ),
];
