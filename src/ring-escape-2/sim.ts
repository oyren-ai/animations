/**
 * Ring escape (second version), simulated for real, in screen pixels.
 *
 * - 3,000 thin concentric rings. Ring j has ONE gap of angular width GAP. The innermost unbroken ring k
 *   sits at radius R0 and the others follow every SPACING px: radius(j) = R0 + SPACING * (j - c), where
 *   c chases k (c' = COLLAPSE * (k - c)). So when a ring breaks, the whole field shrinks one step inward
 *   and the next ring closes in on the ball.
 * - Gap speeds: even rings turn at OMEGA0 + DELTA, odd rings at OMEGA0 - DELTA, plus a very small smooth
 *   term that curls the field into a gentle spiral. The even gaps form one dark wedge, the odd gaps
 *   another; the two wedges sweep past each other every PI / DELTA seconds, and only while they overlap
 *   is there a channel through many rings at once. The starting angles put an overlap at ALIGN_T (and,
 *   PI / DELTA earlier, a first one). Whether the ball is in the channel at that moment, and how many
 *   rings it gets through, is the simulation: never scripted.
 * - A ball of radius BALL_R moves at constant speed BALL_SPEED, no gravity. It bounces off the inside of
 *   every ring it touches: off the arc (radial normal) and off the two ends of a gap (normal from the end
 *   point), each reflected in the frame of the moving wall, then its speed is set back to BALL_SPEED.
 *   A ring breaks when the centre of the ball crosses it (only possible through its gap).
 * - Fixed step (64 sub-steps per 30 fps frame), seeded with mulberry32: bit-for-bit deterministic.
 *
 * Every number on screen (rings left, run sizes) is read from this trace.
 */
import { mulberry32 } from "../shared/prng.ts";

export const RING_FPS = 30;
export const SCENE_SECONDS = 40;
export const SCENE_FRAMES = SCENE_SECONDS * RING_FPS; // 1200
export const END_CARD_SECONDS = 3;
export const END_CARD_FRAMES = END_CARD_SECONDS * RING_FPS; // 90
export const TOTAL_FRAMES = SCENE_FRAMES + END_CARD_FRAMES; // 1290 = 43 s

export const N_RINGS = 3000;
/** Screen pixels. */
export const R0 = 262;
export const SPACING = 7;
export const BALL_R = 6;
export const GAP = 1.0; // rad
export const BALL_SPEED = 640; // px per second
export const COLLAPSE = 9; // 1/s, how fast the field closes in after a ring breaks
export const SUBSTEPS = 64;

/** Gap speeds. */
export const OMEGA0 = 0.42; // rad/s, mean turn of every gap
export const DELTA = 0.19; // rad/s, even rings +DELTA, odd rings -DELTA
export const CURL = 0.25; // rad/s, smooth extra term CURL * tanh(j / CURL_J)
export const CURL_J = 400;
/** The two gap wedges overlap fully at this scene time (s); the previous overlap is PI / DELTA earlier. */
export const ALIGN_T = 28.4;

/** A wall hit this close (px along the ring) to the crack counts as a near miss. */
export const NEAR_MISS_PX = 3 * BALL_R;

/** The seed picked by scripts/ring-escape-2-search.ts (see REPORT). */
export const RING_SEED = 32783;

export type BounceKind = "wall" | "edge";
export type Bounce = { t: number; ring: number; kind: BounceKind; nearMiss: boolean; x: number; y: number };
export type Escape = { t: number; ring: number; angle: number; r: number };

export type RingTrace = {
  seed: number;
  phi: Float64Array;
  omega: Float64Array;
  /** per frame (state at t = f / fps): ball position (px from the field centre), innermost ring, collapse */
  bx: Float64Array;
  by: Float64Array;
  inner: Int32Array;
  coll: Float64Array;
  bounces: Bounce[];
  escapes: Escape[];
};

export function wrapAngle(a: number): number {
  const tau = Math.PI * 2;
  let v = a % tau;
  if (v <= -Math.PI) v += tau;
  else if (v > Math.PI) v -= tau;
  return v;
}

export function omegaOf(j: number): number {
  return OMEGA0 + (j % 2 === 0 ? DELTA : -DELTA) + CURL * Math.tanh(j / CURL_J);
}

/** Radius (px) of ring j when the field's collapse counter is c. */
export const ringRadiusAt = (j: number, c: number): number => R0 + SPACING * (j - c);

export function gapAngle(trace: Pick<RingTrace, "phi" | "omega">, j: number, t: number): number {
  return trace.phi[j] + trace.omega[j] * t;
}

export function ringLayout(seed: number): { phi: Float64Array; omega: Float64Array; rand: () => number } {
  const rand = mulberry32(seed * 7919 + 101);
  const psi = rand() * Math.PI * 2;
  const phi = new Float64Array(N_RINGS);
  const omega = new Float64Array(N_RINGS);
  for (let j = 0; j < N_RINGS; j++) {
    omega[j] = omegaOf(j);
    // all gaps meet (up to a small per-ring jitter) at ALIGN_T
    phi[j] = psi - (omega[j] - OMEGA0) * ALIGN_T + 0.025 * (2 * rand() - 1);
  }
  return { phi, omega, rand };
}

