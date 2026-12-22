import { spawnSync } from 'node:child_process';
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

// The scripts the build runs: they ship in the package (package.json files),
// and the skill copy finds the application from its own place, not from the
// directory it is started in.

const root = path.resolve(import.meta.dirname, '../..');
const manifest = JSON.parse(
  readFileSync(path.join(root, 'package.json'), 'utf8'),
) as { files: string[] };

describe('the build scripts', () => {
  const made: string[] = [];
  const temporary = (prefix: string) => {
    const dir = mkdtempSync(path.join(tmpdir(), prefix));
    made.push(dir);
    return dir;
  };
  afterEach(() => {
    for (const dir of made.splice(0))
      rmSync(dir, { recursive: true, force: true });
  });

  it('ship the build hook, the Vite helpers and the skills they read', () => {
    const vite = readFileSync(path.join(root, 'vite.config.ts'), 'utf8');
    const local = [...vite.matchAll(/from '\.\/(scripts\/[^']+)\.js'/g)].map(
      ([, file]) => `${file}.ts`,
    );
    expect(local.length).toBeGreaterThan(0);
    for (const file of [...local, 'scripts/utils/copy-skills.mjs', 'ai'])
      expect(manifest.files).toContain(file);
  });

  it('copy the skills into dist whatever the working directory', () => {
    const app = temporary('nococrm-app-');
    mkdirSync(path.join(app, 'scripts/utils'), { recursive: true });
    cpSync(
      path.join(root, 'scripts/utils/copy-skills.mjs'),
      path.join(app, 'scripts/utils/copy-skills.mjs'),
    );
    mkdirSync(path.join(app, 'ai/skills/sample'), { recursive: true });
    writeFileSync(path.join(app, 'ai/skills/sample/SKILL.md'), '# Sample\n');
    const elsewhere = temporary('nococrm-cwd-');

    const result = spawnSync(
      process.execPath,
      [path.join(app, 'scripts/utils/copy-skills.mjs')],
      { cwd: elsewhere, encoding: 'utf8' },
    );

    expect(result.status).toBe(0);
    expect(
      readFileSync(path.join(app, 'dist/ai/skills/sample/SKILL.md'), 'utf8'),
    ).toBe('# Sample\n');
    expect(existsSync(path.join(elsewhere, 'dist'))).toBe(false);
  });
});
