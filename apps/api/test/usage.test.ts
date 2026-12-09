import { describe, expect, it } from 'vitest';

import { PrismaUsageRepository } from '../src/adapters/repositories/usage.js';

describe('PrismaUsageRepository multi-scope spend reservations', () => {
  it('rolls back earlier scopes when a later budget is exhausted', async () => {
    let calls = 0;
    let rolledBack = false;
    const transaction = {
      $queryRaw: async () => {
        calls += 1;
        return calls === 1 ? [{ reservedMicros: 100n }] : [];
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
      repository.reserveMicrosAcrossScopes({
        reservations: [
          {
            scopeKey: 'spend-monthly',
            windowKind: 'month',
            windowStart: new Date('2026-12-01T00:00:00.000Z'),
            limit: 1_000,
          },
          {
            scopeKey: 'spend-daily',
            windowKind: 'day',
            windowStart: new Date('2026-12-09T00:00:00.000Z'),
            limit: 100,
          },
        ],
        micros: 100,
        now: new Date('2026-12-09T12:00:00.000Z'),
      }),
    ).resolves.toBe(false);

    expect(calls).toBe(2);
    expect(rolledBack).toBe(true);
  });

  it('commits only after every configured scope accepts the reservation', async () => {
    let calls = 0;
    let committed = false;
    const queries: string[] = [];
    const transaction = {
      $queryRaw: async (strings: TemplateStringsArray) => {
        calls += 1;
        queries.push(strings.join(' '));
        return [{ reservedMicros: 100n }];
      },
    };
    const prisma = {
      $transaction: async <T>(work: (tx: typeof transaction) => Promise<T>) => {
        const result = await work(transaction);
        committed = true;
        return result;
      },
    } as never;
    const repository = new PrismaUsageRepository(prisma);

    await expect(
      repository.reserveMicrosAcrossScopes({
        reservations: [
          {
            scopeKey: 'spend-daily',
            windowKind: 'day',
            windowStart: new Date('2026-12-09T00:00:00.000Z'),
            limit: 1_000,
          },
          {
            scopeKey: 'spend-monthly',
            windowKind: 'month',
            windowStart: new Date('2026-12-01T00:00:00.000Z'),
            limit: 2_000,
          },
        ],
        micros: 100,
        now: new Date('2026-12-09T12:00:00.000Z'),
      }),
    ).resolves.toBe(true);

    expect(calls).toBe(2);
    expect(committed).toBe(true);
    expect(queries).toHaveLength(2);
    expect(
      queries.every(
        (query) =>
          query.includes('"UsageBucket"."reservedMicros" + "UsageBucket"."actualMicros" +') &&
          query.includes('"UsageBucket"."actualMicros"'),
      ),
    ).toBe(true);
  });

  it('releases or reconciles every scope inside one transaction', async () => {
    let transactions = 0;
    const updates: string[] = [];
    const transaction = {
      $executeRaw: async (strings: TemplateStringsArray) => {
        updates.push(strings.join(' '));
        return 1;
      },
    };
    const prisma = {
      $transaction: async <T>(work: (tx: typeof transaction) => Promise<T>) => {
        transactions += 1;
        return work(transaction);
      },
    } as never;
    const repository = new PrismaUsageRepository(prisma);
    const reservations = [
      {
        scopeKey: 'spend-monthly',
        windowKind: 'month',
        windowStart: new Date('2026-12-01T00:00:00.000Z'),
      },
      {
        scopeKey: 'spend-daily',
        windowKind: 'day',
        windowStart: new Date('2026-12-09T00:00:00.000Z'),
      },
    ];

    await repository.releaseMicrosAcrossScopes({
      reservations,
      micros: 100,
      now: new Date('2026-12-09T12:00:00.000Z'),
    });
    await repository.reconcileMicrosAcrossScopes({
      reservations,
      reservedMicros: 100,
      actualMicros: 75,
      now: new Date('2026-12-09T12:00:00.000Z'),
    });

    expect(transactions).toBe(2);
    expect(updates).toHaveLength(4);
    expect(updates.filter((sql) => sql.includes('GREATEST(0, "reservedMicros" -'))).toHaveLength(4);
    expect(updates.filter((sql) => sql.includes('"actualMicros" = "actualMicros" +'))).toHaveLength(
      2,
    );
  });
});
