/**
 * Exact Langton's Ant simulation, highway detector, camera choreography, and 30 fps timeline.
 *
 * Rules (standard Langton's Ant, zero faking or scripting):
 *   - Start at (0, 0) on an infinite uniform grid of unlit (state 0) cells, facing South (dir = 2).
 *   - On an unlit cell (state 0): turn 90° right, flip the cell to lit (1), step forward 1 cell.
 *   - On a lit cell (state 1):    turn 90° left,  flip the cell to unlit (0), step forward 1 cell.
 *
 * Facing South (dir = 2) is an exact 180° rotation of the standard North start:
 * the chaotic phase runs for 9,977 steps, then the ant locks onto the famous 104-step periodic
 * "highway" advancing (+2, -2) per cycle — diagonally up-right across our 1080 x 1920 frame.
 */

import { OYREN_BRAND } from "../brand/OyrenBrand.tsx";

export const LANGTON_ANT_ID = "LangtonsAnt";
export const LANGTON_ANT_SLUG = "langtons-ant";

export const LANGTON_FPS = 30;
export const LANGTON_SCENE_SECONDS = 36;
export const LANGTON_SCENE_FRAMES = LANGTON_FPS * LANGTON_SCENE_SECONDS; // 1080
export const LANGTON_END_CARD_FRAMES = LANGTON_FPS * OYREN_BRAND.endCardSeconds; // 90
export const LANGTON_TOTAL_FRAMES = LANGTON_SCENE_FRAMES + LANGTON_END_CARD_FRAMES; // 1170 (39.0 s)

/** Base simulation speed: 1x = 5 steps/sec (one step every 6 frames at 30 fps). */
export const BASE_STEPS_PER_SEC = 5;

/** Initial ant heading: 0 = N (0,-1), 1 = E (+1,0), 2 = S (0,+1), 3 = W (-1,0). */
export const INIT_DIR = 2;
export const DIR_DX = [0, 1, 0, -1] as const;
export const DIR_DY = [-1, 0, 1, 0] as const;

/** Grid buffer bounds: covers coordinates in [-128, 127] cleanly past step 15,000. */
export const GRID_SIZE = 256;
export const GRID_OFFSET = 128;

export const HIGHWAY_PERIOD = 104;

export type AntPhase = "rules" | "symmetry" | "chaos" | "highway";

interface SpeedSegment {
  readonly startSec: number;
  readonly endSec: number;
  readonly mult0: number;
  readonly mult1: number;
  readonly ease?: boolean;
}

/**
 * Piecewise speed schedule (in multiples of BASE_STEPS_PER_SEC = 5 steps/s):
 * - Act 1 (0.0-3.6s):  1x      -> watch each single right/left turn & cell flip (steps 0..17)
 * - Act 2 (3.6-9.8s):  6x->30x -> early symmetric diamonds blossom, then break (steps 17..587)
 * - Act 3 (9.8-18.7s): 100x->240x -> hyper-speed chaos storm (steps 587..8,907)
 * - Brake (18.7-20.1s): 240x->20x -> dramatic slow-down right before step 10,000
 * - Act 4 (20.1-26.5s): 20x    -> slow reveal of step 9,977 / 10,000 & 104-step highway breakout
 * - Act 5 (26.5-36.0s): 20x->65x -> highway marches diagonally across the frame and off the right edge
 */
const SPEED_SEGMENTS: readonly SpeedSegment[] = [
  { startSec: 0.0, endSec: 0.2, mult0: 0, mult1: 0 },
  { startSec: 0.2, endSec: 3.6, mult0: 1, mult1: 1 },
  { startSec: 3.6, endSec: 6.6, mult0: 6, mult1: 6 },
  { startSec: 6.6, endSec: 9.8, mult0: 30, mult1: 30 },
  { startSec: 9.8, endSec: 13.0, mult0: 100, mult1: 100 },
  { startSec: 13.0, endSec: 18.7, mult0: 240, mult1: 240 },
  { startSec: 18.7, endSec: 20.1, mult0: 240, mult1: 20, ease: true },
  { startSec: 20.1, endSec: 26.5, mult0: 20, mult1: 20 },
  { startSec: 26.5, endSec: 27.5, mult0: 20, mult1: 65, ease: true },
  { startSec: 27.5, endSec: 36.0, mult0: 65, mult1: 65 },
];

