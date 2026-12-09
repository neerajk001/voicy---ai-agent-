import { z } from 'zod';

export const ownerExportQuerySchema = z
  .object({
    format: z.enum(['json', 'csv']).default('json'),
  })
  .strict();

export type OwnerExportFormat = z.infer<typeof ownerExportQuerySchema>['format'];
