export interface AgentRecord {
  id: string;
  ownerId: string;
  name: string;
  draftConfig: unknown;
  publicSlug: string | null;
  publishedConfig: unknown | null;
  publishedRevision: number;
  publishedAt: Date | null;
  archivedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface AgentCursor {
  createdAt: Date;
  id: string;
}

export interface AgentListPage {
  items: AgentRecord[];
  nextCursor: AgentCursor | null;
}

export interface CreateAgentData {
  name: string;
  config: unknown;
}

export interface UpdateAgentData {
  name?: string;
  config?: unknown;
  expectedUpdatedAt?: Date;
}

export type ArchiveResult = 'archived' | 'already-archived' | 'missing';

export interface AgentsRepository {
  listActive(
    ownerId: string,
    options: { cursor: AgentCursor | null; limit: number },
  ): Promise<AgentListPage>;
  createActive(ownerId: string, data: CreateAgentData, maxActive: number): Promise<AgentRecord>;
  findActive(ownerId: string, agentId: string): Promise<AgentRecord | null>;
  findOwned(ownerId: string, agentId: string): Promise<AgentRecord | null>;
  findBySlug(slug: string): Promise<AgentRecord | null>;
  publish(
    ownerId: string,
    agentId: string,
    slug: string,
    now: Date,
  ): Promise<{ publishedRevision: number } | null>;
  unpublish(ownerId: string, agentId: string): Promise<boolean>;
  updateDraft(
    ownerId: string,
    agentId: string,
    data: UpdateAgentData,
  ): Promise<AgentRecord | 'conflict' | null>;
  archive(ownerId: string, agentId: string): Promise<ArchiveResult>;
}

export function encodeAgentCursor(cursor: AgentCursor): string {
  return Buffer.from(
    JSON.stringify({ createdAt: cursor.createdAt.toISOString(), id: cursor.id }),
    'utf8',
  ).toString('base64url');
}

export function decodeAgentCursor(raw: string): AgentCursor {
  const parsed: unknown = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8'));
  if (
    typeof parsed !== 'object' ||
    parsed === null ||
    typeof (parsed as { id?: unknown }).id !== 'string' ||
    typeof (parsed as { createdAt?: unknown }).createdAt !== 'string'
  ) {
    throw new Error('Invalid cursor');
  }
  const createdAt = new Date((parsed as { createdAt: string }).createdAt);
  if (Number.isNaN(createdAt.getTime())) {
    throw new Error('Invalid cursor');
  }
  return { createdAt, id: (parsed as { id: string }).id };
}
