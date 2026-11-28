import {
  CHECK_AVAILABILITY,
  GET_BUSINESS_INFORMATION,
  PROPOSE_APPOINTMENT,
  checkAvailabilityArgsSchema,
  getBusinessInformationArgsSchema,
  proposeAppointmentArgsSchema,
  addLocalDays,
  localDateRangeUtc,
  todayInTimeZone,
  type AgentConfig,
} from '@voice/contracts';
import type { ToolCall, ToolDefinition } from '@voice/engine';

import type {
  BookingsRepository,
  OfferRecord,
  SlotAvailabilityRecord,
} from '../../adapters/repositories/bookings.js';
import type { SessionModeValue } from '../../adapters/repositories/sessions.js';

export interface BookingToolsOptions {
  bookings: BookingsRepository;
  config: AgentConfig;
  agentId: string;
  sessionId: string;
  turnId: string;
  mode: SessionModeValue;
  sessionExpiresAt: Date;
  offerTtlSeconds: number;
  maxAheadDays?: number;
  now: () => Date;
}

const TOOL_DEFINITIONS = {
  business: {
    name: GET_BUSINESS_INFORMATION,
    description:
      'Return the configured business name, opening information, contact information and FAQs. Use for factual business questions.',
    parameters: {
      type: 'object',
      properties: {},
      required: [],
      additionalProperties: false,
    },
  },
  availability: {
    name: CHECK_AVAILABILITY,
    description:
      'List up to 8 available appointment slots for a local date in the business timezone. Slots are 30 minutes and already booked slots are excluded.',
    parameters: {
      type: 'object',
      properties: {
        date: { type: 'string', description: 'Local date, YYYY-MM-DD' },
      },
      required: ['date'],
      additionalProperties: false,
    },
  },
  propose: {
    name: PROPOSE_APPOINTMENT,
    description:
      'Create a temporary appointment offer for a slot. This is not a booking and is not a hold; the visitor must confirm in the UI.',
    parameters: {
      type: 'object',
      properties: {
        slotId: { type: 'string', description: 'Slot UUID from check_availability' },
        customerName: { type: 'string', description: 'Customer name, 2-80 characters' },
      },
      required: ['slotId', 'customerName'],
      additionalProperties: false,
    },
  },
} satisfies Record<string, ToolDefinition>;

export class BookingTools {
  private readonly options: BookingToolsOptions;
  private latestOffer: OfferRecord | null = null;

  constructor(options: BookingToolsOptions) {
    this.options = options;
  }

  get definitions(): ToolDefinition[] {
    const base = [TOOL_DEFINITIONS.business];
    if (this.options.config.bookingEnabled) {
      return [...base, TOOL_DEFINITIONS.availability, TOOL_DEFINITIONS.propose];
    }
    return base;
  }

  getLatestOffer(): OfferRecord | null {
    return this.latestOffer;
  }

  get sandbox(): boolean {
    return this.options.mode === 'PRIVATE';
  }

  async declineLatestOffer(): Promise<void> {
    if (this.latestOffer) {
      await this.options.bookings.declineOfferForTurn(this.options.turnId, this.options.now());
      this.latestOffer = null;
    }
  }

