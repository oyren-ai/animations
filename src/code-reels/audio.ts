import { VIDEO } from "../settings.ts";
import { encodeStereoPcm16WavBytes } from "../shared/wav.ts";
import type { CodeReelAudioResult } from "./types.ts";

export const CODE_REEL_SR = 48000;
const SAMPLES_PER_FRAME = CODE_REEL_SR / VIDEO.fps;

export interface StereoCanvas {
  readonly left: Float32Array;
  readonly right: Float32Array;
  readonly sampleRate: number;
  readonly totalSamples: number;
}

export function createStereoCanvas(totalFrames: number): StereoCanvas {
  const totalSamples = Math.round(totalFrames * SAMPLES_PER_FRAME);
  return {
    left: new Float32Array(totalSamples),
    right: new Float32Array(totalSamples),
    sampleRate: CODE_REEL_SR,
    totalSamples,
  };
}

function panGains(pan: number): [number, number] {
  const clamped = Math.max(-1, Math.min(1, pan));
  const angle = (clamped + 1) * Math.PI * 0.25;
  return [Math.cos(angle), Math.sin(angle)];
}

/** Warm marimba / bell ping panned in stereo. */
export function addBellPing(
  buf: StereoCanvas,
  timeSec: number,
  freqHz: number,
  amp: number,
  pan = 0,
  decaySec = 0.24,
): void {
  const start = Math.round(timeSec * buf.sampleRate);
  const count = Math.round(Math.min(decaySec * 3.5, 1.2) * buf.sampleRate);
  if (start >= buf.totalSamples || count <= 0) return;
  const [gL, gR] = panGains(pan);
  const w1 = 2 * Math.PI * freqHz;
  const w2 = 2 * Math.PI * freqHz * 2.0;
  const w3 = 2 * Math.PI * freqHz * 3.01;
  const attackSamples = Math.max(1, Math.round(0.003 * buf.sampleRate));

  for (let i = 0; i < count; i++) {
    const idx = start + i;
    if (idx < 0 || idx >= buf.totalSamples) continue;
    const t = i / buf.sampleRate;
    const att = i < attackSamples ? i / attackSamples : 1;
    const env = att * Math.exp(-t / decaySec);
    const sig =
      (Math.sin(w1 * t) + 0.32 * Math.sin(w2 * t) * Math.exp(-t * 14) + 0.12 * Math.sin(w3 * t) * Math.exp(-t * 28)) *
      amp *
      env;
    buf.left[idx] += sig * gL;
    buf.right[idx] += sig * gR;
  }
}

/** Crisp tactile wooden/mechanical click or tick. */
export function addMechanicalTick(
  buf: StereoCanvas,
  timeSec: number,
  freqHz: number,
  amp: number,
  pan = 0,
): void {
  const start = Math.round(timeSec * buf.sampleRate);
  const count = Math.round(0.055 * buf.sampleRate);
  if (start >= buf.totalSamples) return;
  const [gL, gR] = panGains(pan);
  for (let i = 0; i < count; i++) {
    const idx = start + i;
    if (idx < 0 || idx >= buf.totalSamples) continue;
    const t = i / buf.sampleRate;
    const env = Math.min(1, t / 0.0012) * Math.exp(-t * 75);
    const sig = (Math.sin(2 * Math.PI * freqHz * t) + 0.45 * Math.sin(2 * Math.PI * freqHz * 2.4 * t)) * amp * env;
    buf.left[idx] += sig * gL;
    buf.right[idx] += sig * gR;
  }
}

/** Heavy sub-bass smash / rejection thud with downward pitch sweep. */
export function addImpactBoom(
  buf: StereoCanvas,
  timeSec: number,
  startHz: number,
  endHz: number,
  amp: number,
  pan = 0,
  durationSec = 0.42,
): void {
  const start = Math.round(timeSec * buf.sampleRate);
  const count = Math.round(durationSec * buf.sampleRate);
  if (start >= buf.totalSamples) return;
  const [gL, gR] = panGains(pan);
  let phase = 0;
  for (let i = 0; i < count; i++) {
    const idx = start + i;
    if (idx < 0 || idx >= buf.totalSamples) continue;
    const t = i / buf.sampleRate;
    const f = endHz + (startHz - endHz) * Math.exp(-t * 16);
    phase += (2 * Math.PI * f) / buf.sampleRate;
    const env = Math.min(1, t / 0.004) * Math.exp(-t / (durationSec * 0.34));
    const sig = (Math.sin(phase) + 0.35 * Math.sin(phase * 2) * Math.exp(-t * 22)) * amp * env;
    buf.left[idx] += sig * gL;
    buf.right[idx] += sig * gR;
  }
}

/** Warm resolving chord on victory/payoff. */
export function addPayoffChord(
  buf: StereoCanvas,
  timeSec: number,
  freqs: readonly number[],
  amp = 0.22,
  durationSec = 2.1,
): void {
  for (let n = 0; n < freqs.length; n++) {
    const pan = freqs.length > 1 ? -0.45 + (0.9 * n) / (freqs.length - 1) : 0;
    addBellPing(buf, timeSec + n * 0.045, freqs[n], amp / Math.sqrt(freqs.length), pan, durationSec * 0.45);
  }
}

/** Soft-saturate and normalize stereo buffer with headroom ceiling (<= -1.8 dBTP) and encode PCM16 WAV. */
export function finalizeCodeReelWav(buf: StereoCanvas): CodeReelAudioResult {
  const ceiling = 0.81; // ~ -1.83 dBFS
  const { left, right, totalSamples } = buf;

  // Gentle soft-clip safety pass
  let rawPeak = 0;
  for (let i = 0; i < totalSamples; i++) {
    const l = Math.tanh(left[i] * 1.1) / 1.1;
    const r = Math.tanh(right[i] * 1.1) / 1.1;
    left[i] = l;
    right[i] = r;
    const m = Math.max(Math.abs(l), Math.abs(r));
    if (m > rawPeak) rawPeak = m;
  }

  const gain = rawPeak > 1e-6 ? Math.min(1.4, ceiling / rawPeak) : 1;
  let peak = 0;
  let sumSq = 0;
  const fadeOut = Math.round(0.08 * buf.sampleRate);
  for (let i = 0; i < totalSamples; i++) {
    const tail = i > totalSamples - fadeOut ? (totalSamples - i) / fadeOut : 1;
    const l = Math.max(-ceiling, Math.min(ceiling, left[i] * gain * tail));
    const r = Math.max(-ceiling, Math.min(ceiling, right[i] * gain * tail));
    left[i] = l;
    right[i] = r;
    const m = Math.max(Math.abs(l), Math.abs(r));
    if (m > peak) peak = m;
    sumSq += (l * l + r * r) * 0.5;
  }

  const rms = Math.sqrt(sumSq / Math.max(1, totalSamples));
  const peakDb = peak > 1e-9 ? 20 * Math.log10(peak) : -120;
  const rmsDb = rms > 1e-9 ? 20 * Math.log10(rms) : -120;
  const wav = encodeStereoPcm16WavBytes(left, right, buf.sampleRate);
  return { wav, peakDb, rmsDb };
}
