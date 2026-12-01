/**
 * Frame features of a recording, for the cue detection in cues.ts:
 * - loudness: RMS level (dBFS) of every hop (HOP samples, a 2 x HOP window centred on the hop);
 * - flux: spectral flux on a log-compressed magnitude spectrum (how much new sound starts in each hop);
 * - onsets: peaks of the flux above a moving median (note and chord attacks);
 * - chroma: energy per pitch class over the whole recording, for the key of the event sounds.
 * Pure functions of the samples: no randomness, no times from anywhere but the audio.
 */
import { fft, hann } from "./fft.ts";

export type Features = {
  sampleRate: number;
  /** seconds per hop */
  hopSec: number;
  /** RMS level of each hop in dBFS (floor -120) */
  rmsDb: Float32Array;
  /** spectral flux of each hop (log-magnitude, positive changes only) */
  flux: Float32Array;
  /**
   * spectral flatness of each hop between 100 Hz and 8 kHz (geometric over arithmetic mean of the power):
   * near 0 for notes and chords, high (0.3 and up) for noise such as applause or hiss
   */
  flatness: Float32Array;
  /** onset times (s) and their strengths (flux above the local median) */
  onsets: { t: number; strength: number }[];
  /** total energy per pitch class (C = 0) between 65 Hz and 2.1 kHz, over the whole input */
  chroma: Float64Array;
  /** length of the input (s) */
  duration: number;
};

export const DB_FLOOR = -120;

export function toDb(meanSquare: number): number {
  return meanSquare > 1e-12 ? 10 * Math.log10(meanSquare) : DB_FLOOR;
}

/** Hop size for a sample rate: about 21 ms (1024 samples at 48 kHz). */
export function hopFor(sampleRate: number): number {
  return Math.max(64, Math.round((1024 * sampleRate) / 48000));
}

function median(values: Float32Array, from: number, to: number, scratch: Float64Array): number {
  let n = 0;
  for (let i = Math.max(0, from); i < Math.min(values.length, to); i++) scratch[n++] = values[i];
  if (n === 0) return 0;
  const s = scratch.subarray(0, n).sort();
  return n % 2 ? s[(n - 1) >> 1] : 0.5 * (s[n / 2 - 1] + s[n / 2]);
}

export type FeatureOptions = {
  /** onset threshold: flux must exceed median * ratio + delta (delta relative to the 95th percentile of the flux) */
  onsetRatio?: number;
  onsetDelta?: number;
  /** two onsets at least this far apart (s) */
  onsetMinGap?: number;
};

