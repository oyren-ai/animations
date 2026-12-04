import { addBellPing, finalizeCodeReelWav, type StereoCanvas } from "../code-reels/audio.ts";
import type { CodeReelAudioResult } from "../code-reels/types.ts";
import {
  DRAWING_END_FRAME,
  FOURIER_FPS,
  REVEAL_START_FRAME,
  frameStateAt,
  type FourierPortraitTrace,
} from "./sim.ts";

/**
 * Calm, generative 48 kHz stereo soundtrack driven directly by the real Fourier epicycle motion:
 * - Warm D-major-9 harmonic sine pad whose subtle volume & stereo shimmer follow the live pen
 *   velocity and horizontal coordinate (never harsh, no buzz).
 * - Soft celesta / glass-harp notes triggered at real curvature turning points along the traced
 *   portrait contour, with pitch mapped from the pen tip's vertical height onto a 2.5-octave
 *   D-major pentatonic scale and stereo pan from the pen tip's x position.
 * - Gentle ascending crystalline chime when each new tier of circles blooms (20, 75, 300).
 * - Warm resolving Dmaj9 harp chord when the 300-circle loop closes and Van Gogh's portrait
 *   slides beside the drawing, decaying naturally before the 3 s repository end card.
 */

export const FOURIER_SR = 48000;

// D major pentatonic ladder (D4..D6): consonant, warm, contemplative
const D_PENTATONIC_HZ = [
  293.66, // D4
  329.63, // E4
  369.99, // F#4
  440.0, // A4
  493.88, // B4
  587.33, // D5
  659.25, // E5
  739.99, // F#5
  880.0, // A5
  987.77, // B5
  1174.66, // D6
] as const;

export function heightToPentatonicHz(normY: number): number {
  // Higher in portrait (smaller y) -> higher pitch
  const clamped = Math.max(0, Math.min(1, 1 - normY));
  const idx = Math.min(D_PENTATONIC_HZ.length - 1, Math.floor(clamped * D_PENTATONIC_HZ.length));
  return D_PENTATONIC_HZ[idx];
}

function createCanvas(totalFrames: number): StereoCanvas {
  const totalSamples = Math.round((totalFrames * FOURIER_SR) / FOURIER_FPS);
  return {
    left: new Float32Array(totalSamples),
    right: new Float32Array(totalSamples),
    sampleRate: FOURIER_SR,
    totalSamples,
  };
}

/** Very soft, pure celesta / glass-harp tone with smooth 8 ms attack and velvety exponential tail. */
function addSoftCelesta(
  buf: StereoCanvas,
  timeSec: number,
  freqHz: number,
  amp: number,
  pan: number,
  decaySec = 0.65,
): void {
  const sr = buf.sampleRate;
  const start = Math.round(timeSec * sr);
  const count = Math.round(Math.min(decaySec * 4.5, 2.8) * sr);
  if (start >= buf.totalSamples || count <= 0) return;
  const clampedPan = Math.max(-0.7, Math.min(0.7, pan));
  const angle = (clampedPan + 1) * Math.PI * 0.25;
  const gL = Math.cos(angle);
  const gR = Math.sin(angle);
  const w1 = (2 * Math.PI * freqHz) / sr;
  const w2 = (2 * Math.PI * freqHz * 2) / sr;
  const att = Math.max(1, Math.round(0.008 * sr));
  const invDecay = 1 / (decaySec * sr);
  const invH2 = 1 / (0.14 * sr);

  for (let i = 0; i < count; i++) {
    const idx = start + i;
    if (idx < 0 || idx >= buf.totalSamples) continue;
    const attack = i < att ? 0.5 - 0.5 * Math.cos((Math.PI * i) / att) : 1;
    const env = attack * Math.exp(-i * invDecay);
    const sig = (Math.sin(w1 * i) + 0.16 * Math.sin(w2 * i) * Math.exp(-i * invH2)) * amp * env;
    buf.left[idx] += sig * gL;
    buf.right[idx] += sig * gR;
  }
}

/** Add a continuous warm low-level ambient harmonic pad modulated by the real epicycle motion. */
function addAmbientPad(buf: StereoCanvas, trace: FourierPortraitTrace): void {
  const sr = buf.sampleRate;
  const totalSec = trace.totalFrames / FOURIER_FPS;
  const revealSec = REVEAL_START_FRAME / FOURIER_FPS;
  const sceneEndSec = trace.sceneFrames / FOURIER_FPS;

  // D2/D3/A3/E4/F#4 pure harmonic drone (warm, airy, zero harshness)
  const voices = [
    { hz: 146.83, amp: 0.055, detune: 0.12, panBase: -0.2 }, // D3
    { hz: 220.0, amp: 0.044, detune: -0.15, panBase: 0.2 }, // A3
    { hz: 329.63, amp: 0.022, detune: 0.18, panBase: -0.35 }, // E4
    { hz: 369.99, amp: 0.024, detune: -0.11, panBase: 0.35 }, // F#4
  ] as const;

  const phasesL = voices.map(() => 0);
  const phasesR = voices.map(() => 0);

  for (let i = 0; i < buf.totalSamples; i++) {
    const t = i / sr;
    if (t >= totalSec) break;

    // Gentle fade-in over first 1.2 s, slight bloom at reveal, gentle tail before end card
    const fadeIn = Math.min(1, t / 1.2);
    const fadeOut =
      t > sceneEndSec - 1.5
        ? Math.max(0, 1 - (t - (sceneEndSec - 1.5)) / 3.0)
        : 1;

    // Modulate warmth softly by real epicycle tip speed and x coordinate
    const frameIdx = Math.min(DRAWING_END_FRAME - 1, Math.floor(t * FOURIER_FPS));
    const speed = t < revealSec ? trace.tipSpeed[frameIdx] : 0.008;
    const speedLift = 0.78 + Math.min(0.45, speed * 14);
    const stageLift = t >= 15.0 ? 1.15 : t >= 9.0 ? 1.0 : t >= 4.0 ? 0.9 : 0.8;
    const panShift = t < revealSec ? (trace.tipX[frameIdx] / trace.model.aspect - 0.5) * 0.25 : 0;

    const env = fadeIn * fadeOut * speedLift * stageLift;
    let sumL = 0;
    let sumR = 0;

    for (let v = 0; v < voices.length; v++) {
      const voice = voices[v];
      phasesL[v] += (2 * Math.PI * (voice.hz + voice.detune)) / sr;
      phasesR[v] += (2 * Math.PI * (voice.hz - voice.detune)) / sr;
      const p = Math.max(-0.8, Math.min(0.8, voice.panBase + panShift));
      const a = (p + 1) * Math.PI * 0.25;
      sumL += Math.sin(phasesL[v]) * voice.amp * Math.cos(a);
      sumR += Math.sin(phasesR[v]) * voice.amp * Math.sin(a);
    }

    buf.left[i] += sumL * env;
    buf.right[i] += sumR * env;
  }
}

