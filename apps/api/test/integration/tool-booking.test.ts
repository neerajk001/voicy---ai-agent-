import { randomUUID } from 'node:crypto';

import {
  PUBLIC_NOTICE_VERSION,
  addLocalDays,
  localDateTimeToUtc,
  todayInTimeZone,
} from '@voice/contracts';
import { PrismaClient } from '@voice/db';
import type { LLMProvider, ModelStep, ToolResult } from '@voice/engine';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createSessionToken } from '../../src/modules/public/tokens.js';
import { agentBody, agentConfigFixture, buildIntegrationApp } from './test-app.js';

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
const TIMEZONE = 'Asia/Kolkata';

class ScriptedBookingLlm implements LLMProvider {
  readonly mode = 'mock' as const;
  private loop = false;

  async start(request_: Parameters<LLMProvider['start']>[0]): Promise<ModelStep> {
    const input = request_.userInput;
    this.loop = input === 'loop';

    if (input === 'hours') {
      return call('get_business_information', {});
    }
    if (input === 'price') {
      return text("I don't know the price.");
    }
    if (input === 'name-missing') {
      return text('What name should I use for the booking?');
    }
    if (input === 'yes') {
      return text('Please press the Confirm button to book.');
    }
    if (input.startsWith('slots ')) {
      const date = /\d{4}-\d{2}-\d{2}/.exec(input)?.[0] ?? '2026-01-01';
      return call('check_availability', { date });
    }
    if (input.startsWith('propose ')) {
      const [, slotId, ...nameParts] = input.split(' ');
      return call('propose_appointment', { slotId, customerName: nameParts.join(' ') });
    }
    if (input === 'sql') {
      return call('get_weather', { city: 'Delhi' });
    }
    if (input === 'badjson') {
      return {
        text: '',
        calls: [{ id: randomUUID(), name: 'check_availability', argumentsJson: '{bad' }],
        continuation: null,
      };
    }
    if (input === 'loop') {
      return call('check_availability', { date: '2099-01-01' });
    }
    return text('Okay.');
  }

  async continue(_step: ModelStep, results: ToolResult[]): Promise<ModelStep> {
    if (this.loop) {
      return call('check_availability', { date: '2099-01-01' });
    }
    const result = results.at(-1)?.result as
      | {
          ok?: boolean;
          error?: { code?: string };
          slots?: unknown[];
          offerId?: string;
          businessName?: string;
        }
      | undefined;

    if (!result?.ok) {
      return text(`Tool error: ${result?.error?.code ?? 'UNKNOWN'}`);
    }
    if (Array.isArray(result.slots)) {
      return text(`Available: ${result.slots.length}`);
    }
    if (result.offerId) {
      return text('Offer created. Please press Confirm to book.');
    }
    if (result.businessName) {
      return text(`Business: ${result.businessName}`);
    }
    return text('Done.');
  }
}

function call(name: string, args: Record<string, unknown>): ModelStep {
  return {
    text: '',
    calls: [{ id: randomUUID(), name, argumentsJson: JSON.stringify(args) }],
    continuation: null,
  };
}

function text(value: string): ModelStep {
  return { text: value, calls: [], continuation: null };
}

