import { downloadCsv } from './csv.js';
import { IMPORT_MAX_BYTES, readImportCsv } from './import-csv.js';
import { useState, type ReactElement } from 'react';
import { Button } from '#components/ui/button';
import { Input } from '#components/ui/input';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '#components/ui/dialog';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '#components/ui/table';
import {
  CrmClientError,
  toText,
  useCrmApi,
  useCrmText,
  useMetadata,
  useRefresh,
  writableField,
  type CrmRecord,
  type Data,
  type Entity,
  type Field,
} from './api.js';
import { ErrorNotice } from './common.js';
import {
  customColumn,
  customFieldsOf,
  packCustomColumns,
} from './custom-field-values.js';

export function ImportDialog({
  entity,
  onClose,
}: {
  entity: Entity;
  onClose: () => void;
}): ReactElement {
  const { text } = useCrmText();
  const { data: meta } = useMetadata();
  const api = useCrmApi();
  const refresh = useRefresh();
  const [records, setRecords] = useState<Data[]>([]);
  // The file's own columns, in its order: a row's empty cell is a gap in
  // its record, so the rows alone cannot say which column a value is under.
  const [header, setHeader] = useState<string[]>([]);
  const [error, setError] = useState<unknown>();
  const [busy, setBusy] = useState(false);
  const ownFields = meta?.definitions[entity].fields ?? [];
  // What the server fills in or keeps is left out of the template and the
  // import: it refuses a client's write to it.
  const own = ownFields.filter(writableField);
  const ignored = ownFields.filter((f) => !writableField(f)).map((f) => f.key);
  // Every own key, so a custom field's label never takes a column of one.
  const ownColumns = ownFields.map((f) => f.key);
  // The custom fields the reader may set, each a column under its label
  // (custom-fields.tsx), read as text and checked by the server.
  const create = meta?.permissions[entity]?.create;
  const custom =
    create && (create.fields === '*' || create.fields.includes('customFields'))
      ? customFieldsOf(meta, entity)
      : [];
  const customNames = new Map(
    custom.map((f) => [customColumn(f, ownColumns), f.label]),
  );
  const fields: Field[] = [
    ...own,
    ...custom.map((f): Field => ({
      key: customColumn(f, ownColumns),
      type: 'text',
    })),
  ];
  const columns = fields.map((f) => f.key);
  return (
    <Dialog
      open
      onOpenChange={(v) => {
        if (!v && !busy) onClose();
      }}
    >
      <DialogContent showCloseButton={false} className='sm:max-w-3xl'>
        <DialogHeader>
          <DialogTitle>
            {text('import')} · {text(`entities.${toText(entity)}`)}
          </DialogTitle>
          <DialogDescription>{text('importHint')}</DialogDescription>
        </DialogHeader>
        <ErrorNotice error={error} />
        <Button
          variant='outline'
          onClick={() =>
            downloadCsv(`${toText(entity)}-template.csv`, columns, [])
          }
        >
          {text('template')}
        </Button>
        <Input
          type='file'
          accept='.csv,text/csv'
          aria-label={text('import')}
          onChange={(e) => {
            void (async () => {
              setError(undefined);
              setRecords([]);
              setHeader([]);
              try {
                const file = e.target.files?.[0];
                if (!file) return;
                if (file.size > IMPORT_MAX_BYTES)
                  throw new CrmClientError('importTooLarge');
                const read = readImportCsv(await file.text(), fields, ignored);
                setHeader(read.header);
                setRecords(read.records);
              } catch (e) {
                setError(e);
              }
            })();
          }}
        />
        {records.length > 0 && (
          <>
            <p className='text-sm'>
              {text('importPreview', { count: records.length })}
            </p>
            <div className='max-h-64 overflow-auto rounded-lg border'>
              <Table>
                <TableHeader>
                  <TableRow>
                    {header.map((key) => (
                      <TableHead key={key}>
                        {customNames.get(key) ?? text(`fields.${toText(key)}`)}
                      </TableHead>
                    ))}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {records.slice(0, 10).map((record) => (
                    <TableRow key={JSON.stringify(record)}>
                      {header.map((key) => {
                        const v = record[key];
                        return (
                          <TableCell key={key}>
                            {typeof v === 'object'
                              ? JSON.stringify(v)
                              : toText(v ?? '')}
                          </TableCell>
                        );
                      })}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </>
        )}
        <DialogFooter>
          <Button variant='outline' disabled={busy} onClick={onClose}>
            {text('cancel')}
          </Button>
          <Button
            disabled={busy || !records.length}
            onClick={() => {
              void (async () => {
                setBusy(true);
                try {
                  await api<{ data: CrmRecord[] }>(
                    `${toText(entity)}/import`,
                    'POST',
                    {
                      rows: records.map((r) =>
                        packCustomColumns(r, custom, ownColumns),
                      ),
                    },
                  );
                  await refresh();
                  onClose();
                } catch (e) {
                  setError(e);
                } finally {
                  setBusy(false);
                }
              })();
            }}
          >
            {busy ? text('saving') : text('confirm')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
