import { describe, expect, it } from 'vitest';

import {
  agentConfigSchema,
  createAgentRequestSchema,
  isValidTimeZone,
  listAgentsQuerySchema,
  updateAgentRequestSchema,
  uuidSchema,
} from '../src/index.js';

export const validConfig = {
  schemaVersion: 1 as const,
  businessName: 'Demo Studio',
  systemPrompt: 'Be concise and helpful.',
  timezone: 'Asia/Kolkata',
  language: 'en' as const,
  voicePreference: null,
  openingInfo: 'Mon-Sat 9am-6pm',
  contactInfo: 'hello@example.test',
  faqs: [{ question: 'Do you take walk-ins?', answer: 'Yes, until 5pm.' }],
  bookingEnabled: true,
};

describe('agentConfigSchema', () => {
  it('accepts a complete versioned config', () => {
    const parsed = agentConfigSchema.parse(validConfig);
    expect(parsed.businessName).toBe('Demo Studio');
    expect(parsed.faqs).toHaveLength(1);
  });

  it('rejects an invalid IANA timezone', () => {
    expect(() => agentConfigSchema.parse({ ...validConfig, timezone: 'Mars/Olympus' })).toThrow(
      /timezone/i,
    );
    expect(isValidTimeZone('Asia/Kolkata')).toBe(true);
    expect(isValidTimeZone('Not/AZone')).toBe(false);
  });

  it('rejects more than 20 FAQs', () => {
    const faqs = Array.from({ length: 21 }, (_, index) => ({
      question: `Question ${index}`,
      answer: `Answer ${index}`,
    }));
    expect(() => agentConfigSchema.parse({ ...validConfig, faqs })).toThrow();
  });

  it('rejects unknown keys and long business names', () => {
    expect(() => agentConfigSchema.parse({ ...validConfig, extra: true })).toThrow();
    expect(() =>
      agentConfigSchema.parse({ ...validConfig, businessName: 'x'.repeat(81) }),
    ).toThrow();
  });
});

describe('request schemas', () => {
  it('bounds agent names', () => {
    expect(() =>
      createAgentRequestSchema.parse({ name: 'x'.repeat(81), config: validConfig }),
    ).toThrow();
    expect(() =>
      createAgentRequestSchema.parse({ name: 'Desk', config: validConfig }),
    ).not.toThrow();
  });

  it('requires at least one field on update', () => {
    expect(() => updateAgentRequestSchema.parse({})).toThrow();
    expect(updateAgentRequestSchema.parse({ name: 'Renamed' }).name).toBe('Renamed');
  });

  it('parses list limits with defaults and bounds', () => {
    expect(listAgentsQuerySchema.parse({}).limit).toBe(20);
    expect(() => listAgentsQuerySchema.parse({ limit: '101' })).toThrow();
    expect(listAgentsQuerySchema.parse({ limit: '5' }).limit).toBe(5);
  });

  it('validates UUIDs', () => {
    expect(uuidSchema.safeParse('7d444840-9dc0-11d1-b245-5ffdce74fad2').success).toBe(true);
    expect(uuidSchema.safeParse('not-a-uuid').success).toBe(false);
  });
});
