import type { AnalyticsDailyPoint, AnalyticsMetrics } from '@voice/contracts';
import type { PrismaClient } from '@voice/db';

export interface AnalyticsRepository {
  metrics(agentId: string, from: Date, to: Date): Promise<AnalyticsMetrics>;
}

interface LatencyRow {
  p50: number | null;
  p95: number | null;
  total: number;
}

interface DailyRow {
  date: string;
  count: number;
}

export class PrismaAnalyticsRepository implements AnalyticsRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async metrics(agentId: string, from: Date, to: Date): Promise<AnalyticsMetrics> {
    const sessionCount = await this.prisma.session.count({
      where: { agentId, createdAt: { gte: from, lt: to } },
    });
    const [successfulTurns, failedTurns, usage] = await Promise.all([
      this.prisma.turn.count({
        where: {
          status: 'SUCCEEDED',
          startedAt: { gte: from, lt: to },
          session: { agentId },
        },
      }),
      this.prisma.turn.count({
        where: {
          status: 'FAILED',
          startedAt: { gte: from, lt: to },
          session: { agentId },
        },
      }),
      this.prisma.turn.aggregate({
        where: { startedAt: { gte: from, lt: to }, session: { agentId } },
        _sum: { inputTokens: true, outputTokens: true, estimatedCostMicros: true },
      }),
    ]);
    const confirmedBookings = await this.prisma.appointment.count({
      where: { agentId, status: 'CONFIRMED', createdAt: { gte: from, lt: to } },
    });
    const latency = await this.prisma.$queryRaw<LatencyRow[]>`
      SELECT
        percentile_cont(0.5) WITHIN GROUP (ORDER BY t."backendMs") AS p50,
        percentile_cont(0.95) WITHIN GROUP (ORDER BY t."backendMs") AS p95,
        COUNT(*)::int AS total
      FROM "Turn" t
      JOIN "Session" s ON s."id" = t."sessionId"
      WHERE s."agentId" = CAST(${agentId} AS uuid)
        AND t."startedAt" >= ${from}
        AND t."startedAt" < ${to}
        AND t."backendMs" IS NOT NULL`;

    const [sessionsByDay, turnsByDay, bookingsByDay] = await Promise.all([
      this.prisma.$queryRaw<DailyRow[]>`
        SELECT to_char(date_trunc('day', s."createdAt" AT TIME ZONE 'UTC'), 'YYYY-MM-DD') AS "date",
               COUNT(*)::int AS "count"
        FROM "Session" s
        WHERE s."agentId" = CAST(${agentId} AS uuid)
          AND s."createdAt" >= ${from}
          AND s."createdAt" < ${to}
        GROUP BY 1
        ORDER BY 1`,
      this.prisma.$queryRaw<DailyRow[]>`
        SELECT to_char(date_trunc('day', t."startedAt" AT TIME ZONE 'UTC'), 'YYYY-MM-DD') AS "date",
               COUNT(*)::int AS "count"
        FROM "Turn" t
        JOIN "Session" s ON s."id" = t."sessionId"
        WHERE s."agentId" = CAST(${agentId} AS uuid)
          AND t."startedAt" >= ${from}
          AND t."startedAt" < ${to}
        GROUP BY 1
        ORDER BY 1`,
      this.prisma.$queryRaw<DailyRow[]>`
        SELECT to_char(date_trunc('day', a."createdAt" AT TIME ZONE 'UTC'), 'YYYY-MM-DD') AS "date",
               COUNT(*)::int AS "count"
        FROM "Appointment" a
        WHERE a."agentId" = CAST(${agentId} AS uuid)
          AND a."status" = 'CONFIRMED'
          AND a."createdAt" >= ${from}
          AND a."createdAt" < ${to}
        GROUP BY 1
        ORDER BY 1`,
    ]);

    const dailyMap = new Map<string, AnalyticsDailyPoint>();
    for (const date of utcDays(from, to)) {
      dailyMap.set(date, {
        date,
        sessionCount: 0,
        turnCount: 0,
        successfulTurns: 0,
        failedTurns: 0,
        confirmedBookings: 0,
      });
    }
    for (const row of sessionsByDay) {
      const point = dailyMap.get(row.date);
      if (point) point.sessionCount = row.count;
    }
    for (const row of turnsByDay) {
      const point = dailyMap.get(row.date);
      if (point) point.turnCount = row.count;
    }
    for (const row of bookingsByDay) {
      const point = dailyMap.get(row.date);
      if (point) point.confirmedBookings = row.count;
    }

    const turnStatusByDay = await this.prisma.$queryRaw<DailyStatusRow[]>`
      SELECT to_char(date_trunc('day', t."startedAt" AT TIME ZONE 'UTC'), 'YYYY-MM-DD') AS "date",
             t."status"::text AS "status",
             COUNT(*)::int AS "count"
      FROM "Turn" t
      JOIN "Session" s ON s."id" = t."sessionId"
      WHERE s."agentId" = CAST(${agentId} AS uuid)
        AND t."startedAt" >= ${from}
        AND t."startedAt" < ${to}
        AND t."status" IN ('SUCCEEDED', 'FAILED')
      GROUP BY 1, 2
      ORDER BY 1, 2`;
    for (const row of turnStatusByDay) {
      const point = dailyMap.get(row.date);
      if (!point) continue;
      if (row.status === 'SUCCEEDED') point.successfulTurns = row.count;
      if (row.status === 'FAILED') point.failedTurns = row.count;
    }

    const totalTurns = successfulTurns + failedTurns;
    const turnSuccessRate = totalTurns > 0 ? successfulTurns / totalTurns : null;
    const bookingConversionRate = sessionCount > 0 ? confirmedBookings / sessionCount : null;
    const latencies = latency[0];
    return {
      sessionCount,
      turnCount: totalTurns,
      successfulTurns,
      failedTurns,
      confirmedBookings,
      turnSuccessRate,
      bookingConversionRate,
      errorRate: totalTurns > 0 ? failedTurns / totalTurns : null,
      backendLatencyP50Ms: latencies?.p50 ?? null,
      backendLatencyP95Ms: latencies?.p95 ?? null,
      inputTokens: usage._sum.inputTokens ?? 0,
      outputTokens: usage._sum.outputTokens ?? 0,
      estimatedCostMicros: (usage._sum.estimatedCostMicros ?? 0n).toString(),
      daily: [...dailyMap.values()],
    };
  }
}

interface DailyStatusRow extends DailyRow {
  status: string;
}

function utcDays(from: Date, to: Date): string[] {
  const days: string[] = [];
  const cursor = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), from.getUTCDate()));
  while (cursor < to) {
    days.push(
      `${cursor.getUTCFullYear()}-${String(cursor.getUTCMonth() + 1).padStart(2, '0')}-${String(
        cursor.getUTCDate(),
      ).padStart(2, '0')}`,
    );
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return days;
}
