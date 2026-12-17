import { baseMimeType, SUPPORTED_AUDIO_MIME_TYPES } from '@voice/engine';
import { parseBuffer } from 'music-metadata';

import { HttpError } from '../../errors.js';

export async function assertAudioWithinLimits(
  bytes: Uint8Array,
  mime: string,
  maxSeconds: number,
): Promise<void> {
  if (!SUPPORTED_AUDIO_MIME_TYPES.has(baseMimeType(mime))) {
    throw new HttpError(415, 'UNSUPPORTED_AUDIO', 'Unsupported audio type');
  }
  if (bytes.length === 0) {
    throw new HttpError(422, 'NO_SPEECH', 'No speech detected');
  }

  const mimeType = baseMimeType(mime);
  const detectedType = detectAudioType(bytes);
  if (!detectedType || !mimeMatchesType(mimeType, detectedType)) {
    throw new HttpError(422, 'INVALID_AUDIO', 'Audio content does not match its declared type');
  }

  try {
    const metadata = await parseBuffer(bytes, { mimeType, size: bytes.length }, { duration: true });
    const duration = metadata.format.duration;
    if (typeof duration !== 'number' || !Number.isFinite(duration) || duration <= 0) {
      throw new HttpError(422, 'INVALID_AUDIO', 'Audio duration could not be verified');
    }
    if (duration > maxSeconds) {
      throw new HttpError(413, 'AUDIO_TOO_LONG', `Audio exceeds the ${maxSeconds} second limit`);
    }
  } catch (error) {
    if (error instanceof HttpError) {
      throw error;
    }
    throw new HttpError(422, 'INVALID_AUDIO', 'Audio could not be verified');
  }
}

type AudioType = 'webm' | 'ogg' | 'mp4' | 'wav' | 'aac' | 'mpeg';

function detectAudioType(bytes: Uint8Array): AudioType | null {
  if (hasAscii(bytes, 0, 'RIFF') && hasAscii(bytes, 8, 'WAVE')) {
    return 'wav';
  }
  if (bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) {
    return 'webm';
  }
  if (hasAscii(bytes, 0, 'OggS')) {
    return 'ogg';
  }
  if (hasAscii(bytes, 4, 'ftyp')) {
    return 'mp4';
  }
  if (bytes[0] === 0xff && ((bytes[1] ?? 0) & 0xf6) === 0xf0) {
    return 'aac';
  }
  if (
    hasAscii(bytes, 0, 'ID3') ||
    (bytes[0] === 0xff && ((bytes[1] ?? 0) & 0xe0) === 0xe0 && ((bytes[1] ?? 0) & 0x06) !== 0)
  ) {
    return 'mpeg';
  }
  return null;
}

function hasAscii(bytes: Uint8Array, offset: number, value: string): boolean {
  return [...value].every((character, index) => bytes[offset + index] === character.charCodeAt(0));
}

function mimeMatchesType(mime: string, type: AudioType): boolean {
  switch (mime) {
    case 'audio/webm':
      return type === 'webm';
    case 'audio/ogg':
      return type === 'ogg';
    case 'audio/mp4':
      return type === 'mp4';
    case 'audio/wav':
    case 'audio/x-wav':
      return type === 'wav';
    case 'audio/aac':
      return type === 'aac';
    case 'audio/mpeg':
      return type === 'mpeg';
    default:
      return false;
  }
}
