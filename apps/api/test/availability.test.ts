import { describe, expect, it } from 'vitest';

import type { AgentsRepository } from '../src/adapters/repositories/agents.js';
import type {
  AvailabilityExceptionRecord,
  AvailabilityExceptionsRepository,
} from '../src/adapters/repositories/availability-exceptions.js';
import { AvailabilityService } from '../src/modules/availability/availability-service.js';

const agent = {
  id: 'agent-1',
  draftConfig: { timezone: 'UTC' },
};

describe('AvailabilityService', () => {
  it('creates and lists a future blackout within the planning horizon', async () => {
    const records: AvailabilityExceptionRecord[] = [];
    const exceptions = {
      list: async () => records,
      create: async (
        _agentId: string,
        input: Omit<AvailabilityExceptionRecord, 'id' | 'agentId'>,
      ) => {
        const created = { id: 'exception-1', agentId: 'agent-1', ...input };
        records.push(created);
        return created;
      },
      delete: async () => true,
    } as unknown as AvailabilityExceptionsRepository;
    const agents = { findOwned: async () => agent } as unknown as AgentsRepository;
    const service = new AvailabilityService(
      agents,
      exceptions,
      () => new Date('2026-12-07T08:00:00.000Z'),
    );

    const created = await service.create('owner-1', 'agent-1', {
      localDate: '2026-12-25',
      closed: true,
      open: null,
      close: null,
      reason: 'Holiday',
    });

    expect(created).toMatchObject({ id: 'exception-1', localDate: '2026-12-25', closed: true });
    await expect(service.list('owner-1', 'agent-1')).resolves.toHaveLength(1);
  });

  it('rejects an exception outside the 90-day horizon', async () => {
    const exceptions = {
      list: async () => [],
      create: async () => null,
      delete: async () => false,
    } as unknown as AvailabilityExceptionsRepository;
    const agents = { findOwned: async () => agent } as unknown as AgentsRepository;
    const service = new AvailabilityService(
      agents,
      exceptions,
      () => new Date('2026-12-07T08:00:00.000Z'),
    );

    await expect(
      service.create('owner-1', 'agent-1', {
        localDate: '2027-12-25',
        closed: true,
        open: null,
        close: null,
        reason: null,
      }),
    ).rejects.toMatchObject({ code: 'INVALID_INPUT' });
  });
});
