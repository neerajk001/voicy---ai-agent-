import type { Logger } from 'pino';
import { randomUUID } from 'node:crypto';

import { Prisma, type PrismaClient } from '@voice/db';

export type AppointmentNotificationTypeValue =
  'CONFIRMATION' | 'REMINDER_24H' | 'REMINDER_1H' | 'CANCELLATION' | 'RESCHEDULED';

export interface AppointmentNotificationRecord {
  id: string;
  claimToken: string;
  appointmentId: string;
  type: AppointmentNotificationTypeValue;
  attempts: number;
  customerEmail: string | null;
  customerName: string;
  appointmentStatus: 'CONFIRMED' | 'CANCELLED';
  startsAt: Date;
  endsAt: Date;
  customerTimeZone: string | null;
}

export interface EmailMessage {
  notificationId: string;
  to: string;
  subject: string;
  text: string;
}

export interface EmailProvider {
  send(message: EmailMessage): Promise<void>;
}

export class DisabledEmailProvider implements EmailProvider {
  async send(_message: EmailMessage): Promise<void> {
    throw new Error('email delivery is disabled');
  }
}

export class MockEmailProvider implements EmailProvider {
  readonly messages: EmailMessage[] = [];

  async send(message: EmailMessage): Promise<void> {
    this.messages.push(message);
  }
}

export interface AppointmentNotificationRepository {
  claimDue(limit: number, now: Date): Promise<AppointmentNotificationRecord[]>;
  markSent(id: string, claimToken: string, now: Date): Promise<void>;
  markFailed(
    id: string,
    claimToken: string,
    attempts: number,
    error: string,
    now: Date,
  ): Promise<void>;
  markSkipped(id: string, claimToken: string, reason: string, now: Date): Promise<void>;
}

const PROCESSING_LEASE_MS = 5 * 60_000;
const MAX_ATTEMPTS = 5;
const SAFE_PROVIDER_FAILURE_CODES = new Set([
  'Error',
  'TypeError',
  'RangeError',
  'TimeoutError',
  'SMTPConnectionError',
  'SMTPServerDisconnected',
  'SMTPServerBusy',
]);

export class PrismaAppointmentNotificationRepository implements AppointmentNotificationRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async claimDue(limit: number, now: Date): Promise<AppointmentNotificationRecord[]> {
    return this.prisma.$transaction(async (tx) => {
      const reclaimBefore = new Date(now.getTime() - PROCESSING_LEASE_MS);
      await tx.appointmentNotification.updateMany({
        where: {
          status: 'PROCESSING',
          attempts: { gte: MAX_ATTEMPTS },
          updatedAt: { lte: reclaimBefore },
        },
        data: {
          status: 'FAILED',
          claimToken: null,
          lastError: 'processing lease expired after maximum attempts',
        },
      });
      const claimToken = randomUUID();
      const rows = await tx.$queryRaw<ClaimedNotificationRow[]>(Prisma.sql`
        SELECT n."id", n."appointmentId", n."type"::text AS "type", n."attempts",
               a."customerEmail", a."customerName", a."status"::text AS "appointmentStatus",
               a."customerTimeZone", s."startsAt", s."endsAt"
        FROM "AppointmentNotification" n
        JOIN "Appointment" a ON a."id" = n."appointmentId"
        JOIN "Slot" s ON s."id" = a."slotId"
        WHERE (n."status" = 'PENDING'::"AppointmentNotificationStatus"
               AND n."scheduledAt" <= ${now})
           OR (n."status" = 'PROCESSING'::"AppointmentNotificationStatus"
               AND n."updatedAt" <= ${reclaimBefore} AND n."attempts" < ${MAX_ATTEMPTS})
        ORDER BY n."scheduledAt" ASC, n."createdAt" ASC
        LIMIT ${limit}
        FOR UPDATE OF n SKIP LOCKED
      `);

      if (rows.length === 0) {
        return [];
      }

      const ids = rows.map((row) => row.id);
      await tx.appointmentNotification.updateMany({
        where: {
          id: { in: ids },
          OR: [{ status: 'PENDING' }, { status: 'PROCESSING', updatedAt: { lte: reclaimBefore } }],
        },
        data: {
          status: 'PROCESSING',
          attempts: { increment: 1 },
          claimToken,
          lastError: null,
        },
      });

      return rows.map((row) => ({
        id: row.id,
        claimToken,
        appointmentId: row.appointmentId,
        type: row.type as AppointmentNotificationTypeValue,
        attempts: row.attempts + 1,
        customerEmail: row.customerEmail,
        customerName: row.customerName,
        appointmentStatus: row.appointmentStatus as 'CONFIRMED' | 'CANCELLED',
        startsAt: row.startsAt,
        endsAt: row.endsAt,
        customerTimeZone: row.customerTimeZone,
      }));
    });
  }

  async markSent(id: string, claimToken: string, now: Date): Promise<void> {
    await this.prisma.appointmentNotification.updateMany({
      where: { id, status: 'PROCESSING', claimToken },
      data: { status: 'SENT', sentAt: now, lastError: null, claimToken: null },
    });
  }

  async markFailed(
    id: string,
    claimToken: string,
    attempts: number,
    error: string,
    now: Date,
  ): Promise<void> {
    const terminal = attempts >= MAX_ATTEMPTS;
    await this.prisma.appointmentNotification.updateMany({
      where: { id, status: 'PROCESSING', claimToken },
      data: {
        status: terminal ? 'FAILED' : 'PENDING',
        scheduledAt: terminal ? now : new Date(now.getTime() + 5 * 60_000),
        lastError: error.slice(0, 240),
        claimToken: null,
      },
    });
  }

  async markSkipped(id: string, claimToken: string, reason: string, now: Date): Promise<void> {
    await this.prisma.appointmentNotification.updateMany({
      where: { id, status: 'PROCESSING', claimToken },
      data: {
        status: 'SKIPPED',
        lastError: reason.slice(0, 240),
        sentAt: now,
        claimToken: null,
      },
    });
  }
}

