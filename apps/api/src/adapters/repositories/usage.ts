import type { PrismaClient } from '@voice/db';
import type { UsageSummary } from '@voice/contracts';

export interface UsageRepositoryOptions {
  privateOwnerTurnsPerDay?: number;
  publicOwnerTurnsPerDay?: number;
  publicOwnerDailyBudgetUsdMicros?: number;
  publicOwnerMonthlyBudgetUsdMicros?: number;
  privateOwnerDailyBudgetUsdMicros?: number;
  privateOwnerMonthlyBudgetUsdMicros?: number;
}

export interface UsageRepository {
  ownerSummary(ownerId: string, from: Date, to: Date): Promise<UsageSummary>;
  reserve(input: {
    scopeKey: string;
    windowKind: string;
    windowStart: Date;
    limit: number;
    now: Date;
  }): Promise<boolean>;
  reserveSpendReservation(input: {
    id: string;
    reservedMicros: number;
    scopes: Array<{
      scopeKey: string;
      windowKind: string;
      windowStart: Date;
      limit: number;
    }>;
    now: Date;
  }): Promise<boolean>;
  releaseSpendReservation(input: { id: string; now: Date }): Promise<void>;
  settleSpendReservation(input: { id: string; actualMicros: number; now: Date }): Promise<void>;
  recoverStaleSpendReservations(input: { olderThan: Date; now: Date }): Promise<number>;
}

export class PrismaUsageRepository implements UsageRepository {
  private readonly privateOwnerTurnsPerDay: number;
  private readonly publicOwnerTurnsPerDay: number;
  private readonly publicOwnerDailyBudgetUsdMicros: bigint;
  private readonly publicOwnerMonthlyBudgetUsdMicros: bigint;
  private readonly privateOwnerDailyBudgetUsdMicros: bigint;
  private readonly privateOwnerMonthlyBudgetUsdMicros: bigint;

  constructor(
    private readonly prisma: PrismaClient,
    options: UsageRepositoryOptions = {},
  ) {
    this.privateOwnerTurnsPerDay = options.privateOwnerTurnsPerDay ?? 100;
    this.publicOwnerTurnsPerDay = options.publicOwnerTurnsPerDay ?? 500;
    this.publicOwnerDailyBudgetUsdMicros = BigInt(options.publicOwnerDailyBudgetUsdMicros ?? 0);
    this.publicOwnerMonthlyBudgetUsdMicros = BigInt(options.publicOwnerMonthlyBudgetUsdMicros ?? 0);
    this.privateOwnerDailyBudgetUsdMicros = BigInt(options.privateOwnerDailyBudgetUsdMicros ?? 0);
    this.privateOwnerMonthlyBudgetUsdMicros = BigInt(
      options.privateOwnerMonthlyBudgetUsdMicros ?? 0,
    );
  }

  async ownerSummary(ownerId: string, from: Date, to: Date): Promise<UsageSummary> {
    const where = {
      session: { agent: { ownerId } },
      startedAt: { gte: from, lt: to },
    };
    const now = new Date();
    const today = utcStartOfDay(now);
    const month = utcStartOfMonth(now);
    const [aggregate, statuses, spendBuckets, turnBuckets] = await Promise.all([
      this.prisma.turn.aggregate({
        where,
        _count: { _all: true },
        _sum: { inputTokens: true, outputTokens: true, estimatedCostMicros: true },
      }),
      this.prisma.turn.groupBy({
        by: ['status'],
        where,
        _count: { _all: true },
      }),
      this.prisma.usageBucket.findMany({
        where: {
          scopeKey: {
            in: [
              `spend-owner-daily:${ownerId}`,
              `spend-owner-monthly:${ownerId}`,
              `spend-private-owner-daily:${ownerId}`,
              `spend-private-owner-monthly:${ownerId}`,
            ],
          },
          windowStart: { in: [today, month] },
        },
        select: { scopeKey: true, reservedMicros: true, actualMicros: true },
      }),
      this.prisma.usageBucket.findMany({
        where: {
          scopeKey: { in: [`private-owner:${ownerId}`, `public-owner:${ownerId}`] },
          windowKind: 'day',
          windowStart: today,
        },
        select: { scopeKey: true, turns: true },
      }),
    ]);
    const successfulTurns =
      statuses.find((entry) => entry.status === 'SUCCEEDED')?._count._all ?? 0;
    const failedTurns = statuses
      .filter((entry) => entry.status === 'FAILED')
      .reduce((total, entry) => total + entry._count._all, 0);
    const publicDailySpend = spendBuckets.find(
      (entry) => entry.scopeKey === `spend-owner-daily:${ownerId}`,
    );
    const publicMonthlySpend = spendBuckets.find(
      (entry) => entry.scopeKey === `spend-owner-monthly:${ownerId}`,
    );
    const privateDailySpend = spendBuckets.find(
      (entry) => entry.scopeKey === `spend-private-owner-daily:${ownerId}`,
    );
    const privateMonthlySpend = spendBuckets.find(
      (entry) => entry.scopeKey === `spend-private-owner-monthly:${ownerId}`,
    );
    const privateUsed =
      turnBuckets.find((entry) => entry.scopeKey === `private-owner:${ownerId}`)?.turns ?? 0;
    const publicUsed =
      turnBuckets.find((entry) => entry.scopeKey === `public-owner:${ownerId}`)?.turns ?? 0;
    return {
      from: from.toISOString(),
      to: to.toISOString(),
      totalTurns: aggregate._count._all,
      successfulTurns,
      failedTurns,
      inputTokens: aggregate._sum.inputTokens ?? 0,
      outputTokens: aggregate._sum.outputTokens ?? 0,
      estimatedCostMicros: (aggregate._sum.estimatedCostMicros ?? 0n).toString(),
      publicReservedMicros: (publicDailySpend?.reservedMicros ?? 0n).toString(),
      publicActualMicros: (publicDailySpend?.actualMicros ?? 0n).toString(),
      privateReservedMicros: (privateDailySpend?.reservedMicros ?? 0n).toString(),
      privateActualMicros: (privateDailySpend?.actualMicros ?? 0n).toString(),
      publicDailySpend: spendSummary(publicDailySpend, this.publicOwnerDailyBudgetUsdMicros),
      publicMonthlySpend: spendSummary(publicMonthlySpend, this.publicOwnerMonthlyBudgetUsdMicros),
      privateDailySpend: spendSummary(privateDailySpend, this.privateOwnerDailyBudgetUsdMicros),
      privateMonthlySpend: spendSummary(
        privateMonthlySpend,
        this.privateOwnerMonthlyBudgetUsdMicros,
      ),
      privateDailyTurns: usageLimit(privateUsed, this.privateOwnerTurnsPerDay),
      publicDailyTurns: usageLimit(publicUsed, this.publicOwnerTurnsPerDay),
    };
  }

