export type SessionModeValue = 'PRIVATE' | 'PUBLIC';
export type SessionStatusValue = 'ACTIVE' | 'ENDED' | 'EXPIRED' | 'REVOKED';
export type TurnInputKindValue = 'AUDIO' | 'TEXT';
export type TurnStatusValue = 'PROCESSING' | 'SUCCEEDED' | 'FAILED';
export type OfferStatusValue = 'PENDING' | 'CONFIRMED' | 'EXPIRED' | 'DECLINED';

export interface TurnRecord {
  id: string;
  sessionId: string;
  clientTurnId: string;
  inputHash: string;
  inputKind: TurnInputKindValue;
  inputText: string | null;
  replyText: string | null;
  status: TurnStatusValue;
  errorCode: string | null;
  startedAt: Date;
  finishedAt: Date | null;
  leaseUntil: Date;
  sttMs: number | null;
  llmMs: number | null;
  toolMs: number | null;
  backendMs: number | null;
  inputTokens: number | null;
  outputTokens: number | null;
  estimatedCostMicros: bigint | null;
}

export interface SessionOwnedRecord {
  id: string;
  agentId: string;
  mode: SessionModeValue;
  status: SessionStatusValue;
  configSnapshot: unknown;
  configRevision: number;
  consentAt: Date;
  noticeVersion: string;
  expiresAt: Date;
  endedAt: Date | null;
  createdAt: Date;
}

export interface SessionState {
  status: SessionStatusValue;
  expiresAt: Date;
  mode: SessionModeValue;
}

export interface SessionCursor {
  createdAt: Date;
  id: string;
}

export interface SessionSummaryRecord {
  id: string;
  mode: SessionModeValue;
  status: SessionStatusValue;
  createdAt: Date;
  endedAt: Date | null;
  expiresAt: Date;
  turnCount: number;
}

export interface SessionDetailRecord extends SessionSummaryRecord {
  agentId: string;
  configRevision: number;
  noticeVersion: string;
  turns: TurnRecord[];
}

export interface TurnReservation {
  scopeKey: string;
  windowKind: string;
  windowStart: Date;
  limit: number;
}

export interface BeginTurnInput {
  ownerId?: string;
  publicTokenHash?: string;
  sessionId: string;
  clientTurnId: string;
  inputHash: string;
  inputKind: TurnInputKindValue;
  inputText: string | null;
  now: Date;
  leaseUntil: Date;
  maxTurns: number;
  reservations: TurnReservation[];
}

export type BeginTurnResult =
  | { kind: 'started'; turn: TurnRecord; session: SessionOwnedRecord }
  | { kind: 'cached'; turn: TurnRecord }
  | { kind: 'in_progress' }
  | { kind: 'conflict' }
  | { kind: 'not_found' }
  | { kind: 'not_active'; status: SessionStatusValue }
  | { kind: 'expired' }
  | { kind: 'turn_limit' }
  | { kind: 'quota_exceeded' };

export interface TurnSuccess {
  inputText: string;
  replyText: string;
  sttMs: number;
  llmMs: number;
  toolMs: number;
  backendMs: number;
  inputTokens: number | null;
  outputTokens: number | null;
  estimatedCostMicros?: bigint | null;
}

export interface SuccessfulTurnContext {
  inputText: string;
  replyText: string;
}

export interface SessionListOptions {
  cursor: SessionCursor | null;
  limit: number;
  mode?: SessionModeValue;
  status?: SessionStatusValue;
}

export interface SessionListPage {
  items: SessionSummaryRecord[];
  nextCursor: SessionCursor | null;
}

export type EndSessionResult = 'ended' | 'already-ended' | 'missing';

export interface CreatePrivateSessionData {
  agentId: string;
  configSnapshot: unknown;
  configRevision: number;
  consentAt: Date;
  noticeVersion: string;
  expiresAt: Date;
}

export interface CreatePublicSessionData {
  agentId: string;
  configSnapshot: unknown;
  configRevision: number;
  consentAt: Date;
  noticeVersion: string;
  expiresAt: Date;
  tokenHash: string;
}

export interface SessionPublicRecord {
  id: string;
  agentId: string;
  ownerId: string;
  status: SessionStatusValue;
  expiresAt: Date;
  tokenHash: string;
  agentPublicSlug: string | null;
  agentArchivedAt: Date | null;
}

export interface CreatePrivateSessionRecord {
  id: string;
  expiresAt: Date;
  status: SessionStatusValue;
  configRevision: number;
}

export interface SessionsRepository {
  createPrivate(data: CreatePrivateSessionData): Promise<CreatePrivateSessionRecord>;
  createPublic(data: CreatePublicSessionData): Promise<CreatePrivateSessionRecord>;
  findPublicSession(sessionId: string, tokenHash: string): Promise<SessionPublicRecord | null>;
  revokePublicSessionsForAgent(agentId: string, now: Date): Promise<number>;
  endPublicSession(sessionId: string, now: Date): Promise<boolean>;
  beginTurn(input: BeginTurnInput): Promise<BeginTurnResult>;
  finalizeTurnSucceeded(turnId: string, data: TurnSuccess, now: Date): Promise<boolean>;
  finalizeTurnFailed(
    turnId: string,
    data: { inputText: string | null; errorCode: string; estimatedCostMicros?: bigint | null },
    now: Date,
  ): Promise<boolean>;
  getSessionState(sessionId: string): Promise<SessionState | null>;
  countTurns(sessionId: string): Promise<number>;
  getRecentSuccessfulTurns(sessionId: string, limit: number): Promise<SuccessfulTurnContext[]>;
  listSessions(
    ownerId: string,
    agentId: string,
    options: SessionListOptions,
  ): Promise<SessionListPage>;
  getSessionDetail(ownerId: string, sessionId: string): Promise<SessionDetailRecord | null>;
  endSession(ownerId: string, sessionId: string, now: Date): Promise<EndSessionResult>;
  deleteSession(ownerId: string, sessionId: string): Promise<boolean>;
}
