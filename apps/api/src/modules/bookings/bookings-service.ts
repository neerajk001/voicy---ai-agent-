import { randomUUID } from 'node:crypto';

import {
  addLocalDays,
  agentConfigSchema,
  localDateStartUtc,
  localDateTimeToUtc,
  parseLocalDate,
  todayInTimeZone,
  type BulkCreateSlotsRequest,
  type BulkDeleteSlotsRequest,
  type BulkDeleteSlotsResult,
  type BulkSlotResult,
  type AgentConfig,
  type AppointmentDto,
  type AppointmentListQuery,
  type BookingContact,
  type BookingReceipt,
  type CreateSlotRequest,
  type SlotDto,
  type SlotListQuery,
} from '@voice/contracts';

import type { AgentRecord, AgentsRepository } from '../../adapters/repositories/agents.js';
import type { AvailabilityExceptionsRepository } from '../../adapters/repositories/availability-exceptions.js';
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
const MAX_BULK_SLOTS = 1_000;

export interface BookingsServiceOptions {
  bookings: BookingsRepository;
  agents: AgentsRepository;
  availabilityExceptions?: AvailabilityExceptionsRepository;
  now?: () => Date;
}

export class BookingsService {
  private readonly bookings: BookingsRepository;
  private readonly agents: AgentsRepository;
  private readonly availabilityExceptions?: AvailabilityExceptionsRepository;
  private readonly now: () => Date;

