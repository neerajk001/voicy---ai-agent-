import type { PrismaClient } from '@voice/db';
import type { UsageSummary } from '@voice/contracts';

export interface UsageRepositoryOptions {
  privateOwnerTurnsPerDay?: number;
  publicOwnerTurnsPerDay?: number;
  publicOwnerDailyBudgetUsdMicros?: number;
  publicOwnerMonthlyBudgetUsdMicros?: number;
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
  reserveMicrosAcrossScopes(input: {
    reservations: Array<{
      scopeKey: string;
      windowKind: string;
      windowStart: Date;
      limit: number;
    }>;
    micros: number;
    now: Date;
  }): Promise<boolean>;
  releaseMicrosAcrossScopes(input: {
    reservations: Array<{ scopeKey: string; windowKind: string; windowStart: Date }>;
    micros: number;
    now: Date;
  }): Promise<void>;
  reconcileMicrosAcrossScopes(input: {
    reservations: Array<{ scopeKey: string; windowKind: string; windowStart: Date }>;
    reservedMicros: number;
    actualMicros: number;
    now: Date;
  }): Promise<void>;
  reserveMicros(input: {
    scopeKey: string;
    windowKind: string;
    windowStart: Date;
    micros: number;
    limit: number;
    now: Date;
  }): Promise<boolean>;
  releaseMicros(input: {
    scopeKey: string;
    windowKind: string;
    windowStart: Date;
    micros: number;
    now: Date;
  }): Promise<void>;
  reconcileMicros(input: {
    scopeKey: string;
    windowKind: string;
    windowStart: Date;
    reservedMicros: number;
    actualMicros: number;
    now: Date;
  }): Promise<void>;
}

export class PrismaUsageRepository implements UsageRepository {
  private readonly privateOwnerTurnsPerDay: number;
  private readonly publicOwnerTurnsPerDay: number;
  private readonly publicOwnerDailyBudgetUsdMicros: bigint;
  private readonly publicOwnerMonthlyBudgetUsdMicros: bigint;

  constructor(
    private readonly prisma: PrismaClient,
    options: UsageRepositoryOptions = {},
  ) {
    this.privateOwnerTurnsPerDay = options.privateOwnerTurnsPerDay ?? 100;
    this.publicOwnerTurnsPerDay = options.publicOwnerTurnsPerDay ?? 500;
    this.publicOwnerDailyBudgetUsdMicros = BigInt(options.publicOwnerDailyBudgetUsdMicros ?? 0);
    this.publicOwnerMonthlyBudgetUsdMicros = BigInt(options.publicOwnerMonthlyBudgetUsdMicros ?? 0);
  }

