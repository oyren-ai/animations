import { mulberry32 } from "../../src/shared/prng.ts";
import film from "../films/tilt-swarm/film.json" with { type: "json" };

export const FPS = 60,
  W = 930,
  H = 1050,
  R = 25,
  N = 120;
const MAX_FRAMES = 40 * FPS;
const XCEL = 1060,
  DT = 1 / (2 * FPS);

// Keep the numerical path identical when Node scores the impacts and the
// browser draws the frames. A last-bit difference in trig can flip the winner.
const walls = [
  [0, 1],
  [-1, 0],
  [0, -1],
  [1, 0],
] as const;
export function gravity(frame: number, interval = film.turnSeconds) {
  const phase = frame / (interval * FPS);
  const step = Math.floor(phase);
  const u = Math.min(1, Math.max(0, (phase - step - 0.84) / 0.16));
  const t = u * u * (3 - 2 * u);
  const [x0, y0] = walls[step % 4],
    [x1, y1] = walls[(step + 1) % 4];
  const x = x0 * (1 - t) + x1 * t,
    y = y0 * (1 - t) + y1 * t;
  const length = Math.sqrt(x * x + y * y);
  return { x: x / length, y: y / length };
}

type Hit = {
  frame: number;
  winner: number;
  loser: number;
  target: number;
  x: number;
  y: number;
};
export function simulate(seed = film.seed, interval = film.turnSeconds) {
  if (!Number.isFinite(interval) || interval <= 0)
    throw new Error("Expected positive turnSeconds");
  const random = mulberry32(seed);
  const pieces = Array.from({ length: N }, (_, index) => {
    const col = index % 10,
      row = Math.floor(index / 10);
    // Uniform directions from points in the unit disk.
    let dx, dy, r2;
    do {
      dx = random() * 2 - 1;
      dy = random() * 2 - 1;
      r2 = dx * dx + dy * dy;
    } while (r2 > 1 || r2 < 1e-6);
    const scale = (340 + random() * 130) / Math.sqrt(r2);
    return {
      x: ((col + 0.5) * W) / 10 + 24 * (random() - 0.5),
      y: ((row + 0.5) * H) / 12 + 24 * (random() - 0.5),
      vx: dx * scale,
      vy: dy * scale,
      team: Math.floor(row / 4),
    };
  });
  const x = new Float32Array(N * (MAX_FRAMES + 1)),
    y = new Float32Array(x.length),
    team = new Uint8Array(x.length);
  const counts = new Uint8Array(3 * (MAX_FRAMES + 1));
  const hits: Hit[] = [];
  let finish = MAX_FRAMES;
  for (let f = 0; f <= MAX_FRAMES; f++) {
    const g = gravity(f, interval),
      ax = g.x * XCEL,
      ay = g.y * XCEL;
    if (f)
      for (let sub = 0; sub < 2; sub++) {
        for (const b of pieces) {
          b.vx = (b.vx + ax * DT) * 0.99925;
          b.vy = (b.vy + ay * DT) * 0.99925;
          b.x += b.vx * DT;
          b.y += b.vy * DT;
        }
        // Equal masses. Separate overlapping centres but only transfer teams on approach.
        for (let i = 0; i < N; i++) {
          const p = pieces[i];
          for (let j = 0; j < i; j++) {
            const q = pieces[j],
              dx = q.x - p.x;
            if (Math.abs(dx) > R * 2) continue;
            const dy = q.y - p.y,
              d2 = dx * dx + dy * dy;
            if (d2 >= 4 * R * R || d2 === 0) continue;
            const d = Math.sqrt(d2),
              nx = dx / d,
              ny = dy / d,
              shift = (2 * R - d) * 0.5;
            p.x -= nx * shift;
            p.y -= ny * shift;
            q.x += nx * shift;
            q.y += ny * shift;
            const closing = (p.vx - q.vx) * nx + (p.vy - q.vy) * ny;
            if (closing <= 0) continue;
            const impulse = 0.988 * closing;
            p.vx -= impulse * nx;
            p.vy -= impulse * ny;
            q.vx += impulse * nx;
            q.vy += impulse * ny;
            if (p.team === q.team) continue;
            const target = (p.team + 1) % 3 === q.team ? i : j;
            const winner = target === i ? q.team : p.team;
            hits.push({
              frame: f,
              winner,
              loser: pieces[target].team,
              target,
              x: (q.x + p.x) * 0.5,
              y: (q.y + p.y) * 0.5,
            });
            pieces[target].team = winner;
          }
        }
        for (const b of pieces) {
          if (b.x < R || b.x > W - R) {
            b.vx = (b.x < R ? 1 : -1) * Math.abs(b.vx) * 0.985;
            b.x = Math.max(R, Math.min(W - R, b.x));
          }
          if (b.y < R || b.y > H - R) {
            b.vy = (b.y < R ? 1 : -1) * Math.abs(b.vy) * 0.985;
            b.y = Math.max(R, Math.min(H - R, b.y));
          }
        }
      }
    for (let i = 0; i < N; i++) {
      const b = pieces[i],
        k = f * N + i;
      x[k] = b.x;
      y[k] = b.y;
      team[k] = b.team;
      counts[3 * f + b.team]++;
    }
    if (counts[f * 3 + pieces[0].team] === N) {
      finish = f;
      break;
    }
  }
  return {
    x,
    y,
    team,
    counts,
    finish,
    hits,
    winner: counts[finish * 3 + pieces[0].team] === N ? pieces[0].team : -1,
  };
}
export const trace = simulate();
function lastStand() {
  for (let f = trace.finish; f >= 0; f--) {
    if (trace.winner >= 0 && trace.counts[f * 3 + trace.winner] === 1) return f;
  }
  return -1;
}
const focus = lastStand();
export const slowStart = focus >= 0 ? Math.max(0, focus - 15) : trace.finish;
export const span = Math.min(49, trace.finish - slowStart);
export const toScreen = (f: number) =>
  f + Math.min(span, Math.max(0, f - slowStart)) * 2;
export const toSimulation = (f: number) =>
  f - (Math.min(3 * span, Math.max(0, f - slowStart)) * 2) / 3;
export const CARD = toScreen(trace.finish) + 113;
export const TOTAL_FRAMES = CARD + 3 * FPS;
