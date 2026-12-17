import { createHash } from 'node:crypto';

import {
  agentConfigSchema,
  type OfferDto,
  type SessionDetail,
  type SessionListQuery,
  type SessionStatus,
  type SessionSummary,
  type TurnSubmissionResult,
  type TurnSummary,
} from '@voice/contracts';
import { runTurn, type LLMProvider, type STTProvider, type TurnInput } from '@voice/engine';

import type { AgentsRepository } from '../../adapters/repositories/agents.js';
import type { BookingsRepository, OfferRecord } from '../../adapters/repositories/bookings.js';
import type {
  SessionDetailRecord,
  SessionState,
  SessionsRepository,
  SessionSummaryRecord,
  TurnRecord,
} from '../../adapters/repositories/sessions.js';
import {
  decodeSessionCursor,
  encodeSessionCursor,
} from '../../adapters/repositories/prisma-sessions.js';
import { HttpError, invalidInput, notFound } from '../../errors.js';
import { mapErrorToHttp } from '../../http-errors.js';

import { buildSessionInstructions } from './session-instructions.js';
import { ConcurrencyLimiter } from './concurrency.js';
import type { SpendAccounting, SpendReservation } from './spend-accounting.js';
import { BookingTools } from '../tools/booking-tools.js';

export type SessionTurnInput =
  { kind: 'text'; text: string } | { kind: 'audio'; bytes: Uint8Array; mime: string };

export interface SessionsServiceOptions {
  sessions: SessionsRepository;
  agents: AgentsRepository;
  bookings: BookingsRepository;
  stt: STTProvider;
  llm: LLMProvider;
  maxTurnsPerSession: number;
  turnLeaseMs: number;
  turnDeadlineMs: number;
  maxHistoryTurns: number;
  maxModelOutputTokens: number;
  privateOwnerTurnsPerDay: number;
  offerTtlSeconds?: number;
  maxConcurrentTurns?: number;
  spendAccounting?: SpendAccounting;
  now?: () => Date;
}

export class SessionsService {
  private readonly sessions: SessionsRepository;
  private readonly agents: AgentsRepository;
  private readonly bookings: BookingsRepository;
  private readonly stt: STTProvider;
  private readonly llm: LLMProvider;
  private readonly maxTurnsPerSession: number;
  private readonly turnLeaseMs: number;
  private readonly turnDeadlineMs: number;
  private readonly maxHistoryTurns: number;
  private readonly maxModelOutputTokens: number;
  private readonly privateOwnerTurnsPerDay: number;
  private readonly offerTtlSeconds: number;
  private readonly limiter: ConcurrencyLimiter;
  private readonly spendAccounting?: SpendAccounting;
  private readonly now: () => Date;

  constructor(options: SessionsServiceOptions) {
    this.sessions = options.sessions;
    this.agents = options.agents;
    this.bookings = options.bookings;
    this.stt = options.stt;
    this.llm = options.llm;
    this.maxTurnsPerSession = options.maxTurnsPerSession;
    this.turnLeaseMs = options.turnLeaseMs;
    this.turnDeadlineMs = options.turnDeadlineMs;
    this.maxHistoryTurns = options.maxHistoryTurns;
    this.maxModelOutputTokens = options.maxModelOutputTokens;
    this.privateOwnerTurnsPerDay = options.privateOwnerTurnsPerDay;
    this.offerTtlSeconds = options.offerTtlSeconds ?? 120;
    this.limiter = new ConcurrencyLimiter(options.maxConcurrentTurns ?? 4);
    this.spendAccounting = options.spendAccounting;
    this.now = options.now ?? (() => new Date());
  }

  async submitTurn(
    ownerId: string,
    sessionId: string,
    clientTurnId: string,
    input: SessionTurnInput,
    signal?: AbortSignal,
  ): Promise<TurnSubmissionResult> {
    const now = this.now();
    return this.submitWith(
      { ownerId },
      ownerId,
      'private',
      sessionId,
      clientTurnId,
      input,
      [
        {
          scopeKey: `private-owner:${ownerId}`,
          windowKind: 'day',
          windowStart: utcStartOfDay(now),
          limit: this.privateOwnerTurnsPerDay,
        },
      ],
      now,
      undefined,
      signal,
    );
  }

