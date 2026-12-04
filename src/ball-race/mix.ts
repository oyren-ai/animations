/**
 * The soundtrack of the ball race, driven by the recorded race:
 * - each racer has its own theme (a public-domain or CC0 recording, decoded by the render command);
 * - the theme of the current leader plays; when the lead changes, an equal-power crossfade of
 *   CROSSFADE_SECONDS swaps to the new leader's theme, which carries on from where it last stopped;
 * - when the winner crosses the line its theme crossfades into the piece's own ending, timed so the final
 *   chord lands just before the end card, and plays at full level through the results;
 * - soft bounce sounds come from the recorded contacts, quieter for balls off screen;
 * - the countdown ticks and a bell for every ball that crosses the line.
 * Pure functions over Float32Arrays: no Node APIs, so the plan and the mixer are unit-tested.
 */
import type { Obstacle } from "./course.ts";
import { FRAME_H, HOOK_SECONDS, RACE_FPS, RESULTS_SECONDS, WINNER_HOLD_SECONDS, type RaceStory } from "./story.ts";
import { sampleAt } from "./trace.ts";

export const MIX_SR = 48000;
export const CROSSFADE_SECONDS = 0.4;
/** The crossfade from the winner's race theme into its ending. */
export const FINALE_CROSSFADE_SECONDS = 0.6;
/** The final chord lands this long after the winner crosses: one second before the end card. */
export const CHORD_AFTER_WIN = WINNER_HOLD_SECONDS + RESULTS_SECONDS - 1.0;
/** The ending plays this much louder than the race themes. */
export const FINALE_LIFT_DB = 2;

export interface ThemeCue {
  /** Seconds into the recording where the race theme starts. */
  readonly bodyStart: number;
  /** Seconds into the recording where the final chord lands. */
  readonly finalChord: number;
}

/** One stretch of one recording in the video: source time `src0` plays at video time `t0`. */
export interface MusicClip {
  readonly racer: number;
  readonly kind: "theme" | "finale";
  /** Video time, s (fades included). */
  readonly t0: number;
  readonly t1: number;
  /** Source time at t0, s. */
  readonly src0: number;
  readonly fadeIn: number;
  readonly fadeOut: number;
}

/**
 * Clips for the whole video. Leader segments come from the recorded race (story.lead); a racer's theme
 * resumes where it stopped the last time that racer led.
 */
export function planMusic(story: RaceStory, cues: readonly ThemeCue[], videoSeconds: number): MusicClip[] {
  const clips: MusicClip[] = [];
  const head = cues.map((c) => c.bodyStart);
  const x = CROSSFADE_SECONDS;
  const segs = story.lead.segments;
  segs.forEach((s, i) => {
    const first = i === 0;
    const last = i === segs.length - 1;
    const a = HOOK_SECONDS + s.t0;
    const b = HOOK_SECONDS + s.t1;
    const t0 = first ? a : a - x / 2;
    const t1 = last ? b + FINALE_CROSSFADE_SECONDS / 2 : b + x / 2;
    clips.push({
      racer: s.racer,
      kind: "theme",
      t0,
      t1,
      src0: head[s.racer],
      fadeIn: first ? 0.25 : x,
      fadeOut: last ? FINALE_CROSSFADE_SECONDS : x,
    });
    head[s.racer] += t1 - t0;
  });
  if (story.winner >= 0) {
    const win = HOOK_SECONDS + story.finishT[story.winner];
    const t0 = win - FINALE_CROSSFADE_SECONDS / 2;
    const chordAt = win + CHORD_AFTER_WIN;
    clips.push({
      racer: story.winner,
      kind: "finale",
      t0,
      t1: videoSeconds,
      src0: cues[story.winner].finalChord - (chordAt - t0),
      fadeIn: FINALE_CROSSFADE_SECONDS,
      fadeOut: 0,
    });
  }
  return clips;
}

