/**
 * Canvas painter for RingEscape2. Pure function of (trace, frame): no state between frames.
 * The look: pure black, thin crisp white rings, a soft white glow only on the innermost ring, a small
 * glowing lime ball, a clean white counter, and rings that break into fine light lines flying outward.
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
  ringRadiusAt,
  ringsLeftAt,
  wrapAngle,
  type Escape,
  type RingTrace,
  type Run,
} from "./sim.ts";
import { theme } from "../theme.ts";

const FONT = `"${theme.fontFamily}", Inter, system-ui, sans-serif`;
const TAU = Math.PI * 2;

export const W = 1080;
export const H = 1920;
export const CX = W / 2;
export const CY = 975;
export const MIN_UI_FONT_PX = 32;
const MAX_R = Math.hypot(CX, Math.max(CY, H - CY)) + 8;

export const BALL_RGB = "200,255,0"; // Oyren lime

export type HudText = { text: string; size: number };

/** Deterministic hash -> [0, 1). */
export function hash01(a: number, b: number): number {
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

/** Angular offset (rad) between the gap of the innermost ring and the gap of the ring behind it. */
export function wedgeOffsetAt(trace: RingTrace, ring: number, t: number): number {
  if (ring + 1 >= N_RINGS) return 0;
  return Math.abs(wrapAngle(gapAngle(trace, ring + 1, t) - gapAngle(trace, ring, t)));
}

export type Story = {
  runs: Run[];
  biggest: Run;
  finalLeft: number;
  /** Per scene frame: 1 when "the gaps are lining up" is on screen (see storyOf). */
  liningUp: Uint8Array;
};

/** "the gaps are lining up" shows only when the innermost two gaps overlap this much... */
export const LINING_UP_OFFSET = GAP * 0.8;
/** ...and only for stretches that stay on screen at least this long (no flicker). */
export const LINING_UP_MIN_SECONDS = 0.5;

export function storyOf(trace: RingTrace): Story {
  const runs = escapeRuns(trace.escapes);
  const biggest = runs.reduce((a, b) => (b.count > a.count ? b : a), { start: 0, end: 0, count: 0, firstRing: 0 });
  const story: Story = { runs, biggest, finalLeft: ringsLeftAt(trace, SCENE_FRAMES / RING_FPS), liningUp: new Uint8Array(SCENE_FRAMES + 1) };
  const endT = SCENE_FRAMES / RING_FPS;
  const frames = Math.min(SCENE_FRAMES, trace.inner.length - 1);
  for (let f = 0; f <= frames; f++) {
    const t = f / RING_FPS;
    story.liningUp[f] =
      t > 1.5 && t < endT - END_CAPTION_SECONDS && !runCaptionAt(trace, story, t) && wedgeOffsetAt(trace, trace.inner[f], t) < LINING_UP_OFFSET ? 1 : 0;
  }
  const minFrames = Math.round(LINING_UP_MIN_SECONDS * RING_FPS);
  for (let f = 0; f <= frames; ) {
    if (!story.liningUp[f]) {
      f++;
      continue;
    }
    let g = f;
    while (g <= frames && story.liningUp[g]) g++;
    if (g - f < minFrames) story.liningUp.fill(0, f, g);
    f = g;
  }
  return story;
}

export type HudState = {
  t: number;
  left: number;
  hook: HudText;
  counter: HudText;
  caption: HudText | null;
  lastEscapeAge: number;
};

/** A run gets a caption once this many of its rings have broken. */
export const RUN_CAPTION_MIN = 5;
/** How long a run's caption stays up after its last ring breaks (s). */
export const RUN_CAPTION_HOLD = 2.0;
/** The closing caption ("2,394 to go") takes the last this-many seconds of the scene. */
export const END_CAPTION_SECONDS = 4.5;

/**
 * The run caption at time t, counted only from escapes that have already happened: "37 in a row" while a
 * run goes on (and after a small one), "543 rings in 1.8 s" once the biggest run is over.
 */
export function runCaptionAt(trace: RingTrace, story: Story, t: number): HudText | null {
  // the latest run that has started (a new run replaces the caption of the one before)
  let run: Run | null = null;
  for (let i = story.runs.length - 1; i >= 0; i--) {
    if (story.runs[i].start <= t) {
      run = story.runs[i];
      break;
    }
  }
  if (!run || t > run.end + RUN_CAPTION_HOLD) return null;
  let n = 0;
  for (let i = lowerBound(trace.escapes, run.start); i < trace.escapes.length; i++) {
    const e = trace.escapes[i];
    if (e.t > t || e.t > run.end) break;
    n++;
  }
  if (n < RUN_CAPTION_MIN) return null;
  if (t > run.end && run === story.biggest) {
    return { text: `${formatInt(run.count)} rings in ${(run.end - run.start).toFixed(1)} s`, size: 50 };
  }
  return { text: `${formatInt(n)} in a row`, size: 46 };
}

export function hudState(trace: RingTrace, story: Story, frame: number): HudState {
  const t = frame / RING_FPS;
  const left = ringsLeftAt(trace, t);
  const idx = lowerBound(trace.escapes, t + 1e-9);
  const lastEscapeAge = idx > 0 ? t - trace.escapes[idx - 1].t : Infinity;
  const endT = SCENE_FRAMES / RING_FPS;
  let caption = runCaptionAt(trace, story, t);
  if (!caption && t >= endT - END_CAPTION_SECONDS) {
    caption = { text: `${formatInt(left)} to go`, size: 50 };
  } else if (!caption && story.liningUp[Math.min(frame, SCENE_FRAMES)]) {
    caption = { text: "the gaps are lining up", size: 40 };
  }
  return {
    t,
    left,
    hook: { text: "can it escape all 3,000?", size: 60 },
    counter: { text: String(left), size: 118 },
    caption,
    lastEscapeAge,
  };
}

// ---------------------------------------------------------------------------------------------------

function drawRings(ctx: CanvasRenderingContext2D, trace: RingTrace, inner: number, c: number, t: number): void {
  const half = GAP / 2;
  const grad = ctx.createRadialGradient(CX, CY, ringRadiusAt(inner, c), CX, CY, MAX_R);
  grad.addColorStop(0, "rgba(255,255,255,1)");
  grad.addColorStop(0.3, "rgba(246,248,252,0.9)");
  grad.addColorStop(1, "rgba(228,232,240,0.62)");
  ctx.save();
  ctx.strokeStyle = grad;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  for (let j = inner + 1; j < N_RINGS; j++) {
    const R = ringRadiusAt(j, c);
    if (R > MAX_R) break;
    const a0 = gapAngle(trace, j, t) + half;
    ctx.moveTo(CX + R * Math.cos(a0), CY + R * Math.sin(a0));
    ctx.arc(CX, CY, R, a0, a0 + TAU - GAP);
  }
  ctx.stroke();
  ctx.restore();
}

function drawInnerRing(ctx: CanvasRenderingContext2D, trace: RingTrace, inner: number, c: number, t: number, flash: number): void {
  if (inner >= N_RINGS) return;
  const R = ringRadiusAt(inner, c);
  const a0 = gapAngle(trace, inner, t) + GAP / 2;
  const a1 = a0 + TAU - GAP;
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  // light spilling onto the rings just outside (and a breath of it inside)
  const spill = ctx.createRadialGradient(CX, CY, R - 26, CX, CY, R + 90);
  const s0 = 0.16 + 0.14 * flash;
  spill.addColorStop(0, "rgba(255,255,255,0)");
  spill.addColorStop(0.2, `rgba(255,255,255,${(s0 * 0.9).toFixed(3)})`);
  spill.addColorStop(0.3, `rgba(255,255,255,${s0.toFixed(3)})`);
  spill.addColorStop(0.55, `rgba(255,255,255,${(s0 * 0.35).toFixed(3)})`);
  spill.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = spill;
  ctx.beginPath();
  ctx.moveTo(CX, CY);
  ctx.arc(CX, CY, R + 90, a0 - 0.06, a1 + 0.06);
  ctx.closePath();
  ctx.fill();
  ctx.lineCap = "round";
  // soft halo: a wide blurred stroke, brighter for a moment after an escape
  ctx.shadowColor = "rgba(255,255,255,0.95)";
  ctx.shadowBlur = 40 + 20 * flash;
  ctx.strokeStyle = `rgba(255,255,255,${(0.3 + 0.2 * flash).toFixed(3)})`;
  ctx.lineWidth = 14;
  ctx.beginPath();
  ctx.arc(CX, CY, R + 2, a0, a1);
  ctx.stroke();
  ctx.shadowBlur = 12;
  ctx.strokeStyle = `rgba(255,255,255,${(0.35 + 0.2 * flash).toFixed(3)})`;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(CX, CY, R, a0, a1);
  ctx.stroke();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = "rgba(255,255,255,0.95)";
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.arc(CX, CY, R, a0, a1);
  ctx.stroke();
  ctx.restore();
}

/** Fine light dust just inside the glowing ring (turns with it, twinkles). */
function drawDust(ctx: CanvasRenderingContext2D, trace: RingTrace, inner: number, c: number, t: number): void {
  if (inner >= N_RINGS) return;
  const R = ringRadiusAt(inner, c);
  const g = gapAngle(trace, inner, t);
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  ctx.fillStyle = "#ffffff";
  for (let i = 0; i < 260; i++) {
    const u = hash01(i, 11);
    const depth = 3 + 46 * hash01(i, 12) ** 2;
    const a = g + GAP / 2 + u * (TAU - GAP) + 0.05 * Math.sin(t * (0.6 + hash01(i, 13)) + i);
    const tw = 0.5 + 0.5 * Math.sin(t * (1.5 + 2.5 * hash01(i, 14)) + 6.28 * hash01(i, 15));
    ctx.globalAlpha = (0.12 + 0.5 * tw) * (1 - depth / 52);
    const rr = R - depth;
    const s = 0.8 + 1.0 * hash01(i, 16);
    ctx.fillRect(CX + rr * Math.cos(a) - s / 2, CY + rr * Math.sin(a) - s / 2, s, s);
  }
  ctx.restore();
}

export const SHATTER_LIFE = 0.55;
/** Light lines on screen at once, shared by every ring that broke in the last SHATTER_LIFE seconds. */
export const STREAK_BUDGET = 1100;
export const STREAKS_PER_RING_MAX = 64;
const AGE_BUCKETS = 6;
/** A light line is drawn tail to head in SEGMENTS pieces of rising brightness (a cheap gradient). */
const SEGMENTS = 4;
const SEGMENT_ALPHA = [0.12, 0.3, 0.6, 1];

/** How many light lines each broken ring gets when `live` rings broke in the last SHATTER_LIFE s. */
export function streaksPerRing(live: number): number {
  if (live <= 0) return 0;
  return Math.max(3, Math.min(STREAKS_PER_RING_MAX, Math.round(STREAK_BUDGET / live)));
}

/**
 * Broken rings: each ring breaks into fine light lines that fly straight outward from where it was,
 * slow down, and fade within SHATTER_LIFE. Each line is a motion streak (longer when faster) with a
 * bright head and a soft tail; all lines of one age share a few strokes, so a big run stays cheap.
 * The lines are only drawn outside the glowing ring (`rInner`): inside it stays dark around the counter.
 */
function drawShatters(ctx: CanvasRenderingContext2D, trace: RingTrace, t: number, rInner: number): void {
  const i0 = lowerBound(trace.escapes, t - SHATTER_LIFE);
  const i1 = lowerBound(trace.escapes, t + 1e-9);
  const n = i1 - i0;
  if (n <= 0) return;
  const per = streaksPerRing(n);
  const paths: Path2D[][] = Array.from({ length: AGE_BUCKETS }, () => Array.from({ length: SEGMENTS }, () => new Path2D()));
  const ripple = new Path2D();
  for (let i = i0; i < i1; i++) {
    const e = trace.escapes[i];
    const age = t - e.t;
    const life = age / SHATTER_LIFE;
    const g = gapAngle(trace, e.ring, e.t);
    if (age < 0.14 && i1 - i <= 3) {
      // the ring itself, for a blink: a thin arc swelling outward as it lets go
      const rr = e.r + 120 * age;
      ripple.moveTo(CX + rr * Math.cos(g + GAP / 2), CY + rr * Math.sin(g + GAP / 2));
      ripple.arc(CX, CY, rr, g + GAP / 2, g + TAU - GAP / 2);
    }
    const b = Math.min(AGE_BUCKETS - 1, Math.floor(life * AGE_BUCKETS));
    for (let s = 0; s < per; s++) {
      const a = g + GAP / 2 + hash01(e.ring, s * 3 + 1) * (TAU - GAP);
      const speed = 340 + 1700 * hash01(e.ring, s * 3 + 2) ** 2; // px/s
      const head = e.r + speed * age * (1 - 0.45 * life);
      if (head < rInner) continue;
      const len = Math.min(head - e.r, 0.13 * speed * (0.6 + life));
      if (len < 2) continue;
      const tail = head - len;
      if (tail > MAX_R) continue;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      for (let k = 0; k < SEGMENTS; k++) {
        const ra = tail + (len * k) / SEGMENTS;
        const rb = tail + (len * (k + 1)) / SEGMENTS;
        paths[b][k].moveTo(CX + ra * ca, CY + ra * sa);
        paths[b][k].lineTo(CX + rb * ca, CY + rb * sa);
      }
    }
  }
  ctx.save();
  ctx.beginPath();
  ctx.arc(CX, CY, MAX_R + 40, 0, TAU);
  ctx.arc(CX, CY, rInner, 0, TAU, true);
  ctx.clip();
  ctx.globalCompositeOperation = "lighter";
  ctx.lineCap = "butt";
  ctx.strokeStyle = "rgba(255,255,255,0.42)";
  ctx.lineWidth = 1.4;
  ctx.stroke(ripple);
  // fewer, brighter lines when only a ring or two broke; dimmer ones when hundreds did
  const density = Math.min(1, Math.sqrt(150 / Math.max(1, per * n)));
  for (let b = 0; b < AGE_BUCKETS; b++) {
    const fade = (1 - (b + 0.5) / AGE_BUCKETS) ** 1.5;
    for (let k = 0; k < SEGMENTS; k++) {
      const a = 0.9 * fade * SEGMENT_ALPHA[k] * (0.55 + 0.45 * density);
      // a faint wide pass for the glow, then the fine line
      ctx.strokeStyle = `rgba(255,255,255,${(0.16 * a).toFixed(4)})`;
      ctx.lineWidth = 4;
      ctx.stroke(paths[b][k]);
      ctx.strokeStyle = `rgba(255,255,255,${a.toFixed(4)})`;
      ctx.lineWidth = 1.1;
      ctx.stroke(paths[b][k]);
    }
  }
  ctx.restore();
}

function drawBounceGlints(ctx: CanvasRenderingContext2D, trace: RingTrace, t: number): void {
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  for (let i = trace.bounces.length - 1; i >= 0; i--) {
    const b = trace.bounces[i];
    if (b.t > t) continue;
    const age = t - b.t;
    if (age > 0.35) break;
    const r = Math.hypot(b.x, b.y);
    const R = r + BALL_R;
    const px = CX + (b.x / r) * R;
    const py = CY + (b.y / r) * R;
    const k = 1 - age / 0.35;
    const rad = 14 + 26 * (1 - k);
    const grd = ctx.createRadialGradient(px, py, 0, px, py, rad);
    grd.addColorStop(0, `rgba(255,255,255,${(0.55 * k * k).toFixed(3)})`);
    grd.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = grd;
    ctx.beginPath();
    ctx.arc(px, py, rad, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
}

function drawBall(ctx: CanvasRenderingContext2D, trace: RingTrace, frame: number): void {
  const sx = (f: number) => CX + trace.bx[f];
  const sy = (f: number) => CY + trace.by[f];
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  ctx.lineCap = "round";
  for (let k = 5; k >= 1; k--) {
    const f0 = frame - k;
    if (f0 < 0) continue;
    const a = (1 - k / 6) * 0.22;
    ctx.strokeStyle = `rgba(${BALL_RGB},${a.toFixed(3)})`;
    ctx.lineWidth = BALL_R * 1.6 * (1 - k / 7);
    ctx.beginPath();
    ctx.moveTo(sx(f0), sy(f0));
    ctx.lineTo(sx(f0 + 1), sy(f0 + 1));
    ctx.stroke();
  }
  const x = sx(frame);
  const y = sy(frame);
  const glowR = 46;
  const grd = ctx.createRadialGradient(x, y, 0, x, y, glowR);
  grd.addColorStop(0, `rgba(${BALL_RGB},0.55)`);
  grd.addColorStop(0.18, `rgba(${BALL_RGB},0.3)`);
  grd.addColorStop(0.5, `rgba(${BALL_RGB},0.08)`);
  grd.addColorStop(1, `rgba(${BALL_RGB},0)`);
  ctx.fillStyle = grd;
  ctx.beginPath();
  ctx.arc(x, y, glowR, 0, TAU);
  ctx.fill();
  ctx.globalCompositeOperation = "source-over";
  const core = ctx.createRadialGradient(x, y, 0, x, y, BALL_R);
  core.addColorStop(0, "#fbffe8");
  core.addColorStop(0.45, "#e2ff6a");
  core.addColorStop(1, `rgb(${BALL_RGB})`);
  ctx.fillStyle = core;
  ctx.beginPath();
  ctx.arc(x, y, BALL_R, 0, TAU);
  ctx.fill();
  ctx.restore();
}

function text(ctx: CanvasRenderingContext2D, t: HudText, x: number, y: number, weight: number, color: string, alpha = 1): void {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.font = `${weight} ${t.size}px ${FONT}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.shadowColor = "rgba(0,0,0,0.9)";
  ctx.shadowBlur = 18;
  ctx.fillStyle = color;
  ctx.fillText(t.text, x, y);
  ctx.shadowBlur = 0;
  ctx.fillText(t.text, x, y);
  ctx.restore();
}

/** Black fades at the top and bottom so the words sit on clean space. */
function drawFades(ctx: CanvasRenderingContext2D): void {
  const top = ctx.createLinearGradient(0, 0, 0, 470);
  top.addColorStop(0, "rgba(0,0,0,0.97)");
  top.addColorStop(0.45, "rgba(0,0,0,0.8)");
  top.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = top;
  ctx.fillRect(0, 0, W, 470);
  const bot = ctx.createLinearGradient(0, 1480, 0, H);
  bot.addColorStop(0, "rgba(0,0,0,0)");
  bot.addColorStop(0.5, "rgba(0,0,0,0.78)");
  bot.addColorStop(1, "rgba(0,0,0,0.97)");
  ctx.fillStyle = bot;
  ctx.fillRect(0, 1480, W, H - 1480);
}

export function paintRingEscape2(ctx: CanvasRenderingContext2D, trace: RingTrace, story: Story, frame: number): void {
  const f = Math.max(0, Math.min(frame, trace.bx.length - 1));
  const t = f / RING_FPS;
  const inner = trace.inner[f];
  const c = trace.coll[f];
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = "source-over";
  ctx.fillStyle = "#000000";
  ctx.fillRect(0, 0, W, H);

  const hud = hudState(trace, story, f);
  const flash = Math.max(0, 1 - hud.lastEscapeAge / 0.5);
  drawRings(ctx, trace, inner, c, t);
  drawShatters(ctx, trace, t, inner < N_RINGS ? ringRadiusAt(inner, c) : 0);
  drawDust(ctx, trace, inner, c, t);
  drawInnerRing(ctx, trace, inner, c, t, flash);
  drawBounceGlints(ctx, trace, t);

  // counter in the centre, under the ball
  const pulse = 1 + 0.05 * Math.max(0, 1 - hud.lastEscapeAge / 0.2);
  ctx.save();
  ctx.translate(CX, CY + 4);
  ctx.scale(pulse, pulse);
  text(ctx, hud.counter, 0, 0, 800, "#ffffff", 0.96);
  ctx.restore();

  drawBall(ctx, trace, f);
  drawFades(ctx);
  text(ctx, hud.hook, CX, 232, 700, "#ffffff");
  if (hud.caption) text(ctx, hud.caption, CX, 1640, 700, "rgba(255,255,255,0.94)");
}
