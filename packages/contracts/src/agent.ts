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

export const businessServiceSchema = z
  .object({
    name: z.string().min(1).max(80),
    description: z.string().max(240),
    price: z.string().max(40),
    durationMinutes: z.number().int().min(5).max(480).nullable(),
  })
  .strict();

export const businessHourSchema = z
  .object({
    day: z.enum(['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']),
    open: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
    close: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
    closed: z.boolean(),
  })
  .strict();

export const businessProfileSchema = z
  .object({
    location: z.string().max(240),
    services: z.array(businessServiceSchema).max(20),
    hours: z.array(businessHourSchema).max(7),
    bookingPolicy: z.string().max(500),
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
    businessProfile: businessProfileSchema.optional(),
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
    expectedUpdatedAt: z.string().datetime({ offset: true }).optional(),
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
export type BusinessService = z.infer<typeof businessServiceSchema>;
export type BusinessHour = z.infer<typeof businessHourSchema>;
export type BusinessProfile = z.infer<typeof businessProfileSchema>;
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

export interface PublishReadinessCheck {
  id: 'business-name' | 'instructions' | 'hours' | 'contact' | 'knowledge' | 'booking';
  label: string;
  complete: boolean;
  blocking: boolean;
}

export function getPublishReadiness(config: AgentConfig): {
  ready: boolean;
  checks: PublishReadinessCheck[];
} {
  const profile = config.businessProfile;
  const hasHours = Boolean(
    config.openingInfo.trim() || profile?.hours.some((hour) => !hour.closed),
  );
  const hasContact = Boolean(config.contactInfo.trim() || profile?.location.trim());
  const hasKnowledge = Boolean(profile?.services.length || config.faqs.length);
  const checks: PublishReadinessCheck[] = [
    {
      id: 'business-name',
      label: 'Business name',
      complete: Boolean(config.businessName.trim()),
      blocking: true,
    },
    {
      id: 'instructions',
      label: 'Receptionist instructions',
      complete: Boolean(config.systemPrompt.trim()),
      blocking: true,
    },
    { id: 'hours', label: 'Opening hours', complete: hasHours, blocking: true },
    { id: 'contact', label: 'Contact or location', complete: hasContact, blocking: true },
    {
      id: 'knowledge',
      label: 'At least one service or FAQ',
      complete: hasKnowledge,
      blocking: false,
    },
    {
      id: 'booking',
      label: 'Booking availability',
      complete: !config.bookingEnabled || hasHours,
      blocking: true,
    },
  ];

  return {
    ready: checks.every((check) => !check.blocking || check.complete),
    checks,
  };
}
