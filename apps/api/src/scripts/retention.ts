import { createPrismaClient } from '@voice/db';

import { loadConfig, loadEnvFiles } from '../config.js';
import { PrismaRetentionStore, RetentionService } from '../modules/retention/retention-service.js';

loadEnvFiles();
const config = loadConfig();
const prisma = createPrismaClient(
  config.databaseUrl ? { datasourceUrl: config.databaseUrl } : undefined,
);
const dryRun = process.argv.includes('--dry-run');

const service = new RetentionService({
  store: new PrismaRetentionStore(prisma),
  transcriptRetentionDays: config.transcriptRetentionDays,
  bookingRetentionDays: config.bookingRetentionDays,
});

async function main(): Promise<void> {
  const summary = await service.run({ dryRun });
  process.stdout.write(`${JSON.stringify(summary, null, 2)}\n`);
}

main()
  .catch((error: unknown) => {
    process.stderr.write(`${error instanceof Error ? error.message : 'Retention failed'}\n`);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
