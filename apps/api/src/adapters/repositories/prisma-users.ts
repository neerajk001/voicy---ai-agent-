import type { PrismaClient } from '@voice/db';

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
}

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === 'P2002'
  );
}
