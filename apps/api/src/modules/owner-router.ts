import { Router, type Request, type RequestHandler } from 'express';
import multer from 'multer';
import { z, type ZodType } from 'zod';

import {
  analyticsQuerySchema,
  appointmentListQuerySchema,
  availabilityExceptionParamsSchema,
  createAvailabilityExceptionRequestSchema,
  bulkCreateSlotsRequestSchema,
  bulkDeleteSlotsRequestSchema,
  confirmOfferRequestSchema,
  createAgentRequestSchema,
  createPrivateSessionRequestSchema,
  createSlotRequestSchema,
  declineOfferRequestSchema,
  listAgentsQuerySchema,
  ownerExportQuerySchema,
  sessionListQuerySchema,
  slotListQuerySchema,
  submitTextTurnRequestSchema,
  updateAgentRequestSchema,
  uuidSchema,
  type AnalyticsMetrics,
} from '@voice/contracts';

import { invalidInput, unauthenticated } from '../errors.js';
import type { OwnerContext } from '../types/express.js';
import type { AgentsService } from './agents/agents-service.js';
import type { AvailabilityService } from './availability/availability-service.js';
import type { AnalyticsService } from './analytics/analytics-service.js';
import type { BookingsService } from './bookings/bookings-service.js';
import type { PublishService } from './publish/publish-service.js';
import { assertAudioWithinLimits } from './sessions/media.js';
import { createRequestAbortSignal } from './sessions/request-cancellation.js';
import { csvValue } from './csv.js';
import type { SessionsService } from './sessions/sessions-service.js';
import type { UserRepository } from '../adapters/repositories/users.js';
import type { UsageRepository } from '../adapters/repositories/usage.js';

export interface OwnerRouterOptions {
  auth: RequestHandler;
  agents: AgentsService;
  availability: AvailabilityService;
  sessions: SessionsService;
  bookings: BookingsService;
  publish: PublishService;
  analytics: AnalyticsService;
  users: UserRepository;
  usage: UsageRepository;
  maxAudioBytes: number;
  maxAudioSeconds: number;
}

const agentParamsSchema = z.object({ agentId: uuidSchema });
const sessionParamsSchema = z.object({ sessionId: uuidSchema });
const slotParamsSchema = z.object({ agentId: uuidSchema, slotId: uuidSchema });
const appointmentParamsSchema = z.object({ agentId: uuidSchema, appointmentId: uuidSchema });
const offerParamsSchema = z.object({ sessionId: uuidSchema, offerId: uuidSchema });
const clientTurnIdBodySchema = z.object({ clientTurnId: uuidSchema }).strict();

