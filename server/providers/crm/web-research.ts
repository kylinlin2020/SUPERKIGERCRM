import type { WebSearchResult } from '@nocobase/app-plugin-agents/shared/web-search';
import {
  APICallError,
  generateText,
  stepCountIs,
  tool,
  type LanguageModel,
  type ToolSet,
} from 'ai';
import { z } from 'zod';

// Asking a model with the web at hand, for what the CRM looks up there: the
// company signals, a new company's particulars and a lead's company
// (company-signals.ts), with the model of the agent whose work it is,
// whichever it is. The model is given a search tool; each search goes
// through the Agents plugin's native web search (`ModelGateway.search`),
// which uses the model service's own provider and credentials from the
// Models page, every model searching. The pages a search returns are
// numbered here and the model cites them as [ref_n]; a link the CRM keeps
// is always one of them, never one the model wrote (asked for links, it
// made up plausible ones).
//
// Findings the plugin marks unverified (no pages they are from) cannot be
// cited, so a question that found nothing else fails, saying so; a model
// the plugin cannot search with fails at its first search.

// One question's limit, its searches and the answer together.
export const SEARCH_MS = 2 * 60_000;

export interface WebSearcher {
  // The model service's name and the model, as the usage table records them.
  readonly service: string;
  readonly model: string;
  readonly languageModel: () => Promise<LanguageModel>;
  // The Agents plugin's native search with this model's service.
  readonly search: (
    queries: readonly string[],
    signal: AbortSignal,
  ) => Promise<WebSearchResult>;
}

export interface WebPage {
  readonly index: number;
  readonly title: string;
  readonly url: string;
  readonly site: string;
}

export interface WebAnswer {
  readonly text: string;
  readonly pages: readonly WebPage[];
  readonly usage: { inputTokens: number; outputTokens: number };
}

export class WebSearchError extends Error {
  constructor(
    message: string,
    // Worth trying again on a later pass: a timeout, the provider busy or
    // failing. A refused key, a model that cannot search or findings
    // without sources are not.
    public readonly transient: boolean,
  ) {
    super(message);
    this.name = 'WebSearchError';
  }
}

// The searches one question may run: every search's findings stay in the
// context of the turns after it.
const SEARCHES = 4;
// A search's findings the model reads.
const FINDINGS_MAX = 1_500;

// The gateway's failure as a WebSearchError: a model or endpoint that
// cannot search, or a refused key, is not worth retrying; anything else is.
function searchFailure(error: unknown, model: string): WebSearchError {
  const code = (error as { code?: unknown } | null)?.code;
  if (code === 'config')
    return new WebSearchError(
      `The model ${model} cannot search the web: its model service is not one the Agents plugin searches with (DeepSeek, OpenAI, Anthropic, Google or Alibaba on its official endpoint, or Ollama on ollama.com).`,
      false,
    );
  if (code === 'auth' || code === 'quota')
    return new WebSearchError(
      error instanceof Error ? error.message : String(error),
      false,
    );
  return new WebSearchError(
    error instanceof Error ? error.message : String(error),
    true,
  );
}

