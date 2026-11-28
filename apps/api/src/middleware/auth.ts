import type { Request, RequestHandler } from 'express';
import { getAuth } from '@clerk/express';

import type { UserRepository } from '../adapters/repositories/users.js';
import { serviceUnavailable, unauthenticated } from '../errors.js';

export interface OwnerAuthOptions {
  mode: 'clerk' | 'test';
  clerkConfigured: boolean;
  users: UserRepository;
}

const TEST_CLERK_ID = /^[A-Za-z0-9_-]{1,128}$/;

export function createOwnerAuth(options: OwnerAuthOptions): RequestHandler {
  return async (req, _res, next) => {
    try {
      const clerkId = resolveClerkId(req, options);
      const user = await options.users.upsertByClerkId(clerkId);
      req.owner = { userId: user.id, clerkId: user.clerkId };
      next();
    } catch (error) {
      next(error);
    }
  };
}

function resolveClerkId(req: Request, options: OwnerAuthOptions): string {
  if (options.mode === 'test') {
    const header = req.header('x-test-user-id')?.trim() ?? '';
    if (!TEST_CLERK_ID.test(header)) {
      throw unauthenticated();
    }
    return header;
  }

  if (!options.clerkConfigured) {
    throw serviceUnavailable('Authentication is not configured');
  }
  const { userId } = getAuth(req);
  if (!userId) {
    throw unauthenticated();
  }
  return userId;
}
