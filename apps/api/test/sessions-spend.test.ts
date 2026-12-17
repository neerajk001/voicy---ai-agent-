import { describe, expect, it, vi } from 'vitest';
import type { LLMProvider, ModelRequest, ModelStep, ToolResult } from '@voice/engine';
import { MockSpeechToTextProvider } from '@voice/engine';

import type { SessionsRepository, TurnRecord } from '../src/adapters/repositories/sessions.js';
import { SessionsService } from '../src/modules/sessions/sessions-service.js';
import { SpendAccounting } from '../src/modules/sessions/spend-accounting.js';

const now = new Date('2026-12-17T12:00:00.000Z');
const configSnapshot = {
  schemaVersion: 1,
  businessName: 'Example Studio',
  systemPrompt: 'Be helpful.',
  timezone: 'UTC',
  language: 'en',
  voicePreference: null,
  openingInfo: '',
  contactInfo: '',
  faqs: [],
  bookingEnabled: false,
};

function turnRecord(status: 'PROCESSING' | 'SUCCEEDED' = 'PROCESSING'): TurnRecord {
  return {
    id: 'turn-1',
    sessionId: 'session-1',
    clientTurnId: '11111111-1111-4111-8111-111111111111',
    inputHash: 'a'.repeat(64),
    inputKind: 'TEXT',
    inputText: 'hello',
    replyText: status === 'SUCCEEDED' ? 'Hello there.' : null,
    status,
    errorCode: null,
    startedAt: now,
    finishedAt: status === 'SUCCEEDED' ? now : null,
    leaseUntil: new Date(now.getTime() + 45_000),
    sttMs: 0,
    llmMs: status === 'SUCCEEDED' ? 1 : null,
    toolMs: 0,
    backendMs: status === 'SUCCEEDED' ? 1 : null,
    inputTokens: status === 'SUCCEEDED' ? 500 : null,
    outputTokens: status === 'SUCCEEDED' ? 40 : null,
    estimatedCostMicros: status === 'SUCCEEDED' ? 540n : null,
  };
}

function setup(
  options: { beginKind?: 'started' | 'cached'; providerFailure?: boolean; allowed?: boolean } = {},
) {
  const reserveSpendReservation = vi.fn().mockResolvedValue(options.allowed ?? true);
  const recoverStaleSpendReservations = vi.fn().mockResolvedValue(0);
  const settleSpendReservation = vi.fn().mockResolvedValue(undefined);
  const releaseSpendReservation = vi.fn().mockResolvedValue(undefined);
  const usage = {
    reserveSpendReservation,
    recoverStaleSpendReservations,
    settleSpendReservation,
    releaseSpendReservation,
  };
  const spendAccounting = new SpendAccounting({
    usage: usage as never,
    aiMode: 'live',
    maxModelInputTokens: 1_000,
    maxModelOutputTokens: 100,
    maxAudioSeconds: 30,
    llmInputUsdMicrosPerMillion: 1_000_000,
    llmOutputUsdMicrosPerMillion: 1_000_000,
    sttUsdMicrosPerMinute: 60_000,
    dailyBudgetUsdMicros: 1_000_000,
    monthlyBudgetUsdMicros: 10_000_000,
    privateOwnerDailyBudgetUsdMicros: 100_000,
    privateOwnerMonthlyBudgetUsdMicros: 1_000_000,
    publicOwnerDailyBudgetUsdMicros: 200_000,
    publicOwnerMonthlyBudgetUsdMicros: 2_000_000,
  });
  const finalizeTurnSucceeded = vi.fn().mockResolvedValue(true);
  const finalizeTurnFailed = vi.fn().mockResolvedValue(true);
  const beginTurn = vi.fn().mockResolvedValue(
    options.beginKind === 'cached'
      ? { kind: 'cached', turn: turnRecord('SUCCEEDED') }
      : {
          kind: 'started',
          turn: turnRecord(),
          session: {
            id: 'session-1',
            agentId: 'agent-1',
            mode: 'PRIVATE',
            status: 'ACTIVE',
            configSnapshot,
            configRevision: 1,
            consentAt: now,
            noticeVersion: 'v1',
            expiresAt: new Date(now.getTime() + 300_000),
            endedAt: null,
            createdAt: now,
          },
        },
  );
  const sessionRepository = {
    beginTurn,
    finalizeTurnSucceeded,
    finalizeTurnFailed,
    getRecentSuccessfulTurns: vi.fn().mockResolvedValue([]),
    getSessionState: vi.fn().mockResolvedValue({
      status: 'ACTIVE',
      expiresAt: new Date(now.getTime() + 300_000),
      mode: 'PRIVATE',
    }),
    countTurns: vi.fn().mockResolvedValue(1),
  };
  const start = vi.fn(
    async (
      _request: ModelRequest,
      _signal: AbortSignal,
      onProviderCall?: () => void,
    ): Promise<ModelStep> => {
      onProviderCall?.();
      if (options.providerFailure) throw new Error('provider timeout');
      return {
        text: 'Hello there.',
        calls: [],
        usage: { inputTokens: 500, outputTokens: 40 },
        continuation: null,
      };
    },
  );
  const llm: LLMProvider = {
    mode: 'live',
    start,
    continue: async (_step: ModelStep, _results: ToolResult[], _signal: AbortSignal) => {
      throw new Error('unexpected continuation');
    },
  };
  const service = new SessionsService({
    sessions: sessionRepository as unknown as SessionsRepository,
    agents: {} as never,
    bookings: { getTurnOffer: vi.fn().mockResolvedValue(null) } as never,
    stt: new MockSpeechToTextProvider(),
    llm,
    maxTurnsPerSession: 20,
    turnLeaseMs: 45_000,
    turnDeadlineMs: 5_000,
    maxHistoryTurns: 8,
    maxModelOutputTokens: 100,
    privateOwnerTurnsPerDay: 100,
    spendAccounting,
    now: () => now,
  });
  return {
    service,
    usage,
    start,
    beginTurn,
    finalizeTurnSucceeded,
    finalizeTurnFailed,
  };
}

