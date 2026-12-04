import { cyclicRules, mulberry32, SWARM_FPS } from "../../src/swarm/sim.ts";
import film from "../films/gate-swarm/film.json" with { type: "json" };

export const FPS = SWARM_FPS;
export const END = 16 * FPS;
export const CARD = END + 135;
export const TOTAL_FRAMES = CARD + 180;
export const GATE = Math.round(film.gateSeconds * FPS);
export const W = 920,
  H = 348,
  R = 16,
  RAIL = 4,
  N = 36;
export const RULES = cyclicRules(3, 1); // Fire -> Leaf -> Water -> Fire
export const gap = (frame: number, gate: number) =>
  83 * Math.min(1, Math.max(0, (frame - gate) / 24));
type Body = { x: number; y: number; vx: number; vy: number; type: number };
type Hit = {
  frame: number;
  by: number;
  id: number;
  winner: number;
  loser: number;
  distance: number;
  x: number;
  y: number;
};
type Crossing = {
  frame: number;
  id: number;
  x: number;
  y: number;
  type: number;
};
export function simulate(seed = film.seed, gate = GATE) {
  const rand = mulberry32(seed);
  const bodies: Body[] = [];
  // Place loose cohorts on two jittered grids. Each species starts with twelve.
  for (let i = 0; i < N; i++) {
    const side = Math.floor(i / 18),
      col = i % 6,
      row = Math.floor((i % 18) / 6);
    const angle = rand() * Math.PI * 2,
      speed = 2.3 + rand() * 1.6;
    bodies.push({
      x: (side * W) / 2 + 46 + 72 * col + 26 * (rand() - 0.5),
      y: 57 + 115 * row + 40 * (rand() - 0.5),
      vx: speed * Math.cos(angle),
      vy: speed * Math.sin(angle),
      type: (Math.floor(col / 2) + side + (row === 2 ? 1 : 0)) % 3,
    });
  }
  const x = new Float32Array((END + 1) * N),
    y = new Float32Array(x.length);
  const type = new Uint8Array(x.length),
    counts = new Uint8Array((END + 1) * 3);
  const hits: Hit[] = [],
    crossings: Crossing[] = [];
  function walls(b: Body, aperture: number) {
    if (b.x < R || b.x > W - R) {
      b.vx = b.x < R ? Math.abs(b.vx) : -Math.abs(b.vx);
      b.x = Math.max(R, Math.min(W - R, b.x));
    }
    if (b.y < R || b.y > H - R) {
      b.vy = b.y < R ? Math.abs(b.vy) : -Math.abs(b.vy);
      b.y = Math.max(R, Math.min(H - R, b.y));
    }
    // Closest point on either round-ended half of the divider.
    const tip =
      b.y < H / 2
        ? Math.min(b.y, H / 2 - aperture)
        : Math.max(b.y, H / 2 + aperture);
    const dx = b.x - W / 2,
      dy = b.y - tip,
      d = Math.hypot(dx, dy);
    if (d >= R + RAIL || d === 0) return;
    const nx = dx / d,
      ny = dy / d,
      vn = b.vx * nx + b.vy * ny;
    b.x += nx * (R + RAIL - d);
    b.y += ny * (R + RAIL - d);
    if (vn < 0) {
      b.vx -= 2 * vn * nx;
      b.vy -= 2 * vn * ny;
    }
  }
  for (let f = 0; f <= END; f++) {
    const aperture = gap(f, gate);
    if (f)
      for (let step = 0; step < 2; step++) {
        const sides = bodies.map((b) => b.x < W / 2);
        for (const b of bodies) {
          b.x += b.vx / 2;
          b.y += b.vy / 2;
          walls(b, aperture);
        }
        for (let i = 0; i < N; i++)
          for (let j = i + 1; j < N; j++) {
            const a = bodies[i],
              b = bodies[j],
              dx = b.x - a.x,
              dy = b.y - a.y,
              d2 = dx * dx + dy * dy;
            if (d2 >= 4 * R * R || d2 === 0) continue;
            // Across the divider a rim cannot transmit a conversion.
            if (
              (a.x - W / 2) * (b.x - W / 2) < 0 &&
              Math.abs((a.y + b.y) / 2 - H / 2) >= aperture - RAIL
            )
              continue;
            const d = Math.sqrt(d2),
              nx = dx / d,
              ny = dy / d,
              impulse = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
            if (a.type !== b.type) {
              const [by, id] = RULES[a.type][b.type] ? [i, j] : [j, i];
              const winner = bodies[by].type,
                loser = bodies[id].type;
              hits.push({
                frame: f,
                by,
                id,
                winner,
                loser,
                distance: d,
                x: (a.x + b.x) / 2,
                y: (a.y + b.y) / 2,
              });
              bodies[id].type = winner;
            }
            const shift = (2 * R - d) / 2;
            a.x -= nx * shift;
            a.y -= ny * shift;
            b.x += nx * shift;
            b.y += ny * shift;
            if (impulse > 0) {
              a.vx -= impulse * nx;
              a.vy -= impulse * ny;
              b.vx += impulse * nx;
              b.vy += impulse * ny;
            }
            walls(a, aperture);
            walls(b, aperture);
          }
        bodies.forEach((b, id) => {
          if (sides[id] !== b.x < W / 2)
            crossings.push({ frame: f, id, x: b.x, y: b.y, type: b.type });
        });
      }
    bodies.forEach((b, id) => {
      const k = f * N + id;
      x[k] = b.x;
      y[k] = b.y;
      type[k] = b.type;
      counts[f * 3 + b.type]++;
    });
  }
  return { x, y, type, counts, hits, crossings };
}
export type Trace = ReturnType<typeof simulate>;
let cached: { sealed: Trace; open: Trace } | undefined;
export function experiment() {
  return (cached ??= {
    sealed: simulate(film.seed, Infinity),
    open: simulate(),
  });
}
