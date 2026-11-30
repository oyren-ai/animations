import { mulberry32 } from "../shared/prng.ts";
import { OP_CMP, OP_SWAP, OP_WRITE, applyOp, recordSort, type OpLog, type SortAlgorithmId } from "./algorithms.ts";

/**
 * SortRace: six real sorting algorithms rebuild the same shuffled Mona Lisa, side by side.
 *
 * Timeline (30 fps):
 *   0 .. INTRO            shuffled paintings + the question, nothing moves yet
 *   INTRO .. liveEnd      LIVE: every unfinished algorithm gets the same budget of comparisons per frame
 *   liveEnd .. allDone    SPED UP: same rule, budget multiplied by an integer factor (labelled on screen)
 *   allDone .. sceneEnd   hold, then the ranking card with the real comparison counts
 *   sceneEnd .. total     shared 3-second repository end card
 *
 * One frame advances an algorithm through its recorded operations until it has spent its comparison budget;
 * the swaps or writes that a comparison triggers happen in the same frame. Every counter on screen is the
 * running total of the recorded operations up to that frame.
 */

export const SORT_FPS = 30;
export const SORT_STRIPS = 150;
export const SORT_SEED = 1201;
export const STRIP_PX = 2;

export const INTRO_FRAMES = 30;
/** Comparisons each algorithm may spend per frame during the live (1x) segment. */
export const LIVE_BUDGET = 4;
/** The live segment ends this long after half of the field has finished. */
export const LIVE_TAIL_FRAMES = 45;
/** Target length of the sped-up finish; the integer multiplier is derived from the real remaining work. */
export const SPED_TARGET_FRAMES = 180;
export const HOLD_AFTER_ALL_FRAMES = 45;
export const RANK_FRAMES = 210;
export const END_CARD_FRAMES = 90;
/** Real swaps that make a tone, per panel per frame; beyond this the real swaps of that frame are evenly sampled. */
export const MAX_TONES_PER_PANEL_FRAME = 3;

export interface AlgorithmMeta {
  readonly id: SortAlgorithmId;
  readonly name: string;
  readonly color: string;
  /** Label for the second counter: merge sort moves strips by writing from a buffer, the others swap. */
  readonly moveLabel: "swaps" | "writes";
}

/** Grid order: row 1 then row 2, three columns. Mixed so each row holds fast and slow algorithms. */
export const SORT_ALGORITHMS: readonly AlgorithmMeta[] = [
  { id: "bubble", name: "Bubble sort", color: "#fb7185", moveLabel: "swaps" },
  { id: "quick", name: "Quicksort", color: "#38bdf8", moveLabel: "swaps" },
  { id: "selection", name: "Selection sort", color: "#a78bfa", moveLabel: "swaps" },
  { id: "merge", name: "Merge sort", color: "#34d399", moveLabel: "writes" },
  { id: "insertion", name: "Insertion sort", color: "#fbbf24", moveLabel: "swaps" },
  { id: "heap", name: "Heapsort", color: "#f472b6", moveLabel: "swaps" },
];

export interface PanelTrace {
  readonly meta: AlgorithmMeta;
  readonly log: OpLog;
  /** Frame-major snapshots: snapshots[f * N + i] = strip value at position i after frame f. */
  readonly snapshots: Uint8Array;
  readonly comparisons: Int32Array;
  readonly moves: Int32Array;
  /** Last compared pair in the frame (or -1), for the activity markers. */
  readonly cmpA: Int16Array;
  readonly cmpB: Int16Array;
  /** Last moved pair in the frame (or -1). */
  readonly moveA: Int16Array;
  readonly moveB: Int16Array;
  /** Up to MAX_TONES_PER_PANEL_FRAME strip values per frame that make a tone (-1 = none). */
  readonly tones: Int16Array;
  /** Number of real swaps/writes in each frame (before sampling to tones). */
  readonly movesInFrame: Int32Array;
  /** First frame whose snapshot is fully sorted with the algorithm done. */
  readonly finishFrame: number;
  /** 1-based finishing place (ties broken by comparison count, which is the race clock). */
  rank: number;
}

export interface SortRaceTrace {
  readonly n: number;
  readonly seed: number;
  readonly shuffled: Int32Array;
  readonly panels: readonly PanelTrace[];
  readonly simFrames: number;
  readonly liveEnd: number;
  readonly speedMultiplier: number;
  readonly allDone: number;
  readonly rankStart: number;
  readonly sceneFrames: number;
  readonly totalFrames: number;
  /** Panels in finishing order. */
  readonly ranking: readonly PanelTrace[];
}

/** Fisher-Yates shuffle of 0..n-1 with the shared mulberry32 PRNG. */
export function shuffleStrips(n: number, seed: number): Int32Array {
  const a = new Int32Array(n);
  for (let i = 0; i < n; i++) a[i] = i;
  const rnd = mulberry32(seed);
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    const t = a[i];
    a[i] = a[j];
    a[j] = t;
  }
  return a;
}

/** Comparison budget for one frame of the race. */
export function budgetForFrame(frame: number, liveEnd: number, multiplier: number): number {
  if (frame < INTRO_FRAMES) return 0;
  return frame < liveEnd ? LIVE_BUDGET : LIVE_BUDGET * multiplier;
}

/**
 * Frame on which an algorithm with `total` comparisons finishes, given the budget schedule.
 * Frame f spends its budget; the algorithm is done at the end of frame f (visible from frame f).
 */
function finishFrameFor(total: number, liveEnd: number, multiplier: number): number {
  let spent = 0;
  let f = INTRO_FRAMES;
  for (;;) {
    spent += budgetForFrame(f, liveEnd, multiplier);
    if (spent >= total) return f;
    f++;
  }
}

