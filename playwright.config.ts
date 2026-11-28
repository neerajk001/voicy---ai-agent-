import { defineConfig } from '@playwright/test';
import { resolve } from 'node:path';

const testDatabaseUrl = process.env.TEST_DATABASE_URL;
if (!testDatabaseUrl) {
  throw new Error('TEST_DATABASE_URL is required for E2E tests');
}

export default defineConfig({
  testDir: './tests/e2e',
  timeout: 60_000,
  fullyParallel: false,
  retries: 0,
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:3000',
    trace: 'retain-on-failure',
    permissions: ['microphone'],
    launchOptions: {
      args: [
        '--use-fake-ui-for-media-stream',
        '--use-fake-device-for-media-stream',
        `--use-file-for-fake-audio-capture=${resolve('tests/e2e/fixtures/fake-audio.wav')}`,
      ],
    },
  },
  webServer: [
    {
      command: 'node dist/server.js',
      cwd: 'apps/api',
      url: 'http://localhost:4000/healthz',
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
      env: {
        NODE_ENV: 'test',
        AUTH_MODE: 'test',
        PORT: '4000',
        APP_ORIGIN: 'http://localhost:3000',
        DATABASE_URL: testDatabaseUrl,
        AI_MODE: 'mock',
        PUBLIC_ENABLED: 'true',
        RATE_LIMIT_HMAC_SECRET: 'e2e-hmac-secret-0123456789abcdef',
      },
    },
    {
      command: 'node node_modules/next/dist/bin/next start -p 3000',
      cwd: 'apps/web',
      url: 'http://localhost:3000',
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
      env: {
        API_INTERNAL_URL: 'http://localhost:4000',
      },
    },
  ],
});
