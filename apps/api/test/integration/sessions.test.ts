import { randomUUID } from 'node:crypto';

import type { LLMProvider } from '@voice/engine';

import { PrismaClient } from '@voice/db';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { agentBody, buildIntegrationApp, countingLlm, makeWav } from './test-app.js';

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;

describe.skipIf(!TEST_DATABASE_URL)('session turn integration', () => {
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

  async function createAgent(owner = 'owner-a') {
    const response = await request(app)
      .post('/api/v1/agents')
      .set(asOwner(owner))
      .send(agentBody());
    expect(response.status).toBe(201);
    return response.body.data.id as string;
  }

  async function createSession(owner = 'owner-a', agentId?: string) {
    const id = agentId ?? (await createAgent(owner));
    const response = await request(app)
      .post(`/api/v1/agents/${id}/sessions`)
      .set(asOwner(owner))
      .send({ consent: true });
    expect(response.status).toBe(201);
    return response.body.data.sessionId as string;
  }

  function submitText(owner: string, sessionId: string, text: string, clientTurnId = randomUUID()) {
    return request(app)
      .post(`/api/v1/sessions/${sessionId}/turns`)
      .set(asOwner(owner))
      .send({ clientTurnId, text });
  }

  it('persists a succeeded turn and exposes session history', async () => {
    const agentId = await createAgent();
    const sessionId = await createSession('owner-a', agentId);

    const response = await submitText('owner-a', sessionId, 'What are your hours?');
    expect(response.status).toBe(200);
    expect(response.body.data.transcription).toBe('What are your hours?');
    expect(response.body.data.reply).toMatch(/mock reply/i);
    expect(response.body.data.offer).toBeNull();
    expect(response.body.data.sessionStatus).toBe('ACTIVE');
    expect(response.body.data.metrics.backendMs).toBeGreaterThanOrEqual(0);

    const detail = await request(app).get(`/api/v1/sessions/${sessionId}`).set(asOwner('owner-a'));
    expect(detail.status).toBe(200);
    expect(detail.body.data.turns).toHaveLength(1);
    const turn = detail.body.data.turns[0];
    expect(turn.status).toBe('SUCCEEDED');
    expect(turn.transcription).toBe('What are your hours?');
    expect(turn.reply).toMatch(/mock reply/i);

    const list = await request(app)
      .get(`/api/v1/agents/${agentId}/sessions`)
      .set(asOwner('owner-a'));
    expect(list.status).toBe(200);
    expect(list.body.data).toHaveLength(1);
    expect(list.body.data[0].turnCount).toBe(1);
  });

  it('returns the cached outcome for a repeated clientTurnId without extra inference', async () => {
    const local = countingLlm();
    const localApp = buildIntegrationApp({ prisma, llm: local.llm }).app;
    const agentResponse = await request(localApp)
      .post('/api/v1/agents')
      .set(asOwner('owner-dupe'))
      .send(agentBody());
    const agentId = agentResponse.body.data.id as string;
    const sessionResponse = await request(localApp)
      .post(`/api/v1/agents/${agentId}/sessions`)
      .set(asOwner('owner-dupe'))
      .send({ consent: true });
    const sessionId = sessionResponse.body.data.sessionId as string;
    const clientTurnId = randomUUID();

    const first = await request(localApp)
      .post(`/api/v1/sessions/${sessionId}/turns`)
      .set(asOwner('owner-dupe'))
      .send({ clientTurnId, text: 'hello' });
    const second = await request(localApp)
      .post(`/api/v1/sessions/${sessionId}/turns`)
      .set(asOwner('owner-dupe'))
      .send({ clientTurnId, text: 'hello' });

    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(second.body.data.turnId).toBe(first.body.data.turnId);
    expect(local.getCalls()).toBe(1);
  });

  it('rejects reuse of clientTurnId with different input', async () => {
    const local = countingLlm();
    const localApp = buildIntegrationApp({ prisma, llm: local.llm }).app;
    const agent = await request(localApp)
      .post('/api/v1/agents')
      .set(asOwner('owner-conflict'))
      .send(agentBody());
    const session = await request(localApp)
      .post(`/api/v1/agents/${agent.body.data.id}/sessions`)
      .set(asOwner('owner-conflict'))
      .send({ consent: true });
    const sessionId = session.body.data.sessionId as string;
    const clientTurnId = randomUUID();

    await request(localApp)
      .post(`/api/v1/sessions/${sessionId}/turns`)
      .set(asOwner('owner-conflict'))
      .send({ clientTurnId, text: 'first' });
    const conflict = await request(localApp)
      .post(`/api/v1/sessions/${sessionId}/turns`)
      .set(asOwner('owner-conflict'))
      .send({ clientTurnId, text: 'different' });

    expect(conflict.status).toBe(409);
    expect(conflict.body.error.code).toBe('CONFLICT');
    expect(local.getCalls()).toBe(1);
  });

  it('accepts only one concurrent turn per session', async () => {
    let release!: () => void;
    let startedResolve!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const started = new Promise<void>((resolve) => {
      startedResolve = resolve;
    });
    let calls = 0;
    const blockingLlm: LLMProvider = {
      mode: 'mock',
      async start() {
        calls += 1;
        startedResolve();
        await gate;
        return { text: 'Mock answer.', calls: [], continuation: null };
      },
      async continue(step) {
        return step;
      },
    };
    const localApp = buildIntegrationApp({ prisma, llm: blockingLlm }).app;
    const agent = await request(localApp)
      .post('/api/v1/agents')
      .set(asOwner('owner-race'))
      .send(agentBody());
    const session = await request(localApp)
      .post(`/api/v1/agents/${agent.body.data.id}/sessions`)
      .set(asOwner('owner-race'))
      .send({ consent: true });
    const sessionId = session.body.data.sessionId as string;

    const firstPromise = (async () =>
      request(localApp)
        .post(`/api/v1/sessions/${sessionId}/turns`)
        .set(asOwner('owner-race'))
        .send({ clientTurnId: randomUUID(), text: 'first' }))();
    await started;
    const second = await request(localApp)
      .post(`/api/v1/sessions/${sessionId}/turns`)
      .set(asOwner('owner-race'))
      .send({ clientTurnId: randomUUID(), text: 'second' });
    release();
    const first = await firstPromise;

    expect(first.status).toBe(200);
    expect(second.status).toBe(409);
    expect(second.body.error.code).toBe('TURN_IN_PROGRESS');
    expect(calls).toBe(1);
  });

  it('maps silent audio to NO_SPEECH without calling the model', async () => {
    const local = countingLlm();
    const localApp = buildIntegrationApp({ prisma, llm: local.llm }).app;
    const agent = await request(localApp)
      .post('/api/v1/agents')
      .set(asOwner('owner-silence'))
      .send(agentBody());
    const session = await request(localApp)
      .post(`/api/v1/agents/${agent.body.data.id}/sessions`)
      .set(asOwner('owner-silence'))
      .send({ consent: true });

    const response = await request(localApp)
      .post(`/api/v1/sessions/${session.body.data.sessionId}/turns`)
      .set(asOwner('owner-silence'))
      .field('clientTurnId', randomUUID())
      .attach('audio', makeWav(0.001), { filename: 'turn.wav', contentType: 'audio/wav' });

    expect(response.status).toBe(422);
    expect(response.body.error.code).toBe('NO_SPEECH');
    expect(local.getCalls()).toBe(0);

    const failed = await prisma.turn.findFirst({
      where: { sessionId: session.body.data.sessionId },
    });
    expect(failed?.status).toBe('FAILED');
    expect(failed?.errorCode).toBe('NO_SPEECH');
  });

  it('rejects oversize and unsupported audio before provider calls', async () => {
    const local = countingLlm();
    const localApp = buildIntegrationApp({
      prisma,
      llm: local.llm,
      maxAudioBytes: 256,
    }).app;
    const agent = await request(localApp)
      .post('/api/v1/agents')
      .set(asOwner('owner-media'))
      .send(agentBody());
    const session = await request(localApp)
      .post(`/api/v1/agents/${agent.body.data.id}/sessions`)
      .set(asOwner('owner-media'))
      .send({ consent: true });
    const sessionId = session.body.data.sessionId as string;

    const oversize = await request(localApp)
      .post(`/api/v1/sessions/${sessionId}/turns`)
      .set(asOwner('owner-media'))
      .field('clientTurnId', randomUUID())
      .attach('audio', makeWav(0.5), { filename: 'turn.wav', contentType: 'audio/wav' });
    expect(oversize.status).toBe(413);
    expect(oversize.body.error.code).toBe('AUDIO_TOO_LARGE');

    const unsupported = await request(localApp)
      .post(`/api/v1/sessions/${sessionId}/turns`)
      .set(asOwner('owner-media'))
      .field('clientTurnId', randomUUID())
      .attach('audio', Buffer.alloc(128, 1), { filename: 'turn.flac', contentType: 'audio/flac' });
    expect(unsupported.status).toBe(415);
    expect(unsupported.body.error.code).toBe('UNSUPPORTED_AUDIO');
    expect(local.getCalls()).toBe(0);
  });

  it('rejects mismatched signatures and over-duration audio before provider calls', async () => {
    const local = countingLlm();
    const localApp = buildIntegrationApp({ prisma, llm: local.llm }).app;
    const agentId = await createAgent('owner-audio-validation');
    const sessionId = await createSession('owner-audio-validation', agentId);

    const mismatch = await request(localApp)
      .post(`/api/v1/sessions/${sessionId}/turns`)
      .set(asOwner('owner-audio-validation'))
      .field('clientTurnId', randomUUID())
      .attach('audio', makeWav(0.5), { filename: 'turn.webm', contentType: 'audio/webm' });
    expect(mismatch.status).toBe(422);
    expect(mismatch.body.error.code).toBe('INVALID_AUDIO');

    const tooLong = await request(localApp)
      .post(`/api/v1/sessions/${sessionId}/turns`)
      .set(asOwner('owner-audio-validation'))
      .field('clientTurnId', randomUUID())
      .attach('audio', makeWav(31), { filename: 'turn.wav', contentType: 'audio/wav' });
    expect(tooLong.status).toBe(413);
    expect(tooLong.body.error.code).toBe('AUDIO_TOO_LONG');
    expect(local.getCalls()).toBe(0);
  });

  it('accepts a valid WAV fixture and stores AUDIO input kind', async () => {
    const agentId = await createAgent('owner-wav');
    const sessionId = await createSession('owner-wav', agentId);

    const response = await request(app)
      .post(`/api/v1/sessions/${sessionId}/turns`)
      .set(asOwner('owner-wav'))
      .field('clientTurnId', randomUUID())
      .attach('audio', makeWav(0.5), { filename: 'turn.wav', contentType: 'audio/wav' });

    expect(response.status).toBe(200);
    expect(response.body.data.transcription).toBe('What are your opening hours?');

    const turn = await prisma.turn.findFirst({ where: { sessionId } });
    expect(turn?.inputKind).toBe('AUDIO');
    expect(turn?.status).toBe('SUCCEEDED');
  });

  it('rejects turns on an expired session', async () => {
    const agentId = await createAgent('owner-expiry');
    const sessionId = await createSession('owner-expiry', agentId);
    const expiredAt = new Date(Date.now() - 60_000);
    await prisma.session.update({
      where: { id: sessionId },
      data: { createdAt: new Date(expiredAt.getTime() - 60_000), expiresAt: expiredAt },
    });

    const response = await submitText('owner-expiry', sessionId, 'hello');
    expect(response.status).toBe(410);
    expect(response.body.error.code).toBe('SESSION_EXPIRED');

    const stored = await prisma.session.findUnique({ where: { id: sessionId } });
    expect(stored?.status).toBe('EXPIRED');
  });

  it('enforces the per-session turn limit', async () => {
    const local = countingLlm();
    const localApp = buildIntegrationApp({ prisma, llm: local.llm, maxTurnsPerSession: 1 }).app;
    const agent = await request(localApp)
      .post('/api/v1/agents')
      .set(asOwner('owner-turn-limit'))
      .send(agentBody());
    const session = await request(localApp)
      .post(`/api/v1/agents/${agent.body.data.id}/sessions`)
      .set(asOwner('owner-turn-limit'))
      .send({ consent: true });
    const sessionId = session.body.data.sessionId as string;

    const first = await request(localApp)
      .post(`/api/v1/sessions/${sessionId}/turns`)
      .set(asOwner('owner-turn-limit'))
      .send({ clientTurnId: randomUUID(), text: 'one' });
    expect(first.status).toBe(200);

    const second = await request(localApp)
      .post(`/api/v1/sessions/${sessionId}/turns`)
      .set(asOwner('owner-turn-limit'))
      .send({ clientTurnId: randomUUID(), text: 'two' });
    expect(second.status).toBe(429);
    expect(second.body.error.code).toBe('QUOTA_EXCEEDED');
    expect(local.getCalls()).toBe(1);
  });

  it('enforces the daily owner turn quota before inference', async () => {
    const local = countingLlm();
    const localApp = buildIntegrationApp({
      prisma,
      llm: local.llm,
      privateOwnerTurnsPerDay: 1,
    }).app;
    const agent = await request(localApp)
      .post('/api/v1/agents')
      .set(asOwner('owner-quota'))
      .send(agentBody());
    const session = await request(localApp)
      .post(`/api/v1/agents/${agent.body.data.id}/sessions`)
      .set(asOwner('owner-quota'))
      .send({ consent: true });
    const sessionId = session.body.data.sessionId as string;

    const first = await request(localApp)
      .post(`/api/v1/sessions/${sessionId}/turns`)
      .set(asOwner('owner-quota'))
      .send({ clientTurnId: randomUUID(), text: 'one' });
    expect(first.status).toBe(200);

    const second = await request(localApp)
      .post(`/api/v1/sessions/${sessionId}/turns`)
      .set(asOwner('owner-quota'))
      .send({ clientTurnId: randomUUID(), text: 'two' });
    expect(second.status).toBe(429);
    expect(local.getCalls()).toBe(1);
  });

  it('isolates sessions between owners', async () => {
    const agentId = await createAgent('owner-a');
    const sessionId = await createSession('owner-a', agentId);

    expect((await submitText('owner-b', sessionId, 'hello')).status).toBe(404);
    expect(
      (await request(app).get(`/api/v1/sessions/${sessionId}`).set(asOwner('owner-b'))).status,
    ).toBe(404);
    expect(
      (await request(app).delete(`/api/v1/sessions/${sessionId}`).set(asOwner('owner-b'))).status,
    ).toBe(404);
    expect(
      (await request(app).post(`/api/v1/sessions/${sessionId}/end`).set(asOwner('owner-b'))).status,
    ).toBe(404);
  });

  it('ends a session idempotently and blocks further turns', async () => {
    const agentId = await createAgent('owner-end');
    const sessionId = await createSession('owner-end', agentId);

    const end = await request(app)
      .post(`/api/v1/sessions/${sessionId}/end`)
      .set(asOwner('owner-end'));
    expect(end.status).toBe(204);
    const endAgain = await request(app)
      .post(`/api/v1/sessions/${sessionId}/end`)
      .set(asOwner('owner-end'));
    expect(endAgain.status).toBe(204);

    const detail = await request(app)
      .get(`/api/v1/sessions/${sessionId}`)
      .set(asOwner('owner-end'));
    expect(detail.body.data.status).toBe('ENDED');

    expect((await submitText('owner-end', sessionId, 'hello')).status).toBe(410);
  });

  it('deletes a session with its turns', async () => {
    const agentId = await createAgent('owner-delete');
    const sessionId = await createSession('owner-delete', agentId);
    await submitText('owner-delete', sessionId, 'hello');

    const deleted = await request(app)
      .delete(`/api/v1/sessions/${sessionId}`)
      .set(asOwner('owner-delete'));
    expect(deleted.status).toBe(204);

    const detail = await request(app)
      .get(`/api/v1/sessions/${sessionId}`)
      .set(asOwner('owner-delete'));
    expect(detail.status).toBe(404);
    expect(await prisma.turn.count({ where: { sessionId } })).toBe(0);
  });

  it('bounds model context to the configured recent turns', async () => {
    const local = countingLlm();
    const localApp = buildIntegrationApp({ prisma, llm: local.llm, maxHistoryTurns: 8 }).app;
    const agent = await request(localApp)
      .post('/api/v1/agents')
      .set(asOwner('owner-context'))
      .send(agentBody());
    const session = await request(localApp)
      .post(`/api/v1/agents/${agent.body.data.id}/sessions`)
      .set(asOwner('owner-context'))
      .send({ consent: true });
    const sessionId = session.body.data.sessionId as string;

    for (let index = 0; index < 5; index += 1) {
      const response = await request(localApp)
        .post(`/api/v1/sessions/${sessionId}/turns`)
        .set(asOwner('owner-context'))
        .send({ clientTurnId: randomUUID(), text: `question-${index}` });
      expect(response.status).toBe(200);
    }

    const request_ = local.getLastRequest();
    expect(request_?.history).toHaveLength(8);
    expect(request_?.history[0]?.text).toBe('question-0');
    expect(request_?.history.at(-1)?.text).toBe('Mock answer.');
    expect(request_?.userInput).toBe('question-4');
  });
});
