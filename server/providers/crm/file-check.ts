import type { driveManagerToken } from '@nocobase/app-server/drive';
import type { DatabaseManager } from '@nocobase/db';
import type { ServiceToken } from '@nocobase/service-provider';
import { toText } from './schema.js';

// A read-only check that the CRM's attachment metadata and the objects on the
// Drive disks still agree. The metadata is in the database (crmFiles keeps
// each file's disk and key, crmFileUploads its uploader) and the file bodies
// are objects on the disks, so a backup has to carry both together. After a
// restore this is how the pair is verified:
//
//   missing  a crmFiles row whose object is not on its disk
//   orphan   a Drive object under the scanned prefixes with no crmFiles row
//
// It deletes and changes nothing. A disk that cannot be used is reported on
// its entry (and makes the check fail) rather than treated as an empty disk,
// since that would read every row on it as missing.

type DriveManager =
  typeof driveManagerToken extends ServiceToken<infer T> ? T : never;

// The file repository stores objects under this prefix (its storagePrefix),
// so it is where the CRM's attachments are when there are no rows to say.
export const DEFAULT_FILE_PREFIX = 'objects';
// What the default disk is called in the report when nothing names it.
const DEFAULT_DISK = 'default';
const DEFAULT_EXAMPLES = 20;

export interface FileCheckProblem {
  count: number;
  examples: string[];
}

export interface FileCheckDisk {
  disk: string;
  rows: number;
  objects: number;
  missing: number;
  orphan: number;
  // Why the disk could not be read, when it could not.
  error?: string;
}

export interface FileCheckReport {
  // True when nothing is missing, orphaned or unreadable.
  ok: boolean;
  files: number;
  uploads: number;
  objects: number;
  // crmFiles rows whose object was found.
  matched: number;
  missing: FileCheckProblem;
  orphan: FileCheckProblem;
  // Rows left unchecked because their disk failed.
  unreadable: number;
  prefixes: string[];
  disks: FileCheckDisk[];
}

export interface FileCheckOptions {
  // The Drive prefixes listed for orphans. Default: the prefixes the
  // crmFiles keys live under, or DEFAULT_FILE_PREFIX without rows.
  prefixes?: readonly string[];
  // The disks to read. Default: every configured disk, else the disks the
  // rows name, else the default disk.
  disks?: readonly string[];
  // How many example keys each problem lists. Default 20.
  examples?: number;
}

export interface FileCheckSource {
  database: DatabaseManager;
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function normalizePrefix(prefix: string): string {
  return prefix.replace(/^\/+|\/+$/gu, '');
}

function withinPrefix(key: string, prefix: string): boolean {
  return !prefix || key === prefix || key.startsWith(`${prefix}/`);
}

function prefixesOf(
  files: readonly Record<string, unknown>[],
  requested: readonly string[] | undefined,
): string[] {
  if (requested?.length) {
    const prefixes = new Set<string>();
    for (const prefix of requested) prefixes.add(normalizePrefix(prefix));
    if (prefixes.has('')) return [''];
    return [...prefixes].sort();
  }
  const prefixes = new Set<string>();
  for (const file of files) {
    const key = toText(file.key);
    const slash = key.indexOf('/');
    prefixes.add(slash > 0 ? key.slice(0, slash) : '');
  }
  if (!prefixes.size) prefixes.add(DEFAULT_FILE_PREFIX);
  // A whole-disk scan covers every other prefix.
  if (prefixes.has('')) return [''];
  return [...prefixes].sort();
}

function diskNamesOf(
  files: readonly Record<string, unknown>[],
  requested: readonly string[] | undefined,
  drive: DriveManager | undefined,
): string[] {
  const names = new Set<string>();
  const wanted = (requested ?? []).map((name) => name.trim()).filter(Boolean);
  for (const name of wanted) names.add(name);
  // Every row's disk is read, whatever was asked for: its objects are what
  // the check is about.
  for (const file of files) names.add(toText(file.disk));
  if (!wanted.length && drive)
    for (const name of Object.keys(drive.limits ?? {})) names.add(name);
  if (!names.size) names.add(DEFAULT_DISK);
  return [...names].sort();
}

function addExample(
  examples: string[],
  limit: number,
  disk: string,
  key: string,
): void {
  if (examples.length >= limit) return;
  const example = `${disk}:${key}`;
  if (!examples.includes(example)) examples.push(example);
}

export async function checkFiles(
  source: FileCheckSource,
  drive: DriveManager | undefined,
  options: FileCheckOptions = {},
): Promise<FileCheckReport> {
  const query = source.database.query();
  const files = await query
    .selectFrom('crmFiles')
    .select(['id', 'disk', 'key'])
    .execute();
  const uploads = await query
    .selectFrom('crmFileUploads')
    .select('id')
    .execute();
  const prefixes = prefixesOf(files, options.prefixes);
  const diskNames = diskNamesOf(files, options.disks, drive);
  const limit = Math.max(0, options.examples ?? DEFAULT_EXAMPLES);

  const rowsByDisk = new Map<string, (typeof files)[number][]>();
  for (const file of [...files].sort((left, right) =>
    `${toText(left.disk)}\u0000${toText(left.key)}`.localeCompare(
      `${toText(right.disk)}\u0000${toText(right.key)}`,
    ),
  )) {
    const disk = toText(file.disk);
    const rows = rowsByDisk.get(disk) ?? [];
    rows.push(file);
    rowsByDisk.set(disk, rows);
  }

  const missing: FileCheckProblem = { count: 0, examples: [] };
  const orphan: FileCheckProblem = { count: 0, examples: [] };
  const disks: FileCheckDisk[] = [];
  let objects = 0;
  let matched = 0;

  for (const diskName of diskNames) {
    const rows = rowsByDisk.get(diskName) ?? [];
    const entry: FileCheckDisk = {
      disk: diskName,
      rows: rows.length,
      objects: 0,
      missing: 0,
      orphan: 0,
    };
    disks.push(entry);
    try {
      if (!drive) throw new Error('No Drive manager is configured.');
      const disk =
        diskName === DEFAULT_DISK ? drive.use() : drive.use(diskName);
      if (!disk) throw new Error(`Drive disk "${diskName}" is not available.`);
      const listed = new Set<string>();
      for (const prefix of prefixes) {
        const listing = await disk.listAll(prefix || undefined, {
          recursive: true,
        });
        for (const object of listing.objects)
          if (object.isFile) {
            const key = toText(object.key);
            // The drivers match a prefix by their own rules; keep the report
            // to the objects under the prefix itself.
            if (withinPrefix(key, prefix)) listed.add(key);
          }
      }
      entry.objects = listed.size;
      objects += listed.size;
      for (const row of rows) {
        const key = toText(row.key);
        if (!key || !(await disk.exists(key))) {
          entry.missing += 1;
          missing.count += 1;
          addExample(missing.examples, limit, diskName, key || '(empty key)');
        } else matched += 1;
      }
      const rowKeys = new Set(rows.map((row) => toText(row.key)));
      for (const key of [...listed].sort()) {
        if (rowKeys.has(key)) continue;
        entry.orphan += 1;
        orphan.count += 1;
        addExample(orphan.examples, limit, diskName, key);
      }
    } catch (error) {
      entry.error = messageOf(error);
    }
  }

  return {
    ok:
      missing.count === 0 &&
      orphan.count === 0 &&
      disks.every((entry) => !entry.error),
    files: files.length,
    uploads: uploads.length,
    objects,
    matched,
    missing,
    orphan,
    unreadable: Math.max(0, files.length - matched - missing.count),
    prefixes,
    disks,
  };
}
