import { Prisma, type PrismaClient } from '@voice/db';

import type {
  BeginTurnInput,
  BeginTurnResult,
  CreatePrivateSessionData,
  CreatePrivateSessionRecord,
  CreatePublicSessionData,
  SessionPublicRecord,
  EndSessionResult,
  SessionCursor,
  SessionDetailRecord,
  SessionListOptions,
  SessionListPage,
  SessionModeValue,
  SessionState,
  SessionStatusValue,
  SessionsRepository,
  SessionSummaryRecord,
  SuccessfulTurnContext,
  TurnRecord,
  TurnSuccess,
} from './sessions.js';
import { decodeAgentCursor, encodeAgentCursor } from './agents.js';

const turnSelect = {
  id: true,
  sessionId: true,
  clientTurnId: true,
  inputHash: true,
  inputKind: true,
  inputText: true,
  replyText: true,
  status: true,
  errorCode: true,
  startedAt: true,
  finishedAt: true,
  leaseUntil: true,
  sttMs: true,
  llmMs: true,
  toolMs: true,
  backendMs: true,
  inputTokens: true,
  outputTokens: true,
  estimatedCostMicros: true,
} satisfies Prisma.TurnSelect;

interface LockedSessionRow {
  id: string;
  agentId: string;
  mode: string;
  status: string;
  configSnapshot: unknown;
  configRevision: number;
  consentAt: Date;
  noticeVersion: string;
  expiresAt: Date;
  endedAt: Date | null;
  createdAt: Date;
}

