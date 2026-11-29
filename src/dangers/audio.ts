import { VIDEO } from "../settings.ts";
import { mulberry32 } from "../shared/prng.ts";
import { encodeStereoPcm16WavBytes } from "../shared/wav.ts";
import type { DangerAudioResult, DangerSoundEvent } from "./types.ts";

export const DANGER_SR = 48000;
const SAMPLES_PER_FRAME = DANGER_SR / VIDEO.fps;

interface StereoBuf {
  readonly left: Float32Array;
  readonly right: Float32Array;
  readonly totalSamples: number;
}

function panGains(pan: number): [number, number] {
  const c = Math.max(-1, Math.min(1, pan));
  const a = (c + 1) * Math.PI * 0.25;
  return [Math.cos(a), Math.sin(a)];
}

function addTone(
  buf: StereoBuf,
  startSec: number,
  durSec: number,
  f0: number,
  f1: number,
  amp: number,
  pan: number,
  overtone = 0.25,
  attackSec = 0.004,
): void {
  const start = Math.round(startSec * DANGER_SR);
  const count = Math.round(durSec * DANGER_SR);
  if (start >= buf.totalSamples || count <= 0) return;
  const [gL, gR] = panGains(pan);
  let phase = 0;
  const attN = Math.max(1, Math.round(attackSec * DANGER_SR));
  for (let i = 0; i < count; i++) {
    const idx = start + i;
    if (idx < 0 || idx >= buf.totalSamples) continue;
    const t = i / DANGER_SR;
    const u = i / count;
    const f = f1 + (f0 - f1) * Math.exp(-u * 5.2);
    phase += (2 * Math.PI * f) / DANGER_SR;
    const att = i < attN ? i / attN : 1;
    const env = att * Math.exp(-u * 4.4);
    const sig = (Math.sin(phase) + overtone * Math.sin(phase * 2.01) * Math.exp(-u * 6)) * amp * env;
    buf.left[idx] += sig * gL;
    buf.right[idx] += sig * gR;
  }
}

function addFilteredNoise(
  buf: StereoBuf,
  startSec: number,
  durSec: number,
  amp: number,
  pan: number,
  seed: number,
  smoothAlpha = 0.25,
): void {
  const start = Math.round(startSec * DANGER_SR);
  const count = Math.round(durSec * DANGER_SR);
  if (start >= buf.totalSamples || count <= 0) return;
  const [gL, gR] = panGains(pan);
  const rng = mulberry32(seed);
  let lp = 0;
  let hpPrev = 0;
  for (let i = 0; i < count; i++) {
    const idx = start + i;
    if (idx < 0 || idx >= buf.totalSamples) continue;
    const u = i / count;
    const white = rng() * 2 - 1;
    lp += smoothAlpha * (white - lp);
    const band = lp - 0.55 * hpPrev;
    hpPrev = lp;
    const env = Math.min(1, u * 18) * Math.exp(-u * 4.5);
    const sig = band * amp * env;
    buf.left[idx] += sig * gL;
    buf.right[idx] += sig * gR;
  }
}

function addShimmerSweep(
  buf: StereoBuf,
  startSec: number,
  durSec: number,
  fStart: number,
  fEnd: number,
  amp: number,
  pan: number,
): void {
  const start = Math.round(startSec * DANGER_SR);
  const count = Math.round(durSec * DANGER_SR);
  if (start >= buf.totalSamples || count <= 0) return;
  const [gL, gR] = panGains(pan);
  let p1 = 0;
  let p2 = 0;
  for (let i = 0; i < count; i++) {
    const idx = start + i;
    if (idx < 0 || idx >= buf.totalSamples) continue;
    const u = i / count;
    const f = fStart + (fEnd - fStart) * (u * u * (3 - 2 * u));
    p1 += (2 * Math.PI * f) / DANGER_SR;
    p2 += (2 * Math.PI * f * 1.007) / DANGER_SR;
    const env = Math.sin(Math.PI * Math.min(1, u * 1.08)) * Math.exp(-u * 1.2);
    const sig = (0.55 * Math.sin(p1) + 0.45 * Math.sin(p2) + 0.18 * Math.sin(p1 * 2)) * amp * env;
    buf.left[idx] += sig * gL;
    buf.right[idx] += sig * gR;
  }
}

