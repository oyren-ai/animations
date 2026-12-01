/**
 * Soundtrack for RingEscape2, made by the run:
 * - the music: a public-domain recording of Chopin's Nocturne Op. 9 No. 2 (see music.ts). Its volume
 *   follows the owner's rule: about 20 % while the ball is inside a ring; the moment it escapes, full
 *   volume, easing back down over 0.6 s, so a run of escapes lets the music swell;
 * - a small, soft, pitched tap for every bounce (notes of the E-flat major pentatonic, the key of the
 *   piece, from E-flat 4 to C 6), panned by x;
 * - a quiet glassy chime for escapes, E-flat 5 to G 6 only, rising and falling through the pentatonic
 *   inside a run and rate-limited there. No noise bursts, no shatter crash.
 * The music-free version of the clip (RingEscapeNocturneNoMusic) keeps the taps and chimes exactly and
 * drops the recording: see synthesizeRingEscape2Audio with `music` set to null.
 */
import { encodeStereoPcm16WavBytes } from "../shared/wav.ts";
import type { PcmStereo } from "./music.ts";
import { escapeRuns, RING_FPS, TOTAL_FRAMES, type RingTrace } from "./sim.ts";

export const SR = 48000;
export const QUIET_GAIN = 0.2;
export const LOUD_GAIN = 1.0;
export const EASE_SECONDS = 0.6;
export const ATTACK_SECONDS = 0.012;

const TAU = Math.PI * 2;
const midiHz = (m: number) => 440 * 2 ** ((m - 69) / 12);

/**
 * Music gain at time t: QUIET_GAIN inside a ring; at each escape it rises (12 ms ramp) to LOUD_GAIN and
 * eases back down over EASE_SECONDS along a cosine curve. A new escape before the ease ends lifts it again.
 */
export function musicGainAt(escapeTimes: readonly number[], t: number): number {
  let lo = 0;
  let hi = escapeTimes.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (escapeTimes[mid] <= t) lo = mid + 1;
    else hi = mid;
  }
  if (lo === 0) return QUIET_GAIN;
  const tau = t - escapeTimes[lo - 1];
  if (tau >= EASE_SECONDS) return QUIET_GAIN;
  let before = QUIET_GAIN;
  if (lo >= 2) {
    const prevTau = escapeTimes[lo - 1] - escapeTimes[lo - 2];
    if (prevTau < EASE_SECONDS) before = QUIET_GAIN + (LOUD_GAIN - QUIET_GAIN) * 0.5 * (1 + Math.cos((Math.PI * prevTau) / EASE_SECONDS));
  }
  const peak = tau < ATTACK_SECONDS ? before + (LOUD_GAIN - before) * (tau / ATTACK_SECONDS) : LOUD_GAIN;
  const ease = 0.5 * (1 + Math.cos((Math.PI * tau) / EASE_SECONDS));
  return QUIET_GAIN + (peak - QUIET_GAIN) * ease;
}

export type Stereo = { left: Float32Array; right: Float32Array };

function makeStereo(n: number): Stereo {
  return { left: new Float32Array(n), right: new Float32Array(n) };
}

function addSample(buf: Stereo, idx: number, v: number, pan: number): void {
  if (idx < 0 || idx >= buf.left.length) return;
  const p = Math.max(-1, Math.min(1, pan));
  buf.left[idx] += v * Math.cos(((p + 1) * Math.PI) / 4);
  buf.right[idx] += v * Math.sin(((p + 1) * Math.PI) / 4);
}

/** Soft felt tap: a sine with some octave (so a phone speaker carries it), 2 ms attack, short natural decay. */
export function addTap(buf: Stereo, t: number, hz: number, amp: number, pan: number): void {
  const start = Math.round(t * SR);
  const n = Math.round(0.35 * SR);
  for (let i = 0; i < n; i++) {
    const x = i / SR;
    const env = Math.min(1, i / 96) * Math.exp(-x * 16);
    const v = Math.sin(TAU * hz * x) + 0.32 * Math.sin(TAU * 2 * hz * x) * Math.exp(-x * 30);
    addSample(buf, start + i, amp * env * v, pan);
  }
}

/** Quiet glass chime: two soft partials with a long-ish decay. */
export function addChime(buf: Stereo, t: number, hz: number, amp: number, pan: number): void {
  const start = Math.round(t * SR);
  const n = Math.round(0.9 * SR);
  for (let i = 0; i < n; i++) {
    const x = i / SR;
    const env = Math.min(1, i / 48) * Math.exp(-x * 5.5);
    const v = Math.sin(TAU * hz * x) + 0.3 * Math.sin(TAU * hz * 2.0 * x) * Math.exp(-x * 9) + 0.12 * Math.sin(TAU * hz * 3.01 * x) * Math.exp(-x * 14);
    addSample(buf, start + i, amp * env * v, pan);
  }
}

