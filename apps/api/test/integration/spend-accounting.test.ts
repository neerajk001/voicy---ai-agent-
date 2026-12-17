import { randomUUID } from 'node:crypto';

import { PrismaClient } from '@voice/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { PrismaUsageRepository } from '../../src/adapters/repositories/usage.js';

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;

describe.skipIf(!TEST_DATABASE_URL)('spend reservation database integration', () => {
  let prisma: PrismaClient;
  let repository: PrismaUsageRepository;

  beforeAll(() => {
    prisma = new PrismaClient({ datasourceUrl: TEST_DATABASE_URL });
    repository = new PrismaUsageRepository(prisma);
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('allows only one concurrent reservation across every shared budget scope', async () => {
    const nonce = randomUUID();
    const ids = [randomUUID(), randomUUID()];
    const dayScope = `test-spend:${nonce}:day`;
    const monthScope = `test-spend:${nonce}:month`;
    const now = new Date('2026-12-17T12:00:00.000Z');
    const scopes = [
      {
        scopeKey: dayScope,
        windowKind: 'day',
        windowStart: new Date('2026-12-17T00:00:00.000Z'),
        limit: 100,
      },
      {
        scopeKey: monthScope,
        windowKind: 'month',
        windowStart: new Date('2026-12-01T00:00:00.000Z'),
        limit: 100,
      },
    ];

    try {
      const results = await Promise.all(
        ids.map((id) =>
          repository.reserveSpendReservation({ id, reservedMicros: 70, scopes, now }),
        ),
      );

      expect(results.filter(Boolean)).toHaveLength(1);
      const acceptedId = ids[results.findIndex(Boolean)]!;
      await repository.settleSpendReservation({ id: acceptedId, actualMicros: 70, now });
      const bucket = await prisma.usageBucket.findUnique({
        where: {
          scopeKey_windowKind_windowStart: {
            scopeKey: dayScope,
            windowKind: 'day',
            windowStart: scopes[0]!.windowStart,
          },
        },
      });
      expect(bucket?.reservedMicros).toBe(0n);
      expect(bucket?.actualMicros).toBe(70n);
    } finally {
      for (const id of ids) {
        await prisma.$executeRaw`DELETE FROM "SpendReservation" WHERE "id" = ${id}::uuid`;
      }
      await prisma.$executeRaw`
        DELETE FROM "UsageBucket"
        WHERE "scopeKey" = ${dayScope} OR "scopeKey" = ${monthScope}`;
    }
  });
});
