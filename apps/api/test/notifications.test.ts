import { describe, expect, it, vi } from 'vitest';

import {
  AppointmentNotificationScheduler,
  PrismaAppointmentNotificationRepository,
  type AppointmentNotificationRecord,
  type AppointmentNotificationRepository,
  type EmailMessage,
  type EmailProvider,
} from '../src/adapters/repositories/appointment-notifications.js';

const logger = {
  info: () => undefined,
  warn: () => undefined,
  error: () => undefined,
} as never;

function notification(overrides: Partial<AppointmentNotificationRecord> = {}) {
  return {
    id: 'notification-1',
    claimToken: 'claim-1',
    appointmentId: 'appointment-1',
    type: 'CONFIRMATION',
    attempts: 1,
    customerEmail: 'visitor@example.test',
    customerName: 'Visitor',
    appointmentStatus: 'CONFIRMED',
    startsAt: new Date('2026-12-08T10:00:00.000Z'),
    endsAt: new Date('2026-12-08T10:30:00.000Z'),
    customerTimeZone: 'UTC',
    ...overrides,
  } satisfies AppointmentNotificationRecord;
}

function repository(items: AppointmentNotificationRecord[]): AppointmentNotificationRepository & {
  sent: string[];
  skipped: string[];
  failed: string[];
  failureDetails: string[];
} {
  return {
    sent: [],
    skipped: [],
    failed: [],
    failureDetails: [],
    async claimDue() {
      return items;
    },
    async markSent(id) {
      this.sent.push(id);
    },
    async markFailed(id, _claimToken, _attempts, error) {
      this.failed.push(id);
      this.failureDetails.push(error);
    },
    async markSkipped(id) {
      this.skipped.push(id);
    },
  };
}

class CaptureProvider implements EmailProvider {
  readonly messages: EmailMessage[] = [];

  async send(message: EmailMessage): Promise<void> {
    this.messages.push(message);
  }
}