  async ownerSummary(ownerId: string, from: Date, to: Date): Promise<UsageSummary> {
    const where = {
      session: { agent: { ownerId } },
      startedAt: { gte: from, lt: to },
    };
    const now = new Date();
    const today = utcStartOfDay(now);
    const month = utcStartOfMonth(now);
    const [aggregate, statuses, buckets, spendBuckets, turnBuckets] = await Promise.all([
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
          scopeKey: `spend-owner-daily:${ownerId}`,
          windowStart: { gte: from, lt: to },
        },
        select: { reservedMicros: true, actualMicros: true },
      }),
      this.prisma.usageBucket.findMany({
        where: {
          scopeKey: {
            in: [`spend-owner-daily:${ownerId}`, `spend-owner-monthly:${ownerId}`],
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
    const reservedMicros = buckets.reduce((total, entry) => total + entry.reservedMicros, 0n);
    const actualMicros = buckets.reduce((total, entry) => total + entry.actualMicros, 0n);
    const dailySpend = spendBuckets.find(
      (entry) => entry.scopeKey === `spend-owner-daily:${ownerId}`,
    );
    const monthlySpend = spendBuckets.find(
      (entry) => entry.scopeKey === `spend-owner-monthly:${ownerId}`,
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
      publicReservedMicros: reservedMicros.toString(),
      publicActualMicros: actualMicros.toString(),
      publicDailySpend: spendSummary(dailySpend, this.publicOwnerDailyBudgetUsdMicros),
      publicMonthlySpend: spendSummary(monthlySpend, this.publicOwnerMonthlyBudgetUsdMicros),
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

  async reserveMicros(input: {
    scopeKey: string;
    windowKind: string;
    windowStart: Date;
    micros: number;
    limit: number;
    now: Date;
  }): Promise<boolean> {
    const micros = BigInt(Math.max(0, Math.trunc(input.micros)));
    const limit = BigInt(Math.max(0, Math.trunc(input.limit)));
    const rows = await this.prisma.$queryRaw<Array<{ reservedMicros: bigint }>>`
      INSERT INTO "UsageBucket"
        ("id", "scopeKey", "windowStart", "windowKind", "turns", "reservedMicros", "actualMicros", "createdAt")
      SELECT
        gen_random_uuid(), ${input.scopeKey}, ${input.windowStart}, ${input.windowKind}, 0, ${micros}, 0, ${input.now}
      WHERE ${micros} <= ${limit}
      ON CONFLICT ("scopeKey", "windowKind", "windowStart")
      DO UPDATE SET "reservedMicros" = "UsageBucket"."reservedMicros" + ${micros}
      WHERE "UsageBucket"."reservedMicros" + "UsageBucket"."actualMicros" + ${micros} <= ${limit}
      RETURNING "reservedMicros"`;
    return rows.length > 0;
  }

  async reserveMicrosAcrossScopes(input: {
    reservations: Array<{
      scopeKey: string;
      windowKind: string;
      windowStart: Date;
      limit: number;
    }>;
    micros: number;
    now: Date;
  }): Promise<boolean> {
    const micros = BigInt(Math.max(0, Math.trunc(input.micros)));
    const reservations = [...input.reservations].sort(
      (a, b) =>
        a.scopeKey.localeCompare(b.scopeKey) ||
        a.windowKind.localeCompare(b.windowKind) ||
        a.windowStart.getTime() - b.windowStart.getTime(),
    );
    try {
      await this.prisma.$transaction(
        async (tx) => {
          for (const reservation of reservations) {
            const limit = BigInt(Math.max(0, Math.trunc(reservation.limit)));
            const rows = await tx.$queryRaw<Array<{ reservedMicros: bigint }>>`
              INSERT INTO "UsageBucket"
                ("id", "scopeKey", "windowStart", "windowKind", "turns", "reservedMicros", "actualMicros", "createdAt")
              SELECT
                gen_random_uuid(), ${reservation.scopeKey}, ${reservation.windowStart}, ${reservation.windowKind}, 0, ${micros}, 0, ${input.now}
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

  async releaseMicrosAcrossScopes(input: {
    reservations: Array<{ scopeKey: string; windowKind: string; windowStart: Date }>;
    micros: number;
    now: Date;
  }): Promise<void> {
    const micros = BigInt(Math.max(0, Math.trunc(input.micros)));
    await this.prisma.$transaction(
      async (tx) => {
        for (const reservation of sortScopes(input.reservations)) {
          await tx.$executeRaw`
          UPDATE "UsageBucket"
          SET "reservedMicros" = GREATEST(0, "reservedMicros" - ${micros})
          WHERE "scopeKey" = ${reservation.scopeKey}
            AND "windowKind" = ${reservation.windowKind}
            AND "windowStart" = ${reservation.windowStart}`;
        }
      },
      { maxWait: 15_000, timeout: 20_000 },
    );
  }

  async reconcileMicrosAcrossScopes(input: {
    reservations: Array<{ scopeKey: string; windowKind: string; windowStart: Date }>;
    reservedMicros: number;
    actualMicros: number;
    now: Date;
  }): Promise<void> {
    const reservedMicros = BigInt(Math.max(0, Math.trunc(input.reservedMicros)));
    const actualMicros = BigInt(Math.max(0, Math.trunc(input.actualMicros)));
    await this.prisma.$transaction(
      async (tx) => {
        for (const reservation of sortScopes(input.reservations)) {
          await tx.$executeRaw`
          UPDATE "UsageBucket"
          SET "reservedMicros" = GREATEST(0, "reservedMicros" - ${reservedMicros}),
              "actualMicros" = "actualMicros" + ${actualMicros}
          WHERE "scopeKey" = ${reservation.scopeKey}
            AND "windowKind" = ${reservation.windowKind}
            AND "windowStart" = ${reservation.windowStart}`;
        }
      },
      { maxWait: 15_000, timeout: 20_000 },
    );
  }

  async releaseMicros(input: {
    scopeKey: string;
    windowKind: string;
    windowStart: Date;
    micros: number;
    now: Date;
  }): Promise<void> {
    const micros = BigInt(Math.max(0, Math.trunc(input.micros)));
    await this.prisma.$executeRaw`
      UPDATE "UsageBucket"
      SET "reservedMicros" = GREATEST(0, "reservedMicros" - ${micros})
      WHERE "scopeKey" = ${input.scopeKey}
        AND "windowKind" = ${input.windowKind}
        AND "windowStart" = ${input.windowStart}`;
  }

  async reconcileMicros(input: {
    scopeKey: string;
    windowKind: string;
    windowStart: Date;
    reservedMicros: number;
    actualMicros: number;
    now: Date;
  }): Promise<void> {
    const reservedMicros = BigInt(Math.max(0, Math.trunc(input.reservedMicros)));
    const actualMicros = BigInt(Math.max(0, Math.trunc(input.actualMicros)));
    await this.prisma.$executeRaw`
      UPDATE "UsageBucket"
      SET "reservedMicros" = GREATEST(0, "reservedMicros" - ${reservedMicros}),
          "actualMicros" = "actualMicros" + ${actualMicros}
      WHERE "scopeKey" = ${input.scopeKey}
        AND "windowKind" = ${input.windowKind}
        AND "windowStart" = ${input.windowStart}`;
  }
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
