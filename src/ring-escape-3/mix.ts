/**
 * Soundtrack of the ring escape, version 3, made by the run:
 * - the supplied music, levelled as in version 2 (a gentle compressor so quiet bars stay audible at 20 %),
 *   at about 20 % while the ball is inside a ring; at every escape it reaches full volume within 12 ms and
 *   eases back over 0.6 s (the owner's rule; both are preset knobs). Once the last ring has broken the ball
 *   is inside nothing, so the music plays at full volume to the end of the last chord;
 * - a soft tap for every bounce and a quiet chime for escapes, on the major pentatonic of the track's key
 *   (detected from the audio, see cues.ts), so they sit inside the music whatever the track;
 * - one look-ahead limiter on the final mix (peaks at -1.5 dBFS).
 * Loudness is measured with the K-weighting of ITU-R BS.1770 (ungated), so "quieter" means quieter to an ear.
 */
import { addChime, addTap, levelMusic, limitPeaks, MIX_CEILING_DB, MUSIC_LEVEL, SR, type Stereo } from "../ring-escape-2/audio.ts";
import { encodeStereoPcm16WavBytes } from "../shared/wav.ts";
import type { Pcm } from "./pcm.ts";
import { runsOf, type RingTrace } from "./sim.ts";

export { SR };

export type Envelope = { quietGain: number; easeSeconds: number; attackSeconds: number };
export const ATTACK_SECONDS = 0.012;

/**
 * Music gain at time t. `escapeTimes` sorted. `freeFrom`: the moment the last ring broke (null if rings are
 * left); from then on the ball is inside nothing and the music is at full volume.
 */
export function musicGain(escapeTimes: readonly number[], t: number, env: Envelope, freeFrom: number | null = null): number {
  if (freeFrom !== null && t >= freeFrom) return 1;
  let lo = 0;
  let hi = escapeTimes.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (escapeTimes[mid] <= t) lo = mid + 1;
    else hi = mid;
  }
  const q = env.quietGain;
  if (lo === 0) return q;
  const tau = t - escapeTimes[lo - 1];
  if (tau >= env.easeSeconds) return q;
  let before = q;
  if (lo >= 2) {
    const prevTau = escapeTimes[lo - 1] - escapeTimes[lo - 2];
    if (prevTau < env.easeSeconds) before = q + (1 - q) * 0.5 * (1 + Math.cos((Math.PI * prevTau) / env.easeSeconds));
  }
  const peak = tau < env.attackSeconds ? before + (1 - before) * (tau / env.attackSeconds) : 1;
  return q + (peak - q) * 0.5 * (1 + Math.cos((Math.PI * tau) / env.easeSeconds));
}

const PENTA = [0, 2, 4, 7, 9];
const midiHz = (m: number) => 440 * 2 ** ((m - 69) / 12);

/** Pitch class the event sounds are built on: the tonic of a major key, the relative major of a minor one. */
export function pentaBase(tonic: number, mode: "major" | "minor"): number {
  return (tonic + (mode === "minor" ? 3 : 0)) % 12;
}

/** Degree `step` of the major pentatonic on `basePc`, from that note in octave 4 (E-flat: 63, as version 2). */
export function pentaMidiIn(step: number, basePc: number): number {
  return 60 + basePc + PENTA[((step % 5) + 5) % 5] + 12 * Math.floor(step / 5);
}

/** Bounce taps: degrees 0 to 9; the side of the field picks the note, gap ends sound an octave up. */
export function bounceMidiIn(x: number, y: number, kind: "wall" | "edge", basePc: number): number {
  const sector = Math.min(4, Math.floor(((Math.atan2(y, x) + Math.PI) / (2 * Math.PI)) * 5));
  return pentaMidiIn(sector + (kind === "edge" ? 5 : 0), basePc);
}

/** Escape chimes walk up and down degrees 5 to 12 through a burst. */
export function chimeMidiIn(indexInRun: number, basePc: number): number {
  const lo = 5;
  const span = 7;
  const p = indexInRun % (2 * span);
  return pentaMidiIn(lo + (p <= span ? p : 2 * span - p), basePc);
}

/** Inside a burst, one chime every this many seconds at most. */
export const CHIME_MIN_GAP = 0.07;

export function addEventSounds(buf: Stereo, trace: RingTrace, sceneSec: number, basePc: number): void {
  for (const b of trace.bounces) {
    if (b.t >= sceneSec) break;
    addTap(buf, b.t, midiHz(bounceMidiIn(b.x, b.y, b.kind, basePc)), b.kind === "edge" ? 0.06 : 0.05, Math.max(-0.6, Math.min(0.6, b.x / 300)));
  }
  let ei = 0;
  for (const run of runsOf(trace.escapes, 0.3)) {
    let lastChime = -Infinity;
    let s = 0;
    for (let i = 0; i < run.count; i++, ei++) {
      const e = trace.escapes[ei];
      if (e.t >= sceneSec || e.t - lastChime < CHIME_MIN_GAP) continue;
      lastChime = e.t;
      addChime(buf, e.t, midiHz(chimeMidiIn(s, basePc)), s === 0 ? 0.055 : 0.026, Math.max(-0.6, Math.min(0.6, Math.cos(e.angle) * 0.6)));
      s++;
    }
  }
}

