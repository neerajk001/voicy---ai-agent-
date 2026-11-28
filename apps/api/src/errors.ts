export class HttpError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
    this.code = code;
  }
}

export class AgentLimitError extends Error {
  constructor() {
    super('Active agent limit reached');
    this.name = 'AgentLimitError';
  }
}

export function notFound(message = 'Resource not found'): HttpError {
  return new HttpError(404, 'NOT_FOUND', message);
}

export function unauthenticated(message = 'Authentication required'): HttpError {
  return new HttpError(401, 'UNAUTHENTICATED', message);
}

export function invalidInput(message = 'Invalid input'): HttpError {
  return new HttpError(400, 'INVALID_INPUT', message);
}

export function serviceUnavailable(message = 'Service unavailable'): HttpError {
  return new HttpError(503, 'SERVICE_UNAVAILABLE', message);
}
