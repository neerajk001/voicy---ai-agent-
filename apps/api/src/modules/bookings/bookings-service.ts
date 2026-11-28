import { randomUUID } from 'node:crypto';

import {
  addLocalDays,
  agentConfigSchema,
  localDateStartUtc,
  parseLocalDate,
  todayInTimeZone,
  type AgentConfig,
  type AppointmentDto,
  type AppointmentListQuery,
  type BookingReceipt,
  type CreateSlotRequest,
  type SlotDto,
  type SlotListQuery,
} from '@voice/contracts';

import type { AgentRecord, AgentsRepository } from '../../adapters/repositories/agents.js';
import type {
  AppointmentRecord,
  BookingsRepository,
  SlotAvailabilityRecord,
} from '../../adapters/repositories/bookings.js';
import {
  decodeAppointmentCursor,
  encodeAppointmentCursor,
} from '../../adapters/repositories/prisma-bookings.js';
import { HttpError, invalidInput, notFound } from '../../errors.js';

const SLOT_DURATION_MS = 30 * 60 * 1_000;
const SLOT_GRID_SECONDS = 1_800;
const MAX_AHEAD_DAYS = 90;
const MAX_SLOTS_LISTED = 200;

export interface BookingsServiceOptions {
  bookings: BookingsRepository;
  agents: AgentsRepository;
  now?: () => Date;
}

export class BookingsService {
  private readonly bookings: BookingsRepository;
  private readonly agents: AgentsRepository;
  private readonly now: () => Date;

  constructor(options: BookingsServiceOptions) {
    this.bookings = options.bookings;
    this.agents = options.agents;
    this.now = options.now ?? (() => new Date());
  }

  async listSlots(ownerId: string, agentId: string, query: SlotListQuery): Promise<SlotDto[]> {
    const { config } = await this.ownedAgent(ownerId, agentId);
    const now = this.now();
    const today = todayInTimeZone(config.timezone, now);
    const fromDate = query.from ?? today;
    const toDate = query.to ?? addLocalDays(fromDate, 7);
    this.assertDateRange(fromDate, toDate, today);

    const slots = await this.bookings.listSlots(
      agentId,
      localDateStartUtc(fromDate, config.timezone),
      localDateStartUtc(addLocalDays(toDate, 1), config.timezone),
      Math.min(query.limit, MAX_SLOTS_LISTED),
    );
    return slots.map(toSlotDto);
  }

  async createSlot(ownerId: string, agentId: string, input: CreateSlotRequest): Promise<SlotDto> {
    await this.ownedAgent(ownerId, agentId);
    const now = this.now();
    const startsAt = new Date(input.startsAt);
    if (Number.isNaN(startsAt.getTime()) || startsAt.getMilliseconds() !== 0) {
      throw invalidInput('Invalid slot start time');
    }
    if (Math.floor(startsAt.getTime() / 1_000) % SLOT_GRID_SECONDS !== 0) {
      throw invalidInput('Slots must align to a 30 minute UTC boundary');
    }
    if (startsAt.getTime() <= now.getTime()) {
      throw invalidInput('Slots must be in the future');
    }
    if (startsAt.getTime() > now.getTime() + MAX_AHEAD_DAYS * 24 * 60 * 60 * 1_000) {
      throw invalidInput('Slots must be within 90 days');
    }

    const endsAt = new Date(startsAt.getTime() + SLOT_DURATION_MS);
    const slot = await this.bookings.createSlot(agentId, startsAt, endsAt);
    if (!slot) {
      throw new HttpError(409, 'CONFLICT', 'A slot already exists at that time');
    }
    return { ...toSlotDto({ ...slot, booked: false }) };
  }

  async deleteSlot(ownerId: string, agentId: string, slotId: string): Promise<void> {
    await this.ownedAgent(ownerId, agentId);
    const result = await this.bookings.deleteSlot(agentId, slotId);
    if (result === 'missing') {
      throw notFound('Slot not found');
    }
    if (result === 'referenced') {
      throw new HttpError(409, 'CONFLICT', 'Slot is referenced by an offer or appointment');
    }
  }

  async listAppointments(
    ownerId: string,
    agentId: string,
    query: AppointmentListQuery,
  ): Promise<{ items: AppointmentDto[]; nextCursor: string | null }> {
    await this.ownedAgent(ownerId, agentId);
    const cursor = query.cursor ? this.parseCursor(query.cursor) : null;
    const page = await this.bookings.listAppointments(agentId, {
      status: query.status,
      cursor,
      limit: query.limit,
    });
    return {
      items: page.items.map(toAppointmentDto),
      nextCursor: page.nextCursor ? encodeAppointmentCursor(page.nextCursor) : null,
    };
  }