interface ClaimedNotificationRow {
  id: string;
  appointmentId: string;
  type: string;
  attempts: number;
  customerEmail: string | null;
  customerName: string;
  appointmentStatus: string;
  customerTimeZone: string | null;
  startsAt: Date;
  endsAt: Date;
}

export interface AppointmentNotificationSchedulerOptions {
  repository: AppointmentNotificationRepository;
  provider: EmailProvider;
  intervalMs: number;
  logger: Logger;
  batchSize?: number;
  now?: () => Date;
}

export class AppointmentNotificationScheduler {
  private readonly options: Required<AppointmentNotificationSchedulerOptions>;
  private timer: NodeJS.Timeout | null = null;
  private activeRun: Promise<number> | null = null;

  constructor(options: AppointmentNotificationSchedulerOptions) {
    this.options = {
      ...options,
      batchSize: options.batchSize ?? 25,
      now: options.now ?? (() => new Date()),
    };
  }

  start(): void {
    if (this.timer) return;
    this.timer = setInterval(() => void this.runOnce(), this.options.intervalMs);
    this.timer.unref?.();
    this.options.logger.info(
      { intervalMs: this.options.intervalMs },
      'appointment notification scheduler started',
    );
    void this.runOnce();
  }

  async runOnce(): Promise<number> {
    if (this.activeRun) return 0;
    const activeRun = this.runBatch();
    this.activeRun = activeRun;
    try {
      return await activeRun;
    } finally {
      if (this.activeRun === activeRun) this.activeRun = null;
    }
  }

  async stop(): Promise<void> {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    await this.activeRun;
  }

  private async runBatch(): Promise<number> {
    let processed = 0;
    try {
      const now = this.options.now();
      const notifications = await this.options.repository.claimDue(this.options.batchSize, now);
      for (const notification of notifications) {
        processed += 1;
        if (!notification.customerEmail) {
          await this.options.repository.markSkipped(
            notification.id,
            notification.claimToken,
            'no customer email',
            now,
          );
          continue;
        }
        try {
          await this.options.provider.send(renderEmail(notification));
          await this.options.repository.markSent(notification.id, notification.claimToken, now);
        } catch (error) {
          const failureCode = safeProviderFailureCode(error);
          await this.options.repository.markFailed(
            notification.id,
            notification.claimToken,
            notification.attempts,
            `email provider failure (${failureCode})`,
            now,
          );
          this.options.logger.error(
            {
              event: 'appointment_notification_failed',
              notificationId: notification.id,
              attempts: notification.attempts,
              failureCode,
              terminal: notification.attempts >= MAX_ATTEMPTS,
            },
            'appointment notification delivery failed',
          );
        }
      }
      return processed;
    } catch {
      this.options.logger.error(
        { event: 'appointment_notification_batch_failed', processed },
        'appointment notification batch failed',
      );
      return processed;
    }
  }
}

function safeProviderFailureCode(error: unknown): string {
  if (!(error instanceof Error)) {
    return 'unknown';
  }
  return SAFE_PROVIDER_FAILURE_CODES.has(error.name) ? error.name : 'unknown';
}

function renderEmail(notification: AppointmentNotificationRecord): EmailMessage {
  const timeZone = notification.customerTimeZone || 'UTC';
  const when = new Intl.DateTimeFormat('en-US', {
    timeZone,
    dateStyle: 'full',
    timeStyle: 'short',
  }).format(notification.startsAt);
  const subjectByType: Record<AppointmentNotificationTypeValue, string> = {
    CONFIRMATION: 'Appointment confirmed',
    REMINDER_24H: 'Appointment reminder: tomorrow',
    REMINDER_1H: 'Appointment reminder: starting soon',
    CANCELLATION: 'Appointment cancelled',
    RESCHEDULED: 'Appointment rescheduled',
  };
  const detail =
    notification.type === 'CANCELLATION'
      ? `Your appointment for ${when} (${timeZone}) was cancelled.`
      : `Your appointment is scheduled for ${when} (${timeZone}).`;
  return {
    notificationId: notification.id,
    to: notification.customerEmail as string,
    subject: subjectByType[notification.type],
    text: `Hi ${notification.customerName},\n\n${detail}\n\nThis message was generated by Voice Studio.`,
  };
}
