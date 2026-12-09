import { agentConfigSchema, type BookingContact } from '@voice/contracts';
import { Prisma, type PrismaClient } from '@voice/db';

import type {
  AppointmentPage,
  AppointmentEventRecord,
  AppointmentRecord,
  BookingsRepository,
  ConfirmOfferResult,
  CreateOfferInput,
  CreateSlotsInput,
  DeclineOfferResult,
  OfferRecord,
  PublicRescheduleResult,
  SlotAvailabilityRecord,
  SlotRecord,
  ToolExecutionInput,
} from './bookings.js';
import { decodeAgentCursor, encodeAgentCursor } from './agents.js';

type BookingTransaction = Prisma.TransactionClient;

interface LockedOfferRow {
  id: string;
  sessionId: string;
  turnId: string;
  slotId: string;
  customerName: string;
  sandboxReceiptId: string | null;
  status: string;
  expiresAt: Date;
  mode: string;
  sessionStatus: string;
  sessionExpiresAt: Date;
  agentId: string;
  configSnapshot: unknown;
  turnStatus: string;
  startsAt: Date;
  endsAt: Date;
}

const offerSlotSelect = {
  id: true,
  customerName: true,
  expiresAt: true,
  slot: { select: { startsAt: true, endsAt: true } },
} satisfies Prisma.BookingOfferSelect;

const appointmentInclude = {
  slot: { select: { startsAt: true, endsAt: true } },
  events: {
    orderBy: { createdAt: 'asc' },
    select: {
      id: true,
      type: true,
      fromStatus: true,
      toStatus: true,
      slotId: true,
      createdAt: true,
    },
  },
} satisfies Prisma.AppointmentInclude;

export class PrismaBookingsRepository implements BookingsRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async createSlot(agentId: string, startsAt: Date, endsAt: Date): Promise<SlotRecord | null> {
    try {
      return await this.prisma.slot.create({
        data: { agentId, startsAt, endsAt },
        select: { id: true, agentId: true, startsAt: true, endsAt: true },
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        return null;
      }
      throw error;
    }
  }

  async createSlots(agentId: string, slots: CreateSlotsInput[]): Promise<number> {
    if (slots.length === 0) {
      return 0;
    }
    const result = await this.prisma.slot.createMany({
      data: slots.map((slot) => ({ agentId, startsAt: slot.startsAt, endsAt: slot.endsAt })),
      skipDuplicates: true,
    });
    return result.count;
  }

  async deleteSlots(
    agentId: string,
    from: Date,
    to: Date,
  ): Promise<{ deleted: number; total: number }> {
    const range = {
      agentId,
      startsAt: { gte: from, lt: to },
    } as const;
    const where = {
      ...range,
      offers: { none: {} },
      appointments: { none: {} },
    } as const;
    const total = await this.prisma.slot.count({ where: range });
    if (total === 0) {
      return { deleted: 0, total: 0 };
    }
    const result = await this.prisma.slot.deleteMany({ where });
    return { deleted: result.count, total };
  }

  async deleteSlot(agentId: string, slotId: string): Promise<'deleted' | 'missing' | 'referenced'> {
    const slot = await this.prisma.slot.findFirst({
      where: { id: slotId, agentId },
      select: { id: true, _count: { select: { offers: true, appointments: true } } },
    });
    if (!slot) {
      return 'missing';
    }
    if (slot._count.offers > 0 || slot._count.appointments > 0) {
      return 'referenced';
    }
    await this.prisma.slot.delete({ where: { id: slotId } });
    return 'deleted';
  }

  async listSlots(
    agentId: string,
    from: Date,
    to: Date,
    limit: number,
  ): Promise<SlotAvailabilityRecord[]> {
    const slots = await this.prisma.slot.findMany({
      where: { agentId, startsAt: { gte: from, lt: to } },
      orderBy: [{ startsAt: 'asc' }, { id: 'asc' }],
      take: limit,
      include: {
        appointments: { where: { status: 'CONFIRMED' }, select: { id: true }, take: 1 },
      },
    });
    return slots.map((slot) => ({
      id: slot.id,
      agentId: slot.agentId,
      startsAt: slot.startsAt,
      endsAt: slot.endsAt,
      booked: slot.appointments.length > 0,
    }));
  }