/** E-flat major pentatonic (E-flat, F, G, B-flat, C), degree -> midi, from E-flat 4. */
const PENTA = [0, 2, 4, 7, 9];
export function pentaMidi(step: number): number {
  return 63 + PENTA[((step % 5) + 5) % 5] + 12 * Math.floor(step / 5);
}

/** Bounce taps use degrees 0..9 (E-flat 4 to C 6): the side of the field picks the note, gap ends sound an octave up. */
export function bounceMidi(x: number, y: number, kind: "wall" | "edge"): number {
  const sector = Math.min(4, Math.floor(((Math.atan2(y, x) + Math.PI) / TAU) * 5));
  return pentaMidi(sector + (kind === "edge" ? 5 : 0));
}

/** Escape chimes walk up and down degrees 5..12 (E-flat 5 to G 6) through a run. */
export const CHIME_LOW_STEP = 5;
export const CHIME_HIGH_STEP = 12;
export function chimeMidi(indexInRun: number): number {
  const span = CHIME_HIGH_STEP - CHIME_LOW_STEP;
  const p = indexInRun % (2 * span);
  return pentaMidi(CHIME_LOW_STEP + (p <= span ? p : 2 * span - p));
}
/** Inside a run, one chime every this many seconds at most. */
export const CHIME_MIN_GAP = 0.07;

export function addEventSounds(buf: Stereo, trace: RingTrace, sceneSeconds: number): void {
  for (const b of trace.bounces) {
    if (b.t >= sceneSeconds) break;
    addTap(buf, b.t, midiHz(bounceMidi(b.x, b.y, b.kind)), b.kind === "edge" ? 0.06 : 0.05, Math.max(-0.6, Math.min(0.6, b.x / 300)));
  }
  let ei = 0;
  for (const run of escapeRuns(trace.escapes)) {
    let lastChime = -Infinity;
    let s = 0;
    for (let i = 0; i < run.count; i++, ei++) {
      const e = trace.escapes[ei];
      if (e.t >= sceneSeconds) continue;
      if (e.t - lastChime < CHIME_MIN_GAP) continue;
      lastChime = e.t;
      // the first chime of a run is clear; the rest are a soft shimmer under the swelling music
      const amp = s === 0 ? 0.055 : 0.026;
      addChime(buf, e.t, midiHz(chimeMidi(s)), amp, Math.max(-0.6, Math.min(0.6, Math.cos(e.angle) * 0.6)));
      s++;
    }
  }
}

/**
 * Leveller for the recording: a smooth level follower and a gentle compressor (ratio above a threshold),
 * then make-up gain to a target RMS, so the quiet bars stay audible on a phone at the 20 % level. It only
 * narrows the dynamics; the notes are untouched. Peaks are left to the look-ahead limiter on the final
 * mix, which therefore only ever works while the music is loud.
 */
export type LevelOptions = { thresholdDb: number; ratio: number; releaseSeconds: number; targetRmsDb: number };
export const MUSIC_LEVEL: LevelOptions = { thresholdDb: -38, ratio: 3, releaseSeconds: 0.5, targetRmsDb: -14 };

/**
 * Look-ahead peak limiter, in place: the gain starts to fall `lookahead` seconds before a peak (a linear
 * ramp, no click), holds the peak at `ceilingDb`, then recovers exponentially over `release` seconds.
 * Returns the largest gain reduction in dB.
 */
export function limitPeaks(buf: Stereo, ceilingDb: number, lookahead = 0.005, release = 0.12): number {
  const n = buf.left.length;
  const ceiling = 10 ** (ceilingDb / 20);
  const la = Math.max(1, Math.round(lookahead * SR));
  const req = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const p = Math.max(Math.abs(buf.left[i]), Math.abs(buf.right[i]));
    req[i] = p > ceiling ? ceiling / p : 1;
  }
  // smallest required gain over the next `la` samples (monotonic deque)
  const ahead = new Float32Array(n);
  const dq = new Int32Array(n);
  let head = 0;
  let tail = 0;
  for (let i = n - 1; i >= 0; i--) {
    while (tail > head && req[dq[tail - 1]] >= req[i]) tail--;
    dq[tail++] = i;
    while (dq[head] > i + la) head++;
    ahead[i] = req[dq[head]];
  }
  // fall at once, recover slowly; then a moving average over `la` turns each fall into a ramp that
  // still reaches the required gain by the peak sample
  const rel = Math.exp(-1 / (release * SR));
  const env = new Float32Array(n);
  let g = 1;
  for (let i = 0; i < n; i++) {
    g = Math.min(ahead[i], 1 - (1 - g) * rel);
    env[i] = g;
  }
  let acc = 0;
  let minGain = 1;
  for (let i = 0; i < n; i++) {
    acc += env[i] - (i >= la ? env[i - la] : 1);
    if (acc > -1e-9) continue; // gain 1: leave the samples untouched
    const gain = (acc + la) / la;
    minGain = Math.min(minGain, gain);
    buf.left[i] *= gain;
    buf.right[i] *= gain;
  }
  return minGain < 1 ? -20 * Math.log10(minGain) : 0;
}

