import { EngineError } from '../errors.js';
import type {
  AudioInput,
  LLMProvider,
  ModelRequest,
  ModelStep,
  STTProvider,
  ToolResult,
  Transcription,
} from '../types.js';

export interface MockSpeechToTextOptions {
  transcript?: string;
  minByteLength?: number;
}

export class MockSpeechToTextProvider implements STTProvider {
  readonly mode = 'mock' as const;
  private readonly transcript: string;
  private readonly minByteLength: number;

  constructor(options: MockSpeechToTextOptions = {}) {
    this.transcript = options.transcript ?? 'What are your opening hours?';
    this.minByteLength = options.minByteLength ?? 64;
  }

  async transcribe(input: AudioInput, _signal: AbortSignal): Promise<Transcription> {
    if (input.bytes.length < this.minByteLength) {
      throw new EngineError('NO_SPEECH', 'No speech detected in the audio');
    }
    return { text: this.transcript, latencyMs: 0 };
  }
}

export interface MockLanguageModelOptions {
  reply?: (request: ModelRequest) => string;
}

export class MockLanguageModel implements LLMProvider {
  readonly mode = 'mock' as const;
  private readonly reply: (request: ModelRequest) => string;

  constructor(options: MockLanguageModelOptions = {}) {
    this.reply = options.reply ?? defaultMockReply;
  }

  async start(
    request: ModelRequest,
    _signal: AbortSignal,
    onProviderCall?: () => void,
  ): Promise<ModelStep> {
    onProviderCall?.();
    return {
      text: this.reply(request),
      calls: [],
      continuation: null,
    };
  }

  async continue(
    _step: ModelStep,
    _results: ToolResult[],
    _signal: AbortSignal,
    onProviderCall?: () => void,
  ): Promise<ModelStep> {
    onProviderCall?.();
    return {
      text: 'This mock model does not execute tools.',
      calls: [],
      continuation: null,
    };
  }
}

function defaultMockReply(request: ModelRequest): string {
  const input = request.userInput.toLowerCase();
  if (input.includes('hour') || input.includes('open')) {
    return "This is a mock reply: I can't confirm real opening hours yet.";
  }
  if (input.includes('price') || input.includes('cost')) {
    return 'This is a mock reply: no pricing is configured.';
  }
  if (input.includes('book') || input.includes('appointment')) {
    return 'This is a mock reply: booking is not available in this milestone.';
  }
  return `This is a mock reply. I heard: "${request.userInput}".`;
}