  async getSlot(agentId: string, slotId: string): Promise<SlotAvailabilityRecord | null> {
    const slot = await this.prisma.slot.findFirst({
      where: { id: slotId, agentId },
      include: { appointments: { where: { status: 'CONFIRMED' }, select: { id: true }, take: 1 } },
    });
    if (!slot) {
      return null;
    }
    return {
      id: slot.id,
      agentId: slot.agentId,
      startsAt: slot.startsAt,
      endsAt: slot.endsAt,
      booked: slot.appointments.length > 0,
    };
  }

  async findAvailableSlots(
    agentId: string,
    from: Date,
    to: Date,
    now: Date,
    limit: number,
  ): Promise<{ slots: SlotAvailabilityRecord[]; truncated: boolean }> {
    const slots = await this.prisma.slot.findMany({
      where: {
        agentId,
        startsAt: { gte: from, lt: to, gt: now },
        endsAt: { gt: now },
        appointments: { none: { status: 'CONFIRMED' } },
      },
      orderBy: [{ startsAt: 'asc' }, { id: 'asc' }],
      take: limit + 1,
    });
    return {
      slots: slots.slice(0, limit).map((slot) => ({
        id: slot.id,
        agentId: slot.agentId,
        startsAt: slot.startsAt,
        endsAt: slot.endsAt,
        booked: false,
      })),
      truncated: slots.length > limit,
    };
  }

  async createOffer(input: CreateOfferInput): Promise<OfferRecord> {
    return this.prisma.$transaction(
      async (tx) => {
        await tx.bookingOffer.updateMany({
          where: { sessionId: input.sessionId, status: 'PENDING' },
          data: { status: 'EXPIRED' },
        });
        const offer = await tx.bookingOffer.create({
          data: {
            sessionId: input.sessionId,
            turnId: input.turnId,
            slotId: input.slotId,
            customerName: input.customerName,
            status: 'PENDING',
            expiresAt: input.expiresAt,
          },
          select: offerSlotSelect,
        });
        return {
          id: offer.id,
          customerName: offer.customerName,
          expiresAt: offer.expiresAt,
          startsAt: offer.slot.startsAt,
          endsAt: offer.slot.endsAt,
        };
      },
      { maxWait: 15_000, timeout: 20_000 },
    );
  }

  async getTurnOffer(turnId: string, now: Date): Promise<OfferRecord | null> {
    const offer = await this.prisma.bookingOffer.findFirst({
      where: {
        turnId,
        OR: [{ status: 'PENDING', expiresAt: { gt: now } }, { status: 'CONFIRMED' }],
      },
      orderBy: { createdAt: 'desc' },
      select: offerSlotSelect,
    });
    if (!offer) {
      return null;
    }
    return {
      id: offer.id,
      customerName: offer.customerName,
      expiresAt: offer.expiresAt,
      startsAt: offer.slot.startsAt,
      endsAt: offer.slot.endsAt,
    };
  }

  async declineOfferForTurn(turnId: string, _now: Date): Promise<void> {
    await this.prisma.bookingOffer.updateMany({
      where: { turnId, status: 'PENDING' },
      data: { status: 'DECLINED' },
    });
  }