  async reserve(input: {
    scopeKey: string;
    windowKind: string;
    windowStart: Date;
    limit: number;
    now: Date;
  }): Promise<boolean> {
    const rows = await this.prisma.$queryRaw<Array<{ turns: number }>>`
      INSERT INTO "UsageBucket"
        ("id", "scopeKey", "windowStart", "windowKind", "turns", "reservedMicros", "actualMicros", "createdAt")
      VALUES
        (gen_random_uuid(), ${input.scopeKey}, ${input.windowStart}, ${input.windowKind}, 1, 0, 0, ${input.now})
      ON CONFLICT ("scopeKey", "windowKind", "windowStart")
      DO UPDATE SET "turns" = "UsageBucket"."turns" + 1
      WHERE "UsageBucket"."turns" < ${input.limit}
      RETURNING "turns"`;
    return rows.length > 0;
  }

  async reserveSpendReservation(input: {
    id: string;
    reservedMicros: number;
    scopes: Array<{
      scopeKey: string;
      windowKind: string;
      windowStart: Date;
      limit: number;
    }>;
    now: Date;
  }): Promise<boolean> {
    const micros = BigInt(Math.max(0, Math.trunc(input.reservedMicros)));
    const scopes = sortScopes(input.scopes);
    try {
      await this.prisma.$transaction(
        async (tx) => {
          await tx.$executeRaw`
            INSERT INTO "SpendReservation" ("id", "reservedMicros", "status", "createdAt")
            VALUES (${input.id}::uuid, ${micros}, 'PENDING', ${input.now})`;
          for (const scope of scopes) {
            await tx.$executeRaw`
              INSERT INTO "SpendReservationScope" ("reservationId", "scopeKey", "windowKind", "windowStart")
              VALUES (${input.id}::uuid, ${scope.scopeKey}, ${scope.windowKind}, ${scope.windowStart})`;
            const limit = BigInt(Math.max(0, Math.trunc(scope.limit)));
            const rows = await tx.$queryRaw<Array<{ reservedMicros: bigint }>>`
              INSERT INTO "UsageBucket"
                ("id", "scopeKey", "windowStart", "windowKind", "turns", "reservedMicros", "actualMicros", "createdAt")
              SELECT gen_random_uuid(), ${scope.scopeKey}, ${scope.windowStart}, ${scope.windowKind}, 0, ${micros}, 0, ${input.now}
              WHERE ${micros} <= ${limit}
              ON CONFLICT ("scopeKey", "windowKind", "windowStart")
              DO UPDATE SET "reservedMicros" = "UsageBucket"."reservedMicros" + ${micros}
              WHERE "UsageBucket"."reservedMicros" + "UsageBucket"."actualMicros" + ${micros} <= ${limit}
              RETURNING "reservedMicros"`;
            if (rows.length === 0) {
              throw new SpendReservationDenied();
            }
          }
        },
        { maxWait: 15_000, timeout: 20_000 },
      );
      return true;
    } catch (error) {
      if (error instanceof SpendReservationDenied) {
        return false;
      }
      throw error;
    }
  }

  async releaseSpendReservation(input: { id: string; now: Date }): Promise<void> {
    await this.finishSpendReservation(input.id, 0n, input.now, false);
  }

