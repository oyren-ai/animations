/**
 * Synthetic test tracks for the cue detection (generated, never recorded; nothing here imitates any piece):
 * plucked tones with a few decaying harmonics on the C major pentatonic, ending on a C major chord.
 *
 * - "soft": a quiet part, a build (louder and denser), a climax, a short breath, then a final chord that
 *   decays to silence (the shape of a nocturne's ending);
 * - "loud": loud and fast all the way (no quiet passage), a final loud chord, a short ring-out, silence
 *   (the shape of a march or galop ending);
 * - applause: white noise after the music, to check that it is left out.
 * `truth` holds the times the detector should find.
 */
import { mulberry32 } from "../shared/prng.ts";
import type { Pcm } from "./pcm.ts";

export type FixtureKind = "soft" | "loud";
export type FixtureTruth = {
  resolution: number;
  /** when the final chord's decay falls under -50 dBFS (computed from the synthesis) */
  lastChordEnd: number;
  buildStart: number;
  climax: [number, number];
  quietUntil: number | null;
  applauseFrom: number | null;
};

const C_MAJOR_PENTA = [60, 62, 64, 67, 69];
const hz = (m: number) => 440 * 2 ** ((m - 69) / 12);

function pluck(buf: Float32Array, sr: number, t: number, midi: number, amp: number, decay: number, seconds: number): void {
  const a = Math.round(t * sr);
  const n = Math.round(seconds * sr);
  const f = hz(midi);
  for (let i = 0; i < n && a + i < buf.length; i++) {
    const x = i / sr;
    const env = Math.min(1, i / (0.005 * sr)) * Math.exp(-x / decay);
    let v = 0;
    for (let h = 1; h <= 4; h++) v += Math.sin(2 * Math.PI * f * h * x) / (h * h);
    buf[a + i] += amp * env * v * 0.8;
  }
}

const db = (d: number) => 10 ** (d / 20);

export function makeFixture(kind: FixtureKind, opts: { seconds?: number; applause?: boolean; sampleRate?: number } = {}): { pcm: Pcm; truth: FixtureTruth } {
  const sr = opts.sampleRate ?? 48000;
  const rand = mulberry32(kind === "soft" ? 7 : 11);
  const total = opts.seconds ?? (kind === "soft" ? 36 : 30);
  const tail = opts.applause ? 8 : 5;
  const buf = new Float32Array(Math.round((total + tail) * sr));
  const note = () => C_MAJOR_PENTA[Math.floor(rand() * 5)] + 12 * Math.floor(rand() * 2);
  let truth: FixtureTruth;
  const chordDecay = kind === "soft" ? 0.8 : 0.25;
  const chordDb = kind === "soft" ? -16 : -8;
  const R = total - (kind === "soft" ? 8 : 4);
  if (kind === "soft") {
    // quiet part, then a build of rising level and density, a climax, a breath, the final chord
    const quietUntil = R - 18;
    const climaxFrom = R - 4;
    for (let t = 0.5; t < quietUntil; t += 1.0) pluck(buf, sr, t, note(), db(-40), 0.6, 1.2);
    for (let t = quietUntil; t < climaxFrom; ) {
      const p = (t - quietUntil) / (climaxFrom - quietUntil);
      pluck(buf, sr, t, note(), db(-36 + 22 * p), 0.4, 0.8);
      t += 0.5 - 0.3 * p;
    }
    for (let t = climaxFrom; t < R - 1; t += 0.15) pluck(buf, sr, t, note() + 12 * Math.floor(rand() * 2), db(-12), 0.3, 0.6);
    truth = { resolution: R, lastChordEnd: 0, buildStart: quietUntil, climax: [climaxFrom, R - 1], quietUntil, applauseFrom: null };
  } else {
    for (let t = 0.3; t < R - 0.4; t += 0.15) pluck(buf, sr, t, note(), db(-16 + 4 * (t / R)), 0.18, 0.4);
    truth = { resolution: R, lastChordEnd: 0, buildStart: 0, climax: [R - 6, R], quietUntil: null, applauseFrom: null };
  }
  // the final C major chord (C3 E3 G3 C4 E4)
  for (const m of [48, 52, 55, 60, 64]) pluck(buf, sr, R, m, db(chordDb) / 2.2, chordDecay, kind === "soft" ? 6 : 3);
  // where the chord's decay meets -50 dBFS, measured on the synthesis itself (0.5 s energy windows)
  {
    const win = Math.round(0.05 * sr);
    let end = R;
    for (let a = Math.round(R * sr); a + win < buf.length; a += win) {
      let s = 0;
      for (let i = a; i < a + win; i++) s += buf[i] * buf[i];
      if (10 * Math.log10(s / win + 1e-20) >= -50) end = (a + win) / sr;
    }
    truth.lastChordEnd = end;
  }
  if (opts.applause) {
    const from = truth.lastChordEnd + 0.4;
    truth.applauseFrom = from;
    const noise = mulberry32(99);
    for (let i = Math.round(from * sr); i < buf.length - Math.round(0.5 * sr); i++) {
      const clap = 0.5 + 0.5 * Math.abs(Math.sin(i / (0.09 * sr)));
      buf[i] += db(-30) * clap * (2 * noise() - 1);
    }
  }
  return { pcm: { left: buf, right: Float32Array.from(buf), sampleRate: sr }, truth };
}
