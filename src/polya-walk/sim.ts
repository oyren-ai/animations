/**
 * Exact seeded 1D, 2D, and 3D symmetric lattice random-walk simulation (Polya's theorem, 1921).
 *
 * Every walker starts at the origin (0 / (0,0) / (0,0,0)) and takes unbiased uniform steps
 * along the cardinal lattice axes (+-1 in 1D, 4 directions in 2D, 6 directions in 3D) using
 * exact 32-bit mulberry32 state transitions (bit-identical to src/shared/prng.ts).
 * Once a walker returns to the origin at step t >= 2, it has found home and stops.
 */

export const POLYA_WALK_ID = "PolyaRandomWalk";
export const POLYA_WALK_SLUG = "polya-random-walk";

/** Seed chosen as 1921: the year George Polya published his random-walk recurrence theorem. */
export const WALK_SEED = 1921;
export const WALKERS_PER_WORLD = 1000;
export const VISUAL_WALKERS = 250;
export const TRAIL_WALKERS = 24;
export const EXACT_STEPS = 100;
export const MAX_STEPS = 200_000;

export const WALK_FPS = 30;
export const WALK_SCENE_SECONDS = 35;
export const WALK_END_CARD_SECONDS = 3;
export const WALK_SCENE_FRAMES = WALK_FPS * WALK_SCENE_SECONDS; // 1050 frames (35.0s)
export const WALK_END_CARD_FRAMES = WALK_FPS * WALK_END_CARD_SECONDS; // 90 frames (3.0s)
export const WALK_TOTAL_FRAMES = WALK_SCENE_FRAMES + WALK_END_CARD_FRAMES; // 1140 frames (38.0s)

/** Frame where step 200,000 completes (t = 26.0 s). */
export const WALK_SIM_END_FRAME = 780;
export const WALK_SIM_FRAMES = WALK_SIM_END_FRAME + 1; // 0..780 inclusive

/** Frame where the Polya theorem banner transitions to the closing punchline (t = 28.5 s). */
export const WALK_PAYOFF_FRAME = 855;

/** Theoretical Polya return probability in 3D: 1 - 1/u_3 ≈ 0.34053732955. */
export const POLYA_3D_PROBABILITY = 0.34053732955;

export type WalkPhase = "intro" | "slow" | "pickup" | "race" | "stall" | "hyper" | "theorem" | "payoff";

export interface SpeedGear {
  readonly index: number;
  readonly startSec: number;
  readonly endSec: number;
  readonly startStep: number;
  readonly endStep: number;
  readonly stepsPerSec: number;
  readonly multiplier: number;
  readonly label: string;
  readonly shortLabel: string;
  readonly phase: WalkPhase;
}

/**
 * Clean decade-aligned speed gears (base 1x = 2 steps/s):
 * - 0.5..5.5s  :     1x (2/s)     ->      0 .. 10
 * - 5.5..10.0s :    10x (20/s)    ->     10 .. 100
 * - 10.0..14.5s:   100x (200/s)   ->    100 .. 1,000
 * - 14.5..19.0s: 1,000x (2k/s)    ->  1,000 .. 10,000
 * - 19.0..23.5s:10,000x (20k/s)   -> 10,000 .. 100,000
 * - 23.5..26.0s:20,000x (40k/s)   ->100,000 .. 200,000
 */
