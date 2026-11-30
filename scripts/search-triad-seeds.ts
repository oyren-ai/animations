// Deterministic seed search for Round 10 / Brief 7 three-way triads on the exact SwarmElements engine.
// Scores every seed purely on:
//   1. Contact within the first second (<= 1.0 s)
//   2. Total clip duration 36..41 s (winSeconds in 30.0..34.8 s + 3 s hold + 3 s repo end card)
//   3. Smallest side at the half-way point (40%..64% of winFrame) winning by an unscripted comeback
//   4. Tight, tense late-stage battle before the final sweep
// Usage: node --import tsx scripts/search-triad-seeds.ts [from=10001] [to=14000]
import {
  analyzeSwarm,
  DEFAULT_SWARM_PHYSICS,
  simulateSwarm,
  SWARM_ARENA,
  SWARM_FPS,
  SWARM_HOLD_FRAMES,
  type SwarmConfig,
  type SwarmTrace,
} from "../src/swarm/sim.ts";

/** Exact 3-way cycle matching SwarmElements (0 beats 2, 1 beats 0, 2 beats 1). */
const CYCLE_A = [
  [0, 0, 1],
  [1, 0, 0],
  [0, 1, 0],
];

/** Forward 3-way cycle (0 beats 1, 1 beats 2, 2 beats 0) — used for Code(0) > Tests(1) > Bugs(2) > Code(0). */
const CYCLE_B = [
  [0, 1, 0],
  [0, 0, 1],
  [1, 0, 0],
];

export interface TriadSeedResult {
  readonly seed: number;
  readonly score: number;
  readonly winner: number;
  readonly winSec: number;
  readonly totalWithEndCardSec: number;
  readonly firstContactSec: number;
  readonly leadChanges: number;
  readonly halfLowFrame: number;
  readonly halfLowCount: number;
  readonly halfLowRank: number; // 3 = strictly smallest of all 3 alive sides
  readonly halfLowAlive: number;
  readonly trailingAt75Pct: boolean;
  readonly finalSweepSec: number; // seconds from last lead change to winFrame
  readonly countsAtHalf: readonly number[];
  readonly countsAt75: readonly number[];
}

export function evaluateTriadSeed(trace: SwarmTrace): TriadSeedResult | null {
  if (!trace.finished) return null;
  const metrics = analyzeSwarm(trace);
  const winSec = metrics.winSeconds;
  const totalWithEndCardSec = winSec + 6.0;
  if (totalWithEndCardSec < 36.0 || totalWithEndCardSec > 40.9) return null;

  const firstContactSec = trace.events.length > 0 ? trace.events[0].frame / SWARM_FPS : Infinity;
  if (firstContactSec <= 0 || firstContactSec > 1.0) return null;
  if (metrics.leadChanges < 4 || metrics.leadChanges > 16) return null;

  const K = trace.types;
  const wf = trace.winFrame;
  const w = trace.winner;

  // Find the winner's lowest count inside the half-way window [40%..64%] of winFrame while smallest on board.
  const f0 = Math.floor(wf * 0.4);
  const f1 = Math.floor(wf * 0.64);
  let bestFrame = -1;
  let bestCount = Infinity;
  let bestRank = 1;
  let bestAlive = 0;
  let bestKey = -Infinity;

  for (let f = f0; f <= f1; f++) {
    const wc = trace.counts[f * K + w];
    if (wc <= 0) continue;
    let alive = 0;
    let strictlyAhead = 0;
    for (let k = 0; k < K; k++) {
      const c = trace.counts[f * K + k];
      if (c > 0) {
        alive++;
        if (k !== w && c > wc) strictlyAhead++;
      }
    }
    const rank = strictlyAhead + 1;
    // Must be strictly the smallest surviving side at this half-way frame!
    if (alive < 2 || rank !== alive) continue;
    const midProx = 1 - Math.abs(f / wf - 0.52) / 0.16;
    const key = (alive === 3 ? 100 : 40) - wc * 5 + midProx * 10;
    if (key > bestKey) {
      bestKey = key;
      bestFrame = f;
      bestCount = wc;
      bestRank = rank;
      bestAlive = alive;
    }
  }

  if (bestFrame < 0 || bestCount > 18) return null;

  // Measure closeness near the end: check exact standings at 75% and time from final lead change to win.
  const fHalf = Math.floor(wf * 0.5);
  const f75 = Math.floor(wf * 0.75);
  const countsAtHalf = [trace.counts[fHalf * K], trace.counts[fHalf * K + 1], trace.counts[fHalf * K + 2]];
  const countsAt75 = [trace.counts[f75 * K], trace.counts[f75 * K + 1], trace.counts[f75 * K + 2]];
  let leader75 = 0;
  for (let k = 1; k < K; k++) if (countsAt75[k] > countsAt75[leader75]) leader75 = k;
  const trailingAt75Pct = leader75 !== w;

  const lastLeadFrame = metrics.leadChangeFrames.length > 0 ? metrics.leadChangeFrames[metrics.leadChangeFrames.length - 1] : 0;
  const finalSweepSec = (wf - lastLeadFrame) / SWARM_FPS;
  // Require a genuinely close finish (final lead change happens within last 11 s, not a 18 s blowout!).
  if (finalSweepSec > 11.5 || finalSweepSec < 1.8) return null;

  // Score:
  // 1. How low the winner sat at the half-way point (up to +12 pts when down to 1..4 / 180 while all 3 alive)
  // 2. Proximity of low point to 50% (up to +3 pts)
  // 3. Closeness of the finish: trailing at 75% (+3.5), tight final sweep (+3.5)
  // 4. Lively lead changes (+2.5) and fast opening contact (+1.5)
  // 5. Timing near 38.5 s (+1.5)
  const allThreePts = bestAlive === 3 ? 3.5 : 1.0;
  const lowPts = Math.max(0, 9.0 - bestCount * 0.55);
  const midPts = Math.max(0, 3.0 - Math.abs(bestFrame / wf - 0.5) * 14);
  const closeEndPts = (trailingAt75Pct ? 3.5 : 0) + Math.max(0, 3.5 - Math.abs(finalSweepSec - 5.0) * 0.45);
  const actionPts = Math.min(2.5, metrics.leadChanges * 0.3) + (firstContactSec <= 0.6 ? 1.5 : 0.8);
  const timingPts = Math.max(0, 1.5 - Math.abs(totalWithEndCardSec - 38.5) * 0.5);
  const score = allThreePts + lowPts + midPts + closeEndPts + actionPts + timingPts;

  return {
    seed: trace.seed,
    score,
    winner: w,
    winSec,
    totalWithEndCardSec,
    firstContactSec,
    leadChanges: metrics.leadChanges,
    halfLowFrame: bestFrame,
    halfLowCount: bestCount,
    halfLowRank: bestRank,
    halfLowAlive: bestAlive,
    trailingAt75Pct,
    finalSweepSec,
    countsAtHalf,
    countsAt75,
  };
}

