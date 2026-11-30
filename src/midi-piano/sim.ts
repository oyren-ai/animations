import { clamp, clamp01, hash01, lerp, smoothstep } from "../midi/kit.ts";
import type { MidiNote } from "../midi/types.ts";

/** Framing-standard stage bounds: x = 50..1030 (width 980, centred on 540), y = 290..1590 (centred on 940). */
export const PIANO_STAGE = {
  left: 50,
  right: 1030,
  top: 290,
  hudBottom: 366,
  caseLeft: 66,
  caseRight: 1014,
  harpTop: 392,
  bridgeBottom: 1094,
  actionTop: 1100,
  actionBottom: 1296,
  keyboardTop: 1326,
  keyboardBottom: 1564,
  bottom: 1590,
} as const;

export const PIANO_LOW_PITCH = 31;  // G1 (authentic lowest bass octave in Joplin's 1902 bar 4)
export const PIANO_HIGH_PITCH = 88; // E6 (authentic highest treble octave in Joplin's 1902 bar 7)

const NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"] as const;
const ACCIDENTAL_PCS = new Set([1, 3, 6, 8, 10]);

export function isPianoAccidental(pitch: number): boolean {
  return ACCIDENTAL_PCS.has(((pitch % 12) + 12) % 12);
}

export function pianoPitchName(pitch: number): string {
  const pc = ((pitch % 12) + 12) % 12;
  const oct = Math.floor(pitch / 12) - 1;
  return `${NOTE_NAMES[pc]}${oct}`;
}

export interface PianoString {
  readonly index: number;
  readonly pitch: number;
  readonly label: string;
  readonly accidental: boolean;
  /** Copper-wound bass strings (G1..E3) vs bright steel treble strings (F3..E6). */
  readonly isBassWound: boolean;
  /** String & felt hammer X position (evenly distributed symmetrically about x = 540). */
  readonly stringX: number;
  /** Curved grand-piano cast-iron hitch/bridge Y (long bass left -> short treble right). */
  readonly bridgeY: number;
  /** Strike line Y where the felt hammer hits the string inside the cutaway harp. */
  readonly strikeY: number;
  /** Lower cutaway keyboard key X & width. */
  readonly keyX: number;
  readonly keyWidth: number;
  /** Normalized pitch 0 (G1) .. 1 (E6). */
  readonly u: number;
  /** Visual standing-wave oscillation frequency in Hz. */
  readonly vibHz: number;
  readonly hue: number;
}

export interface HammerStrikeEvent {
  readonly index: number;
  readonly note: MidiNote;
  readonly stringIndex: number;
  readonly pitch: number;
  readonly tOn: number;
  readonly tOff: number;
  readonly vel01: number;
  readonly hue: number;
  readonly seed: number;
}

export interface PianoPlan {
  readonly strings: readonly PianoString[];
  readonly naturalStrings: readonly PianoString[];
  readonly accidentalStrings: readonly PianoString[];
  readonly events: readonly HammerStrikeEvent[];
  readonly byString: readonly (readonly HammerStrikeEvent[])[];
  readonly stringByPitch: ReadonlyMap<number, number>;
}

/**
 * Build the 58-key cutaway concert grand piano (G1 = 31 .. E6 = 88):
 * - Upper harp: 58 graduated strings (copper-wound bass -> steel treble) inside a gilt cast-iron frame.
 * - Middle cutaway action: 58 pivoted wooden hammer shanks with crimson-and-ivory felt heads + lifting dampers.
 * - Lower console: authentic concert ivory & ebony manual (34 naturals + 24 accidentals) centred on x = 540.
 */
