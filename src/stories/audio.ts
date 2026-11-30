import { encodeStereoPcm16WavBytes } from "../shared/wav.ts";
import type { StoryDefinition } from "./types.ts";

export const STORY_AUDIO_SAMPLE_RATE = 48000;

interface StereoBuf {
  left: Float32Array;
  right: Float32Array;
  sampleRate: number;
}

export interface StoryAudioResult {
  readonly wav: Uint8Array;
  readonly integratedLufs: number;
  readonly truePeakDb: number;
}

function panGains(pan: number): { left: number; right: number } {
  const clamped = Math.max(-1, Math.min(1, Number.isFinite(pan) ? pan : 0));
  const angle = ((clamped + 1) * Math.PI) / 4;
  return { left: Math.cos(angle), right: Math.sin(angle) };
}

function createStereoBuffer(durationSec: number): StereoBuf {
  const len = Math.max(STORY_AUDIO_SAMPLE_RATE, Math.ceil(durationSec * STORY_AUDIO_SAMPLE_RATE));
  return {
    left: new Float32Array(len),
    right: new Float32Array(len),
    sampleRate: STORY_AUDIO_SAMPLE_RATE,
  };
}

/** Crisp mechanical clock/watch tick or tock (alternating pitch & stereo micro-pan). */
function addClockTick(buf: StereoBuf, atSec: number, isMajor: boolean, index: number): void {
  const start = Math.max(0, Math.round(atSec * buf.sampleRate));
  const durSec = 0.095;
  const count = Math.round(durSec * buf.sampleRate);
  const f1 = isMajor ? 2280 : 1820;
  const f2 = isMajor ? 4150 : 3320;
  const fBody = isMajor ? 520 : 440;
  const gain = isMajor ? 0.52 : 0.3;
  const { left: gL, right: gR } = panGains(index % 2 === 0 ? -0.14 : 0.14);

  for (let i = 0; i < count && start + i < buf.left.length; i++) {
    const t = i / buf.sampleRate;
    const clickEnv = Math.exp(-t * 165);
    const bodyEnv = Math.exp(-t * 58);
    const sample =
      gain *
      (0.55 * clickEnv * Math.sin(2 * Math.PI * f1 * t) +
        0.3 * clickEnv * Math.sin(2 * Math.PI * f2 * t) +
        0.28 * bodyEnv * Math.sin(2 * Math.PI * fBody * t));
    buf.left[start + i] += sample * gL;
    buf.right[start + i] += sample * gR;
  }
}

/** Sharp, clean mystery reveal cue: tight sub-thump + clear harmonic chime. */
function addRevealCue(buf: StereoBuf, atSec: number): void {
  const start = Math.max(0, Math.round(atSec * buf.sampleRate));
  const durSec = 1.15;
  const count = Math.round(durSec * buf.sampleRate);
  for (let i = 0; i < count && start + i < buf.left.length; i++) {
    const t = i / buf.sampleRate;
    const attack = Math.min(1, t / 0.005);
    const subFreq = 118 * Math.exp(-t * 4.5) + 52;
    const sub = 0.42 * attack * Math.exp(-t * 6.5) * Math.sin(2 * Math.PI * subFreq * t);
    const chimeA = 0.22 * attack * Math.exp(-t * 3.4) * Math.sin(2 * Math.PI * 587.33 * t);
    const chimeB = 0.18 * attack * Math.exp(-t * 3.0) * Math.sin(2 * Math.PI * 880.0 * t);
    const chimeC = 0.11 * attack * Math.exp(-t * 4.2) * Math.sin(2 * Math.PI * 1174.66 * t);
    const tail = Math.min(1, (durSec - t) / 0.08);
    buf.left[start + i] += (sub + chimeA * 0.92 + chimeB * 1.05 + chimeC * 0.85) * tail;
    buf.right[start + i] += (sub + chimeA * 1.05 + chimeB * 0.92 + chimeC * 1.1) * tail;
  }
}

