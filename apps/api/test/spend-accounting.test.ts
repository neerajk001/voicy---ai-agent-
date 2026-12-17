import { describe, expect, it, vi } from 'vitest';

import { SpendAccounting } from '../src/modules/sessions/spend-accounting.js';

const now = new Date('2026-12-17T12:00:00.000Z');

function accounting(overrides: Record<string, unknown> = {}) {
  const usage = {
    reserveSpendReservation: vi.fn().mockResolvedValue(true),
    releaseSpendReservation: vi.fn().mockResolvedValue(undefined),
    settleSpendReservation: vi.fn().mockResolvedValue(undefined),
    recoverStaleSpendReservations: vi.fn().mockResolvedValue(0),
  };
  const service = new SpendAccounting({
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
    reservationStaleMs: 300_000,
    ...overrides,
  });
  return { service, usage };
}

describe('SpendAccounting', () => {
  it('reserves platform and private owner daily and monthly ceilings atomically', async () => {
    const { service, usage } = accounting();

    const reservation = await service.reserve('owner-1', 'private', now);

    expect(reservation?.reservedMicros).toBe(34_400);
    expect(usage.recoverStaleSpendReservations).toHaveBeenCalledWith({
      olderThan: new Date('2026-12-17T11:55:00.000Z'),
      now,
    });
    expect(usage.reserveSpendReservation).toHaveBeenCalledWith(
      expect.objectContaining({
        reservedMicros: 34_400,
        now,
        scopes: expect.arrayContaining([
          expect.objectContaining({ scopeKey: 'spend-daily', limit: 1_000_000 }),
          expect.objectContaining({ scopeKey: 'spend-monthly', limit: 10_000_000 }),
          expect.objectContaining({
            scopeKey: 'spend-private-owner-daily:owner-1',
            limit: 100_000,
          }),
          expect.objectContaining({
            scopeKey: 'spend-private-owner-monthly:owner-1',
            limit: 1_000_000,
          }),
        ]),
      }),
    );
  });

  it('uses an isolated owner scope for public spend', async () => {
    const { service, usage } = accounting();

    await service.reserve('owner-2', 'public', now);

    expect(usage.reserveSpendReservation).toHaveBeenCalledWith(
      expect.objectContaining({
        scopes: expect.arrayContaining([
          expect.objectContaining({ scopeKey: 'spend-owner-daily:owner-2', limit: 200_000 }),
          expect.objectContaining({
            scopeKey: 'spend-owner-monthly:owner-2',
            limit: 2_000_000,
          }),
        ]),
      }),
    );
  });

  it('rejects unconfigured live budgets before reaching the repository', async () => {
    const { service, usage } = accounting({ privateOwnerDailyBudgetUsdMicros: 0 });

    await expect(service.reserve('owner-1', 'private', now)).rejects.toMatchObject({
      code: 'QUOTA_EXCEEDED',
    });
    expect(usage.recoverStaleSpendReservations).not.toHaveBeenCalled();
    expect(usage.reserveSpendReservation).not.toHaveBeenCalled();
  });

  it('settles measured text cost and charges the configured audio ceiling conservatively', () => {
    const { service } = accounting();
    const reservation = { id: 'reservation-1', reservedMicros: 34_400 };

    expect(
      service.actualCostMicros(
        { kind: 'text', text: 'hello' },
        { inputTokens: 500, outputTokens: 40 },
        reservation,
      ),
    ).toBe(540);
    expect(
      service.actualCostMicros(
        { kind: 'audio', bytes: new Uint8Array(), mime: 'audio/webm' },
        { inputTokens: 500, outputTokens: 40 },
        reservation,
      ),
    ).toBe(30_540);
    expect(service.actualCostMicros({ kind: 'text', text: 'hello' }, undefined, reservation)).toBe(
      34_400,
    );
  });

  it('delegates release and settlement using the durable reservation identity', async () => {
    const { service, usage } = accounting();
    const reservation = { id: 'reservation-2', reservedMicros: 34_400 };

    await service.release(reservation, now);
    await service.settle(reservation, 2_000, now);

    expect(usage.releaseSpendReservation).toHaveBeenCalledWith({ id: 'reservation-2', now });
    expect(usage.settleSpendReservation).toHaveBeenCalledWith({
      id: 'reservation-2',
      actualMicros: 2_000,
      now,
    });
  });
});
