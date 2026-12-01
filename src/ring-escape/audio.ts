/**
 * Sound for RingEscape, all made by the run:
 * - a soft click for every bounce (pitch follows the size of the ring that was hit, pan follows x),
 * - a bright glassy shatter for every escape (each escape in a run climbs one step of a scale),
 * - (own-music version) an original piano + soft-synth piece composed for this clip, whose volume
 *   follows the rule from the brief: about 20 % while the ball is inside a ring, jump to full volume at
 *   each escape and ease back down over 0.6 s, so a run of escapes keeps it loud.
 *
 * No existing song is used, sampled, transcribed or imitated: the piece is generated here from a chord
 * plan and a motif written for this clip.
 */
import { encodeStereoPcm16WavBytes } from "../shared/wav.ts";
import { mulberry32 } from "../shared/prng.ts";
import { escapeRuns, ringRadius, RING_FPS, TOTAL_FRAMES, type RingTrace } from "./sim.ts";

export const SR = 48000;
export const QUIET_GAIN = 0.2;
export const LOUD_GAIN = 1.0;
export const EASE_SECONDS = 0.6;
export const ATTACK_SECONDS = 0.012;

export type Stereo = { left: Float32Array; right: Float32Array; sampleRate: number; totalSamples: number };

export function makeStereo(seconds: number): Stereo {
  const n = Math.round(seconds * SR);
  return { left: new Float32Array(n), right: new Float32Array(n), sampleRate: SR, totalSamples: n };
}

const TAU = Math.PI * 2;
const midiHz = (m: number) => 440 * 2 ** ((m - 69) / 12);

/**
 * Music gain at time t: QUIET_GAIN inside a ring; at each escape it jumps (12 ms ramp) to LOUD_GAIN and
 * eases back down over EASE_SECONDS with a cosine curve. A new escape before the ease ends lifts it again.
 */
export function musicGainAt(escapeTimes: readonly number[], t: number): number {
  // last escape at or before t (binary search)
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
  // where the gain was when this escape arrived (an earlier ease may still be running)
  let before = QUIET_GAIN;
  if (lo >= 2) {
    const prevTau = escapeTimes[lo - 1] - escapeTimes[lo - 2];
    if (prevTau < EASE_SECONDS) before = QUIET_GAIN + (LOUD_GAIN - QUIET_GAIN) * 0.5 * (1 + Math.cos((Math.PI * prevTau) / EASE_SECONDS));
  }
  const peak = tau < ATTACK_SECONDS ? before + (LOUD_GAIN - before) * (tau / ATTACK_SECONDS) : LOUD_GAIN;
  const ease = 0.5 * (1 + Math.cos((Math.PI * tau) / EASE_SECONDS));
  return QUIET_GAIN + (peak - QUIET_GAIN) * ease;
}

function addSample(buf: Stereo, idx: number, v: number, pan: number): void {
  if (idx < 0 || idx >= buf.totalSamples) return;
  const p = Math.max(-1, Math.min(1, pan));
  const l = Math.cos(((p + 1) * Math.PI) / 4);
  const r = Math.sin(((p + 1) * Math.PI) / 4);
  buf.left[idx] += v * l;
  buf.right[idx] += v * r;
}

/** Soft wooden click. */
export function addClick(buf: Stereo, t: number, hz: number, amp: number, pan: number): void {
  const start = Math.round(t * SR);
  const n = Math.round(0.05 * SR);
  for (let i = 0; i < n; i++) {
    const x = i / SR;
    const env = Math.exp(-x * 140) * Math.min(1, i / 24);
    const v = Math.sin(TAU * hz * x) * 0.8 + Math.sin(TAU * hz * 2.31 * x) * 0.25 * Math.exp(-x * 260);
    addSample(buf, start + i, amp * env * v, pan);
  }
}

