import type { driveManagerToken } from '@nocobase/app-server/drive';
import type { ServiceToken } from '@nocobase/service-provider';
import { definitions, object, toText } from './schema.js';
import { array, type CrmService } from './service.js';
import { encodeRow, jsonValue } from './values.js';

// The files nothing uses any more, deleted from the system: a file is used
// while a record's attachments or a comment that is not deleted names it.
// One no longer used is first noticed by a pass and deleted by a later one
// at least GRACE_MS after that, and never before it is GRACE_MS old, so a
// file just removed, or uploaded into a form still open, comes back if it
// is used again meanwhile. The history's earlier values (a comment's text
// before an edit, a change's old attachments) do not keep a file: once
// deleted, they name a file that no longer opens.
//
// A file's rows go only once its stored object is gone: removed, or found
// absent on its disk. When the disk cannot be used (none is configured, or
// the file's disk no longer exists) or the removal fails, the rows stay and
// the next pass tries again, since the rows are the only record of where
// the object is.

type DriveManager =
  typeof driveManagerToken extends ServiceToken<infer T> ? T : never;

export const GRACE_MS = 7 * 24 * 60 * 60 * 1000;
// The files noticed unused, by id, with when: the CRM settings' row.
const SWEEP_ROW = 'file-sweep';

export interface SweepPass {
  checked: number;
  noticed: number;
  // The files left alone: still used, or not past their grace period yet.
  kept: number;
  // The files whose stored object and rows were deleted.
  removed: number;
  // The files due to go whose stored object could not be removed; their
  // rows stay so a later pass finds them again.
  failed: number;
}

// Removes a file's stored object. 'missing' is as good as removed: the disk
// no longer holds it. A disk that cannot be used, or a failed removal, is
// 'failed', and the caller keeps the rows that say where the object is.
async function removeStoredFile(
  drive: DriveManager | undefined,
  diskName: unknown,
  fileKey: unknown,
): Promise<'removed' | 'missing' | 'failed'> {
  if (!drive) return 'failed';
  try {
    const disk = drive.use(toText(diskName));
    const key = toText(fileKey);
    if (!(await disk.exists(key))) return 'missing';
    await disk.delete(key);
    return 'removed';
  } catch {
    return 'failed';
  }
}

// Every file id a record or a comment uses.
export async function usedFiles(service: CrmService): Promise<Set<string>> {
  const query = service.database.query();
  const used = new Set<string>();
  for (const definition of Object.values(definitions)) {
    if (!definition.fields.some((field) => field.key === 'attachments'))
      continue;
    const rows = await query
      .selectFrom(definition.table)
      .select('attachments')
      .execute();
    for (const row of rows)
      for (const id of array(row.attachments)) used.add(toText(id));
  }
  const comments = await query
    .selectFrom('crmHistory')
    .select('changes')
    .where('action', '=', 'comment')
    .execute();
  for (const comment of comments) {
    const changes = object(jsonValue(comment.changes) ?? {});
    if (changes.deleted) continue;
    for (const id of array(changes.attachments)) used.add(toText(id));
  }
  // The media of WhatsApp messages, kept as long as the message.
  for (const message of await query
    .selectFrom('crmWaMessages')
    .select('mediaFileId')
    .where('mediaFileId', 'is not', null)
    .execute())
    used.add(toText(message.mediaFileId));
  return used;
}

export async function sweepFiles(
  service: CrmService,
  drive: DriveManager | undefined,
  now = new Date(),
): Promise<SweepPass> {
  const query = service.database.query();
  const files = await query
    .selectFrom('crmFiles')
    .select(['id', 'disk', 'key', 'createdAt'])
    .execute();
  const used = await usedFiles(service);
  const row = await query
    .selectFrom('crmSettings')
    .select('value')
    .where('id', '=', SWEEP_ROW)
    .executeTakeFirst();
  const stored = object(jsonValue(row?.value) ?? {});
  const noticed: Record<string, string> = {};
  const pass: SweepPass = {
    checked: files.length,
    noticed: 0,
    kept: 0,
    removed: 0,
    failed: 0,
  };
  const older = (at: unknown): boolean => {
    const time = Date.parse(toText(at));
    return !Number.isNaN(time) && now.getTime() - time >= GRACE_MS;
  };
  for (const file of files) {
    const id = toText(file.id);
    if (used.has(id)) {
      pass.kept += 1;
      continue;
    }
    const since = stored[id];
    if (!since) {
      noticed[id] = now.toISOString();
      pass.noticed += 1;
      pass.kept += 1;
      continue;
    }
    if (!older(since) || !older(file.createdAt)) {
      noticed[id] = toText(since);
      pass.kept += 1;
      continue;
    }
    // The stored object first, and the rows only once it is gone; a disk
    // that cannot be used or a failed removal keeps both for a later pass,
    // with the first notice so the file is due again the next day.
    if ((await removeStoredFile(drive, file.disk, file.key)) === 'failed') {
      noticed[id] = toText(since);
      pass.failed += 1;
      continue;
    }
    await service.database.transaction(async ({ query: tx }) => {
      await tx.deleteFrom('crmFileUploads').where('id', '=', id).execute();
      await tx.deleteFrom('crmFiles').where('id', '=', id).execute();
    });
    pass.removed += 1;
  }
  if (row)
    await query
      .updateTable('crmSettings')
      .set(encodeRow({ value: noticed, updatedAt: now }))
      .where('id', '=', SWEEP_ROW)
      .execute();
  else
    await query
      .insertInto('crmSettings')
      .values(encodeRow({ id: SWEEP_ROW, value: noticed, updatedAt: now }))
      .execute();
  return pass;
}