  constructor(options: BookingsServiceOptions) {
    this.bookings = options.bookings;
    this.agents = options.agents;
    this.availabilityExceptions = options.availabilityExceptions;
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

  async createSlots(
    ownerId: string,
    agentId: string,
    input: BulkCreateSlotsRequest,
  ): Promise<BulkSlotResult> {
    const { config } = await this.ownedAgent(ownerId, agentId);
    const now = this.now();
    const today = todayInTimeZone(config.timezone, now);
    this.assertDateRange(input.from, input.to, today);

    const hours = config.businessProfile?.hours ?? [];
    const exceptions = this.availabilityExceptions
      ? await this.availabilityExceptions.list(agentId, input.from, input.to)
      : [];
    const exceptionByDate = new Map(
      exceptions.map((exception) => [exception.localDate, exception]),
    );
    const slots: Array<{ startsAt: Date; endsAt: Date }> = [];
    for (let date = input.from; date <= input.to; date = addLocalDays(date, 1)) {
      const exception = exceptionByDate.get(date);
      if (exception?.closed) continue;
      const weekday = new Intl.DateTimeFormat('en-US', {
        timeZone: config.timezone,
        weekday: 'long',
      }).format(localDateStartUtc(date, config.timezone));
      const weeklyHours = hours.find((entry) => entry.day === weekday);
      const hoursForDay =
        exception?.open && exception.close
          ? { open: exception.open, close: exception.close, closed: false }
          : weeklyHours;
      if (!hoursForDay || hoursForDay.closed) continue;
      if (hoursForDay.open >= hoursForDay.close) {
        throw invalidInput(`Opening hours are invalid for ${weekday}`);
      }

      const openParts = hoursForDay.open.split(':').map(Number);
      const closeParts = hoursForDay.close.split(':').map(Number);
      const openHour = openParts[0] ?? 0;
      const openMinute = openParts[1] ?? 0;
      const closeHour = closeParts[0] ?? 0;
      const closeMinute = closeParts[1] ?? 0;
      const openMinutes = openHour * 60 + openMinute;
      const closeMinutes = closeHour * 60 + closeMinute;
      for (let minutes = openMinutes; minutes + 30 <= closeMinutes; minutes += 30) {
        const hour = String(Math.floor(minutes / 60)).padStart(2, '0');
        const minute = String(minutes % 60).padStart(2, '0');
        const startsAt = localDateTimeToUtc(`${date}T${hour}:${minute}`, config.timezone);
        if (startsAt <= now || startsAt.getTime() > now.getTime() + MAX_AHEAD_DAYS * 86_400_000) {
          continue;
        }
        slots.push({ startsAt, endsAt: new Date(startsAt.getTime() + SLOT_DURATION_MS) });
      }
    }
    if (slots.length > MAX_BULK_SLOTS) {
      throw invalidInput(`Bulk generation is limited to ${MAX_BULK_SLOTS} slots`);
    }
    const created = await this.bookings.createSlots(agentId, slots);
    return { requested: slots.length, created, skipped: slots.length - created };
  }

  async deleteSlots(
    ownerId: string,
    agentId: string,
    input: BulkDeleteSlotsRequest,
  ): Promise<BulkDeleteSlotsResult> {
    const { config } = await this.ownedAgent(ownerId, agentId);
    const today = todayInTimeZone(config.timezone, this.now());
    this.assertDateRange(input.from, input.to, today);
    const from = localDateStartUtc(input.from, config.timezone);
    const to = localDateStartUtc(addLocalDays(input.to, 1), config.timezone);
    const result = await this.bookings.deleteSlots(agentId, from, to);
    return { deleted: result.deleted, skipped: result.total - result.deleted };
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
    contact: BookingContact | null = null,
  ): Promise<BookingReceipt> {
    const result = await this.bookings.confirmOffer(
      ownerId,
      sessionId,
      offerId,
      this.now(),
      randomUUID(),
      contact,
    );
    switch (result.kind) {
      case 'confirmed':
        return {
          appointmentId: result.receipt.appointmentId,
          startsAt: result.receipt.startsAt.toISOString(),
          endsAt: result.receipt.endsAt.toISOString(),
          customerName: result.receipt.customerName,
          customerEmail: result.receipt.customerEmail,
          customerPhone: result.receipt.customerPhone,
          customerTimeZone: result.receipt.customerTimeZone,
          status: 'CONFIRMED',
          sandbox: result.receipt.sandbox,
          manageToken: null,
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
      case 'contact_required':
        throw new HttpError(
          422,
          'BOOKING_CONTACT_REQUIRED',
          'Provide an email address or phone number',
        );
      case 'slot_unavailable':
        throw new HttpError(409, 'SLOT_UNAVAILABLE', 'That slot is no longer available');
    }
  }

  async confirmPublicOffer(
    sessionId: string,
    offerId: string,
    contact: BookingContact,
  ): Promise<BookingReceipt> {
    return this.confirmOffer(null, sessionId, offerId, contact);
  }

  async declinePublicOffer(sessionId: string, offerId: string): Promise<void> {
    return this.declineOffer(null, sessionId, offerId);
  }

  async cancelPublicAppointment(appointmentId: string): Promise<AppointmentDto> {
    const appointment = await this.bookings.cancelPublicAppointment(appointmentId, this.now());
    if (!appointment) {
      throw notFound('Appointment not found');
    }
    return toAppointmentDto(appointment);
  }

  async publicAppointmentSlots(appointmentId: string, from: Date, to: Date): Promise<SlotDto[]> {
    const appointment = await this.bookings.findPublicAppointment(appointmentId);
    if (!appointment) {
      throw notFound('Appointment not found');
    }
    const result = await this.bookings.findAvailableSlots(
      appointment.agentId,
      from,
      to,
      this.now(),
      8,
    );
    return result.slots.map(toSlotDto);
  }

  async reschedulePublicAppointment(
    appointmentId: string,
    slotId: string,
  ): Promise<AppointmentDto> {
    const result = await this.bookings.reschedulePublicAppointment(
      appointmentId,
      slotId,
      this.now(),
    );
    if (result.kind === 'not_found') {
      throw notFound('Appointment not found');
    }
    if (result.kind === 'cancelled') {
      throw new HttpError(409, 'CONFLICT', 'A cancelled appointment cannot be rescheduled');
    }
    if (result.kind === 'slot_unavailable') {
      throw new HttpError(409, 'SLOT_UNAVAILABLE', 'That slot is no longer available');
    }
    return toAppointmentDto(result.appointment);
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
    customerEmail: appointment.customerEmail,
    customerPhone: appointment.customerPhone,
    customerTimeZone: appointment.customerTimeZone,
    status: appointment.status,
    startsAt: appointment.startsAt.toISOString(),
    endsAt: appointment.endsAt.toISOString(),
    createdAt: appointment.createdAt.toISOString(),
    cancelledAt: appointment.cancelledAt ? appointment.cancelledAt.toISOString() : null,
    history: appointment.history.map((event) => ({
      id: event.id,
      type: event.type,
      fromStatus: event.fromStatus,
      toStatus: event.toStatus,
      slotId: event.slotId,
      createdAt: event.createdAt.toISOString(),
    })),
  };
}
