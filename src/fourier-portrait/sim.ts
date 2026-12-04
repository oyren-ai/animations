import { OYREN_BRAND } from "../brand/OyrenBrand.tsx";
import {
  FOURIER_MAX_CIRCLES,
  FOURIER_MAX_K,
  computeMatchPercent,
  computePortraitDft,
  evaluateTip,
  sampleFourierCurve,
  type FourierModel,
} from "./dft.ts";
import { PORTRAIT_META, PORTRAIT_PATH_XY } from "./portraitPath.ts";

/** Frame rate required for social video compatibility (30 fps). */
export const FOURIER_FPS = 30;
export const END_CARD_FRAMES = OYREN_BRAND.endCardSeconds * FOURIER_FPS;

export interface StageSpec {
  readonly index: number;
  readonly circles: number;
  readonly prevCircles: number;
  /** Frame when this stage begins. */
  readonly startFrame: number;
  /** Frames spent blooming newly added circles onto the chain (0 for stage 0). */
  readonly morphFrames: number;
  /** Frames spent tracing one full continuous revolution t: 0 -> 2pi. */
  readonly traceFrames: number;
  /** Frames spent holding the completed loop before advancing. */
  readonly holdFrames: number;
  /** Exclusive end frame of this stage. */
  readonly endFrame: number;
}

/**
 * 38.0 s total @ 30 fps = 1,140 frames:
 *   Stage 0:   5 circles   0.0 -  4.0 s (120 f:  0 morph, 108 trace, 12 hold)
 *   Stage 1:  20 circles   4.0 -  9.0 s (150 f: 15 morph, 123 trace, 12 hold)
 *   Stage 2:  75 circles   9.0 - 15.0 s (180 f: 15 morph, 150 trace, 15 hold)
 *   Stage 3: 300 circles  15.0 - 26.0 s (330 f: 18 morph, 288 trace, 24 hold)
 *   Reveal:  side-by-side 26.0 - 35.0 s (270 f: 36 slide, 234 hold w/ alignment gleam + CTA)
 *   End card: repo card   35.0 - 38.0 s ( 90 f: 3.0 s OyrenBrandLayer)
 */
const RAW_STAGES = [
  { circles: 5, morphFrames: 0, traceFrames: 108, holdFrames: 12 },
  { circles: 20, morphFrames: 15, traceFrames: 123, holdFrames: 12 },
  { circles: 75, morphFrames: 15, traceFrames: 150, holdFrames: 15 },
  { circles: FOURIER_MAX_CIRCLES, morphFrames: 18, traceFrames: 288, holdFrames: 24 },
] as const;

export const FOURIER_STAGES: readonly StageSpec[] = (() => {
  const out: StageSpec[] = [];
  let cursor = 0;
  let prevCircles = 0;
  for (let i = 0; i < RAW_STAGES.length; i++) {
    const raw = RAW_STAGES[i];
    const duration = raw.morphFrames + raw.traceFrames + raw.holdFrames;
    out.push({
      index: i,
      circles: raw.circles,
      prevCircles,
      startFrame: cursor,
      morphFrames: raw.morphFrames,
      traceFrames: raw.traceFrames,
      holdFrames: raw.holdFrames,
      endFrame: cursor + duration,
    });
    cursor += duration;
    prevCircles = raw.circles;
  }
  return out;
})();

export const DRAWING_END_FRAME = FOURIER_STAGES[FOURIER_STAGES.length - 1].endFrame; // 780 (26.0 s)
export const REVEAL_START_FRAME = DRAWING_END_FRAME;
export const REVEAL_SLIDE_FRAMES = 36; // 1.2 s glide into side-by-side layout
export const REVEAL_FRAMES = 270; // 9.0 s reveal (26.0 s -> 35.0 s)
export const SCENE_FRAMES = REVEAL_START_FRAME + REVEAL_FRAMES; // 1050 (35.0 s)
export const TOTAL_FRAMES = SCENE_FRAMES + END_CARD_FRAMES; // 1140 (38.0 s)

export const CURVE_SAMPLES = 2400;

export interface StageCurve {
  readonly circles: number;
  readonly xs: Float64Array;
  readonly ys: Float64Array;
  readonly matchPercent: number;
}

export interface FrameState {
  readonly frame: number;
  readonly phase: "morph" | "trace" | "hold" | "reveal";
  readonly stage: StageSpec;
  readonly activeCircles: number;
  readonly prevCircles: number;
  readonly morphAlpha: number;
  /** Live circle count shown on HUD (smoothly counts up during morph). */
  readonly displayCircles: number;
  /** Fraction of current revolution traced in [0, 1]. */
  readonly traceProgress: number;
  /** Exact epicycle angle t in [0, 2pi]. */
  readonly angle: number;
  /** Real computed DFT match percent at this exact frame. */
  readonly matchPercent: number;
  /** Reveal transition progress in [0, 1] (0 during drawing, 0->1 during slide). */
  readonly revealProgress: number;
  /** Frames elapsed since REVEAL_START_FRAME (negative before reveal). */
  readonly revealLocalFrame: number;
}

export interface FourierPortraitTrace {
  readonly model: FourierModel;
  readonly stages: readonly StageSpec[];
  readonly stageCurves: readonly StageCurve[];
  readonly totalFrames: number;
  readonly sceneFrames: number;
  readonly revealStartFrame: number;
  /** Per-frame exact tip position and motion kinematics (length = DRAWING_END_FRAME) for audio & glow. */
  readonly tipX: Float64Array;
  readonly tipY: Float64Array;
  readonly tipSpeed: Float64Array;
  readonly tipCurvature: Float64Array;
  readonly maxRadius: number;
}

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const easeOutCubic = (v: number) => 1 - (1 - clamp01(v)) ** 3;
const easeInOutSine = (v: number) => 0.5 - 0.5 * Math.cos(Math.PI * clamp01(v));