export function simulateSortRace(seed: number = SORT_SEED, n: number = SORT_STRIPS): SortRaceTrace {
  const shuffled = shuffleStrips(n, seed);
  const logs = SORT_ALGORITHMS.map((m) => recordSort(m.id, shuffled));

  // Live segment ends LIVE_TAIL_FRAMES after half of the field has finished at the live budget.
  const liveFinish = logs
    .map((l) => INTRO_FRAMES + Math.ceil(l.comparisons / LIVE_BUDGET) - 1)
    .sort((a, b) => a - b);
  const half = Math.ceil(logs.length / 2) - 1;
  const liveEnd = liveFinish[half] + 1 + LIVE_TAIL_FRAMES;
  const liveSpent = (liveEnd - INTRO_FRAMES) * LIVE_BUDGET;
  const maxRemaining = Math.max(0, ...logs.map((l) => l.comparisons - liveSpent));
  const speedMultiplier = Math.max(1, Math.ceil(maxRemaining / (LIVE_BUDGET * SPED_TARGET_FRAMES)));

  const finishFrames = logs.map((l) => finishFrameFor(l.comparisons, liveEnd, speedMultiplier));
  const lastFinish = Math.max(...finishFrames);
  const allDone = lastFinish + 1;
  const simFrames = allDone;
  const rankStart = allDone + HOLD_AFTER_ALL_FRAMES;
  const sceneFrames = rankStart + RANK_FRAMES;
  const totalFrames = sceneFrames + END_CARD_FRAMES;

  const panels: PanelTrace[] = SORT_ALGORITHMS.map((meta, p) => {
    const log = logs[p];
    const snapshots = new Uint8Array(simFrames * n);
    const comparisons = new Int32Array(simFrames);
    const moves = new Int32Array(simFrames);
    const cmpA = new Int16Array(simFrames).fill(-1);
    const cmpB = new Int16Array(simFrames).fill(-1);
    const moveA = new Int16Array(simFrames).fill(-1);
    const moveB = new Int16Array(simFrames).fill(-1);
    const tones = new Int16Array(simFrames * MAX_TONES_PER_PANEL_FRAME).fill(-1);
    const movesInFrame = new Int32Array(simFrames);
    const a = Int32Array.from(shuffled);
    let cursor = 0;
    let cmpCount = 0;
    let moveCount = 0;
    const ops = log.ops;
    const frameMoves: number[] = [];

    for (let f = 0; f < simFrames; f++) {
      const budget = budgetForFrame(f, liveEnd, speedMultiplier);
      let spent = 0;
      frameMoves.length = 0;
      while (budget > 0 && cursor < log.length) {
        const o = cursor * 3;
        const kind = ops[o];
        if (kind === OP_CMP) {
          if (spent >= budget) break;
          spent++;
          cmpCount++;
          cmpA[f] = ops[o + 1];
          cmpB[f] = ops[o + 2];
        } else {
          applyOp(a, ops, cursor);
          moveCount++;
          if (kind === OP_SWAP) {
            moveA[f] = ops[o + 1];
            moveB[f] = ops[o + 2];
            // The tone is the strip that just landed on the lower position.
            frameMoves.push(a[Math.min(ops[o + 1], ops[o + 2])]);
          } else if (kind === OP_WRITE) {
            moveA[f] = ops[o + 1];
            moveB[f] = -1;
            frameMoves.push(ops[o + 2]);
          }
        }
        cursor++;
      }
      comparisons[f] = cmpCount;
      moves[f] = moveCount;
      movesInFrame[f] = frameMoves.length;
      const k = Math.min(MAX_TONES_PER_PANEL_FRAME, frameMoves.length);
      for (let t = 0; t < k; t++) {
        const pick = k === frameMoves.length ? t : Math.floor(((t + 0.5) * frameMoves.length) / k);
        tones[f * MAX_TONES_PER_PANEL_FRAME + t] = frameMoves[pick];
      }
      for (let i = 0; i < n; i++) snapshots[f * n + i] = a[i];
    }
    if (cursor !== log.length) throw new Error(`${meta.id}: ${log.length - cursor} ops left after the race`);

    return {
      meta,
      log,
      snapshots,
      comparisons,
      moves,
      cmpA,
      cmpB,
      moveA,
      moveB,
      tones,
      movesInFrame,
      finishFrame: finishFrames[p],
      rank: 0,
    };
  });

  const ranking = [...panels].sort(
    (x, y) => x.log.comparisons - y.log.comparisons || x.finishFrame - y.finishFrame,
  );
  ranking.forEach((pt, i) => {
    pt.rank = i + 1;
  });

  return {
    n,
    seed,
    shuffled,
    panels,
    simFrames,
    liveEnd,
    speedMultiplier,
    allDone,
    rankStart,
    sceneFrames,
    totalFrames,
    ranking,
  };
}

let cachedTrace: SortRaceTrace | undefined;
/** The clip's trace (default seed and strip count), simulated once per process. */
export function getSortRaceTrace(): SortRaceTrace {
  cachedTrace ??= simulateSortRace();
  return cachedTrace;
}

/** Index into the snapshot/counter arrays for a composition frame (the race is frozen after it ends). */
export function simIndex(trace: SortRaceTrace, frame: number): number {
  return Math.max(0, Math.min(trace.simFrames - 1, frame));
}

export function ordinal(n: number): string {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return n + (s[(v - 20) % 10] ?? s[v] ?? s[0]);
}

export function formatCount(n: number): string {
  return n.toLocaleString("en-US");
}

export { OP_CMP, OP_SWAP, OP_WRITE };
