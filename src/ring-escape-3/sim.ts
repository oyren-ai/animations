/**
 * Ring escape, version 3: the same physics as version 2 (src/ring-escape-2/sim.ts), with the field's
 * numbers in a parameter object so the scene length and the moment the gaps line up can follow the
 * supplied track, and every bounce records how close it came to the gap.
 *
 * - N_RINGS thin concentric rings, each with ONE gap of angular width `gap`. The innermost unbroken ring k
 *   sits at radius r0, the others every `spacing` px; when a ring breaks the field closes in one step
 *   (the collapse counter c chases k at rate `collapse`).
 * - Gap speeds: even rings turn at omega0 + delta, odd rings at omega0 - delta, plus a small smooth curl.
 *   The even gaps form one dark wedge and the odd gaps another; only while the two wedges overlap is there
 *   a channel through many rings at once. The starting angles put a full overlap at `alignT` (scene s).
 * - A ball of radius ballR moves at constant speed, no gravity, and bounces off the inside of every ring
 *   it touches (off the arc, and off the two ends of a gap), reflected in the frame of the moving wall.
 *   A ring breaks when the centre of the ball crosses it, which is only possible through its gap.
 * - Fixed step (`substeps` per frame), seeded with mulberry32: bit-for-bit deterministic. With
 *   V2_FIELD the trace is identical to version 2's simulateRings (checked in the tests).
 *
 * Whether the ball reaches the channel, how many rings it gets through, when the run ends, how close each
 * bounce comes to a gap: all of it is the simulation. The seed is chosen by search, never scripted.
 */
import { mulberry32 } from "../shared/prng.ts";
import { wrapAngle } from "../ring-escape-2/sim.ts";

export { formatInt, wrapAngle } from "../ring-escape-2/sim.ts";

export type FieldParams = {
  nRings: number;
  /** px */
  r0: number;
  spacing: number;
  ballR: number;
  /** rad */
  gap: number;
  /** px/s */
  ballSpeed: number;
  /** 1/s */
  collapse: number;
  substeps: number;
  fps: number;
  /** rad/s */
  omega0: number;
  delta: number;
  curl: number;
  curlJ: number;
  /** scene s: the two gap wedges overlap fully here */
  alignT: number;
  /** rad: per-ring jitter of the starting angles */
  jitter: number;
  /** px: the ball starts within this radius of the centre */
  startRadius: number;
};

/** Version 2's field (src/ring-escape-2/sim.ts), for the equivalence test. */
export const V2_FIELD: FieldParams = {
  nRings: 3000,
  r0: 262,
  spacing: 7,
  ballR: 6,
  gap: 1.0,
  ballSpeed: 640,
  collapse: 9,
  substeps: 64,
  fps: 30,
  omega0: 0.42,
  delta: 0.19,
  curl: 0.25,
  curlJ: 400,
  alignT: 28.4,
  jitter: 0.025,
  startRadius: 150,
};

export type BounceKind = "wall" | "edge";
/**
 * A bounce. `missPx`: for a hit on the innermost ring, how far (px along the ring) the contact was from the
 * nearest end of its gap (0 for a hit on the end itself); Infinity for a hit on an outer ring.
 */
export type Bounce = { t: number; ring: number; kind: BounceKind; nearMiss: boolean; missPx: number; x: number; y: number };
export type Escape = { t: number; ring: number; angle: number; r: number };

