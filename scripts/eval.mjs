import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const tmpDir = join(root, 'tests', 'evals', 'tmp');
const reportDir = join(root, 'tests', 'evals');
const testDatabaseUrl = process.env.TEST_DATABASE_URL;

if (!testDatabaseUrl) {
  console.error(
    'TEST_DATABASE_URL is required, e.g. postgresql://voice:voice@localhost:5435/voice_studio_test?schema=public',
  );
  process.exit(1);
}

mkdirSync(tmpDir, { recursive: true });
const pnpmCli = process.env.npm_execpath;
const isWindows = process.platform === 'win32';

function run(args, env = {}) {
  const command = pnpmCli ? process.execPath : isWindows ? 'pnpm.cmd' : 'pnpm';
  const finalArgs = pnpmCli ? [pnpmCli, ...args] : args;
  const result = spawnSync(command, finalArgs, {
    cwd: root,
    stdio: 'inherit',
    shell: !pnpmCli && isWindows,
    env: { ...process.env, ...env },
  });
  if (result.error) {
    console.error(result.error.message);
    process.exit(1);
  }
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}

function vitest(pkg, configArgs, outputName, env = {}) {
  run(
    [
      '--filter',
      pkg,
      'exec',
      'vitest',
      'run',
      ...configArgs,
      '--reporter=json',
      '--outputFile',
      join(tmpDir, outputName),
    ],
    env,
  );
}

run(['--filter', '@voice/contracts', 'build']);
run(['--filter', '@voice/engine', 'build']);
run(['--filter', '@voice/db', 'build']);
run(['--filter', '@voice/db', 'exec', 'prisma', 'migrate', 'deploy'], {
  DATABASE_URL: testDatabaseUrl,
});

vitest('@voice/contracts', [], 'contracts.json');
vitest('@voice/engine', [], 'engine.json');
vitest('@voice/web', [], 'web.json');
vitest('@voice/api', ['--config', 'vitest.config.ts'], 'api-unit.json');
vitest('@voice/api', ['--config', 'vitest.integration.config.ts'], 'api-integration.json', {
  DATABASE_URL: testDatabaseUrl,
  TEST_DATABASE_URL: testDatabaseUrl,
});

const results = [];
for (const file of [
  'contracts.json',
  'engine.json',
  'web.json',
  'api-unit.json',
  'api-integration.json',
]) {
  const parsed = JSON.parse(readFileSync(join(tmpDir, file), 'utf8'));
  for (const suite of parsed.testResults ?? []) {
    for (const assertion of suite.assertionResults ?? []) {
      results.push({
        title: `${assertion.title ?? ''} ${assertion.fullName ?? ''}`.trim(),
        status: assertion.status,
      });
    }
  }
}

const catalog = JSON.parse(readFileSync(join(reportDir, 'cases.json'), 'utf8'));
const reportCases = catalog.cases.map((entry) => {
  const matched = [];
  let status = 'pass';
  for (const needle of entry.coveredBy) {
    const hits = results.filter((result) => result.title.includes(needle));
    if (hits.length === 0) {
      status = 'fail';
      matched.push({ needle, tests: [], reason: 'not covered by any test' });
      continue;
    }
    const failed = hits.some((hit) => hit.status !== 'passed');
    if (failed) {
      status = 'fail';
    }
    matched.push({ needle, tests: hits.map((hit) => `${hit.status}: ${hit.title}`) });
  }
  return {
    id: entry.id,
    description: entry.description,
    status,
    matched,
  };
});

const passed = reportCases.filter((entry) => entry.status === 'pass').length;
const summary = {
  generatedAt: new Date().toISOString(),
  mode: 'deterministic mock (no live providers)',
  totalCases: reportCases.length,
  passed,
  failed: reportCases.length - passed,
  totalTestsObserved: results.length,
};
writeFileSync(
  join(reportDir, 'report.json'),
  `${JSON.stringify({ summary, cases: reportCases }, null, 2)}\n`,
  'utf8',
);

const markdown = [
  '# Deterministic evaluation report',
  '',
  `Generated: ${summary.generatedAt}`,
  '',
  `Mode: ${summary.mode}`,
  '',
  `Cases: ${summary.totalCases} total, ${summary.passed} passed, ${summary.failed} failed`,
  '',
  `Tests observed: ${summary.totalTestsObserved}`,
  '',
  '| Case | Status | Description | Tests matched |',
  '|---|---|---|---|',
  ...reportCases.map((entry) => {
    const tests = entry.matched
      .flatMap((match) => match.tests)
      .map((test) => test.replaceAll('|', '\\|'))
      .join('<br>');
    return `| ${entry.id} | ${entry.status} | ${entry.description.replaceAll('|', '\\|')} | ${tests || '—'} |`;
  }),
  '',
  'This report reflects deterministic mock/integration tests only. It is not a live-model or',
  'speech-recognition accuracy measurement.',
  '',
].join('\n');
writeFileSync(join(reportDir, 'report.md'), markdown, 'utf8');

process.stdout.write(
  `Eval complete: ${summary.passed}/${summary.totalCases} cases passed (${summary.totalTestsObserved} tests observed).\n`,
);
for (const entry of reportCases.filter((item) => item.status === 'fail')) {
  process.stdout.write(`FAILED ${entry.id}: ${entry.description}\n`);
}
process.exit(summary.failed === 0 ? 0 : 1);