  async confirmOffer(
    ownerId: string | null,
    sessionId: string,
    offerId: string,
    now: Date,
    sandboxReceiptId: string,
    contact: BookingContact | null,
  ): Promise<ConfirmOfferResult> {
    try {
      return await this.prisma.$transaction(
        async (tx) => {
          const ownerFilter = ownerId
            ? Prisma.sql`AND a."ownerId" = CAST(${ownerId} AS uuid) AND s."mode" = 'PRIVATE'`
            : Prisma.sql`AND s."mode" = 'PUBLIC'`;
          const rows = await tx.$queryRaw<LockedOfferRow[]>`
            SELECT o."id", o."sessionId", o."turnId", o."slotId", o."customerName",
                   o."sandboxReceiptId", o."status"::text AS "status", o."expiresAt",
                   s."mode"::text AS "mode", s."status"::text AS "sessionStatus",
                   s."expiresAt" AS "sessionExpiresAt", s."agentId", s."configSnapshot",
                   t."status"::text AS "turnStatus", sl."startsAt", sl."endsAt"
            FROM "BookingOffer" o
            JOIN "Session" s ON s."id" = o."sessionId"
            JOIN "Agent" a ON a."id" = s."agentId"
            JOIN "Turn" t ON t."id" = o."turnId"
            JOIN "Slot" sl ON sl."id" = o."slotId"
            WHERE o."id" = CAST(${offerId} AS uuid)
              AND o."sessionId" = CAST(${sessionId} AS uuid)
              ${ownerFilter}
            FOR UPDATE OF o, s, sl`;

          const offer = rows[0];
          if (!offer) {
            return { kind: 'not_found' } as const;
          }

          if (offer.status === 'CONFIRMED') {
            if (offer.sandboxReceiptId) {
              return {
                kind: 'confirmed',
                receipt: {
                  appointmentId: offer.sandboxReceiptId,
                  startsAt: offer.startsAt,
                  endsAt: offer.endsAt,
                  customerName: offer.customerName,
                  customerEmail: null,
                  customerPhone: null,
                  customerTimeZone: null,
                  sandbox: true,
                },
              } as const;
            }
            const appointment = await tx.appointment.findUnique({
              where: { offerId: offer.id },
              include: appointmentInclude,
            });
            if (appointment) {
              return {
                kind: 'confirmed',
                receipt: {
                  appointmentId: appointment.id,
                  startsAt: appointment.slot.startsAt,
                  endsAt: appointment.slot.endsAt,
                  customerName: appointment.customerName,
                  customerEmail: appointment.customerEmail,
                  customerPhone: appointment.customerPhone,
                  customerTimeZone: appointment.customerTimeZone,
                  sandbox: false,
                },
              } as const;
            }
            return { kind: 'not_found' } as const;
          }
          if (offer.status === 'DECLINED') {
            return { kind: 'declined' } as const;
          }
          if (offer.status === 'EXPIRED') {
            return { kind: 'expired' } as const;
          }
          if (
            offer.sessionStatus !== 'ACTIVE' ||
            offer.sessionExpiresAt.getTime() <= now.getTime()
          ) {
            return { kind: 'session_inactive' } as const;
          }
          if (offer.turnStatus !== 'SUCCEEDED') {
            return { kind: 'turn_not_succeeded' } as const;
          }
          if (offer.expiresAt.getTime() <= now.getTime()) {
            await tx.bookingOffer.update({ where: { id: offer.id }, data: { status: 'EXPIRED' } });
            return { kind: 'expired' } as const;
          }

          const config = agentConfigSchema.safeParse(offer.configSnapshot);
          if (!config.success || !config.data.bookingEnabled) {
            return { kind: 'booking_disabled' } as const;
          }

          if (offer.mode === 'PRIVATE') {
            await tx.bookingOffer.update({
              where: { id: offer.id },
              data: { status: 'CONFIRMED', sandboxReceiptId },
            });
            return {
              kind: 'confirmed',
              receipt: {
                appointmentId: sandboxReceiptId,
                startsAt: offer.startsAt,
                endsAt: offer.endsAt,
                customerName: offer.customerName,
                customerEmail: null,
                customerPhone: null,
                customerTimeZone: null,
                sandbox: true,
              },
            } as const;
          }

          const existing = await tx.appointment.findFirst({
            where: { slotId: offer.slotId, status: 'CONFIRMED' },
            select: { id: true },
          });
          if (existing) {
            return { kind: 'slot_unavailable' } as const;
          }
          if (!contact?.customerEmail && !contact?.customerPhone) {
            return { kind: 'contact_required' } as const;
          }

          const appointment = await tx.appointment.create({
            data: {
              agentId: offer.agentId,
              slotId: offer.slotId,
              offerId: offer.id,
              customerName: offer.customerName,
              customerEmail: contact.customerEmail ?? null,
              customerPhone: contact.customerPhone ?? null,
              customerTimeZone: contact.customerTimeZone ?? null,
              status: 'CONFIRMED',
            },
            include: appointmentInclude,
          });
          await tx.appointmentEvent.create({
            data: {
              appointmentId: appointment.id,
              type: 'CONFIRMED',
              toStatus: 'CONFIRMED',
              slotId: appointment.slotId,
            },
          });
          await enqueueAppointmentNotifications(tx, {
            appointmentId: appointment.id,
            slotId: appointment.slotId,
            customerEmail: appointment.customerEmail,
            startsAt: appointment.slot.startsAt,
            now,
            lifecycle: 'CONFIRMED',
          });
          await tx.bookingOffer.update({ where: { id: offer.id }, data: { status: 'CONFIRMED' } });

          return {
            kind: 'confirmed',
            receipt: {
              appointmentId: appointment.id,
              startsAt: appointment.slot.startsAt,
              endsAt: appointment.slot.endsAt,
              customerName: appointment.customerName,
              customerEmail: appointment.customerEmail,
              customerPhone: appointment.customerPhone,
              customerTimeZone: appointment.customerTimeZone,
              sandbox: false,
            },
          } as const;
        },
        { maxWait: 15_000, timeout: 20_000 },
      );
    } catch (error) {
      if (isUniqueViolation(error)) {
        return { kind: 'slot_unavailable' };
      }
      throw error;
    }
  }

