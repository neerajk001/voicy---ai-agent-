import { describe, expect, it } from 'vitest';

import { initialVoiceState, voiceReducer, type VoiceEvent } from './voice-state';

function run(events: VoiceEvent[]) {
  return events.reduce(voiceReducer, initialVoiceState);
}

describe('voiceReducer', () => {
  it('walks the push-to-talk happy path', () => {
    const state = run([
      { type: 'REQUEST_MIC' },
      { type: 'START_RECORDING' },
      { type: 'STOP_AND_PROCESS' },
      { type: 'RESPONSE_READY' },
      { type: 'SPEECH_END' },
    ]);

    expect(state).toEqual({ status: 'IDLE', error: null });
  });

  it('records microphone denial as a recoverable error', () => {
    const denied = run([{ type: 'REQUEST_MIC' }, { type: 'FAIL', message: 'Permission denied' }]);
    expect(denied.status).toBe('ERROR');
    expect(denied.error).toBe('Permission denied');

    expect(run([{ type: 'FAIL', message: 'x' }, { type: 'RESET' }])).toEqual(initialVoiceState);
  });

  it('allows text submission from idle and while speaking', () => {
    expect(run([{ type: 'TEXT_SUBMIT' }]).status).toBe('PROCESSING');
    expect(
      run([{ type: 'TEXT_SUBMIT' }, { type: 'RESPONSE_READY' }, { type: 'TEXT_SUBMIT' }]).status,
    ).toBe('PROCESSING');
  });

  it('returns to idle when speech synthesis is unsupported', () => {
    const state = run([{ type: 'TEXT_SUBMIT' }, { type: 'SPEECH_UNSUPPORTED' }]);
    expect(state).toEqual(initialVoiceState);
  });

  it('ends a session from any state', () => {
    expect(run([{ type: 'REQUEST_MIC' }, { type: 'START_RECORDING' }, { type: 'END' }])).toEqual(
      initialVoiceState,
    );
  });

  it('ignores invalid transitions', () => {
    const recording = run([{ type: 'REQUEST_MIC' }, { type: 'START_RECORDING' }]);
    expect(voiceReducer(recording, { type: 'RESPONSE_READY' })).toBe(recording);
    expect(voiceReducer(initialVoiceState, { type: 'SPEECH_END' })).toBe(initialVoiceState);
  });

  it('only resets errors', () => {
    expect(run([{ type: 'REQUEST_MIC' }, { type: 'RESET' }]).status).toBe('REQUESTING_MIC');
  });
});
