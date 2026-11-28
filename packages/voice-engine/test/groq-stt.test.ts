import { describe, expect, it } from 'vitest';

import {
  GroqSpeechToTextProvider,
  type GroqTranscriptionClient,
} from '../src/providers/groq-stt.js';

interface RecordedCall {
  body: Parameters<GroqTranscriptionClient['audio']['transcriptions']['create']>[0];
  signal: AbortSignal | undefined;
}

function fakeClient(text: string) {
  const calls: RecordedCall[] = [];
  const client: GroqTranscriptionClient = {
    audio: {
      transcriptions: {
        async create(body, options) {
          calls.push({ body, signal: options?.signal });
          return { text };
        },
      },
    },
  };
  return { client, calls };
}

const audio = { bytes: new Uint8Array([1, 2, 3, 4]), mime: 'audio/webm;codecs=opus' };

describe('GroqSpeechToTextProvider', () => {
  it('sends the transcription request with a correctly typed file', async () => {
    const { client, calls } = fakeClient(' What are your hours? ');
    const provider = new GroqSpeechToTextProvider({ client, model: 'whisper-test' });
    const controller = new AbortController();

    const result = await provider.transcribe(audio, controller.signal);

    expect(result.text).toBe('What are your hours?');
    const body = calls[0]?.body;
    expect(body?.model).toBe('whisper-test');
    expect(body?.response_format).toBe('json');
    expect(body?.file).toBeInstanceOf(File);
    expect(body?.file.name).toBe('turn.webm');
    expect(body?.file.type).toBe('audio/webm');
    expect(calls[0]?.signal).toBe(controller.signal);
  });

  it('maps empty transcription text to NO_SPEECH', async () => {
    const { client } = fakeClient('   ');
    const provider = new GroqSpeechToTextProvider({ client, model: 'whisper-test' });

    await expect(provider.transcribe(audio, new AbortController().signal)).rejects.toMatchObject({
      code: 'NO_SPEECH',
    });
  });

  it('rejects unsupported audio formats before calling the provider', async () => {
    const { client, calls } = fakeClient('unused');
    const provider = new GroqSpeechToTextProvider({ client, model: 'whisper-test' });

    await expect(
      provider.transcribe(
        { bytes: new Uint8Array([1]), mime: 'audio/flac' },
        new AbortController().signal,
      ),
    ).rejects.toMatchObject({ code: 'UNSUPPORTED_AUDIO' });
    expect(calls).toHaveLength(0);
  });
});
