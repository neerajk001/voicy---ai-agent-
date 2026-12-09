import { randomBytes } from 'node:crypto';

import {
  GroqSpeechToTextProvider,
  MockLanguageModel,
  MockSpeechToTextProvider,
  OpenAILanguageModel,
  assertLiveModelConfigured,
  type GroqTranscriptionClient,
  type LLMProvider,
  type OpenAIResponsesClient,
  type OpenAIResponsesResult,
  type STTProvider,
} from '@voice/engine';
import { createPrismaClient } from '@voice/db';
import { clerkMiddleware } from '@clerk/express';
import Groq from 'groq-sdk';
import OpenAI from 'openai';
import type { RequestHandler } from 'express';

import { PrismaAgentsRepository } from './adapters/repositories/prisma-agents.js';
import { PrismaAnalyticsRepository } from './adapters/repositories/analytics.js';
import { PrismaAvailabilityExceptionsRepository } from './adapters/repositories/availability-exceptions.js';
import {
  AppointmentNotificationScheduler,
  DisabledEmailProvider,
  MockEmailProvider,
  PrismaAppointmentNotificationRepository,
} from './adapters/repositories/appointment-notifications.js';
import { PrismaBookingsRepository } from './adapters/repositories/prisma-bookings.js';
import { PrismaSessionsRepository } from './adapters/repositories/prisma-sessions.js';
import { PrismaUsageRepository } from './adapters/repositories/usage.js';
import { PrismaUserRepository } from './adapters/repositories/prisma-users.js';
import { createApp } from './app.js';
import { ConfigError, loadConfig, loadEnvFiles, type AppConfig } from './config.js';
import { createLogger } from './logger.js';
import { createOwnerAuth } from './middleware/auth.js';
import { AgentsService } from './modules/agents/agents-service.js';
import { AvailabilityService } from './modules/availability/availability-service.js';
import { AnalyticsService } from './modules/analytics/analytics-service.js';
import { BookingsService } from './modules/bookings/bookings-service.js';
import { createOwnerRouter } from './modules/owner-router.js';
import { PublicService } from './modules/public/public-service.js';
import { createPublicRouter } from './modules/public/public-router.js';
import { PublishService } from './modules/publish/publish-service.js';
import { PrismaRetentionStore, RetentionService } from './modules/retention/retention-service.js';
import { RetentionScheduler } from './modules/retention/scheduler.js';
import { SessionsService } from './modules/sessions/sessions-service.js';

loadEnvFiles();
const config = loadConfig();
const logger = createLogger(config);

const prisma = config.databaseUrl
  ? createPrismaClient({ datasourceUrl: config.databaseUrl })
  : null;

if (!prisma) {
  logger.warn('DATABASE_URL is not set; readiness checks and owner APIs will be unavailable');
}

const clerkConfigured = Boolean(config.clerkSecretKey && config.clerkPublishableKey);
if (config.authMode === 'clerk' && !clerkConfigured) {
  logger.warn('Clerk keys are not configured; owner API requests will return 503');
}

const providers = createVoiceProviders(config);

const users = prisma ? new PrismaUserRepository(prisma) : null;
const agentsRepository = prisma ? new PrismaAgentsRepository(prisma) : null;
const sessionsRepository = prisma ? new PrismaSessionsRepository(prisma) : null;
const bookingsRepository = prisma ? new PrismaBookingsRepository(prisma) : null;
const availabilityExceptionsRepository = prisma
  ? new PrismaAvailabilityExceptionsRepository(prisma)
  : null;
const usageRepository = prisma
  ? new PrismaUsageRepository(prisma, {
      privateOwnerTurnsPerDay: config.privateOwnerTurnsPerDay,
      publicOwnerTurnsPerDay: config.publicOwnerTurnsPerDay,
      publicOwnerDailyBudgetUsdMicros: config.publicOwnerDailyBudgetUsdMicros,
      publicOwnerMonthlyBudgetUsdMicros: config.publicOwnerMonthlyBudgetUsdMicros,
    })
  : null;
const analyticsRepository = prisma ? new PrismaAnalyticsRepository(prisma) : null;
const authHandler = users
  ? createOwnerAuth({
      mode: config.authMode,
      clerkConfigured,
      users,
    })
  : null;

const rateLimitSecret = config.rateLimitHmacSecret ?? randomBytes(32).toString('hex');
if (config.publicEnabled && !config.rateLimitHmacSecret) {
  logger.warn('RATE_LIMIT_HMAC_SECRET is not set; using an ephemeral rate-limit key');
}

