import type {
  AgentDetail,
  AgentSummary,
  AnalyticsMetrics,
  AvailabilityException,
  AppointmentDto,
  BookingContact,
  BookingReceipt,
  PublishResult,
  PrivateSessionCreated,
  CreateAgentRequest,
  CreateAvailabilityExceptionRequest,
  BulkSlotResult,
  OfferDto,
  SessionDetail,
  SessionSummary,
  SlotDto,
  TurnSubmissionResult,
  UsageSummary,
  UpdateAgentRequest,
} from '@voice/contracts';

export class OwnerApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'OwnerApiError';
    this.status = status;
    this.code = code;
  }
}

interface ApiErrorEnvelope {
  error?: { code?: unknown; message?: unknown };
}

function authHeaders(token: string | null, extra: Record<string, string> = {}) {
  return {
    ...extra,
    ...(token ? { authorization: `Bearer ${token}` } : {}),
  };
}

async function parseResponse<T>(response: Response): Promise<T> {
  if (response.status === 204) {
    return undefined as T;
  }

  let payload: unknown = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  if (!response.ok) {
    const envelope = payload as ApiErrorEnvelope | null;
    const code = typeof envelope?.error?.code === 'string' ? envelope.error.code : 'UNKNOWN';
    const message =
      typeof envelope?.error?.message === 'string'
        ? envelope.error.message
        : `Request failed (${response.status})`;
    throw new OwnerApiError(response.status, code, message);
  }

  return (payload as { data: T }).data;
}

async function ownerFetch<T>(token: string | null, path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`/api/v1${path}`, {
    ...init,
    headers: authHeaders(token, init?.body ? { 'content-type': 'application/json' } : {}),
  });
  return parseResponse<T>(response);
}

async function ownerFetchPage<T>(
  token: string | null,
  path: string,
): Promise<{ items: T[]; nextCursor: string | null }> {
  const response = await fetch(`/api/v1${path}`, { headers: authHeaders(token) });
  if (!response.ok) {
    let message = `Request failed (${response.status})`;
    try {
      const payload = (await response.json()) as ApiErrorEnvelope;
      if (typeof payload.error?.message === 'string') {
        message = payload.error.message;
      }
    } catch {
      // Keep the generic message.
    }
    throw new OwnerApiError(response.status, 'UNKNOWN', message);
  }
  const payload = (await response.json()) as { data: T[]; page: { nextCursor: string | null } };
  return { items: payload.data, nextCursor: payload.page.nextCursor };
}

export function listAgents(
  token: string | null,
): Promise<{ items: AgentSummary[]; nextCursor: string | null }> {
  return ownerFetchPage<AgentSummary>(token, '/agents');
}

