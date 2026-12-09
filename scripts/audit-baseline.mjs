import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const outputDir = join(root, 'tests', 'baseline');
const runGates = process.argv.includes('--gates');

function executable(name, cwd = root) {
  if (process.platform !== 'win32') {
    return join(cwd, 'node_modules', '.bin', name);
  }
  const candidates = [
    join(cwd, 'node_modules', '.bin', `${name}.cmd`),
    join(cwd, 'node_modules', '.bin', `${name}.CMD`),
    join(root, 'node_modules', '.bin', `${name}.cmd`),
    join(root, 'node_modules', '.bin', `${name}.CMD`),
  ];
  return candidates.find((candidate) => existsSync(candidate)) ?? candidates[0];
}

function run(label, command, args, cwd = root) {
  const result = spawnSync(command, args, {
    cwd,
    encoding: 'utf8',
    shell: process.platform === 'win32',
    env: { ...process.env },
  });
  return {
    label,
    command: [command, ...args].join(' '),
    status: result.status,
    passed: result.status === 0,
    output: `${result.stdout ?? ''}${result.stderr ?? ''}`.slice(-4_000),
    error: result.error?.message ?? null,
  };
}

function skip(label, reason) {
  return {
    label,
    command: null,
    status: null,
    passed: false,
    skipped: true,
    output: reason,
    error: null,
  };
}

const evidence = [
  run('node-version', process.execPath, ['--version']),
  run('pnpm-version', process.platform === 'win32' ? 'pnpm.cmd' : 'pnpm', ['--version']),
  run('git-revision', 'git', ['rev-parse', '--short', 'HEAD']),
  run('git-diff-check', 'git', ['diff', '--check']),
];

if (runGates) {
  const tsc = executable('tsc');
  const contractsDir = join(root, 'packages', 'contracts');
  const engineDir = join(root, 'packages', 'voice-engine');
  const apiDir = join(root, 'apps', 'api');
  const webDir = join(root, 'apps', 'web');
  evidence.push(
    run('format-check', executable('prettier'), ['--check', '.']),
    run('lint', executable('eslint'), ['.']),
    run('contracts-typecheck', tsc, ['-p', 'packages/contracts/tsconfig.json', '--noEmit']),
    run('engine-typecheck', tsc, ['-p', 'packages/voice-engine/tsconfig.json', '--noEmit']),
    run('database-typecheck', tsc, ['-p', 'packages/database/tsconfig.json', '--noEmit']),
    run('api-typecheck', tsc, ['-p', 'apps/api/tsconfig.json', '--noEmit']),
    run('web-typecheck', tsc, ['-p', 'apps/web/tsconfig.json', '--noEmit']),
    run('contracts-tests', executable('vitest', contractsDir), ['run'], contractsDir),
    run('engine-tests', executable('vitest', engineDir), ['run'], engineDir),
    run(
      'api-unit-tests',
      executable('vitest', apiDir),
      ['run', '--config', 'vitest.config.ts'],
      apiDir,
    ),
    run('web-tests', executable('vitest', webDir), ['run'], webDir),
    evidence.find((entry) => entry.label === 'pnpm-version')?.passed
      ? run('build', executable('turbo'), ['run', 'build'])
      : skip(
          'build',
          'Not run because the pinned pnpm bootstrap failed; running Turbo would repeat the package-manager EPERM failure.',
        ),
    skip(
      'integration-and-evaluation',
      'Not run by the baseline because they migrate/use TEST_DATABASE_URL; use the isolated-database integration/evaluation workflow.',
    ),
    skip(
      'e2e',
      'Not run by the baseline because E2E starts API/web services and requires an isolated TEST_DATABASE_URL and Playwright browser.',
    ),
  );
}

const report = {
  generatedAt: new Date().toISOString(),
  repository: root,
  mode: runGates ? 'local-gates' : 'evidence-only',
  evidence,
  passed: evidence.filter((entry) => entry.passed).length,
  failed: evidence.filter((entry) => !entry.passed && !entry.skipped).length,
  skipped: evidence.filter((entry) => entry.skipped).length,
};

mkdirSync(outputDir, { recursive: true });
writeFileSync(join(outputDir, 'report.json'), `${JSON.stringify(report, null, 2)}\n`, 'utf8');
writeFileSync(
  join(outputDir, 'report.md'),
  [
    '# Voice Studio baseline audit',
    '',
    `Generated: ${report.generatedAt}`,
    `Mode: ${report.mode}`,
    `Result: ${report.passed} passed, ${report.failed} failed, ${report.skipped} skipped`,
    '',
    '| Check | Result | Command |',
    '|---|---|---|',
    ...evidence.map(
      (entry) =>
        `| ${entry.label} | ${entry.skipped ? 'SKIP' : entry.passed ? 'PASS' : 'FAIL'} | ${entry.command ? `\`${entry.command}\`` : entry.output} |`,
    ),
    '',
    'This report contains command outcomes only; it does not prove live authentication, provider, deployment, HTTPS, or backup/restore readiness.',
    '',
  ].join('\n'),
  'utf8',
);

console.log(`Baseline audit: ${report.passed}/${evidence.length} checks passed.`);
process.exit(report.failed === 0 ? 0 : 1);
