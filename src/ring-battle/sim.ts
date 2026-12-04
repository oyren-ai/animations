/**
 * Ring battle: version 3's field of thin turning rings (src/ring-escape-3/sim.ts) with THREE balls in it.
 *
 * - The field is version 3's, built by the same fieldLayout: N rings, one gap each, even and odd gaps forming
 *   two wedges that line up into a channel only around `alignT`, the field closing in one step whenever a ring
 *   breaks (the collapse counter c chases the innermost unbroken ring k).
 * - The balls start together: the same distance from the centre, evenly spaced around it, all at the same
 *   speed and the same angle to the outward direction (a fair start; the seed turns the whole start and the
 *   field). Each ball moves at constant speed and bounces off the inside of every ring it touches exactly as
 *   the single ball of version 3 does (off the arc, off the two ends of a gap, in the frame of the moving wall).
 * - Balls bounce off each other (equal masses, elastic), so they can knock each other out of a channel.
 * - A ring breaks when the centre of a ball crosses it, which is only possible through its gap. The escape is
 *   credited to THAT ball. After a break every ball is inside the next ring, so all three race for it. If two
 *   balls were past the same ring in the same sub-step (1/1920 s), the one farther out crossed first and gets it.
 * - Fixed step, seeded with mulberry32: bit-for-bit deterministic. With one ball and `collide` off the run is
 *   exactly version 3's simulateField (checked in the tests).
 *
 * Who finds a gap, who gets knocked out of the channel, who wins: all of it is the simulation. The seed is chosen
 * by search (score.ts); nothing is scripted and no event is moved.
 */
import { wrapAngle } from "../ring-escape-2/sim.ts";
import { fieldLayout, type BounceKind, type FieldParams } from "../ring-escape-3/sim.ts";

export type BattleParams = FieldParams & {
  /** number of balls */
  balls: number;
  /** balls bounce off each other */
  collide: boolean;
};

export type BattleEscape = { t: number; ring: number; ball: number; angle: number; r: number };
/**
 * A bounce of ball `ball` off ring `ring`. `missPx`: for a hit on the innermost ring, how far (px along the
 * ring) the contact was from the nearest end of its gap (0 on the end itself); Infinity for an outer ring.
 */
export type BattleBounce = { t: number; ring: number; ball: number; kind: BounceKind; missPx: number; x: number; y: number };
/** Two balls hitting each other: where (the contact point) and how hard (closing speed, px/s). */
export type Clash = { t: number; a: number; b: number; x: number; y: number; speed: number };

export type BattleTrace = {
  seed: number;
  params: BattleParams;
  phi: Float64Array;
  omega: Float64Array;
  /** per ball, per frame (state at t = f / fps): position in px from the field centre */
  bx: Float64Array[];
  by: Float64Array[];
  /** per frame: innermost unbroken ring and the collapse counter */
  inner: Int32Array;
  coll: Float64Array;
  bounces: BattleBounce[];
  escapes: BattleEscape[];
  clashes: Clash[];
};

export type StartState = { x: number[]; y: number[]; vx: number[]; vy: number[] };

/** The start: `n` balls on a circle of radius `p.startRadius`, evenly spaced from angle a0, heading out at angle `tilt` to the radius. */
export function startOf(p: Pick<FieldParams, "startRadius" | "ballSpeed">, n: number, a0: number, tilt: number): StartState {
  const s: StartState = { x: [], y: [], vx: [], vy: [] };
  for (let i = 0; i < n; i++) {
    const a = a0 + (2 * Math.PI * i) / n;
    s.x.push(p.startRadius * Math.cos(a));
    s.y.push(p.startRadius * Math.sin(a));
    s.vx.push(p.ballSpeed * Math.cos(a + tilt));
    s.vy.push(p.ballSpeed * Math.sin(a + tilt));
  }
  return s;
}

/** Version 3's start for one ball (a random point within startRadius, a random heading), from the layout's random stream. */
function singleStart(p: FieldParams, rand: () => number): StartState {
  const r0 = p.startRadius * Math.sqrt(rand());
  const a0 = rand() * Math.PI * 2;
  const d0 = rand() * Math.PI * 2;
  return { x: [r0 * Math.cos(a0)], y: [r0 * Math.sin(a0)], vx: [p.ballSpeed * Math.cos(d0)], vy: [p.ballSpeed * Math.sin(d0)] };
}

/** The battle start drawn from the layout's random stream: the whole start turned by a0, the heading tilted by up to 60 degrees. */
function battleStart(p: BattleParams, rand: () => number): StartState {
  const a0 = rand() * Math.PI * 2;
  const tilt = (rand() * 2 - 1) * (Math.PI / 3);
  return startOf(p, p.balls, a0, tilt);
}

