import type { Request, RequestHandler } from 'express';

import { HttpError, unauthenticated } from '../../errors.js';
import type { PublicService } from './public-service.js';

const UUID_IN_PATH = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function createPublicSessionAuth(options: {
  public: PublicService;
  publicEnabled: boolean;
}): RequestHandler {
  return async (req, _res, next) => {
    const header = req.header('authorization') ?? '';
    if (!header.toLowerCase().startsWith('bearer ')) {
      next();
      return;
    }
    const token = header.slice(7).trim();
    if (token.includes('.')) {
      // Clerk JWTs are handled by the owner router.
      next();
      return;
    }
    if (!options.publicEnabled) {
      throw new HttpError(403, 'PUBLIC_DISABLED', 'Public access is disabled');
    }
    const rawSessionId = req.params?.sessionId;
    const sessionId = typeof rawSessionId === 'string' ? rawSessionId : '';
    if (!sessionId || !UUID_IN_PATH.test(sessionId)) {
      next();
      return;
    }
    try {
      const session = await options.public.findTokenSession(sessionId, token);
      if (!session) {
        next();
        return;
      }
      if (
        session.status !== 'ACTIVE' ||
        session.expiresAt.getTime() <= Date.now() ||
        !session.agentPublicSlug ||
        session.agentArchivedAt
      ) {
        throw new HttpError(410, 'SESSION_EXPIRED', 'This session has ended');
      }
      req.publicSession = {
        ...session,
        ip: options.public.clientIp(req as Request),
      };
      next();
    } catch (error) {
      next(error);
    }
  };
}

export function requirePublicSession(req: Request) {
  if (!req.publicSession) {
    throw unauthenticated('Session token is required');
  }
  return req.publicSession;
}

export function publicDisabledError(): HttpError {
  return new HttpError(403, 'PUBLIC_DISABLED', 'Public access is disabled');
}