export class PrismaSessionsRepository implements SessionsRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async createPrivate(data: CreatePrivateSessionData): Promise<CreatePrivateSessionRecord> {
    return this.prisma.session.create({
      data: {
        agentId: data.agentId,
        mode: 'PRIVATE',
        status: 'ACTIVE',
        configSnapshot: data.configSnapshot as Prisma.InputJsonValue,
        configRevision: data.configRevision,
        consentAt: data.consentAt,
        noticeVersion: data.noticeVersion,
        expiresAt: data.expiresAt,
      },
      select: { id: true, expiresAt: true, status: true, configRevision: true },
    });
  }

  async createPublic(data: CreatePublicSessionData): Promise<CreatePrivateSessionRecord> {
    return this.prisma.session.create({
      data: {
        agentId: data.agentId,
        mode: 'PUBLIC',
        status: 'ACTIVE',
        configSnapshot: data.configSnapshot as Prisma.InputJsonValue,
        configRevision: data.configRevision,
        consentAt: data.consentAt,
        noticeVersion: data.noticeVersion,
        expiresAt: data.expiresAt,
        tokenHash: data.tokenHash,
      },
      select: { id: true, expiresAt: true, status: true, configRevision: true },
    });
  }

  async findPublicSession(
    sessionId: string,
    tokenHash: string,
  ): Promise<SessionPublicRecord | null> {
    const session = await this.prisma.session.findFirst({
      where: { id: sessionId, tokenHash, mode: 'PUBLIC' },
      select: {
        id: true,
        agentId: true,
        status: true,
        expiresAt: true,
        tokenHash: true,
        agent: { select: { ownerId: true, publicSlug: true, archivedAt: true } },
      },
    });
    if (!session || !session.tokenHash) {
      return null;
    }
    return {
      id: session.id,
      agentId: session.agentId,
      ownerId: session.agent.ownerId,
      status: session.status,
      expiresAt: session.expiresAt,
      tokenHash: session.tokenHash,
      agentPublicSlug: session.agent.publicSlug,
      agentArchivedAt: session.agent.archivedAt,
    };
  }

  async revokePublicSessionsForAgent(agentId: string, now: Date): Promise<number> {
    const result = await this.prisma.session.updateMany({
      where: { agentId, mode: 'PUBLIC', status: 'ACTIVE' },
      data: { status: 'REVOKED', endedAt: now },
    });
    return result.count;
  }

  async endPublicSession(sessionId: string, now: Date): Promise<boolean> {
    const result = await this.prisma.session.updateMany({
      where: { id: sessionId, mode: 'PUBLIC', status: 'ACTIVE' },
      data: { status: 'ENDED', endedAt: now },
    });
    return result.count === 1;
  }

  async beginTurn(input: BeginTurnInput): Promise<BeginTurnResult> {
    const access = input.publicTokenHash
      ? Prisma.sql`AND s."tokenHash" = ${input.publicTokenHash}
          AND s."mode" = 'PUBLIC'
          AND a."publicSlug" IS NOT NULL
          AND a."archivedAt" IS NULL`
      : Prisma.sql`AND a."ownerId" = CAST(${input.ownerId} AS uuid) AND s."mode" = 'PRIVATE'`;

    try {
      return await this.prisma.$transaction(
        async (tx) => {
          const rows = await tx.$queryRaw<LockedSessionRow[]>`
            SELECT s."id", s."agentId", s."mode"::text AS "mode", s."status"::text AS "status",
                   s."configSnapshot", s."configRevision", s."consentAt", s."noticeVersion",
                   s."expiresAt", s."endedAt", s."createdAt"
            FROM "Session" s
            JOIN "Agent" a ON a."id" = s."agentId"
            WHERE s."id" = CAST(${input.sessionId} AS uuid) ${access}
            FOR UPDATE OF s`;

          const locked = rows[0];
          if (!locked) {
            return { kind: 'not_found' } as const;
          }

          const status = locked.status as SessionStatusValue;
          if (status !== 'ACTIVE') {
            return { kind: 'not_active', status } as const;
          }
          if (locked.expiresAt.getTime() <= input.now.getTime()) {
            await tx.session.update({ where: { id: locked.id }, data: { status: 'EXPIRED' } });
            return { kind: 'expired' } as const;
          }

          const existing = await tx.turn.findUnique({
            where: {
              sessionId_clientTurnId: {
                sessionId: input.sessionId,
                clientTurnId: input.clientTurnId,
              },
            },
            select: turnSelect,
          });
          if (existing) {
            if (existing.inputHash !== input.inputHash) {
              return { kind: 'conflict' } as const;
            }
            if (existing.status === 'PROCESSING') {
              if (existing.leaseUntil.getTime() > input.now.getTime()) {
                return { kind: 'in_progress' } as const;
              }
              await tx.turn.updateMany({
                where: { id: existing.id, status: 'PROCESSING' },
                data: { status: 'FAILED', errorCode: 'TURN_TIMEOUT', finishedAt: input.now },
              });
              return {
                kind: 'cached',
                turn: {
                  ...(existing as TurnRecord),
                  status: 'FAILED',
                  errorCode: 'TURN_TIMEOUT',
                  finishedAt: input.now,
                },
              } as const;
            }
            return { kind: 'cached', turn: existing as TurnRecord } as const;
          }

          await tx.turn.updateMany({
            where: {
              sessionId: input.sessionId,
              status: 'PROCESSING',
              leaseUntil: { lte: input.now },
            },
            data: { status: 'FAILED', errorCode: 'TURN_TIMEOUT', finishedAt: input.now },
          });

          const processing = await tx.turn.count({
            where: { sessionId: input.sessionId, status: 'PROCESSING' },
          });
          if (processing > 0) {
            return { kind: 'in_progress' } as const;
          }

          const turnCount = await tx.turn.count({ where: { sessionId: input.sessionId } });
          if (turnCount >= input.maxTurns) {
            return { kind: 'turn_limit' } as const;
          }

          const reservations = [...input.reservations].sort((a, b) =>
            a.scopeKey.localeCompare(b.scopeKey),
          );
          for (const reservation of reservations) {
            const reserved = await tx.$queryRaw<Array<{ turns: number }>>`
              INSERT INTO "UsageBucket"
                ("id", "scopeKey", "windowStart", "windowKind", "turns", "reservedMicros", "actualMicros", "createdAt")
              VALUES
                (gen_random_uuid(), ${reservation.scopeKey}, ${reservation.windowStart}, ${reservation.windowKind}, 1, 0, 0, ${input.now})
              ON CONFLICT ("scopeKey", "windowKind", "windowStart")
              DO UPDATE SET "turns" = "UsageBucket"."turns" + 1
              WHERE "UsageBucket"."turns" < ${reservation.limit}
              RETURNING "turns"`;
            if (reserved.length === 0) {
              throw new QuotaExceededError();
            }
          }

          const turn = await tx.turn.create({
            data: {
              sessionId: input.sessionId,
              clientTurnId: input.clientTurnId,
              inputHash: input.inputHash,
              inputKind: input.inputKind,
              inputText: input.inputText,
              status: 'PROCESSING',
              startedAt: input.now,
              leaseUntil: input.leaseUntil,
            },
            select: turnSelect,
          });

          return {
            kind: 'started',
            turn: turn as TurnRecord,
            session: {
              id: locked.id,
              agentId: locked.agentId,
              mode: locked.mode as SessionModeValue,
              status,
              configSnapshot: locked.configSnapshot,
              configRevision: locked.configRevision,
              consentAt: locked.consentAt,
              noticeVersion: locked.noticeVersion,
              expiresAt: locked.expiresAt,
              endedAt: locked.endedAt,
              createdAt: locked.createdAt,
            },
          } as const;
        },
        { maxWait: 15_000, timeout: 20_000 },
      );
    } catch (error) {
      if (error instanceof QuotaExceededError) {
        return { kind: 'quota_exceeded' };
      }
      throw error;
    }
  }

  async finalizeTurnSucceeded(turnId: string, data: TurnSuccess, now: Date): Promise<boolean> {
    const result = await this.prisma.turn.updateMany({
      where: { id: turnId, status: 'PROCESSING', leaseUntil: { gt: now } },
      data: {
        status: 'SUCCEEDED',
        inputText: data.inputText,
        replyText: data.replyText,
        sttMs: data.sttMs,
        llmMs: data.llmMs,
        toolMs: data.toolMs,
        backendMs: data.backendMs,
        inputTokens: data.inputTokens,
        outputTokens: data.outputTokens,
        estimatedCostMicros: data.estimatedCostMicros ?? null,
        finishedAt: now,
      },
    });
    return result.count === 1;
  }

  async finalizeTurnFailed(
    turnId: string,
    data: { inputText: string | null; errorCode: string; estimatedCostMicros?: bigint | null },
    now: Date,
  ): Promise<boolean> {
    const result = await this.prisma.turn.updateMany({
      where: { id: turnId, status: 'PROCESSING' },
      data: {
        status: 'FAILED',
        errorCode: data.errorCode,
        inputText: data.inputText,
        estimatedCostMicros: data.estimatedCostMicros ?? null,
        finishedAt: now,
      },
    });
    return result.count === 1;
  }

  async getSessionState(sessionId: string): Promise<SessionState | null> {
    const session = await this.prisma.session.findUnique({
      where: { id: sessionId },
      select: { status: true, expiresAt: true, mode: true },
    });
    return session
      ? { status: session.status, expiresAt: session.expiresAt, mode: session.mode }
      : null;
  }

  async countTurns(sessionId: string): Promise<number> {
    return this.prisma.turn.count({ where: { sessionId } });
  }

  async getRecentSuccessfulTurns(
    sessionId: string,
    limit: number,
  ): Promise<SuccessfulTurnContext[]> {
    if (limit <= 0) {
      return [];
    }
    const turns = await this.prisma.turn.findMany({
      where: { sessionId, status: 'SUCCEEDED', inputText: { not: null }, replyText: { not: null } },
      orderBy: [{ startedAt: 'desc' }, { id: 'desc' }],
      take: limit,
      select: { inputText: true, replyText: true },
    });
    return turns
      .map((turn) => ({ inputText: turn.inputText ?? '', replyText: turn.replyText ?? '' }))
      .reverse();
  }

  async listSessions(
    ownerId: string,
    agentId: string,
    options: SessionListOptions,
  ): Promise<SessionListPage> {
    const cursorWhere = options.cursor
      ? {
          OR: [
            { createdAt: { lt: options.cursor.createdAt } },
            { createdAt: options.cursor.createdAt, id: { lt: options.cursor.id } },
          ],
        }
      : {};

    const records = await this.prisma.session.findMany({
      where: {
        agentId,
        agent: { ownerId },
        ...(options.mode ? { mode: options.mode } : {}),
        ...(options.status ? { status: options.status } : {}),
        ...cursorWhere,
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: options.limit + 1,
      include: { _count: { select: { turns: true } } },
    });

    const items: SessionSummaryRecord[] = records.slice(0, options.limit).map((session) => ({
      id: session.id,
      mode: session.mode,
      status: session.status,
      createdAt: session.createdAt,
      endedAt: session.endedAt,
      expiresAt: session.expiresAt,
      turnCount: session._count.turns,
    }));
    const last = items.at(-1);
    return {
      items,
      nextCursor:
        records.length > options.limit && last ? { createdAt: last.createdAt, id: last.id } : null,
    };
  }

  async getSessionDetail(ownerId: string, sessionId: string): Promise<SessionDetailRecord | null> {
    const session = await this.prisma.session.findFirst({
      where: { id: sessionId, agent: { ownerId } },
      include: {
        turns: { orderBy: [{ startedAt: 'asc' }, { id: 'asc' }], select: turnSelect },
        _count: { select: { turns: true } },
      },
    });
    if (!session) {
      return null;
    }
    return {
      id: session.id,
      agentId: session.agentId,
      mode: session.mode,
      status: session.status,
      createdAt: session.createdAt,
      endedAt: session.endedAt,
      expiresAt: session.expiresAt,
      configRevision: session.configRevision,
      noticeVersion: session.noticeVersion,
      turnCount: session._count.turns,
      turns: session.turns as TurnRecord[],
    };
  }

  async endSession(ownerId: string, sessionId: string, now: Date): Promise<EndSessionResult> {
    const existing = await this.prisma.session.findFirst({
      where: { id: sessionId, agent: { ownerId } },
      select: { id: true, status: true },
    });
    if (!existing) {
      return 'missing';
    }
    const result = await this.prisma.session.updateMany({
      where: { id: sessionId, status: 'ACTIVE' },
      data: { status: 'ENDED', endedAt: now },
    });
    return result.count === 1 ? 'ended' : 'already-ended';
  }

  async deleteSession(ownerId: string, sessionId: string): Promise<boolean> {
    const existing = await this.prisma.session.findFirst({
      where: { id: sessionId, agent: { ownerId } },
      select: { id: true },
    });
    if (!existing) {
      return false;
    }
    await this.prisma.session.delete({ where: { id: sessionId } });
    return true;
  }
}

export function encodeSessionCursor(cursor: SessionCursor): string {
  return encodeAgentCursor(cursor);
}

class QuotaExceededError extends Error {
  constructor() {
    super('Quota exceeded');
    this.name = 'QuotaExceededError';
  }
}

export function decodeSessionCursor(raw: string): SessionCursor {
  return decodeAgentCursor(raw) as SessionCursor;
}
