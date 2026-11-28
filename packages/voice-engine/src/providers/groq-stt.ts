import { EngineError } from '../errors.js';
import type { AudioInput, STTProvider, Transcription } from '../types.js';

export interface GroqTranscriptionResult {
  text: string;
}

export interface GroqTranscriptionClient {
  audio: {
    transcriptions: {
      create(
        body: {
          file: File;
          model: string;
          response_format: 'json';
          language?: string;
          temperature?: number;
        },
        options?: { signal?: AbortSignal },
      ): Promise<GroqTranscriptionResult>;
    };
  };
}

export interface GroqSpeechToTextOptions {
  client: GroqTranscriptionClient;
  model: string;
  language?: string;
}

const MIME_TO_FILENAME: Record<string, string> = {
  'audio/webm': 'turn.webm',
  'audio/ogg': 'turn.ogg',
  'audio/mp4': 'turn.mp4',
  'audio/wav': 'turn.wav',
  'audio/x-wav': 'turn.wav',
  'audio/aac': 'turn.aac',
  'audio/mpeg': 'turn.mp3',
};

export function baseMimeType(mime: string): string {
  return mime.split(';', 1)[0]?.trim().toLowerCase() ?? '';
}

export const SUPPORTED_AUDIO_MIME_TYPES: ReadonlySet<string> = new Set(
  Object.keys(MIME_TO_FILENAME),
);

export function filenameForMime(mime: string): string {
  const base = baseMimeType(mime);
  const filename = MIME_TO_FILENAME[base];
  if (!filename) {
    throw new EngineError('UNSUPPORTED_AUDIO', `Unsupported audio type: ${base || 'unknown'}`);
  }
  return filename;
}

export class GroqSpeechToTextProvider implements STTProvider {
  readonly mode = 'live' as const;
  private readonly client: GroqTranscriptionClient;
  private readonly model: string;
  private readonly language: string | undefined;

  constructor(options: GroqSpeechToTextOptions) {
    this.client = options.client;
    this.model = options.model;
    this.language = options.language;
  }

  async transcribe(input: AudioInput, signal: AbortSignal): Promise<Transcription> {
    const startedAt = performance.now();
    const file = new File([input.bytes], filenameForMime(input.mime), {
      type: baseMimeType(input.mime),
    });

    const result = await this.client.audio.transcriptions.create(
      {
        file,
        model: this.model,
        response_format: 'json',
        ...(this.language ? { language: this.language } : {}),
      },
      { signal },
    );

    const text = result.text?.trim() ?? '';
    if (text.length === 0) {
      throw new EngineError('NO_SPEECH', 'No speech detected in the audio');
    }

    return { text, latencyMs: Math.round(performance.now() - startedAt) };
  }
}
