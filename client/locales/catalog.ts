import type { LocaleLoader } from '@nocobase/i18n';

type Catalog = Record<string, object>;
const pending = new Map<string, Promise<Catalog>>();

// The runtime requests all namespaces for a language together. Share that
// request and let the i18n registry own the resulting resources and retries.
export function catalogLoader(url: string, namespace: string): LocaleLoader {
  return async () => {
    let request = pending.get(url);
    if (!request) {
      request = fetch(url)
        .then(async (response): Promise<Catalog> => {
          if (!response.ok) throw new Error(`Locale HTTP ${response.status}`);
          return response.json() as Promise<Catalog>;
        })
        .finally(() => pending.delete(url));
      pending.set(url, request);
    }
    const catalog = await request;
    if (!Object.hasOwn(catalog, namespace))
      throw new Error(`Missing locale namespace: ${namespace}`);
    return catalog[namespace];
  };
}