/**
 * Simulates `frames` frames. `stopIf` (optional) is asked once per frame and ends the simulation early when it
 * returns true: the seed search uses it to drop a seed as soon as it has broken a rule. `start` overrides the
 * start (tests).
 */
export function simulateBattle(
  p: BattleParams,
  seed: number,
  frames: number,
  opts: { keepFrames?: boolean; stopIf?: (frame: number, escapes: readonly BattleEscape[]) => boolean; start?: StartState } = {},
): BattleTrace {
  const keepFrames = opts.keepFrames ?? true;
  const { phi, omega, rand } = fieldLayout(p, seed);
  const n = p.balls;
  const st = opts.start ?? (n === 1 ? singleStart(p, rand) : battleStart(p, rand));
  if (st.x.length !== n) throw new Error(`start has ${st.x.length} balls, params say ${n}`);
  const x = Float64Array.from(st.x);
  const y = Float64Array.from(st.y);
  const vx = Float64Array.from(st.vx);
  const vy = Float64Array.from(st.vy);
  const rad = new Float64Array(n);

  const nf = keepFrames ? frames + 1 : 1;
  const bx = Array.from({ length: n }, () => new Float64Array(nf));
  const by = Array.from({ length: n }, () => new Float64Array(nf));
  const inner = new Int32Array(nf);
  const coll = new Float64Array(nf);
  const bounces: BattleBounce[] = [];
  const escapes: BattleEscape[] = [];
  const clashes: Clash[] = [];
  const dt = 1 / (p.fps * p.substeps);
  const decay = Math.exp(-p.collapse * dt);
  const half = p.gap / 2;
  const N = p.nRings;
  const BR = p.ballR;
  const touch = 2 * BR;
  let k = 0;
  let c = 0;

  for (let f = 0; f <= frames; f++) {
    if (keepFrames) {
      for (let i = 0; i < n; i++) {
        bx[i][f] = x[i];
        by[i][f] = y[i];
      }
      inner[f] = k;
      coll[f] = c;
    }
    if (f === frames) break;
    if (opts.stopIf && opts.stopIf(f, escapes)) break;
    for (let s = 0; s < p.substeps; s++) {
      const t = (f * p.substeps + s + 1) * dt;
      const cPrev = c;
      c = k - (k - c) * decay;
      const u = (-p.spacing * (c - cPrev)) / dt; // radial speed of every ring (negative = inward)
      for (let i = 0; i < n; i++) {
        x[i] += vx[i] * dt;
        y[i] += vy[i] * dt;
        rad[i] = Math.hypot(x[i], y[i]);
      }
      // escapes: while some ball is past the innermost ring, the ball farthest out takes it
      while (k < N) {
        const Rk = p.r0 + p.spacing * (k - c);
        let best = -1;
        let bestR = Rk;
        for (let i = 0; i < n; i++) {
          if (rad[i] > bestR) {
            bestR = rad[i];
            best = i;
          }
        }
        if (best < 0) break;
        escapes.push({ t, ring: k, ball: best, angle: Math.atan2(y[best], x[best]), r: Rk });
        k++;
      }
      // every ball against the rings, exactly as version 3's single ball
      for (let i = 0; i < n; i++) {
        let px = x[i];
        let py = y[i];
        let pvx = vx[i];
        let pvy = vy[i];
        let r = rad[i];
        for (let j = k; j < N; j++) {
          const R = p.r0 + p.spacing * (j - c);
          if (R >= r + BR) break;
          const theta = phi[j] + omega[j] * t;
          const a = Math.atan2(py, px);
          const da = wrapAngle(a - theta);
          if (Math.abs(da) > half) {
            const dist = R - r;
            if (dist < BR) {
              const nx = px / r;
              const ny = py / r;
              const vn = pvx * nx + pvy * ny;
              const rel = vn - u;
              if (rel > 0) {
                pvx -= 2 * rel * nx;
                pvy -= 2 * rel * ny;
                if (vn > 0) {
                  const dk = Math.abs(wrapAngle(a - (phi[k] + omega[k] * t))) - half;
                  const Rk = p.r0 + p.spacing * (k - c);
                  bounces.push({ t, ring: j, ball: i, kind: "wall", missPx: j === k ? dk * Rk : Infinity, x: px, y: py });
                }
              }
              const sc = (R - BR) / r;
              px *= sc;
              py *= sc;
              r = R - BR;
            }
          } else {
            const e = theta + (da >= 0 ? half : -half);
            const ce = Math.cos(e);
            const se = Math.sin(e);
            const ex = R * ce;
            const ey = R * se;
            const dx = px - ex;
            const dy = py - ey;
            const dd = Math.hypot(dx, dy);
            if (dd < BR && dd > 1e-9) {
              const nx = dx / dd;
              const ny = dy / dd;
              const wx = -omega[j] * ey + u * ce;
              const wy = omega[j] * ex + u * se;
              const rel = (pvx - wx) * nx + (pvy - wy) * ny;
              if (rel < 0) {
                const vnBefore = pvx * nx + pvy * ny;
                pvx -= 2 * rel * nx;
                pvy -= 2 * rel * ny;
                if (vnBefore < 0) bounces.push({ t, ring: j, ball: i, kind: "edge", missPx: j === k ? 0 : Infinity, x: px, y: py });
              }
              px = ex + nx * BR;
              py = ey + ny * BR;
              r = Math.hypot(px, py);
            }
          }
        }
        x[i] = px;
        y[i] = py;
        vx[i] = pvx;
        vy[i] = pvy;
      }
      // ball against ball: equal masses, elastic along the line of centres, then pushed apart
      if (p.collide) {
        for (let i = 0; i < n; i++) {
          for (let j = i + 1; j < n; j++) {
            const dx = x[i] - x[j];
            const dy = y[i] - y[j];
            const d = Math.hypot(dx, dy);
            if (d >= touch || d < 1e-9) continue;
            const nx = dx / d;
            const ny = dy / d;
            const rel = (vx[i] - vx[j]) * nx + (vy[i] - vy[j]) * ny;
            if (rel < 0) {
              vx[i] -= rel * nx;
              vy[i] -= rel * ny;
              vx[j] += rel * nx;
              vy[j] += rel * ny;
              clashes.push({ t, a: i, b: j, x: (x[i] + x[j]) / 2, y: (y[i] + y[j]) / 2, speed: -rel });
            }
            const push = (touch - d) / 2;
            x[i] += nx * push;
            y[i] += ny * push;
            x[j] -= nx * push;
            y[j] -= ny * push;
          }
        }
      }
      for (let i = 0; i < n; i++) {
        const sp = Math.hypot(vx[i], vy[i]);
        vx[i] *= p.ballSpeed / sp;
        vy[i] *= p.ballSpeed / sp;
      }
    }
  }
  return { seed, params: p, phi, omega, bx, by, inner, coll, bounces, escapes, clashes };
}

