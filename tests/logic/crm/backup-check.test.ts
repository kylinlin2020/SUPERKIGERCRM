import { bindAppCommand, runAppCommand } from '@nocobase/app-cli/testing';
import { databaseManagerToken } from '@nocobase/db';
import { driveManagerToken } from '@nocobase/app-server/drive';
import { describe, expect, it, onTestFinished } from 'vitest';
import FilesCheck from '../../../cli/commands/files/check.js';
import { checkFiles } from '../../../server/providers/crm/file-check.js';
import { database, startCrmServer } from '../../helpers/crm-server.js';

startCrmServer();

type CheckDrive = NonNullable<Parameters<typeof checkFiles>[1]>;

// A Drive manager over in-memory disks: a disk is its set of object keys, or
// the error using it throws.
const driveOf = (disks: Record<string, string[] | Error>): CheckDrive => {
  const limits = Object.fromEntries(
    Object.keys(disks).map((disk) => [disk, { maxFileSizeMb: 10 }]),
  );
  return {
    limits,
    use: (name?: string) => {
      const disk = name ?? 'local';
      const objects = disks[disk];
      if (objects === undefined)
        throw new Error(`Drive disk "${disk}" is not configured.`);
      if (objects instanceof Error) throw objects;
      const keys = new Set(objects);
      return {
        exists: async (key: string) => keys.has(key),
        listAll: async (prefix?: string) => ({
          objects: [...keys]
            .filter(
              (key) =>
                !prefix || key === prefix || key.startsWith(`${prefix}/`),
            )
            .map((key) => ({ isFile: true, key })),
        }),
      };
    },
  } as unknown as CheckDrive;
};

// Rows the check reads; both tables, so an upload's count is seen too.
const addFiles = async (
  entries: { id: string; key: string; disk?: string }[],
): Promise<void> => {
  const query = database.query();
  const at = new Date().toISOString();
  for (const entry of entries) {
    await query
      .insertInto('crmFiles')
      .values({
        id: entry.id,
        disk: entry.disk ?? 'local',
        key: entry.key,
        filename: entry.key.split('/').pop() ?? entry.key,
        createdAt: at,
        updatedAt: at,
      })
      .execute();
    await query
      .insertInto('crmFileUploads')
      .values({ id: entry.id, ownerId: 'admin' })
      .execute();
  }
  onTestFinished(async () => {
    const ids = entries.map((entry) => entry.id);
    await query.deleteFrom('crmFileUploads').where('id', 'in', ids).execute();
    await query.deleteFrom('crmFiles').where('id', 'in', ids).execute();
  });
};

