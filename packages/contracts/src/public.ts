import { z } from 'zod';

import { uuidSchema } from './agent.js';
import { DATE_PATTERN, parseLocalDate } from './time.js';

export const PUBLIC_NOTICE_VERSION = '2';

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

export const bulkCreateSlotsRequestSchema = z
  .object({ from: dateSchema, to: dateSchema })
  .strict()
  .refine((value) => value.to >= value.from, { message: 'Date range is inverted' });

export const bulkDeleteSlotsRequestSchema = bulkCreateSlotsRequestSchema;

export const agentParamsSchema = z.object({ agentId: uuidSchema });
export const publicSlugParamsSchema = z.object({
  slug: z
    .string()
    .min(16)
    .max(64)
    .regex(/^[A-Za-z0-9_-]+$/),
});
export const publicSessionParamsSchema = z.object({ sessionId: uuidSchema });
export const publicAppointmentParamsSchema = z.object({ appointmentId: uuidSchema });
export const publicAppointmentSlotsRequestSchema = z
  .object({
    token: z.string().min(32).max(512),
    from: dateSchema.optional(),
    to: dateSchema.optional(),
  })
  .strict();
export const publicAppointmentRescheduleRequestSchema = z
  .object({ token: z.string().min(32).max(512), slotId: uuidSchema })
  .strict();

export type PublicSessionStart = z.infer<typeof publicSessionStartSchema>;
export type AnalyticsQuery = z.infer<typeof analyticsQuerySchema>;
export type BulkCreateSlotsRequest = z.infer<typeof bulkCreateSlotsRequestSchema>;
export type BulkDeleteSlotsRequest = z.infer<typeof bulkDeleteSlotsRequestSchema>;

export interface BulkDeleteSlotsResult {
  deleted: number;
  skipped: number;
}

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
  maxTurns: number;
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
  inputTokens: number;
  outputTokens: number;
  estimatedCostMicros: string;
  daily: AnalyticsDailyPoint[];
}

export interface AnalyticsDailyPoint {
  date: string;
  sessionCount: number;
  turnCount: number;
  successfulTurns: number;
  failedTurns: number;
  confirmedBookings: number;
}

export interface UsageSummary {
  from: string;
  to: string;
  totalTurns: number;
  successfulTurns: number;
  failedTurns: number;
  inputTokens: number;
  outputTokens: number;
  estimatedCostMicros: string;
  publicReservedMicros: string;
  publicActualMicros: string;
  privateReservedMicros: string;
  privateActualMicros: string;
  publicDailySpend: UsageSpendSummary;
  publicMonthlySpend: UsageSpendSummary;
  privateDailySpend: UsageSpendSummary;
  privateMonthlySpend: UsageSpendSummary;
  privateDailyTurns: UsageLimitSummary;
  publicDailyTurns: UsageLimitSummary;
}

export interface UsageSpendSummary {
  reservedMicros: string;
  actualMicros: string;
  limitMicros: string;
  remainingMicros: string;
}

export interface UsageLimitSummary {
  used: number;
  limit: number;
  remaining: number;
}

export interface BulkSlotResult {
  requested: number;
  created: number;
  skipped: number;
}
