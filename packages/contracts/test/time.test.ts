import { describe, expect, it } from 'vitest';

import {
  addLocalDays,
  checkAvailabilityArgsSchema,
  localDateRangeUtc,
  localDateStartUtc,
  localDateTimeToUtc,
  proposeAppointmentArgsSchema,
  todayInTimeZone,
} from '../src/index.js';

describe('timezone helpers', () => {
  it('maps a local date start to UTC in a fixed-offset zone', () => {
    const start = localDateStartUtc('2026-01-01', 'Asia/Kolkata');
    expect(start.toISOString()).toBe('2025-12-31T18:30:00.000Z');

    const range = localDateRangeUtc('2026-01-01', 'Asia/Kolkata');
    expect(range.start.toISOString()).toBe('2025-12-31T18:30:00.000Z');
    expect(range.end.toISOString()).toBe('2026-01-01T18:30:00.000Z');
  });

  it('handles a DST transition day in New York', () => {
    const range = localDateRangeUtc('2026-03-08', 'America/New_York');
    expect(range.start.toISOString()).toBe('2026-03-08T05:00:00.000Z');
    expect(range.end.toISOString()).toBe('2026-03-09T04:00:00.000Z');
    expect(localDateTimeToUtc('2026-03-08T09:00', 'America/New_York').toISOString()).toBe(
      '2026-03-08T13:00:00.000Z',
    );
  });

  it('rejects nonexistent spring-forward times and chooses the first fall-back occurrence', () => {
    expect(() => localDateTimeToUtc('2026-03-08T02:30', 'America/New_York')).toThrow(
      'Local date time does not exist',
    );
    expect(localDateTimeToUtc('2026-11-01T01:30', 'America/New_York').toISOString()).toBe(
      '2026-11-01T05:30:00.000Z',
    );
  });

  it('rejects invalid calendar dates', () => {
    expect(() => localDateStartUtc('2026-02-30', 'UTC')).toThrow();
    expect(() => localDateStartUtc('not-a-date', 'UTC')).toThrow();
  });

  it('computes local today and day offsets', () => {
    const now = new Date('2026-11-24T20:00:00.000Z');
    expect(todayInTimeZone('Asia/Kolkata', now)).toBe('2026-11-25');
    expect(addLocalDays('2026-12-31', 1)).toBe('2027-01-01');
  });
});

describe('tool argument schemas', () => {
  it('validates availability dates', () => {
    expect(checkAvailabilityArgsSchema.safeParse({ date: '2026-11-25' }).success).toBe(true);
    expect(checkAvailabilityArgsSchema.safeParse({ date: '2026-13-01' }).success).toBe(false);
    expect(checkAvailabilityArgsSchema.safeParse({ date: '25-11-2026' }).success).toBe(false);
  });

  it('validates appointment proposals', () => {
    expect(
      proposeAppointmentSchemaParse({
        slotId: '7d444840-9dc0-11d1-b245-5ffdce74fad2',
        customerName: 'Asha',
      }),
    ).toBe(true);
    expect(
      proposeAppointmentSchemaParse({
        slotId: '7d444840-9dc0-11d1-b245-5ffdce74fad2',
        customerName: 'A',
      }),
    ).toBe(false);
    expect(
      proposeAppointmentSchemaParse({
        slotId: '7d444840-9dc0-11d1-b245-5ffdce74fad2',
        customerName: 'Bad\u0000Name',
      }),
    ).toBe(false);
  });
});

function proposeAppointmentSchemaParse(value: unknown): boolean {
  return proposeAppointmentArgsSchema.safeParse(value).success;
}
