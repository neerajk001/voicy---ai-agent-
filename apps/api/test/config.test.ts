import { describe, expect, it } from 'vitest';

import { ConfigError, loadConfig } from '../src/config.js';

describe('loadConfig', () => {
  it('applies safe defaults with no environment', () => {
    const config = loadConfig({});

    expect(config.nodeEnv).toBe('development');
    expect(config.port).toBe(4000);
    expect(config.appOrigin).toBe('http://localhost:3000');
    expect(config.logLevel).toBe('info');
    expect(config.databaseUrl).toBeUndefined();
    expect(config.authMode).toBe('clerk');
    expect(config.aiMode).toBe('mock');
    expect(config.allowLiveAi).toBe(false);
    expect(config.publicEnabled).toBe(false);
    expect(config.sttProvider).toBe('groq');
    expect(config.groqSttModel).toBe('whisper-large-v3-turbo');
    expect(config.turnDeadlineMs).toBe(35_000);
    expect(config.maxAudioBytes).toBe(5_242_880);
    expect(config.maxAudioSeconds).toBe(30);
    expect(config.maxHistoryTurns).toBe(8);
    expect(config.maxModelOutputTokens).toBe(256);
    expect(config.maxAgentsPerOwner).toBe(5);
    expect(config.sessionTtlSeconds).toBe(300);
    expect(config.maxTurnsPerSession).toBe(20);
    expect(config.turnLeaseMs).toBe(45_000);
    expect(config.privateOwnerTurnsPerDay).toBe(100);
    expect(config.publicAppointmentActionsPer10Min).toBe(20);
    expect(config.clerkSecretKey).toBeUndefined();
  });

  it('requires the lease to exceed the turn deadline', () => {
    expect(() => loadConfig({ TURN_DEADLINE_MS: '40000', TURN_LEASE_MS: '30000' })).toThrow(
      /TURN_LEASE_MS/,
    );
  });

  it('coerces the port and boolean flags', () => {
    const config = loadConfig({ PORT: '4100', PUBLIC_ENABLED: 'true', ALLOW_LIVE_AI: 'true' });

    expect(config.port).toBe(4100);
    expect(config.publicEnabled).toBe(true);
    expect(config.allowLiveAi).toBe(true);
  });

  it('treats an empty database url as undefined', () => {
    expect(loadConfig({ DATABASE_URL: '' }).databaseUrl).toBeUndefined();
  });

  it('rejects a non-numeric port', () => {
    expect(() => loadConfig({ PORT: 'not-a-port' })).toThrow(ConfigError);
  });

  it('rejects live AI without explicit opt-in', () => {
    expect(() => loadConfig({ AI_MODE: 'live' })).toThrow(/ALLOW_LIVE_AI/);
  });

  it('accepts a fully configured mock-STT live setup', () => {
    const config = loadConfig({
      AI_MODE: 'live',
      ALLOW_LIVE_AI: 'true',
      STT_PROVIDER: 'mock',
      OPENAI_API_KEY: 'sk-test',
      OPENAI_MODEL: 'test-model',
    });

    expect(config.aiMode).toBe('live');
    expect(config.openaiModel).toBe('test-model');
    expect(config.sttProvider).toBe('mock');
    expect(config.maxModelOutputTokens).toBe(256);
  });

  it('rejects live mode without a verified model id', () => {
    expect(() =>
      loadConfig({
        AI_MODE: 'live',
        ALLOW_LIVE_AI: 'true',
        STT_PROVIDER: 'mock',
        OPENAI_API_KEY: 'sk-test',
      }),
    ).toThrow(/OPENAI_MODEL/);
  });

  it('rejects live Groq STT without a Groq key', () => {
    expect(() =>
      loadConfig({
        AI_MODE: 'live',
        ALLOW_LIVE_AI: 'true',
        OPENAI_API_KEY: 'sk-test',
        OPENAI_MODEL: 'test-model',
      }),
    ).toThrow(/GROQ_API_KEY/);
  });

  it('rejects test auth in production', () => {
    expect(() => loadConfig({ NODE_ENV: 'production', AUTH_MODE: 'test' })).toThrow(/AUTH_MODE/);
  });

  it('only allows test auth when NODE_ENV=test', () => {
    expect(() => loadConfig({ AUTH_MODE: 'test' })).toThrow(/AUTH_MODE/);
    expect(loadConfig({ NODE_ENV: 'test', AUTH_MODE: 'test' }).authMode).toBe('test');
  });

  it('rejects public access with mock AI in production', () => {
    expect(() =>
      loadConfig({ NODE_ENV: 'production', PUBLIC_ENABLED: 'true', AI_MODE: 'mock' }),
    ).toThrow(/PUBLIC_ENABLED/);
  });

  it('rejects live public access in production without budgets and pricing', () => {
    const base = {
      NODE_ENV: 'production',
      PUBLIC_ENABLED: 'true',
      AI_MODE: 'live',
      ALLOW_LIVE_AI: 'true',
      STT_PROVIDER: 'mock',
      OPENAI_API_KEY: 'sk-test',
      OPENAI_MODEL: 'test-model',
      NEXT_PUBLIC_PRIVACY_CONTACT: 'privacy@example.com',
      RATE_LIMIT_HMAC_SECRET: 'x'.repeat(32),
      RETENTION_SCHEDULER_ENABLED: 'true',
    };

    expect(() => loadConfig(base)).toThrow(/DAILY_BUDGET_USD_MICROS/);

    const configured = loadConfig({
      ...base,
      DAILY_BUDGET_USD_MICROS: '1000000',
      MONTHLY_BUDGET_USD_MICROS: '10000000',
      PUBLIC_OWNER_DAILY_BUDGET_USD_MICROS: '1000000',
      PUBLIC_OWNER_MONTHLY_BUDGET_USD_MICROS: '10000000',
      LLM_INPUT_USD_MICROS_PER_MILLION: '1000',
      LLM_OUTPUT_USD_MICROS_PER_MILLION: '4000',
      EMAIL_DELIVERY_MODE: 'smtp',
    });
    expect(configured.dailyBudgetUsdMicros).toBe(1_000_000);
    expect(configured.llmOutputUsdMicrosPerMillion).toBe(4_000);
  });

  it('fails closed when public production has no live email provider', () => {
    expect(() =>
      loadConfig({
        NODE_ENV: 'production',
        PUBLIC_ENABLED: 'true',
        AI_MODE: 'live',
        ALLOW_LIVE_AI: 'true',
        STT_PROVIDER: 'mock',
        OPENAI_API_KEY: 'sk-test',
        OPENAI_MODEL: 'test-model',
        NEXT_PUBLIC_PRIVACY_CONTACT: 'privacy@example.com',
        RATE_LIMIT_HMAC_SECRET: 'x'.repeat(32),
        RETENTION_SCHEDULER_ENABLED: 'true',
        EMAIL_DELIVERY_MODE: 'disabled',
      }),
    ).toThrow(/EMAIL_DELIVERY_MODE/);
  });

  it('fails closed when public production has no real privacy contact', () => {
    expect(() =>
      loadConfig({
        NODE_ENV: 'production',
        PUBLIC_ENABLED: 'true',
        AI_MODE: 'live',
        ALLOW_LIVE_AI: 'true',
        STT_PROVIDER: 'mock',
        OPENAI_API_KEY: 'sk-test',
        OPENAI_MODEL: 'test-model',
        NEXT_PUBLIC_PRIVACY_CONTACT: 'the Voicy operator',
        RATE_LIMIT_HMAC_SECRET: 'x'.repeat(32),
        RETENTION_SCHEDULER_ENABLED: 'true',
        DAILY_BUDGET_USD_MICROS: '1000000',
        MONTHLY_BUDGET_USD_MICROS: '10000000',
        PUBLIC_OWNER_DAILY_BUDGET_USD_MICROS: '1000000',
        PUBLIC_OWNER_MONTHLY_BUDGET_USD_MICROS: '10000000',
        LLM_INPUT_USD_MICROS_PER_MILLION: '1000',
        LLM_OUTPUT_USD_MICROS_PER_MILLION: '4000',
        EMAIL_DELIVERY_MODE: 'smtp',
      }),
    ).toThrow(/NEXT_PUBLIC_PRIVACY_CONTACT/);
  });

  it('parses TRUST_PROXY hop counts and CIDR lists but rejects true', () => {
    expect(loadConfig({}).trustProxy).toBe(false);
    expect(loadConfig({ TRUST_PROXY: '1' }).trustProxy).toBe(1);
    expect(loadConfig({ TRUST_PROXY: 'loopback' }).trustProxy).toBe('loopback');
    expect(() => loadConfig({ TRUST_PROXY: 'true' })).toThrow(/TRUST_PROXY/);
  });

  it('defaults the retention scheduler off', () => {
    const config = loadConfig({});
    expect(config.retentionSchedulerEnabled).toBe(false);
    expect(config.retentionIntervalMinutes).toBe(1_440);
  });

  it('does not leak values in validation errors', () => {
    try {
      loadConfig({ PORT: 'super-secret-value' });
      throw new Error('expected loadConfig to throw');
    } catch (error) {
      expect(error).toBeInstanceOf(ConfigError);
      expect((error as Error).message).not.toContain('super-secret-value');
    }
  });
});