export function buildPianoPlan(notes: readonly MidiNote[]): PianoPlan {
  const totalStrings = PIANO_HIGH_PITCH - PIANO_LOW_PITCH + 1; // 58
  const naturalPitches: number[] = [];
  for (let p = PIANO_LOW_PITCH; p <= PIANO_HIGH_PITCH; p++) {
    if (!isPianoAccidental(p)) naturalPitches.push(p);
  }

  // Symmetric 34-natural-key concert deck spanning x = 84..996 (mid = 540.0)
  const deckLeft = 84;
  const deckRight = 996;
  const natSlotW = (deckRight - deckLeft) / naturalPitches.length;
  const natKeyW = natSlotW * 0.9;
  const accKeyW = natSlotW * 0.58;

  const naturalKeyX = new Map<number, number>();
  naturalPitches.forEach((pitch, idx) => {
    naturalKeyX.set(pitch, deckLeft + (idx + 0.5) * natSlotW);
  });

  // 58 strings & hammers spanning symmetrically x = 90..990 (mid = 540.0)
  const strLeft = 90;
  const strRight = 990;

  const strings: PianoString[] = [];
  const stringByPitch = new Map<number, number>();

  for (let i = 0; i < totalStrings; i++) {
    const pitch = PIANO_LOW_PITCH + i;
    const u = i / Math.max(1, totalStrings - 1);
    const acc = isPianoAccidental(pitch);
    const stringX = lerp(strLeft, strRight, u);
    // Classic concert grand S-curve bentside: long copper bass on left -> crisp short treble on right
    const bridgeY = lerp(418, 792, 1 - Math.pow(1 - u, 1.55));
    const strikeY = PIANO_STAGE.bridgeBottom - lerp(62, 34, u);

    let keyX: number;
    if (!acc) {
      keyX = naturalKeyX.get(pitch)!;
    } else {
      const loX = naturalKeyX.get(pitch - 1) ?? deckLeft;
      const hiX = naturalKeyX.get(pitch + 1) ?? deckRight;
      keyX = (loX + hiX) * 0.5;
    }

    const s: PianoString = {
      index: i,
      pitch,
      label: pianoPitchName(pitch),
      accidental: acc,
      isBassWound: pitch <= 52, // G1..E3 copper-wound bass strings
      stringX,
      bridgeY,
      strikeY,
      keyX,
      keyWidth: acc ? accKeyW : natKeyW,
      u,
      vibHz: lerp(12, 31, u),
      hue: lerp(32, 76, u),
    };
    stringByPitch.set(pitch, i);
    strings.push(s);
  }

  const sorted = [...notes].sort((a, b) => a.timeSec - b.timeSec || a.pitch - b.pitch);
  const byStringMut: HammerStrikeEvent[][] = strings.map(() => []);
  const events: HammerStrikeEvent[] = [];

  for (const n of sorted) {
    const clamped = clamp(Math.round(n.pitch), PIANO_LOW_PITCH, PIANO_HIGH_PITCH);
    const sIdx = stringByPitch.get(clamped);
    if (sIdx === undefined) continue;
    const s = strings[sIdx];
    const tOn = n.timeSec;
    const tOff = tOn + Math.max(0.07, n.durationSec);
    const ev: HammerStrikeEvent = {
      index: events.length,
      note: n,
      stringIndex: sIdx,
      pitch: clamped,
      tOn,
      tOff,
      vel01: clamp01(n.velocity / 127),
      hue: s.hue,
      seed: hash01(events.length * 41 + clamped * 17),
    };
    events.push(ev);
    byStringMut[sIdx].push(ev);
  }

  return {
    strings,
    naturalStrings: strings.filter((s) => !s.accidental),
    accidentalStrings: strings.filter((s) => s.accidental),
    events,
    byString: byStringMut,
    stringByPitch,
  };
}

export interface PianoKeyState {
  /** Key depression 0 (rest) .. 1 (pressed). */
  readonly keyDown: number;
  /** Felt hammer throw 0 (rest rail) .. 1 (striking string at exact note-on, then fast escapement rebound). */
  readonly hammerThrow: number;
  /** Felt damper lift 0 (resting on string) .. 1 (lifted clear while key is held). */
  readonly damperLift: number;
  /** Transverse standing-wave amplitude of the struck string 0..1. */
  readonly vibration: number;
  /** Instantaneous contact flash 0..1 right as the felt head meets the string. */
  readonly strikeFlash: number;
  /** Velocity of most recent strike. */
  readonly vel01: number;
}

