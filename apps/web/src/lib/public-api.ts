import type {
  AppointmentDto,
  BookingContact,
  BookingReceipt,
  PublicAgentDisplay,
  PublicSessionCreated,
  SlotDto,
  TurnSubmissionResult,
} from '@voice/contracts';

export class PublicApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'PublicApiError';
    this.status = status;
    this.code = code;
  }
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
    const envelope = payload as { error?: { code?: unknown; message?: unknown } } | null;
    const code = typeof envelope?.error?.code === 'string' ? envelope.error.code : 'UNKNOWN';
    const message =
      typeof envelope?.error?.message === 'string'
        ? envelope.error.message
        : `Request failed (${response.status})`;
    throw new PublicApiError(response.status, code, message);
  }
  return (payload as { data: T }).data;
}

function auth(token: string | null, extra: Record<string, string> = {}) {
  return {
    ...extra,
    ...(token ? { authorization: `Bearer ${token}` } : {}),
  };
}

export async function getPublicAgent(slug: string): Promise<PublicAgentDisplay> {
  const response = await fetch(`/api/v1/public/agents/${encodeURIComponent(slug)}`);
  return parseResponse<PublicAgentDisplay>(response);
}

export async function startPublicSession(slug: string): Promise<PublicSessionCreated> {
  const response = await fetch(`/api/v1/public/agents/${encodeURIComponent(slug)}/sessions`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ consent: true, noticeVersion: '1' }),
  });
  return parseResponse<PublicSessionCreated>(response);
}

export function submitTextTurn(
  token: string,
  sessionId: string,
  clientTurnId: string,
  text: string,
  signal?: AbortSignal,
): Promise<TurnSubmissionResult> {
  return fetch(`/api/v1/sessions/${sessionId}/turns`, {
    method: 'POST',
    headers: auth(token, { 'content-type': 'application/json' }),
    body: JSON.stringify({ clientTurnId, text }),
    signal,
  }).then((response) => parseResponse<TurnSubmissionResult>(response));
}

export function submitAudioTurn(
  token: string,
  sessionId: string,
  clientTurnId: string,
  audio: Blob,
  signal?: AbortSignal,
): Promise<TurnSubmissionResult> {
  const form = new FormData();
  form.append('clientTurnId', clientTurnId);
  form.append('audio', audio, 'turn.webm');
  return fetch(`/api/v1/sessions/${sessionId}/turns`, {
    method: 'POST',
    headers: auth(token),
    body: form,
    signal,
  }).then((response) => parseResponse<TurnSubmissionResult>(response));
}

export function confirmPublicOffer(
  token: string,
  sessionId: string,
  offerId: string,
  contact: BookingContact,
): Promise<BookingReceipt> {
  return fetch(`/api/v1/sessions/${sessionId}/offers/${offerId}/confirm`, {
    method: 'POST',
    headers: auth(token, { 'content-type': 'application/json' }),
    body: JSON.stringify({ confirmed: true, ...contact }),
  }).then((response) => parseResponse<BookingReceipt>(response));
}

export function declinePublicOffer(
  token: string,
  sessionId: string,
  offerId: string,
): Promise<void> {
  return fetch(`/api/v1/sessions/${sessionId}/offers/${offerId}/decline`, {
    method: 'POST',
    headers: auth(token, { 'content-type': 'application/json' }),
    body: JSON.stringify({}),
  }).then((response) => parseResponse<void>(response));
}

export function cancelPublicAppointment(
  appointmentId: string,
  token: string,
): Promise<AppointmentDto> {
  return fetch(`/api/v1/public/appointments/${appointmentId}/cancel`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ token }),
  }).then((response) => parseResponse<AppointmentDto>(response));
}

export function listPublicAppointmentSlots(
  appointmentId: string,
  token: string,
  from?: string,
  to?: string,
): Promise<SlotDto[]> {
  return fetch(`/api/v1/public/appointments/${appointmentId}/slots`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ token, ...(from ? { from } : {}), ...(to ? { to } : {}) }),
  }).then((response) => parseResponse<SlotDto[]>(response));
}

export function reschedulePublicAppointment(
  appointmentId: string,
  token: string,
  slotId: string,
): Promise<AppointmentDto> {
  return fetch(`/api/v1/public/appointments/${appointmentId}/reschedule`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ token, slotId }),
  }).then((response) => parseResponse<AppointmentDto>(response));
}

export function endPublicSession(token: string, sessionId: string): Promise<void> {
  return fetch(`/api/v1/sessions/${sessionId}/end`, {
    method: 'POST',
    headers: auth(token),
  }).then((response) => parseResponse<void>(response));
}
