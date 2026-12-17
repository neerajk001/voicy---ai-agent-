import { randomUUID } from 'node:crypto';

import { PrismaClient } from '@voice/db';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { agentBody, agentConfigFixture as validConfig, buildIntegrationApp } from './test-app.js';

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;

describe.skipIf(!TEST_DATABASE_URL)('owner API integration', () => {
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

  it('rejects unauthenticated owner requests', async () => {
    const response = await request(app).get('/api/v1/agents');
    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('UNAUTHENTICATED');
  });

  it('resolves the owner and creates, lists, reads and updates agents', async () => {
    const me = await request(app).get('/api/v1/me').set(asOwner('owner-a'));
    expect(me.status).toBe(200);
    expect(me.body.data.id).toMatch(/^[0-9a-f-]{36}$/);

    const created = await request(app)
      .post('/api/v1/agents')
      .set(asOwner('owner-a'))
      .send(agentBody());
    expect(created.status).toBe(201);
    expect(created.body.data.name).toBe('Front desk');
    expect(created.body.data.published).toBe(false);
    expect(created.body.data.draftConfig.businessName).toBe('Demo Studio');

    const agentId = created.body.data.id as string;

    const list = await request(app).get('/api/v1/agents').set(asOwner('owner-a'));
    expect(list.status).toBe(200);
    expect(list.body.data).toHaveLength(1);
    expect(list.body.page.nextCursor).toBeNull();

    const patched = await request(app)
      .patch(`/api/v1/agents/${agentId}`)
      .set(asOwner('owner-a'))
      .send({ name: 'Renamed desk', config: { ...validConfig, businessName: 'Renamed Studio' } });
    expect(patched.status).toBe(200);
    expect(patched.body.data.name).toBe('Renamed desk');
    expect(patched.body.data.draftConfig.businessName).toBe('Renamed Studio');
  });

  it('isolates tenants across read, update, delete and session creation', async () => {
    const created = await request(app)
      .post('/api/v1/agents')
      .set(asOwner('owner-a'))
      .send(agentBody());
    const agentId = created.body.data.id as string;

    const scenarios = [
      request(app).get(`/api/v1/agents/${agentId}`).set(asOwner('owner-b')),
      request(app).patch(`/api/v1/agents/${agentId}`).set(asOwner('owner-b')).send({ name: 'x' }),
      request(app).delete(`/api/v1/agents/${agentId}`).set(asOwner('owner-b')),
      request(app)
        .post(`/api/v1/agents/${agentId}/sessions`)
        .set(asOwner('owner-b'))
        .send({ consent: true }),
    ];
    for (const response of await Promise.all(scenarios)) {
      expect(response.status).toBe(404);
    }

    const listB = await request(app).get('/api/v1/agents').set(asOwner('owner-b'));
    expect(listB.body.data).toHaveLength(0);

    const stillThere = await request(app).get(`/api/v1/agents/${agentId}`).set(asOwner('owner-a'));
    expect(stillThere.status).toBe(200);
  });

  it('enforces the five-agent cap under concurrent creates', async () => {
    const responses = await Promise.all(
      Array.from({ length: 8 }, (_, index) =>
        request(app)
          .post('/api/v1/agents')
          .set(asOwner('owner-cap'))
          .send(agentBody(`Desk ${index}`)),
      ),
    );
    const statuses = responses.map((response) => response.status).sort();
    expect(statuses.filter((status) => status === 201)).toHaveLength(5);
    expect(statuses.filter((status) => status === 409)).toHaveLength(3);

    const list = await request(app).get('/api/v1/agents').set(asOwner('owner-cap'));
    expect(list.body.data).toHaveLength(5);
  });

  it('frees a slot when an agent is archived and blocks archived access', async () => {
    const ids: string[] = [];
    for (let index = 0; index < 5; index += 1) {
      const created = await request(app)
        .post('/api/v1/agents')
        .set(asOwner('owner-archive'))
        .send(agentBody(`Desk ${index}`));
      ids.push(created.body.data.id as string);
    }

    const sixth = await request(app)
      .post('/api/v1/agents')
      .set(asOwner('owner-archive'))
      .send(agentBody('Overflow'));
    expect(sixth.status).toBe(409);

    const archived = await request(app)
      .delete(`/api/v1/agents/${ids[0]}`)
      .set(asOwner('owner-archive'));
    expect(archived.status).toBe(204);

    const afterArchive = await request(app)
      .get(`/api/v1/agents/${ids[0]}`)
      .set(asOwner('owner-archive'));
    expect(afterArchive.status).toBe(404);

    const sessionOnArchived = await request(app)
      .post(`/api/v1/agents/${ids[0]}/sessions`)
      .set(asOwner('owner-archive'))
      .send({ consent: true });
    expect(sessionOnArchived.status).toBe(404);

    const replacement = await request(app)
      .post('/api/v1/agents')
      .set(asOwner('owner-archive'))
      .send(agentBody('Replacement'));
    expect(replacement.status).toBe(201);
  });

  it('creates a private session with an immutable config snapshot', async () => {
    const created = await request(app)
      .post('/api/v1/agents')
      .set(asOwner('owner-snapshot'))
      .send(agentBody());
    const agentId = created.body.data.id as string;

    const session = await request(app)
      .post(`/api/v1/agents/${agentId}/sessions`)
      .set(asOwner('owner-snapshot'))
      .send({ consent: true });
    expect(session.status).toBe(201);
    expect(session.body.data.status).toBe('ACTIVE');
    expect(new Date(session.body.data.expiresAt).getTime()).toBeGreaterThan(Date.now());

    await request(app)
      .patch(`/api/v1/agents/${agentId}`)
      .set(asOwner('owner-snapshot'))
      .send({ config: { ...validConfig, businessName: 'Changed Studio' } });

    const stored = await prisma.session.findUnique({
      where: { id: session.body.data.sessionId as string },
    });
    expect(stored?.mode).toBe('PRIVATE');
    expect(stored?.configRevision).toBe(0);
    expect((stored?.configSnapshot as { businessName?: string }).businessName).toBe('Demo Studio');
    expect(stored?.tokenHash).toBeNull();
  });

  it('requires explicit consent for private sessions', async () => {
    const created = await request(app)
      .post('/api/v1/agents')
      .set(asOwner('owner-consent'))
      .send(agentBody());
    const agentId = created.body.data.id as string;

    const response = await request(app)
      .post(`/api/v1/agents/${agentId}/sessions`)
      .set(asOwner('owner-consent'))
      .send({ consent: false });
    expect(response.status).toBe(400);
  });

  it('validates config payloads', async () => {
    const badTimezone = await request(app)
      .post('/api/v1/agents')
      .set(asOwner('owner-validation'))
      .send(agentBody());
    expect(badTimezone.status).toBe(201);

    const invalid = await request(app)
      .post('/api/v1/agents')
      .set(asOwner('owner-validation'))
      .send({ name: 'Bad', config: { ...validConfig, timezone: 'Mars/Olympus' } });
    expect(invalid.status).toBe(400);

    const longName = await request(app)
      .post('/api/v1/agents')
      .set(asOwner('owner-validation'))
      .send(agentBody('n'.repeat(81)));
    expect(longName.status).toBe(400);
  });

  it('paginates with a stable cursor', async () => {
    for (let index = 0; index < 3; index += 1) {
      await request(app)
        .post('/api/v1/agents')
        .set(asOwner('owner-pages'))
        .send(agentBody(`Desk ${index}`));
    }

    const first = await request(app).get('/api/v1/agents?limit=2').set(asOwner('owner-pages'));
    expect(first.status).toBe(200);
    expect(first.body.data).toHaveLength(2);
    expect(first.body.page.nextCursor).toEqual(expect.any(String));

    const second = await request(app)
      .get(
        `/api/v1/agents?limit=2&cursor=${encodeURIComponent(first.body.page.nextCursor as string)}`,
      )
      .set(asOwner('owner-pages'));
    expect(second.status).toBe(200);
    expect(second.body.data).toHaveLength(1);
    expect(second.body.page.nextCursor).toBeNull();

    const badCursor = await request(app)
      .get('/api/v1/agents?cursor=not-a-cursor')
      .set(asOwner('owner-pages'));
    expect(badCursor.status).toBe(400);
  });

  it("deletes an owner's bookings before slots and removes personal spend scopes", async () => {
    const me = await request(app).get('/api/v1/me').set(asOwner('owner-delete'));
    const ownerId = me.body.data.id as string;
    const created = await request(app)
      .post('/api/v1/agents')
      .set(asOwner('owner-delete'))
      .send(agentBody());
    const agentId = created.body.data.id as string;
    const privateSession = await request(app)
      .post(`/api/v1/agents/${agentId}/sessions`)
      .set(asOwner('owner-delete'))
      .send({ consent: true });
    const sessionId = privateSession.body.data.sessionId as string;
    const startsAt = new Date(Date.now() + 2 * 86_400_000);
    startsAt.setUTCHours(10, 0, 0, 0);
    const endsAt = new Date(startsAt.getTime() + 30 * 60_000);
    const slot = await prisma.slot.create({ data: { agentId, startsAt, endsAt } });
    const appointment = await prisma.appointment.create({
      data: { agentId, slotId: slot.id, customerName: 'Test Customer' },
    });
    const turnId = randomUUID();
    const now = new Date();
    await prisma.turn.create({
      data: {
        id: turnId,
        sessionId,
        clientTurnId: randomUUID(),
        inputHash: 'a'.repeat(64),
        inputKind: 'TEXT',
        status: 'SUCCEEDED',
        startedAt: now,
        finishedAt: now,
        leaseUntil: now,
      },
    });
    const offer = await prisma.bookingOffer.create({
      data: {
        sessionId,
        turnId,
        slotId: slot.id,
        customerName: 'Test Customer',
        expiresAt: new Date(Date.now() + 60_000),
      },
    });

    const windowStart = new Date('2026-12-17T00:00:00.000Z');
    const ownerScopes = [
      `private-owner:${ownerId}`,
      `spend-owner-daily:${ownerId}`,
      `public-agent:${agentId}`,
    ];
    await prisma.usageBucket.createMany({
      data: [...ownerScopes, 'spend-daily'].map((scopeKey) => ({
        scopeKey,
        windowKind: 'day',
        windowStart,
        turns: 1,
      })),
    });
    const reservationId = randomUUID();
    await prisma.spendReservation.create({
      data: {
        id: reservationId,
        reservedMicros: 10n,
        actualMicros: 10n,
        status: 'SETTLED',
        settledAt: windowStart,
        scopes: {
          create: [...ownerScopes, 'spend-daily'].map((scopeKey) => ({
            scopeKey,
            windowKind: 'day',
            windowStart,
          })),
        },
      },
    });

    const deleted = await request(app)
      .delete('/api/v1/me')
      .set(asOwner('owner-delete'))
      .send({ confirm: 'DELETE' });

    expect(deleted.status).toBe(204);
    expect(await prisma.appointment.findUnique({ where: { id: appointment.id } })).toBeNull();
    expect(await prisma.bookingOffer.findUnique({ where: { id: offer.id } })).toBeNull();
    expect(await prisma.slot.findUnique({ where: { id: slot.id } })).toBeNull();
    expect(await prisma.user.findUnique({ where: { id: ownerId } })).toBeNull();
    expect(await prisma.usageBucket.findMany({ where: { scopeKey: { in: ownerScopes } } })).toEqual(
      [],
    );
    expect(
      await prisma.spendReservationScope.findMany({ where: { scopeKey: { in: ownerScopes } } }),
    ).toEqual([]);
    expect(
      await prisma.usageBucket.findFirst({ where: { scopeKey: 'spend-daily', windowStart } }),
    ).not.toBeNull();
    expect(
      await prisma.spendReservationScope.findFirst({
        where: { reservationId, scopeKey: 'spend-daily' },
      }),
    ).not.toBeNull();
  });
});
