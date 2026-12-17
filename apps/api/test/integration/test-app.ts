import {
  MockLanguageModel,
  MockSpeechToTextProvider,
  type LLMProvider,
  type STTProvider,
} from '@voice/engine';
import type { PrismaClient } from '@voice/db';
import pino from 'pino';

import { PrismaAgentsRepository } from '../../src/adapters/repositories/prisma-agents.js';
import { PrismaAnalyticsRepository } from '../../src/adapters/repositories/analytics.js';
import { PrismaAvailabilityExceptionsRepository } from '../../src/adapters/repositories/availability-exceptions.js';
import { PrismaBookingsRepository } from '../../src/adapters/repositories/prisma-bookings.js';
import { PrismaSessionsRepository } from '../../src/adapters/repositories/prisma-sessions.js';
import { PrismaUsageRepository } from '../../src/adapters/repositories/usage.js';
import { PrismaUserRepository } from '../../src/adapters/repositories/prisma-users.js';
import { createApp } from '../../src/app.js';
import { createOwnerAuth } from '../../src/middleware/auth.js';
import { AgentsService } from '../../src/modules/agents/agents-service.js';
import { AnalyticsService } from '../../src/modules/analytics/analytics-service.js';
import { AvailabilityService } from '../../src/modules/availability/availability-service.js';
import { BookingsService } from '../../src/modules/bookings/bookings-service.js';
import { PublicService } from '../../src/modules/public/public-service.js';
import { createPublicRouter } from '../../src/modules/public/public-router.js';
import { PublishService } from '../../src/modules/publish/publish-service.js';
import { createOwnerRouter } from '../../src/modules/owner-router.js';
import { SessionsService } from '../../src/modules/sessions/sessions-service.js';
import { SpendAccounting } from '../../src/modules/sessions/spend-accounting.js';

const silentLogger = pino({ level: 'silent' });

export interface IntegrationAppOptions {
  prisma: PrismaClient;
  llm?: LLMProvider;
  stt?: STTProvider;
  maxAgentsPerOwner?: number;
  sessionTtlSeconds?: number;
  maxTurnsPerSession?: number;
  privateOwnerTurnsPerDay?: number;
  maxAudioBytes?: number;
  maxAudioSeconds?: number;
  turnDeadlineMs?: number;
  turnLeaseMs?: number;
  maxHistoryTurns?: number;
  maxModelOutputTokens?: number;
  maxModelInputTokens?: number;
  maxConcurrentTurns?: number;
  offerTtlSeconds?: number;
  publicEnabled?: boolean;
  hmacSecret?: string;
  ipStartsPer10Min?: number;
  ipTurnsPerDay?: number;
  agentTurnsPerDay?: number;
  ownerTurnsPerDay?: number;
  bookingConfirmsPerDay?: number;
  appointmentActionsPer10Min?: number;
  globalTurnsPerDay?: number;
  nodeEnv?: 'development' | 'test' | 'production';
  aiMode?: 'mock' | 'live';
  appOrigin?: string;
  dailyBudgetUsdMicros?: number;
  monthlyBudgetUsdMicros?: number;
  ownerDailyBudgetUsdMicros?: number;
  ownerMonthlyBudgetUsdMicros?: number;
  privateOwnerDailyBudgetUsdMicros?: number;
  privateOwnerMonthlyBudgetUsdMicros?: number;
  llmInputUsdMicrosPerMillion?: number;
  llmOutputUsdMicrosPerMillion?: number;
  sttUsdMicrosPerMinute?: number;
  trustProxy?: boolean | number | string;
}