describe("the CRM's attachment backup check", () => {
  it('agrees when every row has its Drive object, counting only the scanned prefix', async () => {
    await addFiles([
      { id: 'check-one', key: 'objects/check-one.txt' },
      { id: 'check-two', key: 'objects/check-two.txt' },
    ]);
    const report = await checkFiles(
      { database },
      driveOf({
        local: [
          'objects/check-one.txt',
          'objects/check-two.txt',
          // Another user of the same disk: outside objects/, so not the
          // CRM's to report.
          'mail/outbound/message-1',
        ],
      }),
    );
    expect(report).toMatchObject({
      ok: true,
      files: 2,
      uploads: 2,
      objects: 2,
      matched: 2,
      missing: { count: 0, examples: [] },
      orphan: { count: 0, examples: [] },
      unreadable: 0,
      prefixes: ['objects'],
    });
  });

  it('reports a row whose object is gone as missing, with a capped list of examples', async () => {
    await addFiles([
      { id: 'check-gone-one', key: 'objects/gone-one.pdf' },
      { id: 'check-gone-two', key: 'objects/gone-two.pdf' },
      { id: 'check-gone-three', key: 'objects/gone-three.pdf' },
    ]);
    const report = await checkFiles({ database }, driveOf({ local: [] }), {
      examples: 2,
    });
    expect(report.ok).toBe(false);
    expect(report.files).toBe(3);
    expect(report.uploads).toBe(3);
    expect(report.matched).toBe(0);
    expect(report.missing.count).toBe(3);
    expect(report.missing.examples).toHaveLength(2);
    expect(report.missing.examples[0]).toMatch(/^local:objects\/gone-/u);
    expect(report.orphan).toEqual({ count: 0, examples: [] });
  });

  it('reports an object with no row as orphan, leaving the rows it knows alone', async () => {
    await addFiles([{ id: 'check-kept', key: 'objects/check-kept.png' }]);
    const report = await checkFiles(
      { database },
      driveOf({
        local: [
          'objects/check-kept.png',
          'objects/check-orphan.png',
          'mail/outbound/message-2',
        ],
      }),
    );
    expect(report.ok).toBe(false);
    expect(report.objects).toBe(2);
    expect(report.matched).toBe(1);
    expect(report.orphan).toEqual({
      count: 1,
      examples: ['local:objects/check-orphan.png'],
    });
    expect(report.missing.count).toBe(0);
  });

  it('reads a row on another disk there, and names the disks it scanned', async () => {
    await addFiles([
      { id: 'check-local', key: 'objects/local.txt' },
      { id: 'check-archive', key: 'objects/archive.txt', disk: 'archive' },
    ]);
    const report = await checkFiles(
      { database },
      driveOf({
        local: ['objects/local.txt'],
        archive: ['objects/archive.txt'],
      }),
    );
    expect(report.ok).toBe(true);
    expect(report.disks.map((entry) => entry.disk)).toEqual([
      'archive',
      'local',
    ]);
    expect(report.objects).toBe(2);
  });

  it('reports an unusable disk as an error instead of an empty disk', async () => {
    await addFiles([{ id: 'check-blind', key: 'objects/blind.txt' }]);
    const refused = await checkFiles(
      { database },
      driveOf({ local: new Error('Storage unavailable') }),
    );
    expect(refused.ok).toBe(false);
    expect(refused.disks[0]).toMatchObject({ disk: 'local', rows: 1 });
    expect(refused.disks[0].error).toContain('Storage unavailable');
    // Not having looked is not the same as having looked and found nothing.
    expect(refused.missing.count).toBe(0);
    expect(refused.unreadable).toBe(1);
    const noDrive = await checkFiles({ database }, undefined);
    expect(noDrive.ok).toBe(false);
    expect(noDrive.disks[0].error).toBe('No Drive manager is configured.');
  });

  it('the CLI command prints the report and exits non-zero when it disagrees', async () => {
    const bound = (drive: CheckDrive) =>
      bindAppCommand(FilesCheck, {
        rootDir: process.cwd(),
        id: 'app:files:check',
        loadRuntime: async () =>
          ({ env: {}, scope: { destroy: async () => {} } }) as never,
        createApp: () =>
          ({
            registerProviders: () => {},
            container: {
              has: (token: unknown) =>
                token === databaseManagerToken ||
                (token === driveManagerToken && drive !== undefined),
              resolve: (token: unknown) =>
                token === databaseManagerToken ? database : drive,
            },
            shutdown: async () => {},
          }) as never,
      });
    await addFiles([{ id: 'check-cli', key: 'objects/cli.txt' }]);
    const good = await runAppCommand(
      bound(driveOf({ local: ['objects/cli.txt'] })),
      ['--json'],
    );
    expect(good.exitCode).toBeUndefined();
    expect(good.json()).toMatchObject({
      ok: true,
      command: 'app files check',
      result: { ok: true, missing: { count: 0 } },
    });

    const bad = await runAppCommand(bound(driveOf({ local: [] })), ['--json']);
    expect(bad.exitCode).toBe(1);
    expect(bad.json()).toMatchObject({
      ok: false,
      error: {
        code: 'FILES_INCONSISTENT',
        details: { missing: { count: 1 } },
      },
    });

    const human = await runAppCommand(bound(driveOf({ local: [] })), []);
    expect(human.exitCode).toBe(1);
    expect(human.stdout).toContain('FAILED');
    expect(human.stdout).toContain('Missing examples: local:objects/cli.txt');
  });
});
