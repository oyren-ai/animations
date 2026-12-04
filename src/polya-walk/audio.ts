import type { CodeReelAudioResult } from "../code-reels/types.ts";
import { encodeStereoPcm16WavBytes } from "../shared/wav.ts";
import {
  WALK_FPS,
  WALK_GEARS,
  WALK_PAYOFF_FRAME,
  WALK_SCENE_FRAMES,
  WALK_SIM_END_FRAME,
  type PolyaWalkTrace,
  type WorldSimulation,
} from "./sim.ts";

/**
 * Action-driven 48 kHz stereo procedural soundtrack for Polya's Random Walk.
 *
 * Every arrival chime is triggered by real walker returns:
 * - 1D (Left channel, pan -0.62): warm marimba plucks climbing toward high D/A as 1D nears 100%.
 * - 2D (Center channel, pan 0.0): luminous vibraphone/glass chimes steadily ascending through step 200,000.
 * - 3D (Right channel, pan +0.62): mellow low-mid pizzicato plucks that naturally thin out and fall silent as 3D stalls near 34%.
 * Subtle step ticks anchor 1x/10x motion, ascending shimmers mark each speed gear, and a warm D-major-9 swell lands on the closing line.
 */

export const WALK_AUDIO_SR = 48000;

// D-major pentatonic ladder across 3+ octaves (D3 .. D6) so overlapping chimes stay consonant.
const D_PENTATONIC_HZ = [
  146.83, // D3
  164.81, // E3
  185.0,  // F#3
  220.0,  // A3
  246.94, // B3
  293.66, // D4
  329.63, // E4
  369.99, // F#4
  440.0,  // A4
  493.88, // B4
  587.33, // D5
  659.25, // E5
  739.99, // F#5
  880.0,  // A5
  987.77, // B5
  1174.66, // D6
] as const;

interface StereoBuffer {
  readonly left: Float32Array;
  readonly right: Float32Array;
  readonly sampleRate: number;
  readonly totalSamples: number;
}

function panGains(pan: number): [number, number] {
  const c = Math.max(-1, Math.min(1, pan));
  const ang = (c + 1) * Math.PI * 0.25;
  return [Math.cos(ang), Math.sin(ang)];
}

function addMarimba(
  buf: StereoBuffer,
  timeSec: number,
  freqHz: number,
  amp: number,
  pan: number,
  decaySec = 0.24,
): void {
  const sr = buf.sampleRate;
  const start = Math.round(timeSec * sr);
  const count = Math.round(Math.min(decaySec * 4.5, 1.3) * sr);
  if (start >= buf.totalSamples || count <= 0) return;
  const [gL, gR] = panGains(pan);
  const w1 = 2 * Math.PI * freqHz;
  const w4 = 2 * Math.PI * freqHz * 3.98;
  const att = Math.max(1, Math.round(0.003 * sr));

  for (let i = 0; i < count; i++) {
    const idx = start + i;
    if (idx < 0 || idx >= buf.totalSamples) continue;
    const t = i / sr;
    const a = i < att ? i / att : 1;
    const env = a * Math.exp(-t / decaySec);
    const body = Math.sin(w1 * t) + 0.16 * Math.sin(w4 * t) * Math.exp(-t * 32);
    const sig = body * amp * env;
    buf.left[idx] += sig * gL;
    buf.right[idx] += sig * gR;
  }
}

function addGlassChime(
  buf: StereoBuffer,
  timeSec: number,
  freqHz: number,
  amp: number,
  pan: number,
  decaySec = 0.36,
): void {
  const sr = buf.sampleRate;
  const start = Math.round(timeSec * sr);
  const count = Math.round(Math.min(decaySec * 4.5, 1.8) * sr);
  if (start >= buf.totalSamples || count <= 0) return;
  const [gL, gR] = panGains(pan);
  const w1 = 2 * Math.PI * freqHz;
  const w2 = 2 * Math.PI * freqHz * 2.0;
  const w3 = 2 * Math.PI * freqHz * 3.005;
  const att = Math.max(1, Math.round(0.004 * sr));

  for (let i = 0; i < count; i++) {
    const idx = start + i;
    if (idx < 0 || idx >= buf.totalSamples) continue;
    const t = i / sr;
    const a = i < att ? i / att : 1;
    const env = a * Math.exp(-t / decaySec);
    const body =
      Math.sin(w1 * t) +
      0.26 * Math.sin(w2 * t) * Math.exp(-t * 9) +
      0.08 * Math.sin(w3 * t) * Math.exp(-t * 18);
    const sig = body * amp * env;
    buf.left[idx] += sig * gL;
    buf.right[idx] += sig * gR;
  }
}

