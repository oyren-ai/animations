import { clamp, clamp01, hash01, lerp, smoothstep } from "../midi/kit.ts";
import type { MidiNote } from "../midi/types.ts";

/** Framing-standard stage bounds: x = 50..1030 (width 980, centred on 540), y = 290..1590 (centred on 940). */
export const VIBE_STAGE = {
  left: 50,
  right: 1030,
  top: 290,
  hudBottom: 366,
  frameLeft: 76,
  frameRight: 1004,
  upperBarTop: 432,
  upperBarBottom: 604,
  lowerBarTop: 626,
  lowerBarBottom: 842,
  fanRailY: 886,
  resTop: 902,
  resMaxBottom: 1418,
  pedalTop: 1476,
  pedalBottom: 1546,
  bottom: 1590,
} as const;

export const VIBE_LOW_PITCH = 43;  // G2 (lowest note of Bach BWV 846 mm. 1-19)
export const VIBE_HIGH_PITCH = 81; // A5 (highest note of Bach BWV 846 mm. 1-19)
export const VIBE_MOTOR_HZ = 5.4;

const NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"] as const;
const ACCIDENTAL_PCS = new Set([1, 3, 6, 8, 10]);

export function isVibeAccidental(pitch: number): boolean {
  return ACCIDENTAL_PCS.has(((pitch % 12) + 12) % 12);
}

export function vibePitchName(pitch: number): string {
  const pc = ((pitch % 12) + 12) % 12;
  const oct = Math.floor(pitch / 12) - 1;
  return `${NOTE_NAMES[pc]}${oct}`;
}

export interface VibeBar {
  readonly index: number;
  readonly pitch: number;
  readonly label: string;
  readonly accidental: boolean;
  readonly cx: number;
  readonly width: number;
  readonly topY: number;
  readonly bottomY: number;
  readonly strikeY: number;
  /** Resonator tube bottom Y (graduated concert arch: long bass left -> short treble right). */
  readonly resBottomY: number;
  readonly u: number;
  readonly hue: number;
}

export interface VibeStrikeEvent {
  readonly index: number;
  readonly note: MidiNote;
  readonly barIndex: number;
  readonly pitch: number;
  readonly tOn: number;
  readonly tOff: number;
  readonly vel01: number;
  /** Assigned mallet 0..3 (0..1 left-hand bass/tenor, 2..3 right-hand arpeggio). */
  readonly mallet: number;
  readonly hue: number;
  readonly seed: number;
}

export interface VibePlan {
  readonly bars: readonly VibeBar[];
  readonly naturalBars: readonly VibeBar[];
  readonly accidentalBars: readonly VibeBar[];
  readonly events: readonly VibeStrikeEvent[];
  readonly byBar: readonly (readonly VibeStrikeEvent[])[];
  readonly byMallet: readonly (readonly VibeStrikeEvent[])[];
  readonly barByPitch: ReadonlyMap<number, number>;
}

/**
 * Build the 39-bar Motorized Concert Vibraphone (G2 = 43 .. A5 = 81):
 * - Upper chromatic tier: 16 anodized-silver accidental alloy bars.
 * - Lower chromatic tier: 23 brushed champagne-gold natural alloy bars centred on x = 540.
 * - Below every bar: vertical resonator tube with a motorized 5.4 Hz spinning butterfly pulsator disc.
 * - Four articulated yarn mallets (2 LH + 2 RH) assigned cleanly without crossing.
 */
