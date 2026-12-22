// @vitest-environment node
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { gunzipSync, gzipSync } from 'node:zlib';
import { create, WriteEntry } from 'tar';
import { expect, it, type TestContext } from 'vitest';

const run = promisify(execFile);

async function archive({ onTestFinished }: TestContext, entries: WriteEntry[]) {
  const dir = await mkdtemp(join(tmpdir(), 'crm-archive-'));
  onTestFinished(() => rm(dir, { recursive: true, force: true }));
  const file = join(dir, 'bundle.tar.gz');
  await create({ file, gzip: true }, entries);
  return file;
}

function sha256(data: string | Uint8Array) {
  return createHash('sha256').update(data).digest('hex');
}

// A fixed, poorly compressible file keeps the gzip stream across multiple reads.
function sampleFile() {
  const bytes = new Uint8Array(391_819);
  let block: Uint8Array = Buffer.from('seed');
  for (let offset = 0; offset < bytes.length; offset += block.length) {
    block = createHash('sha256').update(block).digest();
    bytes.set(block.subarray(0, bytes.length - offset), offset);
  }
  return bytes;
}

it('verifies the full backup including gzip data after the tar end marker', async (context) => {
  const data = sampleFile();
  const path = 'files/local/sample.bin';
  const size = data.length;
  const index = JSON.stringify({ path, size, sha256: sha256(data) }) + '\n';
  const manifest = {
    formatVersion: 1,
    app: { name: 'crm', version: '1.0.0' },
    createdAt: '2026-01-01T00:00:00Z',
    online: false,
    connections: [],
    disks: [
      {
        name: 'local',
        driver: 'fs',
        mode: 'files',
        count: 1,
        size,
        skippedPaths: [],
      },
    ],
    secrets: { fingerprints: [] },
    indexSha256: sha256(index),
    limitations: [],
  };
  const file = await archive(context, [
    new WriteEntry({ path }, data),
    new WriteEntry({ path: 'index.jsonl' }, index),
    new WriteEntry({ path: 'manifest.json' }, JSON.stringify(manifest)),
  ]);
  // Legal zero padding beyond the stream buffers makes early closure deterministic.
  const tar = gunzipSync(await readFile(file));
  const padded = gzipSync(Buffer.concat([tar, Buffer.alloc(256 * 1024)]));
  await writeFile(file, padded);
  const args = [
    'nocobase',
    'backup',
    'verify',
    file,
    '--archive-only',
    '--json',
  ];
  const { stdout } = await run('pnpm', [...args, '--sha256', sha256(padded)]);
  expect(JSON.parse(stdout)).toMatchObject({ ok: true });

  // Without an external digest, gzip must still reject a missing CRC and size.
  await writeFile(file, padded.subarray(0, -8));
  await expect(run('pnpm', args)).rejects.toMatchObject({
    code: 1,
    stdout: expect.stringContaining('BACKUP_INVALID_ARCHIVE'),
  });
});

it('skips unrelated entries and merges log streams in time order', async (context) => {
  const file = await archive(context, [
    new WriteEntry({ path: 'app.log' }, '{"time":2000,"msg":"later"}\n'),
    new WriteEntry({ path: 'manifest.json' }, '{}'),
    new WriteEntry({ path: 'worker.jsonl' }, '{"time":1000,"msg":"earlier"}\n'),
  ]);
  const out = file + '.jsonl';
  // The CLI installs process-wide command state, so run it in its own process.
  await run(process.execPath, [
    '--input-type=module',
    '-e',
    `import { runAppCli } from '@nocobase/app-cli-client';
     await runAppCli({
       bin: 'crm-test', displayName: 'CRM test', stateDir: '.crm-test',
       runCredentialsFile: '.crm-test/run.json',
     }, ['logs', 'timeline', process.argv[1], '--out', process.argv[2]]);`,
    file,
    out,
  ]);
  const lines = (await readFile(out, 'utf8')).trim().split('\n');
  expect(lines.map((line) => JSON.parse(line).msg)).toEqual([
    'earlier',
    'later',
  ]);
});
