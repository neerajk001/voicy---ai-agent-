import { describe, expect, it } from 'vitest';

import { EngineError } from '../src/errors.js';
import { runTurn } from '../src/orchestrator.js';
import { MockLanguageModel, MockSpeechToTextProvider } from '../src/providers/mock.js';
import type {
  ChatTurn,
  LLMProvider,
  ModelRequest,
  ModelStep,
  STTProvider,
  ToolExecutor,
  TurnRequest,
} from '../src/types.js';

const instructions = 'You are a concise receptionist.';

function deps(
  overrides: {
    stt?: STTProvider;
    llm?: LLMProvider;
    tools?: ToolExecutor;
    maxToolCalls?: number;
    maxLlmCalls?: number;
    onProviderCall?: (provider: 'stt' | 'llm') => void;
  } = {},
) {
  return {
    stt: overrides.stt ?? new MockSpeechToTextProvider(),
    llm: overrides.llm ?? new MockLanguageModel(),
    instructions,
    maxHistoryTurns: 8,
    maxOutputTokens: 256,
    tools: overrides.tools,
    maxToolCalls: overrides.maxToolCalls,
    maxLlmCalls: overrides.maxLlmCalls,
    onProviderCall: overrides.onProviderCall,
  };
}

function textTurn(text: string, extra: Partial<TurnRequest> = {}): TurnRequest {
  return { input: { kind: 'text', text }, deadlineMs: 1_000, ...extra };
}

describe('runTurn text path', () => {
  it('reports provider attempts immediately before provider calls', async () => {
    const calls: string[] = [];

    await runTurn(deps({ onProviderCall: (provider) => calls.push(provider) }), textTurn('hello'));

    expect(calls).toEqual(['llm']);
  });

  it('returns the transcription, reply and metrics', async () => {
    const result = await runTurn(deps(), textTurn('What are your opening hours?'));

    expect(result.transcription).toBe('What are your opening hours?');
    expect(result.reply).toContain('open');
    expect(result.inputKind).toBe('text');
    expect(result.mode).toBe('mock');
    expect(result.metrics.sttMs).toBe(0);
    expect(result.metrics.llmMs).toBeGreaterThanOrEqual(0);
    expect(result.metrics.backendMs).toBeGreaterThanOrEqual(0);
  });

  it('rejects empty or over-long text', async () => {
    await expect(runTurn(deps(), textTurn('   '))).rejects.toMatchObject({
      code: 'INVALID_INPUT',
    });
    await expect(runTurn(deps(), textTurn('a'.repeat(1001)))).rejects.toMatchObject({
      code: 'INVALID_INPUT',
    });
  });

  it('propagates request cancellation and does not return a successful turn', async () => {
    let signalReady: (() => void) | undefined;
    const started = new Promise<void>((resolve) => {
      signalReady = resolve;
    });
    const llm: LLMProvider = {
      mode: 'mock',
      async start(_request, signal) {
        signalReady?.();
        return new Promise<ModelStep>((_resolve, reject) => {
          signal.addEventListener(
            'abort',
            () => reject(new DOMException('Aborted', 'AbortError')),
            { once: true },
          );
        });
      },
      async continue() {
        throw new Error('No continuation expected');
      },
    };
    const controller = new AbortController();
    const pending = runTurn(deps({ llm }), textTurn('hello'), controller.signal);
    await started;
    controller.abort();

    await expect(pending).rejects.toMatchObject({ code: 'REQUEST_CANCELLED' });
  });
});

describe('runTurn audio path', () => {
  it('transcribes audio and replies', async () => {
    const result = await runTurn(deps(), {
      input: {
        kind: 'audio',
        audio: { bytes: new Uint8Array(128), mime: 'audio/webm' },
      },
      deadlineMs: 1_000,
    });

    expect(result.transcription).toBe('What are your opening hours?');
    expect(result.inputKind).toBe('audio');
    expect(result.reply.length).toBeGreaterThan(0);
  });

  it('rejects empty audio input', async () => {
    await expect(
      runTurn(deps(), {
        input: { kind: 'audio', audio: { bytes: new Uint8Array(0), mime: 'audio/webm' } },
        deadlineMs: 1_000,
      }),
    ).rejects.toMatchObject({ code: 'INVALID_INPUT' });
  });

  it('maps silence to NO_SPEECH without calling the model', async () => {
    let llmCalls = 0;
    const llm: LLMProvider = {
      mode: 'mock',
      async start(): Promise<ModelStep> {
        llmCalls += 1;
        return { text: 'should not happen', calls: [], continuation: null };
      },
      async continue(step: ModelStep): Promise<ModelStep> {
        return step;
      },
    };
    const stt = new MockSpeechToTextProvider({ minByteLength: 1024 });

    await expect(
      runTurn(deps({ stt, llm }), {
        input: { kind: 'audio', audio: { bytes: new Uint8Array(10), mime: 'audio/webm' } },
        deadlineMs: 1_000,
      }),
    ).rejects.toMatchObject({ code: 'NO_SPEECH' });
    expect(llmCalls).toBe(0);
  });
});