describe('AppointmentNotificationScheduler', () => {
  it('delivers due email notifications without exposing appointment data in logs', async () => {
    const repo = repository([notification({ customerTimeZone: 'America/Los_Angeles' })]);
    const provider = new CaptureProvider();
    const scheduler = new AppointmentNotificationScheduler({
      repository: repo,
      provider,
      intervalMs: 60_000,
      logger,
      now: () => new Date('2026-12-07T10:00:00.000Z'),
    });

    await expect(scheduler.runOnce()).resolves.toBe(1);
    expect(repo.sent).toEqual(['notification-1']);
    expect(provider.messages[0]).toMatchObject({
      to: 'visitor@example.test',
      subject: 'Appointment confirmed',
    });
    expect(provider.messages[0]?.text).toContain('2:00 AM');
    expect(provider.messages[0]?.text).toContain('(America/Los_Angeles)');
  });

  it('uses UTC when a legacy notification has no customer timezone', async () => {
    const repo = repository([notification({ customerTimeZone: null })]);
    const provider = new CaptureProvider();
    const scheduler = new AppointmentNotificationScheduler({
      repository: repo,
      provider,
      intervalMs: 60_000,
      logger,
    });

    await scheduler.runOnce();

    expect(provider.messages[0]?.text).toContain('10:00 AM');
    expect(provider.messages[0]?.text).toContain('(UTC)');
  });

  it('skips notifications when only a phone contact was collected', async () => {
    const repo = repository([notification({ customerEmail: null })]);
    const provider = new CaptureProvider();
    const scheduler = new AppointmentNotificationScheduler({
      repository: repo,
      provider,
      intervalMs: 60_000,
      logger,
    });

    await expect(scheduler.runOnce()).resolves.toBe(1);
    expect(repo.skipped).toEqual(['notification-1']);
    expect(provider.messages).toHaveLength(0);
  });

  it('records provider failures for bounded retry handling', async () => {
    const repo = repository([notification({ attempts: 2 })]);
    const errorLog = vi.fn();
    const provider: EmailProvider = {
      send: async () => {
        throw new Error('SMTP_PASSWORD=do-not-log');
      },
    };
    const scheduler = new AppointmentNotificationScheduler({
      repository: repo,
      provider,
      intervalMs: 60_000,
      logger: { info: () => undefined, warn: () => undefined, error: errorLog } as never,
    });

    await expect(scheduler.runOnce()).resolves.toBe(1);
    expect(repo.failed).toEqual(['notification-1']);
    expect(repo.failureDetails).toEqual(['email provider failure (Error)']);
    expect(errorLog).toHaveBeenCalledWith(
      expect.objectContaining({
        event: 'appointment_notification_failed',
        notificationId: 'notification-1',
        failureCode: 'Error',
      }),
      'appointment notification delivery failed',
    );
    expect(JSON.stringify(errorLog.mock.calls)).not.toContain('do-not-log');
  });

  it('contains repository failures so a scheduler tick does not reject unhandled', async () => {
    const brokenRepo = {
      ...repository([]),
      claimDue: async () => {
        throw new Error('database unavailable');
      },
    } satisfies AppointmentNotificationRepository;
    const scheduler = new AppointmentNotificationScheduler({
      repository: brokenRepo,
      provider: new CaptureProvider(),
      intervalMs: 60_000,
      logger,
    });

    await expect(scheduler.runOnce()).resolves.toBe(0);
  });

  it('reclaims expired processing leases with a new fencing token', async () => {
    const calls: Array<{ sql: string; values: unknown[] }> = [];
    const updates: unknown[] = [];
    const tx = {
      appointmentNotification: {
        updateMany: async (args: unknown) => {
          updates.push(args);
          return { count: 1 };
        },
      },
      $queryRaw: async (query: { sql: string; values: unknown[] }) => {
        calls.push(query);
        return [
          {
            id: 'notification-1',
            appointmentId: 'appointment-1',
            type: 'CONFIRMATION',
            attempts: 1,
            customerEmail: 'visitor@example.test',
            customerName: 'Visitor',
            appointmentStatus: 'CONFIRMED',
            customerTimeZone: 'UTC',
            startsAt: new Date('2026-12-08T10:00:00.000Z'),
            endsAt: new Date('2026-12-08T10:30:00.000Z'),
          },
        ];
      },
    };
    const prisma = {
      $transaction: async <T>(work: (transaction: typeof tx) => Promise<T>) => work(tx),
    } as never;
    const repository = new PrismaAppointmentNotificationRepository(prisma);
    const now = new Date('2026-12-09T12:00:00.000Z');

    const claimed = await repository.claimDue(10, now);

    expect(calls[0]?.sql).toContain('n."status" = \'PROCESSING\'');
    expect(calls[0]?.sql).toContain('n."updatedAt" <=');
    expect(calls[0]?.sql).toContain('n."attempts" <');
    expect(
      calls[0]?.values.some(
        (value) => value instanceof Date && value.getTime() === now.getTime() - 5 * 60_000,
      ),
    ).toBe(true);
    expect(claimed).toHaveLength(1);
    expect(claimed[0]?.attempts).toBe(2);
    expect(claimed[0]?.claimToken).toMatch(/^[0-9a-f-]{36}$/i);
    expect(updates).toHaveLength(2);
    expect(updates[1]).toMatchObject({
      data: { status: 'PROCESSING', claimToken: claimed[0]?.claimToken },
    });
  });

  it('waits for the active delivery attempt when stopped', async () => {
    let resolveSend: () => void = () => {};
    let markStarted: () => void = () => {};
    const sendStarted = new Promise<void>((resolve) => {
      markStarted = resolve;
    });
    const sendPending = new Promise<void>((resolve) => {
      resolveSend = resolve;
    });
    const repo = repository([notification()]);
    const provider: EmailProvider = {
      async send() {
        markStarted();
        await sendPending;
      },
    };
    const scheduler = new AppointmentNotificationScheduler({
      repository: repo,
      provider,
      intervalMs: 60_000,
      logger,
    });

    const run = scheduler.runOnce();
    await sendStarted;
    let drained = false;
    const stopping = scheduler.stop().then(() => {
      drained = true;
    });
    await Promise.resolve();
    expect(drained).toBe(false);

    resolveSend();
    await Promise.all([run, stopping]);
    expect(drained).toBe(true);
    expect(repo.sent).toEqual(['notification-1']);
  });
});