describe('SessionsService spend accounting', () => {
  it('denies a private turn before creating a turn or calling a provider when budget is exhausted', async () => {
    const { service, beginTurn, start } = setup({ allowed: false });

    await expect(
      service.submitTurn('owner-1', 'session-1', '11111111-1111-4111-8111-111111111111', {
        kind: 'text',
        text: 'hello',
      }),
    ).rejects.toMatchObject({ code: 'QUOTA_EXCEEDED' });

    expect(beginTurn).not.toHaveBeenCalled();
    expect(start).not.toHaveBeenCalled();
  });

  it('reserves before provider work, settles measured cost, and persists cost on the turn', async () => {
    const { service, usage, start, finalizeTurnSucceeded } = setup();

    const result = await service.submitTurn(
      'owner-1',
      'session-1',
      '11111111-1111-4111-8111-111111111111',
      { kind: 'text', text: 'hello' },
    );

    expect(usage.reserveSpendReservation.mock.invocationCallOrder[0]).toBeLessThan(
      start.mock.invocationCallOrder[0] ?? Number.MAX_SAFE_INTEGER,
    );
    expect(usage.settleSpendReservation).toHaveBeenCalledWith(
      expect.objectContaining({ actualMicros: 540 }),
    );
    expect(finalizeTurnSucceeded).toHaveBeenCalledWith(
      'turn-1',
      expect.objectContaining({ estimatedCostMicros: 540n }),
      now,
    );
    expect(result.usage).toEqual({ inputTokens: 500, outputTokens: 40 });
  });

  it('releases an extra reservation for a cached retry without calling a provider', async () => {
    const { service, usage, start } = setup({ beginKind: 'cached' });

    const result = await service.submitTurn(
      'owner-1',
      'session-1',
      '11111111-1111-4111-8111-111111111111',
      { kind: 'text', text: 'hello' },
    );

    expect(result.cached).toBe(true);
    expect(start).not.toHaveBeenCalled();
    expect(usage.releaseSpendReservation).toHaveBeenCalledTimes(1);
    expect(usage.settleSpendReservation).not.toHaveBeenCalled();
  });

  it('charges the full reservation ceiling after a provider failure', async () => {
    const { service, usage, finalizeTurnFailed } = setup({ providerFailure: true });

    await expect(
      service.submitTurn('owner-1', 'session-1', '11111111-1111-4111-8111-111111111111', {
        kind: 'text',
        text: 'hello',
      }),
    ).rejects.toThrow('The assistant is unavailable');

    expect(usage.settleSpendReservation).toHaveBeenCalledWith(
      expect.objectContaining({ actualMicros: 34_400 }),
    );
    expect(usage.releaseSpendReservation).not.toHaveBeenCalled();
    expect(finalizeTurnFailed).toHaveBeenCalledWith(
      'turn-1',
      expect.objectContaining({ estimatedCostMicros: 34_400n }),
      now,
    );
  });
});
