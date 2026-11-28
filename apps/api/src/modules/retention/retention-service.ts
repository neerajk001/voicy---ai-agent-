import type { PrismaClient } from '@voice/db';

export interface RetentionStore {
  countExpiredActiveSessions(now: Date): Promise<number>;
  countStaleSessions(cutoff: Date): Promise<number>;
  countStaleAppointments(cutoff: Date): Promise<number>;
  expireActiveSessions(now: Date): Promise<void>;
  deleteStaleSessions(cutoff: Date): Promise<void>;
  deleteStaleAppointments(cutoff: Date): Promise<void>;
}

export interface RetentionSummary {
  dryRun: boolean;
  expiredSessions: number;
  deletedSessionsDue: number;
  deletedAppointmentsDue: number;
  transcriptRetentionDays: number;
  bookingRetentionDays: number;
}

export interface RetentionServiceOptions {
  store: RetentionStore;
  transcriptRetentionDays: number;
  bookingRetentionDays: number;
  now?: () => Date;
}

const DAY_MS = 24 * 60 * 60 * 1_000;

export class RetentionService {
  private readonly store: RetentionStore;
  private readonly transcriptRetentionDays: number;
  private readonly bookingRetentionDays: number;
  private readonly now: () => Date;

  constructor(options: RetentionServiceOptions) {
    this.store = options.store;
    this.transcriptRetentionDays = options.transcriptRetentionDays;
    this.bookingRetentionDays = options.bookingRetentionDays;
    this.now = options.now ?? (() => new Date());
  }

  async run({ dryRun }: { dryRun: boolean }): Promise<RetentionSummary> {
    const now = this.now();
    const transcriptCutoff = new Date(now.getTime() - this.transcriptRetentionDays * DAY_MS);
    const bookingCutoff = new Date(now.getTime() - this.bookingRetentionDays * DAY_MS);

    const expiredSessions = await this.store.countExpiredActiveSessions(now);
    const deletedSessionsDue = await this.store.countStaleSessions(transcriptCutoff);
    const deletedAppointmentsDue = await this.store.countStaleAppointments(bookingCutoff);

    if (!dryRun) {
      await this.store.expireActiveSessions(now);
      await this.store.deleteStaleSessions(transcriptCutoff);
      await this.store.deleteStaleAppointments(bookingCutoff);
    }

    return {
      dryRun,
      expiredSessions,
      deletedSessionsDue,
      deletedAppointmentsDue,
      transcriptRetentionDays: this.transcriptRetentionDays,
      bookingRetentionDays: this.bookingRetentionDays,
    };
  }
}

export class PrismaRetentionStore implements RetentionStore {
  constructor(private readonly prisma: PrismaClient) {}

  countExpiredActiveSessions(now: Date): Promise<number> {
    return this.prisma.session.count({
      where: { status: 'ACTIVE', expiresAt: { lt: now } },
    });
  }

  countStaleSessions(cutoff: Date): Promise<number> {
    return this.prisma.session.count({ where: { createdAt: { lt: cutoff } } });
  }

  countStaleAppointments(cutoff: Date): Promise<number> {
    return this.prisma.appointment.count({ where: { createdAt: { lt: cutoff } } });
  }

  async expireActiveSessions(now: Date): Promise<void> {
    await this.prisma.session.updateMany({
      where: { status: 'ACTIVE', expiresAt: { lt: now } },
      data: { status: 'EXPIRED', endedAt: now },
    });
  }

  async deleteStaleSessions(cutoff: Date): Promise<void> {
    await this.prisma.session.deleteMany({ where: { createdAt: { lt: cutoff } } });
  }

  async deleteStaleAppointments(cutoff: Date): Promise<void> {
    await this.prisma.appointment.deleteMany({ where: { createdAt: { lt: cutoff } } });
  }
}