export const WALK_GEARS: readonly SpeedGear[] = [
  {
    index: 0,
    startSec: 0.5,
    endSec: 5.5,
    startStep: 0,
    endStep: 10,
    stepsPerSec: 2,
    multiplier: 1,
    label: "1× · 2/s",
    shortLabel: "1× SLOW",
    phase: "slow",
  },
  {
    index: 1,
    startSec: 5.5,
    endSec: 10.0,
    startStep: 10,
    endStep: 100,
    stepsPerSec: 20,
    multiplier: 10,
    label: "10× · 20/s",
    shortLabel: "10×",
    phase: "pickup",
  },
  {
    index: 2,
    startSec: 10.0,
    endSec: 14.5,
    startStep: 100,
    endStep: 1000,
    stepsPerSec: 200,
    multiplier: 100,
    label: "100× · 200/s",
    shortLabel: "100×",
    phase: "race",
  },
  {
    index: 3,
    startSec: 14.5,
    endSec: 19.0,
    startStep: 1000,
    endStep: 10000,
    stepsPerSec: 2000,
    multiplier: 1000,
    label: "1,000× · 2k/s",
    shortLabel: "1,000×",
    phase: "stall",
  },
  {
    index: 4,
    startSec: 19.0,
    endSec: 23.5,
    startStep: 10000,
    endStep: 100000,
    stepsPerSec: 20000,
    multiplier: 10000,
    label: "10,000× · 20k/s",
    shortLabel: "10,000×",
    phase: "hyper",
  },
  {
    index: 5,
    startSec: 23.5,
    endSec: 26.0,
    startStep: 100000,
    endStep: 200000,
    stepsPerSec: 40000,
    multiplier: 20000,
    label: "20,000× · 40k/s",
    shortLabel: "20,000×",
    phase: "hyper",
  },
] as const;

export interface TimelineState {
  readonly frame: number;
  readonly timeSec: number;
  /** Continuous step position (for smooth sub-step interpolation during slow/pickup phases). */
  readonly continuousStep: number;
  /** Exact integer step completed by this frame (0..200,000). */
  readonly step: number;
  /** Integer index into per-frame simulation arrays (0..WALK_SIM_END_FRAME). */
  readonly simFrame: number;
  readonly phase: WalkPhase;
  readonly gearIndex: number; // 0..5 while running, 6 when done
  readonly speedLabel: string;
  readonly speedMultiplier: number;
  readonly stepsPerSec: number;
  readonly isDone: boolean;
}

export function getTimelineState(frame: number): TimelineState {
  const clamped = Math.max(0, Math.min(WALK_SCENE_FRAMES - 1, Math.floor(frame)));
  const timeSec = clamped / WALK_FPS;

  if (timeSec < WALK_GEARS[0].startSec) {
    return {
      frame: clamped,
      timeSec,
      continuousStep: 0,
      step: 0,
      simFrame: clamped,
      phase: "intro",
      gearIndex: 0,
      speedLabel: WALK_GEARS[0].label,
      speedMultiplier: WALK_GEARS[0].multiplier,
      stepsPerSec: WALK_GEARS[0].stepsPerSec,
      isDone: false,
    };
  }

  for (const gear of WALK_GEARS) {
    if (timeSec < gear.endSec) {
      const continuousStep = Math.min(
        gear.endStep,
        gear.startStep + (timeSec - gear.startSec) * gear.stepsPerSec,
      );
      return {
        frame: clamped,
        timeSec,
        continuousStep,
        step: Math.floor(continuousStep + 1e-9),
        simFrame: Math.min(WALK_SIM_END_FRAME, clamped),
        phase: gear.phase,
        gearIndex: gear.index,
        speedLabel: gear.label,
        speedMultiplier: gear.multiplier,
        stepsPerSec: gear.stepsPerSec,
        isDone: false,
      };
    }
  }

  return {
    frame: clamped,
    timeSec,
    continuousStep: MAX_STEPS,
    step: MAX_STEPS,
    simFrame: WALK_SIM_END_FRAME,
    phase: clamped >= WALK_PAYOFF_FRAME ? "payoff" : "theorem",
    gearIndex: 6,
    speedLabel: "200K DONE",
    speedMultiplier: 0,
    stepsPerSec: 0,
    isDone: true,
  };
}

/** Deterministic per-walker 32-bit seed mixer (SplitMix32 avalanche). */
export function mixWalkerSeed(baseSeed: number, dim: 1 | 2 | 3, walkerIndex: number): number {
  let h = (baseSeed ^ Math.imul(dim, 0x9e3779b1) ^ Math.imul(walkerIndex + 1, 0x85ebca6b)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b) >>> 0;
  return (h ^ (h >>> 16)) >>> 0;
}

