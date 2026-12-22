import { parseCsv } from './csv.js';
import { CrmClientError, type Data, type Field } from './api.js';

// The largest file and the most rows one import takes (the server's limit).
export const IMPORT_MAX_BYTES = 5 * 1024 * 1024;
const IMPORT_MAX_ROWS = 500;

/**
 * A CSV file as the records it imports and its column order. A file the
 * import cannot take throws a CrmClientError naming why: columns that are
 * not field keys or repeat, no rows or too many, rows of another length,
 * or cells that are not valid CSV or JSON.
 */
export function readImportCsv(
  source: string,
  fields: readonly Field[],
  // Columns the file may carry but the import drops: fields the server
  // fills in or keeps, which it would refuse to write. The preview and the
  // records leave them out.
  ignored: readonly string[] = [],
): { header: string[]; records: Data[] } {
  let rows: string[][];
  try {
    rows = parseCsv(source);
  } catch {
    throw new CrmClientError('invalidCsv');
  }
  const [header = [], ...data] = rows;
  const byKey = new Map(fields.map((f) => [f.key, f]));
  const dropped = new Set(ignored);
  const columns = new Set([...byKey.keys(), ...dropped]);
  // An empty file has no rows to import.
  if (!header.length) throw new CrmClientError('importLimit');
  if (
    header.some((h) => !columns.has(h)) ||
    new Set(header).size !== header.length
  )
    throw new CrmClientError('importColumns');
  if (!data.length || data.length > IMPORT_MAX_ROWS)
    throw new CrmClientError('importLimit');
  if (data.some((r) => r.length !== header.length))
    throw new CrmClientError('invalidCsv');
  const kept = header.filter((key) => !dropped.has(key));
  const records = data.map((values) =>
    Object.fromEntries(
      header
        .flatMap((key, i): [string, unknown][] => {
          if (dropped.has(key)) return [];
          const field = byKey.get(key)!;
          const value = values[i];
          if (!value) return [[key, undefined]];
          if (field.type === 'number') return [[key, Number(value)]];
          if (field.type === 'boolean')
            return [[key, ['true', '1', 'yes'].includes(value.toLowerCase())]];
          if (['contacts', 'multi', 'files'].includes(field.type))
            try {
              return [[key, JSON.parse(value) as unknown]];
            } catch {
              throw new CrmClientError('invalidCsv');
            }
          return [[key, value]];
        })
        .filter(([, value]) => value !== undefined),
    ),
  );
  return { header: kept, records };
}
