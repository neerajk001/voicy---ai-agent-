import { Router, type Request, type RequestHandler } from 'express';
import multer from 'multer';
import { z, type ZodType } from 'zod';

import {
  analyticsQuerySchema,
  appointmentListQuerySchema,
  confirmOfferRequestSchema,
  createAgentRequestSchema,
  createPrivateSessionRequestSchema,
  createSlotRequestSchema,
  declineOfferRequestSchema,
  listAgentsQuerySchema,
  sessionListQuerySchema,
  slotListQuerySchema,
  submitTextTurnRequestSchema,
  updateAgentRequestSchema,
  uuidSchema,
} from '@voice/contracts';

import { invalidInput, unauthenticated } from '../errors.js';
import type { OwnerContext } from '../types/express.js';
import type { AgentsService } from './agents/agents-service.js';
import type { AnalyticsService } from './analytics/analytics-service.js';
import type { BookingsService } from './bookings/bookings-service.js';
import type { PublishService } from './publish/publish-service.js';
import { assertAudioWithinLimits } from './sessions/media.js';
import type { SessionsService } from './sessions/sessions-service.js';

export interface OwnerRouterOptions {
  auth: RequestHandler;
  agents: AgentsService;
  sessions: SessionsService;
  bookings: BookingsService;
  publish: PublishService;
  analytics: AnalyticsService;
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

  router.delete('/agents/:agentId/slots/:slotId', async (req, res) => {
    const { agentId, slotId } = parseInput(slotParamsSchema, req.params);
    await bookings.deleteSlot(requireOwner(req).userId, agentId, slotId);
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
    parseInput(confirmOfferRequestSchema, req.body);
    const receipt = await bookings.confirmOffer(requireOwner(req).userId, sessionId, offerId);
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

    let result;
    if (req.file) {
      await assertAudioWithinLimits(req.file.buffer, req.file.mimetype, maxAudioSeconds);
      const { clientTurnId } = parseInput(clientTurnIdBodySchema, req.body);
      result = await sessions.submitTurn(owner.userId, sessionId, clientTurnId, {
        kind: 'audio',
        bytes: req.file.buffer,
        mime: req.file.mimetype,
      });
    } else {
      const input = parseInput(submitTextTurnRequestSchema, req.body);
      result = await sessions.submitTurn(owner.userId, sessionId, input.clientTurnId, {
        kind: 'text',
        text: input.text,
      });
    }

    res.status(200).json({ data: result });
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
