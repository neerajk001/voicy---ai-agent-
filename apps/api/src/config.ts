import { fileURLToPath } from 'node:url';

import { z } from 'zod';

const booleanFlag = z
  .enum(['true', 'false'])
  .default('false')
  .transform((value) => value === 'true');

const optionalUrl = z.preprocess(
  (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
  z.string().url().optional(),
);

const optionalString = z.preprocess(
  (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
  z.string().optional(),
);

const budgetMicros = z.coerce.number().int().min(0).max(Number.MAX_SAFE_INTEGER).default(0);
const priceMicrosPerUnit = z.coerce.number().int().min(0).max(1_000_000_000_000).default(0);

export type TrustProxySetting = boolean | number | string;

export function parseTrustProxy(raw: string | undefined): TrustProxySetting {
  const value = raw?.trim() ?? '';
  if (value.length === 0 || value.toLowerCase() === 'false') {
    return false;
  }
  if (/^\d+$/.test(value)) {
    return Number(value);
  }
  return value;
}

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().min(1).max(65535).default(4000),
    APP_ORIGIN: z.string().url().default('http://localhost:3000'),
    LOG_LEVEL: z
      .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
      .default('info'),
    DATABASE_URL: optionalUrl,
    AUTH_MODE: z.enum(['clerk', 'test']).default('clerk'),
    CLERK_SECRET_KEY: optionalString,
    CLERK_PUBLISHABLE_KEY: optionalString,
    CLERK_WEBHOOK_SIGNING_SECRET: optionalString,
    NEXT_PUBLIC_SERVICE_OPERATOR: optionalString,
    NEXT_PUBLIC_PRIVACY_CONTACT: optionalString,
    AI_MODE: z.enum(['mock', 'live']).default('mock'),
    ALLOW_LIVE_AI: booleanFlag,
    PUBLIC_ENABLED: booleanFlag,
    STT_PROVIDER: z.enum(['groq', 'mock']).default('groq'),
    OPENAI_API_KEY: optionalString,
    OPENAI_MODEL: optionalString,
    OPENAI_TOKENIZER_ENCODING: z.preprocess(
      (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
      z.enum(['o200k_base', 'cl100k_base']).optional(),
    ),
    GROQ_API_KEY: optionalString,
    GROQ_STT_MODEL: z.string().min(1).default('whisper-large-v3-turbo'),
    TURN_DEADLINE_MS: z.coerce.number().int().min(1_000).max(120_000).default(35_000),
    MAX_AUDIO_BYTES: z.coerce.number().int().min(1_024).max(26_214_400).default(5_242_880),
    MAX_AUDIO_SECONDS: z.coerce.number().int().min(1).max(120).default(30),
    MAX_HISTORY_TURNS: z.coerce.number().int().min(0).max(8).default(8),
    MAX_MODEL_OUTPUT_TOKENS: z.coerce.number().int().min(1).max(4_096).default(256),
    MAX_AGENTS_PER_OWNER: z.coerce.number().int().min(1).max(50).default(5),
    SESSION_TTL_SECONDS: z.coerce.number().int().min(30).max(1_800).default(300),
    MAX_TURNS_PER_SESSION: z.coerce.number().int().min(1).max(200).default(20),
    TURN_LEASE_MS: z.coerce.number().int().min(5_000).max(300_000).default(45_000),
    PRIVATE_OWNER_TURNS_PER_DAY: z.coerce.number().int().min(1).max(10_000).default(100),
    OFFER_TTL_SECONDS: z.coerce.number().int().min(30).max(600).default(120),
    PUBLIC_IP_STARTS_PER_10MIN: z.coerce.number().int().min(1).max(100).default(5),
    PUBLIC_IP_TURNS_PER_DAY: z.coerce.number().int().min(1).max(1_000).default(20),
    PUBLIC_AGENT_TURNS_PER_DAY: z.coerce.number().int().min(1).max(10_000).default(100),
    PUBLIC_OWNER_TURNS_PER_DAY: z.coerce.number().int().min(1).max(100_000).default(500),
    PUBLIC_BOOKING_CONFIRMS_PER_DAY: z.coerce.number().int().min(1).max(10_000).default(20),
    PUBLIC_APPOINTMENT_ACTIONS_PER_10MIN: z.coerce.number().int().min(1).max(1_000).default(20),
    GLOBAL_TURNS_PER_DAY: z.coerce.number().int().min(1).max(100_000).default(300),
    RATE_LIMIT_HMAC_SECRET: optionalString,
    TRUST_PROXY: optionalString,
    RETENTION_SCHEDULER_ENABLED: booleanFlag,
    RETENTION_INTERVAL_MINUTES: z.coerce.number().int().min(5).max(10_080).default(1_440),
    TRANSCRIPT_RETENTION_DAYS: z.coerce.number().int().min(1).max(365).default(30),
    BOOKING_RETENTION_DAYS: z.coerce.number().int().min(1).max(365).default(90),
    MAX_CONCURRENT_TURNS: z.coerce.number().int().min(1).max(1_000).default(4),
    MAX_MODEL_INPUT_TOKENS: z.coerce.number().int().min(1).max(1_000_000).default(8_000),
    DAILY_BUDGET_USD_MICROS: budgetMicros,
    MONTHLY_BUDGET_USD_MICROS: budgetMicros,
    PRIVATE_OWNER_DAILY_BUDGET_USD_MICROS: budgetMicros,
    PRIVATE_OWNER_MONTHLY_BUDGET_USD_MICROS: budgetMicros,
    PUBLIC_OWNER_DAILY_BUDGET_USD_MICROS: budgetMicros,
    PUBLIC_OWNER_MONTHLY_BUDGET_USD_MICROS: budgetMicros,
    LLM_INPUT_USD_MICROS_PER_MILLION: priceMicrosPerUnit,
    LLM_OUTPUT_USD_MICROS_PER_MILLION: priceMicrosPerUnit,
    STT_USD_MICROS_PER_MINUTE: priceMicrosPerUnit,
    EMAIL_DELIVERY_MODE: z.enum(['disabled', 'mock', 'smtp']).default('disabled'),
    SMTP_HOST: optionalString,
    SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(587),
    SMTP_SECURE: booleanFlag,
    SMTP_USER: optionalString,
    SMTP_PASSWORD: optionalString,
    SMTP_FROM: z.preprocess(
      (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
      z.string().email().optional(),
    ),
    NOTIFICATION_INTERVAL_SECONDS: z.coerce.number().int().min(10).max(3_600).default(30),
  })
  .superRefine((env, ctx) => {
    if (env.EMAIL_DELIVERY_MODE === 'smtp') {
      for (const [key, value] of [
        ['SMTP_HOST', env.SMTP_HOST],
        ['SMTP_USER', env.SMTP_USER],
        ['SMTP_PASSWORD', env.SMTP_PASSWORD],
        ['SMTP_FROM', env.SMTP_FROM],
      ] as const) {
        if (!value?.trim()) {
          ctx.addIssue({
            code: 'custom',
            path: [key],
            message: 'SMTP delivery requires this setting',
          });
        }
      }
    }
    if (env.NODE_ENV === 'production' && env.AUTH_MODE === 'test') {
      ctx.addIssue({
        code: 'custom',
        path: ['AUTH_MODE'],
        message: 'test auth mode is not allowed in production',
      });
    }
    if (env.AUTH_MODE === 'test' && env.NODE_ENV !== 'test') {
      ctx.addIssue({
        code: 'custom',
        path: ['AUTH_MODE'],
        message: 'test auth mode is only allowed when NODE_ENV=test',
      });
    }
    if (
      env.NODE_ENV === 'production' &&
      env.AUTH_MODE === 'clerk' &&
      !env.CLERK_WEBHOOK_SIGNING_SECRET
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['CLERK_WEBHOOK_SIGNING_SECRET'],
        message: 'production Clerk auth requires the verified account-deletion webhook secret',
      });
    }
    if (env.NODE_ENV === 'production' && env.PUBLIC_ENABLED && env.AI_MODE === 'mock') {
      ctx.addIssue({
        code: 'custom',
        path: ['PUBLIC_ENABLED'],
        message: 'public access requires live AI mode in production',
      });
    }
    if (env.AI_MODE === 'live' && !env.ALLOW_LIVE_AI) {
      ctx.addIssue({
        code: 'custom',
        path: ['ALLOW_LIVE_AI'],
        message: 'live AI mode requires explicit ALLOW_LIVE_AI=true',
      });
    }
    if (env.AI_MODE === 'live' && !env.OPENAI_API_KEY) {
      ctx.addIssue({
        code: 'custom',
        path: ['OPENAI_API_KEY'],
        message: 'live AI mode requires an OpenAI API key',
      });
    }
    if (env.AI_MODE === 'live' && !env.OPENAI_MODEL) {
      ctx.addIssue({
        code: 'custom',
        path: ['OPENAI_MODEL'],
        message: 'live AI mode requires a verified model id',
      });
    }
    if (env.AI_MODE === 'live' && env.STT_PROVIDER === 'groq' && !env.GROQ_API_KEY) {
      ctx.addIssue({
        code: 'custom',
        path: ['GROQ_API_KEY'],
        message: 'live Groq STT requires a Groq API key',
      });
    }
    if (env.NODE_ENV === 'production' && env.AI_MODE === 'live' && env.STT_PROVIDER === 'mock') {
      ctx.addIssue({
        code: 'custom',
        path: ['STT_PROVIDER'],
        message: 'production live inference cannot use mock speech recognition',
      });
    }
    if (env.NODE_ENV === 'production' && env.PUBLIC_ENABLED) {
      const operator = env.NEXT_PUBLIC_SERVICE_OPERATOR?.trim() ?? '';
      if (!operator) {
        ctx.addIssue({
          code: 'custom',
          path: ['NEXT_PUBLIC_SERVICE_OPERATOR'],
          message: 'public production access requires the service operator identity',
        });
      }
      const contact = env.NEXT_PUBLIC_PRIVACY_CONTACT?.trim() ?? '';
      const validContact =
        z.string().email().safeParse(contact).success ||
        (z.string().url().safeParse(contact).success && contact.startsWith('https://'));
      if (!validContact) {
        ctx.addIssue({
          code: 'custom',
          path: ['NEXT_PUBLIC_PRIVACY_CONTACT'],
          message: 'public production access requires a real privacy contact email or HTTPS URL',
        });
      }
      const secret = env.RATE_LIMIT_HMAC_SECRET ?? '';
      if (secret.length < 32) {
        ctx.addIssue({
          code: 'custom',
          path: ['RATE_LIMIT_HMAC_SECRET'],
          message: 'public access requires a 32+ byte rate-limit HMAC secret',
        });
      }
    }
    if (env.NODE_ENV === 'production' && env.AI_MODE === 'live') {
      if (env.DAILY_BUDGET_USD_MICROS <= 0 || env.MONTHLY_BUDGET_USD_MICROS <= 0) {
        ctx.addIssue({
          code: 'custom',
          path: ['DAILY_BUDGET_USD_MICROS'],
          message: 'live production inference requires positive daily and monthly budgets',
        });
      }
      if (
        env.PRIVATE_OWNER_DAILY_BUDGET_USD_MICROS <= 0 ||
        env.PRIVATE_OWNER_MONTHLY_BUDGET_USD_MICROS <= 0
      ) {
        ctx.addIssue({
          code: 'custom',
          path: ['PRIVATE_OWNER_DAILY_BUDGET_USD_MICROS'],
          message: 'live production inference requires positive private per-owner budgets',
        });
      }
      if (env.LLM_INPUT_USD_MICROS_PER_MILLION <= 0 || env.LLM_OUTPUT_USD_MICROS_PER_MILLION <= 0) {
        ctx.addIssue({
          code: 'custom',
          path: ['LLM_INPUT_USD_MICROS_PER_MILLION'],
          message: 'live production inference requires explicit LLM input and output pricing',
        });
      }
      if (env.STT_PROVIDER === 'groq' && env.STT_USD_MICROS_PER_MINUTE <= 0) {
        ctx.addIssue({
          code: 'custom',
          path: ['STT_USD_MICROS_PER_MINUTE'],
          message: 'live production Groq STT requires explicit audio pricing',
        });
      }
    }
    if (env.NODE_ENV === 'production' && env.PUBLIC_ENABLED && env.AI_MODE === 'live') {
      if (
        env.PUBLIC_OWNER_DAILY_BUDGET_USD_MICROS <= 0 ||
        env.PUBLIC_OWNER_MONTHLY_BUDGET_USD_MICROS <= 0
      ) {
        ctx.addIssue({
          code: 'custom',
          path: ['PUBLIC_OWNER_DAILY_BUDGET_USD_MICROS'],
          message: 'live public access requires positive per-owner budgets',
        });
      }
    }
    if (env.NODE_ENV === 'production' && !env.RETENTION_SCHEDULER_ENABLED) {
      ctx.addIssue({
        code: 'custom',
        path: ['RETENTION_SCHEDULER_ENABLED'],
        message: 'production requires the retention scheduler to be enabled',
      });
    }
    if (env.NODE_ENV === 'production' && env.PUBLIC_ENABLED && env.EMAIL_DELIVERY_MODE !== 'smtp') {
      ctx.addIssue({
        code: 'custom',
        path: ['EMAIL_DELIVERY_MODE'],
        message:
          'public production access requires the reviewed live SMTP provider; disabled/mock are local-only',
      });
    }
    if (env.TRUST_PROXY?.trim().toLowerCase() === 'true') {
      ctx.addIssue({
        code: 'custom',
        path: ['TRUST_PROXY'],
        message: 'TRUST_PROXY must be a hop count or CIDR list, not true',
      });
    }
    if (env.TURN_LEASE_MS <= env.TURN_DEADLINE_MS) {
      ctx.addIssue({
        code: 'custom',
        path: ['TURN_LEASE_MS'],
        message: 'TURN_LEASE_MS must exceed TURN_DEADLINE_MS',
      });
    }
  })
  .transform((env) => ({
    nodeEnv: env.NODE_ENV,
    port: env.PORT,
    appOrigin: env.APP_ORIGIN,
    logLevel: env.LOG_LEVEL,
    databaseUrl: env.DATABASE_URL,
    authMode: env.AUTH_MODE,
    clerkSecretKey: env.CLERK_SECRET_KEY,
    clerkPublishableKey: env.CLERK_PUBLISHABLE_KEY,
    clerkWebhookSigningSecret: env.CLERK_WEBHOOK_SIGNING_SECRET,
    serviceOperatorName: env.NEXT_PUBLIC_SERVICE_OPERATOR,
    privacyContact: env.NEXT_PUBLIC_PRIVACY_CONTACT,
    aiMode: env.AI_MODE,
    allowLiveAi: env.ALLOW_LIVE_AI,
    publicEnabled: env.PUBLIC_ENABLED,
    sttProvider: env.STT_PROVIDER,
    openaiApiKey: env.OPENAI_API_KEY,
    openaiModel: env.OPENAI_MODEL,
    openaiTokenizerEncoding: env.OPENAI_TOKENIZER_ENCODING,
    groqApiKey: env.GROQ_API_KEY,
    groqSttModel: env.GROQ_STT_MODEL,
    turnDeadlineMs: env.TURN_DEADLINE_MS,
    maxAudioBytes: env.MAX_AUDIO_BYTES,
    maxAudioSeconds: env.MAX_AUDIO_SECONDS,
    maxHistoryTurns: env.MAX_HISTORY_TURNS,
    maxModelOutputTokens: env.MAX_MODEL_OUTPUT_TOKENS,
    maxAgentsPerOwner: env.MAX_AGENTS_PER_OWNER,
    sessionTtlSeconds: env.SESSION_TTL_SECONDS,
    maxTurnsPerSession: env.MAX_TURNS_PER_SESSION,
    turnLeaseMs: env.TURN_LEASE_MS,
    privateOwnerTurnsPerDay: env.PRIVATE_OWNER_TURNS_PER_DAY,
    offerTtlSeconds: env.OFFER_TTL_SECONDS,
    publicIpStartsPer10Min: env.PUBLIC_IP_STARTS_PER_10MIN,
    publicIpTurnsPerDay: env.PUBLIC_IP_TURNS_PER_DAY,
    publicAgentTurnsPerDay: env.PUBLIC_AGENT_TURNS_PER_DAY,
    publicOwnerTurnsPerDay: env.PUBLIC_OWNER_TURNS_PER_DAY,
    privateOwnerDailyBudgetUsdMicros: env.PRIVATE_OWNER_DAILY_BUDGET_USD_MICROS,
    privateOwnerMonthlyBudgetUsdMicros: env.PRIVATE_OWNER_MONTHLY_BUDGET_USD_MICROS,
    publicBookingConfirmsPerDay: env.PUBLIC_BOOKING_CONFIRMS_PER_DAY,
    publicAppointmentActionsPer10Min: env.PUBLIC_APPOINTMENT_ACTIONS_PER_10MIN,
    globalTurnsPerDay: env.GLOBAL_TURNS_PER_DAY,
    rateLimitHmacSecret: env.RATE_LIMIT_HMAC_SECRET,
    trustProxy: parseTrustProxy(env.TRUST_PROXY),
    retentionSchedulerEnabled: env.RETENTION_SCHEDULER_ENABLED,
    retentionIntervalMinutes: env.RETENTION_INTERVAL_MINUTES,
    transcriptRetentionDays: env.TRANSCRIPT_RETENTION_DAYS,
    bookingRetentionDays: env.BOOKING_RETENTION_DAYS,
    maxConcurrentTurns: env.MAX_CONCURRENT_TURNS,
    maxModelInputTokens: env.MAX_MODEL_INPUT_TOKENS,
    dailyBudgetUsdMicros: env.DAILY_BUDGET_USD_MICROS,
    monthlyBudgetUsdMicros: env.MONTHLY_BUDGET_USD_MICROS,
    publicOwnerDailyBudgetUsdMicros: env.PUBLIC_OWNER_DAILY_BUDGET_USD_MICROS,
    publicOwnerMonthlyBudgetUsdMicros: env.PUBLIC_OWNER_MONTHLY_BUDGET_USD_MICROS,
    llmInputUsdMicrosPerMillion: env.LLM_INPUT_USD_MICROS_PER_MILLION,
    llmOutputUsdMicrosPerMillion: env.LLM_OUTPUT_USD_MICROS_PER_MILLION,
    sttUsdMicrosPerMinute: env.STT_USD_MICROS_PER_MINUTE,
    emailDeliveryMode: env.EMAIL_DELIVERY_MODE,
    smtpHost: env.SMTP_HOST,
    smtpPort: env.SMTP_PORT,
    smtpSecure: env.SMTP_SECURE,
    smtpUser: env.SMTP_USER,
    smtpPassword: env.SMTP_PASSWORD,
    smtpFrom: env.SMTP_FROM,
    notificationIntervalSeconds: env.NOTIFICATION_INTERVAL_SECONDS,
  }));

export type AppConfig = z.infer<typeof envSchema>;

export type EnvSource = Record<string, string | undefined>;

export class ConfigError extends Error {
  constructor(invalidKeys: readonly string[]) {
    super(`Invalid environment configuration: ${invalidKeys.join(', ')}`);
    this.name = 'ConfigError';
  }
}

export function loadConfig(source: EnvSource = process.env): AppConfig {
  const result = envSchema.safeParse(source);
  if (!result.success) {
    const invalidKeys = [
      ...new Set(result.error.issues.map((issue) => issue.path.join('.') || 'env')),
    ];
    throw new ConfigError(invalidKeys);
  }
  return result.data;
}

export function loadEnvFiles(): void {
  if (process.env.NODE_ENV === 'production') {
    return;
  }
  const rootEnvFile = fileURLToPath(new URL('../../../.env', import.meta.url));
  try {
    process.loadEnvFile(rootEnvFile);
  } catch (error) {
    if (!isMissingFile(error)) {
      throw error;
    }
  }
}

function isMissingFile(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === 'ENOENT'
  );
}
