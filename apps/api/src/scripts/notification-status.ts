import { createPrismaClient } from '@voice/db';

import { loadConfig, loadEnvFiles } from '../config.js';

loadEnvFiles();
const config = loadConfig();
const prisma = createPrismaClient(
  config.databaseUrl ? { datasourceUrl: config.databaseUrl } : undefined,
);

async function main(): Promise<void> {
  const [counts, failed] = await Promise.all([
    prisma.appointmentNotification.groupBy({
      by: ['status'],
      _count: { _all: true },
    }),
    prisma.appointmentNotification.findMany({
      where: { status: 'FAILED' },
      orderBy: { updatedAt: 'desc' },
      take: 25,
      select: { id: true, type: true, attempts: true, updatedAt: true },
    }),
  ]);

  process.stdout.write(
    `${JSON.stringify(
      {
        counts: Object.fromEntries(counts.map(({ status, _count }) => [status, _count._all])),
        recentFailures: failed.map(({ id, type, attempts, updatedAt }) => ({
          id,
          type,
          attempts,
          updatedAt: updatedAt.toISOString(),
        })),
      },
      null,
      2,
    )}\n`,
  );
}

main()
  .catch(() => {
    process.stderr.write('Notification status query failed\n');
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
