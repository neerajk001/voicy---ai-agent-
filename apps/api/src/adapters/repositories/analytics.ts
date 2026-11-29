import type { AnalyticsMetrics } from '@voice/contracts';
import type { PrismaClient } from '@voice/db';

export interface AnalyticsRepository {
  metrics(agentId: string, from: Date, to: Date): Promise<AnalyticsMetrics>;
}

interface LatencyRow {
  p50: number | null;
  p95: number | null;
  total: number;
}

export class PrismaAnalyticsRepository implements AnalyticsRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async metrics(agentId: string, from: Date, to: Date): Promise<AnalyticsMetrics> {
    const sessionCount = await this.prisma.session.count({
      where: { agentId, createdAt: { gte: from, lt: to } },
    });
    const [successfulTurns, failedTurns] = await Promise.all([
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
    };
  }
}
