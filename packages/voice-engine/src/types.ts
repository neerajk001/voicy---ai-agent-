export type ProviderMode = 'mock' | 'live';

export const DEFAULT_MAX_LLM_CALLS_PER_TURN = 4;

export interface AudioInput {
  bytes: Uint8Array;
  mime: string;
  durationMs: number;
}

export interface Transcription {
  text: string;
  latencyMs: number;
}

export interface STTProvider {
  readonly mode: ProviderMode;
  transcribe(input: AudioInput, signal: AbortSignal): Promise<Transcription>;
}

export interface ChatTurn {
  role: 'user' | 'assistant';
  text: string;
}

export interface ToolCall {
  id: string;
  name: string;
  argumentsJson: string;
}

export interface ModelUsage {
  inputTokens: number;
  outputTokens: number;
}

export interface ModelStep {
  text: string;
  calls: ToolCall[];
  usage?: ModelUsage;
  continuation: unknown;
}

export interface ToolDefinition {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}

export interface ToolResult {
  callId: string;
  name: string;
  result: unknown;
}

export interface ModelRequest {
  instructions: string;
  history: ChatTurn[];
  userInput: string;
  maxOutputTokens: number;
  tools: ToolDefinition[];
}

export interface LLMProvider {
  readonly mode: ProviderMode;
  start(
    request: ModelRequest,
    signal: AbortSignal,
    onProviderCall?: () => void,
  ): Promise<ModelStep>;
  continue(
    step: ModelStep,
    results: ToolResult[],
    signal: AbortSignal,
    onProviderCall?: () => void,
  ): Promise<ModelStep>;
}

export type TurnInput = { kind: 'text'; text: string } | { kind: 'audio'; audio: AudioInput };

export interface TurnMetrics {
  sttMs: number;
  llmMs: number;
  toolMs: number;
  backendMs: number;
}

export type TurnMode = 'mock' | 'live' | 'mixed';

export interface TurnResult {
  transcription: string;
  reply: string;
  inputKind: 'text' | 'audio';
  mode: TurnMode;
  metrics: TurnMetrics;
  usage?: ModelUsage;
}

export interface ToolExecutor {
  definitions: ToolDefinition[];
  execute(call: ToolCall, signal: AbortSignal): Promise<unknown>;
}

export interface OrchestratorDeps {
  stt: STTProvider;
  llm: LLMProvider;
  instructions: string;
  maxHistoryTurns: number;
  maxOutputTokens: number;
  tools?: ToolExecutor;
  maxToolCalls?: number;
  maxLlmCalls?: number;
  onProviderCall?: (provider: 'stt' | 'llm') => void;
}

export interface TurnRequest {
  input: TurnInput;
  history?: ChatTurn[];
  deadlineMs: number;
}