export function buildIntegrationApp(options: IntegrationAppOptions) {
  const agentsRepository = new PrismaAgentsRepository(options.prisma);
  const sessionsRepository = new PrismaSessionsRepository(options.prisma);
  const bookingsRepository = new PrismaBookingsRepository(options.prisma);
  const availabilityExceptionsRepository = new PrismaAvailabilityExceptionsRepository(
    options.prisma,
  );
  const usageRepository = new PrismaUsageRepository(options.prisma, {
    privateOwnerTurnsPerDay: options.privateOwnerTurnsPerDay,
    publicOwnerTurnsPerDay: options.ownerTurnsPerDay,
    privateOwnerDailyBudgetUsdMicros: options.privateOwnerDailyBudgetUsdMicros,
    privateOwnerMonthlyBudgetUsdMicros: options.privateOwnerMonthlyBudgetUsdMicros,
    publicOwnerDailyBudgetUsdMicros: options.ownerDailyBudgetUsdMicros,
    publicOwnerMonthlyBudgetUsdMicros: options.ownerMonthlyBudgetUsdMicros,
  });
  const spendAccounting =
    options.aiMode === 'live'
      ? new SpendAccounting({
          usage: usageRepository,
          aiMode: 'live',
          maxModelInputTokens: options.maxModelInputTokens ?? 8_000,
          maxModelOutputTokens: options.maxModelOutputTokens ?? 256,
          maxAudioSeconds: options.maxAudioSeconds ?? 30,
          llmInputUsdMicrosPerMillion: options.llmInputUsdMicrosPerMillion ?? 0,
          llmOutputUsdMicrosPerMillion: options.llmOutputUsdMicrosPerMillion ?? 0,
          sttUsdMicrosPerMinute: options.sttUsdMicrosPerMinute ?? 0,
          dailyBudgetUsdMicros: options.dailyBudgetUsdMicros ?? 0,
          monthlyBudgetUsdMicros: options.monthlyBudgetUsdMicros ?? 0,
          privateOwnerDailyBudgetUsdMicros: options.privateOwnerDailyBudgetUsdMicros ?? 1_000_000,
          privateOwnerMonthlyBudgetUsdMicros:
            options.privateOwnerMonthlyBudgetUsdMicros ?? 10_000_000,
          publicOwnerDailyBudgetUsdMicros: options.ownerDailyBudgetUsdMicros ?? 1_000_000,
          publicOwnerMonthlyBudgetUsdMicros: options.ownerMonthlyBudgetUsdMicros ?? 10_000_000,
          reservationStaleMs: 300_000,
        })
      : undefined;
  const analyticsRepository = new PrismaAnalyticsRepository(options.prisma);
  const auth = createOwnerAuth({
    mode: 'test',
    clerkConfigured: false,
    users: new PrismaUserRepository(options.prisma),
  });
  const agents = new AgentsService({
    agents: agentsRepository,
    sessions: sessionsRepository,
    maxAgentsPerOwner: options.maxAgentsPerOwner ?? 5,
    sessionTtlSeconds: options.sessionTtlSeconds ?? 300,
    maxTurnsPerSession: options.maxTurnsPerSession ?? 20,
  });
  const sessions = new SessionsService({
    sessions: sessionsRepository,
    agents: agentsRepository,
    bookings: bookingsRepository,
    stt: options.stt ?? new MockSpeechToTextProvider(),
    llm: options.llm ?? new MockLanguageModel(),
    maxTurnsPerSession: options.maxTurnsPerSession ?? 20,
    turnLeaseMs: options.turnLeaseMs ?? 45_000,
    turnDeadlineMs: options.turnDeadlineMs ?? 35_000,
    maxHistoryTurns: options.maxHistoryTurns ?? 8,
    maxModelOutputTokens: options.maxModelOutputTokens ?? 256,
    privateOwnerTurnsPerDay: options.privateOwnerTurnsPerDay ?? 100,
    spendAccounting,
    offerTtlSeconds: options.offerTtlSeconds ?? 120,
    maxConcurrentTurns: options.maxConcurrentTurns ?? 4,
  });
  const availability = new AvailabilityService(agentsRepository, availabilityExceptionsRepository);
  const bookings = new BookingsService({
    bookings: bookingsRepository,
    agents: agentsRepository,
    availabilityExceptions: availabilityExceptionsRepository,
  });
  const publish = new PublishService({
    agents: agentsRepository,
    sessions: sessionsRepository,
    appOrigin: options.appOrigin ?? 'http://localhost:3000',
    publicEnabled: options.publicEnabled ?? true,
    aiMode: options.aiMode ?? 'mock',
    nodeEnv: options.nodeEnv ?? 'test',
  });
  const analytics = new AnalyticsService(agentsRepository, analyticsRepository);
  const publicEnabled = options.publicEnabled ?? true;
  const publicService = new PublicService({
    agents: agentsRepository,
    sessions: sessionsRepository,
    usage: usageRepository,
    sessionsService: sessions,
    bookingsService: bookings,
    publicEnabled,
    hmacSecret: options.hmacSecret ?? 'test-hmac-secret-0123456789abcdef',
    sessionTtlSeconds: options.sessionTtlSeconds ?? 300,
    maxTurnsPerSession: options.maxTurnsPerSession ?? 20,
    ipStartsPer10Min: options.ipStartsPer10Min ?? 5,
    ipTurnsPerDay: options.ipTurnsPerDay ?? 20,
    agentTurnsPerDay: options.agentTurnsPerDay ?? 100,
    ownerTurnsPerDay: options.ownerTurnsPerDay ?? 500,
    bookingConfirmsPerDay: options.bookingConfirmsPerDay ?? 20,
    appointmentActionsPer10Min: options.appointmentActionsPer10Min ?? 20,
    globalTurnsPerDay: options.globalTurnsPerDay ?? 300,
  });

  const app = createApp({
    readiness: async () => true,
    logger: silentLogger,
    apiRouter: createOwnerRouter({
      auth,
      users: new PrismaUserRepository(options.prisma),
      agents,
      sessions,
      bookings,
      availability,
      publish,
      analytics,
      usage: usageRepository,
      maxAudioBytes: options.maxAudioBytes ?? 5_242_880,
      maxAudioSeconds: options.maxAudioSeconds ?? 30,
    }),
    publicRouter: createPublicRouter({
      public: publicService,
      publicEnabled,
      maxAudioBytes: options.maxAudioBytes ?? 5_242_880,
      maxAudioSeconds: options.maxAudioSeconds ?? 30,
    }),
    trustProxy: options.trustProxy,
  });

  return { app, agentsRepository, sessionsRepository, publicService };
}