export interface CameraState {
  /** Grid coordinate mapped to screen center (x = 540). */
  readonly centerX: number;
  /** Grid coordinate mapped to focal center Y (y = 975). */
  readonly centerY: number;
  /** Pixels per grid cell. */
  readonly cellSize: number;
  /** Screen X of grid centerX. */
  readonly anchorX: number;
  /** Screen Y of grid centerY. */
  readonly anchorY: number;
}

export interface GridBounds {
  readonly minX: number;
  readonly maxX: number;
  readonly minY: number;
  readonly maxY: number;
}

export interface LangtonTrace {
  readonly fps: number;
  readonly sceneFrames: number;
  readonly totalFrames: number;
  readonly maxStep: number;
  /** Ant position BEFORE step s (length maxStep + 1). */
  readonly stepX: Int16Array;
  readonly stepY: Int16Array;
  /** Ant heading BEFORE step s (0=N, 1=E, 2=S, 3=W; length maxStep + 1). */
  readonly stepDir: Uint8Array;
  /** Cell state seen at step s BEFORE flipping (0 = unlit -> turned right; 1 = lit -> turned left; length maxStep). */
  readonly stepPrevState: Uint8Array;
  /** Total lit cells AFTER step s (index 0 = 0 lit cells before step 0; length maxStep + 1). */
  readonly stepLitCount: Int32Array;
  /** Exact step index at each scene frame (length sceneFrames). */
  readonly frameStep: Int32Array;
  /** Fractional progress [0, 1) toward the next step on each scene frame (length sceneFrames). */
  readonly frameStepFrac: Float32Array;
  /** True instantaneous speed multiplier relative to BASE_STEPS_PER_SEC (length sceneFrames). */
  readonly frameSpeedMult: Float32Array;
  /** True detected first step where the 104-step periodic highway locks in (9977). */
  readonly highwayStartStep: number;
  /** True detected cycle displacement per 104 steps (+2, -2). */
  readonly cycleDx: number;
  readonly cycleDy: number;
  /** True detected lit cells added per 104-step cycle (12). */
  readonly litPerCycle: number;
  /** True bounding box of all cells visited before highwayStartStep. */
  readonly chaosBounds: GridBounds;
  /** First step where the ant exits chaosBounds after highwayStartStep (10095). */
  readonly firstEscapeStep: number;
  /** First scene frame reaching key milestones. */
  readonly frameHighwayStart: number;
  readonly frameStep10000: number;
  readonly frameFirstEscape: number;
  /** First scene frame where the ant's projected screen X passes the right edge (1080 px). */
  readonly frameOffScreen: number;
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function cosEase(u: number): number {
  const c = clamp01(u);
  return 0.5 - 0.5 * Math.cos(Math.PI * c);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function gridIndex(x: number, y: number): number {
  const gx = x + GRID_OFFSET;
  const gy = y + GRID_OFFSET;
  if (gx < 0 || gx >= GRID_SIZE || gy < 0 || gy >= GRID_SIZE) {
    throw new RangeError(`Langton grid coordinate out of bounds: (${x}, ${y})`);
  }
  return gy * GRID_SIZE + gx;
}

function rawSpeedMultiplierAtSec(t: number): number {
  for (const seg of SPEED_SEGMENTS) {
    if (t >= seg.startSec && t < seg.endSec) {
      const u = (t - seg.startSec) / Math.max(1e-6, seg.endSec - seg.startSec);
      const w = seg.ease ? cosEase(u) : u;
      return lerp(seg.mult0, seg.mult1, w);
    }
  }
  const last = SPEED_SEGMENTS[SPEED_SEGMENTS.length - 1];
  return last.mult1;
}

/**
 * Pure camera choreography for a given scene frame and step count.
 * Starts tightly zoomed in on (0,0) so the two rules are unmistakable, pulls back cleanly as
 * early symmetry and chaos expand, holds a clear close view of the step-10,000 highway breakout,
 * and then smoothly pans the chaos cloud to the lower-left while the highway marches off-screen right.
 */
export function cameraForFrame(frame: number, step: number): CameraState {
  const t = frame / LANGTON_FPS;

  // Phase 1 -> 2 -> 3: zoom smoothly from 56 px/cell at step 0 down to 14.8 px/cell for the chaos cloud
  // Driven smoothly by real log-step progress so zoom naturally matches pattern growth.
  const growthZoom = (() => {
    if (step <= 16) {
      return lerp(56, 46, cosEase(step / 16));
    }
    if (step <= 120) {
      return lerp(46, 28, cosEase((step - 16) / 104));
    }
    if (step <= 800) {
      return lerp(28, 19.5, cosEase((step - 120) / 680));
    }
    if (step <= 4500) {
      return lerp(19.5, 15.2, cosEase((step - 800) / 3700));
    }
    return 15.2;
  })();

  // During chaos, gently drift center from (0, 0) toward the true chaos cloud center (-5, 0)
  const chaosDrift = cosEase((step - 400) / 3600);
  const chaosCenterX = lerp(0, -5, chaosDrift);
  const chaosCenterY = lerp(0, 0, chaosDrift);

  // During the highway reveal & cruise (t = 24.0s .. 30.0s), pan smoothly so the chaos cloud
  // settles gracefully in the lower-left while the diagonal up-right highway gets the whole upper-right sky
  // and marches right past x = 1080!
  const revealPan = cosEase((t - 23.8) / 5.4);
  const cellSize = lerp(growthZoom, 11.2, revealPan);

  // Target at revealPan = 1:
  //   anchor = (540, 975), cellSize = 11.2
  //   centerX = 16.5, centerY = -12.5 => grid origin (0,0) lands at screen (540 - 16.5*11.2, 975 + 12.5*11.2) = (355, 1115)
  //   Chaos cloud [-29..19, -22..22] -> screen x in [30, 568], y in [869, 1361] (well above caption at y=1472!)
  //   Highway from (15,10) -> screen (523, 1227) climbing +22.4px right, -22.4px up per 104 steps
  //   Exits right screen edge x = 1080 around step 12,560 (t ~ 32.8s) at screen y ~ 670!
  const centerX = lerp(chaosCenterX, 16.5, revealPan);
  const centerY = lerp(chaosCenterY, -12.5, revealPan);

  return {
    centerX,
    centerY,
    cellSize,
    anchorX: 540,
    anchorY: 975,
  };
}

export function gridToScreen(cam: CameraState, gx: number, gy: number): { sx: number; sy: number } {
  return {
    sx: cam.anchorX + (gx - cam.centerX) * cam.cellSize,
    sy: cam.anchorY + (gy - cam.centerY) * cam.cellSize,
  };
}

/** Classify the real visual/mathematical phase at a given frame and step. */
export function phaseAt(trace: LangtonTrace, step: number): AntPhase {
  if (step < 32) return "rules";
  if (step < 520) return "symmetry";
  if (step < trace.highwayStartStep) return "chaos";
  return "highway";
}

/** Format integers with standard comma grouping (e.g. 10,000). */
export function formatStep(n: number): string {
  return Math.max(0, Math.floor(n)).toLocaleString("en-US");
}

/** Run the exact Langton's Ant simulation and build the deterministic 30 fps trace. */
export function simulateLangtonAnt(): LangtonTrace {
  const frameStep = new Int32Array(LANGTON_SCENE_FRAMES);
  const frameStepFrac = new Float32Array(LANGTON_SCENE_FRAMES);
  const frameSpeedMult = new Float32Array(LANGTON_SCENE_FRAMES);

  let acc = 0;
  for (let f = 0; f < LANGTON_SCENE_FRAMES; f++) {
    const t = f / LANGTON_FPS;
    const mult = rawSpeedMultiplierAtSec(t);
    if (f > 0) {
      acc += (mult * BASE_STEPS_PER_SEC) / LANGTON_FPS;
    }
    const whole = Math.floor(acc);
    frameStep[f] = whole;
    frameStepFrac[f] = acc - whole;
    // Display 1x on the opening hold frames (0..5) so the badge reads "1x" rather than "0x".
    frameSpeedMult[f] = mult > 0 ? mult : 1;
  }

  const maxStep = frameStep[LANGTON_SCENE_FRAMES - 1];
  // Simulate at least 260 steps past maxStep (and well past 12,000) so highway periodicity detection is rock-solid.
  const simSteps = Math.max(maxStep + HIGHWAY_PERIOD * 2, 13000);

  const stepX = new Int16Array(simSteps + 1);
  const stepY = new Int16Array(simSteps + 1);
  const stepDir = new Uint8Array(simSteps + 1);
  const stepPrevState = new Uint8Array(simSteps);
  const stepLitCount = new Int32Array(simSteps + 1);

  const cells = new Uint8Array(GRID_SIZE * GRID_SIZE);
  let x = 0;
  let y = 0;
  let dir = INIT_DIR;
  let lit = 0;

  for (let s = 0; s < simSteps; s++) {
    stepX[s] = x;
    stepY[s] = y;
    stepDir[s] = dir;
    stepLitCount[s] = lit;

    const idx = gridIndex(x, y);
    const cell = cells[idx];
    stepPrevState[s] = cell;

    if (cell === 0) {
      dir = (dir + 1) & 3;
      cells[idx] = 1;
      lit++;
    } else {
      dir = (dir + 3) & 3;
      cells[idx] = 0;
      lit--;
    }

    x += DIR_DX[dir];
    y += DIR_DY[dir];
  }
  stepX[simSteps] = x;
  stepY[simSteps] = y;
  stepDir[simSteps] = dir;
  stepLitCount[simSteps] = lit;

  // Detect the exact first step where the 104-step periodic highway locks in for good.
  const probe = simSteps - HIGHWAY_PERIOD - 1;
  const cycleDx = stepX[probe + HIGHWAY_PERIOD] - stepX[probe];
  const cycleDy = stepY[probe + HIGHWAY_PERIOD] - stepY[probe];
  const litPerCycle = stepLitCount[probe + HIGHWAY_PERIOD] - stepLitCount[probe];

  let highwayStartStep = probe;
  for (let s = probe; s >= 0; s--) {
    const match =
      stepX[s + HIGHWAY_PERIOD] - stepX[s] === cycleDx &&
      stepY[s + HIGHWAY_PERIOD] - stepY[s] === cycleDy &&
      stepDir[s + HIGHWAY_PERIOD] === stepDir[s] &&
      stepPrevState[s + HIGHWAY_PERIOD] === stepPrevState[s];
    if (match) {
      highwayStartStep = s;
    } else {
      break;
    }
  }

  let minX = 0;
  let maxX = 0;
  let minY = 0;
  let maxY = 0;
  for (let s = 0; s < highwayStartStep; s++) {
    if (stepX[s] < minX) minX = stepX[s];
    if (stepX[s] > maxX) maxX = stepX[s];
    if (stepY[s] < minY) minY = stepY[s];
    if (stepY[s] > maxY) maxY = stepY[s];
  }
  const chaosBounds: GridBounds = { minX, maxX, minY, maxY };

  let firstEscapeStep = highwayStartStep;
  for (let s = highwayStartStep; s <= maxStep; s++) {
    if (stepX[s] < minX || stepX[s] > maxX || stepY[s] < minY || stepY[s] > maxY) {
      firstEscapeStep = s;
      break;
    }
  }

  const firstFrameAtStep = (target: number): number => {
    for (let f = 0; f < LANGTON_SCENE_FRAMES; f++) {
      if (frameStep[f] >= target) return f;
    }
    return LANGTON_SCENE_FRAMES - 1;
  };

  const frameHighwayStart = firstFrameAtStep(highwayStartStep);
  const frameStep10000 = firstFrameAtStep(10000);
  const frameFirstEscape = firstFrameAtStep(firstEscapeStep);

  let frameOffScreen = LANGTON_SCENE_FRAMES - 1;
  for (let f = frameHighwayStart; f < LANGTON_SCENE_FRAMES; f++) {
    const s = frameStep[f];
    const cam = cameraForFrame(f, s);
    const { sx } = gridToScreen(cam, stepX[s], stepY[s]);
    if (sx > 1080) {
      frameOffScreen = f;
      break;
    }
  }

  return {
    fps: LANGTON_FPS,
    sceneFrames: LANGTON_SCENE_FRAMES,
    totalFrames: LANGTON_TOTAL_FRAMES,
    maxStep,
    stepX: stepX.subarray(0, maxStep + 1),
    stepY: stepY.subarray(0, maxStep + 1),
    stepDir: stepDir.subarray(0, maxStep + 1),
    stepPrevState: stepPrevState.subarray(0, maxStep),
    stepLitCount: stepLitCount.subarray(0, maxStep + 1),
    frameStep,
    frameStepFrac,
    frameSpeedMult,
    highwayStartStep,
    cycleDx,
    cycleDy,
    litPerCycle,
    chaosBounds,
    firstEscapeStep,
    frameHighwayStart,
    frameStep10000,
    frameFirstEscape,
    frameOffScreen,
  };
}

/**
 * Reusable grid cursor that materializes exact cell states and flip-step timestamps at any step
 * in O(Δsteps) forward or O(step) on backwards seek, avoiding repeated allocations during rendering.
 */
export class LangtonGridCursor {
  readonly state = new Uint8Array(GRID_SIZE * GRID_SIZE);
  /** Step index when cell was last flipped ON, or -1 if never flipped on. */
  readonly lastLitStep = new Int32Array(GRID_SIZE * GRID_SIZE);
  /** Step index when cell was last flipped OFF, or -1 if never flipped off. */
  readonly lastClearedStep = new Int32Array(GRID_SIZE * GRID_SIZE);
  /** Active bounding box of all cells touched so far (grid indices, inclusive). */
  minGx = GRID_OFFSET;
  maxGx = GRID_OFFSET;
  minGy = GRID_OFFSET;
  maxGy = GRID_OFFSET;
  private currentStep = 0;
  private readonly trace: LangtonTrace;

  constructor(trace: LangtonTrace) {
    this.trace = trace;
    this.lastLitStep.fill(-1);
    this.lastClearedStep.fill(-1);
  }

  get step(): number {
    return this.currentStep;
  }

  reset(): void {
    this.state.fill(0);
    this.lastLitStep.fill(-1);
    this.lastClearedStep.fill(-1);
    this.minGx = GRID_OFFSET;
    this.maxGx = GRID_OFFSET;
    this.minGy = GRID_OFFSET;
    this.maxGy = GRID_OFFSET;
    this.currentStep = 0;
  }

  seekTo(targetStep: number): void {
    const clamped = Math.max(0, Math.min(this.trace.maxStep, targetStep));
    if (clamped < this.currentStep) {
      this.reset();
    }
    const { stepX, stepY, stepPrevState } = this.trace;
    for (let s = this.currentStep; s < clamped; s++) {
      const gx = stepX[s] + GRID_OFFSET;
      const gy = stepY[s] + GRID_OFFSET;
      const idx = gy * GRID_SIZE + gx;
      if (stepPrevState[s] === 0) {
        this.state[idx] = 1;
        this.lastLitStep[idx] = s;
      } else {
        this.state[idx] = 0;
        this.lastClearedStep[idx] = s;
      }
      if (gx < this.minGx) this.minGx = gx;
      if (gx > this.maxGx) this.maxGx = gx;
      if (gy < this.minGy) this.minGy = gy;
      if (gy > this.maxGy) this.maxGy = gy;
    }
    this.currentStep = clamped;
  }
}

let cachedTrace: LangtonTrace | null = null;

export function getLangtonTrace(): LangtonTrace {
  cachedTrace ??= simulateLangtonAnt();
  return cachedTrace;
}
