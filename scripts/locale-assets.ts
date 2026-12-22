import path from 'node:path';
import { normalizePath, runnerImport, type Plugin } from 'vite';

// Run the original loader map in Vite so the CRM wording pairs, plugin
// merges and overrides are resolved once at build time. Await the dynamic
// imports before the module runner closes.
async function readLocales(id: string) {
  const { module } = await runnerImport<{ default: [string, object][] }>(id, {
    configFile: false,
    envFile: false,
    plugins: [
      {
        name: 'read-locale-map',
        enforce: 'pre',
        load(source) {
          if (source !== id) return;
          return `import loaders from './index.ts?original';
            export default await Promise.all(Object.entries(loaders).map(
              async ([locale, load]) => [locale, await load()]
            ));`;
        },
      },
    ],
  });
  return module.default;
}

// Locale dictionaries contain data only. Emit one hashed JSON asset per
// language and keep the existing lazy, per-namespace registry contract.
export function localeAssets(root: string): Plugin {
  const app = normalizePath(path.resolve(root, 'client/locales'));
  const catalogs = new Map<
    string,
    { ref: string; entries: Map<string, object> }
  >();
  return {
    name: 'crm-locale-split',
    apply: 'build',
    enforce: 'pre',
    async load(id) {
      if (!id.endsWith('/client/locales/index.ts')) return;
      const namespace =
        id === `${app}/index.ts`
          ? 'crm'
          : /\/node_modules\/(@nocobase\/app-plugin-[^/]+)\/client\/locales\/index\.ts$/.exec(
              id,
            )?.[1];
      // Authentication also imports English errors synchronously.
      if (!namespace || namespace === '@nocobase/app-plugin-authentication')
        return;
      const loaders = [];
      for (const [locale, resource] of await readLocales(id)) {
        let catalog = catalogs.get(locale);
        if (!catalog) {
          const ref = this.emitFile({
            type: 'asset',
            name: `translations-${locale}.json`,
          });
          catalog = { ref, entries: new Map() };
          catalogs.set(locale, catalog);
        }
        catalog.entries.set(namespace, resource);
        loaders.push(
          `${JSON.stringify(locale)}: catalogLoader(import.meta.ROLLUP_FILE_URL_${catalog.ref}, ${JSON.stringify(namespace)})`,
        );
      }
      return `import { catalogLoader } from ${JSON.stringify(app + '/catalog.ts')};
        export default { ${loaders.join(',')} };`;
    },
    buildEnd(error) {
      if (error) return;
      for (const { ref, entries } of catalogs.values()) {
        // Module discovery order varies across builds.
        const sorted = [...entries.keys()]
          .sort()
          .map((key) => [key, entries.get(key)]);
        this.setAssetSource(ref, JSON.stringify(Object.fromEntries(sorted)));
      }
    },
  };
}
