import { z } from 'zod';

export const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const uuidSchema = z.string().regex(UUID_REGEX, 'Invalid UUID');

export function isValidTimeZone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone });
    return true;
  } catch {
    return false;
  }
}

export const faqSchema = z
  .object({
    question: z.string().min(1).max(200),
    answer: z.string().min(1).max(500),
  })
  .strict();

export const agentConfigSchema = z
  .object({
    schemaVersion: z.literal(1),
    businessName: z.string().min(1).max(80),
    systemPrompt: z.string().max(2_000),
    timezone: z
      .string()
      .min(1)
      .max(64)
      .refine(isValidTimeZone, { message: 'Invalid IANA timezone' }),
    language: z.literal('en'),
    voicePreference: z.string().max(200).nullable(),
    openingInfo: z.string().max(500),
    contactInfo: z.string().max(500),
    faqs: z.array(faqSchema).max(20),
    bookingEnabled: z.boolean(),
  })
  .strict();

export const agentNameSchema = z.string().min(1).max(80);

export const createAgentRequestSchema = z
  .object({
    name: agentNameSchema,
    config: agentConfigSchema,
  })
  .strict();

export const updateAgentRequestSchema = z
  .object({
    name: agentNameSchema.optional(),
    config: agentConfigSchema.optional(),
  })
  .strict()
  .refine((value) => value.name !== undefined || value.config !== undefined, {
    message: 'Provide name or config',
  });

export const listAgentsQuerySchema = z
  .object({
    cursor: z.string().max(512).optional(),
    limit: z.coerce.number().int().min(1).max(100).default(20),
  })
  .strict();

export type Faq = z.infer<typeof faqSchema>;
export type AgentConfig = z.infer<typeof agentConfigSchema>;
export type CreateAgentRequest = z.infer<typeof createAgentRequestSchema>;
export type UpdateAgentRequest = z.infer<typeof updateAgentRequestSchema>;
export type ListAgentsQuery = z.infer<typeof listAgentsQuerySchema>;

export interface AgentSummary {
  id: string;
  name: string;
  published: boolean;
  publicSlug: string | null;
  updatedAt: string;
}

export interface AgentDetail extends AgentSummary {
  draftConfig: AgentConfig;
  publishedRevision: number;
  publishedAt: string | null;
}