  assertSpendConfigured(mode: 'private' | 'public'): void {
    this.spendAccounting?.assertConfigured(mode);
  }

  async submitPublicTurn(
    sessionId: string,
    publicTokenHash: string,
    ownerId: string,
    reservations: Array<{ scopeKey: string; windowKind: string; windowStart: Date; limit: number }>,
    clientTurnId: string,
    input: SessionTurnInput,
    onProviderCall?: (provider: 'stt' | 'llm') => void,
    signal?: AbortSignal,
  ): Promise<TurnSubmissionResult> {
    return this.submitWith(
      { publicTokenHash },
      ownerId,
      'public',
      sessionId,
      clientTurnId,
      input,
      reservations,
      this.now(),
      onProviderCall,
      signal,
    );
  }

  private async submitWith(
    access: { ownerId: string } | { publicTokenHash: string },
    spendOwnerId: string,
    spendMode: 'private' | 'public',
    sessionId: string,
    clientTurnId: string,
    input: SessionTurnInput,
    reservations: Array<{ scopeKey: string; windowKind: string; windowStart: Date; limit: number }>,
    now: Date,
    onProviderCall?: (provider: 'stt' | 'llm') => void,
    signal?: AbortSignal,
  ): Promise<TurnSubmissionResult> {
    if (signal?.aborted) {
      throw new HttpError(499, 'REQUEST_CANCELLED', 'The request was cancelled');
    }
    const inputHash = hashInput(input);
    const spendReservation =
      (await this.spendAccounting?.reserve(spendOwnerId, spendMode, now)) ?? null;
    let providerAttempted = false;
    const providerCallback = (provider: 'stt' | 'llm') => {
      providerAttempted = true;
      onProviderCall?.(provider);
    };
    try {
      const begin = await this.sessions.beginTurn({
        ...access,
        sessionId,
        clientTurnId,
        inputHash,
        inputKind: input.kind === 'audio' ? 'AUDIO' : 'TEXT',
        inputText: input.kind === 'text' ? input.text : null,
        now,
        leaseUntil: new Date(now.getTime() + this.turnLeaseMs),
        maxTurns: this.maxTurnsPerSession,
        reservations,
      });

      switch (begin.kind) {
        case 'not_found':
          throw notFound('Session not found');
        case 'not_active':
        case 'expired':
          throw new HttpError(410, 'SESSION_EXPIRED', 'This session has ended');
        case 'in_progress':
          throw new HttpError(409, 'TURN_IN_PROGRESS', 'Another turn is in progress');
        case 'conflict':
          throw new HttpError(
            409,
            'CONFLICT',
            'clientTurnId was already used with different input',
          );
        case 'quota_exceeded':
        case 'turn_limit':
          throw new HttpError(429, 'QUOTA_EXCEEDED', 'Turn quota reached for this session');
        case 'cached': {
          if (spendReservation) {
            await this.spendAccounting!.release(spendReservation, this.now());
          }
          return await this.cachedResult(begin.turn, now);
        }
        case 'started': {
          const result = await this.runStartedTurn(
            begin.turn,
            {
              agentId: begin.session.agentId,
              mode: begin.session.mode,
              expiresAt: begin.session.expiresAt,
            },
            begin.session.configSnapshot,
            input,
            now,
            providerCallback,
            spendReservation,
            signal,
          );
          if (spendReservation) {
            const actualMicros = this.spendAccounting!.actualCostMicros(
              input,
              result.usage,
              spendReservation,
            );
            await this.spendAccounting!.settle(spendReservation, actualMicros, this.now());
          }
          return result;
        }
      }
    } catch (error) {
      if (spendReservation) {
        if (providerAttempted) {
          await this.spendAccounting!.settle(
            spendReservation,
            spendReservation.reservedMicros,
            this.now(),
          );
        } else {
          await this.spendAccounting!.release(spendReservation, this.now());
        }
      }
      throw error;
    }
  }

