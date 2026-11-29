import { z } from 'zod';

import { uuidSchema } from './agent.js';
import { DATE_PATTERN, parseLocalDate } from './time.js';

export const PUBLIC_NOTICE_VERSION = '1';

const dateSchema = z
  .string()
  .regex(DATE_PATTERN, 'Date must be YYYY-MM-DD')
  .refine((value) => {
    try {
      parseLocalDate(value);
      return true;
    } catch {
      return false;
    }
  }, 'Invalid calendar date');

export const publicSessionStartSchema = z
  .object({
    consent: z.literal(true),
    noticeVersion: z.literal(PUBLIC_NOTICE_VERSION),
  })
  .strict();

export const analyticsQuerySchema = z
  .object({
    from: dateSchema.optional(),
    to: dateSchema.optional(),
  })
  .strict();

export const agentParamsSchema = z.object({ agentId: uuidSchema });
export const publicSlugParamsSchema = z.object({
  slug: z
    .string()
    .min(16)
    .max(64)
    .regex(/^[A-Za-z0-9_-]+$/),
});
export const publicSessionParamsSchema = z.object({ sessionId: uuidSchema });

export type PublicSessionStart = z.infer<typeof publicSessionStartSchema>;
export type AnalyticsQuery = z.infer<typeof analyticsQuerySchema>;

export interface PublishResult {
  slug: string;
  url: string;
  publishedRevision: number;
}

export interface PublicAgentDisplay {
  displayName: string;
  businessName: string;
  timezone: string;
  language: 'en';
  voicePreference: string | null;
  bookingEnabled: boolean;
  noticeVersion: string;
}

export interface PublicSessionCreated {
  sessionId: string;
  sessionToken: string;
  expiresAt: string;
  status: 'ACTIVE';
}

export interface AnalyticsMetrics {
  sessionCount: number;
  turnCount: number;
  successfulTurns: number;
  failedTurns: number;
  confirmedBookings: number;
  turnSuccessRate: number | null;
  bookingConversionRate: number | null;
  errorRate: number | null;
  backendLatencyP50Ms: number | null;
  backendLatencyP95Ms: number | null;
}
