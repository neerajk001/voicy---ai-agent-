import { describe, expect, it, vi } from 'vitest';

import { PrismaUsageRepository } from '../src/adapters/repositories/usage.js';

describe('PrismaUsageRepository durable spend accounting', () => {
  it('returns private and public actual and reserved spend in owner summaries', async () => {
    const prisma = {
      turn: {
        aggregate: vi.fn().mockResolvedValue({
          _count: { _all: 2 },
          _sum: { inputTokens: 50, outputTokens: 20, estimatedCostMicros: 70n },
        }),
        groupBy: vi.fn().mockResolvedValue([
          { status: 'SUCCEEDED', _count: { _all: 1 } },
          { status: 'FAILED', _count: { _all: 1 } },
        ]),
      },
      usageBucket: {
        findMany: vi.fn(async ({ where }: { where: { scopeKey: unknown } }) => {
          const scopeKey = where.scopeKey as { in?: string[] } | string;
          if (typeof scopeKey === 'object' && scopeKey.in?.[0]?.startsWith('spend-')) {
            return [
              { scopeKey: 'spend-owner-daily:owner-1', reservedMicros: 10n, actualMicros: 20n },
              { scopeKey: 'spend-owner-monthly:owner-1', reservedMicros: 30n, actualMicros: 40n },
              {
                scopeKey: 'spend-private-owner-daily:owner-1',
                reservedMicros: 50n,
                actualMicros: 60n,
              },
              {
                scopeKey: 'spend-private-owner-monthly:owner-1',
                reservedMicros: 70n,
                actualMicros: 80n,
              },
            ];
          }
          return [
            { scopeKey: 'private-owner:owner-1', turns: 3 },
            { scopeKey: 'public-owner:owner-1', turns: 4 },
          ];
        }),
      },
    } as never;
    const repository = new PrismaUsageRepository(prisma, {
      privateOwnerTurnsPerDay: 10,
      publicOwnerTurnsPerDay: 20,
      privateOwnerDailyBudgetUsdMicros: 100,
      privateOwnerMonthlyBudgetUsdMicros: 1_000,
      publicOwnerDailyBudgetUsdMicros: 200,
      publicOwnerMonthlyBudgetUsdMicros: 2_000,
    });

    const summary = await repository.ownerSummary(
      'owner-1',
      new Date('2026-12-01T00:00:00.000Z'),
      new Date('2027-01-01T00:00:00.000Z'),
    );

    expect(summary.publicActualMicros).toBe('20');
    expect(summary.privateActualMicros).toBe('60');
    expect(summary.publicDailySpend.reservedMicros).toBe('10');
    expect(summary.privateDailySpend.actualMicros).toBe('60');
    expect(summary.privateMonthlySpend.remainingMicros).toBe('850');
  });

  it('settles a durable reservation once even when the caller retries', async () => {
    let pending = true;
    let bucketUpdates = 0;
    let statusUpdates = 0;
    const transaction = {
      $queryRaw: async (strings: TemplateStringsArray) => {
        const sql = strings.join(' ');
        if (sql.includes('FROM "SpendReservationScope"')) {
          return [
            {
              scopeKey: 'spend-daily',
              windowKind: 'day',
              windowStart: new Date('2026-12-09T00:00:00.000Z'),
            },
            {
              scopeKey: 'spend-monthly',
              windowKind: 'month',
              windowStart: new Date('2026-12-01T00:00:00.000Z'),
            },
          ];
        }
        return pending ? [{ reservedMicros: 100n }] : [];
      },
      $executeRaw: async (strings: TemplateStringsArray) => {
        const sql = strings.join(' ');
        if (sql.includes('UPDATE "UsageBucket"')) {
          bucketUpdates += 1;
        } else if (sql.includes('UPDATE "SpendReservation"')) {
          statusUpdates += 1;
          pending = false;
        }
        return 1;
      },
    };
    const prisma = {
      $transaction: async <T>(work: (tx: typeof transaction) => Promise<T>) => work(transaction),
    } as never;
    const repository = new PrismaUsageRepository(prisma);

    await repository.settleSpendReservation({
      id: '11111111-1111-4111-8111-111111111111',
      actualMicros: 75,
      now: new Date('2026-12-09T12:00:00.000Z'),
    });
    await repository.settleSpendReservation({
      id: '11111111-1111-4111-8111-111111111111',
      actualMicros: 75,
      now: new Date('2026-12-09T12:00:01.000Z'),
    });

    expect(bucketUpdates).toBe(2);
    expect(statusUpdates).toBe(1);
  });

  it('conservatively settles abandoned reservations at their reserved ceiling', async () => {
    let bucketUpdate = '';
    let reservationUpdate = '';
    const transaction = {
      $queryRaw: async (strings: TemplateStringsArray) => {
        const sql = strings.join(' ');
        if (sql.includes('FROM "SpendReservation"')) {
          return [{ id: '11111111-1111-4111-8111-111111111111', reservedMicros: 100n }];
        }
        if (sql.includes('FROM "SpendReservationScope"')) {
          return [
            {
              scopeKey: 'spend-daily',
              windowKind: 'day',
              windowStart: new Date('2026-12-09T00:00:00.000Z'),
            },
          ];
        }
        return [];
      },
      $executeRaw: async (strings: TemplateStringsArray) => {
        const sql = strings.join(' ');
        if (sql.includes('UPDATE "UsageBucket"')) bucketUpdate = sql;
        if (sql.includes('UPDATE "SpendReservation"')) reservationUpdate = sql;
        return 1;
      },
    };
    const prisma = {
      $transaction: async <T>(work: (tx: typeof transaction) => Promise<T>) => work(transaction),
    } as never;
    const repository = new PrismaUsageRepository(prisma);

    await expect(
      repository.recoverStaleSpendReservations({
        olderThan: new Date('2026-12-09T11:55:00.000Z'),
        now: new Date('2026-12-09T12:00:00.000Z'),
      }),
    ).resolves.toBe(1);

    expect(bucketUpdate).toContain('"actualMicros" = "actualMicros" +');
    expect(reservationUpdate).toContain("'SETTLED'");
  });

  it('rolls back the reservation record and all earlier scopes when a later scope denies', async () => {
    let bucketScopes = 0;
    let rolledBack = false;
    const inserted: string[] = [];
    const transaction = {
      $executeRaw: async (strings: TemplateStringsArray) => {
        inserted.push(strings.join(' '));
        return 1;
      },
      $queryRaw: async () => {
        bucketScopes += 1;
        return bucketScopes === 1 ? [{ reservedMicros: 70n }] : [];
      },
    };
    const prisma = {
      $transaction: async <T>(work: (tx: typeof transaction) => Promise<T>) => {
        try {
          return await work(transaction);
        } catch (error) {
          rolledBack = true;
          throw error;
        }
      },
    } as never;
    const repository = new PrismaUsageRepository(prisma);

    await expect(
      repository.reserveSpendReservation({
        id: '11111111-1111-4111-8111-111111111111',
        reservedMicros: 70,
        scopes: [
          {
            scopeKey: 'spend-monthly',
            windowKind: 'month',
            windowStart: new Date('2026-12-01T00:00:00.000Z'),
            limit: 100,
          },
          {
            scopeKey: 'spend-daily',
            windowKind: 'day',
            windowStart: new Date('2026-12-17T00:00:00.000Z'),
            limit: 100,
          },
        ],
        now: new Date('2026-12-17T12:00:00.000Z'),
      }),
    ).resolves.toBe(false);

    expect(bucketScopes).toBe(2);
    expect(rolledBack).toBe(true);
    expect(inserted.some((sql) => sql.includes('INSERT INTO "SpendReservation"'))).toBe(true);
    expect(inserted.some((sql) => sql.includes('INSERT INTO "SpendReservationScope"'))).toBe(true);
  });
});