/** Equal-power fade gain of a clip at video time t (0 outside it). */
export function clipGain(c: MusicClip, t: number): number {
  if (t < c.t0 || t >= c.t1) return 0;
  let g = 1;
  if (c.fadeIn > 0 && t < c.t0 + c.fadeIn) g *= Math.sin((Math.PI / 2) * ((t - c.t0) / c.fadeIn));
  if (c.fadeOut > 0 && t > c.t1 - c.fadeOut) g *= Math.cos((Math.PI / 2) * ((t - (c.t1 - c.fadeOut)) / c.fadeOut));
  return g;
}

/** A decoded stretch of a recording: `left/right` start at source time `from` (s). */
export interface PcmSpan {
  readonly from: number;
  readonly left: Float32Array;
  readonly right: Float32Array;
}

export interface StereoBuffer {
  readonly left: Float32Array;
  readonly right: Float32Array;
}

export function makeBuffer(seconds: number): StereoBuffer {
  const n = Math.ceil(seconds * MIX_SR);
  return { left: new Float32Array(n), right: new Float32Array(n) };
}

/** Adds a clip, reading its source samples from whichever decoded span holds them. */
export function addClip(out: StereoBuffer, clip: MusicClip, spans: readonly PcmSpan[], gain: number): void {
  const i0 = Math.max(0, Math.round(clip.t0 * MIX_SR));
  const i1 = Math.min(out.left.length, Math.round(clip.t1 * MIX_SR));
  const holds = (s: PcmSpan, src: number) => src >= s.from && src < s.from + s.left.length / MIX_SR;
  let span: PcmSpan | undefined;
  for (let i = i0; i < i1; i++) {
    const t = i / MIX_SR;
    const g = clipGain(clip, t) * gain;
    if (g === 0) continue;
    const src = clip.src0 + (t - clip.t0);
    if (!span || !holds(span, src)) span = spans.find((s) => holds(s, src));
    if (!span) continue;
    const j = Math.round((src - span.from) * MIX_SR);
    if (j < 0 || j >= span.left.length) continue;
    out.left[i] += span.left[j] * g;
    out.right[i] += span.right[j] * g;
  }
}

// ------------------------------------------------------------------------------------------------------
// sound effects

function panGains(pan: number): [number, number] {
  const a = (Math.max(-1, Math.min(1, pan)) + 1) * Math.PI * 0.25;
  return [Math.cos(a), Math.sin(a)];
}

/** A soft knock: a short sine body with a quick pitch drop and a tiny click. */
export function addKnock(out: StereoBuffer, t: number, hz: number, amp: number, pan: number, decay = 0.045): void {
  const [gl, gr] = panGains(pan);
  const s0 = Math.round(t * MIX_SR);
  const n = Math.round(decay * 6 * MIX_SR);
  let ph = 0;
  for (let i = 0; i < n; i++) {
    const k = s0 + i;
    if (k < 0 || k >= out.left.length) continue;
    const tt = i / MIX_SR;
    const f = hz * (1 + 0.6 * Math.exp(-tt / 0.006));
    ph += (2 * Math.PI * f) / MIX_SR;
    const env = Math.min(1, tt / 0.0015) * Math.exp(-tt / decay);
    const v = (Math.sin(ph) + 0.25 * Math.sin(2.01 * ph) * Math.exp(-tt / 0.01)) * env * amp;
    out.left[k] += v * gl;
    out.right[k] += v * gr;
  }
}

/** A springy "boing": a sine whose pitch bends up then settles, with a slow vibrato. */
export function addBoing(out: StereoBuffer, t: number, hz: number, amp: number, pan: number): void {
  const [gl, gr] = panGains(pan);
  const s0 = Math.round(t * MIX_SR);
  const n = Math.round(0.32 * MIX_SR);
  let ph = 0;
  for (let i = 0; i < n; i++) {
    const k = s0 + i;
    if (k < 0 || k >= out.left.length) continue;
    const tt = i / MIX_SR;
    const f = hz * (0.75 + 0.35 * (1 - Math.exp(-tt / 0.03))) * (1 + 0.05 * Math.sin(2 * Math.PI * 18 * tt));
    ph += (2 * Math.PI * f) / MIX_SR;
    const env = Math.min(1, tt / 0.003) * Math.exp(-tt / 0.09);
    const v = Math.sin(ph) * env * amp;
    out.left[k] += v * gl;
    out.right[k] += v * gr;
  }
}

