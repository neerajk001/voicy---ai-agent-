import { describe, expect, it, vi } from 'vitest';
import { getEncoding } from 'js-tiktoken';

import {
  assertLiveModelConfigured,
  estimateOpenAIInputTokens,
  OpenAILanguageModel,
  resolveOpenAIInputTokenizerEncoding,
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
    const provider = new OpenAILanguageModel({
      client,
      model: 'gpt-5.4-mini',
      maxOutputTokens: 256,
    });
    const controller = new AbortController();

    const step = await provider.start(request, controller.signal);

    expect(step.text).toBe('We close at 6pm.');
    expect(step.calls).toEqual([]);
    const body = calls[0]?.body;
    expect(body?.model).toBe('gpt-5.4-mini');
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
    const provider = new OpenAILanguageModel({
      client,
      model: 'gpt-5.4-mini',
      maxOutputTokens: 256,
    });

    const step = await provider.start(request, new AbortController().signal);

    expect(step.text).toBe('First.\nSecond.');
  });

  it('captures token usage when present', async () => {
    const { client } = fakeClient({
      output_text: 'ok',
      usage: { input_tokens: 11, output_tokens: 7 },
    });
    const provider = new OpenAILanguageModel({
      client,
      model: 'gpt-5.4-mini',
      maxOutputTokens: 256,
    });

    const step = await provider.start(request, new AbortController().signal);

    expect(step.usage).toEqual({ inputTokens: 11, outputTokens: 7 });
  });

  it('rejects an oversized request before making a provider call', async () => {
    const { client, calls } = fakeClient({ output_text: 'unused' });
    const provider = new OpenAILanguageModel({
      client,
      model: 'gpt-5.4-mini',
      maxOutputTokens: 256,
      maxInputTokens: 513,
    });
    const onProviderCall = vi.fn();

    await expect(
      provider.start(
        { ...request, userInput: 'What are your opening hours?' },
        new AbortController().signal,
        onProviderCall,
      ),
    ).rejects.toMatchObject({ code: 'INPUT_TOO_LARGE' });

    expect(calls).toHaveLength(0);
    expect(onProviderCall).not.toHaveBeenCalled();
  });

  it('keeps large repeated-character input within the tokenizer preflight budget', async () => {
    const { client, calls } = fakeClient({ output_text: 'unused' });
    const provider = new OpenAILanguageModel({
      client,
      model: 'gpt-5.4-mini',
      maxOutputTokens: 256,
      maxInputTokens: 1_000,
    });
    const onProviderCall = vi.fn();

    await expect(
      provider.start(
        { ...request, history: [], userInput: 'x'.repeat(10_000) },
        new AbortController().signal,
        onProviderCall,
      ),
    ).rejects.toMatchObject({ code: 'INPUT_TOO_LARGE' });

    expect(calls).toHaveLength(0);
    expect(onProviderCall).not.toHaveBeenCalled();
  });

  it('drops the oldest complete history pair while preserving the current input', async () => {
    const history = [
      { role: 'user' as const, text: 'old question '.repeat(30) },
      { role: 'assistant' as const, text: 'old answer '.repeat(30) },
      { role: 'user' as const, text: 'recent question '.repeat(30) },
      { role: 'assistant' as const, text: 'recent answer '.repeat(30) },
    ];
    const { client, calls } = fakeClient({ output_text: 'ready' });
    const maxInputTokens = estimateOpenAIInputTokens({
      model: 'gpt-5.4-mini',
      instructions: request.instructions,
      input: [
        { role: 'user', content: history[2]!.text },
        { role: 'assistant', content: history[3]!.text },
        { role: 'user', content: request.userInput },
      ],
      store: false,
      max_output_tokens: request.maxOutputTokens,
      parallel_tool_calls: false,
      tools: [],
    });
    const provider = new OpenAILanguageModel({
      client,
      model: 'gpt-5.4-mini',
      maxOutputTokens: 256,
      maxInputTokens,
    });

    await provider.start({ ...request, history }, new AbortController().signal);

    expect(calls[0]?.body.input).toEqual([
      { role: 'user', content: history[2]!.text },
      { role: 'assistant', content: history[3]!.text },
      { role: 'user', content: request.userInput },
    ]);
  });

  it('checks the accumulated tool continuation before the next provider request', async () => {
    const { client, calls } = fakeClient({ output_text: 'ready' });
    const provider = new OpenAILanguageModel({
      client,
      model: 'gpt-5.4-mini',
      maxOutputTokens: 256,
      maxInputTokens: 1_800,
    });
    const signal = new AbortController().signal;
    const step = await provider.start(request, signal);

    await expect(
      provider.continue(
        step,
        [
          {
            callId: 'call-1',
            name: 'get_business_information',
            result: 'customer-result '.repeat(2_000),
          },
        ],
        signal,
      ),
    ).rejects.toMatchObject({ code: 'INPUT_TOO_LARGE' });

    expect(calls).toHaveLength(1);
  });

  it('counts model-family tokens from the full request and treats marker text as ordinary input', () => {
    const body = {
      model: 'gpt-5.4-mini',
      instructions: 'Platform instructions',
      input: [{ role: 'user', content: '<|endoftext|> café नमस्ते' }],
      store: false as const,
      max_output_tokens: 64,
      parallel_tool_calls: false as const,
      tools: [],
    };
    const serializedBytes = new TextEncoder().encode(JSON.stringify(body)).length;
    const estimatedTokens = estimateOpenAIInputTokens(body);
    const fullRequestTokens = getEncoding('o200k_base').encode(JSON.stringify(body), [], []).length;

    expect(estimatedTokens - 512).toBeLessThan(serializedBytes);
    expect(estimatedTokens).toBeGreaterThanOrEqual(fullRequestTokens + 512);
    expect(estimatedTokens).toBeGreaterThan(512);
  });

  it('requires an explicit encoding for unmapped models and rejects known-family mismatches', () => {
    expect(resolveOpenAIInputTokenizerEncoding('gpt-4.1-mini')).toBe('o200k_base');
    expect(resolveOpenAIInputTokenizerEncoding('gpt-4o-mini')).toBe('o200k_base');
    expect(resolveOpenAIInputTokenizerEncoding('o3-mini')).toBe('o200k_base');
    expect(resolveOpenAIInputTokenizerEncoding('gpt-4-turbo')).toBe('cl100k_base');
    expect(resolveOpenAIInputTokenizerEncoding('gpt-3.5-turbo-0125')).toBe('cl100k_base');
    expect(() => resolveOpenAIInputTokenizerEncoding('custom-deployment')).toThrow(
      /OPENAI_TOKENIZER_ENCODING/,
    );
    expect(resolveOpenAIInputTokenizerEncoding('custom-deployment', 'o200k_base')).toBe(
      'o200k_base',
    );
    expect(() => resolveOpenAIInputTokenizerEncoding('gpt-5.4-mini', 'cl100k_base')).toThrow(
      /does not match/,
    );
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
