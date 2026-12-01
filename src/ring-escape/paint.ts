/**
 * Canvas painter for RingEscape. Pure function of (trace, frame): no state between frames.
 */
import {
  BALL_R,
  GAP,
  N_RINGS,
  RING_FPS,
  SCENE_FRAMES,
  escapeRuns,
  formatInt,
  gapAngle,
  ringRadius,
  ringsLeftAt,
  wrapAngle,
  type Escape,
  type RingTrace,
  type Run,
} from "./sim.ts";
import { theme } from "../theme.ts";

const FONT = `"${theme.fontFamily}", Inter, system-ui, sans-serif`;

export const W = 1080;
export const H = 1920;
export const CX = W / 2;
export const CY = 985;
export const MIN_UI_FONT_PX = 32;

export const COLORS = {
  bg: "#020407",
  ring: "232,240,255",
  active: "#ffffff",
  activeGlow: "rgba(125,249,255,0.95)",
  ball: "#c8ff00",
  ballGlow: "200,255,0",
  streak: "190,250,255",
  text: "#f4f7fb",
  lime: "#c8ff00",
} as const;

/** Camera: full view of all 3,000 rings for the hook, then a zoom onto the ball. */
export const INTRO = { holdFrames: 18, zoomFrames: 42 } as const;
export const Z0 = 2.3; // px per world unit while the ball is in the first rings
export const SMAX = 450; // the innermost ring is kept at most this many px in radius
export const ZOOM_TAU = 0.3; // s, camera smoothing
export const FULL_VIEW_ZOOM = 525 / ringRadius(N_RINGS - 1);

export type HudText = { text: string; size: number };

export type Camera = { zoom: Float64Array };

export function computeCamera(trace: RingTrace): Camera {
  const frames = trace.bx.length;
  const zoom = new Float64Array(frames);
  const k = 1 - Math.exp(-1 / (RING_FPS * ZOOM_TAU));
  let logz = Math.log(Z0);
  const phys = new Float64Array(frames);
  for (let f = 0; f < frames; f++) {
    const target = Math.min(Z0, SMAX / ringRadius(Math.min(trace.inner[f], N_RINGS - 1)));
    logz += (Math.log(target) - logz) * k;
    const r = Math.hypot(trace.bx[f], trace.by[f]) + BALL_R + 4;
    phys[f] = Math.min(Math.exp(logz), 505 / r);
  }
  for (let f = 0; f < frames; f++) {
    if (f < INTRO.holdFrames) zoom[f] = FULL_VIEW_ZOOM;
    else if (f < INTRO.holdFrames + INTRO.zoomFrames) {
      const u = (f - INTRO.holdFrames) / INTRO.zoomFrames;
      const e = u * u * (3 - 2 * u);
      zoom[f] = Math.exp(Math.log(FULL_VIEW_ZOOM) + (Math.log(phys[f]) - Math.log(FULL_VIEW_ZOOM)) * e);
    } else zoom[f] = phys[f];
  }
  return { zoom };
}

/** Deterministic hash -> [0, 1). */
function hash01(a: number, b: number): number {
  let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x632be5ab, 0xc2b2ae35);
  h ^= h >>> 15;
  h = Math.imul(h, 0x27d4eb2f);
  h ^= h >>> 13;
  return (h >>> 0) / 4294967296;
}

