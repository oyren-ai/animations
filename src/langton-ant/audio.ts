import { addBellPing, finalizeCodeReelWav, type StereoCanvas } from "../code-reels/audio.ts";
import type { CodeReelAudioResult } from "../code-reels/types.ts";
import {
  HIGHWAY_PERIOD,
  LANGTON_FPS,
  cameraForFrame,
  gridToScreen,
  type LangtonTrace,
} from "./sim.ts";

/**
 * Procedural 48 kHz stereo audio synthesizer for Langton's Ant, driven directly by the real trace:
 * - Soft, warm marimba/kalimba ticks on a D-major pentatonic scale follow every real step:
 *   right turns (unlit -> lit) ring slightly brighter & higher; left turns (lit -> unlit) sound warmer & lower.
 * - During high-speed chaos, ticks thin smoothly into a hushed clockwork/rainfall patter (never buzzy or harsh),
 *   with a delicate low harmonic tension bed rising gently as step approaches 9,977.
 * - When the 104-step highway locks in at step 9,977 / 10,000, the ticks bloom into a repeating periodic ostinato
 *   and a warm D-major-9 harmonic pad swells smoothly underneath, panning rightward as the highway marches off screen.
 */

export const LANGTON_SR = 48000;

// D-major pentatonic ladder spanning 2.5 octaves (consonant even during dense passages)
const PENTATONIC_SEMITONES = [0, 2, 4, 7, 9] as const;
const BASE_D4_HZ = 293.6648; // D4

function pentatonicHz(degree: number): number {
  const clamped = Math.max(0, Math.min(14, Math.floor(degree)));
  const oct = Math.floor(clamped / PENTATONIC_SEMITONES.length);
  const semi = oct * 12 + PENTATONIC_SEMITONES[clamped % PENTATONIC_SEMITONES.length];
  return BASE_D4_HZ * 2 ** (semi / 12);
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
  const totalSamples = Math.round((totalFrames * LANGTON_SR) / LANGTON_FPS);
  return {
    left: new Float32Array(totalSamples),
    right: new Float32Array(totalSamples),
    sampleRate: LANGTON_SR,
    totalSamples,
  };
}

/**
 * Soft, pleasant kalimba/wooden tick: pure sine + gentle octave harmonic, smooth 2.5 ms attack
 * (zero harsh transient click), warm exponential tail whose richness blooms during the highway.
 */
function addSoftTick(
  buf: StereoCanvas,
  timeSec: number,
  freqHz: number,
  amp: number,
  pan: number,
  decaySec: number,
  warmth: number,
): void {
  const sr = buf.sampleRate;
  const start = Math.round(timeSec * sr);
  const count = Math.round(Math.min(decaySec * 4.5, 0.55) * sr);
  if (start >= buf.totalSamples || count <= 0) return;
  const [gL, gR] = panGains(pan);
  const w1 = (2 * Math.PI * freqHz) / sr;
  const w2 = w1 * 2;
  const w3 = w1 * 3;
  const attack = Math.max(1, Math.round(0.0028 * sr));
  const h2Amp = 0.14 + 0.16 * warmth;
  const h3Amp = 0.03 + 0.05 * warmth;

  for (let i = 0; i < count; i++) {
    const idx = start + i;
    if (idx < 0 || idx >= buf.totalSamples) continue;
    const t = i / sr;
    const att = i < attack ? i / attack : 1;
    const env = att * Math.exp(-t / decaySec);
    const sig =
      (Math.sin(w1 * i) +
        h2Amp * Math.sin(w2 * i) * Math.exp(-t * 18) +
        h3Amp * Math.sin(w3 * i) * Math.exp(-t * 36)) *
      amp *
      env;
    buf.left[idx] += sig * gL;
    buf.right[idx] += sig * gR;
  }
}

/**
 * Continuous atmospheric harmonic layer:
 * - Whisper-soft low tension breath (D2 + A2) during deep chaos building toward step 10,000.
 * - Rich, luminous D-major-9 pad swell (D3, A3, F#4, A4, D5, E5) that opens seamlessly when the
 *   highway locks in and sustains warmly while the highway marches off screen.
 */
