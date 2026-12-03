import { SAMPLE_RATE, SAMPLES_PER_FRAME } from "../audio.ts";
import { OYREN_END_CARD_FRAMES } from "../brand/OyrenBrand.tsx";
import { asNodeBuffer, encodeStereoPcm16WavBytes } from "../shared/wav.ts";
import { renderConversionSound, renderFinishChime, SWARM_AUDIO } from "../swarm/audio.ts";
import type { ContestDefinition, ContestEvent, ContestTrace } from "./types.ts";

/**
 * Deterministic 48 kHz stereo PCM16 soundtrack for the real-world WHO WINS contests.
 * Every sound has a direct visible cause on screen:
 * - Contact conversions -> winning team's percussive timbre, panned gently by arena x;
 * - Rust 2-hit shield absorb -> bright metallic `ting` ping at the shield-crack frame;
 * - Go twin-worker split -> crisp rising `blip` chirp at the split frame;
 * - Team knockout -> clean 2-note knockout bell when a team hits 0 and drops off the bar;
 * - Rising tension bed -> tracks live eliminations and leader dominance, resolving at winFrame
 *   and tapering cleanly into silence across the 3-second repository end card.
 */

const TWO_PI = Math.PI * 2;
const FPS = SAMPLE_RATE / SAMPLES_PER_FRAME;

