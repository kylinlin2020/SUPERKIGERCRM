// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
// The Agents plugin's own Ollama web search (2.0.0-beta.29), which the CRM
// patched in before: an Ollama service on ollama.com searches, a local one
// does not. Read from the installed files, as the CRM's searches use them.
import { resolveModelCapabilities } from '../../node_modules/@nocobase/app-plugin-agents/dist/server/online/search/capabilities.js';
import { ollamaSearch } from '../../node_modules/@nocobase/app-plugin-agents/dist/server/online/search/ollama.js';

const cloud = {
  provider: 'ollama',
  baseUrl: 'https://ollama.com/api',
  apiKey: 'ollama-key',
};

afterEach(() => vi.unstubAllGlobals());

describe("the Agents plugin's Ollama web search", () => {
  it('searches with an Ollama service on ollama.com only', () => {
    expect(resolveModelCapabilities(cloud, 'deepseek-v4.1-flash')).toEqual({
      webSearch: true,
    });
    expect(
      resolveModelCapabilities(
        { ...cloud, baseUrl: 'https://ollama.com/api/' },
        'm',
      ).webSearch,
    ).toBe(true);
    for (const baseUrl of [
      null,
      'http://127.0.0.1:11434/api',
      'https://ollama.com/v1',
      'https://proxy.example/api',
      'https://ollama.com/api?x=1',
    ])
      expect(
        resolveModelCapabilities({ ...cloud, baseUrl }, 'm').webSearch,
      ).toBe(false);
    // The others unchanged.
    expect(
      resolveModelCapabilities({ provider: 'deepseek', baseUrl: null }, 'm')
        .webSearch,
    ).toBe(true);
  });

  it('asks the API with the service key and returns its pages as sources', async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string, init: RequestInit) => {
        calls.push({ url, init });
        return Promise.resolve(
          Response.json({
            results: [
              {
                title: 'Acme raises a round',
                url: 'https://news.example/acme',
                content: 'Acme raised 10 million.',
              },
              { title: 'Again', url: 'https://news.example/acme', content: '' },
              { title: 'Not a page', url: 'ftp://nope', content: 'x' },
            ],
          }),
        );
      }),
    );
    const item = await ollamaSearch(
      cloud,
      'Acme funding',
      new AbortController().signal,
    );
    expect(item).toMatchObject({
      query: 'Acme funding',
      status: 'success',
      sources: [
        { title: 'Acme raises a round', url: 'https://news.example/acme' },
      ],
    });
    expect(item.status === 'success' && item.findings).toContain(
      'Acme raised 10 million.',
    );
    expect(calls).toHaveLength(1);
    expect(calls[0]?.url).toBe('https://ollama.com/api/web_search');
    expect(new Headers(calls[0]?.init.headers).get('authorization')).toBe(
      'Bearer ollama-key',
    );
    expect(JSON.parse(String(calls[0]?.init.body))).toEqual({
      query: 'Acme funding',
      max_results: 10,
    });
  });

  it('finds nothing without pages, and says what a refusal is', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(Response.json({ results: [] }))),
    );
    expect(
      await ollamaSearch(cloud, 'Acme', new AbortController().signal),
    ).toEqual({ query: 'Acme', status: 'failed', reason: 'noEvidence' });
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(new Response('no', { status: 401 }))),
    );
    await expect(
      ollamaSearch(cloud, 'Acme', new AbortController().signal),
    ).rejects.toMatchObject({ code: 'auth' });
    // A local server or no key never reaches the API.
    await expect(
      ollamaSearch(
        { ...cloud, baseUrl: 'http://127.0.0.1:11434/api' },
        'Acme',
        new AbortController().signal,
      ),
    ).rejects.toMatchObject({ code: 'config' });
    await expect(
      ollamaSearch(
        { ...cloud, apiKey: '' },
        'Acme',
        new AbortController().signal,
      ),
    ).rejects.toMatchObject({ code: 'auth' });
  });
});
