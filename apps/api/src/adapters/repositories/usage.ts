import type { PrismaClient } from '@voice/db';

export interface UsageRepository {
  reserve(input: {
    scopeKey: string;
    windowKind: string;
    windowStart: Date;
    limit: number;
    now: Date;
  }): Promise<boolean>;
  reserveMicros(input: {
    scopeKey: string;
    windowKind: string;
    windowStart: Date;
    micros: number;
    limit: number;
    now: Date;
  }): Promise<boolean>;
}

export class PrismaUsageRepository implements UsageRepository {
  constructor(private readonly prisma: PrismaClient) {}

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
      WHERE "UsageBucket"."reservedMicros" + ${micros} <= ${limit}
      RETURNING "reservedMicros"`;
    return rows.length > 0;
  }
}
