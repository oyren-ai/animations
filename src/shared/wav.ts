/**
 * Dependency-free PCM16 RIFF/WAVE encoders that run identically in Node and browser runtimes
 * without requiring Node's `Buffer` global.
 */

function writeAscii(bytes: Uint8Array, offset: number, text: string): void {
  for (let i = 0; i < text.length; i++) {
    bytes[offset + i] = text.charCodeAt(i) & 0xff;
  }
}

function clampUnit(value: number): number {
  return value < -1 ? -1 : value > 1 ? 1 : value;
}

function writePcm16Header(
  bytes: Uint8Array,
  view: DataView,
  channels: 1 | 2,
  sampleRate: number,
  dataBytes: number,
): void {
  const blockAlign = channels * 2;
  writeAscii(bytes, 0, "RIFF");
  view.setUint32(4, 36 + dataBytes, true);
  writeAscii(bytes, 8, "WAVEfmt ");
  view.setUint32(16, 16, true); // PCM fmt chunk size
  view.setUint16(20, 1, true); // AudioFormat = 1 (PCM)
  view.setUint16(22, channels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true); // BitsPerSample = 16
  writeAscii(bytes, 36, "data");
  view.setUint32(40, dataBytes, true);
}

/** Encode a mono Float32Array (`[-1, 1]`) as a 16-bit PCM WAV (`Uint8Array`). */
export function encodeMonoPcm16WavBytes(samples: Float32Array, sampleRate: number): Uint8Array {
  const sampleCount = samples.length;
  const dataBytes = sampleCount * 2;
  const wav = new Uint8Array(44 + dataBytes);
  const view = new DataView(wav.buffer, wav.byteOffset, wav.byteLength);
  writePcm16Header(wav, view, 1, sampleRate, dataBytes);
  for (let i = 0; i < sampleCount; i++) {
    view.setInt16(44 + i * 2, Math.round(clampUnit(samples[i]) * 32767), true);
  }
  return wav;
}

/** Encode a stereo pair of equal-length Float32Arrays (`[-1, 1]`) as an interleaved 16-bit PCM WAV (`Uint8Array`). */
export function encodeStereoPcm16WavBytes(
  left: Float32Array,
  right: Float32Array,
  sampleRate: number,
): Uint8Array {
  if (left.length !== right.length) {
    throw new RangeError(`Channel length mismatch: left=${left.length}, right=${right.length}`);
  }
  const sampleCount = left.length;
  const dataBytes = sampleCount * 4;
  const wav = new Uint8Array(44 + dataBytes);
  const view = new DataView(wav.buffer, wav.byteOffset, wav.byteLength);
  writePcm16Header(wav, view, 2, sampleRate, dataBytes);
  for (let i = 0; i < sampleCount; i++) {
    const offset = 44 + i * 4;
    view.setInt16(offset, Math.round(clampUnit(left[i]) * 32767), true);
    view.setInt16(offset + 2, Math.round(clampUnit(right[i]) * 32767), true);
  }
  return wav;
}

/** Node `Buffer` view over a zero-copy `Uint8Array` WAV payload (for Node asset scripts and tests). */
export function asNodeBuffer(bytes: Uint8Array): Buffer {
  return Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
}
