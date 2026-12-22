import { describe, expect, it, onTestFinished } from 'vitest';
import { languageModelOf } from '../../setup/model-fake.js';
import {
  fakeAgents,
  request,
  startCrmServer,
} from '../../helpers/crm-server.js';

startCrmServer();

// A chat model set up on the running CRM's container, answering the fixed
// draft: the prompts and system prompts it was asked, and with what
// reasoning setting.
function withModel(reply: string) {
  const prompts: string[] = [];
  const systems: string[] = [];
  const reasoning: (string | undefined)[] = [];
  // The container cannot register a service twice, so the model is put on
  // the plugin stand-in it already holds (a plain object), and taken off
  // after the test, so the file's tests pass in any order.
  const plugin = fakeAgents as unknown as { models?: unknown };
  plugin.models = {
    gateway: {
      catalog: async () => ({
        services: [
          {
            name: 'test',
            title: 'Test',
            provider: 'test',
            models: [
              {
                value: 'test-model',
                label: 'Test model',
                kind: 'chat',
                dimensions: null,
              },
            ],
          },
        ],
        defaultModel: { modelService: 'test', model: 'test-model' },
      }),
      languageModel: async () =>
        languageModelOf('test-model', async (call) => {
          prompts.push(call.prompt);
          if (call.system) systems.push(call.system);
          reasoning.push(call.reasoning);
          return reply;
        }),
    },
  };
  onTestFinished(() => {
    delete plugin.models;
  });
  return { prompts, systems, reasoning };
}

const DRAFT = {
  subject: 'Re: Delivery of your order',
  text: 'Dear customer,\n\nWe will confirm the delivery date and get back to you.\n\nBest regards,',
};

describe('AI mail draft', () => {
  it('drafts a sendable reply from the customer message and the instruction', async () => {
    const { prompts, systems, reasoning } = withModel(
      ['Here is the draft:', JSON.stringify(DRAFT)].join('\n'),
    );
    const response = await request('/mail/draft', 'rep', 'POST', {
      text: 'When will order 42 arrive?',
      subject: 'Order 42',
      instruction: 'Be brief and promise no date.',
    });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ data: DRAFT });
    // The letter, its subject and the instruction reach the model.
    expect(prompts[0]).toContain('When will order 42 arrive?');
    expect(prompts[0]).toContain('Order 42');
    expect(prompts[0]).toContain('Be brief and promise no date.');
    // It replies in the letter's language, invents nothing and answers JSON.
    expect(prompts[0]).toContain('language the customer wrote in');
    expect(prompts[0]).toContain('Invent no price');
    expect(prompts[0]).toContain('"subject"');
    expect(systems[0]).toContain('sales assistant');
    expect(reasoning[0]).toBe('none');
  });

  it('writes in the language asked', async () => {
    const { prompts } = withModel(
      '{"subject":"关于订单","text":"您好，我们会尽快确认。"}',
    );
    const response = await request('/mail/draft', 'rep', 'POST', {
      text: 'Hello, any news on my order?',
      language: 'zh-CN',
    });
    expect(response.status).toBe(200);
    expect(prompts[0]).toContain('Simplified Chinese');
  });

  it('signs the caller in and checks their CRM permission', async () => {
    expect(
      (await request('/mail/draft', undefined, 'POST', { text: 'Hello' }))
        .status,
    ).toBe(401);
    const refused = await request('/mail/draft', 'outsider', 'POST', {
      text: 'Hello',
    });
    expect(refused.status).toBe(403);
    expect(await refused.json()).toMatchObject({
      error: { status: 'PERMISSION_DENIED', domain: 'crm' },
    });
  });

  it('refuses an empty or too long text, an unknown language and an overlong field', async () => {
    const cases: [string, unknown][] = [
      ['empty text', { text: '' }],
      ['blank text', { text: '   ' }],
      ['too long text', { text: 'x'.repeat(12001) }],
      ['unknown language', { text: 'Hello', language: 'xx-XX' }],
      ['too long subject', { text: 'Hello', subject: 'x'.repeat(501) }],
      [
        'too long instruction',
        { text: 'Hello', instruction: 'x'.repeat(1001) },
      ],
    ];
    for (const [label, body] of cases) {
      const response = await request('/mail/draft', 'rep', 'POST', body);
      expect({ label, status: response.status }).toEqual({
        label,
        status: 400,
      });
      expect(await response.json()).toMatchObject({
        error: { status: 'INVALID_ARGUMENT' },
      });
    }
    // An unknown field is refused too, as every strict body is.
    expect(
      (
        await request('/mail/draft', 'rep', 'POST', {
          text: 'Hello',
          extra: true,
        })
      ).status,
    ).toBe(400);
  });

  it('answers 502 when the model writes no usable JSON draft', async () => {
    for (const reply of [
      'I cannot do that.',
      '{"subject":"Hi"}',
      '{"subject":"","text":""}',
      '{"subject":"Hi","text":"' + 'x'.repeat(12001) + '"}',
    ]) {
      withModel(reply);
      const response = await request('/mail/draft', 'rep', 'POST', {
        text: 'Hello',
      });
      expect(response.status).toBe(502);
      expect(await response.json()).toMatchObject({
        error: {
          status: 'UNAVAILABLE',
          reason: 'MAIL_DRAFT_FAILED',
          domain: 'crm',
        },
      });
    }
  });

  it('answers 503 while no model is set up', async () => {
    const response = await request('/mail/draft', 'rep', 'POST', {
      text: 'Hello',
    });
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({
      error: {
        status: 'UNAVAILABLE',
        reason: 'AI_UNAVAILABLE',
        domain: 'crm',
      },
    });
  });
});