  async cancelAppointment(
    ownerId: string,
    agentId: string,
    appointmentId: string,
  ): Promise<AppointmentDto> {
    await this.ownedAgent(ownerId, agentId);
    const appointment = await this.bookings.cancelAppointment(agentId, appointmentId, this.now());
    if (!appointment) {
      throw notFound('Appointment not found');
    }
    return toAppointmentDto(appointment);
  }

  async deleteAppointment(ownerId: string, agentId: string, appointmentId: string): Promise<void> {
    await this.ownedAgent(ownerId, agentId);
    const result = await this.bookings.deleteCancelledAppointment(agentId, appointmentId);
    if (result === 'missing') {
      throw notFound('Appointment not found');
    }
    if (result === 'not-cancelled') {
      throw new HttpError(409, 'CONFLICT', 'Only cancelled appointments can be deleted');
    }
  }

  async confirmOffer(
    ownerId: string | null,
    sessionId: string,
    offerId: string,
  ): Promise<BookingReceipt> {
    const result = await this.bookings.confirmOffer(
      ownerId,
      sessionId,
      offerId,
      this.now(),
      randomUUID(),
    );
    switch (result.kind) {
      case 'confirmed':
        return {
          appointmentId: result.receipt.appointmentId,
          startsAt: result.receipt.startsAt.toISOString(),
          endsAt: result.receipt.endsAt.toISOString(),
          customerName: result.receipt.customerName,
          status: 'CONFIRMED',
          sandbox: result.receipt.sandbox,
        };
      case 'not_found':
        throw notFound('Offer not found');
      case 'expired':
        throw new HttpError(409, 'OFFER_EXPIRED', 'This offer has expired');
      case 'declined':
        throw new HttpError(409, 'CONFLICT', 'This offer was declined');
      case 'session_inactive':
        throw new HttpError(410, 'SESSION_EXPIRED', 'This session has ended');
      case 'turn_not_succeeded':
        throw new HttpError(409, 'CONFLICT', 'The offer did not originate from a successful turn');
      case 'booking_disabled':
        throw new HttpError(409, 'CONFLICT', 'Booking is not enabled for this agent');
      case 'slot_unavailable':
        throw new HttpError(409, 'SLOT_UNAVAILABLE', 'That slot is no longer available');
    }
  }

  async confirmPublicOffer(sessionId: string, offerId: string): Promise<BookingReceipt> {
    return this.confirmOffer(null, sessionId, offerId);
  }

  async declinePublicOffer(sessionId: string, offerId: string): Promise<void> {
    return this.declineOffer(null, sessionId, offerId);
  }

  async declineOffer(ownerId: string | null, sessionId: string, offerId: string): Promise<void> {
    const result = await this.bookings.declineOffer(ownerId, sessionId, offerId);
    if (result === 'not_found') {
      throw notFound('Offer not found');
    }
    if (result === 'confirmed') {
      throw new HttpError(409, 'CONFLICT', 'This offer is already confirmed');
    }
    if (result === 'expired') {
      throw new HttpError(409, 'OFFER_EXPIRED', 'This offer has expired');
    }
  }

  async ownedAgent(
    ownerId: string,
    agentId: string,
  ): Promise<{ agent: AgentRecord; config: AgentConfig }> {
    const agent = await this.agents.findOwned(ownerId, agentId);
    if (!agent) {
      throw notFound('Agent not found');
    }
    return { agent, config: agentConfigSchema.parse(agent.draftConfig) };
  }

  private assertDateRange(fromDate: string, toDate: string, today: string): void {
    try {
      parseLocalDate(fromDate);
      parseLocalDate(toDate);
    } catch {
      throw invalidInput('Invalid date range');
    }
    if (toDate < fromDate) {
      throw invalidInput('Date range is inverted');
    }
    if (fromDate < today || toDate > addLocalDays(today, MAX_AHEAD_DAYS)) {
      throw invalidInput('Date range must be within today and 90 days ahead');
    }
  }

  private parseCursor(raw: string) {
    try {
      return decodeAppointmentCursor(raw);
    } catch {
      throw invalidInput('Invalid cursor');
    }
  }
}

function toSlotDto(
  slot: SlotAvailabilityRecord | { id: string; startsAt: Date; endsAt: Date; booked: boolean },
): SlotDto {
  return {
    id: slot.id,
    startsAt: slot.startsAt.toISOString(),
    endsAt: slot.endsAt.toISOString(),
    booked: slot.booked,
  };
}

function toAppointmentDto(appointment: AppointmentRecord): AppointmentDto {
  return {
    id: appointment.id,
    slotId: appointment.slotId,
    customerName: appointment.customerName,
    status: appointment.status,
    startsAt: appointment.startsAt.toISOString(),
    endsAt: appointment.endsAt.toISOString(),
    createdAt: appointment.createdAt.toISOString(),
    cancelledAt: appointment.cancelledAt ? appointment.cancelledAt.toISOString() : null,
  };
}
