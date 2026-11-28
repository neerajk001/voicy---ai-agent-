export type VoiceStatus =
  'IDLE' | 'REQUESTING_MIC' | 'RECORDING' | 'PROCESSING' | 'SPEAKING' | 'ERROR';

export interface VoiceState {
  status: VoiceStatus;
  error: string | null;
}

export type VoiceEvent =
  | { type: 'REQUEST_MIC' }
  | { type: 'START_RECORDING' }
  | { type: 'STOP_AND_PROCESS' }
  | { type: 'TEXT_SUBMIT' }
  | { type: 'RESPONSE_READY' }
  | { type: 'SPEECH_END' }
  | { type: 'SPEECH_UNSUPPORTED' }
  | { type: 'FAIL'; message: string }
  | { type: 'RESET' }
  | { type: 'END' };

export const initialVoiceState: VoiceState = { status: 'IDLE', error: null };

const REQUEST_MIC_FROM: ReadonlySet<VoiceStatus> = new Set(['IDLE', 'ERROR']);
const TEXT_SUBMIT_FROM: ReadonlySet<VoiceStatus> = new Set(['IDLE', 'ERROR', 'SPEAKING']);

export function voiceReducer(state: VoiceState, event: VoiceEvent): VoiceState {
  switch (event.type) {
    case 'REQUEST_MIC':
      return REQUEST_MIC_FROM.has(state.status) ? { status: 'REQUESTING_MIC', error: null } : state;
    case 'START_RECORDING':
      return state.status === 'REQUESTING_MIC' ? { status: 'RECORDING', error: null } : state;
    case 'STOP_AND_PROCESS':
      return state.status === 'RECORDING' ? { status: 'PROCESSING', error: null } : state;
    case 'TEXT_SUBMIT':
      return TEXT_SUBMIT_FROM.has(state.status) ? { status: 'PROCESSING', error: null } : state;
    case 'RESPONSE_READY':
      return state.status === 'PROCESSING' ? { status: 'SPEAKING', error: null } : state;
    case 'SPEECH_END':
      return state.status === 'SPEAKING' ? { status: 'IDLE', error: null } : state;
    case 'SPEECH_UNSUPPORTED':
      return state.status === 'PROCESSING' ? { status: 'IDLE', error: null } : state;
    case 'FAIL':
      return state.status === 'ERROR' ? state : { status: 'ERROR', error: event.message };
    case 'RESET':
      return state.status === 'ERROR' ? { status: 'IDLE', error: null } : state;
    case 'END':
      return { status: 'IDLE', error: null };
    default:
      return state;
  }
}
