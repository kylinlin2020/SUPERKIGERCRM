// @vitest-environment node
import path from 'node:path';
import { build } from 'vite';
import { afterEach, expect, it, vi } from 'vitest';
import locales from '../../client/locales/index.js';
import { catalogLoader } from '../../client/locales/catalog.js';
import { localeAssets } from '../../scripts/locale-assets.js';

afterEach(() => vi.unstubAllGlobals());

it('keeps every CRM language and its overrides in a separate data asset', async () => {
  const root = path.resolve(import.meta.dirname, '../..');
  const result = await build({
    configFile: false,
    logLevel: 'silent',
    plugins: [localeAssets(root)],
    build: {
      write: false,
      rollupOptions: {
        input: path.join(root, 'client/locales/index.ts'),
        preserveEntrySignatures: 'strict',
      },
    },
  });
  if (!('output' in result)) throw new Error('Expected one build');
  const assets = result.output.filter((item) => item.type === 'asset');
  expect(assets).toHaveLength(Object.keys(locales).length);
  for (const [locale, load] of Object.entries(locales)) {
    const asset = assets.find((item) =>
      item.fileName.includes(`translations-${locale}-`),
    );
    expect(JSON.parse(String(asset?.source)).crm.default).toEqual(
      ((await load()) as { default: object }).default,
    );
  }
});

it('shares one request across namespaces and allows retry after a failure', async () => {
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockResolvedValueOnce(
      Response.json({
        crm: { default: { title: 'Home' } },
        plugin: { default: { title: 'Settings' } },
      }),
    );
  vi.stubGlobal('fetch', fetch);
  const app = catalogLoader('/assets/en.json', 'crm');
  const plugin = catalogLoader('/assets/en.json', 'plugin');
  await expect(app()).rejects.toThrow('503');
  expect(await Promise.all([app(), plugin()])).toEqual([
    { default: { title: 'Home' } },
    { default: { title: 'Settings' } },
  ]);
  expect(fetch).toHaveBeenCalledTimes(2);
});
