/**
 * Canvas painter for the ball race (1080 x 1920, 30 fps). Every position comes from the recorded physics;
 * the camera, labels and squash are read off the record, never invented.
 *
 * Layout keeps the Oyren brand bands clear: wordmark y < 172, footer url / closing pill y > 1705. The left
 * rail (x < 64) holds the mini-map of the whole course. Every text is 30 px or larger.
 */
import { BALL_R, COURSE_CX, COURSE_L, COURSE_R, extentOf, paddleAngle, type Obstacle } from "./course.ts";
import { hookLine, type RaceField } from "./racers.ts";
import { leaderAt } from "./race.ts";
import { FRAME_H, FRAME_W, RACE_FPS, ordinal, raceTimeOf, type RaceStory } from "./story.ts";
import { angleAt, sampleAt, type ContactEvent } from "./trace.ts";

export const FONT = '"Inter Variable", Inter, sans-serif';
export const MIN_TEXT_PX = 30;

const C = {
  bg0: "#03070b",
  bg1: "#0a1524",
  ink: "#f4f7fa",
  muted: "#9eb2c4",
  dim: "#5d7184",
  lime: "#c8ff00",
  peg: "#cfdbe8",
  shelf: "#8aa0b6",
  rail: "#060c13",
} as const;

const SECTION_TINT: Record<string, string> = {
  pegs: "125, 211, 252",
  paddles: "253, 164, 175",
  bumpers: "240, 171, 252",
  gates: "252, 211, 77",
  goo: "134, 239, 172",
  trampoline: "200, 255, 0",
  pegs2: "125, 211, 252",
  pinball: "240, 171, 252",
  goo2: "134, 239, 172",
  paddles2: "253, 164, 175",
  tramp2: "200, 255, 0",
  funnel: "125, 211, 252",
  finish: "255, 255, 255",
};

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const easeOut = (v: number) => 1 - (1 - clamp01(v)) ** 3;
const easeOutBack = (v: number) => {
  const u = clamp01(v) - 1;
  return 1 + 2.2 * u * u * u + 1.2 * u * u;
};

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function hexRgb(hex: string): [number, number, number] {
  const v = parseInt(hex.slice(1), 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}

function shade(hex: string, k: number): string {
  const [r, g, b] = hexRgb(hex);
  const f = (c: number) => Math.round(k >= 0 ? c + (255 - c) * k : c * (1 + k));
  return `rgb(${f(r)}, ${f(g)}, ${f(b)})`;
}

function rgba(hex: string, a: number): string {
  const [r, g, b] = hexRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${a})`;
}

function fitFont(ctx: CanvasRenderingContext2D, text: string, weight: number, size: number, maxW: number): number {
  let px = size;
  ctx.font = `${weight} ${px}px ${FONT}`;
  while (px > MIN_TEXT_PX && ctx.measureText(text).width > maxW) {
    px -= 1;
    ctx.font = `${weight} ${px}px ${FONT}`;
  }
  return px;
}

function spacedText(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, spacing: number): void {
  // centred text with extra letter spacing
  const widths = [...text].map((ch) => ctx.measureText(ch).width);
  const total = widths.reduce((a, b) => a + b, 0) + spacing * (text.length - 1);
  let cx = x - total / 2;
  const align = ctx.textAlign;
  ctx.textAlign = "left";
  [...text].forEach((ch, i) => {
    ctx.fillText(ch, cx, y);
    cx += widths[i] + spacing;
  });
  ctx.textAlign = align;
}

// ---------------------------------------------------------------------------------------------------------
// squash and stretch, read off the recorded contacts

/** Largest squash (fraction of the radius) the hardest impact produces. */
export const MAX_SQUASH = 0.22;
const SQUASH_DECAY = 0.075;
const SQUASH_HZ = 6.5;

/**
 * Squash of a ball at race time t from its recorded contacts: each impact compresses the ball along the
 * contact normal in proportion to the real impact speed, then it wobbles back (a damped spring). Returns the
 * strongest current response; s > 0 squashes, s < 0 stretches.
 */
export function squashAt(contacts: readonly ContactEvent[], t: number): { s: number; nx: number; ny: number } {
  let best = { s: 0, nx: 0, ny: 1 };
  // contacts are sorted by time; walk back from the newest at or before t
  let hi = contacts.length;
  let lo = 0;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (contacts[mid].t <= t) lo = mid + 1;
    else hi = mid;
  }
  for (let i = lo - 1; i >= 0; i--) {
    const c = contacts[i];
    const age = t - c.t;
    if (age > 0.45) break;
    const amp = Math.min(MAX_SQUASH, Math.max(0, (c.speed - 60) / 2400) * MAX_SQUASH * 1.6);
    const s = amp * Math.exp(-age / SQUASH_DECAY) * Math.cos(2 * Math.PI * SQUASH_HZ * age);
    if (Math.abs(s) > Math.abs(best.s)) best = { s, nx: c.nx, ny: c.ny };
  }
  return best;
}

// ---------------------------------------------------------------------------------------------------------
// per-story caches

interface Prepared {
  readonly ballContacts: ContactEvent[][];
  /** Recorded hit times per obstacle (for flashes). */
  readonly hits: Map<number, number[]>;
  readonly rankAt: (t: number) => number[];
}

const cache = new WeakMap<RaceStory, Prepared>();

function prepared(story: RaceStory): Prepared {
  let p = cache.get(story);
  if (p) return p;
  const ballContacts: ContactEvent[][] = Array.from({ length: story.n }, () => []);
  const hits = new Map<number, number[]>();
  for (const c of story.trace.contacts) {
    ballContacts[c.racer].push(c);
    if (c.obstacle >= 0) {
      const list = hits.get(c.obstacle) ?? [];
      list.push(c.t);
      hits.set(c.obstacle, list);
    }
  }
  for (const l of ballContacts) l.sort((a, b) => a.t - b.t);
  const rankAt = (t: number) => {
    const ys = Array.from({ length: story.n }, (_, r) => ({ r, y: story.finishT[r] <= t ? 1e9 - story.place[r] : sampleAt(story.trace.y[r], t, story.trace.sampleHz) }));
    ys.sort((a, b) => b.y - a.y);
    return ys.map((e) => e.r);
  };
  p = { ballContacts, hits, rankAt };
  cache.set(story, p);
  return p;
}

/** Seconds since the newest recorded hit on an obstacle at or before t (Infinity if none). */
function sinceHit(list: number[] | undefined, t: number): number {
  if (!list) return Infinity;
  let lo = 0;
  let hi = list.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (list[mid] <= t) lo = mid + 1;
    else hi = mid;
  }
  return lo > 0 ? t - list[lo - 1] : Infinity;
}

// ---------------------------------------------------------------------------------------------------------
// world layers

function paintBackdrop(ctx: CanvasRenderingContext2D, camY: number): void {
  const g = ctx.createLinearGradient(0, 0, 0, FRAME_H);
  g.addColorStop(0, C.bg1);
  g.addColorStop(0.55, "#060d17");
  g.addColorStop(1, C.bg0);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, FRAME_W, FRAME_H);
  // dot grid fixed to the course, so the descent is felt
  ctx.fillStyle = "rgba(158, 178, 196, 0.09)";
  const step = 48;
  const off = -(camY % step);
  for (let y = off; y < FRAME_H; y += step) {
    for (let x = COURSE_L + 22; x < COURSE_R; x += step) ctx.fillRect(x - 1.5, y - 1.5, 3, 3);
  }
}

function paintSectionLabels(ctx: CanvasRenderingContext2D, story: RaceStory, camY: number): void {
  ctx.save();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (const s of story.course.sections) {
    if (s.name === "pegs" || s.name === "finish" || s.labelRoom < 80) continue;
    const y = s.labelY - camY;
    if (y < -80 || y > FRAME_H + 80) continue;
    const tint = SECTION_TINT[s.name] ?? "255, 255, 255";
    ctx.font = `800 ${Math.min(60, Math.round(s.labelRoom * 0.42))}px ${FONT}`;
    ctx.fillStyle = `rgba(${tint}, 0.30)`;
    spacedText(ctx, s.label, COURSE_CX, y, 10);
    // thin rules either side
    const w = ctx.measureText(s.label).width + s.label.length * 10;
    ctx.fillStyle = `rgba(${tint}, 0.18)`;
    ctx.fillRect(COURSE_L + 30, y - 1, COURSE_CX - w / 2 - COURSE_L - 60, 2);
    ctx.fillRect(COURSE_CX + w / 2 + 30, y - 1, COURSE_R - 30 - (COURSE_CX + w / 2 + 30), 2);
  }
  ctx.restore();
}

function paintGoo(ctx: CanvasRenderingContext2D, story: RaceStory, camY: number, t: number): void {
  for (const z of story.course.goo) {
    const y0 = z.y0 - camY;
    const y1 = z.y1 - camY;
    if (y1 < -40 || y0 > FRAME_H + 40) continue;
    ctx.save();
    // body with a wobbling top edge
    ctx.beginPath();
    ctx.moveTo(z.x0, y1);
    const w = z.x1 - z.x0;
    for (let k = 0; k <= 24; k++) {
      const x = z.x0 + (w * k) / 24;
      const wave = Math.sin(k * 1.3 + t * 2.1) * 6 + Math.sin(k * 0.55 - t * 1.4) * 4;
      ctx.lineTo(x, y0 + wave);
    }
    ctx.lineTo(z.x1, y1);
    ctx.closePath();
    const g = ctx.createLinearGradient(0, y0, 0, y1);
    g.addColorStop(0, "rgba(134, 239, 172, 0.34)");
    g.addColorStop(1, "rgba(34, 120, 70, 0.30)");
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = "rgba(134, 239, 172, 0.7)";
    ctx.lineWidth = 3;
    ctx.stroke();
    // bubbles (deterministic in space and time)
    ctx.fillStyle = "rgba(190, 255, 205, 0.35)";
    for (let k = 0; k < 14; k++) {
      const bx = z.x0 + ((k * 137.5) % w);
      const period = 2.2 + (k % 5) * 0.4;
      const u = ((t + k * 0.37) % period) / period;
      const by = y1 - 10 - u * (y1 - y0 - 24);
      ctx.beginPath();
      ctx.arc(bx, by, 4 + (k % 3) * 2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}

function barPath(ctx: CanvasRenderingContext2D, x1: number, y1: number, x2: number, y2: number, t: number): void {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  const hx = (-uy * t) / 2;
  const hy = (ux * t) / 2;
  // a box extended by t/2 at both ends, like the physics box
  const ex = (ux * t) / 2;
  const ey = (uy * t) / 2;
  ctx.beginPath();
  ctx.moveTo(x1 - ex + hx, y1 - ey + hy);
  ctx.lineTo(x2 + ex + hx, y2 + ey + hy);
  ctx.lineTo(x2 + ex - hx, y2 + ey - hy);
  ctx.lineTo(x1 - ex - hx, y1 - ey - hy);
  ctx.closePath();
}

function paintObstacle(ctx: CanvasRenderingContext2D, o: Obstacle, id: number, camY: number, t: number, hits: Map<number, number[]>): void {
  const flash = Math.max(0, 1 - sinceHit(hits.get(id), t) / 0.25);
  if (o.kind === "peg" || o.kind === "bump") {
    const y = o.y - camY;
    ctx.fillStyle = flash > 0 ? `rgba(255, 255, 255, ${0.75 + 0.25 * flash})` : C.peg;
    if (flash > 0) {
      ctx.save();
      ctx.shadowColor = "rgba(200, 255, 0, 0.9)";
      ctx.shadowBlur = 18 * flash;
    }
    ctx.beginPath();
    ctx.arc(o.x, y, o.r + flash * 2, 0, Math.PI * 2);
    ctx.fill();
    if (flash > 0) ctx.restore();
    return;
  }
  if (o.kind === "bumper") {
    const y = o.y - camY;
    const pulse = 1 + 0.12 * flash;
    ctx.save();
    ctx.shadowColor = `rgba(240, 171, 252, ${0.35 + 0.6 * flash})`;
    ctx.shadowBlur = 16 + 26 * flash;
    const g = ctx.createRadialGradient(o.x - o.r * 0.3, y - o.r * 0.3, 2, o.x, y, o.r * pulse);
    g.addColorStop(0, flash > 0.3 ? "#ffffff" : "#fbe7ff");
    g.addColorStop(0.55, "#e879f9");
    g.addColorStop(1, "#a21caf");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(o.x, y, o.r * pulse, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    ctx.strokeStyle = "rgba(255, 255, 255, 0.85)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(o.x, y, o.r * pulse * 0.62, 0, Math.PI * 2);
    ctx.stroke();
    return;
  }
  if (o.kind === "paddle") {
    const a = paddleAngle(o, t);
    const y = o.y - camY;
    const hx = (Math.cos(a) * o.len) / 2;
    const hy = (Math.sin(a) * o.len) / 2;
    ctx.save();
    ctx.shadowColor = `rgba(253, 164, 175, ${0.3 + 0.5 * flash})`;
    ctx.shadowBlur = 14;
    ctx.fillStyle = flash > 0.2 ? "#ffe4e6" : "#fda4af";
    barPath(ctx, o.x - hx, y - hy, o.x + hx, y + hy, o.t);
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = "#1f2937";
    ctx.beginPath();
    ctx.arc(o.x, y, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#ffe4e6";
    ctx.lineWidth = 3;
    ctx.stroke();
    return;
  }
  if (o.kind === "tramp") {
    // a springy membrane between two posts; it dips where it was just hit
    const y1 = o.y1 - camY;
    const y2 = o.y2 - camY;
    const dip = 22 * flash;
    const mx = (o.x1 + o.x2) / 2;
    const my = (y1 + y2) / 2;
    ctx.save();
    ctx.strokeStyle = C.lime;
    ctx.lineWidth = 9;
    ctx.lineCap = "round";
    ctx.shadowColor = "rgba(200, 255, 0, 0.7)";
    ctx.shadowBlur = 10 + 22 * flash;
    ctx.beginPath();
    ctx.moveTo(o.x1, y1);
    ctx.quadraticCurveTo(mx, my + dip, o.x2, y2);
    ctx.stroke();
    ctx.restore();
    ctx.fillStyle = "#e5e7eb";
    for (const [x, y] of [
      [o.x1, y1],
      [o.x2, y2],
    ]) {
      ctx.beginPath();
      ctx.arc(x, y, 9, 0, Math.PI * 2);
      ctx.fill();
    }
    return;
  }
  if (o.kind === "shelf" || o.kind === "floor") {
    ctx.fillStyle = C.shelf;
    barPath(ctx, o.x1, o.y1 - camY, o.x2, o.y2 - camY, o.t);
    ctx.fill();
    ctx.strokeStyle = "rgba(255, 255, 255, 0.25)";
    ctx.lineWidth = 2;
    ctx.stroke();
  }
}

function paintObstacles(ctx: CanvasRenderingContext2D, story: RaceStory, camY: number, t: number, hits: Map<number, number[]>): void {
  story.course.obstacles.forEach((o, id) => {
    if (o.kind === "wall") return;
    const { top, bottom } = extentOf(o);
    if (bottom - camY < -60 || top - camY > FRAME_H + 60) return;
    paintObstacle(ctx, o, id, camY, t, hits);
  });
}

function paintWalls(ctx: CanvasRenderingContext2D): void {
  ctx.fillStyle = C.rail;
  ctx.fillRect(0, 0, COURSE_L, FRAME_H);
  ctx.fillRect(COURSE_R, 0, FRAME_W - COURSE_R, FRAME_H);
  ctx.fillStyle = "rgba(158, 178, 196, 0.35)";
  ctx.fillRect(COURSE_L - 3, 0, 3, FRAME_H);
  ctx.fillRect(COURSE_R, 0, 3, FRAME_H);
}

function paintFinishLine(ctx: CanvasRenderingContext2D, story: RaceStory, camY: number, t: number): void {
  const y = story.course.finishY - camY;
  if (y < -100 || y > FRAME_H + 100) return;
  const sq = 22;
  for (let x = COURSE_L, k = 0; x < COURSE_R; x += sq, k++) {
    for (let row = 0; row < 2; row++) {
      ctx.fillStyle = (k + row) % 2 === 0 ? "#f8fafc" : "#0b1220";
      ctx.fillRect(x, y - sq + row * sq, Math.min(sq, COURSE_R - x), sq);
    }
  }
  const won = story.winner >= 0 && t >= story.finishT[story.winner];
  ctx.save();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = `900 64px ${FONT}`;
  ctx.fillStyle = won ? "rgba(200, 255, 0, 0.55)" : "rgba(255, 255, 255, 0.3)";
  spacedText(ctx, "FINISH", COURSE_CX, y + 92, 14);
  ctx.restore();
  // basin glow
  const fy = story.course.basinY - camY;
  ctx.fillStyle = "rgba(200, 255, 0, 0.05)";
  ctx.fillRect(COURSE_L, y + 22, COURSE_R - COURSE_L, fy - y - 22);
}

// ---------------------------------------------------------------------------------------------------------
// balls

interface BallView {
  readonly r: number;
  readonly x: number;
  readonly y: number;
}

function paintBall(ctx: CanvasRenderingContext2D, story: RaceStory, field: RaceField, r: number, t: number, camY: number, contacts: ContactEvent[]): BallView {
  const tr = story.trace;
  const hz = tr.sampleHz;
  const x = sampleAt(tr.x[r], t, hz);
  const y = sampleAt(tr.y[r], t, hz) - camY;
  const a = angleAt(tr.a[r], t, hz);
  const color = field.racers[r].color;

  // velocity stretch from the record (central difference)
  const dt = 1 / hz;
  const vx = (sampleAt(tr.x[r], t + dt, hz) - sampleAt(tr.x[r], t - dt, hz)) / (2 * dt);
  const vy = (sampleAt(tr.y[r], t + dt, hz) - sampleAt(tr.y[r], t - dt, hz)) / (2 * dt);
  const speed = Math.hypot(vx, vy);
  const k = 1 + Math.min(0.1, speed / 14000);
  const sq = t > 0 ? squashAt(contacts, t) : { s: 0, nx: 0, ny: 1 };
  const sn = 1 - sq.s;

  // M = stretch along velocity * squash along the contact normal (both area-preserving)
  const along = (ux: number, uy: number, f: number): [number, number, number, number] => {
    const g = 1 / f;
    return [f * ux * ux + g * uy * uy, (f - g) * ux * uy, (f - g) * ux * uy, f * uy * uy + g * ux * ux];
  };
  const mv = speed > 1 ? along(vx / speed, vy / speed, k) : [1, 0, 0, 1];
  const ms = along(sq.nx, sq.ny, sn);
  const m: [number, number, number, number] = [
    mv[0] * ms[0] + mv[1] * ms[2],
    mv[0] * ms[1] + mv[1] * ms[3],
    mv[2] * ms[0] + mv[3] * ms[2],
    mv[2] * ms[1] + mv[3] * ms[3],
  ];
  // keep the touching side in place while squashed
  const cx = x + sq.nx * BALL_R * sq.s;
  const cy = y + sq.ny * BALL_R * sq.s;

  ctx.save();
  // soft shadow
  ctx.fillStyle = "rgba(0, 0, 0, 0.35)";
  ctx.beginPath();
  ctx.ellipse(cx + 5, cy + 8, BALL_R * 1.02, BALL_R * 0.98, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.setTransform(m[0], m[2], m[1], m[3], cx, cy);
  const g = ctx.createRadialGradient(-BALL_R * 0.38, -BALL_R * 0.42, BALL_R * 0.1, 0, 0, BALL_R);
  g.addColorStop(0, shade(color, 0.55));
  g.addColorStop(0.55, color);
  g.addColorStop(1, shade(color, -0.35));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, BALL_R, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = shade(color, -0.5);
  ctx.lineWidth = 2.5;
  ctx.stroke();
  // a seam that turns with the ball, so the spin is visible
  ctx.rotate(a);
  ctx.strokeStyle = "rgba(255, 255, 255, 0.55)";
  ctx.lineWidth = 4;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.arc(0, 0, BALL_R * 0.62, -0.7, 0.7);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, 0, BALL_R * 0.62, Math.PI - 0.7, Math.PI + 0.7);
  ctx.stroke();
  ctx.restore();
  // fixed highlight (the light does not turn with the ball)
  ctx.save();
  ctx.setTransform(m[0], m[2], m[1], m[3], cx, cy);
  ctx.fillStyle = "rgba(255, 255, 255, 0.5)";
  ctx.beginPath();
  ctx.ellipse(-BALL_R * 0.36, -BALL_R * 0.42, BALL_R * 0.26, BALL_R * 0.15, -0.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  return { r, x: cx, y: cy };
}

interface LabelBox {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

function crown(ctx: CanvasRenderingContext2D, x: number, y: number, s: number): void {
  ctx.beginPath();
  ctx.moveTo(x - s, y + s * 0.55);
  ctx.lineTo(x - s, y - s * 0.35);
  ctx.lineTo(x - s * 0.45, y + s * 0.1);
  ctx.lineTo(x, y - s * 0.6);
  ctx.lineTo(x + s * 0.45, y + s * 0.1);
  ctx.lineTo(x + s, y - s * 0.35);
  ctx.lineTo(x + s, y + s * 0.55);
  ctx.closePath();
  ctx.fill();
}

function paintLabels(ctx: CanvasRenderingContext2D, story: RaceStory, field: RaceField, views: BallView[], leader: number, t: number): void {
  ctx.save();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  // labels keep clear of every ball and of each other
  const placed: LabelBox[] = views.map((v) => ({ x0: v.x - BALL_R, y0: v.y - BALL_R, x1: v.x + BALL_R, y1: v.y + BALL_R }));
  const overlaps = (b: LabelBox) => placed.some((p) => b.x0 < p.x1 && b.x1 > p.x0 && b.y0 < p.y1 && b.y1 > p.y0);
  // the leader's label first, then lowest to highest
  const ordered = [...views].sort((a, b) => (a.r === leader ? -1 : b.r === leader ? 1 : b.y - a.y));
  for (const v of ordered) {
    const racer = field.racers[v.r];
    const place = story.place[v.r];
    const done = place > 0 && t >= story.finishT[v.r];
    const isLeader = v.r === leader && !done;
    const fs = isLeader ? 40 : 34;
    // once over the line the name becomes a place pill: "1st Go"
    const text = done ? `${ordinal(place)} ${racer.name}` : racer.name;
    ctx.font = `${done ? 900 : 800} ${fs}px ${FONT}`;
    const tw = ctx.measureText(text).width;
    const w = tw + (isLeader ? 40 : done ? 36 : 0);
    const h = fs + (done ? 18 : 8);
    const clampX = (x: number) => Math.max(COURSE_L + w / 2 + 6, Math.min(COURSE_R - w / 2 - 6, x));
    const side = BALL_R + 14 + w / 2;
    // above, below, to the right, to the left, then further above and below
    const tries: [number, number][] = [
      [0, -(BALL_R + 10 + h / 2)],
      [0, BALL_R + 12 + h / 2],
      [side, 0],
      [-side, 0],
      [0, -(BALL_R + 14 + h * 1.5)],
      [0, BALL_R + 16 + h * 1.5],
    ];
    let lx = clampX(v.x + tries[0][0]);
    let ly = v.y + tries[0][1];
    for (const [dx, dy] of tries) {
      const x = clampX(v.x + dx);
      const box = { x0: x - w / 2, y0: v.y + dy - h / 2, x1: x + w / 2, y1: v.y + dy + h / 2 };
      if (!overlaps(box)) {
        lx = x;
        ly = v.y + dy;
        break;
      }
    }
    placed.push({ x0: lx - w / 2, y0: ly - h / 2, x1: lx + w / 2, y1: ly + h / 2 });
    if (done) {
      const pop = easeOutBack((t - story.finishT[v.r]) / 0.3);
      ctx.save();
      ctx.translate(lx, ly);
      ctx.scale(pop, pop);
      ctx.fillStyle = place === 1 ? C.lime : "rgba(3, 7, 11, 0.9)";
      roundRect(ctx, -w / 2, -h / 2, w, h, h / 2);
      ctx.fill();
      ctx.strokeStyle = place === 1 ? C.lime : racer.color;
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.fillStyle = place === 1 ? "#03080a" : racer.color;
      ctx.fillText(text, 0, 2);
      ctx.restore();
      continue;
    }
    const textX = lx + (isLeader ? 20 : 0);
    ctx.lineJoin = "round";
    ctx.lineWidth = 8;
    ctx.strokeStyle = "rgba(3, 7, 11, 0.88)";
    ctx.strokeText(text, textX, ly);
    ctx.fillStyle = racer.color;
    ctx.fillText(text, textX, ly);
    if (isLeader) {
      ctx.fillStyle = C.lime;
      ctx.strokeStyle = "rgba(3, 7, 11, 0.88)";
      ctx.lineWidth = 6;
      const kx = textX - tw / 2 - 22;
      ctx.beginPath();
      crown(ctx, kx, ly - 2, 14);
      ctx.stroke();
      crown(ctx, kx, ly - 2, 14);
    }
  }
  ctx.restore();
}

// ---------------------------------------------------------------------------------------------------------
// overlays

function paintTopShade(ctx: CanvasRenderingContext2D, h: number): void {
  // the header (down to y = 430) sits on an almost opaque band that fades out below it
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, "rgba(3, 7, 11, 0.97)");
  g.addColorStop(430 / h, "rgba(3, 7, 11, 0.93)");
  g.addColorStop(1, "rgba(3, 7, 11, 0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, FRAME_W, h);
  // the footer band (y > 1705) belongs to the brand: keep the course faint behind it
  const b = ctx.createLinearGradient(0, 1590, 0, FRAME_H);
  b.addColorStop(0, "rgba(3, 7, 11, 0)");
  b.addColorStop(0.36, "rgba(3, 7, 11, 0.9)");
  b.addColorStop(0.5, "rgba(3, 7, 11, 0.97)");
  b.addColorStop(1, "rgba(3, 7, 11, 0.98)");
  ctx.fillStyle = b;
  ctx.fillRect(0, 1590, FRAME_W, FRAME_H - 1590);
}

/** The question stays on screen the whole race, in the same place and size. */
function paintQuestion(ctx: CanvasRenderingContext2D, field: RaceField): void {
  ctx.save();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = C.ink;
  fitFont(ctx, hookLine(field), 900, 64, 980);
  ctx.fillText(hookLine(field), FRAME_W / 2, 196);
  ctx.restore();
}

/** Second line of the hook, until the race has a clear leader. */
function paintHook(ctx: CanvasRenderingContext2D, alpha: number): void {
  if (alpha <= 0) return;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = C.lime;
  fitFont(ctx, "pick yours now.", 900, 64, 980);
  ctx.fillText("pick yours now.", FRAME_W / 2, 276);
  ctx.fillStyle = C.muted;
  fitFont(ctx, HOOK_RULE, 600, 34, 940);
  ctx.fillText(HOOK_RULE, FRAME_W / 2, 350);
  ctx.restore();
}

/** One line under the hook that says what is going on. */
export const HOOK_RULE = "Real physics. The camera and the music follow the leader.";

/** "LABEL value" with a small-caps label and a bright number, anchored left or right. */
function counter(ctx: CanvasRenderingContext2D, label: string, value: string, x: number, y: number, align: "left" | "right"): void {
  ctx.save();
  ctx.textBaseline = "middle";
  ctx.font = `800 30px ${FONT}`;
  const lw = ctx.measureText(label).width;
  ctx.font = `800 36px ${FONT}`;
  const vw = ctx.measureText(value).width;
  const x0 = align === "left" ? x : x - (lw + 12 + vw);
  ctx.textAlign = "left";
  ctx.font = `800 30px ${FONT}`;
  ctx.fillStyle = C.muted;
  ctx.fillText(label, x0, y + 1);
  ctx.font = `800 36px ${FONT}`;
  ctx.fillStyle = C.ink;
  ctx.fillText(value, x0 + lw + 12, y);
  ctx.restore();
}

/**
 * The header once the race has a leader (under the question line): live counters (race clock and lead
 * changes, both frozen when the winner crosses), the leader's name and the theme now playing.
 */
function paintLeaderHeader(ctx: CanvasRenderingContext2D, story: RaceStory, field: RaceField, t: number, alpha: number): void {
  if (alpha <= 0) return;
  const leader = leaderAt(story.lead, t);
  if (leader < 0) return;
  const racer = field.racers[leader];
  const winT = story.winner >= 0 ? story.finishT[story.winner] : Infinity;
  const tc = Math.min(t, winT);
  const changes = story.lead.changes.filter((c) => c.t <= tc).length;
  const last = [...story.lead.changes].reverse().find((c) => c.t <= t);
  const since = last ? t - last.t : Infinity;
  const fresh = since < 1.3;
  const pop = fresh ? 1 + 0.22 * Math.max(0, 1 - since / 0.3) : 1;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  counter(ctx, "RACE", `${tc.toFixed(1)} s`, COURSE_L + 24, 266, "left");
  counter(ctx, "LEAD CHANGES", String(changes), COURSE_R - 24, 266, "right");
  ctx.save();
  ctx.translate(FRAME_W / 2, 338);
  ctx.scale(pop, pop);
  ctx.font = `900 74px ${FONT}`;
  ctx.shadowColor = rgba(racer.color, 0.55);
  ctx.shadowBlur = fresh ? 30 : 16;
  ctx.fillStyle = racer.color;
  ctx.fillText(racer.name, 18, 0);
  const nw = ctx.measureText(racer.name).width;
  ctx.shadowBlur = 0;
  ctx.fillStyle = C.lime;
  crown(ctx, 18 - nw / 2 - 40, -4, 22);
  ctx.restore();
  ctx.fillStyle = "rgba(244, 247, 250, 0.85)";
  const theme = `\u266A ${racer.theme.short}`;
  fitFont(ctx, theme, 600, 32, 900);
  ctx.fillText(theme, FRAME_W / 2, 402);
  ctx.restore();
}

function paintCountdown(ctx: CanvasRenderingContext2D, frame: number, releaseFrame: number): void {
  const marks = [
    { at: releaseFrame - 54, text: "3" },
    { at: releaseFrame - 36, text: "2" },
    { at: releaseFrame - 18, text: "1" },
    { at: releaseFrame, text: "GO!" },
  ];
  for (const m of marks) {
    const age = (frame - m.at) / RACE_FPS;
    const life = m.text === "GO!" ? 0.7 : 0.6;
    if (age < 0 || age > life) continue;
    const a = age < 0.08 ? age / 0.08 : 1 - Math.max(0, (age - life * 0.55) / (life * 0.45));
    const s = 0.7 + 0.3 * easeOutBack(age / 0.18);
    ctx.save();
    ctx.globalAlpha = clamp01(a);
    // between the hook and the balls, so the falling balls are never covered
    ctx.translate(FRAME_W / 2, 470);
    ctx.scale(s, s);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = `900 ${m.text === "GO!" ? 136 : 150}px ${FONT}`;
    ctx.lineWidth = 12;
    ctx.strokeStyle = "rgba(3, 7, 11, 0.9)";
    ctx.strokeText(m.text, 0, 0);
    ctx.fillStyle = m.text === "GO!" ? C.lime : C.ink;
    ctx.fillText(m.text, 0, 0);
    ctx.restore();
  }
}

function paintGate(ctx: CanvasRenderingContext2D, story: RaceStory, camY: number, frame: number): void {
  const open = (frame - story.releaseFrame) / RACE_FPS;
  if (open > 0.35) return;
  const y = story.course.startY + BALL_R + 9 - camY;
  const drop = open > 0 ? easeOut(open / 0.35) : 0;
  ctx.save();
  ctx.globalAlpha = 1 - drop;
  ctx.fillStyle = "#e5e7eb";
  const half = (COURSE_R - COURSE_L) / 2;
  // two halves swing away from the middle
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.translate(side < 0 ? COURSE_L : COURSE_R, y);
    ctx.rotate(side < 0 ? drop * 1.3 : -drop * 1.3);
    roundRect(ctx, side < 0 ? 0 : -half, -9, half, 18, 9);
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}

function paintMiniMap(ctx: CanvasRenderingContext2D, story: RaceStory, field: RaceField, t: number, camY: number, leader: number): void {
  const x = 32;
  const top = 412;
  const bottom = 1640;
  const w0 = story.course.startY - 60;
  const w1 = story.course.finishY;
  const map = (wy: number) => top + ((Math.max(w0, Math.min(w1, wy)) - w0) / (w1 - w0)) * (bottom - top);
  ctx.save();
  // track
  ctx.fillStyle = "rgba(158, 178, 196, 0.22)";
  roundRect(ctx, x - 4, top - 6, 8, bottom - top + 12, 4);
  ctx.fill();
  // section ticks
  ctx.fillStyle = "rgba(158, 178, 196, 0.5)";
  for (const s of story.course.sections) {
    if (s.name === "finish") continue;
    ctx.fillRect(x - 9, map(s.y0) - 1, 18, 2);
  }
  // camera window
  const c0 = map(camY);
  const c1 = map(camY + FRAME_H);
  ctx.strokeStyle = "rgba(200, 255, 0, 0.75)";
  ctx.lineWidth = 3;
  roundRect(ctx, x - 15, c0, 30, Math.max(12, c1 - c0), 8);
  ctx.stroke();
  // finish flag
  const fy = bottom + 26;
  for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) {
    ctx.fillStyle = (i + j) % 2 === 0 ? "#f8fafc" : "#111827";
    ctx.fillRect(x - 12 + i * 6, fy - 9 + j * 6, 6, 6);
  }
  // balls, leader last (on top)
  const order = Array.from({ length: story.n }, (_, r) => r).sort((a, b) => (a === leader ? 1 : b === leader ? -1 : 0));
  for (const r of order) {
    const done = t >= story.finishT[r];
    const wy = done ? w1 : sampleAt(story.trace.y[r], Math.max(0, t), story.trace.sampleHz);
    const yy = map(wy);
    const rad = r === leader ? 13 : 10;
    // a small sideways offset per racer, so a bunched pack still shows every colour
    const xx = x + (r - (story.n - 1) / 2) * 3.4;
    ctx.fillStyle = field.racers[r].color;
    ctx.beginPath();
    ctx.arc(xx, yy, rad, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = r === leader ? "#ffffff" : "rgba(3, 7, 11, 0.9)";
    ctx.lineWidth = r === leader ? 3 : 2;
    ctx.stroke();
  }
  ctx.restore();
}

function paintLeadCallout(ctx: CanvasRenderingContext2D, story: RaceStory, field: RaceField, t: number): void {
  const c = [...story.lead.changes].reverse().find((e) => e.t <= t && t - e.t < 1.5);
  if (!c) return;
  if (story.winner >= 0 && c.t >= story.finishT[story.winner] - 1e-9) return;
  const age = t - c.t;
  const a = age < 0.12 ? age / 0.12 : age > 1.15 ? 1 - (age - 1.15) / 0.35 : 1;
  const racer = field.racers[c.to];
  const text = `${racer.name} takes the lead!`;
  ctx.save();
  ctx.globalAlpha = clamp01(a);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const px = fitFont(ctx, text, 800, 40, 860);
  ctx.font = `800 ${px}px ${FONT}`;
  const w = ctx.measureText(text).width + 64;
  const y = 476 + (1 - easeOut(age / 0.2)) * -14;
  ctx.fillStyle = "rgba(3, 7, 11, 0.88)";
  roundRect(ctx, FRAME_W / 2 - w / 2, y - 34, w, 68, 34);
  ctx.fill();
  ctx.strokeStyle = racer.color;
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.fillStyle = racer.color;
  ctx.fillText(text, FRAME_W / 2, y + 2);
  ctx.restore();
}

function paintConfetti(ctx: CanvasRenderingContext2D, story: RaceStory, field: RaceField, t: number, camY: number): void {
  if (story.winner < 0) return;
  const t0 = story.finishT[story.winner];
  const age = t - t0;
  if (age < 0 || age > 2.6) return;
  const x0 = sampleAt(story.trace.x[story.winner], t0, story.trace.sampleHz);
  const y0 = story.course.finishY - camY;
  const colors = [field.racers[story.winner].color, C.lime, "#ffffff"];
  ctx.save();
  for (let k = 0; k < 90; k++) {
    // fixed pseudo-random spread per particle (golden-angle hashing, no RNG state)
    const h1 = (k * 0.618034) % 1;
    const h2 = (k * 0.414214 + 0.3) % 1;
    const ang = -Math.PI / 2 + (h1 - 0.5) * 2.4;
    const sp = 700 + h2 * 900;
    const px = x0 + Math.cos(ang) * sp * age;
    const py = y0 + Math.sin(ang) * sp * age + 0.5 * 1400 * age * age;
    const fade = 1 - age / 2.6;
    ctx.globalAlpha = clamp01(fade * 1.4);
    ctx.fillStyle = colors[k % 3];
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(k + age * (4 + h1 * 6));
    ctx.fillRect(-7, -4, 14, 8);
    ctx.restore();
  }
  ctx.restore();
}

function paintWinnerBanner(ctx: CanvasRenderingContext2D, story: RaceStory, field: RaceField, t: number, frame: number): void {
  if (story.winner < 0) return;
  const age = t - story.finishT[story.winner];
  if (age < 0 || frame >= story.resultsFrame + 6) return;
  const racer = field.racers[story.winner];
  const out = frame >= story.resultsFrame ? (frame - story.resultsFrame) / 6 : 0;
  const pop = easeOutBack(age / 0.35);
  ctx.save();
  ctx.globalAlpha = 1 - out;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "rgba(3, 7, 11, 0.8)";
  roundRect(ctx, 90, 440, 900, 330, 40);
  ctx.fill();
  ctx.strokeStyle = rgba(racer.color, 0.9);
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.font = `900 42px ${FONT}`;
  ctx.fillStyle = C.lime;
  spacedText(ctx, "WINNER", FRAME_W / 2, 508, 12);
  ctx.save();
  ctx.translate(FRAME_W / 2, 608);
  ctx.scale(pop, pop);
  ctx.shadowColor = rgba(racer.color, 0.7);
  ctx.shadowBlur = 40;
  ctx.fillStyle = racer.color;
  fitFont(ctx, racer.name, 900, 132, 820);
  ctx.fillText(racer.name, 0, 0);
  ctx.restore();
  ctx.font = `700 40px ${FONT}`;
  ctx.fillStyle = C.ink;
  const second = field.racers[story.order[1]];
  const by = `by ${story.margin.toFixed(2)} s over ${second.name}`;
  fitFont(ctx, story.margin < 0.2 ? `photo finish: ${by}` : by, 700, 40, 820);
  ctx.fillText(story.margin < 0.2 ? `photo finish: ${by}` : by, FRAME_W / 2, 710);
  ctx.restore();
}

function paintResults(ctx: CanvasRenderingContext2D, story: RaceStory, field: RaceField, frame: number): void {
  const local = frame - story.resultsFrame;
  if (local < 0) return;
  const appear = easeOut(local / 10);
  const top = 300;
  const bottom = 1540;
  ctx.save();
  ctx.globalAlpha = appear;
  ctx.fillStyle = "#04090e";
  roundRect(ctx, 48, top + (1 - appear) * 40, FRAME_W - 96, bottom - top, 34);
  ctx.fill();
  ctx.strokeStyle = "rgba(200, 255, 0, 0.45)";
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const win = field.racers[story.winner];
  ctx.font = `900 40px ${FONT}`;
  ctx.fillStyle = C.lime;
  spacedText(ctx, "FINAL ORDER", FRAME_W / 2, top + 70, 10);
  ctx.fillStyle = win.color;
  fitFont(ctx, `${win.name} wins!`, 900, 96, 900);
  ctx.fillText(`${win.name} wins!`, FRAME_W / 2, top + 160);

  const rowH = 128;
  const row0 = top + 270;
  story.order.forEach((r, i) => {
    const t = local - 8 - i * 6;
    if (t < 0) return;
    const a = easeOut(t / 8);
    const y = row0 + i * rowH + (1 - a) * 18;
    const racer = field.racers[r];
    ctx.save();
    ctx.globalAlpha = appear * a;
    // place
    ctx.fillStyle = i === 0 ? C.lime : "rgba(158, 178, 196, 0.22)";
    ctx.beginPath();
    ctx.arc(128, y, 38, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = i === 0 ? "#03080a" : C.ink;
    ctx.font = `900 44px ${FONT}`;
    ctx.textAlign = "center";
    ctx.fillText(String(i + 1), 128, y + 2);
    // ball
    const g = ctx.createRadialGradient(214, y - 10, 3, 222, y, 30);
    g.addColorStop(0, shade(racer.color, 0.5));
    g.addColorStop(1, racer.color);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(222, y, 28, 0, Math.PI * 2);
    ctx.fill();
    // name and time
    ctx.textAlign = "left";
    ctx.fillStyle = racer.color;
    ctx.font = `800 56px ${FONT}`;
    ctx.fillText(racer.name, 276, y + 2);
    ctx.textAlign = "right";
    ctx.fillStyle = i === 0 ? C.ink : C.muted;
    ctx.font = `${i === 0 ? 800 : 700} 46px ${FONT}`;
    const time = i === 0 ? `${story.finishT[r].toFixed(2)} s` : `+${(story.finishT[r] - story.finishT[story.winner]).toFixed(2)} s`;
    ctx.fillText(time, 990, y + 2);
    ctx.restore();
  });

  const tail = local - 8 - story.order.length * 6 - 6;
  if (tail >= 0) {
    const a = easeOut(tail / 10);
    ctx.globalAlpha = appear * a;
    ctx.textAlign = "center";
    ctx.fillStyle = C.lime;
    ctx.font = `900 58px ${FONT}`;
    ctx.fillText("just physics, pure luck", FRAME_W / 2, row0 + story.order.length * rowH + 30);
    ctx.fillStyle = C.muted;
    const changes = story.lead.changes.length;
    const note = `${changes} lead changes · real 2D physics (planck.js) · seed ${story.trace.seed}`;
    fitFont(ctx, note, 600, 32, 920);
    ctx.fillText(note, FRAME_W / 2, row0 + story.order.length * rowH + 104);
  }
  ctx.restore();
}

// ---------------------------------------------------------------------------------------------------------

/** Paints video frame `frame` of the race (frames past the scene hold the last scene frame). */
export function paintBallRace(ctx: CanvasRenderingContext2D, story: RaceStory, field: RaceField, frame: number): void {
  const f = Math.min(frame, story.sceneFrames - 1);
  const t = Math.max(0, raceTimeOf(f, story.releaseFrame));
  const tRaw = raceTimeOf(f, story.releaseFrame);
  const camY = story.cameraY[Math.min(f, story.cameraY.length - 1)];
  const prep = prepared(story);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  paintBackdrop(ctx, camY);
  paintSectionLabels(ctx, story, camY);
  paintGoo(ctx, story, camY, t);
  paintObstacles(ctx, story, camY, t, prep.hits);
  paintFinishLine(ctx, story, camY, t);
  paintGate(ctx, story, camY, f);

  const leader = tRaw > 0 ? leaderAt(story.lead, t) : -1;
  const views: BallView[] = [];
  // draw the leader last so it is never hidden
  const drawOrder = Array.from({ length: story.n }, (_, r) => r).sort((a, b) => (a === leader ? 1 : b === leader ? -1 : 0));
  for (const r of drawOrder) {
    const y = sampleAt(story.trace.y[r], t, story.trace.sampleHz) - camY;
    if (y < -BALL_R * 3 || y > FRAME_H + BALL_R * 3) continue;
    views.push(paintBall(ctx, story, field, r, t, camY, prep.ballContacts[r]));
  }
  paintConfetti(ctx, story, field, t, camY);
  paintWalls(ctx);
  paintLabels(ctx, story, field, views, leader, t);

  paintTopShade(ctx, 560);
  // the hook stays until the race has a clear leader, then the leader header takes over
  const hookEnd = Math.max(0.6, story.lead.first?.t ?? 0.6);
  paintQuestion(ctx, field);
  paintHook(ctx, 1 - clamp01((tRaw - hookEnd) / 0.25));
  paintLeaderHeader(ctx, story, field, t, clamp01((tRaw - hookEnd - 0.1) / 0.25));
  if (f < story.resultsFrame + 10) {
    ctx.save();
    ctx.globalAlpha = 1 - clamp01((f - story.resultsFrame) / 10);
    paintMiniMap(ctx, story, field, t, camY, leader);
    ctx.restore();
  }
  paintCountdown(ctx, f, story.releaseFrame);
  paintLeadCallout(ctx, story, field, t);
  paintWinnerBanner(ctx, story, field, t, f);
  paintResults(ctx, story, field, f);
}
