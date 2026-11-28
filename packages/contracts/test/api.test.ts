import { describe, expect, it } from 'vitest';

import { apiErrorSchema, healthResponseSchema, notFoundErrorSchema } from '../src/index.js';

describe('healthResponseSchema', () => {
  it('accepts the canonical health payload', () => {
    expect(healthResponseSchema.parse({ status: 'ok' })).toEqual({ status: 'ok' });
  });

  it('rejects unknown status values', () => {
    expect(() => healthResponseSchema.parse({ status: 'degraded' })).toThrow();
  });
});

describe('apiErrorSchema', () => {
  it('accepts a canonical error envelope', () => {
    const parsed = apiErrorSchema.parse({
      error: { code: 'INVALID_INPUT', message: 'Bad request', requestId: 'req_1' },
    });
    expect(parsed.error.code).toBe('INVALID_INPUT');
  });

  it('requires a request id', () => {
    expect(() =>
      apiErrorSchema.parse({ error: { code: 'INVALID_INPUT', message: 'Bad request' } }),
    ).toThrow();
  });

  it('rejects negative retry hints', () => {
    expect(() =>
      apiErrorSchema.parse({
        error: {
          code: 'RATE_LIMIT',
          message: 'Slow down',
          requestId: 'req_1',
          retryAfterSeconds: -1,
        },
      }),
    ).toThrow();
  });

  it('narrows NOT_FOUND envelopes', () => {
    const parsed = notFoundErrorSchema.parse({
      error: { code: 'NOT_FOUND', message: 'Route not found', requestId: 'req_1' },
    });
    expect(parsed.error.code).toBe('NOT_FOUND');
  });
});
