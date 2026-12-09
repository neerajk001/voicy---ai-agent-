import { z } from 'zod';

import { isValidTimeZone, uuidSchema } from './agent.js';
import { DATE_PATTERN, parseLocalDate } from './time.js';

export const GET_BUSINESS_INFORMATION = 'get_business_information';
export const CHECK_AVAILABILITY = 'check_availability';
export const PROPOSE_APPOINTMENT = 'propose_appointment';

export const toolNameSchema = z.enum([
  GET_BUSINESS_INFORMATION,
  CHECK_AVAILABILITY,
  PROPOSE_APPOINTMENT,
]);

export const getBusinessInformationArgsSchema = z.object({}).strict();

export const checkAvailabilityArgsSchema = z
  .object({
    date: z
      .string()
      .regex(DATE_PATTERN, 'Date must be YYYY-MM-DD')
      .refine((value) => {
        try {
          parseLocalDate(value);
          return true;
        } catch {
          return false;
        }
      }, 'Invalid calendar date'),
  })
  .strict();

const CONTROL_CHARACTERS = /[\u0000-\u001F\u007F]/;

export const proposeAppointmentArgsSchema = z
  .object({
    slotId: uuidSchema,
    customerName: z
      .string()
      .min(2)
      .max(80)
      .refine((value) => !CONTROL_CHARACTERS.test(value), 'Control characters are not allowed'),
  })
  .strict();

export type CheckAvailabilityArgs = z.infer<typeof checkAvailabilityArgsSchema>;
export type ProposeAppointmentArgs = z.infer<typeof proposeAppointmentArgsSchema>;

const bookingEmailSchema = z.string().trim().min(3).max(254).email();
const bookingPhoneSchema = z
  .string()
  .trim()
  .min(7)
  .max(32)
  .regex(/^\+?[0-9().\-\s]+$/, 'Phone number contains unsupported characters')
  .refine((value) => (value.match(/\d/g)?.length ?? 0) >= 7, 'Phone number is too short');
const bookingTimeZoneSchema = z.string().min(1).max(64).refine(isValidTimeZone, {
  message: 'Invalid IANA timezone',
});

export const bookingContactSchema = z
  .object({
    customerEmail: bookingEmailSchema.optional(),
    customerPhone: bookingPhoneSchema.optional(),
    customerTimeZone: bookingTimeZoneSchema.optional(),
  })
  .strict();

export type BookingContact = z.infer<typeof bookingContactSchema>;

export const confirmOfferRequestSchema = z
  .object({
    confirmed: z.literal(true),
    customerEmail: bookingEmailSchema.optional(),
    customerPhone: bookingPhoneSchema.optional(),
    customerTimeZone: bookingTimeZoneSchema.optional(),
  })
  .strict();
export const declineOfferRequestSchema = z.object({}).strict();

export const createSlotRequestSchema = z
  .object({
    startsAt: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/, 'startsAt must be UTC ISO'),
  })
  .strict();

export const slotListQuerySchema = z
  .object({
    from: z.string().regex(DATE_PATTERN).optional(),
    to: z.string().regex(DATE_PATTERN).optional(),
    cursor: z.string().max(512).optional(),
    limit: z.coerce.number().int().min(1).max(200).default(100),
  })
  .strict();

export const appointmentListQuerySchema = z
  .object({
    status: z.enum(['CONFIRMED', 'CANCELLED']).optional(),
    cursor: z.string().max(512).optional(),
    limit: z.coerce.number().int().min(1).max(100).default(20),
  })
  .strict();

export type CreateSlotRequest = z.infer<typeof createSlotRequestSchema>;
export type SlotListQuery = z.infer<typeof slotListQuerySchema>;
export type AppointmentListQuery = z.infer<typeof appointmentListQuerySchema>;

export interface SlotDto {
  id: string;
  startsAt: string;
  endsAt: string;
  booked: boolean;
}

export interface AvailabilityResult {
  date: string;
  timezone: string;
  slots: Array<{ id: string; startsAt: string; endsAt: string }>;
  truncated: boolean;
}

export interface OfferDto {
  id: string;
  startsAt: string;
  endsAt: string;
  customerName: string;
  expiresAt: string;
  sandbox: boolean;
}

export interface BookingReceipt {
  appointmentId: string;
  startsAt: string;
  endsAt: string;
  customerName: string;
  customerEmail: string | null;
  customerPhone: string | null;
  customerTimeZone: string | null;
  status: 'CONFIRMED';
  sandbox: boolean;
  manageToken: string | null;
}

export interface AppointmentDto {
  id: string;
  slotId: string;
  customerName: string;
  customerEmail: string | null;
  customerPhone: string | null;
  customerTimeZone: string | null;
  status: 'CONFIRMED' | 'CANCELLED';
  startsAt: string;
  endsAt: string;
  createdAt: string;
  cancelledAt: string | null;
  history: AppointmentHistoryEntry[];
}

export interface AppointmentHistoryEntry {
  id: string;
  type: 'CONFIRMED' | 'CANCELLED' | 'RESCHEDULED';
  fromStatus: 'CONFIRMED' | 'CANCELLED' | null;
  toStatus: 'CONFIRMED' | 'CANCELLED';
  slotId: string | null;
  createdAt: string;
}
