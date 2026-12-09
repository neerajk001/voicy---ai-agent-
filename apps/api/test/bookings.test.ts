import { describe, expect, it } from 'vitest';

import type { AgentsRepository } from '../src/adapters/repositories/agents.js';
import type { AvailabilityExceptionsRepository } from '../src/adapters/repositories/availability-exceptions.js';
import type { BookingsRepository } from '../src/adapters/repositories/bookings.js';
import { BookingsService } from '../src/modules/bookings/bookings-service.js';

describe('BookingsService bulk slot generation', () => {
  it('generates 30-minute slots from configured weekly hours in the agent timezone', async () => {
    const captured: Array<{ startsAt: Date; endsAt: Date }> = [];
    const agents = {
      findOwned: async () => ({
        id: 'agent-1',
        draftConfig: {
          schemaVersion: 1,
          businessName: 'Example',
          systemPrompt: 'Help',
          timezone: 'UTC',
          language: 'en',
          voicePreference: null,
          openingInfo: '09:00–10:00',
          contactInfo: 'Example',
          faqs: [],
          bookingEnabled: true,
          businessProfile: {
            location: 'Online',
            services: [],
            bookingPolicy: '',
            hours: [
              { day: 'Tuesday', open: '09:00', close: '10:00', closed: false },
              { day: 'Wednesday', open: '09:00', close: '10:00', closed: false },
            ],
          },
        },
      }),
    } as unknown as AgentsRepository;
    const bookings = {
      createSlots: async (_agentId: string, slots: typeof captured) => {
        captured.push(...slots);
        return 3;
      },
    } as unknown as BookingsRepository;
    const service = new BookingsService({
      agents,
      bookings,
      now: () => new Date('2026-12-07T08:00:00.000Z'),
    });

    const result = await service.createSlots('owner-1', 'agent-1', {
      from: '2026-12-08',
      to: '2026-12-09',
    });

    expect(result).toEqual({ requested: 4, created: 3, skipped: 1 });
    expect(captured.map((slot) => slot.startsAt.toISOString())).toEqual([
      '2026-12-08T09:00:00.000Z',
      '2026-12-08T09:30:00.000Z',
      '2026-12-09T09:00:00.000Z',
      '2026-12-09T09:30:00.000Z',
    ]);
  });

  it('skips a tenant-scoped blackout date during generation', async () => {
    const created: Array<{ startsAt: Date; endsAt: Date }> = [];
    const agents = {
      findOwned: async () => ({
        id: 'agent-1',
        draftConfig: {
          schemaVersion: 1,
          businessName: 'Example',
          systemPrompt: 'Help',
          timezone: 'UTC',
          language: 'en',
          voicePreference: null,
          openingInfo: '09:00–10:00',
          contactInfo: 'Example',
          faqs: [],
          bookingEnabled: true,
          businessProfile: {
            location: 'Online',
            services: [],
            bookingPolicy: '',
            hours: [
              { day: 'Tuesday', open: '09:00', close: '10:00', closed: false },
              { day: 'Wednesday', open: '09:00', close: '10:00', closed: false },
            ],
          },
        },
      }),
    } as unknown as AgentsRepository;
    const availability = {
      list: async () => [
        {
          id: 'exception-1',
          agentId: 'agent-1',
          localDate: '2026-12-08',
          closed: true,
          open: null,
          close: null,
          reason: 'Holiday',
        },
      ],
    } as unknown as AvailabilityExceptionsRepository;
    const bookings = {
      createSlots: async (_agentId: string, slots: typeof created) => {
        created.push(...slots);
        return slots.length;
      },
    } as unknown as BookingsRepository;
    const service = new BookingsService({
      agents,
      bookings,
      availabilityExceptions: availability,
      now: () => new Date('2026-12-07T08:00:00.000Z'),
    });

    const result = await service.createSlots('owner-1', 'agent-1', {
      from: '2026-12-08',
      to: '2026-12-09',
    });

    expect(result).toEqual({ requested: 2, created: 2, skipped: 0 });
    expect(created[0]?.startsAt.toISOString()).toBe('2026-12-09T09:00:00.000Z');
  });

  it('deletes only slots in the bounded range and reports protected slots', async () => {
    const agents = {
      findOwned: async () => ({
        id: 'agent-1',
        draftConfig: {
          schemaVersion: 1,
          businessName: 'Example',
          systemPrompt: 'Help',
          timezone: 'UTC',
          language: 'en',
          voicePreference: null,
          openingInfo: '09:00–10:00',
          contactInfo: 'Example',
          faqs: [],
          bookingEnabled: true,
          businessProfile: { location: 'Online', services: [], bookingPolicy: '', hours: [] },
        },
      }),
    } as unknown as AgentsRepository;
    let received: { from: Date; to: Date } | null = null;
    const bookings = {
      deleteSlots: async (_agentId: string, from: Date, to: Date) => {
        received = { from, to };
        return { deleted: 3, total: 5 };
      },
    } as unknown as BookingsRepository;
    const service = new BookingsService({
      agents,
      bookings,
      now: () => new Date('2026-12-07T08:00:00.000Z'),
    });

    await expect(
      service.deleteSlots('owner-1', 'agent-1', { from: '2026-12-08', to: '2026-12-09' }),
    ).resolves.toEqual({ deleted: 3, skipped: 2 });
    expect(received).toEqual({
      from: new Date('2026-12-08T00:00:00.000Z'),
      to: new Date('2026-12-10T00:00:00.000Z'),
    });
  });
});
