import { buildHistory } from './context.js';
import { EngineError, isEngineError } from './errors.js';
import { DEFAULT_MAX_LLM_CALLS_PER_TURN } from './types.js';
import type {
  ModelRequest,
  ModelStep,
  OrchestratorDeps,
  ProviderMode,
  ToolResult,
  TurnMode,
  TurnRequest,
  TurnResult,
} from './types.js';

const MAX_TEXT_LENGTH = 1000;

export async function runTurn(
  deps: OrchestratorDeps,
  request: TurnRequest,
  externalSignal?: AbortSignal,
): Promise<TurnResult> {
  const startedAt = performance.now();
  const timeoutSignal = AbortSignal.timeout(request.deadlineMs);
  const signal = externalSignal ? AbortSignal.any([externalSignal, timeoutSignal]) : timeoutSignal;

  throwIfRequestCancelled(externalSignal);

  const transcription = await transcribeInput(deps, request, signal, timeoutSignal, externalSignal);
  throwIfRequestCancelled(externalSignal);
  const sttMs = Math.round(performance.now() - startedAt);

  const history = buildHistory(request.history, deps.maxHistoryTurns);
  const modelRequest: ModelRequest = {
    instructions: deps.instructions,
    history,
    userInput: transcription.text,
    maxOutputTokens: deps.maxOutputTokens,
    tools: deps.tools?.definitions ?? [],
  };

  const maxToolCalls = deps.maxToolCalls ?? 3;
  const maxLlmCalls = deps.maxLlmCalls ?? DEFAULT_MAX_LLM_CALLS_PER_TURN;

  let llmMs = 0;
  let toolMs = 0;
  let llmCalls = 0;
  let toolCalls = 0;
  let inputTokens = 0;
  let outputTokens = 0;
  let hasUsage = false;

  const recordUsage = (step: ModelStep) => {
    if (!step.usage) {
      return;
    }
    inputTokens += step.usage.inputTokens;
    outputTokens += step.usage.outputTokens;
    hasUsage = true;
  };

  const callModel = async (operation: (onProviderCall: () => void) => Promise<ModelStep>) => {
    const started = performance.now();
    try {
      return await operation(() => deps.onProviderCall?.('llm'));
    } catch (error) {
      throw toTurnError(error, timeoutSignal, externalSignal);
    } finally {
      llmMs += performance.now() - started;
    }
  };

  let step = await callModel((onProviderCall) =>
    deps.llm.start(modelRequest, signal, onProviderCall),
  );
  recordUsage(step);
  llmCalls += 1;

  while (step.calls.length > 0) {
    if (!deps.tools) {
      throw new EngineError('PROVIDER_ERROR', 'The model requested an unavailable tool');
    }
    if (toolCalls + step.calls.length > maxToolCalls) {
      throw new EngineError('PROVIDER_ERROR', 'Tool call limit exceeded');
    }
    if (llmCalls >= maxLlmCalls) {
      throw new EngineError('PROVIDER_ERROR', 'Model call limit exceeded');
    }

    const results: ToolResult[] = [];
    const toolStarted = performance.now();
    for (const call of step.calls) {
      try {
        const result = await deps.tools.execute(call, signal);
        throwIfRequestCancelled(externalSignal);
        results.push({ callId: call.id, name: call.name, result });
      } catch (error) {
        throw toTurnError(error, timeoutSignal, externalSignal);
      }
    }
    toolMs += performance.now() - toolStarted;
    toolCalls += step.calls.length;

    const currentStep = step;
    step = await callModel((onProviderCall) =>
      deps.llm.continue(currentStep, results, signal, onProviderCall),
    );
    recordUsage(step);
    llmCalls += 1;
  }

  const reply = step.text.trim();
  if (reply.length === 0) {
    throw new EngineError('EMPTY_REPLY', 'The model returned an empty reply');
  }
  throwIfRequestCancelled(externalSignal);

  return {
    transcription: transcription.text,
    reply,
    inputKind: request.input.kind,
    mode: combineModes(deps.stt.mode, deps.llm.mode),
    metrics: {
      sttMs: request.input.kind === 'audio' ? sttMs : 0,
      llmMs: Math.round(llmMs),
      toolMs: Math.round(toolMs),
      backendMs: Math.round(performance.now() - startedAt),
    },
    usage: hasUsage ? { inputTokens, outputTokens } : undefined,
  };
}

async function transcribeInput(
  deps: OrchestratorDeps,
  request: TurnRequest,
  signal: AbortSignal,
  timeoutSignal: AbortSignal,
  externalSignal?: AbortSignal,
) {
  if (request.input.kind === 'text') {
    const text = request.input.text.trim();
    if (text.length === 0 || text.length > MAX_TEXT_LENGTH) {
      throw new EngineError('INVALID_INPUT', `Text must be 1-${MAX_TEXT_LENGTH} characters`);
    }
    return { text, latencyMs: 0 };
  }

  const audio = request.input.audio;
  if (audio.bytes.length === 0 || audio.mime.trim().length === 0) {
    throw new EngineError('INVALID_INPUT', 'Audio input is empty');
  }

  try {
    deps.onProviderCall?.('stt');
    const transcription = await deps.stt.transcribe(audio, signal);
    const text = transcription.text.trim();
    if (text.length === 0) {
      throw new EngineError('NO_SPEECH', 'No speech detected in the audio');
    }
    return { text, latencyMs: transcription.latencyMs };
  } catch (error) {
    throw toTurnError(error, timeoutSignal, externalSignal);
  }
}

function toTurnError(
  error: unknown,
  timeoutSignal: AbortSignal,
  externalSignal: AbortSignal | undefined,
): EngineError {
  if (externalSignal?.aborted) {
    return new EngineError('REQUEST_CANCELLED', 'The request was cancelled', { cause: error });
  }
  if (isEngineError(error)) {
    return error;
  }
  if (timeoutSignal.aborted && (!externalSignal || !externalSignal.aborted)) {
    return new EngineError('TURN_TIMEOUT', 'The turn exceeded its deadline', { cause: error });
  }
  if (isAbortError(error)) {
    return new EngineError('TURN_TIMEOUT', 'The turn was aborted', { cause: error });
  }
  return new EngineError('PROVIDER_ERROR', 'A provider call failed', { cause: error });
}

function throwIfRequestCancelled(signal?: AbortSignal): void {
  if (signal?.aborted) {
    throw new EngineError('REQUEST_CANCELLED', 'The request was cancelled');
  }
}

function isAbortError(error: unknown): boolean {
  return error instanceof Error && error.name === 'AbortError';
}

function combineModes(stt: ProviderMode, llm: ProviderMode): TurnMode {
  if (stt === llm) {
    return stt;
  }
  return 'mixed';
}
