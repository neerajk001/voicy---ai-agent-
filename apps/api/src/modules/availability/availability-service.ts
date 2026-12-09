import {
  addLocalDays,
  availabilityExceptionSchema,
  todayInTimeZone,
  type AvailabilityException,
  type CreateAvailabilityExceptionRequest,
} from '@voice/contracts';

import type { AvailabilityExceptionsRepository } from '../../adapters/repositories/availability-exceptions.js';
import type { AgentsRepository } from '../../adapters/repositories/agents.js';
import { HttpError, invalidInput, notFound } from '../../errors.js';

const MAX_AHEAD_DAYS = 90;

export class AvailabilityService {
  constructor(
    private readonly agents: AgentsRepository,
    private readonly exceptions: AvailabilityExceptionsRepository,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async list(ownerId: string, agentId: string): Promise<AvailabilityException[]> {
    const agent = await this.agents.findOwned(ownerId, agentId);
    if (!agent) throw notFound('Agent not found');
    const timezone = getTimezone(agent.draftConfig);
    const from = todayInTimeZone(timezone, this.now());
    const to = addLocalDays(from, MAX_AHEAD_DAYS);
    const exceptions = await this.exceptions.list(agentId, from, to);
    return exceptions.map(toDto);
  }

  async create(
    ownerId: string,
    agentId: string,
    input: CreateAvailabilityExceptionRequest,
  ): Promise<AvailabilityException> {
    const agent = await this.agents.findOwned(ownerId, agentId);
    if (!agent) throw notFound('Agent not found');
    const timezone = getTimezone(agent.draftConfig);
    const today = todayInTimeZone(timezone, this.now());
    if (input.localDate < today || input.localDate > addLocalDays(today, MAX_AHEAD_DAYS)) {
      throw invalidInput('Availability exceptions must be within the next 90 days');
    }
    const parsed = availabilityExceptionSchema.safeParse(input);
    if (!parsed.success) throw invalidInput('Invalid availability exception');
    const created = await this.exceptions.create(agentId, parsed.data);
    if (!created) {
      throw new HttpError(
        409,
        'CONFLICT',
        'An availability exception already exists for that date',
      );
    }
    return toDto(created);
  }

  async delete(ownerId: string, agentId: string, exceptionId: string): Promise<void> {
    const agent = await this.agents.findOwned(ownerId, agentId);
    if (!agent) throw notFound('Agent not found');
    const deleted = await this.exceptions.delete(agentId, exceptionId);
    if (!deleted) throw notFound('Availability exception not found');
  }
}

function getTimezone(config: unknown): string {
  if (typeof config !== 'object' || config === null || !('timezone' in config)) {
    throw invalidInput('Agent timezone is missing');
  }
  const timezone = (config as { timezone?: unknown }).timezone;
  if (typeof timezone !== 'string') throw invalidInput('Agent timezone is invalid');
  return timezone;
}

function toDto(value: {
  id: string;
  localDate: string;
  closed: boolean;
  open: string | null;
  close: string | null;
  reason: string | null;
}): AvailabilityException {
  return {
    id: value.id,
    localDate: value.localDate,
    closed: value.closed,
    open: value.open,
    close: value.close,
    reason: value.reason,
  };
}
