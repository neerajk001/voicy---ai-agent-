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

  try {
    const metadata = await parseBuffer(
      bytes,
      { mimeType: baseMimeType(mime), size: bytes.length },
      { duration: true },
    );
    const duration = metadata.format.duration;
    if (typeof duration === 'number' && Number.isFinite(duration) && duration > maxSeconds + 0.5) {
      throw new HttpError(400, 'INVALID_INPUT', `Audio exceeds the ${maxSeconds} second limit`);
    }
  } catch (error) {
    if (error instanceof HttpError) {
      throw error;
    }
    // Some live MediaRecorder containers omit duration; byte/MIME limits still apply.
  }
}
