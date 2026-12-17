import { verifyWebhook, type WebhookEvent } from '@clerk/express/webhooks';
import express, { Router, type Request } from 'express';

import type { UserRepository } from '../../adapters/repositories/users.js';
import { invalidInput } from '../../errors.js';

export type ClerkWebhookVerifier = (
  request: Request,
  signingSecret: string,
) => Promise<WebhookEvent>;

export interface ClerkWebhookRouterOptions {
  users: UserRepository;
  signingSecret: string;
  verify?: ClerkWebhookVerifier;
}

export function createClerkWebhookRouter({
  users,
  signingSecret,
  verify = (request, secret) => verifyWebhook(request, { signingSecret: secret }),
}: ClerkWebhookRouterOptions): Router {
  const router = Router();

  router.post(
    '/',
    express.raw({ type: 'application/json', limit: '64kb' }),
    async (req, res, next) => {
      let event: WebhookEvent;
      try {
        event = await verify(req, signingSecret);
      } catch {
        next(invalidInput('Invalid Clerk webhook signature'));
        return;
      }

      if (event.type === 'user.deleted') {
        const clerkId = event.data.id;
        if (typeof clerkId !== 'string' || clerkId.length === 0) {
          next(invalidInput('Invalid Clerk deletion event'));
          return;
        }
        await users.deleteByClerkId(clerkId);
      }

      res.status(200).json({ data: { received: true } });
    },
  );

  return router;
}