  async settleSpendReservation(input: {
    id: string;
    actualMicros: number;
    now: Date;
  }): Promise<void> {
    await this.finishSpendReservation(
      input.id,
      BigInt(Math.max(0, Math.trunc(input.actualMicros))),
      input.now,
      true,
    );
  }

  async recoverStaleSpendReservations(input: { olderThan: Date; now: Date }): Promise<number> {
    return this.prisma.$transaction(
      async (tx) => {
        const stale = await tx.$queryRaw<Array<{ id: string; reservedMicros: bigint }>>`
          SELECT "id", "reservedMicros"
          FROM "SpendReservation"
          WHERE "status" = 'PENDING' AND "createdAt" < ${input.olderThan}
          ORDER BY "createdAt", "id"
          FOR UPDATE SKIP LOCKED
          LIMIT 100`;
        for (const reservation of stale) {
          const scopes = await tx.$queryRaw<SpendScopeRow[]>`
            SELECT "scopeKey", "windowKind", "windowStart"
            FROM "SpendReservationScope"
            WHERE "reservationId" = ${reservation.id}::uuid`;
          for (const scope of sortScopes(scopes)) {
            await tx.$executeRaw`
              UPDATE "UsageBucket"
              SET "reservedMicros" = GREATEST(0, "reservedMicros" - ${reservation.reservedMicros}),
                  "actualMicros" = "actualMicros" + ${reservation.reservedMicros}
              WHERE "scopeKey" = ${scope.scopeKey}
                AND "windowKind" = ${scope.windowKind}
                AND "windowStart" = ${scope.windowStart}`;
          }
          await tx.$executeRaw`
            UPDATE "SpendReservation"
            SET "status" = 'SETTLED', "actualMicros" = ${reservation.reservedMicros}, "settledAt" = ${input.now}
            WHERE "id" = ${reservation.id}::uuid AND "status" = 'PENDING'`;
        }
        return stale.length;
      },
      { maxWait: 15_000, timeout: 20_000 },
    );
  }

  private async finishSpendReservation(
    id: string,
    actualMicros: bigint,
    now: Date,
    settle: boolean,
  ): Promise<void> {
    await this.prisma.$transaction(
      async (tx) => {
        const [reservation] = await tx.$queryRaw<Array<{ reservedMicros: bigint }>>`
          SELECT "reservedMicros" FROM "SpendReservation"
          WHERE "id" = ${id}::uuid AND "status" = 'PENDING'
          FOR UPDATE`;
        if (!reservation) {
          return;
        }
        const scopes = await tx.$queryRaw<SpendScopeRow[]>`
          SELECT "scopeKey", "windowKind", "windowStart"
          FROM "SpendReservationScope"
          WHERE "reservationId" = ${id}::uuid`;
        for (const scope of sortScopes(scopes)) {
          await tx.$executeRaw`
            UPDATE "UsageBucket"
            SET "reservedMicros" = GREATEST(0, "reservedMicros" - ${reservation.reservedMicros}),
                "actualMicros" = "actualMicros" + ${actualMicros}
            WHERE "scopeKey" = ${scope.scopeKey}
              AND "windowKind" = ${scope.windowKind}
              AND "windowStart" = ${scope.windowStart}`;
        }
        await tx.$executeRaw`
          UPDATE "SpendReservation"
          SET "status" = ${settle ? 'SETTLED' : 'RELEASED'}::"SpendReservationStatus",
              "actualMicros" = ${actualMicros}, "settledAt" = ${now}
          WHERE "id" = ${id}::uuid AND "status" = 'PENDING'`;
      },
      { maxWait: 15_000, timeout: 20_000 },
    );
  }
}

interface SpendScopeRow {
  scopeKey: string;
  windowKind: string;
  windowStart: Date;
}

class SpendReservationDenied extends Error {}

function sortScopes<T extends { scopeKey: string; windowKind: string; windowStart: Date }>(
  scopes: T[],
): T[] {
  return [...scopes].sort(
    (a, b) =>
      a.scopeKey.localeCompare(b.scopeKey) ||
      a.windowKind.localeCompare(b.windowKind) ||
      a.windowStart.getTime() - b.windowStart.getTime(),
  );
}

function usageLimit(used: number, limit: number) {
  return { used, limit, remaining: Math.max(0, limit - used) };
}

function utcStartOfDay(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}

function utcStartOfMonth(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1));
}

function spendSummary(
  bucket: { reservedMicros: bigint; actualMicros: bigint } | undefined,
  limitMicros: bigint,
) {
  const reservedMicros = bucket?.reservedMicros ?? 0n;
  const actualMicros = bucket?.actualMicros ?? 0n;
  return {
    reservedMicros: reservedMicros.toString(),
    actualMicros: actualMicros.toString(),
    limitMicros: limitMicros.toString(),
    remainingMicros: (limitMicros - reservedMicros - actualMicros > 0n
      ? limitMicros - reservedMicros - actualMicros
      : 0n
    ).toString(),
  };
}
