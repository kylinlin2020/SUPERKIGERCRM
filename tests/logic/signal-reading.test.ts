// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { jsonIn } from '../../server/providers/crm/ai-model.js';
import {
  dayBefore,
  eventKey,
  readSignals,
  signalJsonQuestion,
  signalQuestion,
} from '../../server/providers/crm/signal-reading.js';
import { APICallError } from 'ai';
import { MockLanguageModelV4 } from 'ai/test';
import type { WebSearchResult } from '@nocobase/app-plugin-agents/shared/web-search';
import {
  searchWeb,
  WebSearchError,
  type WebSearcher,
} from '../../server/providers/crm/web-research.js';

// The company signals' reading of a web search's answer
// (server/providers/crm/signal-reading.ts): only events that cite the
// search's own pages, happened on a real day within the last 30 days and
// are of a tracked kind are kept, their links taken from those pages.

const pages = [
  {
    index: 1,
    title: 'Acme raises Series B',
    url: 'https://news.example.cn/acme-b',
    site: 'Example News',
  },
  {
    index: 2,
    title: 'Acme names a new CTO',
    url: 'https://tech.example.cn/acme-cto',
    site: 'Example Tech',
  },
];
const answer = (events: unknown[], text?: string) => ({
  text: text ?? `\`\`\`json\n${JSON.stringify({ events })}\n\`\`\``,
  pages,
  usage: { inputTokens: 3000, outputTokens: 400 },
});
const TODAY = '2026-10-14';

describe('reading company signals', () => {
  it('keeps sourced events within the window, linking the search pages, newest first', () => {
    const result = readSignals(
      answer([
        {
          type: 'funding',
          title: 'Acme raised a Series B of 200 million yuan.',
          summary: 'Led by Example Capital.',
          date: '2026-10-02',
          refs: [1],
        },
        {
          type: 'leadership',
          title: 'Acme appointed a new CTO.',
          date: '2026-10-10',
          refs: [2, 2, 9],
        },
      ]),
      TODAY,
      new Set(),
    );
    expect(result.unreadable).toBe(false);
    expect(result.signals.map((s) => s.type)).toEqual([
      'leadership',
      'funding',
    ]);
    expect(result.signals[0]!.sources).toEqual([
      {
        title: 'Acme names a new CTO',
        url: 'https://tech.example.cn/acme-cto',
        site: 'Example Tech',
      },
    ]);
    expect(result.signals[1]!.summary).toBe('Led by Example Capital.');
  });

  it('drops events without a search page, outside the window, undated or of another kind', () => {
    const result = readSignals(
      answer([
        // A link the model made up is not a source.
        { type: 'funding', title: 'Made up', date: '2026-10-01', refs: [] },
        { type: 'business', title: 'Wrong ref', date: '2026-10-01', refs: [7] },
        { type: 'business', title: 'Too old', date: '2026-08-01', refs: [1] },
        { type: 'business', title: 'Future', date: '2026-11-01', refs: [1] },
        { type: 'risk', title: 'No date', date: 'last week', refs: [1] },
        { type: 'award', title: 'An award', date: '2026-10-01', refs: [1] },
      ]),
      TODAY,
      new Set(),
    );
    expect(result.signals).toEqual([]);
    expect(result.dropped.map((d) => d.reason)).toEqual([
      'sources',
      'sources',
      'window',
      'window',
      'date',
      'type',
    ]);
  });

  it('does not keep an event already known, nor the same event twice', () => {
    const known = eventKey('funding', '2026-10-02', 'Acme raised a Series B.');
    const result = readSignals(
      answer([
        {
          type: 'funding',
          title: 'Acme raised a Series B.',
          date: '2026-10-02',
          refs: [1],
        },
        {
          type: 'leadership',
          title: 'Acme appointed a new CTO',
          date: '2026-10-10',
          refs: [2],
        },
        {
          type: 'leadership',
          title: 'Acme appointed a new CTO!',
          date: '2026-10-11',
          refs: [2],
        },
      ]),
      TODAY,
      new Set([known]),
    );
    expect(result.signals.map((s) => s.title)).toEqual([
      'Acme appointed a new CTO',
    ]);
    expect(result.dropped.map((d) => d.reason)).toEqual(['known', 'known']);
  });

  it('keeps the entire event list with or without surrounding prose', () => {
    const events = [
      { type: 'funding', title: 'Series B', date: TODAY, refs: [1] },
      { type: 'leadership', title: 'New CTO', date: TODAY, refs: [2] },
    ];
    const list = JSON.stringify(events);
    for (const text of [
      `  ${list}\n`,
      `News: ${list} End.`,
      `News: ${JSON.stringify({ events })} End.`,
    ]) {
      const result = readSignals(answer([], text), TODAY, new Set());
      expect(result.signals.map((event) => event.title)).toEqual([
        'Series B',
        'New CTO',
      ]);
    }
    expect(readSignals(answer([], '[]'), TODAY, new Set())).toMatchObject({
      unreadable: false,
      signals: [],
    });
  });

  it('distinguishes a single-item list from a citation before an object', () => {
    expect(jsonIn('News: [{"title":"New CTO"}]')).toEqual([
      { title: 'New CTO' },
    ]);
    expect(jsonIn('Source [1]: {"title":"New CTO"}')).toEqual({
      title: 'New CTO',
    });
  });

  it('reports an answer without JSON as unreadable', () => {
    expect(
      readSignals(answer([], 'Acme had a busy month.'), TODAY, new Set())
        .unreadable,
    ).toBe(true);
  });

  it('asks about the window, the kinds of event and what is already known', () => {
    expect(dayBefore(TODAY, 30)).toBe('2026-09-14');
    const question = signalQuestion(
      { name: 'Acme', website: 'acme.cn', city: 'Hangzhou' },
      TODAY,
      ['Acme raised a Series B.'],
      'zh-CN',
    );
    expect(question).toContain('"Acme" (website acme.cn, based in Hangzhou)');
    expect(question).toContain('from 2026-09-14 to 2026-10-14');
    expect(question).toContain('"Acme raised a Series B."');
    expect(question).toContain('Simplified Chinese');
    expect(question).toContain('Never write a URL');
    // With the method (the company-signals skill) as the system message,
    // the question keeps the rules and leaves what to omit to it.
    const guided = signalQuestion({ name: 'Acme' }, TODAY, [], 'en-US', true);
    expect(guided).toContain('funding, hiring, leadership, business, risk');
    expect(guided).toContain('cite the pages that state it as [ref_n]');
    expect(guided).not.toContain('Leave out routine news');
    expect(question).toContain('Leave out routine news');
  });

  // An answer in prose is put into JSON without the skill: the question
  // carries what makes an event a risk, a risk that ends being business.
  it('reshapes a prose answer with a risk that ends as business', () => {
    const question = signalJsonQuestion('Acme was taken off the list [ref_1]');
    expect(question).toContain('type is risk only for what threatens');
    expect(question).toContain(
      'taken off a sanctions or restricted list) is business',
    );
    expect(question).toContain('Acme was taken off the list [ref_1]');
  });
});

