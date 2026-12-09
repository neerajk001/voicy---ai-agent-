import { z } from 'zod';

import { DATE_PATTERN, parseLocalDate } from './time.js';

const localDateSchema = z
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

const localTimeSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);

export const availabilityExceptionSchema = z
  .object({
    localDate: localDateSchema,
    closed: z.boolean(),
    open: localTimeSchema.nullable(),
    close: localTimeSchema.nullable(),
    reason: z.string().max(160).nullable(),
  })
  .strict()
  .superRefine((value, ctx) => {
    if (value.closed) return;
    if (!value.open || !value.close) {
      ctx.addIssue({ code: 'custom', path: ['open'], message: 'Open and close are required' });
      return;
    }
    if (value.open >= value.close) {
      ctx.addIssue({ code: 'custom', path: ['close'], message: 'Close must be after open' });
    }
  });

export const createAvailabilityExceptionRequestSchema = availabilityExceptionSchema;
export const availabilityExceptionParamsSchema = z.object({
  agentId: z.string().uuid(),
  exceptionId: z.string().uuid(),
});

export type AvailabilityException = z.infer<typeof availabilityExceptionSchema> & {
  id: string;
};
export type CreateAvailabilityExceptionRequest = z.infer<
  typeof createAvailabilityExceptionRequestSchema
>;