/** Synthesize deterministic 48 kHz stereo PCM16 WAV from exact cause-and-effect simulation events. */
export function synthesizeDangerWav(
  events: readonly DangerSoundEvent[],
  totalFrames: number,
  seed: number,
): DangerAudioResult {
  const totalSamples = Math.round(totalFrames * SAMPLES_PER_FRAME);
  const buf: StereoBuf = {
    left: new Float32Array(totalSamples),
    right: new Float32Array(totalSamples),
    totalSamples,
  };

  for (let idx = 0; idx < events.length; idx++) {
    const ev = events[idx];
    const t = ev.frame / VIDEO.fps;
    const g = ev.gain ?? 1;
    const p = ev.pitch ?? 1;
    const pan = ev.pan;
    const evSeed = (seed ^ Math.imul(idx + 1, 2654435761)) >>> 0;

    switch (ev.kind) {
      case "footstep":
        addTone(buf, t, 0.045, 220 * p, 115 * p, 0.065 * g, pan, 0.12, 0.002);
        break;
      case "pickup":
        addTone(buf, t, 0.075, 520 * p, 740 * p, 0.13 * g, pan, 0.3, 0.002);
        break;
      case "ssdWrite":
        // Tactile flash-cell thump + solid-state click
        addTone(buf, t, 0.11, 165 * p, 88 * p, 0.22 * g, pan, 0.22, 0.002);
        addTone(buf, t, 0.045, 920 * p, 640 * p, 0.11 * g, pan, 0.35, 0.001);
        break;
      case "buildFail":
        // Clear low two-note error buzz
        addTone(buf, t, 0.14, 195 * p, 175 * p, 0.2 * g, pan, 0.45, 0.003);
        addTone(buf, t + 0.11, 0.18, 148 * p, 128 * p, 0.22 * g, pan, 0.45, 0.003);
        break;
      case "swapSpill":
        // Deep hydraulic latch + rumble when memory fills and swap spills
        addTone(buf, t, 0.36, 130 * p, 58 * p, 0.3 * g, pan, 0.3, 0.005);
        addFilteredNoise(buf, t, 0.22, 0.14 * g, pan, evSeed, 0.18);
        break;
      case "shred":
        // Crisp mechanical snip + paper tear
        addFilteredNoise(buf, t, 0.095, 0.26 * g, pan, evSeed, 0.55);
        addTone(buf, t, 0.06, 680 * p, 310 * p, 0.12 * g, pan, 0.4, 0.001);
        break;
      case "drawerOpen":
        // Metallic rail slide + brass latch click
        addFilteredNoise(buf, t, 0.28, 0.16 * g, pan, evSeed, 0.26);
        addTone(buf, t + 0.02, 0.08, 420, 560, 0.11 * g, pan, 0.28, 0.003);
        addTone(buf, t + 0.24, 0.07, 840, 620, 0.14 * g, pan, 0.35, 0.002);
        break;
      case "keyLift":
        // Bright brass key chime
        addTone(buf, t, 0.26, 1180 * p, 1175 * p, 0.17 * g, pan, 0.42, 0.002);
        addTone(buf, t + 0.028, 0.24, 1765 * p, 1760 * p, 0.12 * g, pan, 0.3, 0.002);
        break;
      case "doorSend":
        // Hollow door swing whoosh + outbound transmission ping
        addFilteredNoise(buf, t, 0.22, 0.15 * g, pan, evSeed, 0.22);
        addTone(buf, t + 0.06, 0.22, 760 * p, 420 * p, 0.2 * g, pan, 0.22, 0.003);
        addTone(buf, t + 0.16, 0.24, 520 * p, 290 * p, 0.15 * g, Math.min(1, pan + 0.25), 0.18, 0.003);
        break;
      case "scanTick":
        addTone(buf, t, 0.04, 720 * p, 760 * p, 0.075 * g, pan, 0.2, 0.002);
        break;
      case "inkReveal":
        // Eerie shimmering reveal sweep as invisible ink ignites
        addShimmerSweep(buf, t, 1.35, 340 * p, 780 * p, 0.24 * g, pan);
        break;
      case "visorFlip":
        // Crisp low-to-high hijack switch tone
        addTone(buf, t, 0.12, 260, 250, 0.2 * g, pan, 0.35, 0.002);
        addTone(buf, t + 0.08, 0.28, 690, 640, 0.22 * g, pan, 0.4, 0.003);
        break;
      case "emptySonar":
        // Neutral hollow sonar ping showing empty floor (no keys there)
        addTone(buf, t, 0.32, 392, 390, 0.14 * g, pan, 0.15, 0.005);
        addTone(buf, t + 0.28, 0.34, 330, 328, 0.12 * g, pan, 0.15, 0.005);
        break;
      case "splitOpen":
        // Clean harmonic glass glide into separate-machine comparison
        addShimmerSweep(buf, t, 0.65, 261.63, 523.25, 0.19 * g, 0);
        addTone(buf, t + 0.1, 0.7, 392.0, 392.0, 0.13 * g, 0.25, 0.18, 0.02);
        break;
      case "beatShift":
        // Tight crisp chapter chime for the 20s cut
        addTone(buf, t, 0.18, 440 * p, 587.33 * p, 0.18 * g, 0, 0.2, 0.003);
        break;
      case "closingChord": {
        // Calm warm resolving chord sustaining cleanly through the closing line into the end card
        const notes = [261.63, 329.63, 392.0, 493.88, 523.25];
        for (let n = 0; n < notes.length; n++) {
          const notePan = -0.45 + (0.9 * n) / (notes.length - 1);
          addTone(buf, t + n * 0.055, 3.8, notes[n], notes[n], 0.14 * g, notePan, 0.18, 0.025);
        }
        break;
      }
    }
  }

  // Soft saturation + ceiling normalization (<= -2.5 dBFS) + DC-free tail
  const ceiling = 0.75;
  let meanL = 0;
  let meanR = 0;
  for (let i = 0; i < totalSamples; i++) {
    meanL += buf.left[i];
    meanR += buf.right[i];
  }
  meanL /= Math.max(1, totalSamples);
  meanR /= Math.max(1, totalSamples);

  let rawPeak = 0;
  for (let i = 0; i < totalSamples; i++) {
    const l = Math.tanh((buf.left[i] - meanL) * 1.15) / 1.15;
    const r = Math.tanh((buf.right[i] - meanR) * 1.15) / 1.15;
    buf.left[i] = l;
    buf.right[i] = r;
    const m = Math.max(Math.abs(l), Math.abs(r));
    if (m > rawPeak) rawPeak = m;
  }

  const gain = rawPeak > 1e-6 ? Math.min(2.6, ceiling / rawPeak) : 1;
  const fadeSamples = Math.round(0.08 * DANGER_SR);
  let peak = 0;
  let sumSq = 0;
  for (let i = 0; i < totalSamples; i++) {
    const tail = i > totalSamples - fadeSamples ? (totalSamples - i) / fadeSamples : 1;
    const l = Math.max(-ceiling, Math.min(ceiling, buf.left[i] * gain * tail));
    const r = Math.max(-ceiling, Math.min(ceiling, buf.right[i] * gain * tail));
    buf.left[i] = l;
    buf.right[i] = r;
    const m = Math.max(Math.abs(l), Math.abs(r));
    if (m > peak) peak = m;
    sumSq += (l * l + r * r) * 0.5;
  }

  const rms = Math.sqrt(sumSq / Math.max(1, totalSamples));
  const peakDb = peak > 1e-9 ? 20 * Math.log10(peak) : -120;
  const rmsDb = rms > 1e-9 ? 20 * Math.log10(rms) : -120;
  const wav = encodeStereoPcm16WavBytes(buf.left, buf.right, DANGER_SR);
  return { wav, peakDb, rmsDb };
}
