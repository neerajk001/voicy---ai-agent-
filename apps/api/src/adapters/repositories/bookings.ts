import type { OfferStatusValue, SessionModeValue, SessionStatusValue } from './sessions.js';

export interface SlotRecord {
  id: string;
  agentId: string;
  startsAt: Date;
  endsAt: Date;
}

export interface SlotAvailabilityRecord extends SlotRecord {
  booked: boolean;
}

export interface OfferContextRecord {
  id: string;
  sessionId: string;
  turnId: string;
  slotId: string;
  customerName: string;
  sandboxReceiptId: string | null;
  status: OfferStatusValue;
  expiresAt: Date;
  startsAt: Date;
  endsAt: Date;
  mode: SessionModeValue;
  sessionStatus: SessionStatusValue;
  sessionExpiresAt: Date;
  turnStatus: string;
  agentId: string;
  ownerId: string;
  configSnapshot: unknown;
}

export interface OfferRecord {
  id: string;
  startsAt: Date;
  endsAt: Date;
  customerName: string;
  expiresAt: Date;
}

export interface CreateOfferInput {
  sessionId: string;
  turnId: string;
  slotId: string;
  customerName: string;
  expiresAt: Date;
  now: Date;
}

export interface BookingReceiptRecord {
  appointmentId: string;
  startsAt: Date;
  endsAt: Date;
  customerName: string;
  sandbox: boolean;
}

export type ConfirmOfferResult =
  | { kind: 'confirmed'; receipt: BookingReceiptRecord }
  | { kind: 'not_found' }
  | { kind: 'expired' }
  | { kind: 'declined' }
  | { kind: 'session_inactive' }
  | { kind: 'turn_not_succeeded' }
  | { kind: 'booking_disabled' }
  | { kind: 'slot_unavailable' };

export type DeclineOfferResult =
  'declined' | 'already-declined' | 'confirmed' | 'expired' | 'not_found';

export interface AppointmentRecord {
  id: string;
  agentId: string;
  slotId: string;
  customerName: string;
  status: 'CONFIRMED' | 'CANCELLED';
  createdAt: Date;
  cancelledAt: Date | null;
  startsAt: Date;
  endsAt: Date;
}

export interface AppointmentPage {
  items: AppointmentRecord[];
  nextCursor: { createdAt: Date; id: string } | null;
}

export interface ToolExecutionInput {
  turnId: string;
  providerCallId: string;
  toolName: string;
  safeArguments: unknown;
  safeResult: unknown;
  status: 'SUCCEEDED' | 'FAILED';
  durationMs: number;
}

export interface BookingsRepository {
  createSlot(agentId: string, startsAt: Date, endsAt: Date): Promise<SlotRecord | null>;
  deleteSlot(agentId: string, slotId: string): Promise<'deleted' | 'missing' | 'referenced'>;
  listSlots(
    agentId: string,
    from: Date,
    to: Date,
    limit: number,
  ): Promise<SlotAvailabilityRecord[]>;
  getSlot(agentId: string, slotId: string): Promise<SlotAvailabilityRecord | null>;
  findAvailableSlots(
    agentId: string,
    from: Date,
    to: Date,
    now: Date,
    limit: number,
  ): Promise<{ slots: SlotAvailabilityRecord[]; truncated: boolean }>;
  createOffer(input: CreateOfferInput): Promise<OfferRecord>;
  getTurnOffer(turnId: string, now: Date): Promise<OfferRecord | null>;
  declineOfferForTurn(turnId: string, now: Date): Promise<void>;
  confirmOffer(
    ownerId: string | null,
    sessionId: string,
    offerId: string,
    now: Date,
    sandboxReceiptId: string,
  ): Promise<ConfirmOfferResult>;
  declineOffer(
    ownerId: string | null,
    sessionId: string,
    offerId: string,
  ): Promise<DeclineOfferResult>;
  listAppointments(
    agentId: string,
    options: {
      status?: 'CONFIRMED' | 'CANCELLED';
      cursor: { createdAt: Date; id: string } | null;
      limit: number;
    },
  ): Promise<AppointmentPage>;
  cancelAppointment(
    agentId: string,
    appointmentId: string,
    now: Date,
  ): Promise<AppointmentRecord | null>;
  deleteCancelledAppointment(
    agentId: string,
    appointmentId: string,
  ): Promise<'deleted' | 'missing' | 'not-cancelled'>;
  recordToolExecution(input: ToolExecutionInput): Promise<void>;
}
