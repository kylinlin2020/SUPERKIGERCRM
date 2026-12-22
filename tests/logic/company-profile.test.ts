// @vitest-environment node
import { MockLanguageModelV4 } from 'ai/test';
import { describe, expect, it } from 'vitest';
import {
  profileJsonQuestion,
  profileQuestion,
  readProfile,
} from '../../server/providers/crm/company-profile.js';
import {
  searchWeb,
  type WebSearcher,
} from '../../server/providers/crm/web-research.js';

// New company with the AI (server/providers/crm/company-profile.ts) asked
// through the Agents plugin's web search: the answer's JSON names the
// company's website and LinkedIn page by URL, which stay the form's values
// even when the search read the same pages, and its "sources" the pages
// it cites by their [ref_n] numbers.

const usage = {
  inputTokens: { total: 12, noCache: 12, cacheRead: 0, cacheWrite: 0 },
  outputTokens: { total: 5, text: 5, reasoning: 0 },
};

describe('a company profile searched through the web search', () => {
  it('keeps the website and LinkedIn page and cites the pages in its sources', async () => {
    const model = new MockLanguageModelV4({
      doGenerate: [
        {
          content: [
            {
              type: 'tool-call',
              toolCallId: 'c1',
              toolName: 'web_search',
              input: JSON.stringify({ query: 'Acme' }),
            },
          ],
          finishReason: { unified: 'tool-calls', raw: 'tool_calls' },
          usage,
          warnings: [],
        },
        {
          content: [
            {
              type: 'text',
              text: JSON.stringify({
                name: 'Acme',
                website: 'https://www.acme.example/',
                linkedin: 'https://www.linkedin.com/company/acme',
                industry: null,
                description: 'Makes anvils.',
                uncertain: [],
                sources: [2, 3, 9],
              }),
            },
          ],
          finishReason: { unified: 'stop', raw: 'stop' },
          usage,
          warnings: [],
        },
      ],
    });
    const searcher: WebSearcher = {
      service: 'svc',
      model: 'm',
      languageModel: () => Promise.resolve(model),
      search: (queries) =>
        Promise.resolve({
          results: queries.map((query) => ({
            query,
            status: 'success' as const,
            findings: 'Acme makes anvils.',
            sources: [
              { url: 'https://www.acme.example/', title: 'Acme' },
              { url: 'https://www.acme.example/about', title: 'About Acme' },
              { url: 'https://news.example/acme', title: 'Acme in the news' },
            ],
          })),
        }),
    };
    const result = await searchWeb(
      searcher,
      profileQuestion({ name: 'Acme', note: '' }, 'en-US'),
    );
    const profile = readProfile(result);
    expect(profile?.input).toEqual({
      name: 'Acme',
      website: 'https://www.acme.example/',
      linkedin: 'https://www.linkedin.com/company/acme',
      description: 'Makes anvils.',
    });
    // A number no search returned (9) names no page.
    expect(profile?.sources).toEqual([
      {
        title: 'About Acme',
        url: 'https://www.acme.example/about',
        site: 'acme.example',
      },
      {
        title: 'Acme in the news',
        url: 'https://news.example/acme',
        site: 'news.example',
      },
    ]);
  });

  it('keeps only the street part of the address, the region having its fields', () => {
    const profile = (found: Record<string, unknown>) =>
      readProfile({
        text: JSON.stringify(found),
        pages: [],
        usage: { inputTokens: 0, outputTokens: 0 },
      })?.input;
    expect(
      profile({
        country: 'CN',
        state: '北京市',
        city: '北京市',
        address: '北京市朝阳区望京东路4号恒基伟业大厦B座',
      }),
    ).toMatchObject({
      city: '北京市',
      address: '朝阳区望京东路4号恒基伟业大厦B座',
    });
    expect(
      profile({
        country: 'CN',
        state: '浙江省',
        city: '杭州',
        address: '中国浙江省杭州市西湖区文三路90号',
      }),
    ).toMatchObject({ address: '西湖区文三路90号' });
    // Nothing but the region: no address.
    expect(
      profile({
        country: 'CN',
        state: '浙江省',
        city: '杭州',
        address: '浙江省杭州市',
      }),
    ).not.toHaveProperty('address');
  });
});

describe("the profile's language", () => {
  it('is asked for first and last, and kept when a prose answer is reshaped', () => {
    const question = profileQuestion({ name: '圆通速递', note: '' }, 'zh-CN');
    const lines = question.split('\n');
    expect(lines[0]).toContain('Write everything in Simplified Chinese');
    expect(
      lines.filter((line) =>
        line.includes('Write everything in Simplified Chinese'),
      ),
    ).toHaveLength(2);
    expect(profileJsonQuestion('YTO Express is…', 'zh-CN')).toContain(
      'Write everything in Simplified Chinese, whatever language the pages are in',
    );
    expect(profileJsonQuestion('圆通速递是…', 'en-US')).toContain(
      'Write everything in English',
    );
  });
});
