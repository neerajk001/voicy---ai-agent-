import { EngineError } from '../errors.js';
import { getEncoding, type Tiktoken } from 'js-tiktoken';
import type {
  LLMProvider,
  ModelRequest,
  ModelStep,
  ModelUsage,
  ToolCall,
  ToolResult,
} from '../types.js';

export interface OpenAIMessagePart {
  type?: string;
  text?: string;
}

export interface OpenAIOutputItem {
  type?: string;
  id?: string;
  call_id?: string;
  name?: string;
  arguments?: string;
  content?: OpenAIMessagePart[];
}

export interface OpenAIResponsesResult {
  output_text?: string;
  output?: OpenAIOutputItem[];
  usage?: {
    input_tokens?: number;
    output_tokens?: number;
  };
}

export interface OpenAIResponsesCreateBody {
  model: string;
  instructions: string;
  input: unknown[];
  store: false;
  max_output_tokens: number;
  parallel_tool_calls: false;
  tools?: unknown[];
}

export interface OpenAIResponsesClient {
  responses: {
    create(
      body: OpenAIResponsesCreateBody,
      options?: { signal?: AbortSignal },
    ): Promise<OpenAIResponsesResult>;
  };
}

export interface OpenAILanguageModelOptions {
  client: OpenAIResponsesClient;
  model: string;
  maxOutputTokens: number;
  maxInputTokens?: number;
  tokenizerEncoding?: OpenAIInputTokenizerEncoding;
}

const DEFAULT_MAX_INPUT_TOKENS = 8_000;
const PROVIDER_TOKEN_OVERHEAD = 512;
const TOKENIZER_CHUNK_CHARACTERS = 512;
const TOKENIZER_CHUNK_BOUNDARY_RESERVE = 2;

export type OpenAIInputTokenizerEncoding = 'o200k_base' | 'cl100k_base';

const tokenizerCache = new Map<OpenAIInputTokenizerEncoding, Tiktoken>();

interface OpenAIContinuation {
  instructions: string;
  input: unknown[];
  output: unknown[];
  tools: unknown[];
  maxOutputTokens: number;
}

export class OpenAILanguageModel implements LLMProvider {
  readonly mode = 'live' as const;
  private readonly client: OpenAIResponsesClient;
  private readonly model: string;
  private readonly defaultMaxOutputTokens: number;
  private readonly maxInputTokens: number;
  private readonly tokenizerEncoding: OpenAIInputTokenizerEncoding;

  constructor(options: OpenAILanguageModelOptions) {
    this.client = options.client;
    this.model = options.model;
    this.defaultMaxOutputTokens = options.maxOutputTokens;
    this.maxInputTokens = options.maxInputTokens ?? DEFAULT_MAX_INPUT_TOKENS;
    this.tokenizerEncoding = resolveOpenAIInputTokenizerEncoding(
      this.model,
      options.tokenizerEncoding,
    );
  }

  async start(
    request: ModelRequest,
    signal: AbortSignal,
    onProviderCall?: () => void,
  ): Promise<ModelStep> {
    let history = [...request.history];
    const tools = request.tools.map(toOpenAITool);
    const maxOutputTokens = request.maxOutputTokens || this.defaultMaxOutputTokens;
    let body = createStartBody(this.model, request, history, tools, maxOutputTokens);
    while (
      estimateOpenAIInputTokens(body, this.tokenizerEncoding) > this.maxInputTokens &&
      history.length > 0
    ) {
      history = history.slice(Math.min(2, history.length));
      body = createStartBody(this.model, request, history, tools, maxOutputTokens);
    }
    assertInputWithinLimit(body, this.maxInputTokens, this.tokenizerEncoding);
    onProviderCall?.();
    const response = await this.client.responses.create(body, { signal });

    return {
      text: extractOutputText(response),
      calls: extractToolCalls(response),
      usage: extractUsage(response),
      continuation: {
        instructions: request.instructions,
        input: body.input,
        output: response.output ?? [],
        tools,
        maxOutputTokens,
      } satisfies OpenAIContinuation,
    };
  }

  async continue(
    step: ModelStep,
    results: ToolResult[],
    signal: AbortSignal,
    onProviderCall?: () => void,
  ): Promise<ModelStep> {
    const continuation = step.continuation as OpenAIContinuation | null;
    if (!continuation) {
      throw new EngineError('PROVIDER_ERROR', 'Missing response continuation state');
    }

    const input = [
      ...continuation.input,
      ...continuation.output,
      ...results.map((result) => ({
        type: 'function_call_output',
        call_id: result.callId,
        output: JSON.stringify(result.result),
      })),
    ];

    const body: OpenAIResponsesCreateBody = {
      model: this.model,
      instructions: continuation.instructions,
      input,
      store: false,
      max_output_tokens: continuation.maxOutputTokens,
      parallel_tool_calls: false,
      tools: continuation.tools,
    };
    assertInputWithinLimit(body, this.maxInputTokens, this.tokenizerEncoding);
    onProviderCall?.();
    const response = await this.client.responses.create(body, { signal });

    return {
      text: extractOutputText(response),
      calls: extractToolCalls(response),
      usage: extractUsage(response),
      continuation: {
        ...continuation,
        input,
        output: response.output ?? [],
      } satisfies OpenAIContinuation,
    };
  }
}

function createStartBody(
  model: string,
  request: ModelRequest,
  history: ModelRequest['history'],
  tools: unknown[],
  maxOutputTokens: number,
): OpenAIResponsesCreateBody {
  return {
    model,
    instructions: request.instructions,
    input: [
      ...history.map((turn) => ({ role: turn.role, content: turn.text })),
      { role: 'user', content: request.userInput },
    ],
    store: false,
    max_output_tokens: maxOutputTokens,
    parallel_tool_calls: false,
    tools,
  };
}