function addHarmonicSwell(buf: StereoCanvas, trace: LangtonTrace): void {
  const sr = buf.sampleRate;
  const tHighway = trace.frameHighwayStart / LANGTON_FPS;
  const tChaosDeep = 12.5;
  const tSceneEnd = trace.sceneFrames / LANGTON_FPS;

  // Pad voices: [freqHz, weight, pan, lfoRateHz, entryDelaySec]
  const padVoices: readonly [number, number, number, number, number][] = [
    [146.832, 0.24, -0.12, 0.22, 0.0], // D3 warm root
    [220.0, 0.2, 0.15, 0.28, 0.25], // A3 fifth
    [369.994, 0.16, -0.35, 0.34, 0.8], // F#4 luminous third
    [440.0, 0.14, 0.32, 0.31, 1.3], // A4 upper fifth
    [587.33, 0.11, -0.22, 0.42, 2.0], // D5 shimmer octave
    [659.255, 0.08, 0.42, 0.37, 2.8], // E5 major ninth wonder
  ];

  // Subtle low tension pair during deep chaos
  const tensionVoices: readonly [number, number][] = [
    [73.416, 0.055], // D2
    [110.0, 0.04], // A2
  ];

  const padGains = padVoices.map(([, , pan]) => panGains(pan));
  const twoPi = 2 * Math.PI;

  // Render across full buffer (OyrenBrandLayer applies smooth cosine audio fade during the 3s end card)
  for (let i = 0; i < buf.totalSamples; i++) {
    const t = i / sr;

    // 1) Quiet anticipation breath during chaos (fades gently into the highway bloom)
    const chaosIn = smoothstep(tChaosDeep, tHighway - 1.2, t);
    const chaosOut = 1 - smoothstep(tHighway + 0.5, tHighway + 3.2, t);
    const tensionEnv = chaosIn * chaosOut;
    if (tensionEnv > 0.0005) {
      let s = 0;
      for (const [hz, w] of tensionVoices) {
        s += Math.sin(twoPi * hz * t) * w;
      }
      const val = s * tensionEnv * 0.55;
      buf.left[i] += val;
      buf.right[i] += val;
    }

    // 2) Highway harmonic swell (blooms over ~4s from highway lock, gently settles at end)
    if (t >= tHighway - 0.1) {
      const elapsed = t - tHighway;
      const masterOut = 1 - 0.25 * smoothstep(tSceneEnd - 1.5, tSceneEnd + 2.5, t);
      // Gentle rhythmic breath locked roughly to ~0.95 Hz
      const pulse = 0.92 + 0.08 * Math.sin(twoPi * 0.96 * elapsed);

      let lSum = 0;
      let rSum = 0;
      for (let v = 0; v < padVoices.length; v++) {
        const [hz, w, , lfo, delay] = padVoices[v];
        const env = smoothstep(delay, delay + 3.6, elapsed) * masterOut;
        if (env <= 0.0005) continue;
        // Soft detuned pair for rich chorus warmth without harsh harmonics
        const sig =
          (Math.sin(twoPi * hz * t) * 0.65 +
            Math.sin(twoPi * (hz * 1.0022) * t + 0.7) * 0.35) *
          (0.88 + 0.12 * Math.sin(twoPi * lfo * t));
        const amp = sig * w * env * pulse * 0.42;
        lSum += amp * padGains[v][0];
        rSum += amp * padGains[v][1];
      }
      buf.left[i] += lSum;
      buf.right[i] += rSum;
    }
  }
}

