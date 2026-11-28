import { parseLocalDate, type AnalyticsMetrics, type AnalyticsQuery } from '@voice/contracts';

import type { AnalyticsRepository } from '../../adapters/repositories/analytics.js';
import type { AgentsRepository } from '../../adapters/repositories/agents.js';
import { invalidInput, notFound } from '../../errors.js';

const MAX_RANGE_DAYS = 90;

export class AnalyticsService {
  constructor(
    private readonly agents: AgentsRepository,
    private readonly analytics: AnalyticsRepository,
  ) {}

  async get(ownerId: string, agentId: string, query: AnalyticsQuery): Promise<AnalyticsMetrics> {
    const agent = await this.agents.findOwned(ownerId, agentId);
    if (!agent) {
      throw notFound('Agent not found');
    }

    const today = utcDateString(new Date());
    const defaultFrom = offsetDate(today, -(MAX_RANGE_DAYS > 7 ? 7 : MAX_RANGE_DAYS));
    const fromDate = query.from ?? defaultFrom;
    const toDate = query.to ?? today;
    try {
      parseLocalDate(fromDate);
      parseLocalDate(toDate);
    } catch {
      throw invalidInput('Invalid date range');
    }
    if (toDate < fromDate) {
      throw invalidInput('Date range is inverted');
    }
    if (offsetDate(fromDate, MAX_RANGE_DAYS) < toDate) {
      throw invalidInput('Date range must be 90 days or less');
    }

    const from = new Date(`${fromDate}T00:00:00.000Z`);
    const to = new Date(`${offsetDate(toDate, 1)}T00:00:00.000Z`);
    return this.analytics.metrics(agentId, from, to);
  }
}

function utcDateString(date: Date): string {
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-${String(
    date.getUTCDate(),
  ).padStart(2, '0')}`;
}

function offsetDate(date: string, days: number): string {
  const [year, month, day] = date.split('-').map(Number);
  const shifted = new Date(Date.UTC(year ?? 0, (month ?? 1) - 1, (day ?? 1) + days));
  return utcDateString(shifted);
}