function addWarmPizz(
  buf: StereoBuffer,
  timeSec: number,
  freqHz: number,
  amp: number,
  pan: number,
  decaySec = 0.3,
): void {
  const sr = buf.sampleRate;
  const start = Math.round(timeSec * sr);
  const count = Math.round(Math.min(decaySec * 4.5, 1.4) * sr);
  if (start >= buf.totalSamples || count <= 0) return;
  const [gL, gR] = panGains(pan);
  const w1 = 2 * Math.PI * freqHz;
  const w2 = 2 * Math.PI * freqHz * 2.0;
  const w3 = 2 * Math.PI * freqHz * 3.0;
  const att = Math.max(1, Math.round(0.005 * sr));

  for (let i = 0; i < count; i++) {
    const idx = start + i;
    if (idx < 0 || idx >= buf.totalSamples) continue;
    const t = i / sr;
    const a = i < att ? i / att : 1;
    const env = a * Math.exp(-t / decaySec);
    const body =
      Math.sin(w1 * t) +
      0.34 * Math.sin(w2 * t) * Math.exp(-t * 12) +
      0.12 * Math.sin(w3 * t) * Math.exp(-t * 24);
    const sig = body * amp * env;
    buf.left[idx] += sig * gL;
    buf.right[idx] += sig * gR;
  }
}

function addSoftStepTick(buf: StereoBuffer, timeSec: number, freqHz: number, amp: number): void {
  const sr = buf.sampleRate;
  const start = Math.round(timeSec * sr);
  const count = Math.round(0.055 * sr);
  if (start >= buf.totalSamples || count <= 0) return;
  const w = 2 * Math.PI * freqHz;
  const att = Math.max(1, Math.round(0.002 * sr));

  for (let i = 0; i < count; i++) {
    const idx = start + i;
    if (idx < 0 || idx >= buf.totalSamples) continue;
    const t = i / sr;
    const a = i < att ? i / att : 1;
    const env = a * Math.exp(-t * 68);
    const sig = (Math.sin(w * t) + 0.25 * Math.sin(2.5 * w * t) * Math.exp(-t * 95)) * amp * env;
    buf.left[idx] += sig * 0.707;
    buf.right[idx] += sig * 0.707;
  }
}

function addWarmPadChord(
  buf: StereoBuffer,
  startSec: number,
  durationSec: number,
  freqs: readonly number[],
  amp: number,
  attackSec = 1.1,
  releaseSec = 1.6,
): void {
  const sr = buf.sampleRate;
  const start = Math.round(startSec * sr);
  const count = Math.round(durationSec * sr);
  if (start >= buf.totalSamples || count <= 0) return;
  const perVoice = amp / Math.sqrt(Math.max(1, freqs.length));

  for (let v = 0; v < freqs.length; v++) {
    const f = freqs[v];
    const pan = freqs.length > 1 ? -0.45 + (0.9 * v) / (freqs.length - 1) : 0;
    const [gL, gR] = panGains(pan);
    const wA = 2 * Math.PI * f;
    const wB = 2 * Math.PI * (f * 1.0022); // subtle warm chorus detune

    for (let i = 0; i < count; i++) {
      const idx = start + i;
      if (idx < 0 || idx >= buf.totalSamples) continue;
      const t = i / sr;
      const rem = durationSec - t;
      let env = 1;
      if (t < attackSec) env *= 0.5 - 0.5 * Math.cos((Math.PI * t) / attackSec);
      if (rem < releaseSec) env *= 0.5 - 0.5 * Math.cos((Math.PI * Math.max(0, rem)) / releaseSec);
      const s = (0.62 * Math.sin(wA * t) + 0.38 * Math.sin(wB * t)) * perVoice * env;
      buf.left[idx] += s * gL;
      buf.right[idx] += s * gR;
    }
  }
}

