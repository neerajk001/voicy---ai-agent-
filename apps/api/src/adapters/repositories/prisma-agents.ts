import type { Prisma, PrismaClient } from '@voice/db';

import { AgentLimitError } from '../../errors.js';
import type {
  AgentListPage,
  AgentRecord,
  AgentsRepository,
  AgentCursor,
  ArchiveResult,
  CreateAgentData,
  UpdateAgentData,
} from './agents.js';

const agentSelect = {
  id: true,
  ownerId: true,
  name: true,
  draftConfig: true,
  publicSlug: true,
  publishedConfig: true,
  publishedRevision: true,
  publishedAt: true,
  archivedAt: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.AgentSelect;

export class PrismaAgentsRepository implements AgentsRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async listActive(
    ownerId: string,
    options: { cursor: AgentCursor | null; limit: number },
  ): Promise<AgentListPage> {
    const cursorWhere = options.cursor
      ? {
          OR: [
            { createdAt: { lt: options.cursor.createdAt } },
            { createdAt: options.cursor.createdAt, id: { lt: options.cursor.id } },
          ],
        }
      : {};

    const records = await this.prisma.agent.findMany({
      where: { ownerId, archivedAt: null, ...cursorWhere },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: options.limit + 1,
      select: agentSelect,
    });

    const items = records.slice(0, options.limit);
    const last = items.at(-1);
    return {
      items,
      nextCursor:
        records.length > options.limit && last ? { createdAt: last.createdAt, id: last.id } : null,
    };
  }

  async createActive(
    ownerId: string,
    data: CreateAgentData,
    maxActive: number,
  ): Promise<AgentRecord> {
    return this.prisma.$transaction(
      async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${ownerId})::bigint)`;
        const active = await tx.agent.count({ where: { ownerId, archivedAt: null } });
        if (active >= maxActive) {
          throw new AgentLimitError();
        }
        return tx.agent.create({
          data: {
            ownerId,
            name: data.name,
            draftConfig: data.config as Prisma.InputJsonValue,
          },
          select: agentSelect,
        });
      },
      { maxWait: 15_000, timeout: 20_000 },
    );
  }

  async findActive(ownerId: string, agentId: string): Promise<AgentRecord | null> {
    return this.prisma.agent.findFirst({
      where: { id: agentId, ownerId, archivedAt: null },
      select: agentSelect,
    });
  }

  async findOwned(ownerId: string, agentId: string): Promise<AgentRecord | null> {
    return this.prisma.agent.findFirst({
      where: { id: agentId, ownerId },
      select: agentSelect,
    });
  }

  async findBySlug(slug: string): Promise<AgentRecord | null> {
    return this.prisma.agent.findFirst({
      where: { publicSlug: slug, archivedAt: null },
      select: agentSelect,
    });
  }

  async publish(
    ownerId: string,
    agentId: string,
    slug: string,
    now: Date,
  ): Promise<{ publishedRevision: number } | null> {
    const rows = await this.prisma.$queryRaw<Array<{ publishedRevision: number }>>`
      UPDATE "Agent"
      SET "publicSlug" = ${slug},
          "publishedConfig" = "draftConfig",
          "publishedRevision" = "publishedRevision" + 1,
          "publishedAt" = ${now},
          "updatedAt" = ${now}
      WHERE "id" = CAST(${agentId} AS uuid)
        AND "ownerId" = CAST(${ownerId} AS uuid)
        AND "archivedAt" IS NULL
      RETURNING "publishedRevision"`;
    return rows[0] ?? null;
  }

  async unpublish(ownerId: string, agentId: string): Promise<boolean> {
    const result = await this.prisma.agent.updateMany({
      where: { id: agentId, ownerId, archivedAt: null },
      data: { publicSlug: null, publishedAt: null },
    });
    return result.count > 0;
  }

  async updateDraft(
    ownerId: string,
    agentId: string,
    data: UpdateAgentData,
  ): Promise<AgentRecord | 'conflict' | null> {
    const update: Prisma.AgentUpdateManyMutationInput = {};
    if (data.name !== undefined) {
      update.name = data.name;
    }
    if (data.config !== undefined) {
      update.draftConfig = data.config as Prisma.InputJsonValue;
    }

    const result = await this.prisma.agent.updateMany({
      where: {
        id: agentId,
        ownerId,
        archivedAt: null,
        ...(data.expectedUpdatedAt ? { updatedAt: data.expectedUpdatedAt } : {}),
      },
      data: update,
    });
    if (result.count === 0) {
      if (data.expectedUpdatedAt) {
        const current = await this.prisma.agent.findFirst({
          where: { id: agentId, ownerId, archivedAt: null },
          select: { id: true },
        });
        if (current) {
          return 'conflict';
        }
      }
      return null;
    }
    return this.prisma.agent.findUnique({ where: { id: agentId }, select: agentSelect });
  }

  async archive(ownerId: string, agentId: string): Promise<ArchiveResult> {
    const now = new Date();
    const archived = await this.prisma.$transaction(async (tx) => {
      const result = await tx.agent.updateMany({
        where: { id: agentId, ownerId, archivedAt: null },
        data: { archivedAt: now, publicSlug: null, publishedAt: null },
      });
      if (result.count === 0) {
        const existing = await tx.agent.findFirst({
          where: { id: agentId, ownerId },
          select: { id: true },
        });
        return existing ? 'already-archived' : 'missing';
      }
      await tx.session.updateMany({
        where: { agentId, mode: 'PUBLIC', status: 'ACTIVE' },
        data: { status: 'REVOKED', endedAt: now },
      });
      return 'archived';
    });
    return archived;
  }
}
