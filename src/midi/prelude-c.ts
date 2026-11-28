import type { MidiWriteNote, MidiWriteTrack } from "./write.ts";

/**
 * Johann Sebastian Bach — "Prelude in C Major", BWV 846 (The Well-Tempered Clavier I, 1722, public domain).
 *
 * Transcribed bar-by-bar from the Mutopia Project public-domain LilyPond score
 * (https://www.mutopiaproject.org/ftp/BachJS/BWV846/wtk1-prelude1/wtk1-prelude1.ly):
 * Complete Bars 1-19 (304 exact notes across all 3 voices), ending cleanly on Bach's authentic
 * Bar 19 G7 -> C major home-key tonic cadence (C3-E3-G3-C4-E4). Zero invented bars or filler.
 */

export const PRELUDE_C_OPENING_MOTIF = [60, 64, 67, 72, 76, 67, 72, 76] as const;

interface PreludeBar {
  readonly bar: number;
  readonly bass: number;
  readonly tenor: number;
  readonly rh6: readonly [number, number, number, number, number, number];
}

const BARS_1_19: readonly PreludeBar[] = [
  { bar: 1, bass: 60, tenor: 64, rh6: [67, 72, 76, 67, 72, 76] },
  { bar: 2, bass: 60, tenor: 62, rh6: [69, 74, 77, 69, 74, 77] },
  { bar: 3, bass: 59, tenor: 62, rh6: [67, 74, 77, 67, 74, 77] },
  { bar: 4, bass: 60, tenor: 64, rh6: [67, 72, 76, 67, 72, 76] },
  { bar: 5, bass: 60, tenor: 64, rh6: [69, 76, 81, 69, 76, 81] },
  { bar: 6, bass: 60, tenor: 62, rh6: [66, 69, 74, 66, 69, 74] },
  { bar: 7, bass: 59, tenor: 62, rh6: [67, 74, 79, 67, 74, 79] },
  { bar: 8, bass: 59, tenor: 60, rh6: [64, 67, 72, 64, 67, 72] },
  { bar: 9, bass: 57, tenor: 60, rh6: [64, 67, 72, 64, 67, 72] },
  { bar: 10, bass: 50, tenor: 57, rh6: [62, 66, 72, 62, 66, 72] },
  { bar: 11, bass: 55, tenor: 59, rh6: [62, 67, 71, 62, 67, 71] },
  { bar: 12, bass: 55, tenor: 58, rh6: [64, 67, 73, 64, 67, 73] },
  { bar: 13, bass: 53, tenor: 57, rh6: [62, 69, 74, 62, 69, 74] },
  { bar: 14, bass: 53, tenor: 56, rh6: [62, 65, 71, 62, 65, 71] },
  { bar: 15, bass: 52, tenor: 55, rh6: [60, 67, 72, 60, 67, 72] },
  { bar: 16, bass: 52, tenor: 53, rh6: [57, 60, 65, 57, 60, 65] },
  { bar: 17, bass: 50, tenor: 53, rh6: [57, 60, 65, 57, 60, 65] },
  { bar: 18, bass: 43, tenor: 50, rh6: [55, 59, 65, 55, 59, 65] },
  { bar: 19, bass: 48, tenor: 52, rh6: [55, 60, 64, 55, 60, 64] },
];

function cleanNoOverlap(notes: MidiWriteNote[]): MidiWriteNote[] {
  notes.sort((a, b) => a.beat - b.beat || a.pitch - b.pitch);
  const byPitch = new Map<number, MidiWriteNote[]>();
  for (const n of notes) {
    const list = byPitch.get(n.pitch) ?? [];
    if (list.length > 0) {
      const prev = list[list.length - 1];
      const maxDur = n.beat - prev.beat - 0.03;
      if (prev.durationBeats > maxDur) prev.durationBeats = Math.max(0.06, maxDur);
    }
    list.push(n);
    byPitch.set(n.pitch, list);
  }
  const merged = Array.from(byPitch.values()).flat();
  merged.sort((a, b) => a.beat - b.beat || a.pitch - b.pitch);
  return merged;
}

export function buildPreludeCVibraphoneTracks(): readonly MidiWriteTrack[] {
  const rh: MidiWriteNote[] = [];
  const lh: MidiWriteNote[] = [];

  for (let i = 0; i < BARS_1_19.length; i++) {
    const row = BARS_1_19[i];
    const barBeat = i * 4;
    const isFinalBar = i === BARS_1_19.length - 1;

    for (let half = 0; half < 2; half++) {
      const hBeat = barBeat + half * 2;
      const isFinalHalf = isFinalBar && half === 1;
      const bassDur = isFinalHalf ? 2.6 : 1.92;
      const tenorDur = isFinalHalf ? 2.35 : 1.68;

      // Exact Bach left-hand sustained bass (beat 0.00) and tenor (beat 0.25)
      lh.push({ beat: hBeat, durationBeats: bassDur, pitch: row.bass, velocity: half === 0 ? 94 : 86 });
      lh.push({ beat: hBeat + 0.25, durationBeats: tenorDur, pitch: row.tenor, velocity: half === 0 ? 84 : 78 });

      // Exact Bach right-hand 6 sixteenth-note arpeggios (beats 0.50 .. 1.75)
      for (let k = 0; k < 6; k++) {
        const onset = hBeat + 0.5 + k * 0.25;
        const p = row.rh6[k];
        // Sustain smoothly across the half-bar (pedal tone), trimmed cleanly before repeat at k+3
        const rawDur = isFinalHalf ? Math.max(0.85, 2.6 - (0.5 + k * 0.25)) : (k < 3 ? 0.68 : Math.max(0.32, 1.95 - (0.5 + k * 0.25)));
        const vel = k === 2 || k === 5 ? 92 : k === 1 || k === 4 ? 84 : 78;
        rh.push({ beat: onset, durationBeats: rawDur, pitch: p, velocity: isFinalBar ? vel - 4 : vel });
      }
    }
  }

  return [
    {
      name: "Vibraphone Arpeggio",
      channel: 0,
      program: 11, // General MIDI Vibraphone
      notes: cleanNoOverlap(rh),
    },
    {
      name: "Vibraphone Bass & Tenor",
      channel: 1,
      program: 11, // General MIDI Vibraphone
      notes: cleanNoOverlap(lh),
    },
  ];
}