function scheduleWorldReturns(
  buf: StereoBuffer,
  world: WorldSimulation,
  walkersPerWorld: number,
  pan: number,
  minNoteIndex: number,
  maxNoteIndex: number,
  voice: "marimba" | "glass" | "pizz",
): void {
  let lastNoteSec = -10;
  let pendingArrivals = 0;

  for (let f = 1; f <= WALK_SIM_END_FRAME; f++) {
    const arrived = world.arrivalsAtFrame[f];
    if (arrived <= 0) continue;
    pendingArrivals += arrived;

    const timeSec = f / WALK_FPS;
    // Keep dense stretches shimmering and musical (never buzzy)
    const minSpacing = timeSec < 5.5 ? 0.12 : timeSec < 14.5 ? 0.095 : 0.13;
    if (timeSec - lastNoteSec < minSpacing && f < WALK_SIM_END_FRAME) continue;

    const frac = world.returnedAtFrame[f] / walkersPerWorld;
    const notePos = minNoteIndex + frac * (maxNoteIndex - minNoteIndex);
    const noteIdx = Math.max(0, Math.min(D_PENTATONIC_HZ.length - 1, Math.round(notePos)));
    const freq = D_PENTATONIC_HZ[noteIdx];
    const amp = Math.min(0.24, 0.085 + Math.log10(pendingArrivals + 1) * 0.055);
    const decay = timeSec < 6.0 ? 0.34 : 0.24;

    if (voice === "marimba") {
      addMarimba(buf, timeSec, freq, amp, pan, decay);
    } else if (voice === "glass") {
      addGlassChime(buf, timeSec, freq, amp, pan, decay + 0.06);
    } else {
      addWarmPizz(buf, timeSec, freq, amp * 1.08, pan, decay + 0.04);
    }

    lastNoteSec = timeSec;
    pendingArrivals = 0;
  }
}