  async declineOffer(
    ownerId: string | null,
    sessionId: string,
    offerId: string,
  ): Promise<DeclineOfferResult> {
    const offer = await this.prisma.bookingOffer.findFirst({
      where: {
        id: offerId,
        sessionId,
        ...(ownerId
          ? { session: { agent: { ownerId }, mode: 'PRIVATE' } }
          : { session: { mode: 'PUBLIC' } }),
      },
      select: { id: true, status: true },
    });
    if (!offer) {
      return 'not_found';
    }
    if (offer.status === 'CONFIRMED') {
      return 'confirmed';
    }
    if (offer.status === 'DECLINED') {
      return 'already-declined';
    }
    if (offer.status === 'EXPIRED') {
      return 'expired';
    }
    await this.prisma.bookingOffer.update({
      where: { id: offer.id },
      data: { status: 'DECLINED' },
    });
    return 'declined';
  }

  async listAppointments(
    agentId: string,
    options: {
      status?: 'CONFIRMED' | 'CANCELLED';
      cursor: { createdAt: Date; id: string } | null;
      limit: number;
    },
  ): Promise<AppointmentPage> {
    const cursorWhere = options.cursor
      ? {
          OR: [
            { createdAt: { lt: options.cursor.createdAt } },
            { createdAt: options.cursor.createdAt, id: { lt: options.cursor.id } },
          ],
        }
      : {};

    const records = await this.prisma.appointment.findMany({
      where: {
        agentId,
        ...(options.status ? { status: options.status } : {}),
        ...cursorWhere,
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: options.limit + 1,
      include: appointmentInclude,
    });

    const items = records.slice(0, options.limit).map(toAppointment);
    const last = items.at(-1);
    return {
      items,
      nextCursor:
        records.length > options.limit && last ? { createdAt: last.createdAt, id: last.id } : null,
    };
  }

  async cancelAppointment(
    agentId: string,
    appointmentId: string,
    now: Date,
  ): Promise<AppointmentRecord | null> {
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.appointment.findFirst({
        where: { id: appointmentId, agentId },
        select: {
          id: true,
          slotId: true,
          status: true,
          customerEmail: true,
          slot: { select: { startsAt: true } },
        },
      });
      if (!existing) {
        return null;
      }
      if (existing.status !== 'CANCELLED') {
        const changed = await tx.appointment.updateMany({
          where: { id: appointmentId, status: 'CONFIRMED' },
          data: { status: 'CANCELLED', cancelledAt: now },
        });
        if (changed.count === 1) {
          await tx.appointmentEvent.create({
            data: {
              appointmentId,
              type: 'CANCELLED',
              fromStatus: 'CONFIRMED',
              toStatus: 'CANCELLED',
              slotId: existing.slotId,
            },
          });
          await enqueueAppointmentNotifications(tx, {
            appointmentId,
            slotId: existing.slotId,
            customerEmail: existing.customerEmail,
            startsAt: existing.slot.startsAt,
            now,
            lifecycle: 'CANCELLED',
          });
        }
      }
      const appointment = await tx.appointment.findUnique({
        where: { id: appointmentId },
        include: appointmentInclude,
      });
      return appointment ? toAppointment(appointment) : null;
    });
  }

  async findPublicAppointment(appointmentId: string): Promise<AppointmentRecord | null> {
    return this.findAppointmentById(appointmentId);
  }

  async cancelPublicAppointment(
    appointmentId: string,
    now: Date,
  ): Promise<AppointmentRecord | null> {
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.appointment.findUnique({
        where: { id: appointmentId },
        select: {
          id: true,
          slotId: true,
          status: true,
          customerEmail: true,
          slot: { select: { startsAt: true } },
        },
      });
      if (!existing) {
        return null;
      }
      if (existing.status !== 'CANCELLED') {
        const changed = await tx.appointment.updateMany({
          where: { id: appointmentId, status: 'CONFIRMED' },
          data: { status: 'CANCELLED', cancelledAt: now },
        });
        if (changed.count === 1) {
          await tx.appointmentEvent.create({
            data: {
              appointmentId,
              type: 'CANCELLED',
              fromStatus: 'CONFIRMED',
              toStatus: 'CANCELLED',
              slotId: existing.slotId,
            },
          });
          await enqueueAppointmentNotifications(tx, {
            appointmentId,
            slotId: existing.slotId,
            customerEmail: existing.customerEmail,
            startsAt: existing.slot.startsAt,
            now,
            lifecycle: 'CANCELLED',
          });
        }
      }
      const appointment = await tx.appointment.findUnique({
        where: { id: appointmentId },
        include: appointmentInclude,
      });
      return appointment ? toAppointment(appointment) : null;
    });
  }

  async reschedulePublicAppointment(
    appointmentId: string,
    slotId: string,
    now: Date,
  ): Promise<PublicRescheduleResult> {
    try {
      return await this.prisma.$transaction(
        async (tx) => {
          const appointment = await tx.appointment.findUnique({
            where: { id: appointmentId },
            select: { id: true, agentId: true, status: true, customerEmail: true },
          });
          if (!appointment) {
            return { kind: 'not_found' } as const;
          }
          if (appointment.status === 'CANCELLED') {
            return { kind: 'cancelled' } as const;
          }

          const slot = await tx.slot.findFirst({
            where: {
              id: slotId,
              agentId: appointment.agentId,
              startsAt: { gt: now },
              endsAt: { gt: now },
            },
            select: { id: true, startsAt: true },
          });
          if (!slot) {
            return { kind: 'slot_unavailable' } as const;
          }
          const existing = await tx.appointment.findFirst({
            where: { slotId, status: 'CONFIRMED', id: { not: appointmentId } },
            select: { id: true },
          });
          if (existing) {
            return { kind: 'slot_unavailable' } as const;
          }
          await tx.appointment.update({
            where: { id: appointmentId },
            data: { slotId },
          });
          await tx.appointmentEvent.create({
            data: {
              appointmentId,
              type: 'RESCHEDULED',
              fromStatus: 'CONFIRMED',
              toStatus: 'CONFIRMED',
              slotId,
            },
          });
          await enqueueAppointmentNotifications(tx, {
            appointmentId,
            slotId,
            customerEmail: appointment.customerEmail,
            startsAt: slot.startsAt,
            now,
            lifecycle: 'RESCHEDULED',
          });
          const withHistory = await tx.appointment.findUnique({
            where: { id: appointmentId },
            include: appointmentInclude,
          });
          return withHistory
            ? ({ kind: 'rescheduled', appointment: toAppointment(withHistory) } as const)
            : ({ kind: 'not_found' } as const);
        },
        { maxWait: 15_000, timeout: 20_000 },
      );
    } catch (error) {
      if (isUniqueViolation(error)) {
        return { kind: 'slot_unavailable' };
      }
      throw error;
    }
  }

  async deleteCancelledAppointment(
    agentId: string,
    appointmentId: string,
  ): Promise<'deleted' | 'missing' | 'not-cancelled'> {
    const existing = await this.prisma.appointment.findFirst({
      where: { id: appointmentId, agentId },
      select: { id: true, status: true },
    });
    if (!existing) {
      return 'missing';
    }
    if (existing.status !== 'CANCELLED') {
      return 'not-cancelled';
    }
    await this.prisma.appointment.delete({ where: { id: appointmentId } });
    return 'deleted';
  }

  async recordToolExecution(input: ToolExecutionInput): Promise<void> {
    try {
      await this.prisma.toolExecution.create({
        data: {
          turnId: input.turnId,
          providerCallId: input.providerCallId,
          toolName: input.toolName,
          safeArguments: input.safeArguments as Prisma.InputJsonValue,
          safeResult: (input.safeResult ?? null) as Prisma.InputJsonValue,
          status: input.status,
          durationMs: input.durationMs,
        },
      });
    } catch (error) {
      if (!isUniqueViolation(error)) {
        throw error;
      }
    }
  }

  private async findAppointment(
    agentId: string,
    appointmentId: string,
  ): Promise<AppointmentRecord | null> {
    const appointment = await this.prisma.appointment.findFirst({
      where: { id: appointmentId, agentId },
      include: appointmentInclude,
    });
    return appointment ? toAppointment(appointment) : null;
  }

  private async findAppointmentById(appointmentId: string): Promise<AppointmentRecord | null> {
    const appointment = await this.prisma.appointment.findUnique({
      where: { id: appointmentId },
      include: appointmentInclude,
    });
    return appointment ? toAppointment(appointment) : null;
  }
}