function hash32(n: number): number {
  let h = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

const hash01 = (n: number) => hash32(n) / 4294967296;
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const rise = (t: number, a: number) => (t >= a ? 1 : Math.sin((Math.PI / 2) * (t / a)));

export interface ContestSoundTrigger {
  readonly eventIndex: number;
  readonly frame: number;
  readonly kind: ContestEvent["kind"];
  readonly winner: number;
  readonly pan: number;
  readonly pitch: number;
  readonly gain: number;
}

/**
 * Rate-limited event sound scheduler mirroring `SWARM_AUDIO` constraints:
 * dense skirmishes stay crisp and musical, rare teams get priority so comebacks sing,
 * and special trait events (shield cracks, splits) stay clearly audible.
 */
export function scheduleContestSounds(trace: ContestTrace): ContestSoundTrigger[] {
  const A = SWARM_AUDIO;
  const { events, counts, teamCount: K, definition } = trace;
  const W = definition.arena.width;
  const kept: ContestSoundTrigger[] = [];
  const lastByTeam = new Array<number>(K).fill(-1e9);
  let lastKept = -1e9;
  let gap: number = A.globalGapFrames;
  let dropped = 0;
  let windowStart = 0;

  const totalAt = (frame: number) => {
    let s = 0;
    for (let k = 0; k < K; k++) s += counts[frame * K + k];
    return Math.max(1, s);
  };

  const shareOf = (index: number) => {
    const ev = events[index];
    return counts[ev.frame * K + ev.winner] / totalAt(ev.frame);
  };

  const eligible = (index: number) => {
    const ev = events[index];
    const frame = ev.frame;
    const minGlobal = ev.kind === "shield-crack" || ev.kind === "split" ? 3 : gap;
    if (frame - lastKept < minGlobal) return false;
    if (frame - lastByTeam[ev.winner] < A.typeGapFrames) return false;
    while (windowStart < kept.length && kept[windowStart].frame <= frame - A.windowFrames) windowStart++;
    if (kept.length - windowStart >= A.windowCap) return false;
    let active = 0;
    for (let k = kept.length - 1; k >= 0 && kept[k].frame > frame - A.voiceFrames; k--) active++;
    return active < A.maxVoices;
  };

  let i = 0;
  while (i < events.length) {
    if (!eligible(i)) {
      dropped++;
      i++;
      continue;
    }
    let best = i;
    let bestShare = shareOf(i);
    let j = i + 1;
    for (; j < events.length && events[j].frame < events[i].frame + A.lookaheadFrames; j++) {
      if (!eligible(j)) continue;
      const evJ = events[j];
      const priorityBoost = evJ.kind === "shield-crack" || evJ.kind === "split" ? -0.18 : 0;
      const candidateScore = shareOf(j) + priorityBoost;
      if (candidateScore < bestShare - 1e-9) {
        best = j;
        bestShare = candidateScore;
      }
    }
    dropped += j - i - 1;

    const ev = events[best];
    const h = hash32(best * 7919 + ev.frame * 104729 + trace.seed);
    let step = h % A.pitchSteps.length;
    if (bestShare < 0.12) step = Math.min(A.pitchSteps.length - 1, step + 1);
    else if (bestShare > 0.45) step = Math.max(0, step - 1);
    let semitones = A.pitchSteps[step] + (hash01(h) - 0.5) * 0.16;
    if (ev.kind === "shield-crack") semitones = 5;
    else if (ev.kind === "split") semitones = 4;

    const pan = Math.max(-0.44, Math.min(0.44, ((ev.x / W) * 2 - 1) * 0.44));
    kept.push({
      eventIndex: best,
      frame: ev.frame,
      kind: ev.kind,
      winner: ev.winner,
      pan,
      pitch: 2 ** (semitones / 12),
      gain: (0.86 + 0.24 * hash01(h ^ 0x5bd1e995)) * (1 + 0.07 * Math.min(4, dropped)),
    });
    lastKept = ev.frame;
    lastByTeam[ev.winner] = ev.frame;
    gap = A.globalGapFrames + (hash32(h ^ 0x27d4eb2f) % 3);
    dropped = 0;
    i = j;
  }
  return kept;
}

/** Clean two-note bell cue played when a team hits 0 and visibly drops off the live share bar. */
function renderKnockoutCue(rootHz: number, remainingAlive: number): Float32Array {
  const length = Math.round(0.32 * SAMPLE_RATE);
  const out = new Float32Array(length);
  // Subtle pitch climb as fewer contenders remain (Final 2 knockout hits highest).
  const lift = 1 + Math.max(0, 6 - remainingAlive) * 0.06;
  const f1 = rootHz * 3.0 * lift;
  const f2 = rootHz * 2.5 * lift;
  const secondStart = Math.round(0.075 * SAMPLE_RATE);

  for (let i = 0; i < length; i++) {
    const t = i / SAMPLE_RATE;
    let v =
      rise(t, 0.002) *
      Math.exp(-t / 0.095) *
      (Math.sin(TWO_PI * f1 * t) + 0.35 * Math.sin(TWO_PI * f1 * 2 * t) * Math.exp(-t / 0.04));
    if (i >= secondStart) {
      const t2 = (i - secondStart) / SAMPLE_RATE;
      v +=
        0.92 *
        rise(t2, 0.002) *
        Math.exp(-t2 / 0.12) *
        (Math.sin(TWO_PI * f2 * t2) + 0.3 * Math.sin(TWO_PI * f2 * 2 * t2) * Math.exp(-t2 / 0.05));
    }
    out[i] = v * 0.42;
  }
  const fade = Math.round(0.015 * SAMPLE_RATE);
  for (let i = 0; i < fade; i++) out[length - 1 - i] *= i / fade;
  return out;
}

export function contestTensionCurve(trace: ContestTrace): Float32Array {
  const { counts, teamCount: K, totalFrames, winFrame } = trace;
  const out = new Float32Array(totalFrames);
  const alpha = 1 - Math.exp(-1 / (0.5 * FPS));
  let smooth = 0;
  for (let f = 0; f < totalFrames; f++) {
    let alive = 0;
    let top = 0;
    let total = 0;
    for (let k = 0; k < K; k++) {
      const c = counts[f * K + k];
      total += c;
      if (c > 0) alive++;
      if (c > top) top = c;
    }
    const denom = Math.max(1, total);
    const aliveFraction = K > 1 ? (K - alive) / (K - 1) : 1;
    const dominance = clamp01((top / denom - 1 / K) / (1 - 1 / K));
    const progress = Math.min(1, f / Math.max(1, winFrame));
    let target = 0.48 * aliveFraction + 0.34 * dominance + 0.18 * progress;
    if (f >= winFrame) {
      const relax = Math.min(1, (f - winFrame) / FPS / 0.6);
      target = target * (1 - relax) + 0.1 * relax;
    }
    smooth += (target - smooth) * alpha;
    out[f] = smooth;
  }
  return out;
}

function renderContestBed(
  trace: ContestTrace,
  definition: ContestDefinition,
  totalFramesWithEndCard: number,
): { left: Float32Array; right: Float32Array } {
  const total = totalFramesWithEndCard * SAMPLES_PER_FRAME;
  const left = new Float32Array(total);
  const right = new Float32Array(total);
  const tension = contestTensionCurve(trace);
  const root = definition.rootHz;
  const w = TWO_PI / SAMPLE_RATE;
  const fadeIn = Math.round(0.02 * SAMPLE_RATE);
  const winSample = trace.winFrame * SAMPLES_PER_FRAME;
  const sceneEndSample = trace.totalFrames * SAMPLES_PER_FRAME;

  let p1 = 0;
  let p2 = 0;
  let p3 = 0;
  let p4 = 0;
  let p5 = 0;
  let pulse = 0;
  for (let i = 0; i < total; i++) {
    const f = Math.min(tension.length - 1, Math.floor(i / SAMPLES_PER_FRAME));
    const frac = (i - f * SAMPLES_PER_FRAME) / SAMPLES_PER_FRAME;
    const t0 = tension[f];
    const t1 = tension[Math.min(f + 1, tension.length - 1)];
    const T = t0 + (t1 - t0) * frac;

    const base = root * (1 + 0.095 * T);
    p1 += w * base;
    p2 += w * base * 1.0032;
    p3 += w * base * 2;
    p4 += w * base * 1.5;
    p5 += w * base * 3;
    pulse += w * (0.75 + 3.4 * T);

    const depth = 0.15 + 0.38 * T;
    const lfo = 1 - depth + depth * (0.5 + 0.5 * Math.sin(pulse));
    const bright = T * T;
    let bodyL =
      Math.sin(p1) +
      0.72 * Math.sin(p2) +
      0.42 * Math.sin(p3) +
      (0.16 + 0.32 * T) * Math.sin(p4) +
      0.26 * bright * Math.sin(p5);
    let bodyR =
      Math.sin(p1 + 0.08) +
      0.72 * Math.sin(p2 - 0.08) +
      0.42 * Math.sin(p3 + 0.05) +
      (0.16 + 0.32 * T) * Math.sin(p4 - 0.05) +
      0.26 * bright * Math.sin(p5);

    const env = (0.028 + 0.048 * T) * lfo;
    bodyL *= env;
    bodyR *= env;

    if (i >= winSample) {
      const s = (i - winSample) / SAMPLE_RATE;
      const pad = rise(s, 0.22) * Math.exp(-s / 2.6) * 0.052;
      const chordL =
        Math.sin(w * root * 2 * i) + 0.8 * Math.sin(w * root * 2.5 * i + 0.12) + 0.7 * Math.sin(w * root * 3 * i);
      const chordR =
        Math.sin(w * root * 2 * i + 0.09) + 0.8 * Math.sin(w * root * 2.5 * i) + 0.7 * Math.sin(w * root * 3 * i - 0.1);
      bodyL += pad * chordL;
      bodyR += pad * chordR;
    }

    // Smooth decay tail during the 3-second repository end card (complementing Remotion's fade).
    let tailFade = 1;
    if (i >= sceneEndSample) {
      const sEnd = (i - sceneEndSample) / SAMPLE_RATE;
      tailFade = sEnd >= 2.0 ? 0 : 0.5 + 0.5 * Math.cos((Math.PI * sEnd) / 2.0);
    }
    const startGain = Math.min(1, i / fadeIn) * tailFade;
    left[i] = bodyL * startGain;
    right[i] = bodyR * startGain;
  }
  return { left, right };
}

const NORMALISE_PERCENTILE = 0.9995;
const NORMALISE_LEVEL = 0.82;
const KNEE = 0.68;
const KNEE_ROOM = 0.17;

function percentileAbsStereo(left: Float32Array, right: Float32Array, fraction: number): number {
  let top = 0;
  for (let i = 0; i < left.length; i++) {
    const a = Math.max(Math.abs(left[i]), Math.abs(right[i]));
    if (a > top) top = a;
  }
  if (top === 0) return 0;
  const bins = 4096;
  const hist = new Uint32Array(bins);
  for (let i = 0; i < left.length; i++) {
    const a = Math.max(Math.abs(left[i]), Math.abs(right[i]));
    hist[Math.min(bins - 1, Math.floor((a / top) * bins))]++;
  }
  const target = fraction * left.length;
  let seen = 0;
  for (let b = 0; b < bins; b++) {
    seen += hist[b];
    if (seen >= target) return ((b + 1) / bins) * top;
  }
  return top;
}

export interface ContestWavResult {
  readonly wav: Buffer;
  readonly triggers: readonly ContestSoundTrigger[];
  readonly peakDb: number;
  readonly rmsDb: number;
}

/**
 * Deterministic 48 kHz stereo PCM16 WAV spanning the contest + 3 s winner hold + 3 s end card tail.
 */
export function synthesizeContestWav(trace: ContestTrace, definition: ContestDefinition): ContestWavResult {
  const totalFramesWithEndCard = trace.totalFrames + OYREN_END_CARD_FRAMES;
  const total = totalFramesWithEndCard * SAMPLES_PER_FRAME;
  const { left, right } = renderContestBed(trace, definition, totalFramesWithEndCard);

  const triggers = scheduleContestSounds(trace);
  for (const trig of triggers) {
    const soundKind =
      trig.kind === "shield-crack"
        ? "ting"
        : trig.kind === "split"
          ? "blip"
          : definition.teams[trig.winner].sound;
    const voice = renderConversionSound(soundKind, trig.pitch, trig.eventIndex + 1);
    const start = trig.frame * SAMPLES_PER_FRAME;
    const baseGain = trig.kind === "shield-crack" ? 0.58 : trig.kind === "split" ? 0.52 : 0.54;
    const gL = baseGain * trig.gain * Math.sqrt(0.5 * (1 - trig.pan));
    const gR = baseGain * trig.gain * Math.sqrt(0.5 * (1 + trig.pan));
    for (let i = 0; i < voice.length && start + i < total; i++) {
      left[start + i] += gL * voice[i];
      right[start + i] += gR * voice[i];
    }
  }

  // Distinct knockout cue on every visible elimination (except final frame where finish chime plays).
  for (const elim of trace.eliminations) {
    if (elim.frame >= trace.winFrame) continue;
    const cue = renderKnockoutCue(definition.rootHz, elim.remainingAlive);
    const start = elim.frame * SAMPLES_PER_FRAME;
    for (let i = 0; i < cue.length && start + i < total; i++) {
      left[start + i] += cue[i];
      right[start + i] += cue[i];
    }
  }

  // Victory bell arpeggio on the exact winning frame.
  const chime = renderFinishChime(definition.rootHz);
  const chimeStart = trace.winFrame * SAMPLES_PER_FRAME;
  for (let i = 0; i < chime.length && chimeStart + i < total; i++) {
    left[chimeStart + i] += chime[i];
    right[chimeStart + i] += chime[i];
  }

  const reference = percentileAbsStereo(left, right, NORMALISE_PERCENTILE);
  const scale = reference > 0 ? NORMALISE_LEVEL / reference : 1;
  let peak = 0;
  let sumSq = 0;
  for (let i = 0; i < total; i++) {
    const xl = left[i] * scale;
    const xr = right[i] * scale;
    const al = Math.abs(xl);
    const ar = Math.abs(xr);
    const yl = al <= KNEE ? xl : Math.sign(xl) * (KNEE + KNEE_ROOM * Math.tanh((al - KNEE) / KNEE_ROOM));
    const yr = ar <= KNEE ? xr : Math.sign(xr) * (KNEE + KNEE_ROOM * Math.tanh((ar - KNEE) / KNEE_ROOM));
    left[i] = yl;
    right[i] = yr;
    peak = Math.max(peak, Math.abs(yl), Math.abs(yr));
    sumSq += (yl * yl + yr * yr) * 0.5;
  }

  const rms = Math.sqrt(sumSq / Math.max(1, trace.totalFrames * SAMPLES_PER_FRAME));
  const peakDb = peak > 0 ? 20 * Math.log10(peak) : -120;
  const rmsDb = rms > 0 ? 20 * Math.log10(rms) : -120;
  const wav = asNodeBuffer(encodeStereoPcm16WavBytes(left, right, SAMPLE_RATE));
  return { wav, triggers, peakDb, rmsDb };
}