/** A warm bell (fundamental plus quickly fading partials). */
export function addBell(out: StereoBuffer, t: number, hz: number, amp: number, pan: number, decay = 0.5): void {
  const [gl, gr] = panGains(pan);
  const s0 = Math.round(t * MIX_SR);
  const n = Math.round(Math.min(4, decay * 5) * MIX_SR);
  for (let i = 0; i < n; i++) {
    const k = s0 + i;
    if (k < 0 || k >= out.left.length) continue;
    const tt = i / MIX_SR;
    const env = Math.min(1, tt / 0.003) * Math.exp(-tt / decay);
    const w = 2 * Math.PI * hz * tt;
    const v = (Math.sin(w) + 0.35 * Math.sin(2 * w) * Math.exp(-tt * 6) + 0.12 * Math.sin(3.01 * w) * Math.exp(-tt * 14)) * env * amp;
    out.left[k] += v * gl;
    out.right[k] += v * gr;
  }
}

interface Fx {
  readonly t: number;
  readonly racer: number;
  readonly kind: Obstacle["kind"] | "ball";
  readonly speed: number;
  readonly x: number;
}

/** Bounce sounds per video frame, at most this many (the hardest hits win). */
export const MAX_KNOCKS_PER_FRAME = 3;

/** Picks the contacts that make a sound: hard enough, at most MAX_KNOCKS_PER_FRAME per frame. */
export function pickKnocks(story: RaceStory): Fx[] {
  const byFrame = new Map<number, Fx[]>();
  for (const c of story.trace.contacts) {
    if (c.speed < 140) continue;
    if (c.other >= 0 && c.racer > c.other) continue; // one sound per ball-ball contact
    const kind = c.obstacle >= 0 ? story.course.obstacles[c.obstacle].kind : "ball";
    const fx: Fx = { t: c.t, racer: c.racer, kind, speed: c.speed, x: sampleAt(story.trace.x[c.racer], c.t, story.trace.sampleHz) };
    const f = Math.floor((HOOK_SECONDS + c.t) * RACE_FPS);
    const list = byFrame.get(f) ?? [];
    list.push(fx);
    byFrame.set(f, list);
  }
  const out: Fx[] = [];
  for (const list of byFrame.values()) {
    list.sort((a, b) => b.speed - a.speed);
    out.push(...list.slice(0, MAX_KNOCKS_PER_FRAME));
  }
  return out.sort((a, b) => a.t - b.t);
}

/** Is ball r on screen at race time t? */
function onScreen(story: RaceStory, r: number, t: number): boolean {
  const f = Math.min(story.cameraY.length - 1, Math.max(0, Math.round((HOOK_SECONDS + t) * RACE_FPS)));
  const y = sampleAt(story.trace.y[r], t, story.trace.sampleHz) - story.cameraY[f];
  return y > -60 && y < FRAME_H + 60;
}