describe("the search through the Agents plugin's native web search", () => {
  const usage = {
    inputTokens: { total: 10, noCache: 10, cacheRead: 0, cacheWrite: 0 },
    outputTokens: { total: 4, text: 4, reasoning: 0 },
  };
  const searching = (query: string) => ({
    content: [
      {
        type: 'tool-call' as const,
        toolCallId: 'c1',
        toolName: 'web_search',
        input: JSON.stringify({ query }),
      },
    ],
    finishReason: { unified: 'tool-calls' as const, raw: 'tool_calls' },
    usage,
    warnings: [],
  });
  const answering = (text: string) => ({
    content: [{ type: 'text' as const, text }],
    finishReason: { unified: 'stop' as const, raw: 'stop' },
    usage,
    warnings: [],
  });
  // The gateway's search: each call answers with the next result, or
  // throws the next error.
  const searcher = (
    model: MockLanguageModelV4,
    ...answers: (WebSearchResult | Error)[]
  ) => {
    const calls: string[][] = [];
    const value: WebSearcher = {
      service: 'deepseek',
      model: 'deepseek-flash',
      languageModel: () => Promise.resolve(model),
      search: (queries) => {
        calls.push([...queries]);
        const next = answers.shift() ?? { results: [] };
        return next instanceof Error
          ? Promise.reject(next)
          : Promise.resolve(next);
      },
    };
    return { searcher: value, calls };
  };
  const gatewayError = (code: string) =>
    Object.assign(new Error(`gateway ${code}`), { name: 'ModelError', code });

  it('numbers the pages a search returns and keeps the answer as written', async () => {
    const model = new MockLanguageModelV4({
      doGenerate: [
        searching('Acme funding'),
        answering('{"website":"https://acme.example","sources":[1]}'),
      ],
    });
    const { searcher: search, calls } = searcher(model, {
      results: [
        {
          query: 'Acme funding',
          status: 'success',
          findings: 'Acme raised 10 million.',
          sources: [
            {
              title: 'Acme raises a round',
              url: 'https://www.news.example/acme',
            },
            {
              title: 'Again',
              url: 'https://www.news.example/acme/?utm_source=x',
            },
            { title: 'Not a page', url: 'ftp://nope' },
          ],
        },
      ],
    });
    const result = await searchWeb(search, 'Look up Acme', {
      system: 'method',
    });
    // The answer stays as written: a website in it is data.
    expect(result.text).toBe(
      '{"website":"https://acme.example","sources":[1]}',
    );
    expect(result.pages).toEqual([
      {
        index: 1,
        title: 'Acme raises a round',
        url: 'https://www.news.example/acme',
        site: 'news.example',
      },
    ]);
    expect(result.usage).toEqual({ inputTokens: 20, outputTokens: 8 });
    expect(calls).toEqual([['Acme funding']]);
    // The first turn must search, with the model's reasoning off; the
    // model reads each page under its number, beside the findings.
    const [first, second] = model.doGenerateCalls;
    expect(first?.toolChoice).toEqual({ type: 'required' });
    expect(first?.tools?.map((tool) => tool.name)).toEqual(['web_search']);
    expect(first?.reasoning).toBe('none');
    expect(JSON.stringify(second?.prompt)).toContain(
      '[ref_1] Acme raises a round (news.example)',
    );
    expect(JSON.stringify(second?.prompt)).toContain('Acme raised 10 million.');
  });

  it('fails, for good, a question that found only findings without pages', async () => {
    const model = new MockLanguageModelV4({
      doGenerate: [searching('Acme'), answering('{"events":[]}')],
    });
    const { searcher: search } = searcher(model, {
      results: [
        {
          query: 'Acme',
          status: 'unverified',
          findings: 'Acme may have raised money.',
          sources: [],
        },
      ],
    });
    const failure = await searchWeb(search, 'Look up Acme').catch(
      (error: unknown) => error,
    );
    expect(failure).toBeInstanceOf(WebSearchError);
    expect((failure as WebSearchError).transient).toBe(false);
    expect((failure as WebSearchError).message).toContain('without the pages');
    // The model saw the findings marked as uncitable.
    expect(JSON.stringify(model.doGenerateCalls[1]?.prompt)).toContain(
      'nothing here can be cited',
    );
  });

  it('says a model the plugin does not search with cannot, for good', async () => {
    const model = new MockLanguageModelV4({
      doGenerate: [searching('Acme'), answering('{}')],
    });
    const { searcher: search } = searcher(model, gatewayError('config'));
    const failure = await searchWeb(search, 'Look up Acme').catch(
      (error: unknown) => error,
    );
    expect(failure).toBeInstanceOf(WebSearchError);
    expect((failure as WebSearchError).transient).toBe(false);
    expect((failure as WebSearchError).message).toContain(
      'cannot search the web',
    );
    // The question ends at the failed search.
    expect(model.doGenerateCalls).toHaveLength(1);
  });

  it('fails the question, to be retried, when its searches failed and found nothing', async () => {
    const model = new MockLanguageModelV4({
      doGenerate: [searching('Acme'), answering('{}')],
    });
    const { searcher: search } = searcher(model, {
      results: [{ query: 'Acme', status: 'failed', reason: 'timeout' }],
    });
    const failure = await searchWeb(search, 'Look up Acme').catch(
      (error: unknown) => error,
    );
    expect(failure).toBeInstanceOf(WebSearchError);
    expect((failure as WebSearchError).transient).toBe(true);
    expect((failure as WebSearchError).message).toContain('timeout');
  });

  it('offers no tool on the last turn, once the searches are spent', async () => {
    // A provider that ignores tool choice (Ollama) kept searching to the
    // end and left no answer: the last turn has no tool to call.
    const model = new MockLanguageModelV4({
      doGenerate: [
        searching('Acme 1'),
        searching('Acme 2'),
        searching('Acme 3'),
        searching('Acme 4'),
        answering('{"events":[]}'),
      ],
    });
    const page = (n: number): WebSearchResult => ({
      results: [
        {
          query: `Acme ${String(n)}`,
          status: 'success',
          findings: 'Found.',
          sources: [
            {
              title: `Page ${String(n)}`,
              url: `https://n.example/${String(n)}`,
            },
          ],
        },
      ],
    });
    const { searcher: search, calls } = searcher(
      model,
      page(1),
      page(2),
      page(3),
      page(4),
    );
    const result = await searchWeb(search, 'Look up Acme');
    expect(result.text).toBe('{"events":[]}');
    expect(calls).toHaveLength(4);
    expect(model.doGenerateCalls).toHaveLength(5);
    expect(model.doGenerateCalls[3]?.tools?.map((tool) => tool.name)).toEqual([
      'web_search',
    ]);
    expect(model.doGenerateCalls[4]?.tools ?? []).toEqual([]);
  });

  it('asks once more, from the findings, a model that searched on to the end', async () => {
    // A model on Ollama's API called the search even on the last turn,
    // offered none, and never answered.
    const model = new MockLanguageModelV4({
      doGenerate: [
        searching('Acme 1'),
        searching('Acme 2'),
        searching('Acme 3'),
        searching('Acme 4'),
        searching('Acme 5'),
        answering('{"events":[],"refs":[1]}'),
      ],
    });
    const { searcher: search } = searcher(model, {
      results: [
        {
          query: 'Acme 1',
          status: 'success',
          findings: 'Acme raised 10 million.',
          sources: [{ title: 'Acme raises', url: 'https://n.example/a' }],
        },
      ],
    });
    const result = await searchWeb(search, 'Look up Acme', {
      system: 'method',
    });
    expect(result.text).toBe('{"events":[],"refs":[1]}');
    expect(result.pages.map((page) => page.url)).toEqual([
      'https://n.example/a',
    ]);
    expect(model.doGenerateCalls).toHaveLength(6);
    const last = model.doGenerateCalls[5];
    expect(last?.tools ?? []).toEqual([]);
    const asked = JSON.stringify(last?.prompt);
    expect(asked).toContain('Look up Acme');
    expect(asked).toContain('[ref_1] Acme raises');
    expect(asked).toContain('Do not search again');
    // Not the turns behind it: no tool call or result in the prompt.
    expect(last?.prompt.some((message) => message.role === 'tool')).toBe(false);
  });

  it.each(['search', 'summary'])(
    'finishes without forcing reasoning off after a 400 during the %s',
    async (refusal) => {
      const model = new MockLanguageModelV4({
        doGenerate: (options) => {
          const summary = !options.tools?.length;
          if (options.reasoning === 'none' && (refusal === 'search' || summary))
            return Promise.reject(
              new APICallError({
                message: 'Unsupported reasoning setting',
                url: 'https://model.example',
                requestBodyValues: {},
                statusCode: 400,
              }),
            );
          if (summary) return Promise.resolve(answering('Acme raised funds.'));
          const searched = options.prompt.some((part) => part.role === 'tool');
          return Promise.resolve(searched ? answering('') : searching('Acme'));
        },
      });
      const { searcher: search, calls } = searcher(model, {
        results: [
          {
            query: 'Acme',
            status: 'success',
            findings: 'Acme raised funds.',
            sources: [{ title: 'Acme raises', url: 'https://n.example/a' }],
          },
        ],
      });
      const result = await searchWeb(search, 'Look up Acme');
      expect(result.text).toBe('Acme raised funds.');
      expect(result.usage).toEqual({ inputTokens: 30, outputTokens: 12 });
      expect(calls).toEqual([['Acme']]);
      expect(model.doGenerateCalls.map((call) => call.reasoning)).toEqual(
        refusal === 'search'
          ? ['none', undefined, undefined, undefined]
          : ['none', 'none', 'none', undefined],
      );
    },
  );

  it('asks without the search when not searching', async () => {
    const model = new MockLanguageModelV4({
      doGenerate: [answering('{"events":[]}')],
    });
    const { searcher: search, calls } = searcher(model);
    const result = await searchWeb(search, 'reshape', { search: false });
    expect(result.text).toBe('{"events":[]}');
    expect(result.pages).toEqual([]);
    expect(model.doGenerateCalls[0]?.tools ?? []).toEqual([]);
    expect(calls).toEqual([]);
  });
});