function upperBoundOnset(events: readonly HammerStrikeEvent[], t: number): number {
  let lo = 0;
  let hi = events.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (events[mid].tOn <= t) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

export function pianoKeyStateAt(events: readonly HammerStrikeEvent[], t: number): PianoKeyState {
  if (!events.length) {
    return { keyDown: 0, hammerThrow: 0, damperLift: 0, vibration: 0, strikeFlash: 0, vel01: 0 };
  }
  const nextIdx = upperBoundOnset(events, t);
  let keyDown = 0;
  let hammerThrow = 0;
  let damperLift = 0;
  let vibration = 0;
  let strikeFlash = 0;
  let vel01 = 0;

  // Anticipation wind-up of key & hammer during the 45 ms leading into next note-on
  if (nextIdx < events.length) {
    const nxt = events[nextIdx];
    const dtPre = nxt.tOn - t;
    if (dtPre > 0 && dtPre <= 0.048) {
      const pre = smoothstep(0.048, 0, dtPre);
      keyDown = Math.max(keyDown, pre * 0.65);
      hammerThrow = Math.max(hammerThrow, pre * 0.92);
      damperLift = Math.max(damperLift, pre * 0.85);
      vel01 = Math.max(vel01, nxt.vel01);
    }
  }

  // Active & recently decaying notes on this string
  const startScan = Math.max(0, nextIdx - 3);
  for (let k = startScan; k < nextIdx; k++) {
    const ev = events[k];
    const sinceOn = t - ev.tOn;
    if (sinceOn < 0 || sinceOn > 2.4) continue;

    // Key stays down through note-off, releases over 65 ms
    const kd = t <= ev.tOff ? 1 : Math.max(0, 1 - (t - ev.tOff) / 0.065);
    keyDown = Math.max(keyDown, kd);

    // Damper lifts while key is held and seats smoothly over 80 ms on release
    const dl = t <= ev.tOff ? 1 : Math.max(0, 1 - (t - ev.tOff) / 0.08);
    damperLift = Math.max(damperLift, dl);

    // True piano escapement: hammer strikes string at tOn (throw=1), rebounds briskly to check position (~0.25) over 55 ms
    if (sinceOn <= 0.014) {
      hammerThrow = Math.max(hammerThrow, 1.0);
    } else if (sinceOn <= 0.075) {
      const reb = smoothstep(0.014, 0.075, sinceOn);
      hammerThrow = Math.max(hammerThrow, lerp(1.0, kd * 0.22, reb));
    } else {
      hammerThrow = Math.max(hammerThrow, kd * 0.22);
    }

    // Crisp contact flash at the strike line
    if (sinceOn <= 0.14) {
      strikeFlash = Math.max(strikeFlash, Math.exp(-sinceOn * 24) * (0.65 + 0.35 * ev.vel01));
    }

    // String rings naturally while held, damps quickly once felt damper seats at tOff
    const heldDecay = Math.exp(-sinceOn * 1.45);
    const dampedDecay = t > ev.tOff ? Math.exp(-(t - ev.tOff) * 14.0) : 1;
    vibration = Math.max(vibration, heldDecay * dampedDecay * (0.5 + 0.5 * ev.vel01));
    vel01 = Math.max(vel01, ev.vel01);
  }

  return {
    keyDown: clamp01(keyDown),
    hammerThrow: clamp01(hammerThrow),
    damperLift: clamp01(damperLift),
    vibration: clamp01(vibration),
    strikeFlash: clamp01(strikeFlash),
    vel01: clamp01(vel01),
  };
}

export function hammerCountAt(plan: PianoPlan, t: number): number {
  return upperBoundOnset(plan.events, t + 1e-6);
}

export function pianoProgressAt(t: number, endSec: number): number {
  return clamp01(t / Math.max(0.1, endSec));
}

export function entertainerSectionLabelAt(t: number, endSec: number): string {
  if (t < 0) return "READY";
  const u = t / Math.max(0.1, endSec);
  if (u < 0.112) return "INTRO · C MAJOR";
  if (u < 0.556) return "THEME A · RAGTIME";
  if (u < 0.955) return "THEME A · REPEAT";
  return "FINALE · C MAJOR";
}
