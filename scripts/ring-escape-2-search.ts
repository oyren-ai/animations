/**
 * Seed search for RingEscape2. Simulates many seeds and keeps the ones whose run tells the story by itself:
 * single escapes from the start, a first run when the two gap wedges cross near 12 s, then the biggest run
 * when they cross again, running through the climax of the music, with the ball on screen the whole time.
 * Usage: node --import tsx scripts/ring-escape-2-search.ts [from] [to]
 */
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { MUSIC } from "../src/ring-escape-2/music.ts";
import { escapeRuns, simulateRings, SCENE_FRAMES, SCENE_SECONDS, type RingTrace } from "../src/ring-escape-2/sim.ts";

/**
 * The biggest run must start in this window (scene seconds) and still be going at MUSIC.climaxSeconds
 * (29.0 s, the loudest moment of the excerpt): its escapes lift the music through the crescendo into
 * the climax.
 */
export const BIG_RUN_WINDOW: readonly [number, number] = [27.2, 28.9];
/** Screen-space box (px from the field centre) the ball must stay inside: no camera moves needed. */
export const BALL_BOX = { x: 470, yTop: -660, yBottom: 640 } as const;

export type Score = {
  ok: boolean;
  why: string[];
  score: number;
  big: number;
  bigStart: number;
  first: number;
  singlesBefore25: number;
  after: number;
  total: number;
};

export function scoreTrace(tr: RingTrace): Score {
  const runs = escapeRuns(tr.escapes);
  const why: string[] = [];
  const big = runs.reduce((a, b) => (b.count > a.count ? b : a), { start: 0, end: 0, count: 0, firstRing: 0 });
  const first = runs.filter((r) => r.start > 8.5 && r.start < 15).reduce((a, b) => Math.max(a, b.count), 0);
  const before25 = runs.filter((r) => r.start < 25 && r.count < 8).length;
  const after = tr.escapes.filter((e) => e.t > big.end + 0.5 && e.t < SCENE_SECONDS).length;
  const firstEscape = tr.escapes.length ? tr.escapes[0].t : Infinity;
  if (big.count < 200) why.push(`big run ${big.count} < 200`);
  if (big.start < BIG_RUN_WINDOW[0] || big.start > BIG_RUN_WINDOW[1]) why.push(`big run at ${big.start.toFixed(2)} s`);
  if (big.end < MUSIC.climaxSeconds) why.push(`big run over at ${big.end.toFixed(2)} s, before the climax`);
  if (first < 10 || first > 150) why.push(`first run ${first}`);
  if (before25 < 6) why.push(`only ${before25} small escapes before 25 s`);
  if (firstEscape > 4) why.push(`first escape at ${firstEscape.toFixed(1)} s`);
  if (after < 3) why.push(`${after} escapes after the big run`);
  for (let f = 0; f <= SCENE_FRAMES; f++) {
    if (Math.abs(tr.bx[f]) > BALL_BOX.x || tr.by[f] < BALL_BOX.yTop || tr.by[f] > BALL_BOX.yBottom) {
      why.push(`ball leaves the frame box at frame ${f}`);
      break;
    }
  }
  const score =
    Math.min(big.count, 900) / 900 +
    0.6 * (1 - Math.min(1, Math.abs(big.start - 28.0) / 0.9)) +
    0.4 * Math.min(1, first / 40) +
    0.25 * Math.min(1, before25 / 10) +
    0.15 * Math.min(1, after / 6);
  return { ok: why.length === 0, why, score, big: big.count, bigStart: big.start, first, singlesBefore25: before25, after, total: tr.escapes.length };
}

const isMain = Boolean(process.argv[1]) && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const from = Number(process.argv[2] ?? 1);
  const to = Number(process.argv[3] ?? 20000);
  const passed: { seed: number; s: Score }[] = [];
  const t0 = Date.now();
  for (let seed = from; seed <= to; seed++) {
    const s = scoreTrace(simulateRings(seed));
    if (s.ok) passed.push({ seed, s });
  }
  passed.sort((a, b) => b.s.score - a.s.score);
  console.log(`${to - from + 1} seeds in ${((Date.now() - t0) / 1000).toFixed(1)} s, ${passed.length} passed every rule`);
  for (const { seed, s } of passed.slice(0, 15)) {
    console.log(
      `seed ${seed}: score ${s.score.toFixed(3)} big ${s.big} at ${s.bigStart.toFixed(2)} s, first run ${s.first}, small escapes before 25 s ${s.singlesBefore25}, after ${s.after}, total ${s.total}`,
    );
  }
}