/** A ball-to-ball contact counts as a hit worth a flash and a knock from this closing speed (px/s)... */
export const HIT_MIN_SPEED = 150;
/** ...and the same two balls get at most one every this many seconds (balls pressed together by a closing ring touch every sub-step). */
export const HIT_MIN_GAP = 0.25;

/** The ball-to-ball contacts shown and heard: real hits, not two balls resting against each other. */
export function noticeableClashes(clashes: readonly Clash[], minSpeed = HIT_MIN_SPEED, minGap = HIT_MIN_GAP): Clash[] {
  const last = new Map<string, number>();
  const out: Clash[] = [];
  for (const c of clashes) {
    if (c.speed < minSpeed) continue;
    const key = `${c.a}-${c.b}`;
    if (c.t - (last.get(key) ?? -Infinity) < minGap) continue;
    last.set(key, c.t);
    out.push(c);
  }
  return out;
}

/**
 * The run is chaotic, so a last-bit difference in Math.* between Node and the render browser would grow into a
 * different run. The trace is simulated ONCE in Node, saved as JSON, and the browser only reads it: picture,
 * sound and every number on screen come from the same run. (JSON has no Infinity: it is stored as -1.)
 */
export function battleToJson(tr: BattleTrace): string {
  return JSON.stringify({
    seed: tr.seed,
    params: tr.params,
    phi: Array.from(tr.phi),
    omega: Array.from(tr.omega),
    bx: tr.bx.map((a) => Array.from(a)),
    by: tr.by.map((a) => Array.from(a)),
    inner: Array.from(tr.inner),
    coll: Array.from(tr.coll),
    bounces: tr.bounces.map((b) => ({ ...b, missPx: Number.isFinite(b.missPx) ? b.missPx : -1 })),
    escapes: tr.escapes,
    clashes: tr.clashes,
  });
}

export function battleFromJson(text: string): BattleTrace {
  const o = JSON.parse(text) as Omit<BattleTrace, "phi" | "omega" | "bx" | "by" | "inner" | "coll"> & {
    phi: number[];
    omega: number[];
    bx: number[][];
    by: number[][];
    inner: number[];
    coll: number[];
  };
  return {
    seed: o.seed,
    params: o.params,
    phi: Float64Array.from(o.phi),
    omega: Float64Array.from(o.omega),
    bx: o.bx.map((a) => Float64Array.from(a)),
    by: o.by.map((a) => Float64Array.from(a)),
    inner: Int32Array.from(o.inner),
    coll: Float64Array.from(o.coll),
    bounces: o.bounces.map((b) => ({ ...b, missPx: b.missPx < 0 ? Infinity : b.missPx })),
    escapes: o.escapes,
    clashes: o.clashes,
  };
}