  async listSessions(
    ownerId: string,
    agentId: string,
    query: SessionListQuery,
  ): Promise<{ items: SessionSummary[]; nextCursor: string | null }> {
    const owned = await this.agents.findOwned(ownerId, agentId);
    if (!owned) {
      throw notFound('Agent not found');
    }

    const cursor = query.cursor ? this.parseCursor(query.cursor) : null;
    const page = await this.sessions.listSessions(ownerId, agentId, {
      cursor,
      limit: query.limit,
      mode: query.mode,
      status: query.status,
    });
    const now = this.now();
    return {
      items: page.items.map((item) => toSummary(item, now)),
      nextCursor: page.nextCursor ? encodeSessionCursor(page.nextCursor) : null,
    };
  }

  async getSessionDetail(ownerId: string, sessionId: string): Promise<SessionDetail> {
    const record = await this.sessions.getSessionDetail(ownerId, sessionId);
    if (!record) {
      throw notFound('Session not found');
    }
    return toDetail(record, this.now());
  }

  async endSession(ownerId: string, sessionId: string): Promise<void> {
    const result = await this.sessions.endSession(ownerId, sessionId, this.now());
    if (result === 'missing') {
      throw notFound('Session not found');
    }
  }

  async deleteSession(ownerId: string, sessionId: string): Promise<void> {
    const deleted = await this.sessions.deleteSession(ownerId, sessionId);
    if (!deleted) {
      throw notFound('Session not found');
    }
  }

  private async cachedResult(turn: TurnRecord, now: Date): Promise<TurnSubmissionResult> {
    if (turn.status !== 'SUCCEEDED') {
      throw errorForCode(turn.errorCode);
    }
    const state = await this.sessions.getSessionState(turn.sessionId);
    const offer = await this.bookings.getTurnOffer(turn.id, now);
    const turnCount = await this.sessions.countTurns(turn.sessionId);
    return {
      turnId: turn.id,
      clientTurnId: turn.clientTurnId,
      transcription: turn.inputText ?? '',
      reply: turn.replyText ?? '',
      offer: offer ? offerToDto(offer, state?.mode === 'PRIVATE') : null,
      metrics: metricsOf(turn),
      cached: true,
      sessionStatus: effectiveStatus(state, now) ?? 'EXPIRED',
      remainingTurns: Math.max(0, this.maxTurnsPerSession - turnCount),
    };
  }

