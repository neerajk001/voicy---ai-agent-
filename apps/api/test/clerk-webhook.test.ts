import express from 'express';
import type { WebhookEvent } from '@clerk/express/webhooks';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';

import type { UserRepository } from '../src/adapters/repositories/users.js';
import { mapErrorToHttp } from '../src/http-errors.js';
import { createClerkWebhookRouter } from '../src/modules/identity/clerk-webhook-router.js';

function buildApp(options: {
  verify: (request: express.Request, secret: string) => Promise<WebhookEvent>;
}) {
  const users: Pick<UserRepository, 'deleteByClerkId'> = {
    deleteByClerkId: vi.fn(async () => undefined),
  };
  const app = express();
  app.use(
    '/api/webhooks/clerk',
    createClerkWebhookRouter({
      users: users as UserRepository,
      signingSecret: 'whsec_test',
      verify: options.verify,
    }),
  );
  app.use(
    (error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
      const mapped = mapErrorToHttp(error);
      res.status(mapped.status).json({ error: mapped });
    },
  );
  return { app, users };
}

function event(type: string, data: Record<string, unknown>): WebhookEvent {
  return { type, data } as unknown as WebhookEvent;
}

describe('Clerk account deletion webhook', () => {
  it('verifies the raw webhook request and deletes local data idempotently', async () => {
    const verify = vi.fn(async (req: express.Request, secret: string) => {
      expect(Buffer.isBuffer(req.body)).toBe(true);
      expect(secret).toBe('whsec_test');
      return event('user.deleted', { id: 'user_deleted_123' });
    });
    const { app, users } = buildApp({ verify });

    const requestDelete = () =>
      request(app)
        .post('/api/webhooks/clerk')
        .set('content-type', 'application/json')
        .send('{"type":"user.deleted"}');

    const response = await requestDelete();
    const replay = await requestDelete();

    expect(response.status).toBe(200);
    expect(replay.status).toBe(200);
    expect(response.body).toEqual({ data: { received: true } });
    expect(users.deleteByClerkId).toHaveBeenNthCalledWith(1, 'user_deleted_123');
    expect(users.deleteByClerkId).toHaveBeenNthCalledWith(2, 'user_deleted_123');
    expect(verify).toHaveBeenCalledTimes(2);
  });

  it('returns a generic client error when signature verification fails', async () => {
    const verify = vi.fn(async () => {
      throw new Error('signature detail must not be returned');
    });
    const { app, users } = buildApp({ verify });

    const response = await request(app)
      .post('/api/webhooks/clerk')
      .set('content-type', 'application/json')
      .send('{"type":"user.deleted"}');

    expect(response.status).toBe(400);
    expect(response.body.error.message).toBe('Invalid Clerk webhook signature');
    expect(JSON.stringify(response.body)).not.toContain('signature detail');
    expect(users.deleteByClerkId).not.toHaveBeenCalled();
  });

  it('acknowledges unrelated verified events without mutating owner data', async () => {
    const { app, users } = buildApp({
      verify: async () => event('user.updated', { id: 'user_1' }),
    });

    const response = await request(app)
      .post('/api/webhooks/clerk')
      .set('content-type', 'application/json')
      .send('{"type":"user.updated"}');

    expect(response.status).toBe(200);
    expect(users.deleteByClerkId).not.toHaveBeenCalled();
  });
});
