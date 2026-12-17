import { randomUUID } from 'node:crypto';

import { PUBLIC_NOTICE_VERSION } from '@voice/contracts';
import { PrismaClient } from '@voice/db';
import type { LLMProvider } from '@voice/engine';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { buildIntegrationApp, countingLlm } from './test-app.js';

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
const NOTICE = PUBLIC_NOTICE_VERSION;

describe.skipIf(!TEST_DATABASE_URL)('publish and public access integration', () => {
  let prisma: PrismaClient;
  let app: ReturnType<typeof buildIntegrationApp>['app'];

  beforeAll(() => {
    prisma = new PrismaClient({ datasourceUrl: TEST_DATABASE_URL });
    app = buildIntegrationApp({ prisma }).app;
  });

  beforeEach(async () => {
    await prisma.$executeRawUnsafe(
      'TRUNCATE TABLE "Appointment", "BookingOffer", "Slot", "Turn", "ToolExecution", "Session", "SpendReservation", "UsageBucket", "Agent", "User" CASCADE',
    );
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  function asOwner(owner: string) {
    return { 'x-test-user-id': owner };
  }

  async function createAgent(owner: string) {
    const response = await request(app)
      .post('/api/v1/agents')
      .set(asOwner(owner))
      .send({ name: 'Public desk', config: publicConfig() });
    expect(response.status).toBe(201);
    return response.body.data.id as string;
  }

  async function publish(owner: string, agentId: string) {
    const response = await request(app)
      .post(`/api/v1/agents/${agentId}/publish`)
      .set(asOwner(owner));
    return response;
  }

  async function startPublic(slug: string) {
    return request(app)
      .post(`/api/v1/public/agents/${slug}/sessions`)
      .send({ consent: true, noticeVersion: NOTICE });
  }

  function publicTurn(token: string, sessionId: string, text: string) {
    return request(app)
      .post(`/api/v1/sessions/${sessionId}/turns`)
      .set('authorization', `Bearer ${token}`)
      .send({ clientTurnId: randomUUID(), text });
  }

  it('publishes, exposes only display config, and runs a public text turn', async () => {
    const agentId = await createAgent('owner-public-flow');
    const published = await publish('owner-public-flow', agentId);
    expect(published.status).toBe(200);
    expect(published.body.data.publishedRevision).toBe(1);
    expect(published.body.data.url).toContain(`/talk/${published.body.data.slug}`);
    const slug = published.body.data.slug as string;

    const display = await request(app).get(`/api/v1/public/agents/${slug}`);
    expect(display.status).toBe(200);
    expect(display.body.data.displayName).toBe('Public desk');
    expect(display.body.data.businessName).toBe('Demo Studio');
    expect(display.body.data.noticeVersion).toBe(NOTICE);
    expect(display.body.data).not.toHaveProperty('draftConfig');
    expect(display.body.data).not.toHaveProperty('publishedConfig');
    expect(display.body.data).not.toHaveProperty('systemPrompt');

    const missingConsent = await request(app)
      .post(`/api/v1/public/agents/${slug}/sessions`)
      .send({ consent: false, noticeVersion: NOTICE });
    expect(missingConsent.status).toBe(400);

    const wrongNotice = await request(app)
      .post(`/api/v1/public/agents/${slug}/sessions`)
      .send({ consent: true, noticeVersion: '1' });
    expect(wrongNotice.status).toBe(400);

    const started = await startPublic(slug);
    expect(started.status).toBe(201);
    expect(started.body.data.status).toBe('ACTIVE');
    expect(started.body.data.sessionToken).toEqual(expect.any(String));

    const turn = await publicTurn(
      started.body.data.sessionToken as string,
      started.body.data.sessionId as string,
      'hours',
    );
    expect(turn.status).toBe(200);
    expect(turn.body.data.reply).toContain('mock reply');
    expect(turn.body.data.offer).toBeNull();

    const ownerView = await request(app)
      .get(`/api/v1/agents/${agentId}`)
      .set(asOwner('owner-public-flow'));
    expect(ownerView.body.data.published).toBe(true);
    expect(ownerView.body.data.publicSlug).toBe(slug);
  });

  it('rejects a public token used against another session', async () => {
    const agentId = await createAgent('owner-token');
    const published = await publish('owner-token', agentId);
    const slug = published.body.data.slug as string;
    const first = await startPublic(slug);
    const second = await startPublic(slug);

    const response = await publicTurn(
      first.body.data.sessionToken as string,
      second.body.data.sessionId as string,
      'hello',
    );
    expect(response.status).toBe(401);
  });

  it('republishes with a rotated slug and unpublish blocks and revokes access', async () => {
    const agentId = await createAgent('owner-rotate');
    const first = await publish('owner-rotate', agentId);
    const firstSlug = first.body.data.slug as string;
    const started = await startPublic(firstSlug);
    const sessionId = started.body.data.sessionId as string;
    const token = started.body.data.sessionToken as string;

    const second = await publish('owner-rotate', agentId);
    expect(second.status).toBe(200);
    expect(second.body.data.publishedRevision).toBe(2);
    expect(second.body.data.slug).not.toBe(firstSlug);

    expect((await request(app).get(`/api/v1/public/agents/${firstSlug}`)).status).toBe(404);
    const newSlug = second.body.data.slug as string;
    expect((await request(app).get(`/api/v1/public/agents/${newSlug}`)).status).toBe(200);

    const unpublish = await request(app)
      .post(`/api/v1/agents/${agentId}/unpublish`)
      .set(asOwner('owner-rotate'));
    expect(unpublish.status).toBe(204);
    expect((await request(app).get(`/api/v1/public/agents/${newSlug}`)).status).toBe(404);
    expect((await startPublic(newSlug)).status).toBe(404);

    const blocked = await publicTurn(token, sessionId, 'hello');
    expect(blocked.status).toBe(410);
    expect(blocked.body.error.code).toBe('SESSION_EXPIRED');
    const revoked = await prisma.session.findUnique({ where: { id: sessionId } });
    expect(revoked?.status).toBe('REVOKED');
  });

  it('archiving revokes public sessions and hides the agent', async () => {
    const agentId = await createAgent('owner-archive-public');
    const published = await publish('owner-archive-public', agentId);
    const slug = published.body.data.slug as string;
    const started = await startPublic(slug);

    const archived = await request(app)
      .delete(`/api/v1/agents/${agentId}`)
      .set(asOwner('owner-archive-public'));
    expect(archived.status).toBe(204);
    expect((await request(app).get(`/api/v1/public/agents/${slug}`)).status).toBe(404);
    expect(
      (
        await publicTurn(
          started.body.data.sessionToken as string,
          started.body.data.sessionId as string,
          'hello',
        )
      ).status,
    ).toBe(410);
  });

  it('rate-limits session starts per IP', async () => {
    const limited = buildIntegrationApp({ prisma, ipStartsPer10Min: 1 }).app;
    const agent = await request(limited)
      .post('/api/v1/agents')
      .set(asOwner('owner-ip-limit'))
      .send({ name: 'Limited', config: publicConfig() });
    const published = await request(limited)
      .post(`/api/v1/agents/${agent.body.data.id as string}/publish`)
      .set(asOwner('owner-ip-limit'));
    const slug = published.body.data.slug as string;

    expect(
      (
        await request(limited)
          .post(`/api/v1/public/agents/${slug}/sessions`)
          .send({ consent: true, noticeVersion: NOTICE })
      ).status,
    ).toBe(201);
    const second = await request(limited)
      .post(`/api/v1/public/agents/${slug}/sessions`)
      .send({ consent: true, noticeVersion: NOTICE });
    expect(second.status).toBe(429);
    expect(second.body.error.code).toBe('RATE_LIMIT');
  });

  it('enforces per-agent daily turn quota before inference', async () => {
    const local = countingLlm();
    const limited = buildIntegrationApp({ prisma, llm: local.llm, agentTurnsPerDay: 1 }).app;
    const agent = await request(limited)
      .post('/api/v1/agents')
      .set(asOwner('owner-agent-quota'))
      .send({ name: 'Quota', config: publicConfig() });
    const published = await request(limited)
      .post(`/api/v1/agents/${agent.body.data.id as string}/publish`)
      .set(asOwner('owner-agent-quota'));
    const slug = published.body.data.slug as string;
    const started = await request(limited)
      .post(`/api/v1/public/agents/${slug}/sessions`)
      .send({ consent: true, noticeVersion: NOTICE });
    const token = started.body.data.sessionToken as string;
    const sessionId = started.body.data.sessionId as string;

    const first = await request(limited)
      .post(`/api/v1/sessions/${sessionId}/turns`)
      .set('authorization', `Bearer ${token}`)
      .send({ clientTurnId: randomUUID(), text: 'one' });
    expect(first.status).toBe(200);

    const second = await request(limited)
      .post(`/api/v1/sessions/${sessionId}/turns`)
      .set('authorization', `Bearer ${token}`)
      .send({ clientTurnId: randomUUID(), text: 'two' });
    expect(second.status).toBe(429);
    expect(second.body.error.code).toBe('QUOTA_EXCEEDED');
    expect(local.getCalls()).toBe(1);
  });

  it('blocks a turn when the agent is revoked mid-flight', async () => {
    let release!: () => void;
    let startedResolve!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const started = new Promise<void>((resolve) => {
      startedResolve = resolve;
    });
    const blocking: LLMProvider = {
      mode: 'mock',
      async start() {
        startedResolve();
        await gate;
        return { text: 'late reply', calls: [], continuation: null };
      },
      async continue(step) {
        return step;
      },
    };
    const local = buildIntegrationApp({ prisma, llm: blocking }).app;
    const agent = await request(local)
      .post('/api/v1/agents')
      .set(asOwner('owner-midflight'))
      .send({ name: 'Midflight', config: publicConfig() });
    const agentId = agent.body.data.id as string;
    const published = await request(local)
      .post(`/api/v1/agents/${agentId}/publish`)
      .set(asOwner('owner-midflight'));
    const slug = published.body.data.slug as string;
    const session = await request(local)
      .post(`/api/v1/public/agents/${slug}/sessions`)
      .send({ consent: true, noticeVersion: NOTICE });
    const token = session.body.data.sessionToken as string;
    const sessionId = session.body.data.sessionId as string;

    const turnPromise = (async () =>
      request(local)
        .post(`/api/v1/sessions/${sessionId}/turns`)
        .set('authorization', `Bearer ${token}`)
        .send({ clientTurnId: randomUUID(), text: 'hello' }))();

    await started;
    await request(local)
      .post(`/api/v1/agents/${agentId}/unpublish`)
      .set(asOwner('owner-midflight'));
    release();
    const response = await turnPromise;

    expect(response.status).toBe(410);
    expect(response.body.error.code).toBe('SESSION_EXPIRED');
    const turn = await prisma.turn.findFirst({ where: { sessionId } });
    expect(turn?.status).toBe('FAILED');
    expect(turn?.errorCode).toBe('SESSION_EXPIRED');
  });

  it('keeps quota reservations when the provider fails', async () => {
    const failing: LLMProvider = {
      mode: 'mock',
      async start() {
        throw new Error('provider down');
      },
      async continue(step) {
        return step;
      },
    };
    const local = buildIntegrationApp({ prisma, llm: failing }).app;
    const agent = await request(local)
      .post('/api/v1/agents')
      .set(asOwner('owner-budget'))
      .send({ name: 'Budget', config: publicConfig() });
    const agentId = agent.body.data.id as string;
    const published = await request(local)
      .post(`/api/v1/agents/${agentId}/publish`)
      .set(asOwner('owner-budget'));
    const slug = published.body.data.slug as string;
    const session = await request(local)
      .post(`/api/v1/public/agents/${slug}/sessions`)
      .send({ consent: true, noticeVersion: NOTICE });
    const token = session.body.data.sessionToken as string;

    const response = await request(local)
      .post(`/api/v1/sessions/${session.body.data.sessionId as string}/turns`)
      .set('authorization', `Bearer ${token}`)
      .send({ clientTurnId: randomUUID(), text: 'hello' });
    expect(response.status).toBe(502);

    const buckets = await prisma.usageBucket.findMany({
      where: { scopeKey: { in: [`public-agent:${agentId}`, 'global'] } },
    });
    expect(buckets.every((bucket) => bucket.turns === 1)).toBe(true);
  });

  it('reports analytics for sessions, turns and bookings', async () => {
    const agentId = await createAgent('owner-analytics');
    const privateSession = await request(app)
      .post(`/api/v1/agents/${agentId}/sessions`)
      .set(asOwner('owner-analytics'))
      .send({ consent: true });
    await request(app)
      .post(`/api/v1/sessions/${privateSession.body.data.sessionId as string}/turns`)
      .set(asOwner('owner-analytics'))
      .send({ clientTurnId: randomUUID(), text: 'hours' });

    const published = await publish('owner-analytics', agentId);
    const slug = published.body.data.slug as string;
    const publicSession = await startPublic(slug);
    await publicTurn(
      publicSession.body.data.sessionToken as string,
      publicSession.body.data.sessionId as string,
      'hello',
    );

    const today = new Date().toISOString().slice(0, 10);
    const analytics = await request(app)
      .get(`/api/v1/agents/${agentId}/analytics?from=${today}&to=${today}`)
      .set(asOwner('owner-analytics'));
    expect(analytics.status).toBe(200);
    expect(analytics.body.data.sessionCount).toBe(2);
    expect(analytics.body.data.successfulTurns).toBe(2);
    expect(analytics.body.data.failedTurns).toBe(0);
    expect(analytics.body.data.errorRate).toBe(0);
    expect(analytics.body.data.backendLatencyP50Ms).toEqual(expect.any(Number));

    const otherAgent = await createAgent('owner-analytics-empty');
    const empty = await request(app)
      .get(`/api/v1/agents/${otherAgent}/analytics`)
      .set(asOwner('owner-analytics-empty'));
    expect(empty.body.data.sessionCount).toBe(0);
    expect(empty.body.data.errorRate).toBeNull();
    expect(empty.body.data.backendLatencyP50Ms).toBeNull();
  });

  it('reserves live per-turn budget and refuses inference when exhausted', async () => {
    const local = countingLlm();
    const budgetApp = buildIntegrationApp({
      prisma,
      llm: local.llm,
      aiMode: 'live',
      dailyBudgetUsdMicros: 1_000,
      monthlyBudgetUsdMicros: 1_000_000_000,
      maxModelInputTokens: 1_000,
      maxModelOutputTokens: 256,
      llmInputUsdMicrosPerMillion: 1_000_000,
      llmOutputUsdMicrosPerMillion: 1_000_000,
    }).app;

    const agent = await request(budgetApp)
      .post('/api/v1/agents')
      .set(asOwner('owner-budget-live'))
      .send({ name: 'Budget live', config: publicConfig() });
    const published = await request(budgetApp)
      .post(`/api/v1/agents/${agent.body.data.id as string}/publish`)
      .set(asOwner('owner-budget-live'));
    const slug = published.body.data.slug as string;
    const session = await request(budgetApp)
      .post(`/api/v1/public/agents/${slug}/sessions`)
      .send({ consent: true, noticeVersion: NOTICE });

    const turn = await request(budgetApp)
      .post(`/api/v1/sessions/${session.body.data.sessionId as string}/turns`)
      .set('authorization', `Bearer ${session.body.data.sessionToken as string}`)
      .send({ clientTurnId: randomUUID(), text: 'hello' });

    expect(turn.status).toBe(429);
    expect(turn.body.error.code).toBe('QUOTA_EXCEEDED');
    expect(local.getCalls()).toBe(0);
    const spend = await prisma.usageBucket.findFirst({ where: { scopeKey: 'spend-daily' } });
    expect(spend).toBeNull();
  });

  it('reconciles worst-case micros on a successful live turn', async () => {
    const local = countingLlm();
    const budgetApp = buildIntegrationApp({
      prisma,
      llm: local.llm,
      aiMode: 'live',
      dailyBudgetUsdMicros: 10_000_000,
      monthlyBudgetUsdMicros: 1_000_000_000,
      maxModelInputTokens: 1_000,
      maxModelOutputTokens: 256,
      llmInputUsdMicrosPerMillion: 1_000_000,
      llmOutputUsdMicrosPerMillion: 1_000_000,
    }).app;

    const agent = await request(budgetApp)
      .post('/api/v1/agents')
      .set(asOwner('owner-budget-ok'))
      .send({ name: 'Budget ok', config: publicConfig() });
    const published = await request(budgetApp)
      .post(`/api/v1/agents/${agent.body.data.id as string}/publish`)
      .set(asOwner('owner-budget-ok'));
    const slug = published.body.data.slug as string;
    const session = await request(budgetApp)
      .post(`/api/v1/public/agents/${slug}/sessions`)
      .send({ consent: true, noticeVersion: NOTICE });

    const turn = await request(budgetApp)
      .post(`/api/v1/sessions/${session.body.data.sessionId as string}/turns`)
      .set('authorization', `Bearer ${session.body.data.sessionToken as string}`)
      .send({ clientTurnId: randomUUID(), text: 'hello' });

    expect(turn.status).toBe(200);
    const spend = await prisma.usageBucket.findFirst({ where: { scopeKey: 'spend-daily' } });
    expect(spend?.reservedMicros).toBe(0n);
    expect(spend?.actualMicros).toBe(5_024n);
  });

  it('rejects turns beyond the process concurrency limit', async () => {
    let release!: () => void;
    let enteredResolve!: () => void;
    let providerCalls = 0;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const entered = new Promise<void>((resolve) => {
      enteredResolve = resolve;
    });
    const blocking: LLMProvider = {
      mode: 'mock',
      async start() {
        providerCalls += 1;
        enteredResolve();
        await gate;
        return { text: 'late reply', calls: [], continuation: null };
      },
      async continue(step) {
        return step;
      },
    };
    const local = buildIntegrationApp({ prisma, llm: blocking, maxConcurrentTurns: 1 }).app;

    const agent = await request(local)
      .post('/api/v1/agents')
      .set(asOwner('owner-concurrency'))
      .send({ name: 'Concurrency', config: publicConfig() });
    const published = await request(local)
      .post(`/api/v1/agents/${agent.body.data.id as string}/publish`)
      .set(asOwner('owner-concurrency'));
    const slug = published.body.data.slug as string;
    const firstSession = await request(local)
      .post(`/api/v1/public/agents/${slug}/sessions`)
      .send({ consent: true, noticeVersion: NOTICE });
    const secondSession = await request(local)
      .post(`/api/v1/public/agents/${slug}/sessions`)
      .send({ consent: true, noticeVersion: NOTICE });

    const firstTurn = (async () =>
      request(local)
        .post(`/api/v1/sessions/${firstSession.body.data.sessionId as string}/turns`)
        .set('authorization', `Bearer ${firstSession.body.data.sessionToken as string}`)
        .send({ clientTurnId: randomUUID(), text: 'one' }))();

    await entered;

    const second = await request(local)
      .post(`/api/v1/sessions/${secondSession.body.data.sessionId as string}/turns`)
      .set('authorization', `Bearer ${secondSession.body.data.sessionToken as string}`)
      .send({ clientTurnId: randomUUID(), text: 'two' });

    expect(second.status).toBe(429);
    expect(second.body.error.code).toBe('CONCURRENCY_LIMIT');

    release();
    expect((await firstTurn).status).toBe(200);

    const recovered = await request(local)
      .post(`/api/v1/sessions/${secondSession.body.data.sessionId as string}/turns`)
      .set('authorization', `Bearer ${secondSession.body.data.sessionToken as string}`)
      .send({ clientTurnId: randomUUID(), text: 'after capacity recovers' });

    expect(recovered.status).toBe(200);
    expect(providerCalls).toBe(2);
  });

  it('blocks publishing with mock AI in production', async () => {
    const production = buildIntegrationApp({
      prisma,
      nodeEnv: 'production',
      publicEnabled: true,
      aiMode: 'mock',
    }).app;
    const agent = await request(production)
      .post('/api/v1/agents')
      .set(asOwner('owner-prod'))
      .send({ name: 'Prod', config: publicConfig() });
    const response = await request(production)
      .post(`/api/v1/agents/${agent.body.data.id as string}/publish`)
      .set(asOwner('owner-prod'));
    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe('PUBLIC_DISABLED');
  });

  it('returns PUBLIC_DISABLED when the kill switch is off', async () => {
    const disabled = buildIntegrationApp({ prisma, publicEnabled: false }).app;
    const agent = await request(disabled)
      .post('/api/v1/agents')
      .set(asOwner('owner-disabled'))
      .send({ name: 'Disabled', config: publicConfig() });
    const published = await request(disabled)
      .post(`/api/v1/agents/${agent.body.data.id as string}/publish`)
      .set(asOwner('owner-disabled'));
    const slug = published.body.data.slug as string;

    const display = await request(disabled).get(`/api/v1/public/agents/${slug}`);
    expect(display.status).toBe(403);
    expect(display.body.error.code).toBe('PUBLIC_DISABLED');
  });
});

function publicConfig() {
  return {
    schemaVersion: 1,
    businessName: 'Demo Studio',
    systemPrompt: 'Be concise.',
    timezone: 'Asia/Kolkata',
    language: 'en',
    voicePreference: null,
    openingInfo: 'Mon-Sat 9am-6pm',
    contactInfo: 'hello@example.test',
    faqs: [],
    bookingEnabled: true,
  };
}
