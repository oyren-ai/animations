import {
  addBellPing,
  addImpactBoom,
  addMechanicalTick,
  addPayoffChord,
  createStereoCanvas,
  finalizeCodeReelWav,
} from "../../src/code-reels/audio.ts";
import { CARD, FPS, TOTAL_FRAMES, W, toScreen, trace } from "./sim.ts";
import film from "../films/tilt-swarm/film.json" with { type: "json" };
export function score() {
  const buffer = createStereoCanvas(TOTAL_FRAMES);
  // Quarter turns form the downbeats. Each team answers in its own register.
  const roots = [146.83, 110, 123.47, 98];
  for (
    let tick = 0;
    (tick * film.turnSeconds) / 8 < trace.finish / FPS;
    tick++
  ) {
    const t = toScreen((tick * FPS * film.turnSeconds) / 8) / FPS;
    const root = roots[Math.floor(tick / 8) % 4];
    if (tick % 2 === 0)
      addImpactBoom(buffer, t, root * 1.25, root / 2, 0.21, 0, 0.47);
    if (tick % 8 === 0)
      addPayoffChord(buffer, t, [root, 1.5 * root, root * 2], 0.13, 2.2);
    if ([0, 3, 6].includes(tick % 8))
      addBellPing(buffer, t, root * 2, 0.14, -0.15, 0.48);
  }
  let last = -10;
  for (const h of trace.hits) {
    const frame = toScreen(h.frame);
    if (frame - last < 7) continue;
    last = frame;
    const pan = (h.x / W - 0.5) * 1.25;
    addMechanicalTick(buffer, frame / FPS, 900 + 220 * h.winner, 0.053, pan);
    addBellPing(
      buffer,
      frame / FPS,
      [440, 587.33, 739.99][h.winner],
      0.105,
      pan,
      0.125,
    );
  }
  addPayoffChord(
    buffer,
    toScreen(trace.finish) / FPS,
    [146.83, 220, 293.66, 440],
    0.35,
    2.2,
  );
  addPayoffChord(buffer, CARD / FPS, [98, 146.83, 220, 293.66], 0.2, 2.45);
  return finalizeCodeReelWav(buffer).wav;
}