  private async runStartedTurn(
    turn: TurnRecord,
    session: { agentId: string; mode: 'PRIVATE' | 'PUBLIC'; expiresAt: Date },
    snapshot: unknown,
    input: SessionTurnInput,
    startedNow: Date,
    onProviderCall?: (provider: 'stt' | 'llm') => void,
    spendReservation?: SpendReservation | null,
    signal?: AbortSignal,
  ): Promise<TurnSubmissionResult> {
    const config = agentConfigSchema.parse(snapshot);
    const instructions = buildSessionInstructions(config, startedNow);
    const recentTurns = await this.sessions.getRecentSuccessfulTurns(
      turn.sessionId,
      Math.max(0, Math.floor(this.maxHistoryTurns / 2)),
    );
    const history = recentTurns.flatMap((recent) => [
      { role: 'user' as const, text: recent.inputText },
      { role: 'assistant' as const, text: recent.replyText },
    ]);
    const tools = new BookingTools({
      bookings: this.bookings,
      config,
      agentId: session.agentId,
      sessionId: turn.sessionId,
      turnId: turn.id,
      mode: session.mode,
      sessionExpiresAt: session.expiresAt,
      offerTtlSeconds: this.offerTtlSeconds,
      now: this.now,
    });

    const release = this.limiter.tryAcquire();
    if (!release) {
      await tools.declineLatestOffer();
      await this.sessions.finalizeTurnFailed(
        turn.id,
        { inputText: failedInputText(input), errorCode: 'CONCURRENCY_LIMIT' },
        this.now(),
      );
      throw new HttpError(
        429,
        'CONCURRENCY_LIMIT',
        'The assistant is busy; please retry in a moment',
      );
    }

    let result;
    let providerAttempted = false;
    try {
      result = await runTurn(
        {
          stt: this.stt,
          llm: this.llm,
          instructions,
          maxHistoryTurns: this.maxHistoryTurns,
          maxOutputTokens: this.maxModelOutputTokens,
          onProviderCall: (provider) => {
            providerAttempted = true;
            onProviderCall?.(provider);
          },
          tools: {
            definitions: tools.definitions,
            execute: (call, signal) => tools.execute(call, signal),
          },
        },
        {
          input: toEngineInput(input),
          history,
          deadlineMs: this.turnDeadlineMs,
        },
        signal,
      );
    } catch (error) {
      await tools.declineLatestOffer();
      const mapped = mapErrorToHttp(error);
      await this.sessions.finalizeTurnFailed(
        turn.id,
        {
          inputText: failedInputText(input),
          errorCode: mapped.code,
          estimatedCostMicros:
            providerAttempted && spendReservation ? BigInt(spendReservation.reservedMicros) : null,
        },
        this.now(),
      );
      throw new HttpError(mapped.status, mapped.code, mapped.message);
    } finally {
      release();
    }

    const finishedAt = this.now();
    const state = await this.sessions.getSessionState(turn.sessionId);
    if (!state || effectiveStatus(state, finishedAt) !== 'ACTIVE') {
      await tools.declineLatestOffer();
      await this.sessions.finalizeTurnFailed(
        turn.id,
        {
          inputText: result.transcription,
          errorCode: 'SESSION_EXPIRED',
          estimatedCostMicros: spendReservation
            ? BigInt(this.spendAccounting!.actualCostMicros(input, result.usage, spendReservation))
            : null,
        },
        finishedAt,
      );
      throw new HttpError(410, 'SESSION_EXPIRED', 'This session has ended');
    }

    const finalized = await this.sessions.finalizeTurnSucceeded(
      turn.id,
      {
        inputText: result.transcription,
        replyText: result.reply,
        sttMs: result.metrics.sttMs,
        llmMs: result.metrics.llmMs,
        toolMs: result.metrics.toolMs,
        backendMs: result.metrics.backendMs,
        inputTokens: result.usage?.inputTokens ?? null,
        outputTokens: result.usage?.outputTokens ?? null,
        estimatedCostMicros: spendReservation
          ? BigInt(this.spendAccounting!.actualCostMicros(input, result.usage, spendReservation))
          : null,
      },
      finishedAt,
    );
    if (!finalized) {
      await tools.declineLatestOffer();
      throw new HttpError(504, 'TURN_TIMEOUT', 'The turn lease expired before completion');
    }

    const offer = tools.getLatestOffer();
    const turnCount = await this.sessions.countTurns(turn.sessionId);
    return {
      turnId: turn.id,
      clientTurnId: turn.clientTurnId,
      transcription: result.transcription,
      reply: result.reply,
      offer: offer ? offerToDto(offer, session.mode === 'PRIVATE') : null,
      metrics: result.metrics,
      usage: result.usage,
      cached: false,
      sessionStatus: 'ACTIVE',
      remainingTurns: Math.max(0, this.maxTurnsPerSession - turnCount),
    };
  }

  private parseCursor(raw: string) {
    try {
      return decodeSessionCursor(raw);
    } catch {
      throw invalidInput('Invalid cursor');
    }
  }
}

export function effectiveStatus(
  state: Pick<SessionState, 'status' | 'expiresAt'> | null,
  now: Date,
): SessionStatus | null {
  if (!state) {
    return null;
  }
  if (state.status === 'ACTIVE' && state.expiresAt.getTime() <= now.getTime()) {
    return 'EXPIRED';
  }
  return state.status;
}

export function utcStartOfDay(now: Date): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 0, 0, 0, 0));
}

