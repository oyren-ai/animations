import { addBellPing, addPayoffChord, finalizeCodeReelWav, type StereoCanvas } from "../code-reels/audio.ts";
import type { CodeReelAudioResult } from "../code-reels/types.ts";
import { PENDULUM_FPS, RACE_SECONDS, type DoublePendulumTrace } from "./sim.ts";

/**
 * Procedural 48 kHz stereo soundtrack for DoublePendulumRace.
 *
 * Every sound is 100% original synthesis driven directly by real RK4 simulation events:
 * - Unison phase (0..6.1 s): whisper-soft D2+A2 harmonic breath modulated by true kinetic speed,
 *   plus delicate harp plucks each time the synced pendulums sweep through the nadir.
 * - Chaos split (6.1 s): crystalline 3-note rising prism shimmer panning L -> C -> R as trails peel apart.
 * - Every real full flip over the top: pleasant D-major pentatonic harmonic bell/marimba tone
 *   with a distinct register & timbre per competitor (Cyan celesta, Gold warm vibraphone, Pink sparkling harp),
 *   stereo-panned to the outer bob's real horizontal position.
 * - First flip (7.33 s): radiant octave chime flourish highlighting the first-to-flip milestone.
 * - Final 5s sprint (35..39 s): subtle gentle pulse ticks building suspense into the finish.
 * - 40.0 s finish: lush D-major-9 resolving chord that sustains over the winner reveal and fades
 *   smoothly under the standard 3-second Oyren repository end card.
 */

export const PENDULUM_AUDIO_SR = 48000;

// D-major pentatonic scale (D, E, F#, A, B) — always consonant even on simultaneous flips
const PENTATONIC_SEMITONES = [0, 2, 4, 7, 9] as const;
const D4_HZ = 293.6648;