describe('runTurn failure mapping', () => {
  it('maps a hanging STT call to TURN_TIMEOUT', async () => {
    const stt: STTProvider = {
      mode: 'mock',
      transcribe(_input, signal) {
        return new Promise((_resolve, reject) => {
          signal.addEventListener('abort', () => reject(new Error('aborted')));
        });
      },
    };

    await expect(
      runTurn(deps({ stt }), {
        input: { kind: 'audio', audio: { bytes: new Uint8Array(128), mime: 'audio/webm' } },
        deadlineMs: 20,
      }),
    ).rejects.toMatchObject({ code: 'TURN_TIMEOUT' });
  });

  it('maps provider failures to PROVIDER_ERROR', async () => {
    const llm: LLMProvider = {
      mode: 'mock',
      async start(): Promise<ModelStep> {
        throw new Error('upstream failed');
      },
      async continue(step: ModelStep): Promise<ModelStep> {
        return step;
      },
    };

    await expect(runTurn(deps({ llm }), textTurn('hello'))).rejects.toMatchObject({
      code: 'PROVIDER_ERROR',
    });
  });

  it('rejects an empty model reply', async () => {
    const llm = new MockLanguageModel({ reply: () => '   ' });

    await expect(runTurn(deps({ llm }), textTurn('hello'))).rejects.toMatchObject({
      code: 'EMPTY_REPLY',
    });
  });

  it('preserves typed engine errors', async () => {
    const llm: LLMProvider = {
      mode: 'live',
      async start(): Promise<ModelStep> {
        throw new EngineError('PROVIDER_ERROR', 'upstream rejected');
      },
      async continue(step: ModelStep): Promise<ModelStep> {
        return step;
      },
    };

    await expect(runTurn(deps({ llm }), textTurn('hello'))).rejects.toBeInstanceOf(EngineError);
  });
});

describe('history handling', () => {
  it('keeps only the most recent configured turns and drops invalid entries', async () => {
    let captured: ModelRequest | undefined;
    const llm: LLMProvider = {
      mode: 'mock',
      async start(request): Promise<ModelStep> {
        captured = request;
        return { text: 'ok', calls: [], continuation: null };
      },
      async continue(step: ModelStep): Promise<ModelStep> {
        return step;
      },
    };

    const history: ChatTurn[] = [
      { role: 'user', text: 'turn-0' },
      { role: 'assistant', text: 'turn-1' },
      { role: 'user', text: '   ' },
      { role: 'user', text: 'turn-3' },
      { role: 'assistant', text: 'turn-4' },
      { role: 'user', text: 'turn-5' },
      { role: 'assistant', text: 'turn-6' },
      { role: 'user', text: 'turn-7' },
      { role: 'assistant', text: 'turn-8' },
      { role: 'user', text: 'turn-9' },
    ];

    await runTurn(deps({ llm }), textTurn('current', { history }));

    expect(captured?.history).toHaveLength(8);
    expect(captured?.history[0]?.text).toBe('turn-1');
    expect(captured?.history.at(-1)?.text).toBe('turn-9');
    expect(captured?.userInput).toBe('current');
    expect(captured?.instructions).toBe(instructions);
    expect(captured?.maxOutputTokens).toBe(256);
  });
});

describe('tool loop', () => {
  const definition = {
    name: 'check_availability',
    description: 'test tool',
    parameters: { type: 'object', properties: {}, required: [], additionalProperties: false },
  };

  it('executes a tool call and returns the final reply', async () => {
    let executed = 0;
    let received: unknown[] = [];
    const tools: ToolExecutor = {
      definitions: [definition],
      async execute() {
        executed += 1;
        return { ok: true, slots: [] };
      },
    };
    const llm: LLMProvider = {
      mode: 'mock',
      async start(): Promise<ModelStep> {
        return {
          text: '',
          calls: [{ id: 'call-1', name: 'check_availability', argumentsJson: '{}' }],
          continuation: { step: 1 },
        };
      },
      async continue(_step, results): Promise<ModelStep> {
        received = results;
        return { text: 'That date is open.', calls: [], continuation: { step: 2 } };
      },
    };

    const result = await runTurn(deps({ llm, tools }), textTurn('Is Friday open?'));

    expect(result.reply).toBe('That date is open.');
    expect(executed).toBe(1);
    expect(result.metrics.toolMs).toBeGreaterThanOrEqual(0);
    expect(received).toHaveLength(1);
    expect(received[0]).toMatchObject({ callId: 'call-1', name: 'check_availability' });
  });

  it('rejects more than three tool calls in one turn', async () => {
    let executed = 0;
    const tools: ToolExecutor = {
      definitions: [definition],
      async execute() {
        executed += 1;
        return { ok: true };
      },
    };
    const llm: LLMProvider = {
      mode: 'mock',
      async start(): Promise<ModelStep> {
        return {
          text: '',
          calls: Array.from({ length: 4 }, (_, index) => ({
            id: `call-${index}`,
            name: 'check_availability',
            argumentsJson: '{}',
          })),
          continuation: null,
        };
      },
      async continue(step): Promise<ModelStep> {
        return step;
      },
    };

    await expect(runTurn(deps({ llm, tools }), textTurn('loop'))).rejects.toMatchObject({
      code: 'PROVIDER_ERROR',
    });
    expect(executed).toBe(0);
  });

  it('bounds a model that keeps requesting tools', async () => {
    let toolCalls = 0;
    let llmCalls = 0;
    const tools: ToolExecutor = {
      definitions: [definition],
      async execute() {
        toolCalls += 1;
        return { ok: true };
      },
    };
    const looping = (): ModelStep => ({
      text: '',
      calls: [{ id: `call-${toolCalls}`, name: 'check_availability', argumentsJson: '{}' }],
      continuation: null,
    });
    const llm: LLMProvider = {
      mode: 'mock',
      async start(): Promise<ModelStep> {
        llmCalls += 1;
        return looping();
      },
      async continue(): Promise<ModelStep> {
        llmCalls += 1;
        return looping();
      },
    };

    await expect(runTurn(deps({ llm, tools }), textTurn('loop'))).rejects.toMatchObject({
      code: 'PROVIDER_ERROR',
    });
    expect(toolCalls).toBeLessThanOrEqual(3);
    expect(llmCalls).toBeLessThanOrEqual(4);
  });
});