/** Bright glassy shatter: inharmonic partials plus a short airy noise burst. */
export function addShatter(buf: Stereo, t: number, hz: number, amp: number, pan: number, seed: number): void {
  const start = Math.round(t * SR);
  const n = Math.round(0.55 * SR);
  const rand = mulberry32(seed);
  const partials = [1, 2.76, 5.4, 8.93];
  const ph = partials.map(() => rand() * TAU);
  let lp = 0;
  for (let i = 0; i < n; i++) {
    const x = i / SR;
    let v = 0;
    for (let p = 0; p < partials.length; p++) {
      v += Math.sin(TAU * hz * partials[p] * x + ph[p]) * Math.exp(-x * (7 + 6 * p)) / (1 + p * 0.9);
    }
    const white = rand() * 2 - 1;
    lp += 0.35 * (white - lp);
    const noise = (white - lp) * Math.exp(-x * 70) * 0.55; // high-passed burst
    addSample(buf, start + i, amp * (v * 0.6 + noise) * Math.min(1, i / 16), pan);
  }
}

/** Pentatonic (major) degree -> midi, from E5. */
const PENTA = [0, 2, 4, 7, 9];
export function shatterMidi(step: number): number {
  const s = Math.min(step, 14);
  return 76 + PENTA[s % 5] + 12 * Math.floor(s / 5);
}

export function addEventSounds(buf: Stereo, trace: RingTrace, sceneSeconds: number): void {
  for (const b of trace.bounces) {
    if (b.t >= sceneSeconds) break;
    const R = ringRadius(b.ring);
    const hz = 2300 * (110 / R) ** 0.35 * (b.kind === "edge" ? 1.5 : 1);
    const pan = Math.max(-0.7, Math.min(0.7, b.x / R));
    addClick(buf, b.t, hz, b.kind === "edge" ? 0.16 : 0.12, pan);
  }
  const runs = escapeRuns(trace.escapes);
  let ei = 0;
  for (const run of runs) {
    const rate = run.count / Math.max(0.05, run.end - run.start + 0.05);
    const amp = 0.2 / Math.sqrt(Math.max(1, rate / 8));
    for (let s = 0; s < run.count; s++, ei++) {
      const e = trace.escapes[ei];
      if (e.t >= sceneSeconds) continue;
      const pan = Math.max(-0.7, Math.min(0.7, Math.cos(e.angle) * 0.7));
      addShatter(buf, e.t, midiHz(shatterMidi(Math.floor(s * (run.count > 15 ? 15 / run.count : 1)))), amp, pan, e.ring + 1);
    }
    if (run.count >= 10) {
      // a soft low boom under a long run
      const start = Math.round(run.start * SR);
      const n = Math.round(1.6 * SR);
      for (let i = 0; i < n; i++) {
        const x = i / SR;
        const v = Math.sin(TAU * (48 + 30 * Math.exp(-x * 6)) * x) * Math.exp(-x * 2.4) * Math.min(1, i / 200);
        addSample(buf, start + i, 0.32 * Math.min(1, run.count / 60) * v, 0);
      }
    }
  }
}

// ---------------------------------------------------------------------------------------------------
// Original music: "Ring Light", composed for this clip (piano + soft synth), E minor, with a tempo
// chosen so the biggest run of escapes lands on the downbeat of the climax.

/** Chord plan (midi notes). Written for this clip. */
const CHORDS: ReadonlyArray<{ bass: number; notes: number[] }> = [
  { bass: 40, notes: [52, 55, 59, 62, 66] }, // Em9
  { bass: 36, notes: [48, 52, 55, 59, 66] }, // Cmaj7(#11)
  { bass: 45, notes: [57, 60, 64, 67, 71] }, // Am9
  { bass: 47, notes: [54, 59, 61, 64, 66] }, // B7sus4 colour
  { bass: 43, notes: [50, 55, 59, 62, 64] }, // G6/9
  { bass: 38, notes: [50, 54, 57, 62, 64] }, // D6/9
  { bass: 36, notes: [52, 55, 60, 64, 67] }, // C(add9)
  { bass: 47, notes: [51, 54, 59, 63, 66] }, // B
];

export type MusicPlan = { barSeconds: number; climaxBar: number; startOffset: number; climaxT: number };

export function planMusic(trace: RingTrace): MusicPlan {
  const runs = escapeRuns(trace.escapes);
  const big = runs.reduce((a, b) => (b.count > a.count ? b : a), runs[0] ?? { start: 20, end: 20, count: 0, firstRing: 0 });
  const climaxT = big.start;
  // whole bars from the first frame to the climax, each at most 3.4 s (about 70 bpm or faster)
  const climaxBar = Math.max(2, Math.ceil(climaxT / 3.4));
  const barSeconds = climaxT / climaxBar;
  const startOffset = 0;
  return { barSeconds, climaxBar, startOffset, climaxT };
}

