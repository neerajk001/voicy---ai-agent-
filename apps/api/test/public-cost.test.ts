import { describe, expect, it, vi } from 'vitest';

import { PublicService } from '../src/modules/public/public-service.js';

describe('public turn accounting integration', () => {
  it('delegates spend configuration and passes tenant identity into shared session accounting', async () => {
    const assertSpendConfigured = vi.fn();
    const submitPublicTurn = vi.fn().mockResolvedValue({ cached: false });
    const service = new PublicService({
      agents: {} as never,
      sessions: {} as never,
      usage: {} as never,
      sessionsService: { assertSpendConfigured, submitPublicTurn } as never,
      bookingsService: {} as never,
      publicEnabled: true,
      hmacSecret: 'unit-test-secret-that-is-long-enough',
      sessionTtlSeconds: 900,
      maxTurnsPerSession: 10,
      ipStartsPer10Min: 5,
      ipTurnsPerDay: 100,
      agentTurnsPerDay: 100,
      ownerTurnsPerDay: 100,
      bookingConfirmsPerDay: 10,
      appointmentActionsPer10Min: 10,
      globalTurnsPerDay: 1_000,
      now: () => new Date('2026-12-09T12:00:00.000Z'),
    });
    const session = {
      id: 'session-1',
      tokenHash: 'token-hash',
      agentId: 'agent-1',
      ownerId: 'owner-1',
    } as never;

    await service.submitTurn(session, '192.0.2.1', 'turn-1', { kind: 'text', text: 'hello' });

    expect(assertSpendConfigured).toHaveBeenCalledWith('public');
    expect(submitPublicTurn).toHaveBeenCalledWith(
      'session-1',
      'token-hash',
      'owner-1',
      expect.arrayContaining([
        expect.objectContaining({ scopeKey: 'public-owner:owner-1', limit: 100 }),
        expect.objectContaining({ scopeKey: 'global', limit: 1_000 }),
      ]),
      'turn-1',
      { kind: 'text', text: 'hello' },
      undefined,
      undefined,
    );
  });
});
