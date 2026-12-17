import type { Prisma, PrismaClient } from '@voice/db';

import type { UserRecord, UserRepository } from './users.js';

const userSelect = { id: true, clerkId: true };

export class PrismaUserRepository implements UserRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async upsertByClerkId(clerkId: string): Promise<UserRecord> {
    try {
      return await this.prisma.user.upsert({
        where: { clerkId },
        update: {},
        create: { clerkId },
        select: userSelect,
      });
    } catch (error) {
      if (!isUniqueViolation(error)) {
        throw error;
      }
      const existing = await this.prisma.user.findUnique({
        where: { clerkId },
        select: userSelect,
      });
      if (existing) {
        return existing;
      }
      return this.prisma.user.upsert({
        where: { clerkId },
        update: {},
        create: { clerkId },
        select: userSelect,
      });
    }
  }

  async exportOwnerData(ownerId: string): Promise<unknown | null> {
    const user = await this.prisma.user.findUnique({
      where: { id: ownerId },
      select: {
        id: true,
        clerkId: true,
        createdAt: true,
        agents: {
          orderBy: { createdAt: 'asc' },
          select: {
            id: true,
            name: true,
            draftConfig: true,
            publicSlug: true,
            publishedConfig: true,
            publishedRevision: true,
            publishedAt: true,
            archivedAt: true,
            createdAt: true,
            updatedAt: true,
            sessions: {
              orderBy: { createdAt: 'asc' },
              select: {
                id: true,
                mode: true,
                configSnapshot: true,
                configRevision: true,
                status: true,
                consentAt: true,
                noticeVersion: true,
                expiresAt: true,
                endedAt: true,
                createdAt: true,
                turns: {
                  orderBy: { startedAt: 'asc' },
                  select: {
                    id: true,
                    clientTurnId: true,
                    inputHash: true,
                    inputKind: true,
                    inputText: true,
                    replyText: true,
                    status: true,
                    errorCode: true,
                    startedAt: true,
                    finishedAt: true,
                    sttMs: true,
                    llmMs: true,
                    toolMs: true,
                    backendMs: true,
                    inputTokens: true,
                    outputTokens: true,
                    estimatedCostMicros: true,
                    toolExecutions: {
                      select: {
                        id: true,
                        providerCallId: true,
                        toolName: true,
                        safeArguments: true,
                        safeResult: true,
                        status: true,
                        durationMs: true,
                        createdAt: true,
                      },
                    },
                  },
                },
                offers: {
                  select: {
                    id: true,
                    customerName: true,
                    status: true,
                    expiresAt: true,
                    createdAt: true,
                    slot: { select: { startsAt: true, endsAt: true } },
                  },
                },
              },
            },
            slots: {
              orderBy: { startsAt: 'asc' },
              select: { id: true, startsAt: true, endsAt: true, createdAt: true },
            },
            appointments: {
              orderBy: { createdAt: 'asc' },
              select: {
                id: true,
                customerName: true,
                customerEmail: true,
                customerPhone: true,
                customerTimeZone: true,
                status: true,
                createdAt: true,
                cancelledAt: true,
                slot: { select: { startsAt: true, endsAt: true } },
                events: {
                  orderBy: { createdAt: 'asc' },
                  select: {
                    id: true,
                    type: true,
                    fromStatus: true,
                    toStatus: true,
                    slotId: true,
                    createdAt: true,
                  },
                },
              },
            },
          },
        },
      },
    });
    return user ? toJsonSafe(user) : null;
  }

  async deleteOwner(ownerId: string): Promise<boolean> {
    return this.prisma.$transaction((tx) => deleteOwnerData(tx, ownerId));
  }

  async deleteByClerkId(clerkId: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const user = await tx.user.findUnique({ where: { clerkId }, select: { id: true } });
      if (user) {
        await deleteOwnerData(tx, user.id);
      }
    });
  }
}

async function deleteOwnerData(tx: Prisma.TransactionClient, ownerId: string): Promise<boolean> {
  const agents = await tx.agent.findMany({ where: { ownerId }, select: { id: true } });
  const agentIds = agents.map((agent) => agent.id);

  // Appointments and booking offers restrict slot deletion, so remove both before agent cascades.
  if (agentIds.length > 0) {
    await tx.appointment.deleteMany({ where: { agentId: { in: agentIds } } });
    const sessions = await tx.session.findMany({
      where: { agentId: { in: agentIds } },
      select: { id: true },
    });
    await tx.bookingOffer.deleteMany({
      where: { sessionId: { in: sessions.map(({ id }) => id) } },
    });
  }

  // Keep platform-wide spend totals, but remove tenant and agent keys that identify this account.
  const personalScopeKeys = [
    `private-owner:${ownerId}`,
    `public-owner:${ownerId}`,
    `spend-owner-daily:${ownerId}`,
    `spend-owner-monthly:${ownerId}`,
    `spend-private-owner-daily:${ownerId}`,
    `spend-private-owner-monthly:${ownerId}`,
    ...agentIds.map((agentId) => `public-agent:${agentId}`),
  ];
  await tx.spendReservationScope.deleteMany({ where: { scopeKey: { in: personalScopeKeys } } });
  await tx.usageBucket.deleteMany({ where: { scopeKey: { in: personalScopeKeys } } });

  const result = await tx.user.deleteMany({ where: { id: ownerId } });
  return result.count === 1;
}

function toJsonSafe(value: unknown): unknown {
  if (typeof value === 'bigint') return value.toString();
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.map(toJsonSafe);
  if (typeof value === 'object' && value !== null) {
    return Object.fromEntries(
      Object.entries(value).map(([key, entry]) => [key, toJsonSafe(entry)]),
    );
  }
  return value;
}

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === 'P2002'
  );
}
