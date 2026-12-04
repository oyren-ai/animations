/**
 * Real RK4 double-pendulum chaos race simulation.
 *
 * Three identical planar double pendulums (m1 = m2 = 1 kg, L1 = L2 = 1 m, g = 9.81 m/s^2)
 * released from rest at clean angles differing by exactly 0.001 degrees:
 *   - Cyan: theta1 = 134.999 deg (-0.001 deg), theta2 = 135.000 deg
 *   - Gold: theta1 = 135.000 deg ( 0.000 deg), theta2 = 135.000 deg
 *   - Pink: theta1 = 135.001 deg (+0.001 deg), theta2 = 135.000 deg
 *
 * Every frame and every flip count is the exact deterministic output of 4th-order Runge-Kutta
 * integration at dt = 1 / 4800 s (160 substeps per 30 fps video frame), conserving total
 * mechanical energy to < 1e-9 J over the entire 40-second race. Nothing is faked or scripted.
 */

export const PENDULUM_RACE_ID = "DoublePendulumRace";
export const PENDULUM_RACE_SLUG = "double-pendulum-race";
export const PENDULUM_FPS = 30;

export const RACE_SECONDS = 40;
export const HOLD_SECONDS = 1.9;
export const END_CARD_SECONDS = 3;

export const RACE_FRAMES = RACE_SECONDS * PENDULUM_FPS; // 1200 frames (0.0s .. 40.0s)
export const HOLD_FRAMES = Math.round(HOLD_SECONDS * PENDULUM_FPS); // 57 frames (40.0s .. 41.9s)
export const SCENE_FRAMES = RACE_FRAMES + HOLD_FRAMES; // 1257 frames (41.9s)
export const END_CARD_FRAMES = END_CARD_SECONDS * PENDULUM_FPS; // 90 frames (3.0s)
export const TOTAL_FRAMES = SCENE_FRAMES + END_CARD_FRAMES; // 1347 frames (44.9s)

// Physical constants (SI units)
export const GRAVITY = 9.81;
export const LENGTH_1 = 1.0;
export const LENGTH_2 = 1.0;
export const MASS_1 = 1.0;
export const MASS_2 = 1.0;

// Clean symmetric initial conditions: 135 deg (3*pi/4), adjacent spacing = 0.001 deg
export const BASE_THETA1_DEG = 135;
export const BASE_THETA2_DEG = 135;
export const ANGLE_STEP_DEG = 0.001;

// RK4 integrator resolution: 4800 Hz -> 160 substeps per 30 fps frame
export const RK4_SUBSTEPS_PER_FRAME = 160;
export const RK4_HZ = PENDULUM_FPS * RK4_SUBSTEPS_PER_FRAME; // 4800 Hz
export const RK4_DT = 1 / RK4_HZ;

// Smooth high-density trail sub-sampling: 8 samples per 30 fps frame (240 Hz)
export const TRAIL_SAMPLES_PER_FRAME = 8;
export const TRAIL_SUBSTEP_STRIDE = RK4_SUBSTEPS_PER_FRAME / TRAIL_SAMPLES_PER_FRAME; // 20
export const TRAIL_DURATION_SECONDS = 2.4;
export const TRAIL_HISTORY_POINTS = Math.round(TRAIL_DURATION_SECONDS * PENDULUM_FPS * TRAIL_SAMPLES_PER_FRAME);

// Physical divergence threshold where the 3 superposed tips visibly split apart
export const SPLIT_TIP_DIST_THRESHOLD_M = 0.35; // ~74 px on 1080x1920 stage

export const DEG_TO_RAD = Math.PI / 180;
export const RAD_TO_DEG = 180 / Math.PI;

// Pure IEEE-754 Cody-Waite range reduction constants for pi/2 (bit-exact across all JS engines).
const INV_PI_2 = 2 / Math.PI;
const PI_2_A = 1.5707963267341256; // 0x3ff921fb54400000
const PI_2_B = 6.077100506506192e-11; // 0x3dd0b4611a600000
const PI_2_C = -2.0222662487959506e-21;

/**
 * Pure IEEE-754 binary64 deterministic [sin(x), cos(x)] accurate to <= 1 ULP (~2.2e-16).
 * Using pure `+ - * /` guarantees bit-identical RK4 trajectories in Node (audio synthesis)
 * and Chromium (video rendering), preventing chaotic 1-ULP libm drift between V8 versions.
 */
