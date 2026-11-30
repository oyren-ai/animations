import {
  addBellPing,
  addImpactBoom,
  addMechanicalTick,
  addPayoffChord,
  CODE_REEL_SR,
  finalizeCodeReelWav,
  type StereoCanvas,
} from "../code-reels/audio.ts";
import type { CodeReelAudioResult } from "../code-reels/types.ts";
import {
  BEATS,
  EULER_CELLS,
  EULER_START,
  N_MAX,
  PRIME_FPS,
  TOTAL_FRAMES,
  eulerCellTime,
  timeOfNumber,
  type PrimeSpiralTrace,
} from "./sim.ts";

/** A minor pentatonic from A3, as frequency for scale degree d. */
export function pentatonicHz(degree: number): number {
  const steps = [0, 3, 5, 7, 10];
  const oct = Math.floor(degree / 5);
  const st = steps[((degree % 5) + 5) % 5] + 12 * oct;
  return 220 * 2 ** (st / 12);
}

/** Last digit of a prime picks one of four neighbouring notes (2 and 5 sit on the root). */
const LAST_DIGIT_OFFSET: Record<number, number> = { 1: 0, 3: 1, 7: 2, 9: 3, 2: 0, 5: 0 };

/** Pitch of a prime: rises with the size of the number, wobbles with its last digit. */
export function primeDegree(p: number): number {
  const band = Math.floor((14 * (Math.log(p) - Math.log(2))) / (Math.log(N_MAX) - Math.log(2)));
  return band + (LAST_DIGIT_OFFSET[p % 10] ?? 0);
}

/** Soft sustained pad (slow attack, long release) so a chord can ring under the captions. */
export function addPad(
  buf: StereoCanvas,
  timeSec: number,
  freqs: readonly number[],
  amp: number,
  attackSec: number,
  holdSec: number,
  releaseSec: number,
): void {
  const start = Math.round(timeSec * buf.sampleRate);
  const total = Math.round((attackSec + holdSec + releaseSec) * buf.sampleRate);
  const a = attackSec * buf.sampleRate;
  const h = (attackSec + holdSec) * buf.sampleRate;
  const r = releaseSec * buf.sampleRate;
  for (let i = 0; i < total; i++) {
    const idx = start + i;
    if (idx < 0 || idx >= buf.totalSamples) continue;
    const env = i < a ? (i / a) ** 2 : i < h ? 1 : Math.exp((-4 * (i - h)) / r);
    const t = i / buf.sampleRate;
    for (let n = 0; n < freqs.length; n++) {
      const f = freqs[n];
      const vib = 1 + 0.002 * Math.sin(2 * Math.PI * (4.5 + n * 0.3) * t);
      const sig = (Math.sin(2 * Math.PI * f * vib * t) + 0.25 * Math.sin(4 * Math.PI * f * t)) * env * amp;
      const pan = freqs.length > 1 ? -0.5 + n / (freqs.length - 1) : 0;
      buf.left[idx] += sig * (0.5 - pan * 0.4);
      buf.right[idx] += sig * (0.5 + pan * 0.4);
    }
  }
}

export interface PrimeAudioEvent {
  readonly kind: "tick" | "prime" | "chord" | "pulse" | "euler" | "break" | "close";
  readonly time: number;
  readonly value?: number;
}

/** Ticks only while numbers arrive slower than this many per second ("a soft tick per number at the start"). */
export const TICK_MAX_RATE = 25;

export function buildAudioEvents(trace: PrimeSpiralTrace): PrimeAudioEvent[] {
  const ev: PrimeAudioEvent[] = [];
  // one tick per number while they are slow enough to hear one by one
  for (let k = 1; k <= N_MAX; k++) {
    const t = timeOfNumber(k);
    const gap = timeOfNumber(k + 1) - t;
    if (k > 1 && gap < 1 / TICK_MAX_RATE) break;
    ev.push({ kind: "tick", time: Math.max(0.02, t), value: k });
  }
  for (const p of trace.primes) ev.push({ kind: "prime", time: timeOfNumber(p), value: p });
  ev.push({ kind: "chord", time: BEATS.countDone });
  for (let t = BEATS.diagonalPulse + 0.2; t < 25.6; t += 1 / 1.2) ev.push({ kind: "pulse", time: t });
  // primes of the spiral that starts at 41, as they are placed
  for (let i = 1; i <= EULER_CELLS; i++) {
    const v = EULER_START + i - 1;
    if (trace.isPrime[v]) ev.push({ kind: "prime", time: eulerCellTime(i), value: v });
  }
  for (const term of trace.euler) {
    ev.push({ kind: term.isPrime ? "euler" : "break", time: term.time, value: term.value });
  }
  ev.push({ kind: "close", time: BEATS.closingFade });
  return ev.sort((a, b) => a.time - b.time);
}

