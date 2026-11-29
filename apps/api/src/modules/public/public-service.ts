import {
  agentConfigSchema,
  PUBLIC_NOTICE_VERSION,
  type AgentConfig,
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
  windowForMonth,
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
  ipStartsPer10Min: number;
  ipTurnsPerDay: number;
  agentTurnsPerDay: number;
  globalTurnsPerDay: number;
  aiMode: 'mock' | 'live';
  dailyBudgetUsdMicros: number;
  monthlyBudgetUsdMicros: number;
  maxModelInputTokens?: number;
  maxModelOutputTokens?: number;
  maxAudioSeconds?: number;
  llmInputUsdMicrosPerMillion?: number;
  llmOutputUsdMicrosPerMillion?: number;
  sttUsdMicrosPerMinute?: number;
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
    if (
      this.options.aiMode === 'live' &&
      (this.options.dailyBudgetUsdMicros <= 0 || this.options.monthlyBudgetUsdMicros <= 0)
    ) {
      throw new HttpError(429, 'QUOTA_EXCEEDED', 'Live public budget is not configured');
    }
  }

  perTurnReservationMicros(): number {
    const inputPrice = this.options.llmInputUsdMicrosPerMillion ?? 0;
    const outputPrice = this.options.llmOutputUsdMicrosPerMillion ?? 0;
    const sttPrice = this.options.sttUsdMicrosPerMinute ?? 0;
    const inputTokens = this.options.maxModelInputTokens ?? 8_000;
    const outputTokens = this.options.maxModelOutputTokens ?? 256;
    const audioSeconds = this.options.maxAudioSeconds ?? 30;
    const llmInputMicros = Math.ceil((inputTokens * inputPrice) / 1_000_000);
    const llmOutputMicros = Math.ceil((outputTokens * outputPrice) / 1_000_000);
    const sttMicros = Math.ceil((audioSeconds * sttPrice) / 60);
    return llmInputMicros + llmOutputMicros + sttMicros;
  }

  private async reserveSpendBudget(now: Date): Promise<void> {
    const micros = this.perTurnReservationMicros();
    if (micros <= 0) {
      throw new HttpError(429, 'QUOTA_EXCEEDED', 'Live public pricing is not configured');
    }
    const daily = await this.options.usage.reserveMicros({
      scopeKey: 'spend-daily',
      windowKind: 'day',
      windowStart: windowForDay(now),
      micros,
      limit: this.options.dailyBudgetUsdMicros,
      now,
    });
    if (!daily) {
      throw new HttpError(429, 'QUOTA_EXCEEDED', 'Daily live budget exhausted');
    }
    const monthly = await this.options.usage.reserveMicros({
      scopeKey: 'spend-monthly',
      windowKind: 'month',
      windowStart: windowForMonth(now),
      micros,
      limit: this.options.monthlyBudgetUsdMicros,
      now,
    });
    if (!monthly) {
      throw new HttpError(429, 'QUOTA_EXCEEDED', 'Monthly live budget exhausted');
    }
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
  ): Promise<Awaited<ReturnType<SessionsService['submitPublicTurn']>>> {
    this.assertEnabled();
    this.assertSpendConfigured();
    const now = this.now();
    const ipHash = hashIp(ip, this.options.hmacSecret);
    if (this.options.aiMode === 'live') {
      await this.reserveSpendBudget(now);
    }
    return this.options.sessionsService.submitPublicTurn(
      session.id,
      session.tokenHash,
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
          scopeKey: 'global',
          windowKind: 'day',
          windowStart: windowForDay(now),
          limit: this.options.globalTurnsPerDay,
        },
      ],
      clientTurnId,
      input,
    );
  }

  async endSession(session: SessionPublicRecord): Promise<void> {
    this.assertEnabled();
    await this.options.sessions.endPublicSession(session.id, this.now());
  }

  async confirmOffer(session: SessionPublicRecord, offerId: string) {
    this.assertEnabled();
    return this.options.bookingsService.confirmPublicOffer(session.id, offerId);
  }

  async declineOffer(session: SessionPublicRecord, offerId: string): Promise<void> {
    this.assertEnabled();
    await this.options.bookingsService.declinePublicOffer(session.id, offerId);
  }

  clientIp(request: { ip?: string; socket?: { remoteAddress?: string } }): string {
    return request.ip ?? request.socket?.remoteAddress ?? 'unknown';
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
