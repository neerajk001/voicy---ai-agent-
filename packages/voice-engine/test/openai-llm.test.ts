import { describe, expect, it } from 'vitest';

import {
  assertLiveModelConfigured,
  OpenAILanguageModel,
  type OpenAIResponsesClient,
  type OpenAIResponsesResult,
} from '../src/providers/openai-llm.js';

interface RecordedCall {
  body: Parameters<OpenAIResponsesClient['responses']['create']>[0];
  signal: AbortSignal | undefined;
}

function fakeClient(result: OpenAIResponsesResult) {
  const calls: RecordedCall[] = [];
  const client: OpenAIResponsesClient = {
    responses: {
      async create(body, options) {
        calls.push({ body, signal: options?.signal });
        return result;
      },
    },
  };
  return { client, calls };
}

const request = {
  instructions: 'Platform instructions',
  history: [
    { role: 'assistant' as const, text: 'Hello' },
    { role: 'user' as const, text: 'Is it open?' },
  ],
  userInput: 'What time do you close?',
  maxOutputTokens: 64,
  tools: [],
};

describe('OpenAILanguageModel', () => {
  it('sends the documented Responses request shape', async () => {
    const { client, calls } = fakeClient({ output_text: 'We close at 6pm.' });
    const provider = new OpenAILanguageModel({ client, model: 'test-model', maxOutputTokens: 256 });
    const controller = new AbortController();

    const step = await provider.start(request, controller.signal);

    expect(step.text).toBe('We close at 6pm.');
    expect(step.calls).toEqual([]);
    const body = calls[0]?.body;
    expect(body?.model).toBe('test-model');
    expect(body?.instructions).toBe('Platform instructions');
    expect(body?.store).toBe(false);
    expect(body?.parallel_tool_calls).toBe(false);
    expect(body?.max_output_tokens).toBe(64);
    expect(body?.input).toEqual([
      { role: 'assistant', content: 'Hello' },
      { role: 'user', content: 'Is it open?' },
      { role: 'user', content: 'What time do you close?' },
    ]);
    expect(calls[0]?.signal).toBe(controller.signal);
  });

  it('falls back to parsing output_text parts when the convenience field is absent', async () => {
    const { client } = fakeClient({
      output: [
        {
          type: 'message',
          content: [
            { type: 'output_text', text: 'First.' },
            { type: 'output_text', text: 'Second.' },
          ],
        },
      ],
    });
    const provider = new OpenAILanguageModel({ client, model: 'test-model', maxOutputTokens: 256 });

    const step = await provider.start(request, new AbortController().signal);

    expect(step.text).toBe('First.\nSecond.');
  });

  it('captures token usage when present', async () => {
    const { client } = fakeClient({
      output_text: 'ok',
      usage: { input_tokens: 11, output_tokens: 7 },
    });
    const provider = new OpenAILanguageModel({ client, model: 'test-model', maxOutputTokens: 256 });

    const step = await provider.start(request, new AbortController().signal);

    expect(step.usage).toEqual({ inputTokens: 11, outputTokens: 7 });
  });
});

describe('assertLiveModelConfigured', () => {
  it('returns a trimmed model id', () => {
    expect(assertLiveModelConfigured(' gpt-test ')).toBe('gpt-test');
  });

  it('rejects a missing model id', () => {
    expect(() => assertLiveModelConfigured('   ')).toThrow(/OPENAI_MODEL/);
    expect(() => assertLiveModelConfigured(undefined)).toThrow(/OPENAI_MODEL/);
  });
});