export function synthesizePrimeSpiralAudio(trace: PrimeSpiralTrace): CodeReelAudioResult {
  const totalSamples = Math.round((TOTAL_FRAMES / PRIME_FPS) * CODE_REEL_SR);
  const buf: StereoCanvas = {
    left: new Float32Array(totalSamples),
    right: new Float32Array(totalSamples),
    sampleRate: CODE_REEL_SR,
    totalSamples,
  };
  const events = buildAudioEvents(trace);
  const primeTimes = events.filter((e) => e.kind === "prime").map((e) => e.time);

  let primeIdx = 0;
  for (const e of events) {
    switch (e.kind) {
      case "tick": {
        const k = e.value ?? 1;
        const rate = 1 / Math.max(1e-6, timeOfNumber(k + 1) - timeOfNumber(k));
        const fade = 1 - Math.max(0, Math.min(1, (rate - 8) / (TICK_MAX_RATE - 8)));
        addMechanicalTick(buf, e.time, 2300, 0.09 * (0.35 + 0.65 * fade), 0);
        break;
      }
      case "prime": {
        const p = e.value ?? 2;
        // local density of prime notes around this one decides how short and soft each note is
        const lo = primeTimes[Math.max(0, primeIdx - 4)];
        const hi = primeTimes[Math.min(primeTimes.length - 1, primeIdx + 4)];
        const rate = 8 / Math.max(1e-4, hi - lo);
        primeIdx++;
        const density = Math.max(1, rate / 5);
        const amp = 0.2 / density ** 0.36;
        const decay = Math.max(0.035, Math.min(0.42, 0.42 / Math.sqrt(density)));
        let pan = 0;
        if (p <= N_MAX && e.time < BEATS.eulerFadeIn) {
          const r = Math.max(1, Math.max(Math.abs(trace.xs[p]), Math.abs(trace.ys[p])));
          pan = (0.7 * trace.xs[p]) / r;
        }
        addBellPing(buf, e.time, pentatonicHz(primeDegree(p) + 5), amp, pan, decay);
        break;
      }
      case "chord":
        addPayoffChord(buf, e.time, [220, 277.18, 329.63, 440, 493.88, 554.37, 659.25], 0.55, 4.2);
        addImpactBoom(buf, e.time, 110, 55, 0.25, 0, 1.4);
        addPad(buf, e.time, [110, 164.81, 220, 277.18, 329.63], 0.05, 0.08, 1.6, 3.2);
        break;
      case "pulse":
        addBellPing(buf, e.time, 659.25, 0.14, 0, 0.5);
        addBellPing(buf, e.time + 0.02, 987.77, 0.08, 0, 0.4);
        break;
      case "euler": {
        const v = e.value ?? EULER_START;
        const degree = Math.round((10 * Math.log(v / EULER_START)) / Math.log(1601 / EULER_START));
        addBellPing(buf, e.time, pentatonicHz(degree + 13), 0.2, 0, 0.32);
        break;
      }
      case "break":
        addImpactBoom(buf, e.time, 180, 50, 0.55, 0, 0.7);
        addBellPing(buf, e.time, 233.08, 0.12, -0.3, 0.5);
        addBellPing(buf, e.time, 246.94, 0.12, 0.3, 0.5);
        break;
      case "close":
        addPayoffChord(buf, e.time, [146.83, 220, 293.66, 329.63, 440], 0.4, 4.0);
        // open (unresolved) sus2 pad that rings to the end card: "no proof yet"
        addPad(buf, e.time, [73.42, 146.83, 220, 329.63, 440], 0.045, 0.6, 3.4, 3.0);
        break;
    }
  }
  return finalizeCodeReelWav(buf);
}