export function buildVibePlan(notes: readonly MidiNote[]): VibePlan {
  const naturalPitches: number[] = [];
  for (let p = VIBE_LOW_PITCH; p <= VIBE_HIGH_PITCH; p++) {
    if (!isVibeAccidental(p)) naturalPitches.push(p);
  }
  // 23 natural bars spanning x = 94..986 (mid = 540.0 exact)
  const deckLeft = 94;
  const deckRight = 986;
  const slotW = (deckRight - deckLeft) / naturalPitches.length;
  const natW = slotW * 0.84;
  const accW = slotW * 0.72;

  const natX = new Map<number, number>();
  naturalPitches.forEach((p, idx) => {
    natX.set(p, deckLeft + (idx + 0.5) * slotW);
  });

  const bars: VibeBar[] = [];
  const barByPitch = new Map<number, number>();
  const totalBars = VIBE_HIGH_PITCH - VIBE_LOW_PITCH + 1; // 39

  for (let i = 0; i < totalBars; i++) {
    const pitch = VIBE_LOW_PITCH + i;
    const u = i / Math.max(1, totalBars - 1);
    const acc = isVibeAccidental(pitch);
    let cx: number;
    if (!acc) {
      cx = natX.get(pitch)!;
    } else {
      const lo = natX.get(pitch - 1) ?? deckLeft;
      const hi = natX.get(pitch + 1) ?? deckRight;
      cx = (lo + hi) * 0.5;
    }
    const barScale = lerp(1.0, 0.72, u);
    const topY = acc
      ? lerp(VIBE_STAGE.upperBarTop, VIBE_STAGE.upperBarTop + 34, u)
      : lerp(VIBE_STAGE.lowerBarTop, VIBE_STAGE.lowerBarTop + 26, u);
    const bottomY = acc
      ? topY + (VIBE_STAGE.upperBarBottom - VIBE_STAGE.upperBarTop) * barScale
      : topY + (VIBE_STAGE.lowerBarBottom - VIBE_STAGE.lowerBarTop) * barScale;
    const strikeY = lerp(topY, bottomY, 0.56);
    const resBottomY = lerp(VIBE_STAGE.resMaxBottom, VIBE_STAGE.resTop + 175, Math.pow(u, 0.88));

    const bar: VibeBar = {
      index: i,
      pitch,
      label: vibePitchName(pitch),
      accidental: acc,
      cx,
      width: acc ? accW : natW,
      topY,
      bottomY,
      strikeY,
      resBottomY,
      u,
      hue: lerp(188, 68, u), // cool cyan bass -> bright champagne-lime treble
    };
    barByPitch.set(pitch, i);
    bars.push(bar);
  }

  const sorted = [...notes].sort((a, b) => a.timeSec - b.timeSec || a.pitch - b.pitch);
  const byBarMut: VibeStrikeEvent[][] = bars.map(() => []);
  const byMalletMut: VibeStrikeEvent[][] = [[], [], [], []];
  const events: VibeStrikeEvent[] = [];
  const lastMalletTime = [-99, -99, -99, -99];
  const lastMalletX = [260, 420, 620, 800];

  for (const n of sorted) {
    const clamped = clamp(Math.round(n.pitch), VIBE_LOW_PITCH, VIBE_HIGH_PITCH);
    const bIdx = barByPitch.get(clamped);
    if (bIdx === undefined) continue;
    const bar = bars[bIdx];
    const tOn = n.timeSec;
    const tOff = tOn + Math.max(0.14, n.durationSec);

    // Track 2 (bass/tenor) -> mallets 0 & 1; Track 1 (RH arpeggio) -> mallets 2 & 3
    const pair: readonly [number, number] = n.track === 2 ? [0, 1] : [2, 3];
    let chosen = pair[0];
    let bestCost = Infinity;
    for (const m of pair) {
      const dt = tOn - lastMalletTime[m];
      const dx = Math.abs(bar.cx - lastMalletX[m]);
      const busyPen = dt < 0.09 ? 5000 : 0;
      const cost = busyPen + dx - Math.min(0.4, dt) * 140;
      if (cost < bestCost) {
        bestCost = cost;
        chosen = m;
      }
    }
    lastMalletTime[chosen] = tOn;
    lastMalletX[chosen] = bar.cx;

    const ev: VibeStrikeEvent = {
      index: events.length,
      note: n,
      barIndex: bIdx,
      pitch: clamped,
      tOn,
      tOff,
      vel01: clamp01(n.velocity / 127),
      mallet: chosen,
      hue: bar.hue,
      seed: hash01(events.length * 31 + clamped * 13),
    };
    events.push(ev);
    byBarMut[bIdx].push(ev);
    byMalletMut[chosen].push(ev);
  }

  return {
    bars,
    naturalBars: bars.filter((b) => !b.accidental),
    accidentalBars: bars.filter((b) => b.accidental),
    events,
    byBar: byBarMut,
    byMallet: byMalletMut,
    barByPitch,
  };
}