/** Synthesize the complete 48 kHz stereo PCM16 WAV for Polya's Random Walk. */
export function synthesizePolyaWalkAudio(trace: PolyaWalkTrace): CodeReelAudioResult {
  const totalSamples = Math.round((trace.totalFrames * WALK_AUDIO_SR) / trace.fps);
  const buf: StereoBuffer = {
    left: new Float32Array(totalSamples),
    right: new Float32Array(totalSamples),
    sampleRate: WALK_AUDIO_SR,
    totalSamples,
  };

  // 1. Gentle opening triad across Left (1D), Center (2D), Right (3D)
  addMarimba(buf, 0.06, D_PENTATONIC_HZ[5], 0.15, -0.55, 0.38); // D4
  addGlassChime(buf, 0.16, D_PENTATONIC_HZ[7], 0.14, 0.0, 0.42); // F#4
  addWarmPizz(buf, 0.26, D_PENTATONIC_HZ[8], 0.15, 0.55, 0.44); // A4

  // 2. Soft footstep ticks during 1x slow phase (steps 1..10) + crisp pulse during 10x
  for (let s = 1; s <= 10; s++) {
    const t = 0.5 + s * 0.5;
    addSoftStepTick(buf, t, s % 2 === 1 ? 220 : 293.66, 0.11);
  }
  // Gentle subtle rhythmic pulse across 10x..20,000x so pacing always breathes smoothly
  for (let t = 5.65; t < 25.9; t += 0.25) {
    const pulseIdx = Math.round((t - 5.65) * 4);
    const accent = pulseIdx % 4 === 0 ? 0.055 : 0.032;
    addSoftStepTick(buf, t, pulseIdx % 4 === 0 ? 293.66 : 220, accent);
  }

  // 3. Real data-driven arrival chimes across L (1D), C (2D), R (3D)
  scheduleWorldReturns(buf, trace.world1D, trace.walkersPerWorld, -0.62, 5, 14, "marimba");
  scheduleWorldReturns(buf, trace.world2D, trace.walkersPerWorld, 0.0, 4, 13, "glass");
  scheduleWorldReturns(buf, trace.world3D, trace.walkersPerWorld, 0.62, 1, 9, "pizz");

  // 4. Musical ascending 3-note gear-up flourishes on each speed increase
  for (let g = 1; g < WALK_GEARS.length; g++) {
    const t0 = WALK_GEARS[g].startSec;
    const baseIdx = Math.min(11, 4 + g);
    addGlassChime(buf, t0, D_PENTATONIC_HZ[baseIdx], 0.12, -0.35, 0.24);
    addGlassChime(buf, t0 + 0.06, D_PENTATONIC_HZ[baseIdx + 1], 0.12, 0.0, 0.26);
    addGlassChime(buf, t0 + 0.12, D_PENTATONIC_HZ[baseIdx + 2], 0.13, 0.35, 0.32);
  }

  // 5. Warm subtle harmonic bed swelling as 3D stalls (14.5s..26.0s)
  addWarmPadChord(buf, 14.5, 12.2, [146.83, 220.0, 293.66, 369.99], 0.14, 1.8, 1.8);

  // 6. Completion arpeggio at 200K DONE (t = 26.0 s)
  const doneSec = WALK_SIM_END_FRAME / WALK_FPS;
  const doneNotes = [293.66, 369.99, 440.0, 587.33]; // D4, F#4, A4, D5
  for (let k = 0; k < doneNotes.length; k++) {
    addGlassChime(buf, doneSec + k * 0.075, doneNotes[k], 0.16, -0.45 + k * 0.3, 0.65);
  }

  // 7. Closing punchline swell ("a drunk ant always finds home. a drunk bird might not.")
  const payoffSec = WALK_PAYOFF_FRAME / WALK_FPS;
  const sceneEndSec = WALK_SCENE_FRAMES / WALK_FPS;
  addWarmPadChord(buf, payoffSec - 0.15, sceneEndSec - payoffSec + 2.4, [146.83, 220.0, 329.63, 369.99, 440.0], 0.22, 0.85, 2.2);
  addMarimba(buf, payoffSec + 0.04, 587.33, 0.14, -0.45, 0.65); // ant finds home (D5 left)
  addGlassChime(buf, payoffSec + 0.28, 739.99, 0.14, 0.0, 0.8); // F#5 center
  addGlassChime(buf, payoffSec + 0.58, 659.25, 0.13, 0.55, 1.15); // wandering open 9th E5 right (bird)

  // Soft-clip, normalize with safe headroom ceiling (<= -2.0 dBFS), and cosine fade during end card
  const ceiling = 0.76; // -2.38 dBFS
  const { left, right } = buf;
  let rawPeak = 0;
  for (let i = 0; i < totalSamples; i++) {
    const l = Math.tanh(left[i] * 1.15) / 1.15;
    const r = Math.tanh(right[i] * 1.15) / 1.15;
    left[i] = l;
    right[i] = r;
    const m = Math.max(Math.abs(l), Math.abs(r));
    if (m > rawPeak) rawPeak = m;
  }

  const gain = rawPeak > 1e-6 ? Math.min(1.65, ceiling / rawPeak) : 1;
  const fadeStartSample = Math.round(sceneEndSec * WALK_AUDIO_SR);
  const fadeSamples = Math.max(1, Math.round(2.4 * WALK_AUDIO_SR));

  let peak = 0;
  let sumSq = 0;
  for (let i = 0; i < totalSamples; i++) {
    let tail = 1;
    if (i >= fadeStartSample) {
      const p = Math.min(1, (i - fadeStartSample) / fadeSamples);
      tail = 0.5 + 0.5 * Math.cos(Math.PI * p);
    }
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
  const wav = encodeStereoPcm16WavBytes(left, right, WALK_AUDIO_SR);

  return { wav, peakDb, rmsDb };
}
