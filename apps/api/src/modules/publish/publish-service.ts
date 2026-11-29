import { randomBytes } from 'node:crypto';

import { agentConfigSchema, getPublishReadiness, type PublishResult } from '@voice/contracts';

import type { AgentsRepository } from '../../adapters/repositories/agents.js';
import type { SessionsRepository } from '../../adapters/repositories/sessions.js';
import { HttpError, notFound } from '../../errors.js';

export interface PublishServiceOptions {
  agents: AgentsRepository;
  sessions: SessionsRepository;
  appOrigin: string;
  publicEnabled: boolean;
  aiMode: 'mock' | 'live';
  nodeEnv: 'development' | 'test' | 'production';
  now?: () => Date;
}

export class PublishService {
  private readonly options: PublishServiceOptions;
  private readonly now: () => Date;

  constructor(options: PublishServiceOptions) {
    this.options = options;
    this.now = options.now ?? (() => new Date());
  }

  async publish(ownerId: string, agentId: string): Promise<PublishResult> {
    const agent = await this.options.agents.findActive(ownerId, agentId);
    if (!agent) {
      throw notFound('Agent not found');
    }
    const config = agentConfigSchema.parse(agent.draftConfig);
    if (
      this.options.nodeEnv === 'production' &&
      (this.options.aiMode !== 'live' || !this.options.publicEnabled)
    ) {
      throw new HttpError(
        403,
        'PUBLIC_DISABLED',
        'Publishing in production requires live AI and public access enabled',
      );
    }

    const readiness = getPublishReadiness(config);
    const missing = readiness.checks
      .filter((check) => check.blocking && !check.complete)
      .map((check) => check.label);
    if (missing.length > 0) {
      throw new HttpError(
        422,
        'PUBLISH_NOT_READY',
        `Complete before publishing: ${missing.join(', ')}`,
      );
    }

    const slug = randomBytes(24).toString('base64url');
    const published = await this.options.agents.publish(ownerId, agentId, slug, this.now());
    if (!published) {
      throw notFound('Agent not found');
    }
    return {
      slug,
      url: `${this.options.appOrigin.replace(/\/$/, '')}/talk/${slug}`,
      publishedRevision: published.publishedRevision,
    };
  }

  async unpublish(ownerId: string, agentId: string): Promise<void> {
    const agent = await this.options.agents.findOwned(ownerId, agentId);
    if (!agent) {
      throw notFound('Agent not found');
    }
    await this.options.agents.unpublish(ownerId, agentId);
    await this.options.sessions.revokePublicSessionsForAgent(agentId, this.now());
  }
}