/** Exact single mulberry32 32-bit step matching src/shared/prng.ts bit-for-bit. */
export function mulberry32NextU32(state: number): { readonly nextState: number; readonly value: number } {
  const nextState = (state + 0x6d2b79f5) >>> 0;
  let t = Math.imul(nextState ^ (nextState >>> 15), nextState | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return { nextState, value: (t ^ (t >>> 14)) >>> 0 };
}

export interface WorldSimulation {
  readonly dim: 1 | 2 | 3;
  /** First-return step for each of the N walkers, or -1 if never returned within MAX_STEPS. */
  readonly returnStep: Int32Array;
  /** Exact cumulative count of returned walkers at each simulation frame (0..WALK_SIM_END_FRAME). */
  readonly returnedAtFrame: Uint16Array;
  /** Exact new arrivals on each simulation frame (0..WALK_SIM_END_FRAME). */
  readonly arrivalsAtFrame: Uint16Array;
  /** Cumulative count at each exact step 0..EXACT_STEPS for smooth sub-frame transitions. */
  readonly returnedAtExactStep: Uint16Array;
  /** Cumulative count at log-spaced chart sample steps (`chartSteps`). */
  readonly chartReturned: Uint16Array;
  /** Exact integer positions at steps 0..EXACT_STEPS for VISUAL_WALKERS (stride = dim). */
  readonly exactPositions: Int16Array;
  /** Exact integer positions at simulation frames 0..WALK_SIM_END_FRAME for VISUAL_WALKERS (stride = dim). */
  readonly framePositions: Int16Array;
  /** Smoothed camera half-extent at each simulation frame so the active cloud fills the viewport cleanly. */
  readonly cameraRadius: Float32Array;
  /** Exact final returned count at MAX_STEPS. */
  readonly finalReturned: number;
  /** Last step on which any walker returned (or 0 if none). */
  readonly lastReturnStep: number;
}

export interface PolyaWalkTrace {
  readonly seed: number;
  readonly walkersPerWorld: number;
  readonly visualWalkers: number;
  readonly maxSteps: number;
  readonly fps: number;
  readonly sceneFrames: number;
  readonly totalFrames: number;
  /** Exact integer step at each simulation frame 0..WALK_SIM_END_FRAME. */
  readonly frameSteps: Int32Array;
  /** Log-spaced step abscissas for the convergence chart (1..MAX_STEPS). */
  readonly chartSteps: Int32Array;
  readonly world1D: WorldSimulation;
  readonly world2D: WorldSimulation;
  readonly world3D: WorldSimulation;
}

const CHART_SAMPLE_COUNT = 220;

function buildFrameSteps(): Int32Array {
  const arr = new Int32Array(WALK_SIM_FRAMES);
  for (let f = 0; f < WALK_SIM_FRAMES; f++) {
    arr[f] = getTimelineState(f).step;
  }
  return arr;
}

function buildChartSteps(): Int32Array {
  const steps: number[] = [1, 2, 4, 6, 8, 10];
  const logMin = Math.log10(10);
  const logMax = Math.log10(MAX_STEPS);
  for (let i = 1; i < CHART_SAMPLE_COUNT; i++) {
    const u = i / (CHART_SAMPLE_COUNT - 1);
    const s = Math.round(10 ** (logMin + u * (logMax - logMin)));
    if (s > steps[steps.length - 1]) {
      steps.push(Math.min(MAX_STEPS, s));
    }
  }
  if (steps[steps.length - 1] !== MAX_STEPS) {
    steps.push(MAX_STEPS);
  }
  return Int32Array.from(steps);
}

function buildWorldStats(
  dim: 1 | 2 | 3,
  returnStep: Int32Array,
  frameSteps: Int32Array,
  chartSteps: Int32Array,
  exactPositions: Int16Array,
  framePositions: Int16Array,
): WorldSimulation {
  const n = returnStep.length;
  // Sort positive return steps once so all cumulative counts are O(N + F) exact.
  const positive: number[] = [];
  for (let i = 0; i < n; i++) {
    const r = returnStep[i];
    if (r > 0) positive.push(r);
  }
  positive.sort((a, b) => a - b);

  const countUpTo = (limit: number): number => {
    let lo = 0;
    let hi = positive.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (positive[mid] <= limit) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  };

  const returnedAtFrame = new Uint16Array(WALK_SIM_FRAMES);
  const arrivalsAtFrame = new Uint16Array(WALK_SIM_FRAMES);
  let prev = 0;
  for (let f = 0; f < WALK_SIM_FRAMES; f++) {
    const c = countUpTo(frameSteps[f]);
    returnedAtFrame[f] = c;
    arrivalsAtFrame[f] = c - prev;
    prev = c;
  }

  const returnedAtExactStep = new Uint16Array(EXACT_STEPS + 1);
  for (let s = 0; s <= EXACT_STEPS; s++) {
    returnedAtExactStep[s] = countUpTo(s);
  }

  const chartReturned = new Uint16Array(chartSteps.length);
  for (let i = 0; i < chartSteps.length; i++) {
    chartReturned[i] = countUpTo(chartSteps[i]);
  }

  // Smooth monotonically expanding camera radius tracking the active visual cloud (plus clean floor).
  const rawRadius = new Float32Array(WALK_SIM_FRAMES);
  const dists = new Float32Array(VISUAL_WALKERS);
  const baseFloor = dim === 1 ? 4.2 : dim === 2 ? 3.8 : 3.2;

  for (let f = 0; f < WALK_SIM_FRAMES; f++) {
    const st = frameSteps[f];
    let activeCount = 0;
    for (let w = 0; w < VISUAL_WALKERS; w++) {
      const r = returnStep[w];
      if (r > 0 && r <= st) continue;
      const idx = (w * WALK_SIM_FRAMES + f) * dim;
      let d = 0;
      if (dim === 1) {
        d = Math.abs(framePositions[idx]);
      } else if (dim === 2) {
        d = Math.max(Math.abs(framePositions[idx]), Math.abs(framePositions[idx + 1]));
      } else {
        const px = framePositions[idx];
        const py = framePositions[idx + 1];
        const pz = framePositions[idx + 2];
        d = Math.max(Math.abs(px), Math.abs(py), Math.abs(pz));
      }
      dists[activeCount++] = d;
    }

    let target = baseFloor;
    if (activeCount > 0) {
      const slice = dists.subarray(0, activeCount);
      slice.sort();
      // Track 86th percentile of active walkers so outliers never crush the central cloud.
      const pIdx = Math.min(activeCount - 1, Math.floor(activeCount * 0.86));
      const p86 = slice[pIdx];
      const theoretical = Math.sqrt(Math.max(1, st) / dim) * (dim === 1 ? 2.1 : dim === 2 ? 1.95 : 1.75);
      target = Math.max(baseFloor, p86 * 1.24, theoretical);
    } else if (f > 0) {
      target = rawRadius[f - 1];
    }
    rawRadius[f] = f === 0 ? target : Math.max(rawRadius[f - 1], target);
  }

  // Gentle low-pass smoothing over camera radius so zoom is completely silky at 30 fps.
  const cameraRadius = new Float32Array(WALK_SIM_FRAMES);
  let smooth = rawRadius[0];
  for (let f = 0; f < WALK_SIM_FRAMES; f++) {
    smooth += (rawRadius[f] - smooth) * 0.085;
    cameraRadius[f] = Math.max(baseFloor, smooth);
  }

  return {
    dim,
    returnStep,
    returnedAtFrame,
    arrivalsAtFrame,
    returnedAtExactStep,
    chartReturned,
    exactPositions,
    framePositions,
    cameraRadius,
    finalReturned: positive.length,
    lastReturnStep: positive.length > 0 ? positive[positive.length - 1] : 0,
  };
}

function simulate1D(seed: number, n: number, maxSteps: number, frameSteps: Int32Array, chartSteps: Int32Array): WorldSimulation {
  const returnStep = new Int32Array(n).fill(-1);
  const exactPositions = new Int16Array(VISUAL_WALKERS * (EXACT_STEPS + 1));
  const framePositions = new Int16Array(VISUAL_WALKERS * WALK_SIM_FRAMES);
  const visualCount = Math.min(VISUAL_WALKERS, n);

  // Visual walkers: record exact steps 0..EXACT_STEPS and every frame snapshot.
  for (let w = 0; w < visualCount; w++) {
    let state = mixWalkerSeed(seed, 1, w);
    let x = 0;
    let step = 0;
    let fi = 0;
    let nextF = frameSteps[0];
    const exBase = w * (EXACT_STEPS + 1);
    const frBase = w * WALK_SIM_FRAMES;
    exactPositions[exBase] = 0;
    while (fi < WALK_SIM_FRAMES && nextF === 0) {
      framePositions[frBase + fi] = 0;
      fi++;
      nextF = fi < WALK_SIM_FRAMES ? frameSteps[fi] : 0x7fffffff;
    }

    outer: while (step < maxSteps) {
      state = (state + 0x6d2b79f5) >>> 0;
      let t = Math.imul(state ^ (state >>> 15), state | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      let bits = (t ^ (t >>> 14)) >>> 0;
      const lim = step + 32 <= maxSteps ? 32 : maxSteps - step;
      for (let k = 0; k < lim; k++) {
        x += bits & 1 ? 1 : -1;
        bits >>>= 1;
        step++;
        if (step <= EXACT_STEPS) exactPositions[exBase + step] = x;
        if (step === nextF) {
          while (fi < WALK_SIM_FRAMES && frameSteps[fi] === step) {
            framePositions[frBase + fi] = x;
            fi++;
          }
          nextF = fi < WALK_SIM_FRAMES ? frameSteps[fi] : 0x7fffffff;
        }
        if (x === 0) {
          returnStep[w] = step;
          break outer;
        }
      }
    }
    if (returnStep[w] <= 0) {
      while (fi < WALK_SIM_FRAMES) {
        framePositions[frBase + fi] = x;
        fi++;
      }
    }
  }

  // Remaining cohort walkers: razor-tight branch-free loop with exact triangle-inequality pruning.
  for (let w = visualCount; w < n; w++) {
    let state = mixWalkerSeed(seed, 1, w);
    let x = 0;
    let step = 0;
    outer: while (step < maxSteps) {
      state = (state + 0x6d2b79f5) >>> 0;
      let t = Math.imul(state ^ (state >>> 15), state | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      let bits = (t ^ (t >>> 14)) >>> 0;
      const lim = step + 32 <= maxSteps ? 32 : maxSteps - step;
      for (let k = 0; k < lim; k++) {
        x += bits & 1 ? 1 : -1;
        bits >>>= 1;
        step++;
        if (x === 0) {
          returnStep[w] = step;
          break outer;
        }
      }
      if ((x < 0 ? -x : x) > maxSteps - step) break;
    }
  }

  return buildWorldStats(1, returnStep, frameSteps, chartSteps, exactPositions, framePositions);
}

function simulate2D(seed: number, n: number, maxSteps: number, frameSteps: Int32Array, chartSteps: Int32Array): WorldSimulation {
  const returnStep = new Int32Array(n).fill(-1);
  const exactPositions = new Int16Array(VISUAL_WALKERS * (EXACT_STEPS + 1) * 2);
  const framePositions = new Int16Array(VISUAL_WALKERS * WALK_SIM_FRAMES * 2);
  const visualCount = Math.min(VISUAL_WALKERS, n);

  for (let w = 0; w < visualCount; w++) {
    let state = mixWalkerSeed(seed, 2, w);
    let x = 0;
    let y = 0;
    let step = 0;
    let fi = 0;
    let nextF = frameSteps[0];
    const exBase = w * (EXACT_STEPS + 1) * 2;
    const frBase = w * WALK_SIM_FRAMES * 2;
    while (fi < WALK_SIM_FRAMES && nextF === 0) {
      fi++;
      nextF = fi < WALK_SIM_FRAMES ? frameSteps[fi] : 0x7fffffff;
    }

    outer: while (step < maxSteps) {
      state = (state + 0x6d2b79f5) >>> 0;
      let t = Math.imul(state ^ (state >>> 15), state | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      let bits = (t ^ (t >>> 14)) >>> 0;
      const lim = step + 16 <= maxSteps ? 16 : maxSteps - step;
      for (let k = 0; k < lim; k++) {
        const d = bits & 3;
        bits >>>= 2;
        if (d === 0) x++;
        else if (d === 1) x--;
        else if (d === 2) y++;
        else y--;
        step++;
        if (step <= EXACT_STEPS) {
          const ei = exBase + step * 2;
          exactPositions[ei] = x;
          exactPositions[ei + 1] = y;
        }
        if (step === nextF) {
          while (fi < WALK_SIM_FRAMES && frameSteps[fi] === step) {
            const idx = frBase + fi * 2;
            framePositions[idx] = x;
            framePositions[idx + 1] = y;
            fi++;
          }
          nextF = fi < WALK_SIM_FRAMES ? frameSteps[fi] : 0x7fffffff;
        }
        if ((x | y) === 0) {
          returnStep[w] = step;
          break outer;
        }
      }
    }
    if (returnStep[w] <= 0) {
      while (fi < WALK_SIM_FRAMES) {
        const idx = frBase + fi * 2;
        framePositions[idx] = x;
        framePositions[idx + 1] = y;
        fi++;
      }
    }
  }

  for (let w = visualCount; w < n; w++) {
    let state = mixWalkerSeed(seed, 2, w);
    let x = 0;
    let y = 0;
    let step = 0;
    outer: while (step < maxSteps) {
      state = (state + 0x6d2b79f5) >>> 0;
      let t = Math.imul(state ^ (state >>> 15), state | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      let bits = (t ^ (t >>> 14)) >>> 0;
      const lim = step + 16 <= maxSteps ? 16 : maxSteps - step;
      for (let k = 0; k < lim; k++) {
        const d = bits & 3;
        bits >>>= 2;
        if (d === 0) x++;
        else if (d === 1) x--;
        else if (d === 2) y++;
        else y--;
        step++;
        if ((x | y) === 0) {
          returnStep[w] = step;
          break outer;
        }
      }
      const dist = (x < 0 ? -x : x) + (y < 0 ? -y : y);
      if (dist > maxSteps - step) break;
    }
  }

  return buildWorldStats(2, returnStep, frameSteps, chartSteps, exactPositions, framePositions);
}

function simulate3D(seed: number, n: number, maxSteps: number, frameSteps: Int32Array, chartSteps: Int32Array): WorldSimulation {
  const returnStep = new Int32Array(n).fill(-1);
  const exactPositions = new Int16Array(VISUAL_WALKERS * (EXACT_STEPS + 1) * 3);
  const framePositions = new Int16Array(VISUAL_WALKERS * WALK_SIM_FRAMES * 3);
  const visualCount = Math.min(VISUAL_WALKERS, n);

  for (let w = 0; w < visualCount; w++) {
    let state = mixWalkerSeed(seed, 3, w);
    let x = 0;
    let y = 0;
    let z = 0;
    let step = 0;
    let fi = 0;
    let nextF = frameSteps[0];
    const exBase = w * (EXACT_STEPS + 1) * 3;
    const frBase = w * WALK_SIM_FRAMES * 3;
    while (fi < WALK_SIM_FRAMES && nextF === 0) {
      fi++;
      nextF = fi < WALK_SIM_FRAMES ? frameSteps[fi] : 0x7fffffff;
    }

    outer: while (step < maxSteps) {
      state = (state + 0x6d2b79f5) >>> 0;
      let t = Math.imul(state ^ (state >>> 15), state | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      let bits = (t ^ (t >>> 14)) >>> 0;
      // Extract 10 3-bit draws; reject 6 and 7 for exact uniform 1/6 over the 6 3D lattice neighbors.
      for (let k = 0; k < 10 && step < maxSteps; k++) {
        const d = bits & 7;
        bits >>>= 3;
        if (d >= 6) continue;
        if (d === 0) x++;
        else if (d === 1) x--;
        else if (d === 2) y++;
        else if (d === 3) y--;
        else if (d === 4) z++;
        else z--;
        step++;
        if (step <= EXACT_STEPS) {
          const ei = exBase + step * 3;
          exactPositions[ei] = x;
          exactPositions[ei + 1] = y;
          exactPositions[ei + 2] = z;
        }
        if (step === nextF) {
          while (fi < WALK_SIM_FRAMES && frameSteps[fi] === step) {
            const idx = frBase + fi * 3;
            framePositions[idx] = x;
            framePositions[idx + 1] = y;
            framePositions[idx + 2] = z;
            fi++;
          }
          nextF = fi < WALK_SIM_FRAMES ? frameSteps[fi] : 0x7fffffff;
        }
        if ((x | y | z) === 0) {
          returnStep[w] = step;
          break outer;
        }
      }
    }
    if (returnStep[w] <= 0) {
      while (fi < WALK_SIM_FRAMES) {
        const idx = frBase + fi * 3;
        framePositions[idx] = x;
        framePositions[idx + 1] = y;
        framePositions[idx + 2] = z;
        fi++;
      }
    }
  }

  for (let w = visualCount; w < n; w++) {
    let state = mixWalkerSeed(seed, 3, w);
    let x = 0;
    let y = 0;
    let z = 0;
    let step = 0;
    outer: while (step < maxSteps) {
      state = (state + 0x6d2b79f5) >>> 0;
      let t = Math.imul(state ^ (state >>> 15), state | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      let bits = (t ^ (t >>> 14)) >>> 0;
      for (let k = 0; k < 10 && step < maxSteps; k++) {
        const d = bits & 7;
        bits >>>= 3;
        if (d >= 6) continue;
        if (d === 0) x++;
        else if (d === 1) x--;
        else if (d === 2) y++;
        else if (d === 3) y--;
        else if (d === 4) z++;
        else z--;
        step++;
        if ((x | y | z) === 0) {
          returnStep[w] = step;
          break outer;
        }
      }
      const dist = (x < 0 ? -x : x) + (y < 0 ? -y : y) + (z < 0 ? -z : z);
      if (dist > maxSteps - step) break;
    }
  }

  return buildWorldStats(3, returnStep, frameSteps, chartSteps, exactPositions, framePositions);
}

/** Run the complete deterministic Polya random-walk simulation for 1D, 2D, and 3D. */
export function simulatePolyaWalk(
  seed: number = WALK_SEED,
  walkersPerWorld: number = WALKERS_PER_WORLD,
  maxSteps: number = MAX_STEPS,
): PolyaWalkTrace {
  const frameSteps = buildFrameSteps();
  const chartSteps = buildChartSteps();
  const world1D = simulate1D(seed, walkersPerWorld, maxSteps, frameSteps, chartSteps);
  const world2D = simulate2D(seed, walkersPerWorld, maxSteps, frameSteps, chartSteps);
  const world3D = simulate3D(seed, walkersPerWorld, maxSteps, frameSteps, chartSteps);

  return {
    seed,
    walkersPerWorld,
    visualWalkers: Math.min(VISUAL_WALKERS, walkersPerWorld),
    maxSteps,
    fps: WALK_FPS,
    sceneFrames: WALK_SCENE_FRAMES,
    totalFrames: WALK_TOTAL_FRAMES,
    frameSteps,
    chartSteps,
    world1D,
    world2D,
    world3D,
  };
}

let cachedTrace: PolyaWalkTrace | undefined;

/** Memoized canonical trace so Remotion frame renders and asset generation compute once. */
export function getPolyaWalkTrace(): PolyaWalkTrace {
  cachedTrace ??= simulatePolyaWalk(WALK_SEED, WALKERS_PER_WORLD, MAX_STEPS);
  return cachedTrace;
}
