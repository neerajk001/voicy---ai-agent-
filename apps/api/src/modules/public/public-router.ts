import { Router, type RequestHandler } from 'express';
import multer from 'multer';
import { z, type ZodType } from 'zod';

import {
  confirmOfferRequestSchema,
  declineOfferRequestSchema,
  publicSessionParamsSchema,
  publicSessionStartSchema,
  publicSlugParamsSchema,
  submitTextTurnRequestSchema,
  uuidSchema,
} from '@voice/contracts';

import { invalidInput } from '../../errors.js';
import { assertAudioWithinLimits } from '../sessions/media.js';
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
    res.status(201).json({ data: session });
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

      let result;
      if (req.file) {
        await assertAudioWithinLimits(req.file.buffer, req.file.mimetype, options.maxAudioSeconds);
        const { clientTurnId } = parseInput(clientTurnIdBodySchema, req.body);
        result = await options.public.submitTurn(session, session.ip, clientTurnId, {
          kind: 'audio',
          bytes: req.file.buffer,
          mime: req.file.mimetype,
        });
      } else {
        const input = parseInput(submitTextTurnRequestSchema, req.body);
        result = await options.public.submitTurn(session, session.ip, input.clientTurnId, {
          kind: 'text',
          text: input.text,
        });
      }

      res.status(200).json({ data: result });
    },
  );

  router.post('/sessions/:sessionId/offers/:offerId/confirm', auth, gate, async (req, res) => {
    const session = requirePublicSession(req);
    const { offerId } = parseInput(offerParamsSchema, req.params);
    parseInput(confirmOfferRequestSchema, req.body);
    const receipt = await options.public.confirmOffer(session, offerId);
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
