import { Router, type RequestHandler } from 'express';
import multer from 'multer';
import { z, type ZodType } from 'zod';

import {
  confirmOfferRequestSchema,
  declineOfferRequestSchema,
  publicAppointmentParamsSchema,
  publicAppointmentRescheduleRequestSchema,
  publicAppointmentSlotsRequestSchema,
  publicSessionParamsSchema,
  publicSessionStartSchema,
  publicSlugParamsSchema,
  submitTextTurnRequestSchema,
  uuidSchema,
} from '@voice/contracts';

import { invalidInput } from '../../errors.js';
import { assertAudioWithinLimits } from '../sessions/media.js';
import { createRequestAbortSignal } from '../sessions/request-cancellation.js';
import { createPublicSessionAuth, requirePublicSession } from './public-auth.js';
import type { PublicService } from './public-service.js';

export interface PublicRouterOptions {
  public: PublicService;
  publicEnabled: boolean;
  maxAudioBytes: number;
  maxAudioSeconds: number;
}

const clientTurnIdBodySchema = z.object({ clientTurnId: uuidSchema }).strict();
const offerParamsSchema = z.object({ sessionId: uuidSchema, offerId: uuidSchema });
const cancelAppointmentRequestSchema = z.object({ token: z.string().min(32).max(512) }).strict();

export function createPublicRouter(options: PublicRouterOptions): Router {
  const router = Router();
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: options.maxAudioBytes, files: 1, fields: 4, fieldSize: 16_384 },
  });
  const auth = createPublicSessionAuth({
    public: options.public,
    publicEnabled: options.publicEnabled,
  });
  const gate: RequestHandler = (req, _res, next) => {
    if (!req.publicSession) {
      next('route');
      return;
    }
    next();
  };

  router.get('/public/agents/:slug', async (req, res) => {
    const { slug } = parseInput(publicSlugParamsSchema, req.params);
    const display = await options.public.getDisplay(slug);
    res.status(200).json({ data: display });
  });

  router.post('/public/agents/:slug/sessions', async (req, res) => {
    const { slug } = parseInput(publicSlugParamsSchema, req.params);
    parseInput(publicSessionStartSchema, req.body);
    const session = await options.public.startSession(slug, options.public.clientIp(req));
    res.setHeader('Cache-Control', 'no-store');
    res.status(201).json({ data: session });
  });

  router.post('/public/appointments/:appointmentId/cancel', async (req, res) => {
    const { appointmentId } = parseInput(publicAppointmentParamsSchema, req.params);
    const { token } = parseInput(cancelAppointmentRequestSchema, req.body);
    const appointment = await options.public.cancelAppointment(
      appointmentId,
      token,
      options.public.clientIp(req),
    );
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).json({ data: appointment });
  });

  router.post('/public/appointments/:appointmentId/slots', async (req, res) => {
    const { appointmentId } = parseInput(publicAppointmentParamsSchema, req.params);
    const input = parseInput(publicAppointmentSlotsRequestSchema, req.body);
    const fromDate = input.from ?? utcDateString(new Date());
    const toDate = input.to ?? addUtcDays(fromDate, 7);
    const from = new Date(`${fromDate}T00:00:00.000Z`);
    const to = new Date(`${addUtcDays(toDate, 1)}T00:00:00.000Z`);
    if (to.getTime() <= from.getTime() || to.getTime() - from.getTime() > 90 * 86_400_000) {
      throw invalidInput('Reschedule range must be between 1 and 90 days');
    }
    const slots = await options.public.appointmentSlots(
      appointmentId,
      input.token,
      from,
      to,
      options.public.clientIp(req),
    );
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).json({ data: slots });
  });

  router.post('/public/appointments/:appointmentId/reschedule', async (req, res) => {
    const { appointmentId } = parseInput(publicAppointmentParamsSchema, req.params);
    const input = parseInput(publicAppointmentRescheduleRequestSchema, req.body);
    const appointment = await options.public.rescheduleAppointment(
      appointmentId,
      input.token,
      input.slotId,
      options.public.clientIp(req),
    );
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).json({ data: appointment });
  });

  router.post(
    '/sessions/:sessionId/turns',
    auth,
    gate,
    upload.single('audio'),
    async (req, res) => {
      const session = requirePublicSession(req);
      const { sessionId } = parseInput(publicSessionParamsSchema, req.params);

      if (session.id !== sessionId) {
        throw invalidInput();
      }
      const cancellation = createRequestAbortSignal(req, res);

      try {
        let result;
        if (req.file) {
          await assertAudioWithinLimits(
            req.file.buffer,
            req.file.mimetype,
            options.maxAudioSeconds,
          );
          const { clientTurnId } = parseInput(clientTurnIdBodySchema, req.body);
          result = await options.public.submitTurn(
            session,
            session.ip,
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
          result = await options.public.submitTurn(
            session,
            session.ip,
            input.clientTurnId,
            { kind: 'text', text: input.text },
            cancellation.signal,
          );
        }

        res.status(200).json({ data: result });
      } finally {
        cancellation.dispose();
      }
    },
  );

  router.post('/sessions/:sessionId/offers/:offerId/confirm', auth, gate, async (req, res) => {
    const session = requirePublicSession(req);
    const { offerId } = parseInput(offerParamsSchema, req.params);
    const input = parseInput(confirmOfferRequestSchema, req.body);
    const receipt = await options.public.confirmOffer(session, offerId, input);
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).json({ data: receipt });
  });

  router.post('/sessions/:sessionId/offers/:offerId/decline', auth, gate, async (req, res) => {
    const session = requirePublicSession(req);
    const { offerId } = parseInput(offerParamsSchema, req.params);
    parseInput(declineOfferRequestSchema, req.body ?? {});
    await options.public.declineOffer(session, offerId);
    res.status(204).send();
  });

  router.post('/sessions/:sessionId/end', auth, gate, async (req, res) => {
    const session = requirePublicSession(req);
    await options.public.endSession(session);
    res.status(204).send();
  });

  return router;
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

function addUtcDays(value: string, days: number): string {
  const date = new Date(`${value}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return utcDateString(date);
}