/** Soft neutral ping for intermediate step confirmations or deadpan punchline beats. */
function addSoftPing(buf: StereoBuf, atSec: number, frequency: number, gain = 0.18): void {
  const start = Math.max(0, Math.round(atSec * buf.sampleRate));
  const durSec = 0.45;
  const count = Math.round(durSec * buf.sampleRate);
  for (let i = 0; i < count && start + i < buf.left.length; i++) {
    const t = i / buf.sampleRate;
    const attack = Math.min(1, t / 0.01);
    const env = gain * attack * Math.exp(-t * 7.5);
    const s = Math.sin(2 * Math.PI * frequency * t) + 0.15 * Math.sin(4 * Math.PI * frequency * t);
    buf.left[start + i] += env * s * 0.96;
    buf.right[start + i] += env * s * 1.04;
  }
}

/** Warm restrained harmonic pad (avoids harsh speech presence band 2-5 kHz). */
function addWarmPad(
  buf: StereoBuf,
  startSec: number,
  durationSec: number,
  frequencies: readonly number[],
  gain: number,
  spread = 0.55,
): void {
  if (frequencies.length === 0 || durationSec <= 0) return;
  const start = Math.max(0, Math.round(startSec * buf.sampleRate));
  const count = Math.round(durationSec * buf.sampleRate);
  const perVoice = gain / Math.sqrt(frequencies.length);

  for (let v = 0; v < frequencies.length; v++) {
    const f = frequencies[v];
    const pan = frequencies.length === 1 ? 0 : ((v / (frequencies.length - 1)) * 2 - 1) * spread;
    const { left: gL, right: gR } = panGains(pan);
    const fL = f * 0.9985;
    const fR = f * 1.0015;
    for (let i = 0; i < count && start + i < buf.left.length; i++) {
      const t = i / buf.sampleRate;
      const rem = (count - i) / buf.sampleRate;
      const fadeIn = Math.min(1, t / 0.4);
      const fadeOut = Math.min(1, rem / 0.5);
      const breathe = 0.92 + 0.08 * Math.sin(2 * Math.PI * 0.25 * t + v * 1.3);
      const env = perVoice * fadeIn * fadeOut * breathe;
      const sL = Math.sin(2 * Math.PI * fL * t) + 0.14 * Math.sin(4 * Math.PI * fL * t);
      const sR = Math.sin(2 * Math.PI * fR * t + 0.4) + 0.14 * Math.sin(4 * Math.PI * fR * t + 0.4);
      buf.left[start + i] += env * sL * gL;
      buf.right[start + i] += env * sR * gR;
    }
  }
}

/** ITU-R BS.1770-4 K-weighting cascade at 48 kHz. */
function applyKWeighting48k(input: Float32Array): Float32Array {
  const out = new Float32Array(input.length);
  const b10 = 1.53512485958697;
  const b11 = -2.69169618940638;
  const b12 = 1.19839281085285;
  const a11 = -1.69065929318241;
  const a12 = 0.73248077421585;
  const b20 = 1.0;
  const b21 = -2.0;
  const b22 = 1.0;
  const a21 = -1.99004745483398;
  const a22 = 0.99007225036621;

  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  let u1 = 0, u2 = 0, v1 = 0, v2 = 0;

  for (let i = 0; i < input.length; i++) {
    const x0 = input[i];
    const y0 = b10 * x0 + b11 * x1 + b12 * x2 - a11 * y1 - a12 * y2;
    x2 = x1;
    x1 = x0;
    y2 = y1;
    y1 = y0;

    const v0 = b20 * y0 + b21 * u1 + b22 * u2 - a21 * v1 - a22 * v2;
    u2 = u1;
    u1 = y0;
    v2 = v1;
    v1 = v0;
    out[i] = v0;
  }
  return out;
}