export function encodeAppointmentCursor(cursor: { createdAt: Date; id: string }): string {
  return encodeAgentCursor(cursor);
}

export function decodeAppointmentCursor(raw: string): { createdAt: Date; id: string } {
  return decodeAgentCursor(raw);
}

function toAppointment(
  appointment: Prisma.AppointmentGetPayload<{ include: typeof appointmentInclude }>,
): AppointmentRecord {
  return {
    id: appointment.id,
    agentId: appointment.agentId,
    slotId: appointment.slotId,
    customerName: appointment.customerName,
    customerEmail: appointment.customerEmail,
    customerPhone: appointment.customerPhone,
    customerTimeZone: appointment.customerTimeZone,
    status: appointment.status,
    createdAt: appointment.createdAt,
    cancelledAt: appointment.cancelledAt,
    startsAt: appointment.slot.startsAt,
    endsAt: appointment.slot.endsAt,
    history: appointment.events.map((event): AppointmentEventRecord => ({
      id: event.id,
      type: event.type as AppointmentEventRecord['type'],
      fromStatus: event.fromStatus,
      toStatus: event.toStatus,
      slotId: event.slotId,
      createdAt: event.createdAt,
    })),
  };
}

async function enqueueAppointmentNotifications(
  tx: BookingTransaction,
  input: {
    appointmentId: string;
    slotId: string;
    customerEmail: string | null;
    startsAt: Date;
    now: Date;
    lifecycle: 'CONFIRMED' | 'CANCELLED' | 'RESCHEDULED';
  },
): Promise<void> {
  if (!input.customerEmail) {
    return;
  }

  if (input.lifecycle !== 'CONFIRMED') {
    await tx.appointmentNotification.updateMany({
      where: {
        appointmentId: input.appointmentId,
        type: { in: ['REMINDER_24H', 'REMINDER_1H'] },
        status: { in: ['PENDING', 'PROCESSING'] },
      },
      data: { status: 'CANCELLED', claimToken: null },
    });
  }

  type NotificationType =
    'CONFIRMATION' | 'REMINDER_24H' | 'REMINDER_1H' | 'CANCELLATION' | 'RESCHEDULED';
  const notifications: Array<{ type: NotificationType; schedule: Date; suffix: string }> = [
    {
      type:
        input.lifecycle === 'CONFIRMED'
          ? 'CONFIRMATION'
          : input.lifecycle === 'CANCELLED'
            ? 'CANCELLATION'
            : 'RESCHEDULED',
      schedule: input.now,
      suffix: input.lifecycle === 'CONFIRMED' ? 'CONFIRMATION' : input.lifecycle,
    },
  ];

  if (input.lifecycle !== 'CANCELLED') {
    const reminder24h = new Date(input.startsAt.getTime() - 24 * 60 * 60_000);
    const reminder1h = new Date(input.startsAt.getTime() - 60 * 60_000);
    if (reminder24h > input.now) {
      notifications.push({ type: 'REMINDER_24H', schedule: reminder24h, suffix: 'REMINDER_24H' });
    }
    if (reminder1h > input.now) {
      notifications.push({ type: 'REMINDER_1H', schedule: reminder1h, suffix: 'REMINDER_1H' });
    }
  }

  await tx.appointmentNotification.createMany({
    data: notifications.map((notification) => ({
      appointmentId: input.appointmentId,
      slotId: input.slotId,
      dedupeKey: `${input.appointmentId}:${notification.suffix}:${input.slotId}`,
      type: notification.type,
      scheduledAt: notification.schedule,
    })),
    skipDuplicates: true,
  });
}

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === 'P2002'
  );
}