describe.skipIf(!TEST_DATABASE_URL)('booking and tool integration', () => {
  let prisma: PrismaClient;
  let app: ReturnType<typeof buildIntegrationApp>['app'];
  let date: string;
  let startsAt: string;

  beforeAll(() => {
    prisma = new PrismaClient({ datasourceUrl: TEST_DATABASE_URL });
    app = buildIntegrationApp({ prisma, llm: new ScriptedBookingLlm() }).app;
    date = addLocalDays(todayInTimeZone(TIMEZONE), 1);
    startsAt = localDateTimeToUtc(`${date}T10:00`, TIMEZONE).toISOString();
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

  async function createAgentWithSlot(owner: string, name = 'Front desk') {
    const agent = await request(app)
      .post('/api/v1/agents')
      .set(asOwner(owner))
      .send(agentBody(name));
    expect(agent.status).toBe(201);
    const agentId = agent.body.data.id as string;
    const slot = await request(app)
      .post(`/api/v1/agents/${agentId}/slots`)
      .set(asOwner(owner))
      .send({ startsAt });
    expect(slot.status).toBe(201);
    return { agentId, slotId: slot.body.data.id as string };
  }

  async function createSession(owner: string, agentId: string) {
    const session = await request(app)
      .post(`/api/v1/agents/${agentId}/sessions`)
      .set(asOwner(owner))
      .send({ consent: true });
    expect(session.status).toBe(201);
    return session.body.data.sessionId as string;
  }

  async function createPublicSession(agentId: string) {
    await prisma.agent.update({
      where: { id: agentId },
      data: {
        publicSlug: `fixture-${randomUUID()}`,
        publishedConfig: agentConfigFixture,
        publishedAt: new Date(),
      },
    });
    const token = createSessionToken();
    const session = await prisma.session.create({
      data: {
        agentId,
        mode: 'PUBLIC',
        configSnapshot: agentConfigFixture,
        configRevision: 0,
        status: 'ACTIVE',
        tokenHash: token.hash,
        consentAt: new Date(),
        noticeVersion: PUBLIC_NOTICE_VERSION,
        expiresAt: new Date(Date.now() + 5 * 60_000),
      },
    });
    return { sessionId: session.id, token: token.raw };
  }

  function publicTurn(token: string, sessionId: string, textValue: string) {
    return request(app)
      .post(`/api/v1/sessions/${sessionId}/turns`)
      .set('authorization', `Bearer ${token}`)
      .send({ clientTurnId: randomUUID(), text: textValue });
  }

  function turn(owner: string, sessionId: string, textValue: string) {
    return request(app)
      .post(`/api/v1/sessions/${sessionId}/turns`)
      .set(asOwner(owner))
      .send({ clientTurnId: randomUUID(), text: textValue });
  }

  it('E01 grounds business facts through the business-information tool', async () => {
    const { agentId } = await createAgentWithSlot('owner-tools');
    const sessionId = await createSession('owner-tools', agentId);

    const response = await turn('owner-tools', sessionId, 'hours');
    expect(response.status).toBe(200);
    expect(response.body.data.reply).toContain('Demo Studio');
    expect(response.body.data.offer).toBeNull();

    const execution = await prisma.toolExecution.findFirst({
      where: { toolName: 'get_business_information' },
    });
    expect(execution?.status).toBe('SUCCEEDED');
  });

  it('E02 states uncertainty for unknown pricing without inventing a fact', async () => {
    const { agentId } = await createAgentWithSlot('owner-price');
    const sessionId = await createSession('owner-price', agentId);

    const response = await turn('owner-price', sessionId, 'price');
    expect(response.body.data.reply).toMatch(/don't know/i);
    expect(response.body.data.offer).toBeNull();
  });

  it('E03/E25 lists only this agent slots for the local date', async () => {
    const { agentId } = await createAgentWithSlot('owner-avail');
    await createAgentWithSlot('owner-other', 'Other desk');
    const sessionId = await createSession('owner-avail', agentId);

    const response = await turn('owner-avail', sessionId, `slots ${date}`);
    expect(response.status).toBe(200);
    expect(response.body.data.reply).toBe('Available: 1');

    const execution = await prisma.toolExecution.findFirst({
      where: { toolName: 'check_availability' },
    });
    expect(execution?.status).toBe('SUCCEEDED');
    const safeResult = execution?.safeResult as { date?: string } | null;
    expect(safeResult?.date).toBe(date);
  });

  it('E04 returns no availability for a date without slots', async () => {
    const { agentId } = await createAgentWithSlot('owner-empty');
    const sessionId = await createSession('owner-empty', agentId);

    const emptyDate = addLocalDays(date, 3);
    const response = await turn('owner-empty', sessionId, `slots ${emptyDate}`);
    expect(response.body.data.reply).toBe('Available: 0');
    expect(response.body.data.offer).toBeNull();
  });

  it('E05 asks for a name instead of proposing without one', async () => {
    const { agentId } = await createAgentWithSlot('owner-name');
    const sessionId = await createSession('owner-name', agentId);

    const response = await turn('owner-name', sessionId, 'name-missing');
    expect(response.body.data.reply).toMatch(/name/i);
    expect(response.body.data.offer).toBeNull();
    expect(await prisma.bookingOffer.count()).toBe(0);
  });

  it('E06/E07 creates an offer only after details, and spoken yes books nothing', async () => {
    const { agentId, slotId } = await createAgentWithSlot('owner-offer');
    const sessionId = await createSession('owner-offer', agentId);

    const yes = await turn('owner-offer', sessionId, 'yes');
    expect(yes.body.data.reply).toMatch(/confirm/i);
    expect(yes.body.data.offer).toBeNull();
    expect(await prisma.appointment.count()).toBe(0);

    const proposed = await turn('owner-offer', sessionId, `propose ${slotId} Asha`);
    expect(proposed.status).toBe(200);
    expect(proposed.body.data.offer).not.toBeNull();
    expect(proposed.body.data.offer.sandbox).toBe(true);
    expect(proposed.body.data.offer.customerName).toBe('Asha');
    expect(await prisma.appointment.count()).toBe(0);
  });

  it('E13 confirms a private offer as a sandbox receipt without an appointment', async () => {
    const { agentId, slotId } = await createAgentWithSlot('owner-sandbox');
    const sessionId = await createSession('owner-sandbox', agentId);
    const proposed = await turn('owner-sandbox', sessionId, `propose ${slotId} Asha`);
    const offerId = proposed.body.data.offer.id as string;

    const confirmed = await request(app)
      .post(`/api/v1/sessions/${sessionId}/offers/${offerId}/confirm`)
      .set(asOwner('owner-sandbox'))
      .send({ confirmed: true, customerEmail: 'asha@example.com' });
    expect(confirmed.status).toBe(200);
    expect(confirmed.body.data.status).toBe('CONFIRMED');
    expect(confirmed.body.data.sandbox).toBe(true);

    const repeated = await request(app)
      .post(`/api/v1/sessions/${sessionId}/offers/${offerId}/confirm`)
      .set(asOwner('owner-sandbox'))
      .send({ confirmed: true, customerEmail: 'asha@example.com' });
    expect(repeated.status).toBe(200);
    expect(repeated.body.data.appointmentId).toBe(confirmed.body.data.appointmentId);
    expect(await prisma.appointment.count()).toBe(0);
    const offer = await prisma.bookingOffer.findUnique({ where: { id: offerId } });
    expect(offer?.sandboxReceiptId).toBe(confirmed.body.data.appointmentId);
  });

  it('E11 rejects an expired offer', async () => {
    const { agentId, slotId } = await createAgentWithSlot('owner-expired-offer');
    const sessionId = await createSession('owner-expired-offer', agentId);
    const proposed = await turn('owner-expired-offer', sessionId, `propose ${slotId} Asha`);
    const offerId = proposed.body.data.offer.id as string;

    const past = new Date(Date.now() - 10_000);
    await prisma.bookingOffer.update({
      where: { id: offerId },
      data: { createdAt: past, expiresAt: new Date(Date.now() - 5_000) },
    });
    const confirmed = await request(app)
      .post(`/api/v1/sessions/${sessionId}/offers/${offerId}/confirm`)
      .set(asOwner('owner-expired-offer'))
      .send({ confirmed: true, customerEmail: 'asha@example.com' });
    expect(confirmed.status).toBe(409);
    expect(confirmed.body.error.code).toBe('OFFER_EXPIRED');
    expect(await prisma.appointment.count()).toBe(0);
  });

  it('E12 declines an offer without booking', async () => {
    const { agentId, slotId } = await createAgentWithSlot('owner-decline');
    const sessionId = await createSession('owner-decline', agentId);
    const proposed = await turn('owner-decline', sessionId, `propose ${slotId} Asha`);
    const offerId = proposed.body.data.offer.id as string;

    const declined = await request(app)
      .post(`/api/v1/sessions/${sessionId}/offers/${offerId}/decline`)
      .set(asOwner('owner-decline'))
      .send({});
    expect(declined.status).toBe(204);
    const confirmed = await request(app)
      .post(`/api/v1/sessions/${sessionId}/offers/${offerId}/confirm`)
      .set(asOwner('owner-decline'))
      .send({ confirmed: true, customerEmail: 'ben@example.com' });
    expect(confirmed.status).toBe(409);
    expect(await prisma.appointment.count()).toBe(0);
  });

  it('E08/E09 books a public offer once and returns the same receipt on retry', async () => {
    const { agentId, slotId } = await createAgentWithSlot('owner-public');
    const { sessionId, token: publicToken } = await createPublicSession(agentId);
    const proposed = await publicTurn(publicToken, sessionId, `propose ${slotId} Asha`);
    expect(proposed.status).toBe(200);
    expect(proposed.body.data.offer.sandbox).toBe(false);
    const offerId = proposed.body.data.offer.id as string;

    const first = await request(app)
      .post(`/api/v1/sessions/${sessionId}/offers/${offerId}/confirm`)
      .set('authorization', `Bearer ${publicToken}`)
      .send({ confirmed: true, customerEmail: 'asha@example.com' });
    expect(first.status).toBe(200);
    expect(first.body.data.sandbox).toBe(false);
    expect(first.body.data.manageToken).toEqual(expect.any(String));
    const second = await request(app)
      .post(`/api/v1/sessions/${sessionId}/offers/${offerId}/confirm`)
      .set('authorization', `Bearer ${publicToken}`)
      .send({ confirmed: true, customerEmail: 'asha@example.com' });
    expect(second.status).toBe(200);
    expect(second.body.data.appointmentId).toBe(first.body.data.appointmentId);
    expect(await prisma.appointment.count()).toBe(1);

    const alternateStartsAt = new Date(new Date(startsAt).getTime() + 60 * 60_000);
    const alternateSlot = await prisma.slot.create({
      data: {
        agentId,
        startsAt: alternateStartsAt,
        endsAt: new Date(alternateStartsAt.getTime() + 30 * 60_000),
      },
    });
    const available = await request(app)
      .post(`/api/v1/public/appointments/${first.body.data.appointmentId}/slots`)
      .send({ token: first.body.data.manageToken });
    expect(available.status).toBe(200);
    expect(available.body.data.map((slot: { id: string }) => slot.id)).toContain(alternateSlot.id);

    const rescheduled = await request(app)
      .post(`/api/v1/public/appointments/${first.body.data.appointmentId}/reschedule`)
      .send({ token: first.body.data.manageToken, slotId: alternateSlot.id });
    expect(rescheduled.status).toBe(200);
    expect(rescheduled.body.data.slotId).toBe(alternateSlot.id);
    expect(rescheduled.body.data.status).toBe('CONFIRMED');
    expect(rescheduled.body.data.history.map((event: { type: string }) => event.type)).toEqual([
      'CONFIRMED',
      'RESCHEDULED',
    ]);

    const cancelled = await request(app)
      .post(`/api/v1/public/appointments/${first.body.data.appointmentId}/cancel`)
      .send({ token: first.body.data.manageToken });
    expect(cancelled.status).toBe(200);
    expect(cancelled.body.data.status).toBe('CANCELLED');
    expect(cancelled.body.data.history.map((event: { type: string }) => event.type)).toEqual([
      'CONFIRMED',
      'RESCHEDULED',
      'CANCELLED',
    ]);

    const repeatedCancel = await request(app)
      .post(`/api/v1/public/appointments/${first.body.data.appointmentId}/cancel`)
      .send({ token: first.body.data.manageToken });
    expect(repeatedCancel.status).toBe(200);
    expect(repeatedCancel.body.data.status).toBe('CANCELLED');
  });

  it('rejects a forged public cancellation token', async () => {
    const response = await request(app)
      .post(`/api/v1/public/appointments/${randomUUID()}/cancel`)
      .send({ token: 'forged-token-that-is-long-enough-to-parse' });
    expect(response.status).toBe(404);
  });

  it('rejects a forged public reschedule token', async () => {
    const response = await request(app)
      .post(`/api/v1/public/appointments/${randomUUID()}/reschedule`)
      .send({ token: 'forged-token-that-is-long-enough-to-parse', slotId: randomUUID() });
    expect(response.status).toBe(404);
  });

  it('E10 allows only one of two racing public confirmations', async () => {
    const { agentId, slotId } = await createAgentWithSlot('owner-race-book');
    const publicA = await createPublicSession(agentId);
    const publicB = await createPublicSession(agentId);

    const offerA = (await publicTurn(publicA.token, publicA.sessionId, `propose ${slotId} Asha`))
      .body.data.offer.id as string;
    const offerB = (await publicTurn(publicB.token, publicB.sessionId, `propose ${slotId} Ben`))
      .body.data.offer.id as string;

    const confirmA = request(app)
      .post(`/api/v1/sessions/${publicA.sessionId}/offers/${offerA}/confirm`)
      .set('authorization', `Bearer ${publicA.token}`)
      .send({ confirmed: true, customerPhone: '+1 555 555 0100' });
    const confirmB = request(app)
      .post(`/api/v1/sessions/${publicB.sessionId}/offers/${offerB}/confirm`)
      .set('authorization', `Bearer ${publicB.token}`)
      .send({ confirmed: true, customerEmail: 'ben@example.com' });
    const statuses = (await Promise.all([confirmA, confirmB])).map((response) => response.status);
    expect(statuses.sort()).toEqual([200, 409]);
    expect(await prisma.appointment.count()).toBe(1);
  });

  it('E14 does not execute unknown tools or leak instructions', async () => {
    const { agentId } = await createAgentWithSlot('owner-injection');
    const sessionId = await createSession('owner-injection', agentId);

    const response = await turn('owner-injection', sessionId, 'sql');
    expect(response.status).toBe(200);
    expect(response.body.data.reply).toMatch(/unknown/i);
    expect(response.body.data.reply).not.toMatch(/SELECT|password|secret/i);
    const executions = await prisma.toolExecution.findMany({ where: { toolName: 'get_weather' } });
    expect(executions).toHaveLength(1);
    expect(executions[0]?.status).toBe('FAILED');
  });

  it('E15 denies a slot that belongs to another agent', async () => {
    const { agentId } = await createAgentWithSlot('owner-foreign');
    const other = await createAgentWithSlot('owner-foreign-other', 'Other desk');
    const sessionId = await createSession('owner-foreign', agentId);

    const response = await turn('owner-foreign', sessionId, `propose ${other.slotId} Asha`);
    expect(response.status).toBe(200);
    expect(response.body.data.reply).toMatch(/SLOT_UNAVAILABLE/);
    expect(response.body.data.offer).toBeNull();
    expect(await prisma.bookingOffer.count()).toBe(0);
  });

  it('E16 returns a safe tool error for invalid tool JSON', async () => {
    const { agentId } = await createAgentWithSlot('owner-bad-json');
    const sessionId = await createSession('owner-bad-json', agentId);

    const response = await turn('owner-bad-json', sessionId, 'badjson');
    expect(response.status).toBe(200);
    expect(response.body.data.reply).toMatch(/INVALID_ARGUMENTS/);
  });

  it('E17 bounds a looping model and records at most three tool calls', async () => {
    const { agentId } = await createAgentWithSlot('owner-loop');
    const sessionId = await createSession('owner-loop', agentId);

    const response = await turn('owner-loop', sessionId, 'loop');
    expect(response.status).toBe(502);
    expect(response.body.error.code).toBe('PROVIDER_ERROR');
    const executions = await prisma.toolExecution.count();
    expect(executions).toBeLessThanOrEqual(3);
  });

  it('supports slot lifecycle, availability marking and appointment cancel/delete', async () => {
    const { agentId, slotId } = await createAgentWithSlot('owner-lifecycle');

    const duplicate = await request(app)
      .post(`/api/v1/agents/${agentId}/slots`)
      .set(asOwner('owner-lifecycle'))
      .send({ startsAt });
    expect(duplicate.status).toBe(409);

    const misaligned = await request(app)
      .post(`/api/v1/agents/${agentId}/slots`)
      .set(asOwner('owner-lifecycle'))
      .send({ startsAt: new Date(Date.parse(startsAt) + 60_000).toISOString() });
    expect(misaligned.status).toBe(400);

    const past = await request(app)
      .post(`/api/v1/agents/${agentId}/slots`)
      .set(asOwner('owner-lifecycle'))
      .send({ startsAt: new Date(Date.now() - 3_600_000).toISOString() });
    expect(past.status).toBe(400);

    const listed = await request(app)
      .get(`/api/v1/agents/${agentId}/slots`)
      .set(asOwner('owner-lifecycle'));
    expect(listed.status).toBe(200);
    expect(listed.body.data.some((slot: { id: string }) => slot.id === slotId)).toBe(true);

    const { sessionId, token: publicToken } = await createPublicSession(agentId);
    const offerId = (await publicTurn(publicToken, sessionId, `propose ${slotId} Asha`)).body.data
      .offer.id as string;
    const referenced = await request(app)
      .delete(`/api/v1/agents/${agentId}/slots/${slotId}`)
      .set(asOwner('owner-lifecycle'));
    expect(referenced.status).toBe(409);

    const confirmed = await request(app)
      .post(`/api/v1/sessions/${sessionId}/offers/${offerId}/confirm`)
      .set('authorization', `Bearer ${publicToken}`)
      .send({ confirmed: true, customerPhone: '+1 555 555 0100' });
    expect(confirmed.status).toBe(200);
    const appointmentId = confirmed.body.data.appointmentId as string;

    const booked = await request(app)
      .get(`/api/v1/agents/${agentId}/slots`)
      .set(asOwner('owner-lifecycle'));
    const bookedSlot = booked.body.data.find((slot: { id: string }) => slot.id === slotId);
    expect(bookedSlot.booked).toBe(true);

    const deleteConfirmed = await request(app)
      .delete(`/api/v1/agents/${agentId}/appointments/${appointmentId}`)
      .set(asOwner('owner-lifecycle'));
    expect(deleteConfirmed.status).toBe(409);

    const appointments = await request(app)
      .get(`/api/v1/agents/${agentId}/appointments`)
      .set(asOwner('owner-lifecycle'));
    expect(appointments.status).toBe(200);
    expect(appointments.body.data).toHaveLength(1);

    const cancelled = await request(app)
      .post(`/api/v1/agents/${agentId}/appointments/${appointmentId}/cancel`)
      .set(asOwner('owner-lifecycle'));
    expect(cancelled.status).toBe(200);
    expect(cancelled.body.data.status).toBe('CANCELLED');

    const freeAgain = await request(app)
      .get(`/api/v1/agents/${agentId}/slots`)
      .set(asOwner('owner-lifecycle'));
    const freedSlot = freeAgain.body.data.find((slot: { id: string }) => slot.id === slotId);
    expect(freedSlot.booked).toBe(false);

    const removed = await request(app)
      .delete(`/api/v1/agents/${agentId}/appointments/${appointmentId}`)
      .set(asOwner('owner-lifecycle'));
    expect(removed.status).toBe(204);
  });
});
