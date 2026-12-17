import { randomUUID } from 'node:crypto';

import express, {
  type Express,
  type NextFunction,
  type Request,
  type RequestHandler,
  type Response,
  type Router,
} from 'express';
import type { Logger } from 'pino';

import { healthResponseSchema, type ApiError } from '@voice/contracts';

import { mapErrorToHttp } from './http-errors.js';
import { HttpError } from './errors.js';

export type ReadinessCheck = () => Promise<boolean>;

export interface CreateAppOptions {
  readiness: ReadinessCheck;
  logger: Logger;
  apiRouter?: Router | null;
  publicRouter?: Router | null;
  clerkWebhookRouter?: Router | null;
  clerkMiddleware?: RequestHandler | null;
  trustProxy?: boolean | number | string;
  appOrigin?: string;
}

const REQUEST_ID_HEADER = 'x-request-id';
const SAFE_REQUEST_ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;

export function createApp({
  readiness,
  logger,
  apiRouter,
  publicRouter,
  clerkWebhookRouter,
  clerkMiddleware,
  trustProxy,
  appOrigin,
}: CreateAppOptions): Express {
  const app = express();
  app.disable('x-powered-by');

  if (trustProxy !== undefined && trustProxy !== false) {
    app.set('trust proxy', trustProxy);
  }

  app.use((req, res, next) => {
    const incoming = req.header(REQUEST_ID_HEADER)?.trim();
    const requestId = incoming && SAFE_REQUEST_ID.test(incoming) ? incoming : randomUUID();
    res.locals.requestId = requestId;
    res.setHeader(REQUEST_ID_HEADER, requestId);

    if (isStateChanging(req.method) && req.path !== '/api/webhooks/clerk') {
      const origin = req.header('origin');
      if (origin && appOrigin && !sameOrigin(origin, appOrigin)) {
        next(new HttpError(403, 'CSRF_ORIGIN', 'Request origin is not allowed'));
        return;
      }
    }

    const startedAt = process.hrtime.bigint();
    res.on('finish', () => {
      logger.info(
        {
          requestId,
          method: req.method,
          path: req.path,
          status: res.statusCode,
          durationMs: Number(process.hrtime.bigint() - startedAt) / 1_000_000,
        },
        'request completed',
      );
    });
    next();
  });

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'none'; base-uri 'none'; frame-ancestors 'none'",
    );
    res.setHeader('Permissions-Policy', 'microphone=(self)');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    next();
  });

  if (clerkWebhookRouter) {
    app.use('/api/webhooks/clerk', clerkWebhookRouter);
  }

  app.use(express.json({ limit: '64kb' }));

  if (clerkMiddleware) {
    app.use(clerkMiddleware);
  }

  if (publicRouter) {
    app.use('/api/v1', publicRouter);
  }

  if (apiRouter) {
    app.use('/api/v1', apiRouter);
  }

  app.get('/healthz', (_req, res) => {
    res.status(200).json(healthResponseSchema.parse({ status: 'ok' }));
  });

  app.get('/readyz', async (_req, res) => {
    let ready = false;
    try {
      ready = await readiness();
    } catch (error) {
      logger.warn(
        { errorType: error instanceof Error ? error.name : 'unknown' },
        'readiness failed',
      );
    }
    if (!ready) {
      res.status(503).json({ status: 'unavailable' });
      return;
    }
    res.status(200).json(healthResponseSchema.parse({ status: 'ok' }));
  });

  app.use((_req: Request, res: Response) => {
    const body: ApiError = {
      error: {
        code: 'NOT_FOUND',
        message: 'Route not found',
        requestId: requestIdOf(res),
      },
    };
    res.status(404).json(body);
  });

  app.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const mapped = mapErrorToHttp(error);
    logger.error(
      {
        errorType: error instanceof Error ? error.name : 'unknown',
        code: mapped.code,
        status: mapped.status,
      },
      'request failed',
    );
    const body: ApiError = {
      error: {
        code: mapped.code,
        message: mapped.message,
        requestId: requestIdOf(res),
      },
    };
    res.status(mapped.status).json(body);
  });

  return app;
}

function requestIdOf(res: Response): string {
  const requestId: unknown = res.locals.requestId;
  return typeof requestId === 'string' ? requestId : 'unknown';
}

function isStateChanging(method: string): boolean {
  return method === 'POST' || method === 'PUT' || method === 'PATCH' || method === 'DELETE';
}

function sameOrigin(origin: string, expected: string): boolean {
  try {
    return new URL(origin).origin === new URL(expected).origin;
  } catch {
    return false;
  }
}