export function addEffects(out: StereoBuffer, story: RaceStory): { knocks: number } {
  // countdown: three soft ticks and a bright GO
  for (const k of [1.8, 1.2, 0.6]) addBell(out, HOOK_SECONDS - k, 660, 0.09, 0, 0.12);
  addBell(out, HOOK_SECONDS, 880, 0.13, 0, 0.35);
  addBell(out, HOOK_SECONDS + 0.04, 1318.5, 0.08, 0, 0.3);

  const knocks = pickKnocks(story);
  for (const k of knocks) {
    const vis = onScreen(story, k.racer, k.t) ? 1 : 0.22;
    const loud = Math.min(1, (k.speed / 2600) ** 0.7);
    const pan = ((k.x - 540) / 540) * 0.6;
    const t = HOOK_SECONDS + k.t;
    const a = 0.1 * loud * vis;
    switch (k.kind) {
      case "bumper":
        addBoing(out, t, 520, a * 0.9, pan);
        break;
      case "tramp":
        addBoing(out, t, 230, a * 1.2, pan);
        break;
      case "paddle":
        addKnock(out, t, 170, a * 1.1, pan, 0.05);
        break;
      case "ball":
        addKnock(out, t, 1150, a * 0.55, pan, 0.018);
        break;
      case "shelf":
      case "floor":
      case "wall":
        addKnock(out, t, 210, a * 0.9, pan, 0.04);
        break;
      default:
        addKnock(out, t, 420 + (k.racer % 3) * 40, a * 0.75, pan, 0.03);
    }
  }
  // a bell for every ball over the line, brighter for the winner
  story.order.forEach((r, i) => {
    const t = HOOK_SECONDS + story.finishT[r];
    const hz = [1046.5, 880, 784, 659.3, 587.3, 523.3][i] ?? 523.3;
    const pan = ((sampleAt(story.trace.x[r], story.finishT[r], story.trace.sampleHz) - 540) / 540) * 0.5;
    addBell(out, t, hz, i === 0 ? 0.16 : 0.08, pan, i === 0 ? 0.8 : 0.4);
    if (i === 0) {
      addBell(out, t + 0.05, 1318.5, 0.1, -0.3, 0.7);
      addBell(out, t + 0.1, 1568, 0.08, 0.3, 0.7);
    }
  });
  return { knocks: knocks.length };
}

// ------------------------------------------------------------------------------------------------------
// loudness (ITU-R BS.1770 K-weighting, gated integrated loudness)

function kWeighted(x: Float32Array): Float32Array {
  // coefficients for 48 kHz
  const stages = [
    { b: [1.53512485958697, -2.69169618940638, 1.19839281085285], a: [-1.69065929318241, 0.73248077421585] },
    { b: [1.0, -2.0, 1.0], a: [-1.99004745483398, 0.99007225036621] },
  ];
  let src = x;
  for (const s of stages) {
    const y = new Float32Array(src.length);
    let x1 = 0;
    let x2 = 0;
    let y1 = 0;
    let y2 = 0;
    for (let i = 0; i < src.length; i++) {
      const x0 = src[i];
      const y0 = s.b[0] * x0 + s.b[1] * x1 + s.b[2] * x2 - s.a[0] * y1 - s.a[1] * y2;
      y[i] = y0;
      x2 = x1;
      x1 = x0;
      y2 = y1;
      y1 = y0;
    }
    src = y;
  }
  return src;
}

/** Mean-square loudness of 400 ms blocks every 100 ms, LUFS. */
export function momentaryLoudness(buf: StereoBuffer, from = 0, to = buf.left.length / MIX_SR): number[] {
  const a = Math.max(0, Math.round(from * MIX_SR));
  const b = Math.min(buf.left.length, Math.round(to * MIX_SR));
  const l = kWeighted(buf.left.subarray(a, b));
  const r = kWeighted(buf.right.subarray(a, b));
  const win = Math.round(0.4 * MIX_SR);
  const hop = Math.round(0.1 * MIX_SR);
  const out: number[] = [];
  for (let s = 0; s + win <= l.length; s += hop) {
    let e = 0;
    for (let i = s; i < s + win; i++) e += l[i] * l[i] + r[i] * r[i];
    out.push(-0.691 + 10 * Math.log10(e / win + 1e-15));
  }
  return out;
}

/** Gated integrated loudness, LUFS. */
export function integratedLoudness(buf: StereoBuffer, from?: number, to?: number): number {
  const blocks = momentaryLoudness(buf, from, to).filter((v) => v > -70);
  if (!blocks.length) return -Infinity;
  const mean = (vs: number[]) => -0.691 + 10 * Math.log10(vs.reduce((s, v) => s + 10 ** ((v + 0.691) / 10), 0) / vs.length);
  const rel = mean(blocks) - 10;
  const gated = blocks.filter((v) => v > rel);
  return mean(gated.length ? gated : blocks);
}

