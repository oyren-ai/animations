/**
 * PCM helpers for the ring escape, version 3: a RIFF/WAVE reader for the formats ffmpeg writes when it
 * decodes the supplied track (16, 24 or 32 bit integer, 32 or 64 bit float; any channel count, folded to
 * stereo), and a mono mix for the analysis. No Node APIs: runs the same in Node and in tests.
 */

export type Pcm = { left: Float32Array; right: Float32Array; sampleRate: number };

export function readWav(bytes: Uint8Array): Pcm {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const tag = (o: number) => String.fromCharCode(bytes[o], bytes[o + 1], bytes[o + 2], bytes[o + 3]);
  if (bytes.length < 12 || tag(0) !== "RIFF" || tag(8) !== "WAVE") throw new Error("not a RIFF/WAVE file");
  let off = 12;
  let format = 0;
  let channels = 0;
  let sampleRate = 0;
  let bits = 0;
  while (off + 8 <= bytes.length) {
    const id = tag(off);
    const size = view.getUint32(off + 4, true);
    const body = off + 8;
    if (id === "fmt ") {
      format = view.getUint16(body, true);
      channels = view.getUint16(body + 2, true);
      sampleRate = view.getUint32(body + 4, true);
      bits = view.getUint16(body + 14, true);
      if (format === 0xfffe && size >= 40) format = view.getUint16(body + 24, true); // WAVE_FORMAT_EXTENSIBLE subformat
      const ok = (format === 1 && [16, 24, 32].includes(bits)) || (format === 3 && (bits === 32 || bits === 64));
      if (!ok) throw new Error(`unsupported WAV sample format ${format}/${bits} bit`);
      if (channels < 1) throw new Error("WAV with no channels");
    } else if (id === "data") {
      if (!channels) throw new Error("WAV data before fmt");
      const bytesPer = bits / 8;
      // ffmpeg writes 0xFFFFFFFF as the size when it streams to a pipe: read to the end then
      const avail = size === 0xffffffff ? bytes.length - body : Math.min(size, bytes.length - body);
      const frames = Math.floor(avail / (bytesPer * channels));
      const read = (o: number): number => {
        if (format === 3) return bits === 32 ? view.getFloat32(o, true) : view.getFloat64(o, true);
        if (bits === 16) return view.getInt16(o, true) / 32768;
        if (bits === 24) {
          const v = bytes[o] | (bytes[o + 1] << 8) | (bytes[o + 2] << 16);
          return ((v << 8) >> 8) / 8388608;
        }
        return view.getInt32(o, true) / 2147483648;
      };
      const left = new Float32Array(frames);
      const right = new Float32Array(frames);
      const stride = bytesPer * channels;
      for (let i = 0; i < frames; i++) {
        const o = body + i * stride;
        left[i] = read(o);
        right[i] = channels > 1 ? read(o + bytesPer) : left[i];
      }
      return { left, right, sampleRate };
    }
    off = body + size + (size % 2);
  }
  throw new Error("WAV has no data chunk");
}

export function monoOf(p: Pcm): Float32Array {
  const n = p.left.length;
  const m = new Float32Array(n);
  for (let i = 0; i < n; i++) m[i] = 0.5 * (p.left[i] + p.right[i]);
  return m;
}

/** Samples [from, to) of a recording as a new Pcm (zero-padded past its end). */
export function slicePcm(p: Pcm, fromSec: number, toSec: number): Pcm {
  const a = Math.round(fromSec * p.sampleRate);
  const b = Math.round(toSec * p.sampleRate);
  const n = Math.max(0, b - a);
  const left = new Float32Array(n);
  const right = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const j = a + i;
    if (j >= 0 && j < p.left.length) {
      left[i] = p.left[j];
      right[i] = p.right[j];
    }
  }
  return { left, right, sampleRate: p.sampleRate };
}