  async execute(call: ToolCall, _signal: AbortSignal): Promise<unknown> {
    const startedAt = performance.now();
    const finish = async (result: unknown, success: boolean, safeArguments: unknown) => {
      try {
        await this.options.bookings.recordToolExecution({
          turnId: this.options.turnId,
          providerCallId: call.id,
          toolName: call.name,
          safeArguments,
          safeResult: result,
          status: success ? 'SUCCEEDED' : 'FAILED',
          durationMs: Math.round(performance.now() - startedAt),
        });
      } catch {
        // Audit failure must not break the turn.
      }
      return result;
    };

    const failure = (code: string, message: string, safeArguments: unknown = {}) =>
      finish({ ok: false, error: { code, message } }, false, safeArguments);

    switch (call.name) {
      case GET_BUSINESS_INFORMATION: {
        const parsed = getBusinessInformationArgsSchema.safeParse(parseJson(call.argumentsJson));
        if (!parsed.success) {
          return failure('INVALID_ARGUMENTS', 'Invalid arguments');
        }
        return finish(
          {
            ok: true,
            businessName: this.options.config.businessName,
            openingInfo: this.options.config.openingInfo,
            contactInfo: this.options.config.contactInfo,
            faqs: this.options.config.faqs,
          },
          true,
          {},
        );
      }

      case CHECK_AVAILABILITY: {
        const parsed = checkAvailabilityArgsSchema.safeParse(parseJson(call.argumentsJson));
        if (!parsed.success) {
          return failure('INVALID_ARGUMENTS', 'date must be YYYY-MM-DD');
        }
        if (!this.options.config.bookingEnabled) {
          return failure('BOOKING_DISABLED', 'Booking is not enabled for this business');
        }

        const now = this.options.now();
        const timezone = this.options.config.timezone;
        const today = todayInTimeZone(timezone, now);
        const maxDate = addLocalDays(today, this.options.maxAheadDays ?? 90);
        const date = parsed.data.date;
        if (date < today || date > maxDate) {
          return failure('DATE_OUT_OF_RANGE', 'Date must be between today and 90 days ahead');
        }

        const range = localDateRangeUtc(date, timezone);
        try {
          const available = await this.options.bookings.findAvailableSlots(
            this.options.agentId,
            range.start,
            range.end,
            now,
            8,
          );
          return finish(
            {
              ok: true,
              date,
              timezone,
              slots: available.slots.map((slot) => ({
                id: slot.id,
                startsAt: slot.startsAt.toISOString(),
                endsAt: slot.endsAt.toISOString(),
              })),
              truncated: available.truncated,
            },
            true,
            { date },
          );
        } catch {
          return failure('TOOL_UNAVAILABLE', 'Availability is temporarily unavailable', { date });
        }
      }

      case PROPOSE_APPOINTMENT: {
        const parsed = proposeAppointmentArgsSchema.safeParse(parseJson(call.argumentsJson));
        if (!parsed.success) {
          return failure('INVALID_ARGUMENTS', 'slotId and customerName are required');
        }
        if (!this.options.config.bookingEnabled) {
          return failure('BOOKING_DISABLED', 'Booking is not enabled for this business', {
            slotId: parsed.data.slotId,
          });
        }

        const now = this.options.now();
        let slot: SlotAvailabilityRecord | null;
        try {
          slot = await this.options.bookings.getSlot(this.options.agentId, parsed.data.slotId);
        } catch {
          return failure('TOOL_UNAVAILABLE', 'Booking is temporarily unavailable');
        }
        if (!slot || slot.booked || slot.startsAt.getTime() <= now.getTime()) {
          return failure('SLOT_UNAVAILABLE', 'That slot is not available', {
            slotId: parsed.data.slotId,
          });
        }

        const expiresAt = new Date(
          Math.min(
            now.getTime() + this.options.offerTtlSeconds * 1_000,
            this.options.sessionExpiresAt.getTime(),
            slot.startsAt.getTime(),
          ),
        );
        if (expiresAt.getTime() <= now.getTime()) {
          return failure('SLOT_UNAVAILABLE', 'That slot is not available', {
            slotId: parsed.data.slotId,
          });
        }

        try {
          const offer = await this.options.bookings.createOffer({
            sessionId: this.options.sessionId,
            turnId: this.options.turnId,
            slotId: slot.id,
            customerName: parsed.data.customerName,
            expiresAt,
            now,
          });
          this.latestOffer = offer;
          return finish(
            {
              ok: true,
              offerId: offer.id,
              startsAt: offer.startsAt.toISOString(),
              endsAt: offer.endsAt.toISOString(),
              expiresAt: offer.expiresAt.toISOString(),
              confirmationRequired: true,
            },
            true,
            { slotId: slot.id },
          );
        } catch {
          return failure('TOOL_UNAVAILABLE', 'Booking is temporarily unavailable', {
            slotId: parsed.data.slotId,
          });
        }
      }

      default:
        return failure('UNKNOWN_TOOL', 'Unknown tool');
    }
  }
}

function parseJson(value: string): unknown {
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}
