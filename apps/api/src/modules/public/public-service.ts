import { createHmac, timingSafeEqual } from 'node:crypto';

import {
  agentConfigSchema,
  PUBLIC_NOTICE_VERSION,
  type AgentConfig,
  type BookingContact,
  type PublicAgentDisplay,
  type PublicSessionCreated,
} from '@voice/contracts';

import type { AgentsRepository } from '../../adapters/repositories/agents.js';
import type {
  SessionPublicRecord,
  SessionsRepository,
} from '../../adapters/repositories/sessions.js';
import type { UsageRepository } from '../../adapters/repositories/usage.js';
import type { BookingsService } from '../bookings/bookings-service.js';
import { HttpError, notFound } from '../../errors.js';
import type { SessionTurnInput } from '../sessions/sessions-service.js';
import type { SessionsService } from '../sessions/sessions-service.js';

import {
  createSessionToken,
  hashIp,
  hashToken,
  windowFor10Minutes,
  windowForDay,
} from './tokens.js';

export interface PublicServiceOptions {
  agents: AgentsRepository;
  sessions: SessionsRepository;
  usage: UsageRepository;
  sessionsService: SessionsService;
  bookingsService: BookingsService;
  publicEnabled: boolean;
  hmacSecret: string;
  sessionTtlSeconds: number;
  maxTurnsPerSession: number;
  ipStartsPer10Min: number;
  ipTurnsPerDay: number;
  agentTurnsPerDay: number;
  ownerTurnsPerDay: number;
  bookingConfirmsPerDay: number;
  appointmentActionsPer10Min: number;
  globalTurnsPerDay: number;
  now?: () => Date;
}

export class PublicService {
  private readonly options: PublicServiceOptions;
  private readonly now: () => Date;

  constructor(options: PublicServiceOptions) {
    this.options = options;
    this.now = options.now ?? (() => new Date());
  }

  assertEnabled(): void {
    if (!this.options.publicEnabled) {
      throw new HttpError(403, 'PUBLIC_DISABLED', 'Public access is disabled');
    }
  }

  assertSpendConfigured(): void {
    this.options.sessionsService.assertSpendConfigured('public');
  }

  async getDisplay(slug: string): Promise<PublicAgentDisplay> {
    this.assertEnabled();
    const agent = await this.options.agents.findBySlug(slug);
    if (!agent?.publishedConfig) {
      throw notFound('Not found');
    }
    const config = agentConfigSchema.parse(agent.publishedConfig);
    return toDisplay(agent, config);
  }

  async startSession(slug: string, ip: string): Promise<PublicSessionCreated> {
    this.assertEnabled();
    this.assertSpendConfigured();
    const agent = await this.options.agents.findBySlug(slug);
    if (!agent?.publishedConfig) {
      throw notFound('Not found');
    }
    agentConfigSchema.parse(agent.publishedConfig);

    const now = this.now();
    const allowed = await this.options.usage.reserve({
      scopeKey: `public-ip-start:${hashIp(ip, this.options.hmacSecret)}`,
      windowKind: '10m',
      windowStart: windowFor10Minutes(now),
      limit: this.options.ipStartsPer10Min,
      now,
    });
    if (!allowed) {
      throw new HttpError(429, 'RATE_LIMIT', 'Too many sessions from this network');
    }

    const token = createSessionToken();
    const expiresAt = new Date(now.getTime() + this.options.sessionTtlSeconds * 1_000);
    const session = await this.options.sessions.createPublic({
      agentId: agent.id,
      configSnapshot: agent.publishedConfig,
      configRevision: agent.publishedRevision,
      consentAt: now,
      noticeVersion: PUBLIC_NOTICE_VERSION,
      expiresAt,
      tokenHash: token.hash,
    });

    return {
      sessionId: session.id,
      sessionToken: token.raw,
      expiresAt: session.expiresAt.toISOString(),
      status: 'ACTIVE',
      maxTurns: this.options.maxTurnsPerSession,
    };
  }

  async findTokenSession(sessionId: string, rawToken: string): Promise<SessionPublicRecord | null> {
    const session = await this.options.sessions.findPublicSession(sessionId, hashToken(rawToken));
    return session ?? null;
  }

  async submitTurn(
    session: SessionPublicRecord,
    ip: string,
    clientTurnId: string,
    input: SessionTurnInput,
    signal?: AbortSignal,
  ): Promise<Awaited<ReturnType<SessionsService['submitPublicTurn']>>> {
    this.assertEnabled();
    this.assertSpendConfigured();
    const now = this.now();
    const ipHash = hashIp(ip, this.options.hmacSecret);
    return this.options.sessionsService.submitPublicTurn(
      session.id,
      session.tokenHash,
      session.ownerId,
      [
        {
          scopeKey: `public-ip-turn:${ipHash}`,
          windowKind: 'day',
          windowStart: windowForDay(now),
          limit: this.options.ipTurnsPerDay,
        },
        {
          scopeKey: `public-agent:${session.agentId}`,
          windowKind: 'day',
          windowStart: windowForDay(now),
          limit: this.options.agentTurnsPerDay,
        },
        {
          scopeKey: `public-owner:${session.ownerId}`,
          windowKind: 'day',
          windowStart: windowForDay(now),
          limit: this.options.ownerTurnsPerDay,
        },
        {
          scopeKey: 'global',
          windowKind: 'day',
          windowStart: windowForDay(now),
          limit: this.options.globalTurnsPerDay,
        },
      ],
      clientTurnId,
      input,
      undefined,
      signal,
    );
  }

