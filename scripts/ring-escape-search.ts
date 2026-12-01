/**
 * Seed search for RingEscape. Runs the real simulation for many seeds and ranks them by how well the
 * natural run tells the story the brief asks for: near misses and only small escapes early, then a run
 * of fast escapes where several gaps line up, and the counter still visible at the end. Nothing is
 * scripted: the search only chooses which seed to show; the physics decides what happens.
 *
 *   node --import tsx scripts/ring-escape-search.ts [count=20000] [first=1]
 */
import { escapeRuns, RING_FPS, SCENE_FRAMES, simulateRings, BALL_SPEED, type RingTrace } from "../src/ring-escape/sim.ts";

export type SeedScore = {
  seed: number;
  score: number;
  ok: boolean;
  total: number;
  early: number;
  nearMissEarly: number;
  bigCount: number;
  bigStart: number;
  maxEarlyRun: number;
  after: number;
  rising: number;
  speedRange: [number, number];
};

export function scoreTrace(tr: RingTrace): SeedScore {
  const runs = escapeRuns(tr.escapes);
  const big = runs.reduce((a, b) => (b.count > a.count ? b : a), { start: 0, end: 0, count: 0, firstRing: 0 });
  const early = tr.escapes.filter((e) => e.t < 14).length;
  const first = tr.escapes.length ? tr.escapes[0].t : Infinity;
  const nearMissEarly = tr.bounces.filter((b) => b.nearMiss && b.t < 14).length;
  const maxEarlyRun = runs.filter((r) => r.start < 14).reduce((m, r) => Math.max(m, r.count), 0);
  const runsBefore = runs.filter((r) => r.start >= 3 && r.start < big.start).length;
  const total = tr.escapes.length;
  // aftershocks: escapes after the biggest run, so the clip does not go flat
  const after = tr.escapes.filter((e) => e.t > big.end + 0.5).length;
  // crescendo: how often a run before the climax is bigger than the one before it
  const pre = runs.filter((r) => r.start < big.start);
  let rising = 0;
  for (let i = 1; i < pre.length; i++) if (pre[i].count > pre[i - 1].count) rising++;
  const lo = tr.minSpeed / BALL_SPEED;
  const hi = tr.maxSpeed / BALL_SPEED;
  const ok =
    first >= 3 &&
    early >= 3 &&
    early <= 30 &&
    maxEarlyRun <= 12 &&
    nearMissEarly >= 5 &&
    big.count >= 120 &&
    big.start >= 16 &&
    big.start <= 27 &&
    total >= 250 &&
    total <= 1200 &&
    lo >= 0.7 &&
    hi <= 1.4;
  const score =
    (ok ? 1000 : 0) +
    Math.min(big.count, 200) + // beyond 200 rings in one run, a bigger run does not read any better on screen
    3 * Math.min(nearMissEarly, 15) +
    4 * Math.min(runsBefore, 8) -
    6 * Math.abs(big.start - 21) +
    0.1 * Math.min(total, 800) +
    0.3 * Math.min(after, 150) +
    10 * Math.min(rising, 6);
  return {
    seed: tr.params.seed,
    score,
    ok,
    total,
    early,
    nearMissEarly,
    bigCount: big.count,
    bigStart: big.start,
    maxEarlyRun,
    after,
    rising,
    speedRange: [lo, hi],
  };
}

const isMain = process.argv[1]?.endsWith("ring-escape-search.ts");
if (isMain) {
  const count = Number(process.argv[2] ?? 20000);
  const first = Number(process.argv[3] ?? 1);
  const scores: SeedScore[] = [];
  const t0 = Date.now();
  for (let s = first; s < first + count; s++) scores.push(scoreTrace(simulateRings(s, SCENE_FRAMES)));
  scores.sort((a, b) => b.score - a.score);
  const okCount = scores.filter((s) => s.ok).length;
  console.log(`searched ${count} seeds (${first}..${first + count - 1}) at ${RING_FPS} fps in ${((Date.now() - t0) / 1000).toFixed(1)} s; ${okCount} pass every rule`);
  for (const s of scores.slice(0, 15)) {
    console.log(
      `seed ${s.seed} score ${s.score.toFixed(1)} ok=${s.ok} total ${s.total} early ${s.early} (max run ${s.maxEarlyRun}) nearMiss<14s ${s.nearMissEarly} biggest run ${s.bigCount} at ${s.bigStart.toFixed(2)}s after ${s.after} rising ${s.rising} speed ${s.speedRange[0].toFixed(2)}-${s.speedRange[1].toFixed(2)}`,
    );
  }
}
