import { z } from 'zod';

import { uuidSchema } from './agent.js';
import type { OfferDto } from './tool.js';

export const createPrivateSessionRequestSchema = z
  .object({
    consent: z.literal(true),
  })
  .strict();

export const submitTextTurnRequestSchema = z
  .object({
    clientTurnId: uuidSchema,
    text: z
      .string()
      .min(1)
      .max(1_000)
      .refine((text) => text.trim().length > 0, {
        message: 'Text must not be blank',
      }),
  })
  .strict();

export const sessionListQuerySchema = z
  .object({
    cursor: z.string().max(512).optional(),
    limit: z.coerce.number().int().min(1).max(100).default(20),
    mode: z.enum(['PRIVATE', 'PUBLIC']).optional(),
    status: z.enum(['ACTIVE', 'ENDED', 'EXPIRED', 'REVOKED']).optional(),
  })
  .strict();

export type CreatePrivateSessionRequest = z.infer<typeof createPrivateSessionRequestSchema>;
export type SubmitTextTurnRequest = z.infer<typeof submitTextTurnRequestSchema>;
export type SessionListQuery = z.infer<typeof sessionListQuerySchema>;

export type SessionMode = 'PRIVATE' | 'PUBLIC';
export type SessionStatus = 'ACTIVE' | 'ENDED' | 'EXPIRED' | 'REVOKED';
export type TurnInputKind = 'AUDIO' | 'TEXT';
export type TurnStatus = 'PROCESSING' | 'SUCCEEDED' | 'FAILED';

export interface PrivateSessionCreated {
  sessionId: string;
  expiresAt: string;
  status: 'ACTIVE';
  maxTurns: number;
}

export interface TurnMetrics {
  sttMs: number;
  llmMs: number;
  toolMs: number;
  backendMs: number;
}

export interface TurnUsage {
  inputTokens: number;
  outputTokens: number;
}

export interface TurnSubmissionResult {
  turnId: string;
  clientTurnId: string;
  transcription: string;
  reply: string;
  offer: OfferDto | null;
  metrics: TurnMetrics;
  usage?: TurnUsage;
  cached?: boolean;
  sessionStatus: SessionStatus;
  remainingTurns: number;
}

export interface SessionSummary {
  id: string;
  mode: SessionMode;
  status: SessionStatus;
  createdAt: string;
  endedAt: string | null;
  expiresAt: string;
  turnCount: number;
}

export interface TurnSummary {
  id: string;
  clientTurnId: string;
  inputKind: TurnInputKind;
  transcription: string | null;
  reply: string | null;
  status: TurnStatus;
  errorCode: string | null;
  startedAt: string;
  finishedAt: string | null;
  metrics: TurnMetrics;
}

export interface SessionDetail extends SessionSummary {
  agentId: string;
  configRevision: number;
  noticeVersion: string;
  turns: TurnSummary[];
}

export interface SessionEnded {
  status: 'ENDED';
}