function measureLufs(left: Float32Array, right: Float32Array): number {
  const kwL = applyKWeighting48k(left);
  const kwR = applyKWeighting48k(right);
  const blockSamples = Math.round(0.4 * STORY_AUDIO_SAMPLE_RATE);
  const hopSamples = Math.round(0.1 * STORY_AUDIO_SAMPLE_RATE);
  const energies: number[] = [];

  for (let start = 0; start + blockSamples <= left.length; start += hopSamples) {
    let sum = 0;
    for (let i = 0; i < blockSamples; i++) {
      const l = kwL[start + i];
      const r = kwR[start + i];
      sum += l * l + r * r;
    }
    energies.push(sum / blockSamples);
  }
  const absGateZ = 10 ** ((-70 + 0.691) / 10);
  const aboveAbs = energies.filter((z) => z > absGateZ);
  let meanZ = 1e-12;
  if (aboveAbs.length > 0) {
    const meanAbs = aboveAbs.reduce((a, b) => a + b, 0) / aboveAbs.length;
    const relGateLufs = -0.691 + 10 * Math.log10(meanAbs) - 10;
    const relGateZ = 10 ** ((relGateLufs + 0.691) / 10);
    const aboveRel = aboveAbs.filter((z) => z > relGateZ);
    meanZ = aboveRel.length > 0 ? aboveRel.reduce((a, b) => a + b, 0) / aboveRel.length : meanAbs;
  }
  return -0.691 + 10 * Math.log10(Math.max(1e-12, meanZ));
}

function catmullRom(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    0.5 *
    (2 * p1 +
      (-p0 + p2) * t +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
  );
}

function measureTruePeakDb(left: Float32Array, right: Float32Array): number {
  let maxPeak = 0;
  for (const ch of [left, right]) {
    const n = ch.length;
    for (let i = 0; i < n; i++) {
      const a = Math.abs(ch[i]);
      if (a > maxPeak) maxPeak = a;
      if (i >= 1 && i < n - 2) {
        const p0 = ch[i - 1];
        const p1 = ch[i];
        const p2 = ch[i + 1];
        const p3 = ch[i + 2];
        for (const frac of [0.25, 0.5, 0.75]) {
          const v = Math.abs(catmullRom(p0, p1, p2, p3, frac));
          if (v > maxPeak) maxPeak = v;
        }
      }
    }
  }
  return 20 * Math.log10(Math.max(1e-9, maxPeak));
}

function softLimit(x: number, ceiling: number): number {
  const knee = ceiling * 0.78;
  const ax = Math.abs(x);
  if (ax <= knee) return x;
  const headroom = Math.max(1e-6, ceiling - knee);
  const limited = knee + headroom * Math.tanh((ax - knee) / headroom);
  return x < 0 ? -limited : limited;
}

function masterToTarget(
  buf: StereoBuf,
  targetLufs = -14.0,
  ceilingDbTp = -1.8,
): { integratedLufs: number; truePeakDb: number } {
  const ceilingLin = 10 ** ((ceilingDbTp - 0.15) / 20);
  for (let pass = 0; pass < 4; pass++) {
    const cur = measureLufs(buf.left, buf.right);
    if (!Number.isFinite(cur) || cur < -65) break;
    const delta = Math.max(-18, Math.min(24, targetLufs - cur));
    if (Math.abs(delta) < 0.05) break;
    const g = 10 ** (delta / 20);
    for (let i = 0; i < buf.left.length; i++) {
      buf.left[i] = softLimit(buf.left[i] * g, ceilingLin);
      buf.right[i] = softLimit(buf.right[i] * g, ceilingLin);
    }
  }
  let peak = measureTruePeakDb(buf.left, buf.right);
  if (peak > ceilingDbTp) {
    const trim = 10 ** ((ceilingDbTp - peak - 0.05) / 20);
    for (let i = 0; i < buf.left.length; i++) {
      buf.left[i] *= trim;
      buf.right[i] *= trim;
    }
    peak = measureTruePeakDb(buf.left, buf.right);
  }
  return { integratedLufs: measureLufs(buf.left, buf.right), truePeakDb: peak };
}