export const agentConfigFixture = {
  schemaVersion: 1,
  businessName: 'Demo Studio',
  systemPrompt: 'Be concise.',
  timezone: 'Asia/Kolkata',
  language: 'en',
  voicePreference: null,
  openingInfo: 'Mon-Sat 9am-6pm',
  contactInfo: 'hello@example.test',
  faqs: [{ question: 'Walk-ins?', answer: 'Until 5pm.' }],
  bookingEnabled: true,
};

export function agentBody(name = 'Front desk') {
  return { name, config: agentConfigFixture };
}

export function makeWav(seconds: number, sampleRate = 8_000): Buffer {
  const samples = Math.floor(sampleRate * seconds);
  const dataLength = samples * 2;
  const buffer = Buffer.alloc(44 + dataLength);
  buffer.write('RIFF', 0, 'ascii');
  buffer.writeUInt32LE(36 + dataLength, 4);
  buffer.write('WAVE', 8, 'ascii');
  buffer.write('fmt ', 12, 'ascii');
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(1, 22);
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(sampleRate * 2, 28);
  buffer.writeUInt16LE(2, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write('data', 36, 'ascii');
  buffer.writeUInt32LE(dataLength, 40);
  return buffer;
}

export function countingLlm(options: { delayMs?: number } = {}) {
  let calls = 0;
  let lastRequest: Parameters<LLMProvider['start']>[0] | null = null;
  const llm: LLMProvider = {
    mode: 'mock',
    async start(request) {
      calls += 1;
      lastRequest = request;
      if (options.delayMs) {
        await new Promise((resolve) => setTimeout(resolve, options.delayMs));
      }
      return { text: 'Mock answer.', calls: [], continuation: null };
    },
    async continue(step) {
      return step;
    },
  };
  return {
    llm,
    getCalls: () => calls,
    getLastRequest: () => lastRequest,
  };
}