export function createAgent(token: string | null, input: CreateAgentRequest): Promise<AgentDetail> {
  return ownerFetch<AgentDetail>(token, '/agents', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function getAgent(token: string | null, agentId: string): Promise<AgentDetail> {
  return ownerFetch<AgentDetail>(token, `/agents/${agentId}`);
}

export function updateAgent(
  token: string | null,
  agentId: string,
  input: UpdateAgentRequest,
): Promise<AgentDetail> {
  return ownerFetch<AgentDetail>(token, `/agents/${agentId}`, {
    method: 'PATCH',
    body: JSON.stringify(input),
  });
}

export function archiveAgent(token: string | null, agentId: string): Promise<void> {
  return ownerFetch<void>(token, `/agents/${agentId}`, { method: 'DELETE' });
}

export function createPrivateSession(
  token: string | null,
  agentId: string,
): Promise<PrivateSessionCreated> {
  return ownerFetch<PrivateSessionCreated>(token, `/agents/${agentId}/sessions`, {
    method: 'POST',
    body: JSON.stringify({ consent: true }),
  });
}

export function listAgentSessions(
  token: string | null,
  agentId: string,
  cursor?: string,
): Promise<{ items: SessionSummary[]; nextCursor: string | null }> {
  const query = cursor ? `?cursor=${encodeURIComponent(cursor)}` : '';
  return ownerFetchPage<SessionSummary>(token, `/agents/${agentId}/sessions${query}`);
}

export function getSession(token: string | null, sessionId: string): Promise<SessionDetail> {
  return ownerFetch<SessionDetail>(token, `/sessions/${sessionId}`);
}

export function deleteSession(token: string | null, sessionId: string): Promise<void> {
  return ownerFetch<void>(token, `/sessions/${sessionId}`, { method: 'DELETE' });
}

export function endSession(token: string | null, sessionId: string): Promise<void> {
  return ownerFetch<void>(token, `/sessions/${sessionId}/end`, { method: 'POST' });
}

export function submitTextTurn(
  token: string | null,
  sessionId: string,
  clientTurnId: string,
  text: string,
  signal?: AbortSignal,
): Promise<TurnSubmissionResult> {
  return ownerFetch<TurnSubmissionResult>(token, `/sessions/${sessionId}/turns`, {
    method: 'POST',
    body: JSON.stringify({ clientTurnId, text }),
    signal,
  });
}

export async function submitAudioTurn(
  token: string | null,
  sessionId: string,
  clientTurnId: string,
  audio: Blob,
  signal?: AbortSignal,
): Promise<TurnSubmissionResult> {
  const form = new FormData();
  form.append('clientTurnId', clientTurnId);
  form.append('audio', audio, 'turn.webm');
  const response = await fetch(`/api/v1/sessions/${sessionId}/turns`, {
    method: 'POST',
    headers: authHeaders(token),
    body: form,
    signal,
  });
  return parseResponse<TurnSubmissionResult>(response);
}

export function listSlots(
  token: string | null,
  agentId: string,
  from?: string,
  to?: string,
): Promise<SlotDto[]> {
  const params = new URLSearchParams();
  if (from) {
    params.set('from', from);
  }
  if (to) {
    params.set('to', to);
  }
  const query = params.size > 0 ? `?${params.toString()}` : '';
  return ownerFetch<SlotDto[]>(token, `/agents/${agentId}/slots${query}`);
}

export function createSlot(
  token: string | null,
  agentId: string,
  startsAt: string,
): Promise<SlotDto> {
  return ownerFetch<SlotDto>(token, `/agents/${agentId}/slots`, {
    method: 'POST',
    body: JSON.stringify({ startsAt }),
  });
}

export function createSlots(
  token: string | null,
  agentId: string,
  from: string,
  to: string,
): Promise<BulkSlotResult> {
  return ownerFetch<BulkSlotResult>(token, `/agents/${agentId}/slots/bulk`, {
    method: 'POST',
    body: JSON.stringify({ from, to }),
  });
}

export function deleteSlots(
  token: string | null,
  agentId: string,
  from: string,
  to: string,
): Promise<{ deleted: number; skipped: number }> {
  return ownerFetch<{ deleted: number; skipped: number }>(token, `/agents/${agentId}/slots/bulk`, {
    method: 'DELETE',
    body: JSON.stringify({ from, to }),
  });
}

export function listAvailabilityExceptions(
  token: string | null,
  agentId: string,
): Promise<AvailabilityException[]> {
  return ownerFetch<AvailabilityException[]>(token, `/agents/${agentId}/availability-exceptions`);
}

export function createAvailabilityException(
  token: string | null,
  agentId: string,
  input: CreateAvailabilityExceptionRequest,
): Promise<AvailabilityException> {
  return ownerFetch<AvailabilityException>(token, `/agents/${agentId}/availability-exceptions`, {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function deleteAvailabilityException(
  token: string | null,
  agentId: string,
  exceptionId: string,
): Promise<void> {
  return ownerFetch<void>(token, `/agents/${agentId}/availability-exceptions/${exceptionId}`, {
    method: 'DELETE',
  });
}

export function deleteSlot(token: string | null, agentId: string, slotId: string): Promise<void> {
  return ownerFetch<void>(token, `/agents/${agentId}/slots/${slotId}`, { method: 'DELETE' });
}

export function listAppointments(
  token: string | null,
  agentId: string,
  status?: 'CONFIRMED' | 'CANCELLED',
  cursor?: string,
): Promise<{ items: AppointmentDto[]; nextCursor: string | null }> {
  const params = new URLSearchParams();
  if (status) params.set('status', status);
  if (cursor) params.set('cursor', cursor);
  const query = params.size > 0 ? `?${params.toString()}` : '';
  return ownerFetchPage<AppointmentDto>(token, `/agents/${agentId}/appointments${query}`);
}

export function cancelAppointment(
  token: string | null,
  agentId: string,
  appointmentId: string,
): Promise<AppointmentDto> {
  return ownerFetch<AppointmentDto>(
    token,
    `/agents/${agentId}/appointments/${appointmentId}/cancel`,
    { method: 'POST' },
  );
}

export function deleteAppointment(
  token: string | null,
  agentId: string,
  appointmentId: string,
): Promise<void> {
  return ownerFetch<void>(token, `/agents/${agentId}/appointments/${appointmentId}`, {
    method: 'DELETE',
  });
}

export function confirmOffer(
  token: string | null,
  sessionId: string,
  offerId: string,
  contact: BookingContact = {},
): Promise<BookingReceipt> {
  return ownerFetch<BookingReceipt>(token, `/sessions/${sessionId}/offers/${offerId}/confirm`, {
    method: 'POST',
    body: JSON.stringify({ confirmed: true, ...contact }),
  });
}

export function declineOffer(
  token: string | null,
  sessionId: string,
  offerId: string,
): Promise<void> {
  return ownerFetch<void>(token, `/sessions/${sessionId}/offers/${offerId}/decline`, {
    method: 'POST',
    body: JSON.stringify({}),
  });
}

export type { OfferDto };

export function publishAgent(token: string | null, agentId: string): Promise<PublishResult> {
  return ownerFetch<PublishResult>(token, `/agents/${agentId}/publish`, { method: 'POST' });
}

export function unpublishAgent(token: string | null, agentId: string): Promise<void> {
  return ownerFetch<void>(token, `/agents/${agentId}/unpublish`, { method: 'POST' });
}

export function getAnalytics(
  token: string | null,
  agentId: string,
  from?: string,
  to?: string,
): Promise<AnalyticsMetrics> {
  const params = new URLSearchParams();
  if (from) {
    params.set('from', from);
  }
  if (to) {
    params.set('to', to);
  }
  const query = params.size > 0 ? `?${params.toString()}` : '';
  return ownerFetch<AnalyticsMetrics>(token, `/agents/${agentId}/analytics${query}`);
}

export async function exportAnalyticsCsv(
  token: string | null,
  agentId: string,
  from?: string,
  to?: string,
): Promise<Blob> {
  const params = new URLSearchParams();
  if (from) params.set('from', from);
  if (to) params.set('to', to);
  const query = params.size > 0 ? `?${params.toString()}` : '';
  const response = await fetch(`/api/v1/agents/${agentId}/analytics/export${query}`, {
    headers: authHeaders(token),
  });
  if (!response.ok) {
    await parseResponse<never>(response);
  }
  return response.blob();
}

export function exportOwnerData(token: string | null): Promise<unknown> {
  return ownerFetch<unknown>(token, '/me/export');
}

export async function exportOwnerDataCsv(token: string | null): Promise<Blob> {
  const response = await fetch('/api/v1/me/export?format=csv', {
    headers: authHeaders(token),
  });
  if (!response.ok) {
    await parseResponse<never>(response);
  }
  return response.blob();
}

export function getUsageSummary(
  token: string | null,
  from?: string,
  to?: string,
): Promise<UsageSummary> {
  const params = new URLSearchParams();
  if (from) params.set('from', from);
  if (to) params.set('to', to);
  const query = params.size > 0 ? `?${params.toString()}` : '';
  return ownerFetch<UsageSummary>(token, `/me/usage${query}`);
}

export function deleteOwnerData(token: string | null): Promise<void> {
  return ownerFetch<void>(token, '/me', {
    method: 'DELETE',
    body: JSON.stringify({ confirm: 'DELETE' }),
  });
}
