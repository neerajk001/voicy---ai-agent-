import express from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';

import { mapErrorToHttp } from '../src/http-errors.js';
import { createOwnerAuth } from '../src/middleware/auth.js';
import type { UserRepository } from '../src/adapters/repositories/users.js';

function buildAuthApp(options: { mode: 'clerk' | 'test'; clerkConfigured: boolean }) {
  const users: UserRepository = {
    async upsertByClerkId(clerkId) {
      return { id: `user-${clerkId}`, clerkId };
    },
    async exportOwnerData() {
      return null;
    },
    async deleteOwner() {
      return true;
    },
    async deleteByClerkId() {},
  };
  const app = express();
  app.use(createOwnerAuth({ ...options, users }));
  app.get('/me', (req, res) => {
    res.json({ data: req.owner });
  });
  app.use(
    (error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
      const mapped = mapErrorToHttp(error);
      res.status(mapped.status).json({ error: mapped });
    },
  );
  return app;
}

describe('owner auth middleware', () => {
  it('rejects a missing or malformed test identity', async () => {
    const app = buildAuthApp({ mode: 'test', clerkConfigured: false });

    const missing = await request(app).get('/me');
    expect(missing.status).toBe(401);
    expect(missing.body.error.code).toBe('UNAUTHENTICATED');

    const malformed = await request(app).get('/me').set('x-test-user-id', 'bad id!');
    expect(malformed.status).toBe(401);
  });

  it('attaches the database user for a valid test identity', async () => {
    const app = buildAuthApp({ mode: 'test', clerkConfigured: false });

    const response = await request(app).get('/me').set('x-test-user-id', 'owner_a');
    expect(response.status).toBe(200);
    expect(response.body.data).toEqual({ userId: 'user-owner_a', clerkId: 'owner_a' });
  });

  it('fails closed when Clerk mode has no keys', async () => {
    const app = buildAuthApp({ mode: 'clerk', clerkConfigured: false });

    const response = await request(app).get('/me').set('authorization', 'Bearer anything');
    expect(response.status).toBe(503);
    expect(response.body.error.code).toBe('SERVICE_UNAVAILABLE');
  });
});