export function extractFeatures(mono: Float32Array, sampleRate: number, o: FeatureOptions = {}): Features {
  const hop = hopFor(sampleRate);
  const win = 2 * hop;
  let size = 1;
  while (size < win) size <<= 1;
  const nHops = Math.max(1, Math.ceil(mono.length / hop));
  const rmsDb = new Float32Array(nHops);
  const flux = new Float32Array(nHops);
  const flatness = new Float32Array(nHops);
  const w = hann(win);
  const re = new Float64Array(size);
  const im = new Float64Array(size);
  const binHz = sampleRate / size;
  const loBin = Math.max(1, Math.floor(30 / binHz));
  const hiBin = Math.min(size / 2 - 1, Math.ceil(8000 / binHz));
  const flatLo = Math.max(1, Math.floor(100 / binHz));
  let prev = new Float64Array(size / 2);
  let cur = new Float64Array(size / 2);
  const chroma = new Float64Array(12);
  // pitch class of every bin in the chroma band (65 Hz to 2.1 kHz: C2 to C7)
  const pcOfBin = new Int8Array(size / 2).fill(-1);
  for (let k = 1; k < size / 2; k++) {
    const hz = k * binHz;
    if (hz < 65 || hz > 2100) continue;
    const midi = 69 + 12 * Math.log2(hz / 440);
    pcOfBin[k] = ((Math.round(midi) % 12) + 12) % 12;
  }
  for (let h = 0; h < nHops; h++) {
    const centre = h * hop + hop / 2;
    const start = Math.round(centre - win / 2);
    let sum = 0;
    for (let i = 0; i < size; i++) {
      const j = start + i;
      const v = i < win && j >= 0 && j < mono.length ? mono[j] : 0;
      if (i < win) sum += v * v;
      re[i] = v * (i < win ? w[i] : 0);
      im[i] = 0;
    }
    rmsDb[h] = toDb(sum / win);
    fft(re, im);
    let f = 0;
    let logSum = 0;
    let linSum = 0;
    for (let k = 1; k < size / 2; k++) {
      const mag = Math.hypot(re[k], im[k]);
      cur[k] = Math.log1p(1000 * mag);
      if (k >= loBin && k <= hiBin) {
        const d = cur[k] - prev[k];
        if (d > 0) f += d;
      }
      if (k >= flatLo && k <= hiBin) {
        const pw = mag * mag + 1e-20;
        logSum += Math.log(pw);
        linSum += pw;
      }
      const pc = pcOfBin[k];
      if (pc >= 0) chroma[pc] += mag * mag;
    }
    flux[h] = f;
    const nb = hiBin - flatLo + 1;
    flatness[h] = linSum > 1e-18 * nb ? Math.exp(logSum / nb) / (linSum / nb) : 1;
    const t = prev;
    prev = cur;
    cur = t;
  }
  flux[0] = 0;

  // onsets: local maxima of the flux above a moving median (about 0.5 s each side)
  const ratio = o.onsetRatio ?? 1.5;
  const sorted = Float64Array.from(flux).sort();
  const p95 = sorted[Math.min(sorted.length - 1, Math.floor(0.95 * sorted.length))] || 1e-9;
  const delta = (o.onsetDelta ?? 0.08) * p95;
  const minGapHops = Math.max(1, Math.round((o.onsetMinGap ?? 0.05) / (hop / sampleRate)));
  const half = Math.max(2, Math.round(0.5 / (hop / sampleRate)));
  const scratch = new Float64Array(2 * half + 2);
  const onsets: { t: number; strength: number }[] = [];
  let last = -Infinity;
  for (let h = 1; h < nHops - 1; h++) {
    if (flux[h] < flux[h - 1] || flux[h] < flux[h + 1]) continue;
    let isMax = true;
    for (let d = 1; d <= 2 && isMax; d++) {
      if ((h - d >= 0 && flux[h - d] > flux[h]) || (h + d < nHops && flux[h + d] > flux[h])) isMax = false;
    }
    if (!isMax) continue;
    const thr = median(flux, h - half, h + half + 1, scratch) * ratio + delta;
    if (flux[h] <= thr) continue;
    if (h - last < minGapHops) {
      // keep the stronger of two onsets that are too close
      const prevOnset = onsets[onsets.length - 1];
      if (prevOnset && flux[h] - thr > prevOnset.strength) {
        prevOnset.t = (h * hop + hop / 2) / sampleRate;
        prevOnset.strength = flux[h] - thr;
        last = h;
      }
      continue;
    }
    onsets.push({ t: (h * hop + hop / 2) / sampleRate, strength: flux[h] - thr });
    last = h;
  }
  return { sampleRate, hopSec: hop / sampleRate, rmsDb, flux, flatness, onsets, chroma, duration: mono.length / sampleRate };
}

/** Energy mean of the RMS levels (dB) of hops [from, to), in dB. */
export function meanDb(rmsDb: Float32Array, from: number, to: number): number {
  let s = 0;
  let n = 0;
  for (let i = Math.max(0, from); i < Math.min(rmsDb.length, to); i++) {
    s += 10 ** (rmsDb[i] / 10);
    n++;
  }
  return n ? toDb(s / n) : DB_FLOOR;
}

/** Centred moving energy average of the hop levels over `seconds`, in dB. */
export function smoothDb(f: Pick<Features, "rmsDb" | "hopSec">, seconds: number): Float32Array {
  const n = f.rmsDb.length;
  const half = Math.max(0, Math.round(seconds / f.hopSec / 2));
  const lin = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) lin[i + 1] = lin[i] + 10 ** (f.rmsDb[i] / 10);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - half);
    const b = Math.min(n, i + half + 1);
    out[i] = toDb((lin[b] - lin[a]) / (b - a));
  }
  return out;
}

/**
 * Pitch-class energy of samples [from, to) with an 8192-point FFT (6 Hz bins at 48 kHz, fine enough to tell
 * neighbouring semitones apart down to about 110 Hz), counting only bins within 35 cents of a semitone.
 */
export function chromaOf(mono: Float32Array, sampleRate: number, fromSec = 0, toSec = mono.length / sampleRate): Float64Array {
  const size = 8192;
  const hop = 4096;
  const w = hann(size);
  const re = new Float64Array(size);
  const im = new Float64Array(size);
  const chroma = new Float64Array(12);
  const binHz = sampleRate / size;
  const pcOfBin = new Int8Array(size / 2).fill(-1);
  for (let k = 1; k < size / 2; k++) {
    const hz = k * binHz;
    if (hz < 110 || hz > 4200) continue;
    const midi = 69 + 12 * Math.log2(hz / 440);
    if (Math.abs(midi - Math.round(midi)) > 0.35) continue;
    pcOfBin[k] = ((Math.round(midi) % 12) + 12) % 12;
  }
  const a = Math.max(0, Math.round(fromSec * sampleRate));
  const b = Math.min(mono.length, Math.round(toSec * sampleRate));
  for (let s = a; s + size <= b; s += hop) {
    for (let i = 0; i < size; i++) {
      re[i] = mono[s + i] * w[i];
      im[i] = 0;
    }
    fft(re, im);
    for (let k = 1; k < size / 2; k++) {
      const pc = pcOfBin[k];
      if (pc >= 0) chroma[pc] += Math.hypot(re[k], im[k]);
    }
  }
  return chroma;
}