export function hashInput(input: SessionTurnInput): string {
  const hash = createHash('sha256');
  if (input.kind === 'text') {
    hash.update('text\u0000').update(input.text, 'utf8');
  } else {
    hash.update('audio\u0000').update(input.mime, 'utf8').update('\u0000').update(input.bytes);
  }
  return hash.digest('hex');
}

function toEngineInput(input: SessionTurnInput): TurnInput {
  if (input.kind === 'text') {
    return { kind: 'text', text: input.text };
  }
  return { kind: 'audio', audio: { bytes: input.bytes, mime: input.mime, durationMs: 0 } };
}

function failedInputText(input: SessionTurnInput): string | null {
  return input.kind === 'text' ? input.text : null;
}

function metricsOf(turn: TurnRecord) {
  return {
    sttMs: turn.sttMs ?? 0,
    llmMs: turn.llmMs ?? 0,
    toolMs: turn.toolMs ?? 0,
    backendMs: turn.backendMs ?? 0,
  };
}

function offerToDto(offer: OfferRecord, sandbox: boolean): OfferDto {
  return {
    id: offer.id,
    startsAt: offer.startsAt.toISOString(),
    endsAt: offer.endsAt.toISOString(),
    customerName: offer.customerName,
    expiresAt: offer.expiresAt.toISOString(),
    sandbox,
  };
}

function errorForCode(code: string | null): HttpError {
  switch (code) {
    case 'NO_SPEECH':
      return new HttpError(422, 'NO_SPEECH', 'No speech detected');
    case 'TURN_TIMEOUT':
      return new HttpError(504, 'TURN_TIMEOUT', 'The turn timed out');
    case 'REQUEST_CANCELLED':
      return new HttpError(499, 'REQUEST_CANCELLED', 'The request was cancelled');
    case 'INVALID_INPUT':
      return new HttpError(400, 'INVALID_INPUT', 'Invalid input');
    case 'INPUT_TOO_LARGE':
      return new HttpError(
        413,
        'INPUT_TOO_LARGE',
        'Conversation exceeds the configured model input limit',
      );
    case 'UNSUPPORTED_AUDIO':
      return new HttpError(415, 'UNSUPPORTED_AUDIO', 'Unsupported audio type');
    case 'INVALID_AUDIO':
      return new HttpError(422, 'INVALID_AUDIO', 'Audio could not be verified');
    case 'SESSION_EXPIRED':
      return new HttpError(410, 'SESSION_EXPIRED', 'This session has ended');
    case 'QUOTA_EXCEEDED':
      return new HttpError(429, 'QUOTA_EXCEEDED', 'Turn quota reached');
    case 'CONCURRENCY_LIMIT':
      return new HttpError(429, 'CONCURRENCY_LIMIT', 'The assistant is busy');
    default:
      return new HttpError(502, 'PROVIDER_ERROR', 'The assistant is unavailable');
  }
}

function toSummary(record: SessionSummaryRecord, now: Date): SessionSummary {
  return {
    id: record.id,
    mode: record.mode,
    status: effectiveStatus(
      { status: record.status, expiresAt: record.expiresAt },
      now,
    ) as SessionStatus,
    createdAt: record.createdAt.toISOString(),
    endedAt: record.endedAt ? record.endedAt.toISOString() : null,
    expiresAt: record.expiresAt.toISOString(),
    turnCount: record.turnCount,
  };
}

function toDetail(record: SessionDetailRecord, now: Date): SessionDetail {
  return {
    ...toSummary(record, now),
    agentId: record.agentId,
    configRevision: record.configRevision,
    noticeVersion: record.noticeVersion,
    turns: record.turns.map(toTurnSummary),
  };
}

function toTurnSummary(turn: TurnRecord): TurnSummary {
  return {
    id: turn.id,
    clientTurnId: turn.clientTurnId,
    inputKind: turn.inputKind,
    transcription: turn.inputText,
    reply: turn.replyText,
    status: turn.status,
    errorCode: turn.errorCode,
    startedAt: turn.startedAt.toISOString(),
    finishedAt: turn.finishedAt ? turn.finishedAt.toISOString() : null,
    metrics: metricsOf(turn),
  };
}
