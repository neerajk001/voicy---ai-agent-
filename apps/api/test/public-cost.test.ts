import { describe, expect, it, vi } from 'vitest';

import { DEFAULT_MAX_LLM_CALLS_PER_TURN } from '@voice/engine';

import { PublicService } from '../src/modules/public/public-service.js';

describe('public live spend accounting', () => {
  it('reserves the engine call ceiling and records actual cost above the estimate', async () => {
    const reserveMicrosAcrossScopes = vi.fn().mockResolvedValue(true);
    const reconcileMicrosAcrossScopes = vi.fn().mockResolvedValue(undefined);
    const releaseMicrosAcrossScopes = vi.fn().mockResolvedValue(undefined);
    const submitPublicTurn = vi.fn().mockResolvedValue({
      cached: false,
      usage: { inputTokens: 6_000, outputTokens: 1_000 },
    });
    const service = new PublicService({
      agents: {} as never,
      sessions: {} as never,
      usage: {
        reserveMicrosAcrossScopes,
        reconcileMicrosAcrossScopes,
        releaseMicrosAcrossScopes,
      } as never,
      sessionsService: { submitPublicTurn } as never,
      bookingsService: {} as never,
      publicEnabled: true,
      hmacSecret: 'unit-test-secret-that-is-long-enough',
      sessionTtlSeconds: 900,
      maxTurnsPerSession: 10,
      ipStartsPer10Min: 5,
      ipTurnsPerDay: 100,
      agentTurnsPerDay: 100,
      ownerTurnsPerDay: 100,
      bookingConfirmsPerDay: 10,
      appointmentActionsPer10Min: 10,
      globalTurnsPerDay: 1_000,
      aiMode: 'live',
      dailyBudgetUsdMicros: 1_000_000,
      monthlyBudgetUsdMicros: 10_000_000,
      maxModelInputTokens: 1_000,
      maxModelOutputTokens: 100,
      llmInputUsdMicrosPerMillion: 1_000_000,
      llmOutputUsdMicrosPerMillion: 1_000_000,
      now: () => new Date('2026-12-09T12:00:00.000Z'),
    });
    const session = {
      id: 'session-1',
      tokenHash: 'token-hash',
      agentId: 'agent-1',
      ownerId: 'owner-1',
    } as never;

    expect(service.perTurnReservationMicros()).toBe(DEFAULT_MAX_LLM_CALLS_PER_TURN * (1_000 + 100));

    await service.submitTurn(session, '192.0.2.1', 'turn-1', { kind: 'text', text: 'hello' });

    expect(reserveMicrosAcrossScopes).toHaveBeenCalledWith(
      expect.objectContaining({ micros: DEFAULT_MAX_LLM_CALLS_PER_TURN * (1_000 + 100) }),
    );
    expect(reconcileMicrosAcrossScopes).toHaveBeenCalledWith(
      expect.objectContaining({
        reservedMicros: DEFAULT_MAX_LLM_CALLS_PER_TURN * (1_000 + 100),
        actualMicros: 7_000,
      }),
    );
    expect(releaseMicrosAcrossScopes).not.toHaveBeenCalled();
  });

  it('settles an attempted provider failure conservatively instead of releasing spend', async () => {
    const reserveMicrosAcrossScopes = vi.fn().mockResolvedValue(true);
    const reconcileMicrosAcrossScopes = vi.fn().mockResolvedValue(undefined);
    const releaseMicrosAcrossScopes = vi.fn().mockResolvedValue(undefined);
    const submitPublicTurn = vi.fn(async (...args: unknown[]) => {
      const onProviderCall = args[5] as (provider: 'stt' | 'llm') => void;
      onProviderCall('llm');
      throw new Error('provider response was lost');
    });
    const service = new PublicService({
      agents: {} as never,
      sessions: {} as never,
      usage: {
        reserveMicrosAcrossScopes,
        reconcileMicrosAcrossScopes,
        releaseMicrosAcrossScopes,
      } as never,
      sessionsService: { submitPublicTurn } as never,
      bookingsService: {} as never,
      publicEnabled: true,
      hmacSecret: 'unit-test-secret-that-is-long-enough',
      sessionTtlSeconds: 900,
      maxTurnsPerSession: 10,
      ipStartsPer10Min: 5,
      ipTurnsPerDay: 100,
      agentTurnsPerDay: 100,
      ownerTurnsPerDay: 100,
      bookingConfirmsPerDay: 10,
      appointmentActionsPer10Min: 10,
      globalTurnsPerDay: 1_000,
      aiMode: 'live',
      dailyBudgetUsdMicros: 1_000_000,
      monthlyBudgetUsdMicros: 10_000_000,
      maxModelInputTokens: 1_000,
      maxModelOutputTokens: 100,
      llmInputUsdMicrosPerMillion: 1_000_000,
      llmOutputUsdMicrosPerMillion: 1_000_000,
      now: () => new Date('2026-12-09T12:00:00.000Z'),
    });

    await expect(
      service.submitTurn(
        {
          id: 'session-1',
          tokenHash: 'token-hash',
          agentId: 'agent-1',
          ownerId: 'owner-1',
        } as never,
        '192.0.2.1',
        'turn-2',
        { kind: 'text', text: 'hello' },
      ),
    ).rejects.toThrow('provider response was lost');

    expect(reconcileMicrosAcrossScopes).toHaveBeenCalledWith(
      expect.objectContaining({
        actualMicros: DEFAULT_MAX_LLM_CALLS_PER_TURN * (1_000 + 100),
      }),
    );
    expect(releaseMicrosAcrossScopes).not.toHaveBeenCalled();
  });
});