function pentatonicHz(degree: number): number {
  const clamped = Math.max(0, Math.min(18, Math.floor(degree)));
  const oct = Math.floor(clamped / PENTATONIC_SEMITONES.length);
  const semi = oct * 12 + PENTATONIC_SEMITONES[clamped % PENTATONIC_SEMITONES.length];
  return D4_HZ * 2 ** (semi / 12);
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function clamp01(v: number): number {
  return clamp(v, 0, 1);
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const u = clamp01((x - edge0) / Math.max(1e-6, edge1 - edge0));
  return u * u * (3 - 2 * u);
}

function panGains(pan: number): [number, number] {
  const angle = (clamp(pan, -1, 1) + 1) * Math.PI * 0.25;
  return [Math.cos(angle), Math.sin(angle)];
}

function createStereoBuffer(totalFrames: number): StereoCanvas {
  const totalSamples = Math.round((totalFrames * PENDULUM_AUDIO_SR) / PENDULUM_FPS);
  return {
    left: new Float32Array(totalSamples),
    right: new Float32Array(totalSamples),
    sampleRate: PENDULUM_AUDIO_SR,
    totalSamples,
  };
}

/**
 * Competitor-specific pleasant musical tone on each real flip:
 * - 0 (Cyan): Silky glass celesta (pure fundamental + gentle 2nd harmonic shimmer)
 * - 1 (Gold): Warm vibraphone (rounded sine + subtle 5.5 Hz tremolo warmth)
 * - 2 (Pink): Bright sparkling harp/kalimba (crisp harmonic bloom + octave sparkle)
 */
function addFlipTone(
  buf: StereoCanvas,
  compIdx: 0 | 1 | 2,
  timeSec: number,
  freqHz: number,
  amp: number,
  pan: number,
  decaySec: number,
): void {
  const sr = buf.sampleRate;
  const start = Math.round(timeSec * sr);
  const count = Math.round(Math.min(decaySec * 4.5, 1.4) * sr);
  if (start >= buf.totalSamples || count <= 0) return;

  const [gL, gR] = panGains(pan);
  const w1 = (2 * Math.PI * freqHz) / sr;
  const w2 = w1 * 2.0;
  const w3 = w1 * 3.0;
  const attackSamples = Math.max(1, Math.round(0.0035 * sr));
  const twoPi = 2 * Math.PI;

  for (let i = 0; i < count; i++) {
    const idx = start + i;
    if (idx < 0 || idx >= buf.totalSamples) continue;
    const t = i / sr;
    const att = i < attackSamples ? i / attackSamples : 1;
    const env = att * Math.exp(-t / decaySec);

    let wave: number;
    if (compIdx === 0) {
      // Cyan: glass celesta
      wave =
        Math.sin(w1 * i) +
        0.26 * Math.sin(w2 * i) * Math.exp(-t * 10) +
        0.08 * Math.sin(w3 * i) * Math.exp(-t * 24);
    } else if (compIdx === 1) {
      // Gold: warm vibraphone with soft tremolo
      const trem = 0.88 + 0.12 * Math.sin(twoPi * 5.2 * t);
      wave =
        (Math.sin(w1 * i) +
          0.18 * Math.sin(w2 * i) * Math.exp(-t * 14) +
          0.09 * Math.sin(w1 * 0.5 * i) * Math.exp(-t * 8)) *
        trem;
    } else {
      // Pink: crystalline harp / kalimba chime
      wave =
        Math.sin(w1 * i) +
        0.34 * Math.sin(w2 * i) * Math.exp(-t * 8) +
        0.11 * Math.sin(w3 * i) * Math.exp(-t * 18);
    }

    const sig = wave * amp * env;
    buf.left[idx] += sig * gL;
    buf.right[idx] += sig * gR;
  }
}

/**
 * Whisper-soft ambient harmonic bed that breathes with real pendulum kinetic motion:
 * - Warm D2 + A2 + D3 foundation during unison & chaos (keeps silence gaps = 0 without cluttering flip chimes)
 * - Opens gently into a luminous D-major-9 shimmer after the 40.0 s finish!
 */
function addAmbientBed(buf: StereoCanvas, trace: DoublePendulumTrace): void {
  const sr = buf.sampleRate;
  const twoPi = 2 * Math.PI;
  const tSplit = trace.splitTime;
  const tFinish = RACE_SECONDS;

  const bedVoices: readonly [number, number, number, number][] = [
    [73.416, 0.16, -0.08, 0.19], // D2
    [110.0, 0.13, 0.1, 0.23], // A2
    [146.832, 0.12, -0.18, 0.27], // D3
    [220.0, 0.09, 0.2, 0.31], // A3
  ];
  const resolveVoices: readonly [number, number, number][] = [
    [293.665, 0.12, -0.24], // D4
    [369.994, 0.11, 0.26], // F#4
    [440.0, 0.09, -0.15], // A4
    [659.255, 0.06, 0.32], // E5
  ];

  const bedGains = bedVoices.map(([, , pan]) => panGains(pan));
  const resGains = resolveVoices.map(([, , pan]) => panGains(pan));

  for (let i = 0; i < buf.totalSamples; i++) {
    const t = i / sr;
    const fFloat = Math.min(trace.raceFrames - 1, t * PENDULUM_FPS);
    const f0 = Math.floor(fFloat);
    const frac = fFloat - f0;
    const speed =
      trace.frameMeanSpeed[f0] * (1 - frac) + trace.frameMeanSpeed[Math.min(trace.raceFrames, f0 + 1)] * frac;
    const motionLift = 0.72 + 0.28 * clamp01(speed / 12);

    const fadeIn = smoothstep(0, 0.65, t);
    const chaosWarmth = 0.78 + 0.22 * smoothstep(tSplit - 0.5, tSplit + 2.5, t);
    const baseEnv = fadeIn * chaosWarmth * motionLift * 0.22;

    let l = 0;
    let r = 0;
    for (let v = 0; v < bedVoices.length; v++) {
      const [hz, w, , lfo] = bedVoices[v];
      const sig =
        (Math.sin(twoPi * hz * t) * 0.72 + Math.sin(twoPi * (hz * 1.0018) * t + 0.6) * 0.28) *
        (0.9 + 0.1 * Math.sin(twoPi * lfo * t));
      const val = sig * w * baseEnv;
      l += val * bedGains[v][0];
      r += val * bedGains[v][1];
    }

    // Lush harmonic bloom under the 40.0s winner reveal (faded out by OyrenBrandLayer on end card)
    if (t >= tFinish - 0.05) {
      const resEnv = smoothstep(tFinish, tFinish + 0.55, t) * 0.28;
      for (let v = 0; v < resolveVoices.length; v++) {
        const [hz, w] = resolveVoices[v];
        const sig =
          Math.sin(twoPi * hz * t) * 0.68 + Math.sin(twoPi * (hz * 1.002) * t + 1.1) * 0.32;
        const val = sig * w * resEnv;
        l += val * resGains[v][0];
        r += val * resGains[v][1];
      }
    }

    buf.left[i] += l;
    buf.right[i] += r;
  }
}

/** Synthesize the complete 48 kHz stereo soundtrack from the real DoublePendulumTrace. */
export function synthesizeDoublePendulumAudio(trace: DoublePendulumTrace): CodeReelAudioResult {
  const buf = createStereoBuffer(trace.totalFrames);

  // 1) Whisper-soft breathing harmonic bed
  addAmbientBed(buf, trace);

  // 2) Delicate hypnotic harp pulses during unison swings (0 .. splitTime)
  for (let i = 0; i < trace.unisonNadirTimes.length; i++) {
    const t = trace.unisonNadirTimes[i];
    const deg = i % 2 === 0 ? 0 : 2; // gentle alternating D4 / F#4 clockwork breath
    addFlipTone(buf, 1, t, pentatonicHz(deg) * 0.5, 0.11, 0, 0.22);
  }

  // 3) Prism split shimmer right as the 3 trails peel apart
  const tSplit = trace.splitTime;
  addBellPing(buf, tSplit, pentatonicHz(5), 0.12, -0.45, 0.45); // D5 left
  addBellPing(buf, tSplit + 0.075, pentatonicHz(7), 0.13, 0.0, 0.5); // F#5 center
  addBellPing(buf, tSplit + 0.15, pentatonicHz(8), 0.14, 0.45, 0.58); // A5 right

  // 4) Pleasant musical tone on EVERY real full flip over the top!
  // Distinct consonant ladders per competitor so overlapping flips form lush chords.
  const baseDegrees: readonly [number, number, number] = [2, 3, 5]; // Cyan: F#4+, Gold: A4+, Pink: D5+
  const stepCycle = [0, 1, 2, 3, 4, 5, 4, 3, 5, 6, 7, 5, 6, 8, 7, 8, 9, 10, 11, 12] as const;
  const stereoBias: readonly [number, number, number] = [-0.22, 0.0, 0.22];

  for (const ev of trace.allFlips) {
    const idx = ev.competitorIndex;
    const ladderOffset = stepCycle[(ev.flipNumber - 1) % stepCycle.length];
    const freq = pentatonicHz(baseDegrees[idx] + ladderOffset);
    // Stereo pan blends real outer-bob horizontal coordinate with gentle card-column spatial cue
    const pan = clamp(ev.crestX2 * 0.26 + stereoBias[idx], -0.78, 0.78);
    // Slightly fuller velocity for brisk high-angular-speed whips
    const velBoost = 0.85 + 0.25 * clamp01(Math.abs(ev.crestOmega2) / 14);
    const isFirst = ev === trace.firstFlip;
    const isLateSprint = ev.crestTime >= 35;

    addFlipTone(
      buf,
      idx,
      ev.crestTime,
      freq,
      (isFirst ? 0.26 : isLateSprint ? 0.21 : 0.18) * velBoost,
      pan,
      isFirst ? 0.58 : 0.34,
    );

    // Extra radiant crystalline sparkle on the FIRST FLIP milestone!
    if (isFirst) {
      addBellPing(buf, ev.crestTime + 0.055, freq * 1.5, 0.14, clamp(pan * 0.7, -0.5, 0.5), 0.65);
      addBellPing(buf, ev.crestTime + 0.115, freq * 2.0, 0.11, 0, 0.78);
    }
  }

  // 5) Subtle warm glint on solo lead changes & 3-way ties (never overpowering flip tones)
  for (const m of trace.milestones) {
    if (m.kind === "three-way-tie") {
      addBellPing(buf, m.time + 0.05, pentatonicHz(10), 0.075, 0, 0.38);
    } else if (m.leaderIndex !== null) {
      const pan = stereoBias[m.leaderIndex];
      addBellPing(buf, m.time + 0.045, pentatonicHz(11), 0.08, pan, 0.36);
    }
  }

  // 6) Gentle countdown heartbeat pulses in the final 5 seconds (35, 36, 37, 38, 39 s)
  for (let sec = 35; sec <= 39; sec++) {
    const intensity = 0.055 + 0.015 * (sec - 35);
    addBellPing(buf, sec, pentatonicHz(0) * 0.5, intensity, 0, 0.14);
  }

  // 7) Lush D-major-9 resolving chord right at 40.0 s finish!
  addPayoffChord(buf, RACE_SECONDS, [293.665, 369.994, 440.0, 587.33, 659.255, 880.0], 0.34, 2.4);

  return finalizeCodeReelWav(buf);
}
