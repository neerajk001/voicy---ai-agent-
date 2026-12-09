import {
  agentConfigSchema,
  type AgentConfig,
  type AgentDetail,
  type AgentSummary,
  type CreateAgentRequest,
  type ListAgentsQuery,
  type PrivateSessionCreated,
  type UpdateAgentRequest,
} from '@voice/contracts';

import type {
  AgentRecord,
  AgentsRepository,
  AgentCursor,
} from '../../adapters/repositories/agents.js';
import { encodeAgentCursor, decodeAgentCursor } from '../../adapters/repositories/agents.js';
import type { SessionsRepository } from '../../adapters/repositories/sessions.js';
import { HttpError, invalidInput, notFound } from '../../errors.js';

export interface AgentsServiceOptions {
  agents: AgentsRepository;
  sessions: SessionsRepository;
  maxAgentsPerOwner: number;
  sessionTtlSeconds: number;
  maxTurnsPerSession: number;
  now?: () => Date;
}

export class AgentsService {
  private readonly agents: AgentsRepository;
  private readonly sessions: SessionsRepository;
  private readonly maxAgentsPerOwner: number;
  private readonly sessionTtlSeconds: number;
  private readonly maxTurnsPerSession: number;
  private readonly now: () => Date;

  constructor(options: AgentsServiceOptions) {
    this.agents = options.agents;
    this.sessions = options.sessions;
    this.maxAgentsPerOwner = options.maxAgentsPerOwner;
    this.sessionTtlSeconds = options.sessionTtlSeconds;
    this.maxTurnsPerSession = options.maxTurnsPerSession;
    this.now = options.now ?? (() => new Date());
  }

  async listAgents(
    ownerId: string,
    query: ListAgentsQuery,
  ): Promise<{ items: AgentSummary[]; nextCursor: string | null }> {
    const cursor = query.cursor ? this.parseCursor(query.cursor) : null;
    const page = await this.agents.listActive(ownerId, { cursor, limit: query.limit });
    return {
      items: page.items.map(toSummary),
      nextCursor: page.nextCursor ? encodeAgentCursor(page.nextCursor) : null,
    };
  }

  async createAgent(ownerId: string, input: CreateAgentRequest): Promise<AgentDetail> {
    const record = await this.agents.createActive(
      ownerId,
      { name: input.name, config: input.config },
      this.maxAgentsPerOwner,
    );
    return toDetail(record);
  }

  async getAgent(ownerId: string, agentId: string): Promise<AgentDetail> {
    const record = await this.agents.findActive(ownerId, agentId);
    if (!record) {
      throw notFound('Agent not found');
    }
    return toDetail(record);
  }

  async updateAgent(
    ownerId: string,
    agentId: string,
    input: UpdateAgentRequest,
  ): Promise<AgentDetail> {
    const record = await this.agents.updateDraft(ownerId, agentId, {
      name: input.name,
      config: input.config,
      expectedUpdatedAt: input.expectedUpdatedAt ? new Date(input.expectedUpdatedAt) : undefined,
    });
    if (record === 'conflict') {
      throw new HttpError(
        409,
        'AGENT_CONFLICT',
        'This agent changed in another tab. Reload it before saving your changes.',
      );
    }
    if (!record) {
      throw notFound('Agent not found');
    }
    return toDetail(record);
  }

  async archiveAgent(ownerId: string, agentId: string): Promise<void> {
    const result = await this.agents.archive(ownerId, agentId);
    if (result === 'missing') {
      throw notFound('Agent not found');
    }
  }

  async createPrivateSession(ownerId: string, agentId: string): Promise<PrivateSessionCreated> {
    const agent = await this.agents.findActive(ownerId, agentId);
    if (!agent) {
      throw notFound('Agent not found');
    }

    const now = this.now();
    const expiresAt = new Date(now.getTime() + this.sessionTtlSeconds * 1_000);
    const session = await this.sessions.createPrivate({
      agentId: agent.id,
      configSnapshot: agent.draftConfig,
      configRevision: 0,
      consentAt: now,
      noticeVersion: '1',
      expiresAt,
    });

    return {
      sessionId: session.id,
      expiresAt: session.expiresAt.toISOString(),
      status: 'ACTIVE',
      maxTurns: this.maxTurnsPerSession,
    };
  }

  private parseCursor(raw: string): AgentCursor {
    try {
      return decodeAgentCursor(raw);
    } catch {
      throw invalidInput('Invalid cursor');
    }
  }
}

function parseConfig(value: unknown): AgentConfig {
  return agentConfigSchema.parse(value);
}

function toSummary(record: AgentRecord): AgentSummary {
  return {
    id: record.id,
    name: record.name,
    published: record.publicSlug !== null,
    publicSlug: record.publicSlug,
    updatedAt: record.updatedAt.toISOString(),
  };
}

function toDetail(record: AgentRecord): AgentDetail {
  return {
    ...toSummary(record),
    draftConfig: parseConfig(record.draftConfig),
    publishedRevision: record.publishedRevision,
    publishedAt: record.publishedAt ? record.publishedAt.toISOString() : null,
  };
}