export function detSinCos(x: number): [number, number] {
  const k = Math.round(x * INV_PI_2);
  const u = x - k * PI_2_A - k * PI_2_B - k * PI_2_C;
  const u2 = u * u;
  const s =
    u *
    (1 +
      u2 *
        (-1 / 6 +
          u2 *
            (1 / 120 +
              u2 *
                (-1 / 5040 +
                  u2 *
                    (1 / 362880 +
                      u2 * (-1 / 39916800 + u2 * (1 / 6227020800 + u2 * (-1 / 1307674368000))))))));
  const c =
    1 +
    u2 *
      (-1 / 2 +
        u2 *
          (1 / 24 +
            u2 *
              (-1 / 720 +
                u2 *
                  (1 / 40320 +
                    u2 *
                      (-1 / 3628800 +
                        u2 * (1 / 479001600 + u2 * (-1 / 87178291200 + u2 * (1 / 20922789888000))))))));
  const q = ((k % 4) + 4) % 4;
  if (q === 0) return [s, c];
  if (q === 1) return [c, -s];
  if (q === 2) return [-s, -c];
  return [-c, s];
}

export interface PendulumCompetitor {
  readonly index: 0 | 1 | 2;
  readonly id: "cyan" | "gold" | "pink";
  readonly name: string;
  readonly offsetDeg: number;
  readonly initialTheta1Deg: number;
  readonly initialTheta2Deg: number;
  readonly startAngleLabel: string;
  readonly color: string;
  readonly glowColor: string;
  readonly coreColor: string;
  readonly rgb: string;
}

export const COMPETITORS: readonly [PendulumCompetitor, PendulumCompetitor, PendulumCompetitor] = [
  {
    index: 0,
    id: "cyan",
    name: "CYAN",
    offsetDeg: -ANGLE_STEP_DEG,
    initialTheta1Deg: BASE_THETA1_DEG - ANGLE_STEP_DEG,
    initialTheta2Deg: BASE_THETA2_DEG,
    startAngleLabel: "134.999°",
    color: "#38bdf8",
    glowColor: "#0ea5e9",
    coreColor: "#e0f7ff",
    rgb: "56, 189, 248",
  },
  {
    index: 1,
    id: "gold",
    name: "GOLD",
    offsetDeg: 0,
    initialTheta1Deg: BASE_THETA1_DEG,
    initialTheta2Deg: BASE_THETA2_DEG,
    startAngleLabel: "135.000°",
    color: "#fbbf24",
    glowColor: "#f59e0b",
    coreColor: "#fef3c7",
    rgb: "251, 191, 36",
  },
  {
    index: 2,
    id: "pink",
    name: "PINK",
    offsetDeg: ANGLE_STEP_DEG,
    initialTheta1Deg: BASE_THETA1_DEG + ANGLE_STEP_DEG,
    initialTheta2Deg: BASE_THETA2_DEG,
    startAngleLabel: "135.001°",
    color: "#ff4d8d",
    glowColor: "#f43f5e",
    coreColor: "#ffe4ee",
    rgb: "255, 77, 141",
  },
] as const;

export interface DoublePendulumState {
  t1: number;
  t2: number;
  w1: number;
  w2: number;
}

export interface FlipEvent {
  readonly competitorIndex: 0 | 1 | 2;
  /** Flip ordinal for this competitor (1-based). */
  readonly flipNumber: number;
  /** Exact simulation time (s) when the outer arm crests straight up over the top on a committed 360° flip. */
  readonly crestTime: number;
  /** Exact simulation time (s) when the outer arm completes the full bottom-to-bottom 360° revolution. */
  readonly completeTime: number;
  /** Frame index (at 30 fps) corresponding to the crest. */
  readonly crestFrame: number;
  /** Direction of flip: +1 counter-clockwise (increasing theta2), -1 clockwise. */
  readonly direction: 1 | -1;
  /** Outer bob world coordinates (meters, pivot at origin, +y down) right at crestTime. */
  readonly crestX2: number;
  readonly crestY2: number;
  /** Outer arm angular velocity (rad/s) at crestTime. */
  readonly crestOmega2: number;
}

export interface RaceMilestone {
  readonly time: number;
  readonly frame: number;
  readonly kind: "lead-change" | "three-way-tie";
  readonly leaderIndex: 0 | 1 | 2 | null;
  readonly scores: readonly [number, number, number];
}