/** Piano-like tone: a few slightly stretched partials, hammer thump, natural decay. */
export function addPiano(buf: Stereo, t: number, midi: number, amp: number, dur: number, pan: number): void {
  const hz = midiHz(midi);
  const start = Math.round(t * SR);
  const n = Math.round((dur + 1.4) * SR);
  const decay = 1.2 + (midi - 40) * 0.05;
  for (let i = 0; i < n; i++) {
    const x = i / SR;
    let v = 0;
    for (let p = 1; p <= 6; p++) {
      const f = hz * p * (1 + 0.0004 * p * p);
      if (f > 16000) break;
      v += (Math.sin(TAU * f * x) * Math.exp(-x * decay * (0.6 + 0.5 * p))) / (p * p * 0.6 + 0.4);
    }
    const rel = x > dur ? Math.exp(-(x - dur) * 6) : 1;
    const att = Math.min(1, i / 60);
    addSample(buf, start + i, amp * v * att * rel, pan);
  }
}

/** Soft pad: detuned sine pairs with a slow swell. */
export function addPad(buf: Stereo, t: number, notes: readonly number[], amp: number, dur: number): void {
  const start = Math.round(t * SR);
  const n = Math.round((dur + 1.2) * SR);
  for (let k = 0; k < notes.length; k++) {
    const hz = midiHz(notes[k]);
    const pan = (k / Math.max(1, notes.length - 1)) * 1.2 - 0.6;
    for (let i = 0; i < n; i++) {
      const x = i / SR;
      const att = Math.min(1, x / 0.9);
      const rel = x > dur ? Math.exp(-(x - dur) * 3) : 1;
      const v = Math.sin(TAU * hz * x) + 0.6 * Math.sin(TAU * hz * 1.004 * x + 1.3) + 0.25 * Math.sin(TAU * hz * 2.002 * x);
      addSample(buf, start + i, (amp / notes.length) * v * att * rel, pan);
    }
  }
}

export function addMusic(buf: Stereo, trace: RingTrace, sceneSeconds: number): MusicPlan {
  const plan = planMusic(trace);
  const { barSeconds, climaxBar, startOffset } = plan;
  const beat = barSeconds / 4;
  const rand = mulberry32(2026_1201);
  const totalBars = Math.ceil((sceneSeconds + 3 - startOffset) / barSeconds);
  for (let bar = -1; bar < totalBars; bar++) {
    const t0 = startOffset + bar * barSeconds;
    if (t0 + barSeconds < 0) continue;
    const chord = CHORDS[((bar % CHORDS.length) + CHORDS.length) % CHORDS.length];
    const toClimax = climaxBar - bar; // bars left before the climax
    const climax = bar >= climaxBar && bar < climaxBar + 4;
    const outro = bar >= climaxBar + 4;
    const build = Math.max(0, Math.min(1, 1 - toClimax / climaxBar)); // 0 at the start, 1 at the climax
    // bass
    addPiano(buf, Math.max(0, t0), chord.bass, 0.16 + 0.1 * build + (climax ? 0.08 : 0), barSeconds * 0.95, 0);
    if (climax) addPiano(buf, t0, chord.bass - 12, 0.12, barSeconds * 0.9, 0);
    // pad from bar 2 on, swelling into the climax
    if (bar >= 1) addPad(buf, Math.max(0, t0), chord.notes.slice(0, 4), 0.05 + 0.1 * build + (climax ? 0.08 : 0), barSeconds);
    // arpeggio: 8ths in the build, 16ths in the climax
    const div = climax ? 16 : bar >= 2 ? 8 : 4;
    const lift = climax ? 12 : outro ? 0 : Math.round(build * 7);
    for (let s = 0; s < div; s++) {
      const tt = t0 + (s * barSeconds) / div;
      if (tt < 0) continue;
      const order = [0, 2, 4, 1, 3, 2, 4, 1];
      const note = chord.notes[order[s % order.length]] + 12 + lift;
      const accent = s % (div / 4) === 0 ? 1 : 0.7;
      addPiano(buf, tt, note, (0.07 + 0.05 * build) * accent * (outro ? 0.7 : 1), beat * 1.2, (s % 2 ? 0.25 : -0.25));
    }
    // melody: a motif written for this clip, two phrases per 4 bars, from bar 2
    if (bar >= 2) {
      const motif = [4, 3, 1, 2, 4, 0];
      const rhythm = [0, 1.5, 2, 2.5, 3, 3.5];
      for (let m = 0; m < motif.length; m++) {
        if (bar % 2 === 1 && m >= 3) break; // answer phrase is shorter
        const deg = motif[(m + bar) % motif.length];
        const note = chord.notes[deg] + 24 + (climax ? 0 : -12 + Math.round(build * 5));
        addPiano(buf, t0 + rhythm[m] * beat, note, (0.12 + 0.08 * build) * (climax ? 1.25 : 1), beat * 1.4, 0.1 * (rand() - 0.5));
      }
    }
  }
  // rises: a quick upward flourish that ends exactly on every escape run (the music rises into each escape)
  for (const run of escapeRuns(trace.escapes)) {
    if (run.start >= sceneSeconds) continue;
    const chordIdx = Math.floor((run.start - startOffset) / barSeconds);
    const chord = CHORDS[((chordIdx % CHORDS.length) + CHORDS.length) % CHORDS.length];
    const steps = 5;
    for (let s = 0; s < steps; s++) {
      const tt = run.start - (steps - s) * 0.07;
      if (tt < 0) continue;
      addPiano(buf, tt, chord.notes[s % 5] + 24 + 12 * Math.floor(s / 5), 0.05 + 0.02 * s, 0.25, -0.4 + 0.2 * s);
    }
  }
  return plan;
}

