import { z } from 'zod';

export const healthResponseSchema = z.object({
  status: z.literal('ok'),
});

export type HealthResponse = z.infer<typeof healthResponseSchema>;

export const apiErrorSchema = z.object({
  error: z.object({
    code: z.string().min(1),
    message: z.string().min(1),
    requestId: z.string().min(1),
    retryAfterSeconds: z.number().int().nonnegative().optional(),
  }),
});

export type ApiError = z.infer<typeof apiErrorSchema>;

export const notFoundErrorSchema = apiErrorSchema.extend({
  error: apiErrorSchema.shape.error.extend({
    code: z.literal('NOT_FOUND'),
  }),
});
