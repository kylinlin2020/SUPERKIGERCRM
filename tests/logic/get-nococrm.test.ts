import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
// @ts-expect-error The bundler is a plain ES module without types.
import {
  bundle,
  localeNames,
  readMessages,
} from '../../scripts/get-nococrm/bundle.mjs';

// The Docker installer (scripts/get-nococrm): the committed install.sh is the bundle of its sources, it is valid
// POSIX shell, every language has every message with the same placeholders, and compose.yml reads only what the
// installer writes into .env. Running it for real, with Docker, is test-image.yml's job.

const root = path.resolve(import.meta.dirname, '../..');
const installer = path.join(root, 'scripts/get-nococrm');
const script = path.join(installer, 'install.sh');

const run = (...args: string[]) =>
  spawnSync('sh', [script, ...args], {
    encoding: 'utf8',
    env: { ...process.env, NO_COLOR: '1', NOCOCRM_HOME: '/nonexistent' },
  });

describe('the Docker installer', () => {
  it('is committed as the bundle of its sources', () => {
    expect(readFileSync(script, 'utf8')).toBe(bundle());
  });

  it('is valid POSIX shell', () => {
    expect(() => execFileSync('sh', ['-n', script])).not.toThrow();
  });

  it.each([
    ['127.0.0.1', '127.0.0.1'],
    ['192.0.2.5', '192.0.2.5'],
    ['0.0.0.0', '127.0.0.1'],
    ['::', '[::1]'],
    ['2001:db8::5', '[2001:db8::5]'],
    ['[::1]', '[::1]'],
  ])('checks the published address for --host %s', (host, expected) => {
    const result = spawnSync(
      'sh',
      ['-s', '--', '--dry-run', '--host', host, '--port', '13123'],
      {
        input: `docker() { echo mock; }
curl() { return 7; }
${bundle()}`,
        encoding: 'utf8',
        env: { ...process.env, NO_COLOR: '1', NOCOCRM_HOME: '/nonexistent' },
      },
    );
    expect(result.status).toBe(0);
    expect(result.stdout).toContain(`http://${expected}:13123/api/healthz`);
  });

  it('has every message in every language, with the same placeholders', () => {
    const read = (locale: string): Map<string, string> =>
      readMessages(path.join(installer, 'i18n', `${locale}.sh`));
    const english = read('en-US');
    const placeholders = (text: string) =>
      text.replaceAll('%%', '').match(/%s/g)?.length ?? 0;
    for (const locale of localeNames()) {
      const messages = read(locale);
      expect({ locale, keys: [...messages.keys()].sort() }).toEqual({
        locale,
        keys: [...english.keys()].sort(),
      });
      const differing = [...messages]
        .filter(
          ([key, text]) =>
            placeholders(text) !== placeholders(english.get(key) ?? ''),
        )
        .map(([key]) => `${locale} ${key}`);
      expect(differing).toEqual([]);
    }
    const source = readFileSync(path.join(installer, 'src/install.sh'), 'utf8');
    const used = new Set(
      [
        ...source.matchAll(
          /\b(?:t|step|info|ok|warn|plan|die)\s+([a-z][a-z0-9_]+)/g,
        ),
      ].map(([, key]) => key),
    );
    expect([...used].filter((key) => !english.has(key))).toEqual([]);
  });

  it('writes into .env every variable compose.yml reads', () => {
    const compose = readFileSync(
      path.join(installer, 'templates/compose.yml'),
      'utf8',
    );
    const source = readFileSync(path.join(installer, 'src/install.sh'), 'utf8');
    const read = new Set(
      [...compose.matchAll(/\$\{([A-Z_]+)\}/g)].map(([, name]) => name),
    );
    const written = new Set(
      [...source.matchAll(/env_set ([A-Z_]+) "/g)].map(([, name]) => name),
    );
    expect([...read].sort()).toEqual([...written].sort());
  });

  it.each([
    [0, 'Stopped and removed the containers of nococrm', 'Could not stop'],
    [1, 'Could not stop the containers of nococrm.', 'Stopped and removed'],
  ])(
    'reports what --uninstall did when docker compose down exits %i',
    (exitCode, reported, notReported) => {
      const home = mkdtempSync(path.join(tmpdir(), 'nococrm-uninstall-'));
      try {
        writeFileSync(path.join(home, 'compose.yml'), '');
        const result = spawnSync('sh', ['-s', '--', '--uninstall'], {
          input: `docker() { case "$1" in compose) return ${exitCode} ;; *) return 0 ;; esac; }
${bundle()}`,
          encoding: 'utf8',
          env: { ...process.env, NO_COLOR: '1', NOCOCRM_HOME: home },
        });
        const output = result.stdout + result.stderr;
        expect(result.status).toBe(0);
        expect(output).toContain(reported);
        expect(output).not.toContain(notReported);
        expect(output).toContain('The settings and the data are kept');
      } finally {
        rmSync(home, { recursive: true, force: true });
      }
    },
  );

  it('prints its help and refuses options it does not know', () => {
    const help = run('--help');
    expect(help.status).toBe(0);
    expect(help.stdout).toContain('--mirror <registry>');
    expect(run('--lang', 'zh-CN', '--help').stdout).toContain('用法');
    const unknown = run('--bogus');
    expect(unknown.status).toBe(1);
    expect(unknown.stderr).toContain('Unknown option: --bogus');
    expect(run('--port', '70000').status).toBe(1);
    expect(run('--origin', 'crm.example.com').status).toBe(1);
    expect(run('--purge').status).toBe(1);
  });
});

describe('the Docker build context', () => {
  it('leaves configuration, secrets and data out of the image', () => {
    const ignore = readFileSync(
      path.join(root, 'Dockerfile.dockerignore'),
      'utf8',
    ).split('\n');
    for (const pattern of [
      '**/config.yml',
      '**/.env',
      '**/storage',
      'dist/.env',
    ])
      expect(ignore).toContain(pattern);
  });
});
