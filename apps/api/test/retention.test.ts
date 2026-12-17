import { describe, expect, it, vi } from 'vitest';

import {
  RetentionService,
  type RetentionStore,
} from '../src/modules/retention/retention-service.js';
import { RetentionScheduler } from '../src/modules/retention/scheduler.js';

const logger = {
  info: () => undefined,
  warn: () => undefined,
  error: () => undefined,
} as never;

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
      skipped: false,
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
    expect(summary.skipped).toBe(false);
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

describe('RetentionScheduler', () => {
  it('emits a structured alert event when a retention run fails', async () => {
    const errorLog = vi.fn();
    const service = {
      run: async () => {
        throw new Error('database unavailable');
      },
    };
    const scheduler = new RetentionScheduler({
      service: service as never,
      intervalMs: 60_000,
      logger: { info: () => undefined, warn: () => undefined, error: errorLog } as never,
    });

    await expect(scheduler.runOnce()).resolves.toBeNull();

    expect(errorLog).toHaveBeenCalledWith(
      expect.objectContaining({ event: 'retention_run_failed', errorType: 'Error' }),
      'retention run failed',
    );
  });

  it('waits for an active retention run before stopping', async () => {
    let releaseRun: () => void = () => {};
    let markStarted: () => void = () => {};
    const started = new Promise<void>((resolve) => {
      markStarted = resolve;
    });
    const pending = new Promise<void>((resolve) => {
      releaseRun = resolve;
    });
    const store: RetentionStore = {
      async countExpiredActiveSessions() {
        markStarted();
        await pending;
        return 0;
      },
      async countStaleSessions() {
        return 0;
      },
      async countStaleAppointments() {
        return 0;
      },
      async expireActiveSessions() {},
      async deleteStaleSessions() {},
      async deleteStaleAppointments() {},
    };
    const service = new RetentionService({
      store,
      transcriptRetentionDays: 30,
      bookingRetentionDays: 90,
    });
    const scheduler = new RetentionScheduler({ service, intervalMs: 60_000, logger });

    const run = scheduler.runOnce();
    await started;
    let drained = false;
    const stopping = scheduler.stop().then(() => {
      drained = true;
    });
    await Promise.resolve();
    expect(drained).toBe(false);

    releaseRun();
    await Promise.all([run, stopping]);
    expect(drained).toBe(true);
  });
});
