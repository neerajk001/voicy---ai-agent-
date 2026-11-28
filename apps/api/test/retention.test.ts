import { describe, expect, it } from 'vitest';

import {
  RetentionService,
  type RetentionStore,
} from '../src/modules/retention/retention-service.js';

function fakeStore(counts: { expired: number; sessions: number; appointments: number }) {
  const calls: string[] = [];
  const store: RetentionStore = {
    async countExpiredActiveSessions() {
      calls.push('countExpiredActiveSessions');
      return counts.expired;
    },
    async countStaleSessions() {
      calls.push('countStaleSessions');
      return counts.sessions;
    },
    async countStaleAppointments() {
      calls.push('countStaleAppointments');
      return counts.appointments;
    },
    async expireActiveSessions() {
      calls.push('expireActiveSessions');
    },
    async deleteStaleSessions() {
      calls.push('deleteStaleSessions');
    },
    async deleteStaleAppointments() {
      calls.push('deleteStaleAppointments');
    },
  };
  return { store, calls };
}

describe('RetentionService', () => {
  it('counts without mutating on a dry run', async () => {
    const { store, calls } = fakeStore({ expired: 2, sessions: 3, appointments: 4 });
    const service = new RetentionService({
      store,
      transcriptRetentionDays: 30,
      bookingRetentionDays: 90,
      now: () => new Date('2026-11-28T00:00:00.000Z'),
    });

    const summary = await service.run({ dryRun: true });

    expect(summary).toEqual({
      dryRun: true,
      expiredSessions: 2,
      deletedSessionsDue: 3,
      deletedAppointmentsDue: 4,
      transcriptRetentionDays: 30,
      bookingRetentionDays: 90,
    });
    expect(calls).toEqual([
      'countExpiredActiveSessions',
      'countStaleSessions',
      'countStaleAppointments',
    ]);
  });

  it('applies expiry and deletions on a real run', async () => {
    const { store, calls } = fakeStore({ expired: 1, sessions: 0, appointments: 0 });
    const service = new RetentionService({
      store,
      transcriptRetentionDays: 30,
      bookingRetentionDays: 90,
    });

    const summary = await service.run({ dryRun: false });

    expect(summary.dryRun).toBe(false);
    expect(calls).toEqual([
      'countExpiredActiveSessions',
      'countStaleSessions',
      'countStaleAppointments',
      'expireActiveSessions',
      'deleteStaleSessions',
      'deleteStaleAppointments',
    ]);
  });
});