/**
 * Beat tracking by dynamic programming (Ellis 2007): the tempo from the autocorrelation of the onset
 * envelope (60 to 200 beats per minute, leaning towards 120), then the best chain of beats that sits on
 * strong onsets and keeps that spacing. Returns beat times (s) and the tempo (beats per minute).
 */
export function trackBeats(f: Pick<Features, "flux" | "hopSec">, fromSec: number, toSec: number): { beats: number[]; bpm: number } {
  const h0 = Math.max(0, Math.floor(fromSec / f.hopSec));
  const h1 = Math.min(f.flux.length, Math.ceil(toSec / f.hopSec));
  const n = h1 - h0;
  if (n < 16) return { beats: [], bpm: 0 };
  // onset envelope: flux minus its local mean, half-wave rectified, normalised
  const env = new Float64Array(n);
  const half = Math.max(1, Math.round(0.25 / f.hopSec));
  let sum = 0;
  let sq = 0;
  for (let i = 0; i < n; i++) {
    let m = 0;
    let c = 0;
    for (let j = Math.max(0, i - half); j <= Math.min(n - 1, i + half); j++) {
      m += f.flux[h0 + j];
      c++;
    }
    env[i] = Math.max(0, f.flux[h0 + i] - m / c);
    sum += env[i];
    sq += env[i] * env[i];
  }
  const sd = Math.sqrt(Math.max(1e-12, sq / n - (sum / n) ** 2));
  for (let i = 0; i < n; i++) env[i] /= sd;
  // tempo
  const minLag = Math.max(1, Math.round(0.3 / f.hopSec));
  const maxLag = Math.min(n - 1, Math.round(1.0 / f.hopSec));
  let bestLag = Math.round(0.5 / f.hopSec);
  let bestScore = -Infinity;
  for (let lag = minLag; lag <= maxLag; lag++) {
    let ac = 0;
    for (let i = lag; i < n; i++) ac += env[i] * env[i - lag];
    ac /= n - lag;
    const w = Math.exp(-0.5 * (Math.log2((lag * f.hopSec) / 0.5) / 1.0) ** 2);
    if (ac * w > bestScore) {
      bestScore = ac * w;
      bestLag = lag;
    }
  }
  // dynamic programming over beat positions
  const P = bestLag;
  const alpha = 100;
  const score = new Float64Array(n);
  const back = new Int32Array(n).fill(-1);
  for (let i = 0; i < n; i++) {
    let best = 0;
    let arg = -1;
    for (let j = i - 2 * P; j <= i - Math.round(P / 2); j++) {
      if (j < 0) continue;
      const pen = alpha * Math.log((i - j) / P) ** 2;
      const v = score[j] - pen;
      if (v > best || arg < 0) {
        best = v;
        arg = j;
      }
    }
    score[i] = env[i] + (arg >= 0 ? Math.max(0, best) : 0);
    back[i] = arg >= 0 && best > 0 ? arg : -1;
  }
  let end = n - 1;
  for (let i = Math.max(0, n - P); i < n; i++) if (score[i] > score[end]) end = i;
  const beats: number[] = [];
  for (let i = end; i >= 0; i = back[i]) {
    beats.push((h0 + i) * f.hopSec + f.hopSec / 2);
    if (back[i] < 0) break;
  }
  beats.reverse();
  return { beats, bpm: 60 / (P * f.hopSec) };
}

/** Onsets per second in a centred window of `seconds`, per hop. */
export function onsetDensity(f: Pick<Features, "onsets" | "hopSec" | "rmsDb">, seconds: number): Float32Array {
  const n = f.rmsDb.length;
  const counts = new Float64Array(n + 1);
  for (const o of f.onsets) {
    const h = Math.min(n - 1, Math.max(0, Math.floor(o.t / f.hopSec)));
    counts[h + 1] += 1;
  }
  for (let i = 0; i < n; i++) counts[i + 1] += counts[i];
  const half = Math.max(1, Math.round(seconds / f.hopSec / 2));
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - half);
    const b = Math.min(n, i + half + 1);
    out[i] = (counts[b] - counts[a]) / ((b - a) * f.hopSec);
  }
  return out;
}
