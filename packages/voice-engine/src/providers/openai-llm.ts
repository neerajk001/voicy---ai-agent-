import { EngineError } from '../errors.js';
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
}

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

  constructor(options: OpenAILanguageModelOptions) {
    this.client = options.client;
    this.model = options.model;
    this.defaultMaxOutputTokens = options.maxOutputTokens;
  }

  async start(request: ModelRequest, signal: AbortSignal): Promise<ModelStep> {
    const input = [
      ...request.history.map((turn) => ({ role: turn.role, content: turn.text })),
      { role: 'user' as const, content: request.userInput },
    ];
    const tools = request.tools.map(toOpenAITool);
    const maxOutputTokens = request.maxOutputTokens || this.defaultMaxOutputTokens;

    const response = await this.client.responses.create(
      {
        model: this.model,
        instructions: request.instructions,
        input,
        store: false,
        max_output_tokens: maxOutputTokens,
        parallel_tool_calls: false,
        tools,
      },
      { signal },
    );

    return {
      text: extractOutputText(response),
      calls: extractToolCalls(response),
      usage: extractUsage(response),
      continuation: {
        instructions: request.instructions,
        input,
        output: response.output ?? [],
        tools,
        maxOutputTokens,
      } satisfies OpenAIContinuation,
    };
  }

  async continue(step: ModelStep, results: ToolResult[], signal: AbortSignal): Promise<ModelStep> {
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

    const response = await this.client.responses.create(
      {
        model: this.model,
        instructions: continuation.instructions,
        input,
        store: false,
        max_output_tokens: continuation.maxOutputTokens,
        parallel_tool_calls: false,
        tools: continuation.tools,
      },
      { signal },
    );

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
  if (typeof inputTokens !== 'number' || typeof outputTokens !== 'number') {
    return undefined;
  }
  return { inputTokens, outputTokens };
}

export function assertLiveModelConfigured(model: string | undefined): string {
  const trimmed = model?.trim() ?? '';
  if (trimmed.length === 0) {
    throw new EngineError('PROVIDER_ERROR', 'OPENAI_MODEL must be configured for live mode');
  }
  return trimmed;
}
