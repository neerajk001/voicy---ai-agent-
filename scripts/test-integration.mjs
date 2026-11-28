import { spawnSync } from 'node:child_process';

const testDatabaseUrl = process.env.TEST_DATABASE_URL;

if (!testDatabaseUrl) {
  console.error(
    'TEST_DATABASE_URL is required, e.g. postgresql://voice:voice@localhost:5435/voice_studio_test?schema=public',
  );
  process.exit(1);
}

const pnpmCli = process.env.npm_execpath;
const isWindows = process.platform === 'win32';

function run(args) {
  const command = pnpmCli ? process.execPath : isWindows ? 'pnpm.cmd' : 'pnpm';
  const finalArgs = pnpmCli ? [pnpmCli, ...args] : args;
  const result = spawnSync(command, finalArgs, {
    stdio: 'inherit',
    shell: !pnpmCli && isWindows,
    env: { ...process.env, DATABASE_URL: testDatabaseUrl },
  });
  if (result.error) {
    console.error(result.error.message);
    process.exit(1);
  }
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}

run(['--filter', '@voice/contracts', 'build']);
run(['--filter', '@voice/engine', 'build']);
run(['--filter', '@voice/db', 'build']);
run(['--filter', '@voice/db', 'exec', 'prisma', 'migrate', 'deploy']);
run([
  '--filter',
  '@voice/api',
  'exec',
  'vitest',
  'run',
  '--config',
  'vitest.integration.config.ts',
]);