const agentsService = agentsRepository
  ? new AgentsService({
      agents: agentsRepository,
      sessions: sessionsRepository!,
      maxAgentsPerOwner: config.maxAgentsPerOwner,
      sessionTtlSeconds: config.sessionTtlSeconds,
      maxTurnsPerSession: config.maxTurnsPerSession,
    })
  : null;
const bookingsService =
  bookingsRepository && agentsRepository
    ? new BookingsService({
        bookings: bookingsRepository,
        agents: agentsRepository,
        availabilityExceptions: availabilityExceptionsRepository ?? undefined,
      })
    : null;
const availabilityService =
  agentsRepository && availabilityExceptionsRepository
    ? new AvailabilityService(agentsRepository, availabilityExceptionsRepository)
    : null;
const sessionsService =
  sessionsRepository && agentsRepository && bookingsRepository
    ? new SessionsService({
        sessions: sessionsRepository,
        agents: agentsRepository,
        bookings: bookingsRepository,
        stt: providers.stt,
        llm: providers.llm,
        maxTurnsPerSession: config.maxTurnsPerSession,
        turnLeaseMs: config.turnLeaseMs,
        turnDeadlineMs: config.turnDeadlineMs,
        maxHistoryTurns: config.maxHistoryTurns,
        maxModelOutputTokens: config.maxModelOutputTokens,
        privateOwnerTurnsPerDay: config.privateOwnerTurnsPerDay,
        offerTtlSeconds: config.offerTtlSeconds,
        maxConcurrentTurns: config.maxConcurrentTurns,
      })
    : null;
const publishService =
  agentsRepository && sessionsRepository
    ? new PublishService({
        agents: agentsRepository,
        sessions: sessionsRepository,
        appOrigin: config.appOrigin,
        publicEnabled: config.publicEnabled,
        aiMode: config.aiMode,
        nodeEnv: config.nodeEnv,
      })
    : null;
const analyticsService =
  agentsRepository && analyticsRepository
    ? new AnalyticsService(agentsRepository, analyticsRepository)
    : null;

const apiRouter =
  users &&
  authHandler &&
  agentsService &&
  sessionsService &&
  bookingsService &&
  availabilityService &&
  publishService &&
  analyticsService &&
  usageRepository
    ? createOwnerRouter({
        auth: authHandler,
        users,
        agents: agentsService,
        sessions: sessionsService,
        bookings: bookingsService,
        availability: availabilityService,
        publish: publishService,
        analytics: analyticsService,
        usage: usageRepository,
        maxAudioBytes: config.maxAudioBytes,
        maxAudioSeconds: config.maxAudioSeconds,
      })
    : null;

const publicService =
  agentsRepository && sessionsRepository && usageRepository && sessionsService && bookingsService
    ? new PublicService({
        agents: agentsRepository,
        sessions: sessionsRepository,
        usage: usageRepository,
        sessionsService,
        bookingsService,
        publicEnabled: config.publicEnabled,
        hmacSecret: rateLimitSecret,
        sessionTtlSeconds: config.sessionTtlSeconds,
        maxTurnsPerSession: config.maxTurnsPerSession,
        ipStartsPer10Min: config.publicIpStartsPer10Min,
        ipTurnsPerDay: config.publicIpTurnsPerDay,
        agentTurnsPerDay: config.publicAgentTurnsPerDay,
        ownerTurnsPerDay: config.publicOwnerTurnsPerDay,
        bookingConfirmsPerDay: config.publicBookingConfirmsPerDay,
        appointmentActionsPer10Min: config.publicAppointmentActionsPer10Min,
        globalTurnsPerDay: config.globalTurnsPerDay,
        aiMode: config.aiMode,
        dailyBudgetUsdMicros: config.dailyBudgetUsdMicros,
        monthlyBudgetUsdMicros: config.monthlyBudgetUsdMicros,
        ownerDailyBudgetUsdMicros: config.publicOwnerDailyBudgetUsdMicros,
        ownerMonthlyBudgetUsdMicros: config.publicOwnerMonthlyBudgetUsdMicros,
        maxModelInputTokens: config.maxModelInputTokens,
        maxModelOutputTokens: config.maxModelOutputTokens,
        maxAudioSeconds: config.maxAudioSeconds,
        llmInputUsdMicrosPerMillion: config.llmInputUsdMicrosPerMillion,
        llmOutputUsdMicrosPerMillion: config.llmOutputUsdMicrosPerMillion,
        sttUsdMicrosPerMinute: config.sttUsdMicrosPerMinute,
      })
    : null;

const publicRouter = publicService
  ? createPublicRouter({
      public: publicService,
      publicEnabled: config.publicEnabled,
      maxAudioBytes: config.maxAudioBytes,
      maxAudioSeconds: config.maxAudioSeconds,
    })
  : null;