function toOpenAITool(tool: ModelRequest['tools'][number]) {
  return {
    type: 'function',
    name: tool.name,
    description: tool.description,
    parameters: tool.parameters,
    strict: true,
  };
}

function extractToolCalls(response: OpenAIResponsesResult): ToolCall[] {
  return (response.output ?? [])
    .filter((item) => item.type === 'function_call' && item.name)
    .map((item) => ({
      id: item.call_id ?? item.id ?? '',
      name: item.name ?? '',
      argumentsJson: item.arguments ?? '{}',
    }));
}

function extractOutputText(response: OpenAIResponsesResult): string {
  if (typeof response.output_text === 'string' && response.output_text.trim().length > 0) {
    return response.output_text;
  }
  const parts: string[] = [];
  for (const item of response.output ?? []) {
    for (const part of item.content ?? []) {
      if ((part.type === 'output_text' || part.type === undefined) && part.text) {
        parts.push(part.text);
      }
    }
  }
  return parts.join('\n');
}

function extractUsage(response: OpenAIResponsesResult): ModelUsage | undefined {
  const inputTokens = response.usage?.input_tokens;
  const outputTokens = response.usage?.output_tokens;
  if (
    typeof inputTokens !== 'number' ||
    !Number.isSafeInteger(inputTokens) ||
    inputTokens < 0 ||
    typeof outputTokens !== 'number' ||
    !Number.isSafeInteger(outputTokens) ||
    outputTokens < 0
  ) {
    return undefined;
  }
  return { inputTokens, outputTokens };
}

export function estimateOpenAIInputTokens(
  body: OpenAIResponsesCreateBody,
  tokenizerEncoding?: OpenAIInputTokenizerEncoding,
): number {
  const encodingName = resolveOpenAIInputTokenizerEncoding(body.model, tokenizerEncoding);
  const text = JSON.stringify(body);
  const tokenizer = getOpenAITokenizer(encodingName);
  const chunkedTokenCount = countSerializedRequestTokens(text, tokenizer);
  return chunkedTokenCount + PROVIDER_TOKEN_OVERHEAD;
}

function countSerializedRequestTokens(text: string, tokenizer: Tiktoken): number {
  let tokenCount = 0;
  let chunkCount = 0;

  for (let start = 0; start < text.length; chunkCount++) {
    let end = Math.min(start + TOKENIZER_CHUNK_CHARACTERS, text.length);
    if (
      end < text.length &&
      isHighSurrogate(text.charCodeAt(end - 1)) &&
      isLowSurrogate(text.charCodeAt(end))
    ) {
      end -= 1;
    }
    tokenCount += tokenizer.encode(text.slice(start, end), [], []).length;
    start = end;
  }

  return tokenCount + Math.max(0, chunkCount - 1) * TOKENIZER_CHUNK_BOUNDARY_RESERVE;
}

function isHighSurrogate(codeUnit: number): boolean {
  return codeUnit >= 0xd800 && codeUnit <= 0xdbff;
}

function isLowSurrogate(codeUnit: number): boolean {
  return codeUnit >= 0xdc00 && codeUnit <= 0xdfff;
}

function assertInputWithinLimit(
  body: OpenAIResponsesCreateBody,
  limit: number,
  tokenizerEncoding: OpenAIInputTokenizerEncoding,
): void {
  if (estimateOpenAIInputTokens(body, tokenizerEncoding) > limit) {
    throw new EngineError(
      'INPUT_TOO_LARGE',
      'Conversation exceeds the configured model input limit',
    );
  }
}

export function resolveOpenAIInputTokenizerEncoding(
  model: string,
  configuredEncoding?: OpenAIInputTokenizerEncoding,
): OpenAIInputTokenizerEncoding {
  const normalizedModel = model.trim().toLowerCase();
  const inferredEncoding = inferOpenAIInputTokenizerEncoding(normalizedModel);

  if (configuredEncoding && inferredEncoding && configuredEncoding !== inferredEncoding) {
    throw new EngineError(
      'PROVIDER_ERROR',
      'OPENAI_TOKENIZER_ENCODING does not match the configured model family',
    );
  }
  if (configuredEncoding) {
    return configuredEncoding;
  }
  if (inferredEncoding) {
    return inferredEncoding;
  }
  throw new EngineError(
    'PROVIDER_ERROR',
    'OPENAI_TOKENIZER_ENCODING must be set for models without a verified tokenizer mapping',
  );
}

function inferOpenAIInputTokenizerEncoding(
  model: string,
): OpenAIInputTokenizerEncoding | undefined {
  if (
    /^gpt-5(?:[.-]|$)/.test(model) ||
    /^gpt-4\.(?:1|5)(?:-|$)/.test(model) ||
    /^gpt-4o(?:-|$)/.test(model) ||
    /^o[134](?:-|$)/.test(model)
  ) {
    return 'o200k_base';
  }
  if (/^gpt-4(?:-|$)/.test(model) || /^gpt-3\.5(?:-turbo)?(?:-|$)/.test(model)) {
    return 'cl100k_base';
  }
  return undefined;
}

function getOpenAITokenizer(encodingName: OpenAIInputTokenizerEncoding): Tiktoken {
  const existing = tokenizerCache.get(encodingName);
  if (existing) {
    return existing;
  }
  const tokenizer = getEncoding(encodingName);
  tokenizerCache.set(encodingName, tokenizer);
  return tokenizer;
}

export function assertLiveModelConfigured(model: string | undefined): string {
  const trimmed = model?.trim() ?? '';
  if (trimmed.length === 0) {
    throw new EngineError('PROVIDER_ERROR', 'OPENAI_MODEL must be configured for live mode');
  }
  return trimmed;
}
