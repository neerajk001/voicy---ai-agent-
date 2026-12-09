import type { PrismaClient } from '@voice/db';

export interface RetentionStore {
  runExclusive?<T>(work: (store: RetentionStore) => Promise<T>): Promise<T>;
  countExpiredActiveSessions(now: Date): Promise<number>;
  countStaleSessions(cutoff: Date): Promise<number>;
  countStaleAppointments(cutoff: Date): Promise<number>;
  expireActiveSessions(now: Date): Promise<void>;
  deleteStaleSessions(cutoff: Date): Promise<void>;
  deleteStaleAppointments(cutoff: Date): Promise<void>;
}

export interface RetentionSummary {
  dryRun: boolean;
  skipped: boolean;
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
    if (this.store.runExclusive) {
      return this.store.runExclusive((store) =>
        new RetentionService({
          store,
          transcriptRetentionDays: this.transcriptRetentionDays,
          bookingRetentionDays: this.bookingRetentionDays,
          now: this.now,
        }).runUnlocked({ dryRun }),
      );
    }
    return this.runUnlocked({ dryRun });
  }

  private async runUnlocked({ dryRun }: { dryRun: boolean }): Promise<RetentionSummary> {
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
      skipped: false,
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

  async runExclusive<T>(work: (store: RetentionStore) => Promise<T>): Promise<T> {
    return this.prisma.$transaction(
      async (transaction) => {
        await transaction.$executeRaw`
          SELECT pg_advisory_xact_lock(hashtext('voice-studio-retention'))
        `;
        return work(new PrismaRetentionStore(transaction as unknown as PrismaClient));
      },
      { maxWait: 15_000, timeout: 120_000 },
    );
  }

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