export function simulateRings(seed: number = RING_SEED, frames: number = SCENE_FRAMES): RingTrace {
  const { phi, omega, rand } = ringLayout(seed);
  const r0 = 150 * Math.sqrt(rand());
  const a0 = rand() * Math.PI * 2;
  const d0 = rand() * Math.PI * 2;
  let x = r0 * Math.cos(a0);
  let y = r0 * Math.sin(a0);
  let vx = BALL_SPEED * Math.cos(d0);
  let vy = BALL_SPEED * Math.sin(d0);

  const bx = new Float64Array(frames + 1);
  const by = new Float64Array(frames + 1);
  const inner = new Int32Array(frames + 1);
  const coll = new Float64Array(frames + 1);
  const bounces: Bounce[] = [];
  const escapes: Escape[] = [];
  const dt = 1 / (RING_FPS * SUBSTEPS);
  const decay = Math.exp(-COLLAPSE * dt);
  const half = GAP / 2;
  let k = 0;
  let c = 0;

  for (let f = 0; f <= frames; f++) {
    bx[f] = x;
    by[f] = y;
    inner[f] = k;
    coll[f] = c;
    if (f === frames) break;
    for (let s = 0; s < SUBSTEPS; s++) {
      const t = (f * SUBSTEPS + s + 1) * dt;
      const cPrev = c;
      c = k - (k - c) * decay;
      const u = (-SPACING * (c - cPrev)) / dt; // radial speed of every ring (negative = inward)
      x += vx * dt;
      y += vy * dt;
      let r = Math.hypot(x, y);
      while (k < N_RINGS && r > ringRadiusAt(k, c)) {
        escapes.push({ t, ring: k, angle: Math.atan2(y, x), r: ringRadiusAt(k, c) });
        k++;
      }
      for (let j = k; j < N_RINGS; j++) {
        const R = ringRadiusAt(j, c);
        if (R >= r + BALL_R) break;
        const theta = phi[j] + omega[j] * t;
        const a = Math.atan2(y, x);
        const da = wrapAngle(a - theta);
        if (Math.abs(da) > half) {
          const dist = R - r;
          if (dist < BALL_R) {
            const nx = x / r;
            const ny = y / r;
            const vn = vx * nx + vy * ny;
            const rel = vn - u;
            if (rel > 0) {
              vx -= 2 * rel * nx;
              vy -= 2 * rel * ny;
              if (vn > 0) {
                const dk = Math.abs(wrapAngle(a - (phi[k] + omega[k] * t))) - half;
                const nearMiss = j > k || dk * ringRadiusAt(k, c) <= NEAR_MISS_PX;
                bounces.push({ t, ring: j, kind: "wall", nearMiss, x, y });
              }
            }
            const sc = (R - BALL_R) / r;
            x *= sc;
            y *= sc;
            r = R - BALL_R;
          }
        } else {
          const e = theta + (da >= 0 ? half : -half);
          const ce = Math.cos(e);
          const se = Math.sin(e);
          const ex = R * ce;
          const ey = R * se;
          const dx = x - ex;
          const dy = y - ey;
          const dd = Math.hypot(dx, dy);
          if (dd < BALL_R && dd > 1e-9) {
            const nx = dx / dd;
            const ny = dy / dd;
            const wx = -omega[j] * ey + u * ce;
            const wy = omega[j] * ex + u * se;
            const rel = (vx - wx) * nx + (vy - wy) * ny;
            if (rel < 0) {
              const vnBefore = vx * nx + vy * ny;
              vx -= 2 * rel * nx;
              vy -= 2 * rel * ny;
              if (vnBefore < 0) bounces.push({ t, ring: j, kind: "edge", nearMiss: true, x, y });
            }
            x = ex + nx * BALL_R;
            y = ey + ny * BALL_R;
            r = Math.hypot(x, y);
          }
        }
      }
      const sp = Math.hypot(vx, vy);
      vx *= BALL_SPEED / sp;
      vy *= BALL_SPEED / sp;
    }
  }
  return { seed, phi, omega, bx, by, inner, coll, bounces, escapes };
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
export function escapeRuns(escapes: readonly Escape[], gapSec = 0.3): Run[] {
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
 * into a different run. The trace is simulated ONCE in Node (scripts/generate-assets.ts), saved as JSON,
 * and the browser only reads it: picture, sound and escape times all come from the same run.
 */
export const TRACE_FILE = "ring-escape-2-trace.json";

export function traceToJson(tr: RingTrace): string {
  return JSON.stringify({
    seed: tr.seed,
    phi: Array.from(tr.phi),
    omega: Array.from(tr.omega),
    bx: Array.from(tr.bx),
    by: Array.from(tr.by),
    inner: Array.from(tr.inner),
    coll: Array.from(tr.coll),
    bounces: tr.bounces,
    escapes: tr.escapes,
  });
}

export function traceFromJson(text: string): RingTrace {
  const o = JSON.parse(text) as {
    seed: number;
    phi: number[];
    omega: number[];
    bx: number[];
    by: number[];
    inner: number[];
    coll: number[];
    bounces: Bounce[];
    escapes: Escape[];
  };
  return {
    seed: o.seed,
    phi: Float64Array.from(o.phi),
    omega: Float64Array.from(o.omega),
    bx: Float64Array.from(o.bx),
    by: Float64Array.from(o.by),
    inner: Int32Array.from(o.inner),
    coll: Float64Array.from(o.coll),
    bounces: o.bounces,
    escapes: o.escapes,
  };
}
