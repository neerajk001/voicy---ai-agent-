export interface OwnerContext {
  userId: string;
  clerkId: string;
}

import type { SessionPublicRecord } from '../adapters/repositories/sessions.js';

export interface PublicSessionContext extends SessionPublicRecord {
  ip: string;
}

declare global {
  namespace Express {
    interface Request {
      owner?: OwnerContext;
      publicSession?: PublicSessionContext;
    }
  }
}

export {};