const MYSTERY_CHORDS: readonly (readonly number[])[] = [
  [110.0, 164.81, 220.0], // Am5 tension
  [116.54, 164.81, 220.0], // Bb/A suspense
  [98.0, 146.83, 220.0], // Gsus2
  [110.0, 164.81, 261.63], // Am
];

const HUMOUR_CHORDS: readonly (readonly number[])[] = [
  [130.81, 196.0, 261.63], // C
  [110.0, 164.81, 220.0], // Am
  [116.54, 174.61, 220.0], // F/Bb warm dry
  [98.0, 146.83, 196.0], // G
];

const CLOSE_CHORD = [130.81, 196.0, 261.63, 329.63, 392.0] as const;

/**
 * Synthesize deterministic 48 kHz stereo PCM16 WAV for any story (M1-M3 mystery ticking/reveal
 * or H1-H3 dry restrained bed ready for voiceover). Mastered to -14 LUFS, <= -1.5 dBTP.
 */
export function buildStoryAudio(story: StoryDefinition): StoryAudioResult {
  const buf = createStereoBuffer(story.durationSec);
  const chords = story.kind === "mystery" ? MYSTERY_CHORDS : HUMOUR_CHORDS;
  const barSec = 4.0;
  const padGain = story.kind === "mystery" ? 0.14 : 0.18;

  for (let bar = 0; bar * barSec < story.closeStartSec; bar++) {
    const start = bar * barSec;
    const dur = Math.min(barSec + 0.45, story.closeStartSec - start + 0.35);
    addWarmPad(buf, start, dur, chords[bar % chords.length], padGain, 0.55);
  }

  // Mystery clock ticks (alternating major 1 Hz ticks & minor half-second tocks)
  story.audioEvents.ticksSec.forEach((sec, idx) => {
    addClockTick(buf, sec, idx % 2 === 0, idx);
  });

  // Sharp reveal cues
  for (const sec of story.audioEvents.revealsSec) {
    addRevealCue(buf, sec);
  }

  // Intermediate pings (e.g., A/B surviving or comedic beat)
  story.audioEvents.pingsSec.forEach((sec, idx) => {
    addSoftPing(buf, sec, idx % 2 === 0 ? 523.25 : 587.33, 0.22);
  });

  // Subtle low cut pulse
  story.audioEvents.cutsSec.forEach((sec, idx) => {
    addSoftPing(buf, Math.max(0, sec - 0.03), idx % 2 === 0 ? 196.0 : 220.0, 0.08);
  });

  // Warm close chord on Oyren close card
  const closeDur = Math.max(0.5, story.durationSec - story.closeStartSec);
  addWarmPad(buf, story.closeStartSec, closeDur, CLOSE_CHORD, 0.2, 0.7);
  addSoftPing(buf, story.closeStartSec + 0.05, 523.25, 0.12);

  // Smooth cosine fade-out across final 1.4 s
  const fadeSamples = Math.min(buf.left.length, Math.round(1.4 * STORY_AUDIO_SAMPLE_RATE));
  const fadeStart = buf.left.length - fadeSamples;
  for (let i = 0; i < fadeSamples; i++) {
    const g = 0.5 + 0.5 * Math.cos((Math.PI * i) / Math.max(1, fadeSamples - 1));
    buf.left[fadeStart + i] *= g;
    buf.right[fadeStart + i] *= g;
  }

  const targetLufs = story.kind === "mystery" ? -14.0 : -18.0;
  const master = masterToTarget(buf, targetLufs, -1.8);
  return {
    wav: encodeStereoPcm16WavBytes(buf.left, buf.right, STORY_AUDIO_SAMPLE_RATE),
    integratedLufs: master.integratedLufs,
    truePeakDb: master.truePeakDb,
  };
}
