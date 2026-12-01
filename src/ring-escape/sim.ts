/**
 * Ring escape, simulated for real.
 *
 * - 3,000 thin concentric rings, ring j (0-based) has radius R1 + j * SPACING and ONE gap of angular
 *   width GAP. The gap of ring j turns at its own constant angular speed omega_j, a smooth function
 *   of j (the inner rings turn at slightly different speeds, so neighbouring gaps drift into line
 *   now and then, like a pendulum wave).
 * - A small ball of radius BALL_R moves with constant speed and no gravity. It bounces elastically off
 *   the inside of every ring it touches: off the arc (frictionless, radial normal) and off the two
 *   ends of a gap (normal from the end point, reflected in the frame of the moving end point).
 * - The ball is thicker than the ring spacing, so to get through ring k it must also fit through the
 *   gaps of the next few rings at the same moment. A ring breaks when the centre of the ball crosses it.
 * - Fixed-step integration (96 sub-steps per 30 fps frame), seeded with mulberry32, so every run is
 *   bit-for-bit deterministic. The seed was chosen by `scripts/ring-escape-search.ts`, never by hand.
 *
 * Every number on screen (rings left, escape times) is read from this trace.
 */
import { mulberry32 } from "../shared/prng.ts";

export const RING_FPS = 30;
export const SCENE_SECONDS = 37;
export const SCENE_FRAMES = SCENE_SECONDS * RING_FPS; // 1110
export const END_CARD_SECONDS = 3;
export const END_CARD_FRAMES = END_CARD_SECONDS * RING_FPS; // 90
export const TOTAL_FRAMES = SCENE_FRAMES + END_CARD_FRAMES; // 1200 = 40 s

export const N_RINGS = 3000;
/** World units. The camera maps them to pixels (2 px per unit at the start). */
export const R1 = 110;
export const SPACING = 1;
export const BALL_R = 3;
export const GAP = 0.45; // rad, about 26 degrees
export const BALL_SPEED = 850; // world units per second
export const SUBSTEPS = 96;
/** A wall hit this close (world units along the ring) to the crack counts as a near miss. */
export const NEAR_MISS_UNITS = 3 * BALL_R;

/** Rotation law: omega_j = OMEGA0 + OMEGA_A * tanh(j / OMEGA_J). */
export const OMEGA0 = 0.4;
export const OMEGA_A = 1.0;
export const OMEGA_J = 500;

/** The seed picked by the search script (see scripts/ring-escape-search.ts and REPORT). */
export const RING_SEED = 19447;

export type BounceKind = "wall" | "edge";
export type Bounce = {
  t: number;
  ring: number;
  kind: BounceKind;
  /** true when the ball was already inside the gap of the innermost ring (a near miss). */
  nearMiss: boolean;
  x: number;
  y: number;
};
export type Escape = { t: number; ring: number; angle: number; x: number; y: number };

export type RingParams = {
  seed: number;
  twist: number;
  jitter: number;
  phase0: number;
};

export type RingTrace = {
  params: RingParams;
  phi: Float64Array;
  omega: Float64Array;
  /** per frame (state at the frame time t = f / fps): ball position, innermost alive ring, speed */
  bx: Float64Array;
  by: Float64Array;
  inner: Int32Array;
  speed: Float64Array;
  bounces: Bounce[];
  escapes: Escape[];
  minSpeed: number;
  maxSpeed: number;
};

export const ringRadius = (j: number): number => R1 + j * SPACING;

export function wrapAngle(a: number): number {
  const tau = Math.PI * 2;
  let v = a % tau;
  if (v <= -Math.PI) v += tau;
  else if (v > Math.PI) v -= tau;
  return v;
}

export function omegaOf(j: number): number {
  return OMEGA0 + OMEGA_A * Math.tanh(j / OMEGA_J);
}

/** Seed -> the random parts of the set-up: spiral twist of the gaps, per-ring jitter, ball start. */
export function paramsForSeed(seed: number): { params: RingParams; rand: () => number } {
  const rand = mulberry32(seed * 7919 + 17);
  // rad between neighbouring gaps at t = 0; the innermost gaps would drift into one line after 8..36 s
  const twist = -(OMEGA_A / OMEGA_J) * (8 + 28 * rand());
  const jitter = 0.004 + 0.01 * rand(); // rad, per-ring random offset amplitude
  const phase0 = rand() * Math.PI * 2;
  return { params: { seed, twist, jitter, phase0 }, rand };
}

export function gapAngle(trace: Pick<RingTrace, "phi" | "omega">, j: number, t: number): number {
  return trace.phi[j] + trace.omega[j] * t;
}

