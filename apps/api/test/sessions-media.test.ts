import { describe, expect, it } from 'vitest';

import { assertAudioWithinLimits } from '../src/modules/sessions/media.js';

function makeWav(seconds: number, sampleRate = 8_000): Buffer {
  const dataLength = Math.floor(sampleRate * seconds) * 2;
  const buffer = Buffer.alloc(44 + dataLength);
  buffer.write('RIFF', 0, 'ascii');
  buffer.writeUInt32LE(36 + dataLength, 4);
  buffer.write('WAVE', 8, 'ascii');
  buffer.write('fmt ', 12, 'ascii');
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(1, 22);
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(sampleRate * 2, 28);
  buffer.writeUInt16LE(2, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write('data', 36, 'ascii');
  buffer.writeUInt32LE(dataLength, 40);
  return buffer;
}

describe('assertAudioWithinLimits', () => {
  it('accepts audio whose signature, MIME and metadata duration agree', async () => {
    await expect(assertAudioWithinLimits(makeWav(0.5), 'audio/wav', 1)).resolves.toBeUndefined();
  });

  it('rejects a MIME and signature mismatch', async () => {
    await expect(assertAudioWithinLimits(makeWav(0.5), 'audio/webm', 1)).rejects.toMatchObject({
      code: 'INVALID_AUDIO',
      status: 422,
    });
  });

  it('rejects malformed files with a supported MIME', async () => {
    await expect(
      assertAudioWithinLimits(Buffer.from('not an audio file'), 'audio/wav', 1),
    ).rejects.toMatchObject({ code: 'INVALID_AUDIO', status: 422 });
  });

  it('rejects files without verifiable duration', async () => {
    await expect(
      assertAudioWithinLimits(Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0x00]), 'audio/webm', 30),
    ).rejects.toMatchObject({ code: 'INVALID_AUDIO', status: 422 });
  });

  it('rejects audio beyond the configured duration', async () => {
    await expect(assertAudioWithinLimits(makeWav(1.1), 'audio/wav', 1)).rejects.toMatchObject({
      code: 'AUDIO_TOO_LONG',
      status: 413,
    });
  });
});