const clerkAuth: RequestHandler | null =
  config.authMode === 'clerk' && clerkConfigured ? clerkMiddleware() : null;

const app = createApp({
  logger,
  readiness: async () => {
    if (!prisma) {
      return false;
    }
    await prisma.$queryRaw`SELECT 1`;
    return true;
  },
  apiRouter,
  publicRouter,
  clerkMiddleware: clerkAuth,
  trustProxy: config.trustProxy,
  appOrigin: config.appOrigin,
});

const retentionScheduler =
  prisma && config.retentionSchedulerEnabled
    ? new RetentionScheduler({
        service: new RetentionService({
          store: new PrismaRetentionStore(prisma),
          transcriptRetentionDays: config.transcriptRetentionDays,
          bookingRetentionDays: config.bookingRetentionDays,
        }),
        intervalMs: config.retentionIntervalMinutes * 60_000,
        logger,
      })
    : null;

const notificationScheduler = prisma
  ? new AppointmentNotificationScheduler({
      repository: new PrismaAppointmentNotificationRepository(prisma),
      provider:
        config.emailDeliveryMode === 'mock'
          ? new MockEmailProvider()
          : createEmailProvider(config.emailDeliveryMode),
      intervalMs: config.notificationIntervalSeconds * 1_000,
      logger,
    })
  : null;

const server = app.listen(config.port, () => {
  logger.info(
    {
      port: config.port,
      aiMode: config.aiMode,
      sttProvider: config.sttProvider,
      authMode: config.authMode,
      clerkConfigured,
    },
    'voice-api listening',
  );
  retentionScheduler?.start();
  notificationScheduler?.start();
});

let shuttingDown = false;
const SHUTDOWN_DRAIN_MS = 20_000;

async function shutdown(signal: string): Promise<void> {
  logger.info({ signal }, 'shutting down');
  if (shuttingDown) {
    return;
  }
  shuttingDown = true;
  const retentionDrain = retentionScheduler?.stop() ?? Promise.resolve();
  const notificationDrain = notificationScheduler?.stop() ?? Promise.resolve();

  const forceExit = setTimeout(() => {
    logger.error({ drainMs: SHUTDOWN_DRAIN_MS }, 'shutdown drain timed out');
    if (prisma) {
      void prisma.$disconnect().finally(() => process.exit(1));
    } else {
      process.exit(1);
    }
  }, SHUTDOWN_DRAIN_MS);
  forceExit.unref();

  server.close(() => {
    void (async () => {
      await Promise.all([retentionDrain, notificationDrain]);
      clearTimeout(forceExit);
      if (prisma) {
        await prisma.$disconnect();
      }
      process.exit(0);
    })();
  });
}

process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));

function createVoiceProviders(current: AppConfig): { stt: STTProvider; llm: LLMProvider } {
  if (current.aiMode === 'mock') {
    return { stt: new MockSpeechToTextProvider(), llm: new MockLanguageModel() };
  }

  const openai = new OpenAI({
    apiKey: requireEnv(current.openaiApiKey, 'OPENAI_API_KEY'),
    maxRetries: 0,
    timeout: current.turnDeadlineMs,
  });
  const llmClient: OpenAIResponsesClient = {
    responses: {
      create: (body, options) =>
        openai.responses.create(
          body as never,
          options,
        ) as unknown as Promise<OpenAIResponsesResult>,
    },
  };
  const llm = new OpenAILanguageModel({
    client: llmClient,
    model: assertLiveModelConfigured(current.openaiModel),
    maxOutputTokens: current.maxModelOutputTokens,
  });

  if (current.sttProvider === 'mock') {
    return { stt: new MockSpeechToTextProvider(), llm };
  }

  const groq = new Groq({
    apiKey: requireEnv(current.groqApiKey, 'GROQ_API_KEY'),
    maxRetries: 0,
    timeout: current.turnDeadlineMs,
  });
  const sttClient: GroqTranscriptionClient = {
    audio: {
      transcriptions: {
        create: (body, options) => groq.audio.transcriptions.create(body, options),
      },
    },
  };
  return {
    stt: new GroqSpeechToTextProvider({ client: sttClient, model: current.groqSttModel }),
    llm,
  };
}

function createEmailProvider(mode: AppConfig['emailDeliveryMode']): DisabledEmailProvider {
  if (mode === 'smtp') {
    throw new Error(
      'EMAIL_DELIVERY_MODE=smtp is reserved for the owner-approved provider integration; configure disabled or mock for local work',
    );
  }
  return new DisabledEmailProvider();
}

function requireEnv(value: string | undefined, key: string): string {
  if (!value) {
    throw new ConfigError([key]);
  }
  return value;
}