// One question answered from a fresh web search; with `search: false`, the
// same model asked without one (to reshape an answer it gave).
export async function searchWeb(
  searcher: WebSearcher,
  prompt: string,
  options: {
    signal?: AbortSignal;
    search?: boolean;
    // How to judge what is found (a method skill), sent as the system
    // message: the searches are formed from the user's message, and a
    // method in it turned them to the method's own words.
    system?: string;
  } = {},
): Promise<WebAnswer> {
  const search = options.search !== false;
  const given = options.signal ?? AbortSignal.timeout(SEARCH_MS);
  // A search that cannot succeed ends the question: the SDK hands a tool's
  // error back to the model, so it is kept here and the run stopped.
  let fatal: WebSearchError | undefined;
  const stop = new AbortController();
  const signal = AbortSignal.any([given, stop.signal]);
  // Every page the searches return, numbered once in the order found.
  const pages: WebPage[] = [];
  const byKey = new Map<string, WebPage>();
  // What went wrong, which fails the question when nothing was found: the
  // first search that failed, and whether any found something without
  // sources.
  let failure: WebSearchError | undefined;
  let unverified = false;
  // What the searches found, as the model read it: the answer's ground
  // when the turns ran out without one.
  const searched: string[] = [];
  const runSearch = async (query: string): Promise<string> => {
    let result: WebSearchResult;
    try {
      result = await searcher.search([query], signal);
    } catch (error) {
      if (signal.aborted) throw error;
      const failed = searchFailure(error, searcher.model);
      // A model or key that cannot search: the question ends.
      if (!failed.transient) {
        fatal = failed;
        stop.abort(failed);
        throw failed;
      }
      failure ??= failed;
      return 'The search failed.';
    }
    const found: string[] = [];
    for (const item of result.results) {
      if (item.status === 'failed') {
        failure ??= new WebSearchError(
          `The search for "${item.query}" failed (${item.reason}).`,
          item.reason !== 'noEvidence',
        );
        continue;
      }
      if (item.status === 'unverified') {
        unverified = true;
        found.push(
          `Unverified (the search gave no pages; nothing here can be cited):\n${item.findings.slice(0, FINDINGS_MAX)}`,
        );
        continue;
      }
      const refs: string[] = [];
      for (const source of item.sources) {
        if (!/^https?:\/\//iu.test(source.url)) continue;
        const key = pageKey(source.url);
        let page = byKey.get(key);
        if (!page) {
          page = {
            index: pages.length + 1,
            title: source.title.trim() || source.url,
            url: source.url,
            site: siteOf(source.url),
          };
          pages.push(page);
          byKey.set(key, page);
        }
        refs.push(`[ref_${String(page.index)}] ${page.title} (${page.site})`);
      }
      found.push(
        [refs.join('\n'), item.findings.slice(0, FINDINGS_MAX)]
          .filter(Boolean)
          .join('\n'),
      );
    }
    if (found.length) searched.push(found.join('\n\n'));
    return found.length ? found.join('\n\n') : 'Nothing found.';
  };
  const tools: ToolSet | undefined = search
    ? {
        web_search: tool({
          description:
            'Search the web. Each page found has a number: cite it as [ref_n].',
          inputSchema: z.object({
            query: z
              .string()
              .min(1)
              .max(128)
              .describe('What to search for, in at most 128 characters'),
          }),
          execute: ({ query }) => runSearch(query),
        }),
      }
    : undefined;
  const model = await searcher.languageModel();
  // Asked with its reasoning off, as the CRM's other background work is
  // (ai-model.ts): a model that thinks by default (DeepSeek) refuses the
  // forced first search while it thinks. One that refuses to answer
  // without its reasoning is asked again with it, the first search left
  // to it.
  let quiet = true;
  const generate = (question: string, searchTools?: ToolSet) =>
    generateText({
      model,
      ...(options.system ? { system: options.system } : {}),
      prompt: question,
      ...(searchTools
        ? {
            tools: searchTools,
            stopWhen: stepCountIs(SEARCHES + 1),
            // Search first, then answer once the searches are spent: the
            // last turn is offered no tool at all, since a provider without
            // tool choice (Ollama) ignores `none` and its model kept
            // searching, leaving no answer.
            prepareStep: ({ stepNumber }: { stepNumber: number }) =>
              stepNumber === 0 && quiet
                ? { toolChoice: 'required' as const }
                : stepNumber >= SEARCHES
                  ? { toolChoice: 'none' as const, activeTools: [] }
                  : {},
          }
        : {}),
      ...(quiet ? { reasoning: 'none' as const } : {}),
      maxOutputTokens: 8_000,
      maxRetries: 1,
      abortSignal: signal,
    });
  // Remember a refusal for the rest of this question, including the
  // tool-free summary. Retry only the call that was refused.
  const ask = (question: string, searchTools?: ToolSet) =>
    generate(question, searchTools).catch((error: unknown) => {
      if (
        quiet &&
        !signal.aborted &&
        APICallError.isInstance(error) &&
        error.statusCode === 400
      ) {
        quiet = false;
        return generate(question, searchTools);
      }
      throw error;
    });
  let result: { text: string; inputTokens: number; outputTokens: number };
  try {
    const answer = await ask(prompt, tools);
    if (fatal) throw fatal;
    result = {
      text: answer.text,
      inputTokens: answer.totalUsage.inputTokens ?? 0,
      outputTokens: answer.totalUsage.outputTokens ?? 0,
    };
    // The turns spent on searching with no answer: a model on Ollama's
    // API kept calling the search even on the last turn, offered none. It
    // is asked once more, the findings given as text, without tools or the
    // turns behind it.
    if (tools && !answer.text.trim() && searched.length) {
      const final = await ask(
        `${prompt}\n\nThe web searches you ran found:\n\n${searched.join('\n\n')}\n\nAnswer now from these results alone, citing their pages as [ref_n]. Do not search again.`,
      );
      result = {
        text: final.text,
        inputTokens: result.inputTokens + (final.totalUsage.inputTokens ?? 0),
        outputTokens:
          result.outputTokens + (final.totalUsage.outputTokens ?? 0),
      };
    }
  } catch (error) {
    if (fatal) throw fatal;
    if (error instanceof WebSearchError) throw error;
    const status = APICallError.isInstance(error)
      ? error.statusCode
      : undefined;
    throw new WebSearchError(
      error instanceof Error ? error.message : String(error),
      status === undefined || status === 429 || status >= 500,
    );
  }
  if (search && !pages.length) {
    if (unverified)
      throw new WebSearchError(
        `The model ${searcher.model} found nothing that can be cited: its search returned findings without the pages they are from.`,
        false,
      );
    if (failure) throw failure;
  }
  return {
    // The answer cites the pages by their numbers; an address in it (a
    // company's website) is data, kept as written.
    text: result.text,
    pages,
    usage: {
      inputTokens: result.inputTokens,
      outputTokens: result.outputTokens,
    },
  };
}

function siteOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./u, '');
  } catch {
    return '';
  }
}

// A page's address as two searches name it alike: no fragment, no tracking
// parameters, no trailing slash.
function pageKey(url: string): string {
  try {
    const parsed = new URL(url);
    parsed.hash = '';
    for (const name of [...parsed.searchParams.keys()])
      if (name.startsWith('utm_')) parsed.searchParams.delete(name);
    return parsed.toString().replace(/\/$/u, '').toLowerCase();
  } catch {
    return url.trim().toLowerCase();
  }
}
