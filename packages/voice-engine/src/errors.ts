export type EngineErrorCode =
  | 'INVALID_INPUT'
  | 'REQUEST_CANCELLED'
  | 'INPUT_TOO_LARGE'
  | 'NO_SPEECH'
  | 'UNSUPPORTED_AUDIO'
  | 'TURN_TIMEOUT'
  | 'EMPTY_REPLY'
  | 'PROVIDER_ERROR';

export class EngineError extends Error {
  readonly code: EngineErrorCode;

  constructor(code: EngineErrorCode, message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = 'EngineError';
    this.code = code;
  }
}

export function isEngineError(error: unknown): error is EngineError {
  return error instanceof EngineError;
}