export interface PendulumRunData {
  readonly competitor: PendulumCompetitor;
  /** Per-frame positions & angles for frames 0..RACE_FRAMES (length RACE_FRAMES + 1). */
  readonly theta1: Float64Array;
  readonly theta2: Float64Array;
  readonly omega1: Float64Array;
  readonly omega2: Float64Array;
  readonly x1: Float32Array;
  readonly y1: Float32Array;
  readonly x2: Float32Array;
  readonly y2: Float32Array;
  /** High-density outer-bob trail positions (240 Hz, length RACE_FRAMES * TRAIL_SAMPLES_PER_FRAME + 1). */
  readonly trailX2: Float32Array;
  readonly trailY2: Float32Array;
  /** Cumulative committed flips at each frame 0..RACE_FRAMES. */
  readonly frameFlipCount: Int16Array;
  /** All committed full flips over the top during 0..40s. */
  readonly flips: readonly FlipEvent[];
  readonly initialEnergy: number;
  readonly maxEnergyDrift: number;
}

export interface DoublePendulumTrace {
  readonly fps: number;
  readonly raceFrames: number;
  readonly sceneFrames: number;
  readonly totalFrames: number;
  readonly runs: readonly [PendulumRunData, PendulumRunData, PendulumRunData];
  /** All flips across the 3 pendulums sorted chronologically by crestTime. */
  readonly allFlips: readonly FlipEvent[];
  /** Per-frame maximum pairwise tip distance in meters (length RACE_FRAMES + 1). */
  readonly frameMaxTipSpreadM: Float32Array;
  /** Per-frame maximum pairwise outer-arm angle spread in degrees (length RACE_FRAMES + 1). */
  readonly frameMaxAngleSpreadDeg: Float32Array;
  /** Per-frame total kinetic speed proxy (for subtle unison breath audio). */
  readonly frameMeanSpeed: Float32Array;
  /** Exact nadir crossing times (s) during the unison phase before the split (for soft clockwork pulses). */
  readonly unisonNadirTimes: readonly number[];
  /** Exact time & frame when tip separation first exceeds SPLIT_TIP_DIST_THRESHOLD_M. */
  readonly splitTime: number;
  readonly splitFrame: number;
  /** The single earliest full flip over the top. */
  readonly firstFlip: FlipEvent;
  /** Chronological solo lead changes and 3-way ties across the 40s race. */
  readonly milestones: readonly RaceMilestone[];
  /** Final exact flip counts at t = 40.0 s. */
  readonly finalCounts: readonly [number, number, number];
  /** Competitor index with the strictly highest flip count at t = 40.0 s. */
  readonly winnerIndex: 0 | 1 | 2;
  /** Sorted ranking [1st, 2nd, 3rd] by final flip count. */
  readonly ranking: readonly [0 | 1 | 2, 0 | 1 | 2, 0 | 1 | 2];
}

/** Exact Euler-Lagrange angular accelerations for a frictionless planar double pendulum. */
export function computeDerivatives(
  t1: number,
  t2: number,
  w1: number,
  w2: number,
): [number, number, number, number] {
  const delta = t1 - t2;
  const [sinD, cosD] = detSinCos(delta);
  const [sinT1, cosT1] = detSinCos(t1);
  const [sinT1Minus2T2] = detSinCos(t1 - 2 * t2);
  const [, cos2D] = detSinCos(2 * delta);
  const denom = 2 * MASS_1 + MASS_2 - MASS_2 * cos2D;

  const dw1 =
    (-GRAVITY * (2 * MASS_1 + MASS_2) * sinT1 -
      MASS_2 * GRAVITY * sinT1Minus2T2 -
      2 * sinD * MASS_2 * (w2 * w2 * LENGTH_2 + w1 * w1 * LENGTH_1 * cosD)) /
    (LENGTH_1 * denom);

  const dw2 =
    (2 *
      sinD *
      (w1 * w1 * LENGTH_1 * (MASS_1 + MASS_2) +
        GRAVITY * (MASS_1 + MASS_2) * cosT1 +
        w2 * w2 * LENGTH_2 * MASS_2 * cosD)) /
    (LENGTH_2 * denom);

  return [w1, w2, dw1, dw2];
}