export function simulateRings(seed: number = RING_SEED, frames: number = SCENE_FRAMES): RingTrace {
  const { params, rand } = paramsForSeed(seed);
  const phi = new Float64Array(N_RINGS);
  const omega = new Float64Array(N_RINGS);
  for (let j = 0; j < N_RINGS; j++) {
    phi[j] = params.phase0 + params.twist * j + params.jitter * (2 * rand() - 1);
    omega[j] = omegaOf(j);
  }
  // ball start: somewhere in the middle of the first ring, random direction
  const r0 = 40 * Math.sqrt(rand());
  const a0 = rand() * Math.PI * 2;
  const d0 = rand() * Math.PI * 2;
  let x = r0 * Math.cos(a0);
  let y = r0 * Math.sin(a0);
  let vx = BALL_SPEED * Math.cos(d0);
  let vy = BALL_SPEED * Math.sin(d0);

  const bx = new Float64Array(frames + 1);
  const by = new Float64Array(frames + 1);
  const inner = new Int32Array(frames + 1);
  const speed = new Float64Array(frames + 1);
  const bounces: Bounce[] = [];
  const escapes: Escape[] = [];
  const dt = 1 / (RING_FPS * SUBSTEPS);
  const half = GAP / 2;
  let k = 0;
  let minSpeed = BALL_SPEED;
  let maxSpeed = BALL_SPEED;

  for (let f = 0; f <= frames; f++) {
    bx[f] = x;
    by[f] = y;
    inner[f] = k;
    speed[f] = Math.hypot(vx, vy);
    if (f === frames) break;
    for (let s = 0; s < SUBSTEPS; s++) {
      const t = (f * SUBSTEPS + s + 1) * dt;
      x += vx * dt;
      y += vy * dt;
      let r = Math.hypot(x, y);
      while (k < N_RINGS && r > ringRadius(k)) {
        escapes.push({ t, ring: k, angle: Math.atan2(y, x), x, y });
        k++;
      }
      for (let j = k; j < N_RINGS && ringRadius(j) < r + BALL_R; j++) {
        const R = ringRadius(j);
        const theta = phi[j] + omega[j] * t;
        const a = Math.atan2(y, x);
        const da = wrapAngle(a - theta);
        if (Math.abs(da) > half) {
          const dist = R - r;
          if (dist < BALL_R) {
            const nx = x / r;
            const ny = y / r;
            const vn = vx * nx + vy * ny;
            if (vn > 0) {
              vx -= 2 * vn * nx;
              vy -= 2 * vn * ny;
              // near miss: the ball was already in the crack of the innermost ring (and hit a ring behind
              // it), or it hit the innermost ring within NEAR_MISS_UNITS of the crack
              const nearMiss =
                j > k || Math.abs(wrapAngle(a - (phi[k] + omega[k] * t))) <= half + NEAR_MISS_UNITS / ringRadius(k);
              bounces.push({ t, ring: j, kind: "wall", nearMiss, x, y });
            }
            const sc = (R - BALL_R) / r;
            x *= sc;
            y *= sc;
            r = R - BALL_R;
          }
        } else {
          const e = theta + (da >= 0 ? half : -half);
          const ex = R * Math.cos(e);
          const ey = R * Math.sin(e);
          const dx = x - ex;
          const dy = y - ey;
          const dd = Math.hypot(dx, dy);
          if (dd < BALL_R && dd > 1e-9) {
            const nx = dx / dd;
            const ny = dy / dd;
            const ux = -omega[j] * ey;
            const uy = omega[j] * ex;
            const rel = (vx - ux) * nx + (vy - uy) * ny;
            if (rel < 0) {
              vx -= 2 * rel * nx;
              vy -= 2 * rel * ny;
              bounces.push({ t, ring: j, kind: "edge", nearMiss: true, x, y });
            }
            x = ex + nx * BALL_R;
            y = ey + ny * BALL_R;
            r = Math.hypot(x, y);
          }
        }
      }
      const sp = Math.hypot(vx, vy);
      if (sp < minSpeed) minSpeed = sp;
      if (sp > maxSpeed) maxSpeed = sp;
    }
  }
  return { params, phi, omega, bx, by, inner, speed, bounces, escapes, minSpeed, maxSpeed };
}

/** Rings left at time t (seconds), straight from the escape log. */
export function ringsLeftAt(trace: Pick<RingTrace, "escapes">, t: number): number {
  let lo = 0;
  let hi = trace.escapes.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (trace.escapes[mid].t <= t) lo = mid + 1;
    else hi = mid;
  }
  return N_RINGS - lo;
}

export type Run = { start: number; end: number; count: number; firstRing: number };

/** Groups escapes that follow each other within `gapSec` into runs. */
export function escapeRuns(escapes: readonly Escape[], gapSec = 0.35): Run[] {
  const runs: Run[] = [];
  for (const e of escapes) {
    const last = runs[runs.length - 1];
    if (last && e.t - last.end <= gapSec) {
      last.end = e.t;
      last.count++;
    } else {
      runs.push({ start: e.t, end: e.t, count: 1, firstRing: e.ring });
    }
  }
  return runs;
}

export function formatInt(n: number): string {
  return Math.round(n).toLocaleString("en-US");
}

/**
 * The run is chaotic, so a last-bit difference in Math.* between Node and the render browser would grow
 * into a different run. The trace is therefore simulated ONCE in Node (scripts/generate-assets.ts), saved
 * as JSON next to the audio, and the browser only reads it: picture, sound and escape times all come
 * from the same run. JSON numbers round-trip doubles exactly.
 */
export const TRACE_FILE = "ring-escape-trace.json";

export function traceToJson(tr: RingTrace): string {
  return JSON.stringify({
    params: tr.params,
    phi: Array.from(tr.phi),
    omega: Array.from(tr.omega),
    bx: Array.from(tr.bx),
    by: Array.from(tr.by),
    inner: Array.from(tr.inner),
    speed: Array.from(tr.speed),
    bounces: tr.bounces,
    escapes: tr.escapes,
    minSpeed: tr.minSpeed,
    maxSpeed: tr.maxSpeed,
  });
}

export function traceFromJson(text: string): RingTrace {
  const o = JSON.parse(text) as {
    params: RingParams;
    phi: number[];
    omega: number[];
    bx: number[];
    by: number[];
    inner: number[];
    speed: number[];
    bounces: Bounce[];
    escapes: Escape[];
    minSpeed: number;
    maxSpeed: number;
  };
  return {
    params: o.params,
    phi: Float64Array.from(o.phi),
    omega: Float64Array.from(o.omega),
    bx: Float64Array.from(o.bx),
    by: Float64Array.from(o.by),
    inner: Int32Array.from(o.inner),
    speed: Float64Array.from(o.speed),
    bounces: o.bounces,
    escapes: o.escapes,
    minSpeed: o.minSpeed,
    maxSpeed: o.maxSpeed,
  };
}
