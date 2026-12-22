import { AppCommand, CommandError } from '@nocobase/app-cli';
import { Flags } from '@oclif/core';
import type { FileCheckReport } from '../../../server/providers/crm/file-check.js';

// Read-only: nothing here deletes or changes anything, on the disks or in the
// database. It fails (a non-zero exit) when the rows and the objects disagree,
// so a backup or restore script can gate on it.
export default class FilesCheck extends AppCommand {
  static override summary =
    "Check the CRM's attachment rows against the Drive disks.";
  static override description =
    'Counts the crmFiles and crmFileUploads rows and the Drive objects under the scanned prefixes, and reports missing (a row whose object is not on its disk) and orphan (an object with no row) keys. Nothing is deleted or changed. Exits non-zero when anything is missing, orphaned or unreadable.';
  static override examples = [
    '<%= config.bin %> <%= command.id %>',
    '<%= config.bin %> <%= command.id %> --json',
    '<%= config.bin %> <%= command.id %> --prefix objects --disk local --examples 10',
  ];
  static override flags = {
    prefix: Flags.string({
      multiple: true,
      description:
        'The Drive prefix to list for orphans; repeat for more. Defaults to the prefixes the crmFiles keys live under (objects/ without rows).',
    }),
    disk: Flags.string({
      multiple: true,
      description:
        'A Drive disk to read; repeat for more. Defaults to every configured disk, else the disks the rows name.',
    }),
    examples: Flags.integer({
      default: 20,
      min: 0,
      description: 'How many example keys each problem lists.',
    }),
  };

  public async run(): Promise<FileCheckReport> {
    const { flags } = await this.parse(FilesCheck);
    const report = await this.withApp(async ({ app }) => {
      app.registerProviders();
      const [{ databaseManagerToken }, { driveManagerToken }, { checkFiles }] =
        await Promise.all([
          import('@nocobase/db'),
          import('@nocobase/app-server/drive'),
          import('../../../server/providers/crm/file-check.js'),
        ]);
      return checkFiles(
        { database: app.container.resolve(databaseManagerToken) },
        app.container.has(driveManagerToken)
          ? app.container.resolve(driveManagerToken)
          : undefined,
        {
          prefixes: flags.prefix,
          disks: flags.disk,
          examples: flags.examples,
        },
      );
    });
    for (const line of describeReport(report)) this.log(line);
    if (!report.ok) throw this.inconsistent(report);
    return report;
  }

  private inconsistent(report: FileCheckReport): CommandError {
    const unreadable = report.disks
      .filter((entry) => entry.error)
      .map((entry) => entry.disk);
    const problems: string[] = [];
    if (report.missing.count)
      problems.push(
        `${report.missing.count} attachment${report.missing.count === 1 ? '' : 's'} missing from disk`,
      );
    if (report.orphan.count)
      problems.push(
        `${report.orphan.count} Drive object${report.orphan.count === 1 ? '' : 's'} with no row`,
      );
    if (unreadable.length)
      problems.push(
        `unreadable disk${unreadable.length === 1 ? '' : 's'}: ${unreadable.join(', ')}`,
      );
    return new CommandError(
      `The CRM attachment rows and the Drive objects disagree: ${problems.join('; ')}.`,
      {
        code: unreadable.length ? 'FILES_UNREADABLE' : 'FILES_INCONSISTENT',
        details: report,
        suggestions: [
          'Restore the database and every Drive disk from the same backup, then run this check again.',
          'A missing object means the disk half is older or incomplete; an orphan means the disk has more than the database.',
        ],
      },
    );
  }
}

function describeReport(report: FileCheckReport): string[] {
  const lines = [
    `CRM attachment check (prefixes: ${report.prefixes.map((prefix) => prefix || '/').join(', ')})`,
    `  crmFiles rows:       ${report.files}`,
    `  crmFileUploads rows: ${report.uploads}`,
    `  Drive objects:       ${report.objects}`,
    `  Matched:             ${report.matched}`,
    `  Missing:             ${report.missing.count}`,
    `  Orphan:              ${report.orphan.count}`,
  ];
  if (report.unreadable)
    lines.push(`  Unreadable rows:     ${report.unreadable}`);
  for (const disk of report.disks)
    lines.push(
      `  [${disk.disk}] rows ${disk.rows}, objects ${disk.objects}, missing ${disk.missing}, orphan ${disk.orphan}${disk.error ? `, ERROR: ${disk.error}` : ''}`,
    );
  if (report.missing.examples.length)
    lines.push(`  Missing examples: ${report.missing.examples.join(', ')}`);
  if (report.orphan.examples.length)
    lines.push(`  Orphan examples: ${report.orphan.examples.join(', ')}`);
  lines.push(
    report.ok
      ? 'OK: the attachment rows and the Drive objects agree.'
      : 'FAILED: the attachment rows and the Drive objects disagree.',
  );
  return lines;
}