export function frameStateAt(trace: FourierPortraitTrace, rawFrame: number): FrameState {
  const frame = Math.max(0, Math.min(trace.sceneFrames - 1, Math.floor(rawFrame)));
  const lastStage = trace.stages[trace.stages.length - 1];

  if (frame >= trace.revealStartFrame) {
    const local = frame - trace.revealStartFrame;
    const revealProgress = easeOutCubic(local / REVEAL_SLIDE_FRAMES);
    return {
      frame,
      phase: "reveal",
      stage: lastStage,
      activeCircles: lastStage.circles,
      prevCircles: lastStage.circles,
      morphAlpha: 1,
      displayCircles: lastStage.circles,
      traceProgress: 1,
      angle: 0,
      matchPercent: trace.stageCurves[lastStage.index].matchPercent,
      revealProgress,
      revealLocalFrame: local,
    };
  }

  let stage = lastStage;
  for (const candidate of trace.stages) {
    if (frame >= candidate.startFrame && frame < candidate.endFrame) {
      stage = candidate;
      break;
    }
  }

  const local = frame - stage.startFrame;
  if (local < stage.morphFrames && stage.morphFrames > 0) {
    const u = (local + 1) / stage.morphFrames;
    const morphAlpha = easeOutCubic(u);
    const displayCircles = Math.round(stage.prevCircles + (stage.circles - stage.prevCircles) * morphAlpha);
    return {
      frame,
      phase: "morph",
      stage,
      activeCircles: stage.circles,
      prevCircles: stage.prevCircles,
      morphAlpha,
      displayCircles,
      traceProgress: 0,
      angle: 0,
      matchPercent: computeMatchPercent(trace.model, stage.circles, stage.prevCircles, morphAlpha),
      revealProgress: 0,
      revealLocalFrame: frame - trace.revealStartFrame,
    };
  }

  const traceLocal = local - stage.morphFrames;
  if (traceLocal < stage.traceFrames) {
    // Gentle ease at very start and end of each sweep so the pen launches and closes gracefully
    const lin = (traceLocal + 1) / stage.traceFrames;
    const traceProgress = 0.88 * lin + 0.12 * easeInOutSine(lin);
    const angle = traceProgress * Math.PI * 2;
    return {
      frame,
      phase: "trace",
      stage,
      activeCircles: stage.circles,
      prevCircles: stage.circles,
      morphAlpha: 1,
      displayCircles: stage.circles,
      traceProgress,
      angle,
      matchPercent: trace.stageCurves[stage.index].matchPercent,
      revealProgress: 0,
      revealLocalFrame: frame - trace.revealStartFrame,
    };
  }

  return {
    frame,
    phase: "hold",
    stage,
    activeCircles: stage.circles,
    prevCircles: stage.circles,
    morphAlpha: 1,
    displayCircles: stage.circles,
    traceProgress: 1,
    angle: 0,
    matchPercent: trace.stageCurves[stage.index].matchPercent,
    revealProgress: 0,
    revealLocalFrame: frame - trace.revealStartFrame,
  };
}

export function simulateFourierPortrait(): FourierPortraitTrace {
  const model = computePortraitDft(PORTRAIT_PATH_XY, PORTRAIT_META.imageW, PORTRAIT_META.imageH, FOURIER_MAX_K);
  const stageCurves: StageCurve[] = FOURIER_STAGES.map((stage) => {
    const sampled = sampleFourierCurve(model, stage.circles, CURVE_SAMPLES);
    return {
      circles: stage.circles,
      xs: sampled.xs,
      ys: sampled.ys,
      matchPercent: computeMatchPercent(model, stage.circles),
    };
  });

  const nDraw = DRAWING_END_FRAME;
  const tipX = new Float64Array(nDraw);
  const tipY = new Float64Array(nDraw);
  const tipSpeed = new Float64Array(nDraw);
  const tipCurvature = new Float64Array(nDraw);

  const partialTrace: FourierPortraitTrace = {
    model,
    stages: FOURIER_STAGES,
    stageCurves,
    totalFrames: TOTAL_FRAMES,
    sceneFrames: SCENE_FRAMES,
    revealStartFrame: REVEAL_START_FRAME,
    tipX,
    tipY,
    tipSpeed,
    tipCurvature,
    maxRadius: model.modes[0]?.amplitude ?? 0,
  };

  for (let f = 0; f < nDraw; f++) {
    const st = frameStateAt(partialTrace, f);
    const tip = evaluateTip(model, st.activeCircles, st.angle, st.prevCircles, st.morphAlpha);
    tipX[f] = tip.x;
    tipY[f] = tip.y;
  }

  for (let f = 1; f < nDraw - 1; f++) {
    const vx0 = tipX[f] - tipX[f - 1];
    const vy0 = tipY[f] - tipY[f - 1];
    const vx1 = tipX[f + 1] - tipX[f];
    const vy1 = tipY[f + 1] - tipY[f];
    const s0 = Math.hypot(vx0, vy0);
    const s1 = Math.hypot(vx1, vy1);
    tipSpeed[f] = 0.5 * (s0 + s1);
    if (s0 > 1e-6 && s1 > 1e-6) {
      const dot = Math.max(-1, Math.min(1, (vx0 * vx1 + vy0 * vy1) / (s0 * s1)));
      // Turning angle in radians (0 = straight, pi = hairpin turn)
      tipCurvature[f] = Math.acos(dot);
    }
  }

  return partialTrace;
}

let cachedTrace: FourierPortraitTrace | null = null;
export function getFourierPortraitTrace(): FourierPortraitTrace {
  cachedTrace ??= simulateFourierPortrait();
  return cachedTrace;
}