function lowerBound(escapes: readonly Escape[], t: number): number {
  let lo = 0;
  let hi = escapes.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (escapes[mid].t < t) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

export const STREAK_LIFE = 1.1;
export const STREAKS_PER_RING = 22;

/** Are the gaps around the ball lined up right now? Mean |offset| between neighbouring gaps. */
export function alignmentAt(trace: RingTrace, ring: number, t: number, span = 24): number {
  let sum = 0;
  let n = 0;
  for (let j = ring; j < Math.min(N_RINGS - 1, ring + span); j++) {
    sum += Math.abs(wrapAngle(gapAngle(trace, j + 1, t) - gapAngle(trace, j, t)));
    n++;
  }
  return n ? sum / n : 0;
}
export const ALIGNED_BELOW = 0.012; // rad

export type HudState = {
  t: number;
  left: number;
  escaped: number;
  nearMisses: number;
  hook: HudText;
  caption: HudText | null;
  stats: HudText;
  counter: HudText;
  counterLabel: HudText;
  lastEscapeAge: number;
};

export type Story = { runs: Run[]; biggest: Run; finalLeft: number };

export function storyOf(trace: RingTrace): Story {
  const runs = escapeRuns(trace.escapes);
  const biggest = runs.reduce((a, b) => (b.count > a.count ? b : a), { start: 0, end: 0, count: 0, firstRing: 0 });
  return { runs, biggest, finalLeft: ringsLeftAt(trace, SCENE_FRAMES / RING_FPS) };
}

export function hudState(trace: RingTrace, story: Story, frame: number): HudState {
  const t = frame / RING_FPS;
  const left = ringsLeftAt(trace, t);
  const escaped = N_RINGS - left;
  let nearMisses = 0;
  for (const b of trace.bounces) {
    if (b.t > t) break;
    if (b.nearMiss) nearMisses++;
  }
  const idx = lowerBound(trace.escapes, t + 1e-9);
  const lastEscapeAge = idx > 0 ? t - trace.escapes[idx - 1].t : Infinity;
  let caption: HudText | null = null;
  const endT = SCENE_FRAMES / RING_FPS;
  const big = story.biggest;
  const recentRun = story.runs.find((r) => t >= r.start && t <= r.end + 2.2 && r.count >= 10);
  // most recent near miss (edge hit or ball already in the gap)
  let lastNear = -Infinity;
  for (const b of trace.bounces) {
    if (b.t > t) break;
    if (b.nearMiss) lastNear = b.t;
  }
  const inner = trace.inner[Math.min(frame, trace.inner.length - 1)];
  if (t >= endT - 5.0 && !recentRun) {
    caption = { text: `${formatInt(left)} to go. keep watching?`, size: 54 };
  } else if (recentRun) {
    // count only the escapes of this run that have already happened
    let n = 0;
    let lastT = recentRun.start;
    for (const e of trace.escapes) {
      if (e.t > t) break;
      if (e.t >= recentRun.start && e.t <= recentRun.end) {
        n++;
        lastT = e.t;
      }
    }
    const dur = Math.max(lastT - recentRun.start, 1 / RING_FPS);
    caption = {
      text: recentRun === big ? `${n} rings in ${dur.toFixed(2)} s!` : `${n} in a row!`,
      size: recentRun === big ? 64 : 54,
    };
  } else if (t > 2 && alignmentAt(trace, inner, t) < ALIGNED_BELOW) {
    caption = { text: "the gaps are lining up…", size: 52 };
  } else if (t - lastNear < 0.7 && t > 2) {
    caption = { text: "so close", size: 52 };
  }
  return {
    t,
    left,
    escaped,
    nearMisses,
    hook: { text: "can it escape all 3,000?", size: 70 },
    caption,
    stats: { text: `escaped ${formatInt(escaped)}  ·  near misses ${nearMisses}`, size: 34 },
    counter: { text: String(left), size: 132 },
    counterLabel: { text: "rings left", size: 34 },
    lastEscapeAge,
  };
}

function drawRings(ctx: CanvasRenderingContext2D, trace: RingTrace, inner: number, t: number, z: number): void {
  const s = z; // screen px between neighbouring rings
  const maxR = Math.hypot(CX, Math.max(CY, H - CY)) + 6;
  let jEnd = inner + 1;
  while (jEnd < N_RINGS && ringRadius(jEnd) * z < maxR) jEnd++;
  const half = GAP / 2;
  const lw = s >= 2 ? 1.15 : Math.max(0.55, 0.62 * s + 0.3);
  // when rings are denser than a pixel, the union of all strokes fills: keep the field a soft silver
  const alpha = s >= 2 ? 0.6 : Math.max(0.3, 0.6 - 0.2 * (2 - s));
  ctx.lineWidth = lw;
  // cool white near the ball, drifting to ice blue and violet towards the rim of the field
  const outer = Math.max(200, ringRadius(Math.min(jEnd, N_RINGS - 1)) * z);
  const grad = ctx.createRadialGradient(CX, CY, ringRadius(inner) * z, CX, CY, Math.min(outer, 1150));
  grad.addColorStop(0, `rgba(240,248,255,${alpha.toFixed(3)})`);
  grad.addColorStop(0.45, `rgba(150,215,255,${(alpha * 0.9).toFixed(3)})`);
  grad.addColorStop(1, `rgba(150,120,255,${(alpha * 0.8).toFixed(3)})`);
  ctx.strokeStyle = grad;
  ctx.beginPath();
  for (let j = inner + 1; j < jEnd; j++) {
    const R = ringRadius(j) * z;
    const g = gapAngle(trace, j, t);
    const a0 = g + half;
    ctx.moveTo(CX + R * Math.cos(a0), CY + R * Math.sin(a0));
    ctx.arc(CX, CY, R, a0, a0 + Math.PI * 2 - GAP);
  }
  ctx.stroke();
}

function drawActiveRing(ctx: CanvasRenderingContext2D, trace: RingTrace, inner: number, t: number, z: number, flash: number): void {
  if (inner >= N_RINGS) return;
  const R = ringRadius(inner) * z;
  const g = gapAngle(trace, inner, t);
  const half = GAP / 2;
  const a0 = g + half;
  const a1 = a0 + Math.PI * 2 - GAP;
  ctx.save();
  ctx.lineCap = "round";
  ctx.shadowColor = COLORS.activeGlow;
  ctx.shadowBlur = 26 + 20 * flash;
  ctx.strokeStyle = `rgba(125,249,255,${(0.55 + 0.3 * flash).toFixed(3)})`;
  ctx.lineWidth = 9;
  ctx.beginPath();
  ctx.arc(CX, CY, R, a0, a1);
  ctx.stroke();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = COLORS.active;
  ctx.lineWidth = 3.2;
  ctx.beginPath();
  ctx.arc(CX, CY, R, a0, a1);
  ctx.stroke();
  // the crack: two bright tips
  for (const e of [a0, a1]) {
    const x = CX + R * Math.cos(e);
    const y = CY + R * Math.sin(e);
    const grd = ctx.createRadialGradient(x, y, 0, x, y, 16);
    grd.addColorStop(0, "rgba(255,255,255,0.95)");
    grd.addColorStop(1, "rgba(125,249,255,0)");
    ctx.fillStyle = grd;
    ctx.beginPath();
    ctx.arc(x, y, 16, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawShatters(ctx: CanvasRenderingContext2D, trace: RingTrace, t: number, z: number): number {
  const i0 = lowerBound(trace.escapes, t - STREAK_LIFE);
  const i1 = lowerBound(trace.escapes, t + 1e-9);
  const n = i1 - i0;
  if (n <= 0) return 0;
  // fewer streaks per ring when hundreds break at once (keeps the frame readable and fast)
  const per = Math.max(4, Math.min(STREAKS_PER_RING, Math.round(2600 / n)));
  const buckets = 6;
  const paths: Path2D[] = Array.from({ length: buckets }, () => new Path2D());
  const flashes = new Path2D();
  let flashCount = 0;
  for (let i = i0; i < i1; i++) {
    const e = trace.escapes[i];
    const age = t - e.t;
    const R = ringRadius(e.ring);
    const g = gapAngle(trace, e.ring, e.t);
    if (age < 0.16 && i1 - i < 14) {
      // the ring itself flashes and swells for a moment
      const rr = (R + 60 * age) * z;
      flashes.moveTo(CX + rr * Math.cos(g + GAP / 2), CY + rr * Math.sin(g + GAP / 2));
      flashes.arc(CX, CY, rr, g + GAP / 2, g + Math.PI * 2 - GAP / 2);
      flashCount++;
    }
    const life = age / STREAK_LIFE;
    const b = Math.min(buckets - 1, Math.floor(life * buckets));
    for (let s = 0; s < per; s++) {
      const u = hash01(e.ring, s * 3 + 1);
      const ang = g + GAP / 2 + u * (Math.PI * 2 - GAP);
      const speed = 160 + 520 * hash01(e.ring, s * 3 + 2); // world units / s
      const drift = (hash01(e.ring, s * 3 + 3) - 0.5) * 0.5; // rad / s tangential wobble
      const dist = speed * age * (1 - 0.35 * life);
      const len = (10 + 0.09 * speed) * (1 - life * 0.6);
      const a = ang + drift * age;
      const r0 = (R + dist) * z;
      const r1 = (R + dist + len) * z;
      paths[b].moveTo(CX + r0 * Math.cos(a), CY + r0 * Math.sin(a));
      paths[b].lineTo(CX + r1 * Math.cos(a), CY + r1 * Math.sin(a));
    }
  }
  ctx.save();
  ctx.lineCap = "round";
  if (flashCount > 0) {
    ctx.strokeStyle = "rgba(220,255,255,0.85)";
    ctx.lineWidth = 2.4;
    ctx.shadowColor = COLORS.activeGlow;
    ctx.shadowBlur = 18;
    ctx.stroke(flashes);
    ctx.shadowBlur = 0;
  }
  for (let b = 0; b < buckets; b++) {
    const fade = 1 - (b + 0.5) / buckets;
    ctx.strokeStyle = `rgba(${COLORS.streak},${(0.95 * fade).toFixed(3)})`;
    ctx.lineWidth = 2.6 * (0.5 + 0.5 * fade);
    ctx.stroke(paths[b]);
  }
  ctx.restore();
  return n;
}

function drawBall(ctx: CanvasRenderingContext2D, trace: RingTrace, frame: number, z: number): void {
  const sx = (f: number) => CX + trace.bx[f] * z;
  const sy = (f: number) => CY + trace.by[f] * z;
  // short trail from the previous frames
  ctx.save();
  ctx.lineCap = "round";
  for (let k = 6; k >= 1; k--) {
    const f0 = frame - k;
    if (f0 < 0) continue;
    const a = (1 - k / 7) * 0.55;
    ctx.strokeStyle = `rgba(${COLORS.ballGlow},${a.toFixed(3)})`;
    ctx.lineWidth = Math.max(2, BALL_R * z * 1.6) * (1 - k / 9);
    ctx.beginPath();
    ctx.moveTo(sx(f0), sy(f0));
    ctx.lineTo(sx(f0 + 1), sy(f0 + 1));
    ctx.stroke();
  }
  const x = sx(frame);
  const y = sy(frame);
  const core = Math.max(6, BALL_R * z);
  const glowR = core * 4.2 + 10;
  const grd = ctx.createRadialGradient(x, y, 0, x, y, glowR);
  grd.addColorStop(0, `rgba(${COLORS.ballGlow},0.85)`);
  grd.addColorStop(0.3, `rgba(${COLORS.ballGlow},0.32)`);
  grd.addColorStop(1, `rgba(${COLORS.ballGlow},0)`);
  ctx.fillStyle = grd;
  ctx.beginPath();
  ctx.arc(x, y, glowR, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = COLORS.ball;
  ctx.beginPath();
  ctx.arc(x, y, core, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "rgba(255,255,255,0.9)";
  ctx.beginPath();
  ctx.arc(x - core * 0.25, y - core * 0.25, core * 0.45, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawBounceFlashes(ctx: CanvasRenderingContext2D, trace: RingTrace, t: number, z: number): void {
  ctx.save();
  for (let i = trace.bounces.length - 1; i >= 0; i--) {
    const b = trace.bounces[i];
    if (b.t > t) continue;
    const age = t - b.t;
    if (age > 0.25) break;
    const r = Math.hypot(b.x, b.y);
    const R = ringRadius(b.ring);
    const px = CX + (b.x / r) * R * z;
    const py = CY + (b.y / r) * R * z;
    const k = 1 - age / 0.25;
    const rad = 10 + 34 * (1 - k);
    const grd = ctx.createRadialGradient(px, py, 0, px, py, rad);
    const col = b.nearMiss ? "255,120,140" : "200,255,0";
    grd.addColorStop(0, `rgba(${col},${(0.8 * k).toFixed(3)})`);
    grd.addColorStop(1, `rgba(${col},0)`);
    ctx.fillStyle = grd;
    ctx.beginPath();
    ctx.arc(px, py, rad, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function text(ctx: CanvasRenderingContext2D, t: HudText, x: number, y: number, weight: number, color: string, alpha = 1): void {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.font = `${weight} ${t.size}px ${FONT}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineWidth = Math.max(6, t.size * 0.14);
  ctx.strokeStyle = "rgba(2,4,7,0.88)";
  ctx.lineJoin = "round";
  ctx.strokeText(t.text, x, y);
  ctx.fillStyle = color;
  ctx.fillText(t.text, x, y);
  ctx.restore();
}

export function paintRingEscape(ctx: CanvasRenderingContext2D, trace: RingTrace, camera: Camera, story: Story, frame: number): void {
  const f = Math.max(0, Math.min(frame, trace.bx.length - 1));
  const t = f / RING_FPS;
  const z = camera.zoom[f];
  const inner = trace.inner[f];
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = COLORS.bg;
  ctx.fillRect(0, 0, W, H);
  // soft vignette glow behind the centre
  const bgGrad = ctx.createRadialGradient(CX, CY, 0, CX, CY, 900);
  bgGrad.addColorStop(0, "rgba(40,70,90,0.35)");
  bgGrad.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, W, H);

  drawRings(ctx, trace, inner, t, z);
  const hud = hudState(trace, story, f);
  const flash = Math.max(0, 1 - hud.lastEscapeAge / 0.6);
  drawShatters(ctx, trace, t, z);
  drawActiveRing(ctx, trace, inner, t, z, flash);

  // counter in the middle, under the ball
  const pulse = 1 + 0.12 * Math.max(0, 1 - hud.lastEscapeAge / 0.25);
  const counterColor = flash > 0 ? mix("#f4f7fb", COLORS.lime, flash) : COLORS.text;
  ctx.save();
  ctx.translate(CX, CY - 8);
  ctx.scale(pulse, pulse);
  text(ctx, hud.counter, 0, 0, 900, counterColor, 0.92);
  ctx.restore();
  text(ctx, hud.counterLabel, CX, CY + 72, 700, "rgba(244,247,251,0.85)", 0.9);

  drawBounceFlashes(ctx, trace, t, z);
  drawBall(ctx, trace, f, z);

  // HUD
  text(ctx, hud.hook, CX, 262, 900, COLORS.text);
  text(ctx, hud.stats, CX, 1672, 700, "rgba(244,247,251,0.9)");
  if (hud.caption) text(ctx, hud.caption, CX, 1560, 900, COLORS.lime);
}

function mix(a: string, b: string, u: number): string {
  const pa = [1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16));
  const pb = [1, 3, 5].map((i) => parseInt(b.slice(i, i + 2), 16));
  const c = pa.map((v, i) => Math.round(v + (pb[i] - v) * u));
  return `rgb(${c[0]},${c[1]},${c[2]})`;
}
