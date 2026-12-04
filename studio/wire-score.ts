import {
  addBellPing,
  addImpactBoom,
  addMechanicalTick,
  addPayoffChord,
  createStereoCanvas,
  finalizeCodeReelWav,
} from "../src/code-reels/audio.ts";
import { VIDEO } from "../src/settings.ts";
import { getArenaMatch } from "./arena/matches.ts";
import { cupLength, type CupFilm } from "./wire-cups.ts";

export function wireScore(film: CupFilm) {
  const match = getArenaMatch(film.kind, film.seed);
  const audio = createStereoCanvas(cupLength(film));
  const tonal =
    film.kind === "flags"
      ? [261.63, 329.63, 392.0]
      : film.kind === "coding"
        ? [220, 277.18, 329.63]
        : [246.94, 293.66, 369.99];
  // A quiet original pulse leaves the spatial plucks in front of the music.
  for (let beat = 0; beat * 0.43 < match.finishTime; beat++) {
    const t = beat * 0.43;
    if (beat % 4 === 0) addImpactBoom(audio, t, 88, 48, 0.14, 0, 0.19);
    if (beat % 2 === 1)
      addMechanicalTick(audio, t, 1050, 0.035, Math.sin(beat) * 0.5);
  }
  for (const e of match.events) {
    if (e.kind === "finish") continue;
    const pan = Math.max(-1, Math.min(1, (e.x - 480) / 414));
    if (e.kind === "cut")
      addBellPing(
        audio,
        e.time,
        tonal[e.owner] * (e.remaining === 1 ? 4 : 2),
        0.19,
        pan,
        0.07,
      );
    if (e.kind === "gain")
      addMechanicalTick(audio, e.time, tonal[e.owner] * 2, 0.14, pan);
    if (e.kind === "body")
      addImpactBoom(audio, e.time, 130, 72, 0.12, pan, 0.13);
    if (e.kind === "out")
      addImpactBoom(audio, e.time, 158, 41, 0.48, pan, 0.55);
  }
  addPayoffChord(
    audio,
    match.finishTime + 0.12,
    tonal.map((f) => f * 2),
    0.42,
    1.6,
  );
  addBellPing(
    audio,
    (match.finishFrame + 1) / VIDEO.fps + 2.4,
    tonal[0] * 2,
    0.08,
    0,
    0.29,
  );
  return finalizeCodeReelWav(audio).wav;
}
