import { describe, expect, it } from 'vitest';

import {
  apiErrorSchema,
  availabilityExceptionSchema,
  bulkCreateSlotsRequestSchema,
  confirmOfferRequestSchema,
  healthResponseSchema,
  notFoundErrorSchema,
  updateAgentRequestSchema,
} from '../src/index.js';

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

describe('confirmOfferRequestSchema', () => {
  it('accepts an email or phone contact', () => {
    expect(
      confirmOfferRequestSchema.parse({ confirmed: true, customerEmail: 'asha@example.com' }),
    ).toMatchObject({ confirmed: true, customerEmail: 'asha@example.com' });
    expect(
      confirmOfferRequestSchema.parse({ confirmed: true, customerPhone: '+1 555 555 0100' }),
    ).toMatchObject({ confirmed: true, customerPhone: '+1 555 555 0100' });
    expect(
      confirmOfferRequestSchema.parse({ confirmed: true, customerTimeZone: 'Asia/Kolkata' }),
    ).toMatchObject({ confirmed: true, customerTimeZone: 'Asia/Kolkata' });
  });

  it('rejects malformed contact details and unknown fields', () => {
    expect(() =>
      confirmOfferRequestSchema.parse({ confirmed: true, customerEmail: 'not-an-email' }),
    ).toThrow();
    expect(() =>
      confirmOfferRequestSchema.parse({ confirmed: true, customerPhone: 'abc' }),
    ).toThrow();
    expect(() =>
      confirmOfferRequestSchema.parse({ confirmed: true, customerTimeZone: 'Not/AZone' }),
    ).toThrow();
    expect(() => confirmOfferRequestSchema.parse({ confirmed: true, extra: 'nope' })).toThrow();
  });
});

describe('updateAgentRequestSchema', () => {
  it('accepts a revision token for optimistic concurrency', () => {
    expect(
      updateAgentRequestSchema.parse({
        name: 'Receptionist',
        expectedUpdatedAt: '2026-12-07T16:00:00.000Z',
      }),
    ).toMatchObject({ expectedUpdatedAt: '2026-12-07T16:00:00.000Z' });
  });

  it('rejects an invalid revision token', () => {
    expect(() =>
      updateAgentRequestSchema.parse({ name: 'Receptionist', expectedUpdatedAt: 'nope' }),
    ).toThrow();
  });
});

describe('bulkCreateSlotsRequestSchema', () => {
  it('accepts an ordered local date range', () => {
    expect(bulkCreateSlotsRequestSchema.parse({ from: '2026-12-08', to: '2026-12-10' })).toEqual({
      from: '2026-12-08',
      to: '2026-12-10',
    });
  });

  it('rejects an inverted date range', () => {
    expect(() =>
      bulkCreateSlotsRequestSchema.parse({ from: '2026-12-10', to: '2026-12-08' }),
    ).toThrow();
  });
});

describe('availabilityExceptionSchema', () => {
  it('accepts a closed date and custom exception hours', () => {
    expect(
      availabilityExceptionSchema.parse({
        localDate: '2026-12-25',
        closed: true,
        open: null,
        close: null,
        reason: 'Holiday',
      }),
    ).toMatchObject({ closed: true });
    expect(
      availabilityExceptionSchema.parse({
        localDate: '2026-12-24',
        closed: false,
        open: '10:00',
        close: '14:00',
        reason: null,
      }),
    ).toMatchObject({ open: '10:00', close: '14:00' });
  });

  it('rejects incomplete or inverted exception hours', () => {
    expect(() =>
      availabilityExceptionSchema.parse({
        localDate: '2026-12-24',
        closed: false,
        open: null,
        close: null,
        reason: null,
      }),
    ).toThrow();
    expect(() =>
      availabilityExceptionSchema.parse({
        localDate: '2026-12-24',
        closed: false,
        open: '15:00',
        close: '10:00',
        reason: null,
      }),
    ).toThrow();
  });
});