function upperBoundStrike(events: readonly VibeStrikeEvent[], t: number): number {
  let lo = 0;
  let hi = events.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (events[mid].tOn <= t) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

export interface VibeBarState {
  readonly recoil: number;
  readonly glow: number;
  readonly tremoloGlow: number;
  readonly strikeFlash: number;
}

export function vibeBarStateAt(barEvents: readonly VibeStrikeEvent[], t: number): VibeBarState {
  if (!barEvents.length) {
    return { recoil: 0, glow: 0, tremoloGlow: 0, strikeFlash: 0 };
  }
  const nextIdx = upperBoundStrike(barEvents, t);
  let recoil = 0;
  let glow = 0;
  let strikeFlash = 0;

  for (let k = Math.max(0, nextIdx - 3); k < nextIdx; k++) {
    const ev = barEvents[k];
    const age = t - ev.tOn;
    if (age < 0 || age > 3.2) continue;

    if (age <= 0.16) {
      recoil = Math.max(recoil, Math.sin((age / 0.16) * Math.PI) * Math.exp(-age * 9) * (0.65 + 0.35 * ev.vel01));
      strikeFlash = Math.max(strikeFlash, Math.exp(-age * 20) * (0.7 + 0.3 * ev.vel01));
    }
    const heldDecay = Math.exp(-age * 1.15);
    const damperDecay = t > ev.tOff ? Math.exp(-(t - ev.tOff) * 5.2) : 1;
    glow = Math.max(glow, heldDecay * damperDecay * (0.55 + 0.45 * ev.vel01));
  }

  // Motorized 5.4 Hz spinning butterfly-disc tremolo shimmer inside the resonator tube!
  const discOpen = 0.5 + 0.5 * Math.cos(t * VIBE_MOTOR_HZ * Math.PI * 2);
  const tremoloGlow = glow * (0.55 + 0.45 * discOpen);

  return {
    recoil: clamp01(recoil),
    glow: clamp01(glow),
    tremoloGlow: clamp01(tremoloGlow),
    strikeFlash: clamp01(strikeFlash),
  };
}

export interface MalletPose {
  readonly x: number;
  readonly y: number;
  readonly lift: number;
  readonly hitting: number;
}

export function malletPoseAt(plan: VibePlan, malletIdx: number, t: number): MalletPose {
  const evs = plan.byMallet[malletIdx];
  const restXs = [240, 420, 620, 810];
  const restY = VIBE_STAGE.lowerBarBottom + 32;
  if (!evs.length) return { x: restXs[malletIdx], y: restY, lift: 1, hitting: 0 };

  const nextIdx = upperBoundStrike(evs, t);
  const prev = nextIdx > 0 ? evs[nextIdx - 1] : null;
  const next = nextIdx < evs.length ? evs[nextIdx] : null;

  if (!prev && next) {
    const bar = plan.bars[next.barIndex];
    const pre = clamp01(1 - (next.tOn - t) / 0.55);
    const ease = smoothstep(0, 1, pre);
    return {
      x: lerp(restXs[malletIdx], bar.cx, ease),
      y: lerp(restY, bar.strikeY, ease),
      lift: 1 - Math.pow(ease, 3),
      hitting: 0,
    };
  }

  if (prev && !next) {
    const bar = plan.bars[prev.barIndex];
    const age = t - prev.tOn;
    const ret = smoothstep(0.15, 0.9, age);
    const lift = age < 0.08 ? age / 0.08 : 1;
    return {
      x: lerp(bar.cx, restXs[malletIdx], ret),
      y: lerp(bar.strikeY, restY, ret),
      lift: clamp01(lift),
      hitting: age <= 0.05 ? 1 - age / 0.05 : 0,
    };
  }

  const pBar = plan.bars[prev!.barIndex];
  const nBar = plan.bars[next!.barIndex];
  const span = Math.max(0.05, next!.tOn - prev!.tOn);
  const u = clamp01((t - prev!.tOn) / span);
  const smoothU = smoothstep(0, 1, u);
  // Crisp parabolic arc between bars, touching down to lift = 0 at exact note-on!
  const lift = Math.sin(u * Math.PI);
  const agePrev = t - prev!.tOn;
  const hitting = agePrev <= 0.045 ? 1 - agePrev / 0.045 : 0;
  return {
    x: lerp(pBar.cx, nBar.cx, smoothU),
    y: lerp(pBar.strikeY, nBar.strikeY, smoothU),
    lift: clamp01(lift),
    hitting: clamp01(hitting),
  };
}

export function vibeStrikeCountAt(plan: VibePlan, t: number): number {
  return upperBoundStrike(plan.events, t + 1e-6);
}

export function preludeSectionLabelAt(t: number, endSec: number): string {
  if (t < 0) return "READY";
  const u = t / Math.max(0.1, endSec);
  if (u < 0.21) return "C MAJOR · OPENING";
  if (u < 0.58) return "G MAJOR · MODULATION";
  if (u < 0.94) return "DESCENDING SEQUENCE";
  return "C MAJOR · CADENCE";
}
