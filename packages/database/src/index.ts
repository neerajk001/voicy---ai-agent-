import { PrismaClient } from '@prisma/client';

export { Prisma } from '@prisma/client';
export { PrismaClient };

export interface CreatePrismaClientOptions {
  datasourceUrl?: string;
}

export function createPrismaClient(options: CreatePrismaClientOptions = {}): PrismaClient {
  return new PrismaClient(
    options.datasourceUrl ? { datasourceUrl: options.datasourceUrl } : undefined,
  );
}