export function createOwnerRouter({
  auth,
  agents,
  sessions,
  bookings,
  publish,
  analytics,
  availability,
  users,
  usage,
  maxAudioBytes,
  maxAudioSeconds,
}: OwnerRouterOptions): Router {
  const router = Router();
  router.use(auth);

  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: maxAudioBytes, files: 1, fields: 4, fieldSize: 16_384 },
  });

  router.get('/me', (req, res) => {
    res.status(200).json({ data: { id: requireOwner(req).userId } });
  });

  router.get('/me/usage', async (req, res) => {
    const query = parseInput(analyticsQuerySchema, req.query);
    const toDate = query.to ?? utcDateString(new Date());
    const fromDate = query.from ?? utcDateString(new Date(Date.now() - 30 * 86_400_000));
    const from = new Date(`${fromDate}T00:00:00.000Z`);
    const to = new Date(`${addUtcDay(toDate)}T00:00:00.000Z`);
    if (to.getTime() <= from.getTime() || to.getTime() - from.getTime() > 90 * 86_400_000) {
      throw invalidInput('Usage range must be between 1 and 90 days');
    }
    const summary = await usage.ownerSummary(requireOwner(req).userId, from, to);
    res.status(200).json({ data: summary });
  });

  router.get('/me/export', async (req, res) => {
    const { format } = parseInput(ownerExportQuerySchema, req.query);
    const data = await users.exportOwnerData(requireOwner(req).userId);
    if (!data) {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Account not found' } });
      return;
    }
    if (format === 'csv') {
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('Content-Disposition', 'attachment; filename="voicy-export.csv"');
      res.type('text/csv').status(200).send(toExportCsv(data));
      return;
    }
    res.status(200).json({ data });
  });

  router.delete('/me', async (req, res) => {
    parseInput(z.object({ confirm: z.literal('DELETE') }).strict(), req.body);
    const deleted = await users.deleteOwner(requireOwner(req).userId);
    if (!deleted) {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Account not found' } });
      return;
    }
    res.status(204).send();
  });

  router.get('/agents', async (req, res) => {
    const query = parseInput(listAgentsQuerySchema, req.query);
    const result = await agents.listAgents(requireOwner(req).userId, query);
    res.status(200).json({ data: result.items, page: { nextCursor: result.nextCursor } });
  });

  router.post('/agents', async (req, res) => {
    const input = parseInput(createAgentRequestSchema, req.body);
    const agent = await agents.createAgent(requireOwner(req).userId, input);
    res.status(201).json({ data: agent });
  });

  router.get('/agents/:agentId', async (req, res) => {
    const { agentId } = parseInput(agentParamsSchema, req.params);
    const agent = await agents.getAgent(requireOwner(req).userId, agentId);
    res.status(200).json({ data: agent });
  });

  router.patch('/agents/:agentId', async (req, res) => {
    const { agentId } = parseInput(agentParamsSchema, req.params);
    const input = parseInput(updateAgentRequestSchema, req.body);
    const agent = await agents.updateAgent(requireOwner(req).userId, agentId, input);
    res.status(200).json({ data: agent });
  });

  router.delete('/agents/:agentId', async (req, res) => {
    const { agentId } = parseInput(agentParamsSchema, req.params);
    await agents.archiveAgent(requireOwner(req).userId, agentId);
    res.status(204).send();
  });

  router.post('/agents/:agentId/publish', async (req, res) => {
    const { agentId } = parseInput(agentParamsSchema, req.params);
    const result = await publish.publish(requireOwner(req).userId, agentId);
    res.status(200).json({ data: result });
  });

  router.post('/agents/:agentId/unpublish', async (req, res) => {
    const { agentId } = parseInput(agentParamsSchema, req.params);
    await publish.unpublish(requireOwner(req).userId, agentId);
    res.status(204).send();
  });

  router.get('/agents/:agentId/analytics', async (req, res) => {
    const { agentId } = parseInput(agentParamsSchema, req.params);
    const query = parseInput(analyticsQuerySchema, req.query);
    const metrics = await analytics.get(requireOwner(req).userId, agentId, query);
    res.status(200).json({ data: metrics });
  });

  router.get('/agents/:agentId/analytics/export', async (req, res) => {
    const { agentId } = parseInput(agentParamsSchema, req.params);
    const query = parseInput(analyticsQuerySchema, req.query);
    const metrics = await analytics.get(requireOwner(req).userId, agentId, query);
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Disposition', 'attachment; filename="voicy-analytics.csv"');
    res.type('text/csv').status(200).send(toAnalyticsCsv(metrics));
  });

  router.post('/agents/:agentId/sessions', async (req, res) => {
    const { agentId } = parseInput(agentParamsSchema, req.params);
    parseInput(createPrivateSessionRequestSchema, req.body);
    const session = await agents.createPrivateSession(requireOwner(req).userId, agentId);
    res.status(201).json({ data: session });
  });

  router.get('/agents/:agentId/sessions', async (req, res) => {
    const { agentId } = parseInput(agentParamsSchema, req.params);
    const query = parseInput(sessionListQuerySchema, req.query);
    const result = await sessions.listSessions(requireOwner(req).userId, agentId, query);
    res.status(200).json({ data: result.items, page: { nextCursor: result.nextCursor } });
  });

  router.get('/agents/:agentId/slots', async (req, res) => {
    const { agentId } = parseInput(agentParamsSchema, req.params);
    const query = parseInput(slotListQuerySchema, req.query);
    const slots = await bookings.listSlots(requireOwner(req).userId, agentId, query);
    res.status(200).json({ data: slots });
  });

  router.post('/agents/:agentId/slots', async (req, res) => {
    const { agentId } = parseInput(agentParamsSchema, req.params);
    const input = parseInput(createSlotRequestSchema, req.body);
    const slot = await bookings.createSlot(requireOwner(req).userId, agentId, input);
    res.status(201).json({ data: slot });
  });

  router.post('/agents/:agentId/slots/bulk', async (req, res) => {
    const { agentId } = parseInput(agentParamsSchema, req.params);
    const input = parseInput(bulkCreateSlotsRequestSchema, req.body);
    const result = await bookings.createSlots(requireOwner(req).userId, agentId, input);
    res.status(201).json({ data: result });
  });

  router.delete('/agents/:agentId/slots/bulk', async (req, res) => {
    const { agentId } = parseInput(agentParamsSchema, req.params);
    const input = parseInput(bulkDeleteSlotsRequestSchema, req.body);
    const result = await bookings.deleteSlots(requireOwner(req).userId, agentId, input);
    res.status(200).json({ data: result });
  });

  router.delete('/agents/:agentId/slots/:slotId', async (req, res) => {
    const { agentId, slotId } = parseInput(slotParamsSchema, req.params);
    await bookings.deleteSlot(requireOwner(req).userId, agentId, slotId);
    res.status(204).send();
  });

  router.get('/agents/:agentId/availability-exceptions', async (req, res) => {
    const { agentId } = parseInput(agentParamsSchema, req.params);
    const exceptions = await availability.list(requireOwner(req).userId, agentId);
    res.status(200).json({ data: exceptions });
  });

  router.post('/agents/:agentId/availability-exceptions', async (req, res) => {
    const { agentId } = parseInput(agentParamsSchema, req.params);
    const input = parseInput(createAvailabilityExceptionRequestSchema, req.body);
    const exception = await availability.create(requireOwner(req).userId, agentId, input);
    res.status(201).json({ data: exception });
  });

  router.delete('/agents/:agentId/availability-exceptions/:exceptionId', async (req, res) => {
    const { agentId, exceptionId } = parseInput(availabilityExceptionParamsSchema, req.params);
    await availability.delete(requireOwner(req).userId, agentId, exceptionId);
    res.status(204).send();
  });

  router.get('/agents/:agentId/appointments', async (req, res) => {
    const { agentId } = parseInput(agentParamsSchema, req.params);
    const query = parseInput(appointmentListQuerySchema, req.query);
    const result = await bookings.listAppointments(requireOwner(req).userId, agentId, query);
    res.status(200).json({ data: result.items, page: { nextCursor: result.nextCursor } });
  });

  router.post('/agents/:agentId/appointments/:appointmentId/cancel', async (req, res) => {
    const { agentId, appointmentId } = parseInput(appointmentParamsSchema, req.params);
    const appointment = await bookings.cancelAppointment(
      requireOwner(req).userId,
      agentId,
      appointmentId,
    );
    res.status(200).json({ data: appointment });
  });

  router.delete('/agents/:agentId/appointments/:appointmentId', async (req, res) => {
    const { agentId, appointmentId } = parseInput(appointmentParamsSchema, req.params);
    await bookings.deleteAppointment(requireOwner(req).userId, agentId, appointmentId);
    res.status(204).send();
  });

  router.post('/sessions/:sessionId/offers/:offerId/confirm', async (req, res) => {
    const { sessionId, offerId } = parseInput(offerParamsSchema, req.params);
    const input = parseInput(confirmOfferRequestSchema, req.body);
    const receipt = await bookings.confirmOffer(
      requireOwner(req).userId,
      sessionId,
      offerId,
      input,
    );
    res.status(200).json({ data: receipt });
  });

  router.post('/sessions/:sessionId/offers/:offerId/decline', async (req, res) => {
    const { sessionId, offerId } = parseInput(offerParamsSchema, req.params);
    parseInput(declineOfferRequestSchema, req.body ?? {});
    await bookings.declineOffer(requireOwner(req).userId, sessionId, offerId);
    res.status(204).send();
  });

  router.post('/sessions/:sessionId/turns', upload.single('audio'), async (req, res) => {
    const { sessionId } = parseInput(sessionParamsSchema, req.params);
    const owner = requireOwner(req);
    const cancellation = createRequestAbortSignal(req, res);

    try {
      let result;
      if (req.file) {
        await assertAudioWithinLimits(req.file.buffer, req.file.mimetype, maxAudioSeconds);
        const { clientTurnId } = parseInput(clientTurnIdBodySchema, req.body);
        result = await sessions.submitTurn(
          owner.userId,
          sessionId,
          clientTurnId,
          {
            kind: 'audio',
            bytes: req.file.buffer,
            mime: req.file.mimetype,
          },
          cancellation.signal,
        );
      } else {
        const input = parseInput(submitTextTurnRequestSchema, req.body);
        result = await sessions.submitTurn(
          owner.userId,
          sessionId,
          input.clientTurnId,
          { kind: 'text', text: input.text },
          cancellation.signal,
        );
      }

      res.status(200).json({ data: result });
    } finally {
      cancellation.dispose();
    }
  });

  router.get('/sessions/:sessionId', async (req, res) => {
    const { sessionId } = parseInput(sessionParamsSchema, req.params);
    const detail = await sessions.getSessionDetail(requireOwner(req).userId, sessionId);
    res.status(200).json({ data: detail });
  });

  router.delete('/sessions/:sessionId', async (req, res) => {
    const { sessionId } = parseInput(sessionParamsSchema, req.params);
    await sessions.deleteSession(requireOwner(req).userId, sessionId);
    res.status(204).send();
  });

  router.post('/sessions/:sessionId/end', async (req, res) => {
    const { sessionId } = parseInput(sessionParamsSchema, req.params);
    await sessions.endSession(requireOwner(req).userId, sessionId);
    res.status(204).send();
  });

  return router;
}

