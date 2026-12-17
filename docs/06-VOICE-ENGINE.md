# 06 — Voice engine and inference harness (LLD)

## Core contracts
```ts
export type AudioInput = { bytes: Uint8Array; mime: string; durationMs: number };
export type Transcription = { text: string; latencyMs: number };
export interface STTProvider {
  transcribe(input: AudioInput, signal: AbortSignal): Promise<Transcription>;
}
export type ToolCall = { id: string; name: string; argumentsJson: string };
export type ModelStep = { text: string; calls: ToolCall[]; usage?: { inputTokens: number; outputTokens: number }; continuation: unknown };
export interface LLMProvider {
  start(request: ModelRequest, signal: AbortSignal, onProviderCall?: () => void): Promise<ModelStep>;
  continue(step: ModelStep, results: ToolResult[], signal: AbortSignal, onProviderCall?: () => void): Promise<ModelStep>;
}
export interface ToolRegistry {
  definitions(ctx: ExecutionContext): ToolDefinition[];
  execute(call: ToolCall, ctx: ExecutionContext, signal: AbortSignal): Promise<ToolResult>;
}
```
The provider-attempt callback runs only after local request validation and immediately before an external call. This lets spend accounting release reservations for locally rejected requests.
`ModelRequest` contains trusted instructions, bounded history and enabled tool definitions, not credentials. `ExecutionContext` injected by API includes sessionId, agentId, turnId, immutable snapshot, mode, deadline and scoped service dependencies. Never take these values from LLM arguments. Continuation is opaque provider-specific in-memory state for current turn only. Browser `SpeechPlayer` separate interface `speak(text, voicePreference): Promise<void>; cancel(): void; listVoices(): Voice[]`. Browser voices may be remote; disclose that browser/device may process speech.

## Engine algorithm
1. API validates auth/input/consent, verifies audio signature and finite decoded duration before spend reservation, derives session, atomically reserves quota and creates PROCESSING Turn. Start deadline (35s max); compose request-disconnect AbortSignal with timeout. No database transaction across external requests.
2. If audio, STT transcribe bounded bytes; trim and reject silence/empty (422). Text fallback uses validated text. Treat all text as untrusted. Save minimal input as permitted.
3. Build instructions from fixed policy and immutable config; include verified business profile; clearly separate owner prompt as subordinate to platform rules. Include recent 8 successful turns or fewer to fit 6k input tokens estimated with the configured model-family tokenizer over the serialized request in bounded chunks, adding a boundary reserve and conservative provider-formatting reserve; cap instructions + tool schemas as well, drop oldest complete pairs, preserve current user input and exact canonical booking state. Compare this local estimate with provider-reported usage during approved staging smoke tests. Do not blindly concatenate prior user text into system instructions. Never include raw tool traces or unrelated tenant data.
4. Ask LLM for concise response and allowed function calls. Use `parallel_tool_calls:false` if model supports; reject/limit unexpected multiple calls. Process at most 3 total calls, 4 model requests/turn. Each call must be valid JSON, schema-validated, allowed, scoped, timed and audited. Return structured safe result, never execute arbitrary code. When limit exhausted, fail safely with no further calls, offer restart. Suppress speculative reply text accompanying tool calls; only final answer is spoken.
5. Verify no expired lease, revoked session, or deadline. Persist final turn and usage; return reply, offer DTO (if any), metrics. On failure mark terminal error, conservatively charge reservation if provider usage unknown. Release lease. If browser disconnects, propagate cancellation to STT/LLM/tool signals, ignore stale UI results, finalize safely, and never assume the provider stopped billing.
6. UI renders transcript then starts TTS; measure playback start locally. No recording while speaking in V1. Stop cancels speech and cleans microphone. No audio stored or returned to server for playback.

## OpenAI Responses integration
Use the official `openai` SDK; `OPENAI_MODEL` is required in live mode. The owner selects a supported cost-efficient model after checking the current catalog, account access, function calling, and pricing. Do not silently fall back to a more expensive model. The input preflight maps verified OpenAI model families to `o200k_base` or `cl100k_base`; custom model names require an owner-verified `OPENAI_TOKENIZER_ENCODING`. A known model family cannot override its mapped encoding. Compare the local estimate with provider usage before production. Set `store:false` and explicit `max_output_tokens`, `tools`, `instructions`; use low reasoning effort only if the selected model supports it. Use local context replay across turns. For tool loop preserve full required response.output items (including reasoning items/encrypted reasoning where model requires) in ephemeral input list, then append `{type:"function_call_output",call_id:...,output:JSON.stringify(result)}`. Resend instructions and tool definitions; do not rely on `previous_response_id` with store:false. Verify exact SDK types using official docs. Never log response raw reasoning or send it to frontend.

```ts
// Illustrative call shape; confirm SDK types/model capabilities at implementation.
const response = await openai.responses.create({
  model: config.openaiModel,
  instructions: trustedInstructions,
  input: inputItems,
  tools: approvedFunctionDefinitions,
  store: false,
  max_output_tokens: config.maxOutputTokens,
  parallel_tool_calls: false
}, { signal });
// Map response.output function_call items (call_id, name, arguments).
// Append response.output and matching function_call_output items before next call.
```
Function definitions use `type:"function"`, name, description, parameters (JSON schema), strict:true; all required keys and additionalProperties:false; server Zod validation independent. If current SDK/model requires other shape, use documented adapter and tests. Provider request timeout bounded by remaining deadline; SDK automatic retries disabled or explicitly bounded. At most one retry for safe read inference on known transient 429/5xx only if reserved budget and remaining deadline permit; baseline no auto retry. No fallback by default. Capture actual token usage where present; conservative estimate otherwise. Use hashed safety identifier when supported; never transmit email.

## STT integration
Groq SDK or OpenAI-compatible official endpoint with separate key. `whisper-large-v3-turbo` default, configurable. Pass file name matching actual MIME, not guessed extension. Accept only supported types; verify container magic bytes match the declared MIME and reject parse errors or unknown/non-finite duration before provider call. Convert only if necessary using safe bounded ffmpeg process, no user-controlled shell. Return text only. Groq free limits are shared and can change; check account and 429 headers. Optional OpenAI STT is deferred until model/cost explicitly configured, no automatic paid fallback. Mock adapter maps fixture bytes or test-only deterministic transcript; never label mock as real transcription.

## Browser behavior
States IDLE → REQUESTING_MIC → RECORDING → PROCESSING → SPEAKING → IDLE; ERROR can recover to IDLE; ENDED is terminal. `getUserMedia` needs HTTPS/localhost. Use MediaRecorder.isTypeSupported; stop on 30s cap, build Blob on final dataavailable/stop; clean tracks and timers on unmount/end; handle permission denial, unavailable mic, autoplay/TTS error and voiceschanged event. Text input available regardless of audio support. Abort in-flight turn fetches on end/unmount and use a generation counter to ignore stale results after end/restart. A turn retry reuses ID and same bytes until terminal response; dispose audio afterward. Don't stream fake waveform; derive analyser from mic when listening or label decorative animation. No full duplex or background mic.

## Errors and instrumentation
Typed errors map to API codes (05). Metrics: STT wall time, total LLM wall time incl. steps, tool wall time, total backend elapsed, usage, number of calls, error classification. Capture requestId, turnId, stage, duration only in logs; content stays in scoped DB. Browser time-to-audible approximated with SpeechSynthesis onstart minus stop-recording timestamp; label approximation. Log or display aggregate only; not guaranteed provider latency. If model output empty, fail with safe user-facing retry, not invented response. `store:false` limits response storage but does not guarantee zero provider retention; see 09.
