import { EngineError } from '@voice/engine';
import { MulterError } from 'multer';

import { AgentLimitError, HttpError } from './errors.js';

export interface MappedError {
  status: number;
  code: string;
  message: string;
}

const ENGINE_ERRORS: Record<EngineError['code'], MappedError> = {
  INVALID_INPUT: { status: 400, code: 'INVALID_INPUT', message: 'Invalid input' },
  REQUEST_CANCELLED: {
    status: 499,
    code: 'REQUEST_CANCELLED',
    message: 'The request was cancelled',
  },
  INPUT_TOO_LARGE: {
    status: 413,
    code: 'INPUT_TOO_LARGE',
    message: 'Conversation exceeds the configured model input limit',
  },
  NO_SPEECH: { status: 422, code: 'NO_SPEECH', message: 'No speech detected' },
  UNSUPPORTED_AUDIO: { status: 415, code: 'UNSUPPORTED_AUDIO', message: 'Unsupported audio type' },
  TURN_TIMEOUT: { status: 504, code: 'TURN_TIMEOUT', message: 'The turn timed out' },
  EMPTY_REPLY: { status: 502, code: 'PROVIDER_ERROR', message: 'The assistant could not respond' },
  PROVIDER_ERROR: { status: 502, code: 'PROVIDER_ERROR', message: 'The assistant is unavailable' },
};

export function mapErrorToHttp(error: unknown): MappedError {
  if (error instanceof HttpError) {
    return { status: error.status, code: error.code, message: error.message };
  }
  if (error instanceof AgentLimitError) {
    return { status: 409, code: 'CONFLICT', message: 'Active agent limit reached' };
  }
  if (error instanceof EngineError) {
    return ENGINE_ERRORS[error.code];
  }
  if (error instanceof MulterError) {
    if (error.code === 'LIMIT_FILE_SIZE') {
      return { status: 413, code: 'AUDIO_TOO_LARGE', message: 'Audio file too large' };
    }
    return { status: 400, code: 'INVALID_INPUT', message: 'Invalid upload' };
  }
  if (error instanceof SyntaxError && 'body' in error) {
    return { status: 400, code: 'INVALID_INPUT', message: 'Invalid JSON body' };
  }
  return { status: 500, code: 'INTERNAL_ERROR', message: 'Unexpected error' };
}
