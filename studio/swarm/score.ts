import {
  addBellPing,
  addImpactBoom,
  addMechanicalTick,
  addPayoffChord,
  createStereoCanvas,
  finalizeCodeReelWav,
} from "../../src/code-reels/audio.ts";
import { CARD, END, FPS, GATE, TOTAL_FRAMES, experiment } from "./sim.ts";
export { TOTAL_FRAMES } from "./sim.ts";

export function buildWav(): Uint8Array {
  const { sealed, open } = experiment(),
    buf = createStereoCanvas(TOTAL_FRAMES);
  // Interlocking 3+3+2 pulse against a shifting population-dependent bass.
  const pitches = [146.83, 196.0, 220.0];
  for (let beat = 0; beat < 32; beat++) {
    const time = beat / 2,
      row = open.counts.subarray(beat * 30 * 3, beat * 30 * 3 + 3);
    const root = pitches[row.indexOf(Math.max(...row))];
    if ([0, 3, 6].includes(beat % 8)) {
      addImpactBoom(buf, time, root * 0.75, root / 2, 0.22, 0, 0.34);
      addBellPing(buf, time, root, 0.095, -0.14, 0.25);
    }
    addMechanicalTick(
      buf,
      time + 0.25,
      beat % 2 ? 790 : 1050,
      0.066,
      beat % 2 ? -0.4 : 0.4,
    );
  }
  // One instrument before the split. Afterwards the boards occupy opposite stereo positions.
  for (const [trace, pan] of [
    [sealed, -0.52],
    [open, 0.52],
  ] as const) {
    let last = -6;
    for (const hit of trace.hits) {
      if (trace === open && hit.frame <= GATE) continue;
      if (hit.frame - last < 5) continue;
      last = hit.frame;
      addBellPing(
        buf,
        hit.frame / FPS,
        pitches[hit.winner] * (trace === open ? 3 : 2),
        0.16,
        hit.frame <= GATE ? 0 : pan,
        0.105,
      );
      addMechanicalTick(
        buf,
        hit.frame / FPS,
        1230 + hit.winner * 160,
        0.085,
        pan,
      );
    }
  }
  addImpactBoom(buf, GATE / FPS, 210, 72, 0.34, 0.2);
  for (const pass of open.crossings)
    addBellPing(buf, pass.frame / FPS, 880, 0.1, 0.27, 0.085);
  addPayoffChord(buf, END / FPS, [146.83, 220, 329.63, 440], 0.42, 2.6);
  addPayoffChord(buf, CARD / FPS, [110, 164.81, 246.94, 293.66], 0.23, 2.4);
  return finalizeCodeReelWav(buf).wav;
}