const from = Number(process.argv[2] ?? "10001");
const to = Number(process.argv[3] ?? "13000");

const configs: { name: string; labels: readonly string[]; config: Omit<SwarmConfig, "seed"> }[] = [
  {
    name: "triad-elements-rematch (CYCLE_A, speed 66)",
    labels: ["fire", "water", "leaf"],
    config: {
      id: "search-elements-rematch",
      count: 180,
      types: 3,
      rules: CYCLE_A,
      radius: 25.5,
      arena: SWARM_ARENA,
      physics: { ...DEFAULT_SWARM_PHYSICS, speed: 66, chaseBoost: 0.17 },
      maxPlayFrames: 40 * 60,
      holdFrames: SWARM_HOLD_FRAMES,
    },
  },
  {
    name: "triad-rock-paper-scissors (CYCLE_A, speed 67)",
    labels: ["rock", "paper", "scissors"],
    config: {
      id: "search-rps-hands",
      count: 180,
      types: 3,
      rules: CYCLE_A,
      radius: 25.5,
      arena: SWARM_ARENA,
      physics: { ...DEFAULT_SWARM_PHYSICS, speed: 67, chaseBoost: 0.17 },
      maxPlayFrames: 40 * 60,
      holdFrames: SWARM_HOLD_FRAMES,
    },
  },
  {
    name: "triad-code-tests-bugs (CYCLE_B, speed 66.5)",
    labels: ["code", "tests", "bugs"],
    config: {
      id: "search-code-tests-bugs",
      count: 180,
      types: 3,
      rules: CYCLE_B,
      radius: 25.5,
      arena: SWARM_ARENA,
      physics: { ...DEFAULT_SWARM_PHYSICS, speed: 66.5, chaseBoost: 0.17 },
      maxPlayFrames: 40 * 60,
      holdFrames: SWARM_HOLD_FRAMES,
    },
  },
];

for (let idx = 0; idx < configs.length; idx++) {
  const c = configs[idx];
  const baseFrom = from + idx * 5000;
  const baseTo = to + idx * 5000;
  const hits: TriadSeedResult[] = [];
  for (let seed = baseFrom; seed <= baseTo; seed++) {
    const trace = simulateSwarm({ ...c.config, seed }, { record: false });
    const res = evaluateTriadSeed(trace);
    if (res) hits.push(res);
  }
  hits.sort((a, b) => b.score - a.score || a.seed - b.seed);
  console.log(`\n=== ${c.name} (${baseFrom}..${baseTo}) — ${hits.length} qualifying comeback seeds ===`);
  for (const h of hits.slice(0, 10)) {
    console.log(
      `  seed ${h.seed}  score=${h.score.toFixed(2)}  winner=${c.labels[h.winner]}  ` +
        `win=${h.winSec.toFixed(1)}s (clip=${h.totalWithEndCardSec.toFixed(1)}s)  first=${h.firstContactSec.toFixed(2)}s  ` +
        `leads=${h.leadChanges}  halfLow=${h.halfLowCount}/180 (rank ${h.halfLowRank}/${h.halfLowAlive})@${(h.halfLowFrame / SWARM_FPS).toFixed(1)}s  ` +
        `trail75=${h.trailingAt75Pct}  finalSweep=${h.finalSweepSec.toFixed(1)}s  ` +
        `at50%=[${h.countsAtHalf.join("/")}] at75%=[${h.countsAt75.join("/")}]`,
    );
  }
}