function requireOwner(req: Request): OwnerContext {
  if (!req.owner) {
    throw unauthenticated();
  }
  return req.owner;
}

function parseInput<T>(schema: ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (!result.success) {
    throw invalidInput();
  }
  return result.data;
}

function utcDateString(date: Date): string {
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-${String(
    date.getUTCDate(),
  ).padStart(2, '0')}`;
}

function addUtcDay(value: string): string {
  const date = new Date(`${value}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + 1);
  return utcDateString(date);
}

const exportHeaders = [
  'recordType',
  'agentId',
  'agentName',
  'sessionId',
  'sessionMode',
  'sessionStatus',
  'turnId',
  'turnStatus',
  'inputKind',
  'startedAt',
  'finishedAt',
  'customerName',
  'customerEmail',
  'customerPhone',
  'customerTimeZone',
  'appointmentStatus',
  'appointmentCreatedAt',
  'cancelledAt',
  'startsAt',
  'endsAt',
  'transcription',
  'replyText',
  'errorCode',
];

function toExportCsv(value: unknown): string {
  const root = isRecord(value) ? value : {};
  const agents = Array.isArray(root.agents) ? root.agents : [];
  const rows: string[][] = [];

  for (const rawAgent of agents) {
    if (!isRecord(rawAgent)) continue;
    const agentId = stringValue(rawAgent.id);
    const agentName = stringValue(rawAgent.name);
    const appointments = Array.isArray(rawAgent.appointments) ? rawAgent.appointments : [];
    for (const rawAppointment of appointments) {
      if (!isRecord(rawAppointment)) continue;
      const slot = isRecord(rawAppointment.slot) ? rawAppointment.slot : {};
      rows.push(
        exportHeaders.map((header) =>
          csvValue(
            {
              recordType: 'appointment',
              agentId,
              agentName,
              customerName: rawAppointment.customerName,
              customerEmail: rawAppointment.customerEmail,
              customerPhone: rawAppointment.customerPhone,
              customerTimeZone: rawAppointment.customerTimeZone,
              appointmentStatus: rawAppointment.status,
              appointmentCreatedAt: rawAppointment.createdAt,
              cancelledAt: rawAppointment.cancelledAt,
              startsAt: slot.startsAt,
              endsAt: slot.endsAt,
            }[header],
          ),
        ),
      );
    }

    const sessions = Array.isArray(rawAgent.sessions) ? rawAgent.sessions : [];
    for (const rawSession of sessions) {
      if (!isRecord(rawSession)) continue;
      const turns = Array.isArray(rawSession.turns) ? rawSession.turns : [];
      for (const rawTurn of turns) {
        if (!isRecord(rawTurn)) continue;
        rows.push(
          exportHeaders.map((header) =>
            csvValue(
              {
                recordType: 'turn',
                agentId,
                agentName,
                sessionId: rawSession.id,
                sessionMode: rawSession.mode,
                sessionStatus: rawSession.status,
                turnId: rawTurn.id,
                turnStatus: rawTurn.status,
                inputKind: rawTurn.inputKind,
                startedAt: rawTurn.startedAt,
                finishedAt: rawTurn.finishedAt,
                transcription: rawTurn.inputText,
                replyText: rawTurn.replyText,
                errorCode: rawTurn.errorCode,
              }[header],
            ),
          ),
        );
      }
    }
  }

  return [exportHeaders, ...rows].map((row) => row.join(',')).join('\r\n') + '\r\n';
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function stringValue(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

const analyticsCsvHeaders = [
  'recordType',
  'date',
  'sessionCount',
  'turnCount',
  'successfulTurns',
  'failedTurns',
  'confirmedBookings',
  'inputTokens',
  'outputTokens',
  'estimatedCostMicros',
];

function toAnalyticsCsv(metrics: AnalyticsMetrics): string {
  const summary = [
    'summary',
    '',
    metrics.sessionCount,
    metrics.turnCount,
    metrics.successfulTurns,
    metrics.failedTurns,
    metrics.confirmedBookings,
    metrics.inputTokens,
    metrics.outputTokens,
    metrics.estimatedCostMicros,
  ];
  const daily = metrics.daily.map((point) => [
    'daily',
    point.date,
    point.sessionCount,
    point.turnCount,
    point.successfulTurns,
    point.failedTurns,
    point.confirmedBookings,
    '',
    '',
    '',
  ]);
  return (
    [analyticsCsvHeaders, summary, ...daily]
      .map((row) => row.map(csvValue).join(','))
      .join('\r\n') + '\r\n'
  );
}