export type RingTrace = {
  seed: number;
  params: FieldParams;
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

export function omegaOf(p: FieldParams, j: number): number {
  return p.omega0 + (j % 2 === 0 ? p.delta : -p.delta) + p.curl * Math.tanh(j / p.curlJ);
}

export const ringRadius = (p: Pick<FieldParams, "r0" | "spacing">, j: number, c: number): number => p.r0 + p.spacing * (j - c);

export function gapAngleOf(trace: Pick<RingTrace, "phi" | "omega">, j: number, t: number): number {
  return trace.phi[j] + trace.omega[j] * t;
}

export function fieldLayout(p: FieldParams, seed: number): { phi: Float64Array; omega: Float64Array; rand: () => number } {
  const rand = mulberry32(seed * 7919 + 101);
  const psi = rand() * Math.PI * 2;
  const phi = new Float64Array(p.nRings);
  const omega = new Float64Array(p.nRings);
  for (let j = 0; j < p.nRings; j++) {
    omega[j] = omegaOf(p, j);
    phi[j] = psi - (omega[j] - p.omega0) * p.alignT + p.jitter * (2 * rand() - 1);
  }
  return { phi, omega, rand };
}

/** A wall hit this close (px along the ring) to the crack counts as a near miss (version 2's rule). */
export const nearMissPxOf = (p: FieldParams): number => 3 * p.ballR;

/**
 * Simulates `frames` frames. `stopIf` (optional) is asked once per frame and ends the simulation early when
 * it returns true: the seed search uses it to drop a seed as soon as it has broken a rule.
 */
export function simulateField(
  p: FieldParams,
  seed: number,
  frames: number,
  keepFrames = true,
  stopIf?: (frame: number, escapes: readonly Escape[]) => boolean,
): RingTrace {
  const { phi, omega, rand } = fieldLayout(p, seed);
  const r0 = p.startRadius * Math.sqrt(rand());
  const a0 = rand() * Math.PI * 2;
  const d0 = rand() * Math.PI * 2;
  let x = r0 * Math.cos(a0);
  let y = r0 * Math.sin(a0);
  let vx = p.ballSpeed * Math.cos(d0);
  let vy = p.ballSpeed * Math.sin(d0);

  const nf = keepFrames ? frames + 1 : 1;
  const bx = new Float64Array(nf);
  const by = new Float64Array(nf);
  const inner = new Int32Array(nf);
  const coll = new Float64Array(nf);
  const bounces: Bounce[] = [];
  const escapes: Escape[] = [];
  const dt = 1 / (p.fps * p.substeps);
  const decay = Math.exp(-p.collapse * dt);
  const half = p.gap / 2;
  const nearPx = nearMissPxOf(p);
  const N = p.nRings;
  const BR = p.ballR;
  let k = 0;
  let c = 0;

  for (let f = 0; f <= frames; f++) {
    if (keepFrames) {
      bx[f] = x;
      by[f] = y;
      inner[f] = k;
      coll[f] = c;
    }
    if (f === frames) break;
    if (stopIf && stopIf(f, escapes)) break;
    for (let s = 0; s < p.substeps; s++) {
      const t = (f * p.substeps + s + 1) * dt;
      const cPrev = c;
      c = k - (k - c) * decay;
      const u = (-p.spacing * (c - cPrev)) / dt; // radial speed of every ring (negative = inward)
      x += vx * dt;
      y += vy * dt;
      let r = Math.hypot(x, y);
      while (k < N && r > p.r0 + p.spacing * (k - c)) {
        escapes.push({ t, ring: k, angle: Math.atan2(y, x), r: p.r0 + p.spacing * (k - c) });
        k++;
      }
      for (let j = k; j < N; j++) {
        const R = p.r0 + p.spacing * (j - c);
        if (R >= r + BR) break;
        const theta = phi[j] + omega[j] * t;
        const a = Math.atan2(y, x);
        const da = wrapAngle(a - theta);
        if (Math.abs(da) > half) {
          const dist = R - r;
          if (dist < BR) {
            const nx = x / r;
            const ny = y / r;
            const vn = vx * nx + vy * ny;
            const rel = vn - u;
            if (rel > 0) {
              vx -= 2 * rel * nx;
              vy -= 2 * rel * ny;
              if (vn > 0) {
                const dk = Math.abs(wrapAngle(a - (phi[k] + omega[k] * t))) - half;
                const Rk = p.r0 + p.spacing * (k - c);
                const nearMiss = j > k || dk * Rk <= nearPx;
                bounces.push({ t, ring: j, kind: "wall", nearMiss, missPx: j === k ? dk * Rk : Infinity, x, y });
              }
            }
            const sc = (R - BR) / r;
            x *= sc;
            y *= sc;
            r = R - BR;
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
          if (dd < BR && dd > 1e-9) {
            const nx = dx / dd;
            const ny = dy / dd;
            const wx = -omega[j] * ey + u * ce;
            const wy = omega[j] * ex + u * se;
            const rel = (vx - wx) * nx + (vy - wy) * ny;
            if (rel < 0) {
              const vnBefore = vx * nx + vy * ny;
              vx -= 2 * rel * nx;
              vy -= 2 * rel * ny;
              if (vnBefore < 0) bounces.push({ t, ring: j, kind: "edge", nearMiss: true, missPx: j === k ? 0 : Infinity, x, y });
            }
            x = ex + nx * BR;
            y = ey + ny * BR;
            r = Math.hypot(x, y);
          }
        }
      }
      const sp = Math.hypot(vx, vy);
      vx *= p.ballSpeed / sp;
      vy *= p.ballSpeed / sp;
    }
  }
  return { seed, params: p, phi, omega, bx, by, inner, coll, bounces, escapes };
}

/** Rings left at time t (seconds), straight from the escape log. */
export function ringsLeft(trace: Pick<RingTrace, "escapes" | "params">, t: number): number {
  let lo = 0;
  let hi = trace.escapes.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (trace.escapes[mid].t <= t) lo = mid + 1;
    else hi = mid;
  }
  return trace.params.nRings - lo;
}

/**
 * The run is chaotic, so a last-bit difference in Math.* between Node and the render browser would grow into
 * a different run. The trace is simulated ONCE in Node, saved as JSON, and the browser only reads it: picture,
 * sound and every number on screen come from the same run. (JSON has no Infinity: it is stored as -1.)
 */
export function traceToJson(tr: RingTrace): string {
  return JSON.stringify({
    seed: tr.seed,
    params: tr.params,
    phi: Array.from(tr.phi),
    omega: Array.from(tr.omega),
    bx: Array.from(tr.bx),
    by: Array.from(tr.by),
    inner: Array.from(tr.inner),
    coll: Array.from(tr.coll),
    bounces: tr.bounces.map((b) => ({ ...b, missPx: Number.isFinite(b.missPx) ? b.missPx : -1 })),
    escapes: tr.escapes,
  });
}

export function traceFromJson(text: string): RingTrace {
  const o = JSON.parse(text) as Omit<RingTrace, "phi" | "omega" | "bx" | "by" | "inner" | "coll"> & Record<"phi" | "omega" | "bx" | "by" | "inner" | "coll", number[]>;
  return {
    seed: o.seed,
    params: o.params,
    phi: Float64Array.from(o.phi),
    omega: Float64Array.from(o.omega),
    bx: Float64Array.from(o.bx),
    by: Float64Array.from(o.by),
    inner: Int32Array.from(o.inner),
    coll: Float64Array.from(o.coll),
    bounces: o.bounces.map((b) => ({ ...b, missPx: b.missPx < 0 ? Infinity : b.missPx })),
    escapes: o.escapes,
  };
}

export type Run = { start: number; end: number; count: number; firstRing: number };

/** Groups escapes that follow each other within `gapSec` into runs. */
export function runsOf(escapes: readonly Escape[], gapSec: number): Run[] {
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