/** ITU-R BS.1770 K-weighting filter (48 kHz), applied to a copy. */
export function kWeight(x: Float32Array): Float32Array {
  const out = new Float32Array(x.length);
  const stages = [
    { b: [1.53512485958697, -2.69169618940638, 1.19839281085285], a: [-1.69065929318241, 0.73248077421585] },
    { b: [1.0, -2.0, 1.0], a: [-1.99004745483398, 0.99007225036621] },
  ];
  let src: Float32Array = x;
  for (const st of stages) {
    let x1 = 0;
    let x2 = 0;
    let y1 = 0;
    let y2 = 0;
    for (let i = 0; i < src.length; i++) {
      const x0 = src[i];
      const y0 = st.b[0] * x0 + st.b[1] * x1 + st.b[2] * x2 - st.a[0] * y1 - st.a[1] * y2;
      x2 = x1;
      x1 = x0;
      y2 = y1;
      y1 = y0;
      out[i] = y0;
    }
    src = out;
  }
  return out;
}

/** K-weighted loudness (LUFS, ungated) of the samples where `mask` is set (all samples without a mask). */
export function loudnessOf(left: Float32Array, right: Float32Array, mask?: Uint8Array): number {
  const kl = kWeight(left);
  const kr = kWeight(right);
  let s = 0;
  let n = 0;
  for (let i = 0; i < kl.length; i++) {
    if (mask && !mask[i]) continue;
    s += kl[i] * kl[i] + kr[i] * kr[i];
    n++;
  }
  return n && s > 0 ? -0.691 + 10 * Math.log10(s / n) : -120;
}

export type MixResult = {
  wav: Uint8Array;
  left: Float32Array;
  right: Float32Array;
  /** the music gain applied at every sample */
  gain: Float32Array;
  peakDb: number;
  maxLimitDb: number;
  /** K-weighted loudness of the whole clip, of the stretches at the quiet level, and of those at full */
  loudness: number;
  quietLufs: number;
  fullLufs: number;
  /** the music alone (levelled, before the envelope), quiet and full stretches: the envelope's own effect */
  musicQuietLufs: number;
  musicFullLufs: number;
};

/**
 * The mixed soundtrack: `music` is the excerpt (48 kHz), `sceneSec` how long the scene runs (the excerpt
 * plays to its end there), `totalSec` the clip with its end card (silence after the scene).
 */
export function mixSoundtrack(
  trace: RingTrace,
  music: Pcm | null,
  sceneSec: number,
  totalSec: number,
  env: Envelope,
  basePc: number,
): MixResult {
  if (music && music.sampleRate !== SR) throw new Error(`music must be ${SR} Hz (got ${music.sampleRate})`);
  const n = Math.round(totalSec * SR);
  const nScene = Math.min(n, Math.round(sceneSec * SR));
  const scene = trace.escapes.filter((e) => e.t <= sceneSec);
  const times = scene.map((e) => e.t);
  const freeFrom = scene.length >= trace.params.nRings ? times[times.length - 1] : null;
  const mus: Stereo = { left: new Float32Array(n), right: new Float32Array(n) };
  if (music) {
    const lev = levelMusic(music, nScene, MUSIC_LEVEL);
    // a 0.3 s fade at the very end of the excerpt (the chord is under -50 dBFS there)
    const fade = Math.round(0.3 * SR);
    for (let i = 0; i < nScene; i++) {
      const k = i >= nScene - fade ? (nScene - i) / fade : 1;
      mus.left[i] = lev.left[i] * k;
      mus.right[i] = lev.right[i] * k;
    }
  }
  const sfx: Stereo = { left: new Float32Array(n), right: new Float32Array(n) };
  addEventSounds(sfx, trace, sceneSec, basePc);
  const left = new Float32Array(n);
  const right = new Float32Array(n);
  const gain = new Float32Array(n);
  const quiet = new Uint8Array(n);
  const full = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const g = music ? musicGain(times, i / SR, env, freeFrom) : 0;
    gain[i] = g;
    left[i] = mus.left[i] * g + sfx.left[i];
    right[i] = mus.right[i] * g + sfx.right[i];
    if (i < nScene) {
      if (g <= env.quietGain + 1e-6) quiet[i] = 1;
      else if (g >= 0.99) full[i] = 1;
    }
  }
  const maxLimitDb = limitPeaks({ left, right }, MIX_CEILING_DB);
  let peak = 0;
  for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(left[i]), Math.abs(right[i]));
  return {
    wav: encodeStereoPcm16WavBytes(left, right, SR),
    left,
    right,
    gain,
    peakDb: 20 * Math.log10(peak || 1e-9),
    maxLimitDb,
    loudness: loudnessOf(left, right),
    quietLufs: loudnessOf(left, right, quiet),
    fullLufs: loudnessOf(left, right, full),
    musicQuietLufs: loudnessOf(mus.left, mus.right, quiet),
    musicFullLufs: loudnessOf(mus.left, mus.right, full),
  };
}

/** How long after each escape the applied gain takes to reach full, and to come back down to the quiet level. */
export function envelopeTiming(gain: Float32Array, escapeTimes: readonly number[], env: Envelope): { riseMs: number; easeMs: number } {
  let riseMs = 0;
  let easeMs = 0;
  for (let i = 0; i < escapeTimes.length; i++) {
    const t = escapeTimes[i];
    const a = Math.round(t * SR);
    if (a >= gain.length) break;
    let j = a;
    while (j < gain.length && gain[j] < 0.99) j++;
    riseMs = Math.max(riseMs, ((j - a) / SR) * 1000);
    // the ease is measured only after isolated escapes (nothing else for a full ease time)
    const next = i + 1 < escapeTimes.length ? escapeTimes[i + 1] : Infinity;
    if (next - t > env.easeSeconds + 0.05 && gain[a] < 0.999) {
      let k = j;
      while (k < gain.length && gain[k] > env.quietGain + 1e-4) k++;
      if (k < gain.length) easeMs = Math.max(easeMs, ((k - a) / SR) * 1000);
    }
  }
  return { riseMs, easeMs };
}