export function levelMusic(src: PcmStereo, n: number, o: LevelOptions = MUSIC_LEVEL): Stereo {
  const out = makeStereo(n);
  const att = Math.exp(-1 / (0.02 * SR));
  const rel = Math.exp(-1 / (o.releaseSeconds * SR));
  const thr = 10 ** (o.thresholdDb / 20);
  const slope = 1 - 1 / o.ratio;
  let env = 0;
  let sum = 0;
  for (let i = 0; i < n; i++) {
    const l = i < src.left.length ? src.left[i] : 0;
    const r = i < src.right.length ? src.right[i] : 0;
    const p = Math.sqrt(0.5 * (l * l + r * r));
    env = p > env ? att * env + (1 - att) * p : rel * env + (1 - rel) * p;
    const g = env > thr ? (thr / env) ** slope : 1;
    out.left[i] = l * g;
    out.right[i] = r * g;
    sum += 0.5 * (out.left[i] ** 2 + out.right[i] ** 2);
  }
  const rms = Math.sqrt(sum / n) || 1e-9;
  const makeup = 10 ** (o.targetRmsDb / 20) / rms;
  const fadeIn = Math.round(0.03 * SR);
  for (let i = 0; i < n; i++) {
    const f = (i < fadeIn ? i / fadeIn : 1) * makeup;
    out.left[i] *= f;
    out.right[i] *= f;
  }
  return out;
}

export type RingAudio = { wav: Uint8Array; peakDb: number; quietRmsDb: number; loudRmsDb: number; maxLimitDb: number };

/**
 * The mixed soundtrack as a 48 kHz stereo WAV. `music` is the recording; pass `null` for the music-free
 * bed (RingEscapeNocturneNoMusic): the music gain is then zero all the way through, so the file carries
 * only the bounce taps and the escape chimes, made by the same code at the same times and levels as in the
 * full mix, for a song added later inside Instagram or TikTok. With no music every sample counts as quiet
 * (`quietRmsDb` is then the level of the whole bed) and `loudRmsDb` has nothing to measure: -120 dB.
 */
export function synthesizeRingEscape2Audio(
  trace: RingTrace,
  music: PcmStereo | null,
  sceneSeconds: number,
  level: LevelOptions = MUSIC_LEVEL,
): RingAudio {
  if (music && music.sampleRate !== SR) throw new Error(`music must be ${SR} Hz (got ${music.sampleRate})`);
  const n = Math.round((TOTAL_FRAMES / RING_FPS) * SR);
  const mus = music ? levelMusic(music, n, level) : null;
  const sfx = makeStereo(n);
  addEventSounds(sfx, trace, sceneSeconds);
  const times = trace.escapes.map((e) => e.t);
  const out = makeStereo(n);
  let qSum = 0;
  let qN = 0;
  let lSum = 0;
  let lN = 0;
  for (let i = 0; i < n; i++) {
    const g = mus ? musicGainAt(times, i / SR) : 0;
    out.left[i] = (mus ? mus.left[i] * g : 0) + sfx.left[i];
    out.right[i] = (mus ? mus.right[i] * g : 0) + sfx.right[i];
    const e = 0.5 * (out.left[i] ** 2 + out.right[i] ** 2);
    if (g <= QUIET_GAIN + 1e-9) {
      qSum += e;
      qN++;
    } else if (g > 0.9) {
      lSum += e;
      lN++;
    }
  }
  // look-ahead limiter on the mix, 1.5 dB under full scale so inter-sample peaks stay under -1 dBTP
  const maxLimitDb = limitPeaks(out, MIX_CEILING_DB);
  let peak = 0;
  for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(out.left[i]), Math.abs(out.right[i]));
  const db = (x: number) => 10 * Math.log10(x || 1e-12);
  return {
    wav: encodeStereoPcm16WavBytes(out.left, out.right, SR),
    peakDb: 20 * Math.log10(peak || 1e-9),
    quietRmsDb: db(qSum / Math.max(1, qN)),
    loudRmsDb: db(lSum / Math.max(1, lN)),
    maxLimitDb,
  };
}

export const MIX_CEILING_DB = -1.5;