/** Synthesize the complete 48 kHz stereo soundtrack from the recorded Langton's Ant trace. */
export function synthesizeLangtonAntAudio(trace: LangtonTrace): CodeReelAudioResult {
  const buf = createStereoBuffer(trace.totalFrames);
  const tHighway = trace.frameHighwayStart / LANGTON_FPS;

  // 1) Step-driven soft ticks across every frame of the live scene
  let prevStep = 0;
  let lastTickTime = -1;

  for (let f = 0; f < trace.sceneFrames; f++) {
    const curStep = trace.frameStep[f];
    const delta = curStep - prevStep;
    const tFrame = f / LANGTON_FPS;

    if (delta > 0) {
      const speed = trace.frameSpeedMult[f];
      const inHighway = curStep >= trace.highwayStartStep;
      const hwProgress = inHighway ? smoothstep(tHighway, tHighway + 4.5, tFrame) : 0;

      // Cap voiced ticks per frame so high-speed chaos sounds silky, never buzzy:
      // 1x: every single real step (1 tick when it steps)
      // 6x-240x chaos: at most 1 tick per frame with gentle minimum spacing (~42 ms)
      // Highway (20x-65x): rhythmic periodic ostinato ticks that swell in warmth & resonance!
      const minSpacingSec = inHighway
        ? 0.068 - 0.012 * hwProgress
        : speed <= 2
          ? 0.05
          : speed <= 35
            ? 0.062
            : 0.048;

      const maxVoicesThisFrame = speed <= 2 ? delta : 1;
      for (let v = 0; v < maxVoicesThisFrame; v++) {
        const s = prevStep + Math.floor(((v + 0.5) * delta) / maxVoicesThisFrame);
        const tickTime = (f + (v + 0.5) / maxVoicesThisFrame) / LANGTON_FPS;
        if (tickTime - lastTickTime < minSpacingSec) continue;
        lastTickTime = tickTime;

        const prevCell = trace.stepPrevState[s]; // 0 = dark (right turn), 1 = lit (left turn)
        const gx = trace.stepX[s];
        const gy = trace.stepY[s];
        const cam = cameraForFrame(f, curStep);
        const screenPos = gridToScreen(cam, gx, gy);

        // Stereo pan follows the ant's real screen X position (drifting softly right as it marches off-screen)
        const pan = clamp(((screenPos.sx - 540) / 540) * 0.58, -0.55, 0.72);
        const offFade = screenPos.sx > 1080 ? clamp01(1 - (screenPos.sx - 1080) / 360) : 1;

        let freq: number;
        let amp: number;
        let decay: number;
        let warmth: number;

        if (inHighway) {
          // Lock pitch motif directly to the real 104-step highway cycle phase + turn direction!
          const cyclePhase = (s - trace.highwayStartStep) % HIGHWAY_PERIOD;
          const motifSlot = Math.floor((cyclePhase / HIGHWAY_PERIOD) * 8);
          const motifDegrees = [5, 7, 9, 10, 12, 10, 9, 7] as const;
          const degree = motifDegrees[motifSlot] + (prevCell === 0 ? 1 : 0);
          freq = pentatonicHz(degree);
          // Swell ticks in amplitude & resonant tail as the highway establishes itself
          amp = (0.125 + 0.075 * hwProgress) * (0.35 + 0.65 * offFade);
          decay = 0.085 + 0.095 * hwProgress;
          warmth = 0.55 + 0.45 * hwProgress;
        } else {
          // Early rules & chaos: pitch tracks real Manhattan distance from origin + rule direction (0=right higher, 1=left lower)
          const dist = Math.abs(gx) + Math.abs(gy);
          const baseDegree = prevCell === 0 ? 6 : 3;
          const spatialOffset = Math.min(5, Math.floor(dist / 9));
          freq = pentatonicHz(baseDegree + spatialOffset);
          // Soft, tactile amplitude that stays delicate even during 240x chaos
          const speedSoften = speed <= 2 ? 1.0 : speed <= 35 ? 0.8 : 0.58;
          amp = 0.115 * speedSoften;
          decay = speed <= 2 ? 0.075 : 0.048;
          warmth = prevCell === 0 ? 0.3 : 0.15;
        }

        addSoftTick(buf, tickTime, freq, amp, pan, decay, warmth);
      }
    }
    prevStep = curStep;
  }

  // 2) Crystalline harmonic chime right as step 10,000 arrives and the speed slows down!
  const t10k = trace.frameStep10000 / LANGTON_FPS;
  addBellPing(buf, t10k, 587.33, 0.14, 0.0, 0.65); // D5
  addBellPing(buf, t10k + 0.09, 880.0, 0.11, 0.18, 0.72); // A5
  addBellPing(buf, t10k + 0.18, 1174.66, 0.085, 0.3, 0.85); // D6

  // 3) Delicate glass bell accents on each completed 104-step highway cycle while visible on screen!
  let lastCycle = 0;
  for (let f = trace.frameHighwayStart; f < trace.sceneFrames; f++) {
    const s = trace.frameStep[f];
    const cycle = Math.floor((s - trace.highwayStartStep) / HIGHWAY_PERIOD);
    if (cycle > lastCycle) {
      lastCycle = cycle;
      const cam = cameraForFrame(f, s);
      const { sx } = gridToScreen(cam, trace.stepX[s], trace.stepY[s]);
      if (sx < 1220) {
        const pan = clamp(((sx - 540) / 540) * 0.65, -0.3, 0.72);
        const fade = sx > 1080 ? clamp01(1 - (sx - 1080) / 160) : 1;
        const bellDegrees = [10, 12, 11, 14] as const;
        const hz = pentatonicHz(bellDegrees[cycle % bellDegrees.length]);
        const swell = smoothstep(1, 5, cycle);
        addBellPing(buf, f / LANGTON_FPS, hz, (0.055 + 0.04 * swell) * fade, pan, 0.42);
      }
    }
  }

  // 4) Lush warm harmonic pad swell that blooms when the highway appears
  addHarmonicSwell(buf, trace);

  return finalizeCodeReelWav(buf);
}