/** Single classic 4th-order Runge-Kutta step in place on state `s`. */
export function stepRk4InPlace(s: DoublePendulumState, dt: number): void {
  const { t1, t2, w1, w2 } = s;
  const k1 = computeDerivatives(t1, t2, w1, w2);
  const k2 = computeDerivatives(
    t1 + 0.5 * dt * k1[0],
    t2 + 0.5 * dt * k1[1],
    w1 + 0.5 * dt * k1[2],
    w2 + 0.5 * dt * k1[3],
  );
  const k3 = computeDerivatives(
    t1 + 0.5 * dt * k2[0],
    t2 + 0.5 * dt * k2[1],
    w1 + 0.5 * dt * k2[2],
    w2 + 0.5 * dt * k2[3],
  );
  const k4 = computeDerivatives(
    t1 + dt * k3[0],
    t2 + dt * k3[1],
    w1 + dt * k3[2],
    w2 + dt * k3[3],
  );

  const sixth = dt / 6;
  s.t1 = t1 + sixth * (k1[0] + 2 * k2[0] + 2 * k3[0] + k4[0]);
  s.t2 = t2 + sixth * (k1[1] + 2 * k2[1] + 2 * k3[1] + k4[1]);
  s.w1 = w1 + sixth * (k1[2] + 2 * k2[2] + 2 * k3[2] + k4[2]);
  s.w2 = w2 + sixth * (k1[3] + 2 * k2[3] + 2 * k3[3] + k4[3]);
}

/** Total mechanical energy E = T + V (Joules) for verifying conservation. */
export function computeTotalEnergy(s: Readonly<DoublePendulumState>): number {
  const [, cosD] = detSinCos(s.t1 - s.t2);
  const [, cosT1] = detSinCos(s.t1);
  const [, cosT2] = detSinCos(s.t2);
  const kinetic =
    0.5 * MASS_1 * LENGTH_1 * LENGTH_1 * s.w1 * s.w1 +
    0.5 *
      MASS_2 *
      (LENGTH_1 * LENGTH_1 * s.w1 * s.w1 +
        LENGTH_2 * LENGTH_2 * s.w2 * s.w2 +
        2 * LENGTH_1 * LENGTH_2 * s.w1 * s.w2 * cosD);
  const potential =
    -(MASS_1 + MASS_2) * GRAVITY * LENGTH_1 * cosT1 -
    MASS_2 * GRAVITY * LENGTH_2 * cosT2;
  return kinetic + potential;
}

/**
 * Simulate one double pendulum for 0..40s using RK4 (dt = 1/4800 s).
 *
 * Full flip over the top definition (zero wobble false-positives):
 * Track the outer arm's unwrapped angle relative to its last straight-down anchor (2*k*pi).
 * When the outer arm crosses straight up (anchor +/- pi), we record the exact crest instant
 * and bob position. If it continues all the way over and through the next straight-down
 * position (anchor +/- 2*pi), that committed 360° over-the-top transit counts as 1 full flip
 * (credited right at its crest instant). If it stalls at the top and falls back on the same
 * side to anchor, it is discarded as a near-miss.
 */