  async endSession(session: SessionPublicRecord): Promise<void> {
    this.assertEnabled();
    await this.options.sessions.endPublicSession(session.id, this.now());
  }

  async confirmOffer(session: SessionPublicRecord, offerId: string, contact: BookingContact) {
    this.assertEnabled();
    const allowed = await this.options.usage.reserve({
      scopeKey: `public-booking-confirm-session:${session.tokenHash}`,
      windowKind: 'day',
      windowStart: windowForDay(this.now()),
      limit: this.options.bookingConfirmsPerDay,
      now: this.now(),
    });
    if (!allowed) {
      throw new HttpError(429, 'RATE_LIMIT', 'Too many booking confirmation attempts');
    }
    const receipt = await this.options.bookingsService.confirmPublicOffer(
      session.id,
      offerId,
      contact,
    );
    return {
      ...receipt,
      manageToken: receipt.sandbox
        ? null
        : createBookingManageToken(receipt.appointmentId, this.now(), this.options.hmacSecret),
    };
  }

  async cancelAppointment(appointmentId: string, token: string, ip: string) {
    this.assertEnabled();
    await this.reserveAppointmentAction(ip);
    if (!verifyBookingManageToken(token, appointmentId, this.now(), this.options.hmacSecret)) {
      throw notFound('Appointment not found');
    }
    return this.options.bookingsService.cancelPublicAppointment(appointmentId);
  }

  async appointmentSlots(appointmentId: string, token: string, from: Date, to: Date, ip: string) {
    this.assertEnabled();
    await this.reserveAppointmentAction(ip);
    if (!verifyBookingManageToken(token, appointmentId, this.now(), this.options.hmacSecret)) {
      throw notFound('Appointment not found');
    }
    return this.options.bookingsService.publicAppointmentSlots(appointmentId, from, to);
  }

  async rescheduleAppointment(appointmentId: string, token: string, slotId: string, ip: string) {
    this.assertEnabled();
    await this.reserveAppointmentAction(ip);
    if (!verifyBookingManageToken(token, appointmentId, this.now(), this.options.hmacSecret)) {
      throw notFound('Appointment not found');
    }
    return this.options.bookingsService.reschedulePublicAppointment(appointmentId, slotId);
  }

  private async reserveAppointmentAction(ip: string): Promise<void> {
    const allowed = await this.options.usage.reserve({
      scopeKey: `public-appointment-action:${hashIp(ip, this.options.hmacSecret)}`,
      windowKind: '10m',
      windowStart: windowFor10Minutes(this.now()),
      limit: this.options.appointmentActionsPer10Min,
      now: this.now(),
    });
    if (!allowed) {
      throw new HttpError(429, 'RATE_LIMIT', 'Too many appointment management requests');
    }
  }

  async declineOffer(session: SessionPublicRecord, offerId: string): Promise<void> {
    this.assertEnabled();
    await this.options.bookingsService.declinePublicOffer(session.id, offerId);
  }

  clientIp(request: { ip?: string; socket?: { remoteAddress?: string } }): string {
    return request.ip ?? request.socket?.remoteAddress ?? 'unknown';
  }
}

const BOOKING_MANAGE_TTL_SECONDS = 30 * 24 * 60 * 60;

function createBookingManageToken(appointmentId: string, now: Date, secret: string): string {
  const payload = Buffer.from(
    JSON.stringify({
      appointmentId,
      expiresAt: Math.floor(now.getTime() / 1000) + BOOKING_MANAGE_TTL_SECONDS,
    }),
  ).toString('base64url');
  const signature = createHmac('sha256', secret).update(payload).digest('base64url');
  return `${payload}.${signature}`;
}

function verifyBookingManageToken(
  token: string,
  appointmentId: string,
  now: Date,
  secret: string,
): boolean {
  const [payload, signature] = token.split('.');
  if (!payload || !signature || payload.length > 512 || signature.length > 128) {
    return false;
  }
  try {
    const expected = createHmac('sha256', secret).update(payload).digest('base64url');
    const expectedBytes = Buffer.from(expected);
    const signatureBytes = Buffer.from(signature);
    if (
      expectedBytes.length !== signatureBytes.length ||
      !timingSafeEqual(expectedBytes, signatureBytes)
    ) {
      return false;
    }
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      appointmentId?: unknown;
      expiresAt?: unknown;
    };
    return (
      parsed.appointmentId === appointmentId &&
      typeof parsed.expiresAt === 'number' &&
      parsed.expiresAt > Math.floor(now.getTime() / 1000)
    );
  } catch {
    return false;
  }
}

function toDisplay(agent: AgentSummarySource, config: AgentConfig): PublicAgentDisplay {
  return {
    displayName: agent.name,
    businessName: config.businessName,
    timezone: config.timezone,
    language: 'en',
    voicePreference: config.voicePreference,
    bookingEnabled: config.bookingEnabled,
    noticeVersion: PUBLIC_NOTICE_VERSION,
  };
}

type AgentSummarySource = {
  name: string;
};
