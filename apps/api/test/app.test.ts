import pino from 'pino';
import request from 'supertest';
import { describe, expect, it } from 'vitest';

import { notFoundErrorSchema } from '@voice/contracts';

import { createApp } from '../src/app.js';

const silentLogger = pino({ level: 'silent' });

function buildApp(readiness: () => Promise<boolean>) {
  return createApp({ readiness, logger: silentLogger });
}

describe('GET /healthz', () => {
  it('returns ok and a request id header', async () => {
    const response = await request(buildApp(async () => true)).get('/healthz');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: 'ok' });
    expect(response.headers['x-request-id']).toBeTruthy();
  });

  it('echoes a caller-supplied request id', async () => {
    const response = await request(buildApp(async () => true))
      .get('/healthz')
      .set('x-request-id', 'req-test-1');

    expect(response.headers['x-request-id']).toBe('req-test-1');
  });
});

describe('trust proxy', () => {
  it('is disabled by default and configurable', () => {
    expect(buildApp(async () => true).get('trust proxy')).toBe(false);

    const trusted = createApp({
      readiness: async () => true,
      logger: silentLogger,
      trustProxy: 1,
    });
    expect(trusted.get('trust proxy')).toBe(1);
  });
});

describe('GET /readyz', () => {
  it('returns 200 when the readiness check passes', async () => {
    const response = await request(buildApp(async () => true)).get('/readyz');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: 'ok' });
  });

  it('returns 503 when the readiness check fails', async () => {
    const response = await request(buildApp(async () => false)).get('/readyz');

    expect(response.status).toBe(503);
    expect(response.body).toEqual({ status: 'unavailable' });
  });

  it('returns 503 when the readiness check throws', async () => {
    const response = await request(
      buildApp(async () => {
        throw new Error('database unavailable');
      }),
    ).get('/readyz');

    expect(response.status).toBe(503);
  });
});

describe('unknown routes', () => {
  it('returns a canonical NOT_FOUND envelope that matches the request id header', async () => {
    const response = await request(buildApp(async () => true)).get('/api/v1/nope');

    expect(response.status).toBe(404);
    const parsed = notFoundErrorSchema.parse(response.body);
    expect(parsed.error.requestId).toBe(response.headers['x-request-id']);
  });
});