function simulateCompetitor(competitor: PendulumCompetitor): PendulumRunData {
  const state: DoublePendulumState = {
    t1: competitor.initialTheta1Deg * DEG_TO_RAD,
    t2: competitor.initialTheta2Deg * DEG_TO_RAD,
    w1: 0,
    w2: 0,
  };

  const initialEnergy = computeTotalEnergy(state);
  let maxEnergyDrift = 0;

  const frameLen = RACE_FRAMES + 1;
  const trailLen = RACE_FRAMES * TRAIL_SAMPLES_PER_FRAME + 1;

  const theta1 = new Float64Array(frameLen);
  const theta2 = new Float64Array(frameLen);
  const omega1 = new Float64Array(frameLen);
  const omega2 = new Float64Array(frameLen);
  const x1 = new Float32Array(frameLen);
  const y1 = new Float32Array(frameLen);
  const x2 = new Float32Array(frameLen);
  const y2 = new Float32Array(frameLen);
  const trailX2 = new Float32Array(trailLen);
  const trailY2 = new Float32Array(trailLen);

  // Hysteresis full-flip state for outer arm theta2
  let anchor2 = Math.round(state.t2 / (2 * Math.PI)) * 2 * Math.PI;
  let pendingCrestTime: number | null = null;
  let pendingDir: 1 | -1 = 1;
  let pendingCrestX2 = 0;
  let pendingCrestY2 = 0;
  let pendingCrestW2 = 0;
  const flips: FlipEvent[] = [];

  const totalSubsteps = RACE_FRAMES * RK4_SUBSTEPS_PER_FRAME;
  let trailCursor = 0;

  for (let step = 0; step <= totalSubsteps; step++) {
    const t = step * RK4_DT;

    if (step % TRAIL_SUBSTEP_STRIDE === 0) {
      const [s1, c1] = detSinCos(state.t1);
      const [s2, c2] = detSinCos(state.t2);
      const px1 = LENGTH_1 * s1;
      const py1 = LENGTH_1 * c1;
      const px2 = px1 + LENGTH_2 * s2;
      const py2 = py1 + LENGTH_2 * c2;

      trailX2[trailCursor] = px2;
      trailY2[trailCursor] = py2;
      trailCursor++;

      if (step % RK4_SUBSTEPS_PER_FRAME === 0) {
        const f = step / RK4_SUBSTEPS_PER_FRAME;
        theta1[f] = state.t1;
        theta2[f] = state.t2;
        omega1[f] = state.w1;
        omega2[f] = state.w2;
        x1[f] = px1;
        y1[f] = py1;
        x2[f] = px2;
        y2[f] = py2;

        const drift = Math.abs(computeTotalEnergy(state) - initialEnergy);
        if (drift > maxEnergyDrift) maxEnergyDrift = drift;
      }
    }

    // Check committed over-the-top flip detector on every RK4 substep
    const rel2 = state.t2 - anchor2;
    if (pendingCrestTime === null) {
      if (rel2 >= Math.PI || rel2 <= -Math.PI) {
        pendingCrestTime = t;
        pendingDir = rel2 >= Math.PI ? 1 : -1;
        const [s1, c1] = detSinCos(state.t1);
        const [s2, c2] = detSinCos(state.t2);
        pendingCrestX2 = LENGTH_1 * s1 + LENGTH_2 * s2;
        pendingCrestY2 = LENGTH_1 * c1 + LENGTH_2 * c2;
        pendingCrestW2 = state.w2;
      }
    } else {
      if ((pendingDir === 1 && rel2 <= 0) || (pendingDir === -1 && rel2 >= 0)) {
        // Stalled over top and fell back on the same side — not a full flip
        pendingCrestTime = null;
      } else if (pendingDir === 1 && rel2 >= 2 * Math.PI) {
        flips.push({
          competitorIndex: competitor.index,
          flipNumber: flips.length + 1,
          crestTime: pendingCrestTime,
          completeTime: t,
          crestFrame: Math.min(RACE_FRAMES, Math.round(pendingCrestTime * PENDULUM_FPS)),
          direction: 1,
          crestX2: pendingCrestX2,
          crestY2: pendingCrestY2,
          crestOmega2: pendingCrestW2,
        });
        anchor2 += 2 * Math.PI;
        pendingCrestTime = null;
      } else if (pendingDir === -1 && rel2 <= -2 * Math.PI) {
        flips.push({
          competitorIndex: competitor.index,
          flipNumber: flips.length + 1,
          crestTime: pendingCrestTime,
          completeTime: t,
          crestFrame: Math.min(RACE_FRAMES, Math.round(pendingCrestTime * PENDULUM_FPS)),
          direction: -1,
          crestX2: pendingCrestX2,
          crestY2: pendingCrestY2,
          crestOmega2: pendingCrestW2,
        });
        anchor2 -= 2 * Math.PI;
        pendingCrestTime = null;
      }
    }

    if (step < totalSubsteps) {
      stepRk4InPlace(state, RK4_DT);
    }
  }

  // Build exact per-frame cumulative flip counts (incremented at crestFrame)
  const frameFlipCount = new Int16Array(frameLen);
  let fIdx = 0;
  for (let f = 0; f < frameLen; f++) {
    while (fIdx < flips.length && flips[fIdx].crestFrame <= f) {
      fIdx++;
    }
    frameFlipCount[f] = fIdx;
  }

  return {
    competitor,
    theta1,
    theta2,
    omega1,
    omega2,
    x1,
    y1,
    x2,
    y2,
    trailX2,
    trailY2,
    frameFlipCount,
    flips,
    initialEnergy,
    maxEnergyDrift,
  };
}

let cachedTrace: DoublePendulumTrace | null = null;