export function synthesizeFourierPortraitAudio(trace: FourierPortraitTrace): CodeReelAudioResult {
  const buf = createCanvas(trace.totalFrames);

  // 1. Calm warm harmonic drone bed tracking real epicycle energy
  addAmbientPad(buf, trace);

  // 2. Opening invitation chime at t = 0.06 s
  addSoftCelesta(buf, 0.06, 293.66, 0.12, -0.15, 0.9);
  addSoftCelesta(buf, 0.22, 440.0, 0.11, 0.15, 0.9);

  // 3. Stage-transition bloom arpeggios when new circles unlock (20, 75, 300)
  const bloomChords: readonly (readonly number[])[] = [
    [],
    [369.99, 587.33], // Stage 1 (20 circles)
    [440.0, 587.33, 739.99], // Stage 2 (75 circles)
    [293.66, 440.0, 587.33, 739.99, 880.0], // Stage 3 (300 circles)
  ];
  for (const stage of trace.stages) {
    const notes = bloomChords[stage.index];
    if (!notes || notes.length === 0) continue;
    const t0 = stage.startFrame / FOURIER_FPS;
    notes.forEach((hz, k) => {
      const pan = notes.length > 1 ? -0.38 + (0.76 * k) / (notes.length - 1) : 0;
      addSoftCelesta(buf, t0 + k * 0.075, hz, 0.11, pan, 0.85);
    });
  }

  // 4. Contour-driven celesta notes triggered by real curvature turns along the traced portrait
  const minGapSecByStage = [0.34, 0.28, 0.24, 0.19] as const;
  const curvThreshByStage = [0.06, 0.11, 0.16, 0.19] as const;
  let lastNoteSec = 0.35;

  for (let f = 2; f < DRAWING_END_FRAME - 2; f++) {
    const state = frameStateAt(trace, f);
    if (state.phase !== "trace") continue;

    const tSec = f / FOURIER_FPS;
    const minGap = minGapSecByStage[state.stage.index] ?? 0.22;
    if (tSec - lastNoteSec < minGap) continue;

    const c = trace.tipCurvature[f];
    const isPeak = c >= trace.tipCurvature[f - 1] && c >= trace.tipCurvature[f + 1];
    const thresh = curvThreshByStage[state.stage.index] ?? 0.18;
    // Also trigger softly if it has been > 0.65 s on a smooth arc so music stays breathing
    const overdue = tSec - lastNoteSec >= 0.65;

    if ((isPeak && c >= thresh) || overdue) {
      const y = trace.tipY[f];
      const xNorm = trace.tipX[f] / trace.model.aspect;
      const freq = heightToPentatonicHz(y);
      const pan = (xNorm - 0.5) * 1.1;
      const amp = overdue && !isPeak ? 0.065 : Math.min(0.125, 0.075 + c * 0.045);
      addSoftCelesta(buf, tSec, freq, amp, pan, 0.72);
      lastNoteSec = tSec;
    }
  }

  // 5. Completion shimmer when the 300-circle loop closes (t = 25.2 s)
  const finalStage = trace.stages[trace.stages.length - 1];
  const closeSec = (finalStage.startFrame + finalStage.morphFrames + finalStage.traceFrames) / FOURIER_FPS;
  addBellPing(buf, closeSec, 587.33, 0.11, -0.2, 0.9);
  addBellPing(buf, closeSec + 0.07, 880.0, 0.1, 0.2, 1.0);

  // 6. Warm resolving Dmaj9 reveal chord when Van Gogh's portrait slides beside the drawing (t = 26.0 s)
  const revealSec = REVEAL_START_FRAME / FOURIER_FPS;
  const revealChord = [146.83, 293.66, 369.99, 440.0, 659.25, 739.99] as const;
  revealChord.forEach((hz, k) => {
    const pan = -0.45 + (0.9 * k) / (revealChord.length - 1);
    addSoftCelesta(buf, revealSec + k * 0.065, hz, 0.115, pan, 2.2);
  });

  // Gentle crystalline highlight when the 1:1 alignment gleam peaks (+1.9 s into reveal)
  addSoftCelesta(buf, revealSec + 1.85, 1174.66, 0.065, 0.25, 1.4);

  return finalizeCodeReelWav(buf);
}
