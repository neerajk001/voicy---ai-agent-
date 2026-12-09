import { Prisma, type PrismaClient } from '@voice/db';
import type { CreateAvailabilityExceptionRequest } from '@voice/contracts';

export interface AvailabilityExceptionRecord {
  id: string;
  agentId: string;
  localDate: string;
  closed: boolean;
  open: string | null;
  close: string | null;
  reason: string | null;
}

export interface AvailabilityExceptionsRepository {
  list(agentId: string, from: string, to: string): Promise<AvailabilityExceptionRecord[]>;
  create(
    agentId: string,
    input: CreateAvailabilityExceptionRequest,
  ): Promise<AvailabilityExceptionRecord | null>;
  delete(agentId: string, exceptionId: string): Promise<boolean>;
}

const exceptionSelect = {
  id: true,
  agentId: true,
  localDate: true,
  closed: true,
  open: true,
  close: true,
  reason: true,
} satisfies Prisma.AvailabilityExceptionSelect;

export class PrismaAvailabilityExceptionsRepository implements AvailabilityExceptionsRepository {
  constructor(private readonly prisma: PrismaClient) {}

  list(agentId: string, from: string, to: string): Promise<AvailabilityExceptionRecord[]> {
    return this.prisma.availabilityException.findMany({
      where: { agentId, localDate: { gte: from, lte: to } },
      orderBy: { localDate: 'asc' },
      select: exceptionSelect,
    });
  }

  async create(
    agentId: string,
    input: CreateAvailabilityExceptionRequest,
  ): Promise<AvailabilityExceptionRecord | null> {
    try {
      return await this.prisma.availabilityException.create({
        data: { agentId, ...input },
        select: exceptionSelect,
      });
    } catch (error) {
      if (isUniqueViolation(error)) return null;
      throw error;
    }
  }

  async delete(agentId: string, exceptionId: string): Promise<boolean> {
    const result = await this.prisma.availabilityException.deleteMany({
      where: { id: exceptionId, agentId },
    });
    return result.count > 0;
  }
}

function isUniqueViolation(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
}
