import { describe, expect, it } from 'vitest';

import type { AgentsRepository } from '../src/adapters/repositories/agents.js';
import { AgentsService } from '../src/modules/agents/agents-service.js';

describe('AgentsService', () => {
  it('turns a stale draft revision into an actionable conflict', async () => {
    const agents = {
      updateDraft: async () => 'conflict' as const,
    } as unknown as AgentsRepository;
    const sessions = {} as never;
    const service = new AgentsService({
      agents,
      sessions,
      maxAgentsPerOwner: 5,
      sessionTtlSeconds: 300,
      maxTurnsPerSession: 20,
    });

    await expect(
      service.updateAgent('owner-1', 'agent-1', {
        name: 'Updated name',
        expectedUpdatedAt: '2026-12-07T16:00:00.000Z',
      }),
    ).rejects.toMatchObject({
      status: 409,
      code: 'AGENT_CONFLICT',
    });
  });
});