export function spanLoudness(span: PcmSpan, from: number, to: number): number {
  const a = Math.max(0, Math.round((from - span.from) * MIX_SR));
  const b = Math.min(span.left.length, Math.round((to - span.from) * MIX_SR));
  return integratedLoudness({ left: span.left.subarray(a, b), right: span.right.subarray(a, b) });
}

// ------------------------------------------------------------------------------------------------------
// master: gain to a loudness target, then a look-ahead peak limiter

export function applyGain(buf: StereoBuffer, gain: number): void {
  for (let i = 0; i < buf.left.length; i++) {
    buf.left[i] *= gain;
    buf.right[i] *= gain;
  }
}

/**
 * Largest absolute value between sample i and i + 1, including three points interpolated between them
 * (Catmull-Rom), so the limiter also catches most inter-sample peaks that a decoder would reconstruct.
 */
export function interSamplePeak(x: Float32Array, i: number): number {
  const n = x.length;
  const p0 = x[Math.max(0, i - 1)];
  const p1 = x[i];
  const p2 = x[Math.min(n - 1, i + 1)];
  const p3 = x[Math.min(n - 1, i + 2)];
  let m = Math.abs(p1);
  for (const u of [0.25, 0.5, 0.75]) {
    const u2 = u * u;
    const u3 = u2 * u;
    const v = 0.5 * (2 * p1 + (-p0 + p2) * u + (2 * p0 - 5 * p1 + 4 * p2 - p3) * u2 + (-p0 + 3 * p1 - 3 * p2 + p3) * u3);
    m = Math.max(m, Math.abs(v));
  }
  return m;
}

/**
 * Look-ahead limiter: the gain never lets a sample (or an interpolated point between samples) exceed `ceiling`. It ramps down over 3 ms before a peak
 * (a windowed minimum, then a moving average, so the gain itself never jumps) and recovers over ~120 ms.
 */
export function limit(buf: StereoBuffer, ceiling: number): { reducedDb: number } {
  const n = buf.left.length;
  const look = Math.round(0.003 * MIX_SR);
  const need = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const p = Math.max(interSamplePeak(buf.left, i), interSamplePeak(buf.right, i));
    need[i] = p > ceiling ? ceiling / p : 1;
  }
  // m[i] = min(need[i - look .. i + look]) with a monotonic deque
  const m = new Float32Array(n);
  const dq = new Int32Array(n);
  let head = 0;
  let tail = 0;
  let next = 0;
  for (let i = 0; i < n; i++) {
    const hi = Math.min(n - 1, i + look);
    for (; next <= hi; next++) {
      while (tail > head && need[dq[tail - 1]] >= need[next]) tail--;
      dq[tail++] = next;
    }
    while (dq[head] < i - look) head++;
    m[i] = need[dq[head]];
  }
  // causal moving average over look + 1 samples: every term is <= need[i], so the average is too
  const rel = Math.exp(-1 / (0.12 * MIX_SR));
  let sum = 0;
  let g = 1;
  let minG = 1;
  for (let i = 0; i < n; i++) {
    sum += m[i];
    if (i > look) sum -= m[i - look - 1];
    const s = sum / Math.min(i + 1, look + 1);
    g = s < g ? s : s + (g - s) * rel;
    buf.left[i] *= g;
    buf.right[i] *= g;
    minG = Math.min(minG, g);
  }
  return { reducedDb: 20 * Math.log10(minG) };
}

export function peakOf(buf: StereoBuffer): number {
  let p = 0;
  for (let i = 0; i < buf.left.length; i++) p = Math.max(p, Math.abs(buf.left[i]), Math.abs(buf.right[i]));
  return p;
}

/** Fades the whole mix to silence under the end card (the brand layer's 2 s cosine). */
export function endCardFade(buf: StereoBuffer, endCardStart: number, seconds = 2): void {
  const a = Math.round(endCardStart * MIX_SR);
  for (let i = a; i < buf.left.length; i++) {
    const u = Math.min(1, (i - a) / (seconds * MIX_SR));
    const g = 0.5 + 0.5 * Math.cos(Math.PI * u);
    buf.left[i] *= g;
    buf.right[i] *= g;
  }
}