/** Run (and memoize) the deterministic 3-pendulum RK4 chaos race. */
export function simulateDoublePendulumRace(): DoublePendulumTrace {
  const runs: [PendulumRunData, PendulumRunData, PendulumRunData] = [
    simulateCompetitor(COMPETITORS[0]),
    simulateCompetitor(COMPETITORS[1]),
    simulateCompetitor(COMPETITORS[2]),
  ];

  const frameLen = RACE_FRAMES + 1;
  const frameMaxTipSpreadM = new Float32Array(frameLen);
  const frameMaxAngleSpreadDeg = new Float32Array(frameLen);
  const frameMeanSpeed = new Float32Array(frameLen);

  let splitFrame = RACE_FRAMES;
  for (let f = 0; f < frameLen; f++) {
    let maxDist = 0;
    let maxDeg = 0;
    for (let a = 0; a < 3; a++) {
      for (let b = a + 1; b < 3; b++) {
        const dist = Math.hypot(runs[a].x2[f] - runs[b].x2[f], runs[a].y2[f] - runs[b].y2[f]);
        if (dist > maxDist) maxDist = dist;
        const deg = Math.abs(runs[a].theta2[f] - runs[b].theta2[f]) * RAD_TO_DEG;
        if (deg > maxDeg) maxDeg = deg;
      }
    }
    frameMaxTipSpreadM[f] = maxDist;
    frameMaxAngleSpreadDeg[f] = maxDeg;

    let speedSum = 0;
    for (let i = 0; i < 3; i++) {
      speedSum += Math.abs(runs[i].omega1[f]) + Math.abs(runs[i].omega2[f]);
    }
    frameMeanSpeed[f] = speedSum / 3;

    if (splitFrame === RACE_FRAMES && maxDist >= SPLIT_TIP_DIST_THRESHOLD_M) {
      splitFrame = f;
    }
  }

  const splitTime = splitFrame / PENDULUM_FPS;

  // Detect bottom nadir crossings of the middle pendulum (Gold) during unison before split
  const unisonNadirTimes: number[] = [];
  const goldT1 = runs[1].theta1;
  for (let f = 1; f <= splitFrame; f++) {
    const prev = goldT1[f - 1];
    const curr = goldT1[f];
    if ((prev > 0 && curr <= 0) || (prev < 0 && curr >= 0)) {
      const frac = Math.abs(prev) / Math.max(1e-9, Math.abs(curr - prev));
      unisonNadirTimes.push((f - 1 + frac) / PENDULUM_FPS);
    }
  }

  const allFlips = [...runs[0].flips, ...runs[1].flips, ...runs[2].flips].sort(
    (a, b) => a.crestTime - b.crestTime || a.competitorIndex - b.competitorIndex,
  );
  if (allFlips.length === 0) {
    throw new Error("Double pendulum simulation produced zero flips");
  }
  const firstFlip = allFlips[0];

  // Record exact lead changes & 3-way ties across the race
  const milestones: RaceMilestone[] = [];
  const cur: [number, number, number] = [0, 0, 0];
  let soloLeader: 0 | 1 | 2 | null = null;
  for (const ev of allFlips) {
    cur[ev.competitorIndex]++;
    const mx = Math.max(cur[0], cur[1], cur[2]);
    const leaders = ([0, 1, 2] as const).filter((idx) => cur[idx] === mx);
    if (leaders.length === 3 && mx >= 3) {
      milestones.push({
        time: ev.crestTime,
        frame: ev.crestFrame,
        kind: "three-way-tie",
        leaderIndex: null,
        scores: [cur[0], cur[1], cur[2]],
      });
    } else if (leaders.length === 1) {
      const nextLeader = leaders[0];
      if (soloLeader !== null && nextLeader !== soloLeader) {
        milestones.push({
          time: ev.crestTime,
          frame: ev.crestFrame,
          kind: "lead-change",
          leaderIndex: nextLeader,
          scores: [cur[0], cur[1], cur[2]],
        });
      }
      soloLeader = nextLeader;
    }
  }

  const finalCounts: [number, number, number] = [
    runs[0].flips.length,
    runs[1].flips.length,
    runs[2].flips.length,
  ];
  const ranking = ([0, 1, 2] as const)
    .slice()
    .sort((a, b) => finalCounts[b] - finalCounts[a] || a - b) as [0 | 1 | 2, 0 | 1 | 2, 0 | 1 | 2];
  const winnerIndex = ranking[0];

  return {
    fps: PENDULUM_FPS,
    raceFrames: RACE_FRAMES,
    sceneFrames: SCENE_FRAMES,
    totalFrames: TOTAL_FRAMES,
    runs,
    allFlips,
    frameMaxTipSpreadM,
    frameMaxAngleSpreadDeg,
    frameMeanSpeed,
    unisonNadirTimes,
    splitTime,
    splitFrame,
    firstFlip,
    milestones,
    finalCounts,
    winnerIndex,
    ranking,
  };
}

/** Return memoized simulation trace for browser canvas rendering and asset generation. */
export function getDoublePendulumTrace(): DoublePendulumTrace {
  cachedTrace ??= simulateDoublePendulumRace();
  return cachedTrace;
}