export type RingAudio = { wav: Uint8Array; peakDb: number; rmsDb: number; plan: MusicPlan | null };

export function synthesizeRingEscapeAudio(trace: RingTrace, withMusic: boolean, sceneSeconds: number): RingAudio {
  const total = TOTAL_FRAMES / RING_FPS;
  const sfx = makeStereo(total);
  addEventSounds(sfx, trace, sceneSeconds);
  let plan: MusicPlan | null = null;
  const out = makeStereo(total);
  if (withMusic) {
    const music = makeStereo(total);
    plan = addMusic(music, trace, sceneSeconds);
    const times = trace.escapes.map((e) => e.t);
    for (let i = 0; i < out.totalSamples; i++) {
      const g = musicGainAt(times, i / SR);
      out.left[i] = music.left[i] * g * 0.85;
      out.right[i] = music.right[i] * g * 0.85;
    }
  }
  for (let i = 0; i < out.totalSamples; i++) {
    out.left[i] += sfx.left[i];
    out.right[i] += sfx.right[i];
  }
  // loudness: lift to about -17 dBFS RMS, then a peak limiter (instant attack, 120 ms release) tames the
  // dense shatter bursts so the quiet parts stay audible on a phone
  let raw = 0;
  for (let i = 0; i < out.totalSamples; i++) raw += out.left[i] ** 2 + out.right[i] ** 2;
  const rawRms = Math.sqrt(raw / (2 * out.totalSamples)) || 1e-9;
  const lift = 10 ** (-17 / 20) / rawRms;
  const ceiling = 0.89;
  const release = Math.exp(-1 / (0.12 * SR));
  let env = 0;
  let peak2 = 0;
  for (let i = 0; i < out.totalSamples; i++) {
    const l = out.left[i] * lift;
    const r = out.right[i] * lift;
    env = Math.max(Math.abs(l), Math.abs(r), env * release);
    const gr = env > ceiling ? ceiling / env : 1;
    out.left[i] = l * gr;
    out.right[i] = r * gr;
    peak2 = Math.max(peak2, Math.abs(out.left[i]), Math.abs(out.right[i]));
  }
  const g = peak2 > 0 ? 10 ** (-1 / 20) / peak2 : 1;
  let sum = 0;
  for (let i = 0; i < out.totalSamples; i++) {
    out.left[i] *= g;
    out.right[i] *= g;
    sum += out.left[i] ** 2 + out.right[i] ** 2;
  }
  const rms = Math.sqrt(sum / (2 * out.totalSamples));
  return {
    wav: encodeStereoPcm16WavBytes(out.left, out.right, SR),
    peakDb: 20 * Math.log10(peak2 * g || 1e-9),
    rmsDb: 20 * Math.log10(rms || 1e-9),
    plan,
  };
}
