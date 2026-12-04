/**
 * Canvas painter for the ring escape, version 3. Pure function of (trace, story, frame): no state between
 * frames. The drawing is version 2's (src/ring-escape-2/paint.ts): pure black, thin crisp rings, a soft glow
 * on the innermost ring with fine dust inside it, one small glowing ball, a clean white counter, and rings
 * that break into fine light lines flying outward. Here the colours, the ring count and the field's numbers
 * come from the look and the trace, and the scene length from the take.
 *
 * Captions (every one true when it shows): the hook names the real ring count; "N in a row" counts the
 * escapes of a run that have happened; after the biggest run "N rings in X s"; "so close" right after a
 * bounce that really grazed the gap of the innermost ring; "the gaps are lining up" only while the two
 * innermost gaps really overlap; at the end "all N escaped" or "N to go".
 */
import { theme } from "../theme.ts";
import { hookText, rgbOf, type Look } from "./looks.ts";
import { isNearMiss } from "./search.ts";
import { formatInt, gapAngleOf, ringsLeft, runsOf, wrapAngle, type Escape, type RingTrace, type Run } from "./sim.ts";

const FONT = `"${theme.fontFamily}", Inter, system-ui, sans-serif`;
const TAU = Math.PI * 2;

export const W = 1080;
export const H = 1920;
export const CX = W / 2;
export const CY = 975;
export const MIN_UI_FONT_PX = 30;
export const MAX_R = Math.hypot(CX, Math.max(CY, H - CY)) + 8;

export type Palette = { ring: string; glow: string; ball: string; sparkles: boolean };

export function paletteOf(look: Pick<Look, "ring" | "glow" | "ball" | "sparkles">): Palette {
  return { ring: rgbOf(look.ring), glow: rgbOf(look.glow), ball: rgbOf(look.ball), sparkles: look.sparkles };
}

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

/** What the field drawing needs from a trace (the battle's trace has it too). */
export type FieldView = Pick<RingTrace, "params" | "phi" | "omega">;

export const ringR = (tr: Pick<RingTrace, "params">, j: number, c: number) => tr.params.r0 + tr.params.spacing * (j - c);

export type Story = {
  fps: number;
  sceneFrames: number;
  runs: Run[];
  biggest: Run;
  finalLeft: number;
  emptied: boolean;
  /** per scene frame: 1 when "the gaps are lining up" is on screen */
  liningUp: Uint8Array;
  /** per scene frame: 1 when "so close" is on screen */
  soClose: Uint8Array;
  /** per scene frame: how far the camera has pulled back (1 = version 2's fixed view), see cameraZoom */
  zoom: Float32Array;
};

/** The camera keeps the innermost ring and the ball within this radius (px) of the field centre on screen. */
export const VIEW_RADIUS = 470;

/**
 * A big run carries the ball (and the innermost ring after it) far outward; the camera pulls back so both stay
 * in view, quickly when they move out (looking 0.2 s ahead) and slowly when they come back or the field is
 * empty. A pure function of the trace: every frame of every render gets the same view.
 */
export function cameraZoom(trace: RingTrace, sceneFrames: number): Float32Array {
  const n = Math.min(sceneFrames, trace.inner.length - 1) + 1;
  const raw = new Float32Array(n);
  for (let f = 0; f < n; f++) {
    const k = trace.inner[f];
    if (k >= trace.params.nRings) {
      raw[f] = 1;
      continue;
    }
    const need = Math.max(ringR(trace, k, trace.coll[f]), Math.hypot(trace.bx[f], trace.by[f])) + 40;
    raw[f] = Math.max(1, need / VIEW_RADIUS);
  }
  const zoom = new Float32Array(sceneFrames + 1).fill(1);
  let z = 1;
  for (let f = 0; f < n; f++) {
    let target = raw[f];
    for (let g = f + 1; g < Math.min(n, f + 7); g++) target = Math.max(target, raw[g]);
    z += (target - z) * (target > z ? 0.45 : 0.07);
    zoom[f] = z;
  }
  for (let f = n; f <= sceneFrames; f++) zoom[f] = z;
  return zoom;
}

/** "the gaps are lining up" shows only when the innermost two gaps overlap this much (fraction of the gap)... */
export const LINING_UP_FRACTION = 0.8;
/** ...and only for stretches that stay on screen at least this long (no flicker). */
export const LINING_UP_MIN_SECONDS = 0.5;
/** A run gets a caption once this many of its rings have broken. */
export const RUN_CAPTION_MIN = 5;
/** How long a run's caption stays up after its last ring breaks (s). */
export const RUN_CAPTION_HOLD = 2.0;
/** "so close" stays this long after the near miss, and comes at most this often (s). */
export const SO_CLOSE_SECONDS = 0.9;
export const SO_CLOSE_EVERY = 2.5;
/** Escapes this close together are one run in the captions (version 2's run). */
export const CAPTION_RUN_GAP = 0.3;

/** Angular offset (rad) between the gap of the innermost ring and the gap of the ring behind it. */
export function wedgeOffsetAt(trace: RingTrace, ring: number, t: number): number {
  if (ring + 1 >= trace.params.nRings) return 0;
  return Math.abs(wrapAngle(gapAngleOf(trace, ring + 1, t) - gapAngleOf(trace, ring, t)));
}

export function storyOf(trace: RingTrace, sceneFrames: number, fps = trace.params.fps): Story {
  const sceneT = sceneFrames / fps;
  const escapes = trace.escapes.filter((e) => e.t <= sceneT);
  const runs = runsOf(escapes, CAPTION_RUN_GAP);
  const biggest = runs.reduce((a, b) => (b.count > a.count ? b : a), { start: 0, end: 0, count: 0, firstRing: 0 });
  const story: Story = {
    fps,
    sceneFrames,
    runs,
    biggest,
    finalLeft: ringsLeft(trace, sceneT),
    emptied: escapes.length >= trace.params.nRings,
    liningUp: new Uint8Array(sceneFrames + 1),
    soClose: new Uint8Array(sceneFrames + 1),
    zoom: cameraZoom(trace, sceneFrames),
  };
  const frames = Math.min(sceneFrames, trace.inner.length - 1);
  const endCaptionFrom = endCaptionStart(trace, story);
  // "so close": a real graze of the innermost ring's gap, away from any escape (a near miss, not a run)
  let lastShown = -Infinity;
  for (const b of trace.bounces) {
    if (b.t > sceneT || !isNearMiss(b) || b.t >= endCaptionFrom) continue;
    const i = lowerBound(escapes, b.t - 0.6);
    if (i < escapes.length && escapes[i].t <= b.t + 0.6) continue;
    if (b.t - lastShown < SO_CLOSE_EVERY) continue;
    lastShown = b.t;
    const f0 = Math.ceil(b.t * fps);
    const f1 = Math.min(frames, Math.floor((b.t + SO_CLOSE_SECONDS) * fps));
    for (let f = f0; f <= f1; f++) story.soClose[f] = 1;
  }
  for (let f = 0; f <= frames; f++) {
    const t = f / fps;
    const k = trace.inner[f];
    story.liningUp[f] =
      t > 1.5 &&
      t < endCaptionFrom &&
      !story.soClose[f] &&
      k < trace.params.nRings &&
      !runCaptionAt(trace, story, t) &&
      wedgeOffsetAt(trace, k, t) < LINING_UP_FRACTION * trace.params.gap
        ? 1
        : 0;
  }
  const minFrames = Math.round(LINING_UP_MIN_SECONDS * fps);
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

/**
 * The closing caption ("all N escaped" with the final run under it, or "N to go") takes over right after
 * the final escape and stays while the last chord rings; with no escape at all, for the last 4.5 s.
 */
export function endCaptionStart(trace: RingTrace, story: Pick<Story, "fps" | "sceneFrames" | "runs">): number {
  void trace;
  const sceneT = story.sceneFrames / story.fps;
  return story.runs.length ? story.runs[story.runs.length - 1].end + 0.05 : Math.max(0, sceneT - 4.5);
}

/**
 * The run caption at time t, counted only from escapes that have already happened: "37 in a row" while a
 * run goes on (and after a small one), "543 rings in 1.8 s" once the biggest run is over.
 */
export function runCaptionAt(trace: RingTrace, story: Pick<Story, "runs" | "biggest">, t: number): HudText | null {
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
    return { text: `${formatInt(run.count)} rings in ${Math.max(0.1, run.end - run.start).toFixed(1)} s`, size: 50 };
  }
  return { text: `${formatInt(n)} in a row`, size: 46 };
}

export type HudState = {
  t: number;
  left: number;
  hook: HudText;
  counter: HudText;
  caption: HudText | null;
  /** a second, smaller line under the closing caption */
  subCaption: HudText | null;
  lastEscapeAge: number;
};

export function hudState(trace: RingTrace, story: Story, frame: number): HudState {
  const t = frame / story.fps;
  const left = ringsLeft(trace, t);
  const idx = lowerBound(trace.escapes, t + 1e-9);
  const lastEscapeAge = idx > 0 ? t - trace.escapes[idx - 1].t : Infinity;
  const f = Math.min(frame, story.sceneFrames);
  let caption: HudText | null = null;
  let subCaption: HudText | null = null;
  if (t >= endCaptionStart(trace, story)) {
    if (story.emptied && left === 0) {
      caption = { text: `all ${formatInt(trace.params.nRings)} escaped`, size: 54 };
      const fin = story.runs[story.runs.length - 1];
      if (fin && fin.count >= RUN_CAPTION_MIN) subCaption = { text: `the last ${formatInt(fin.count)} in ${Math.max(0.1, fin.end - fin.start).toFixed(1)} s`, size: 38 };
    } else {
      caption = { text: `${formatInt(left)} to go`, size: 50 };
    }
  } else {
    caption = runCaptionAt(trace, story, t);
    if (!caption && story.soClose[f]) caption = { text: "so close", size: 50 };
    else if (!caption && story.liningUp[f]) caption = { text: "the gaps are lining up", size: 40 };
  }
  return {
    t,
    left,
    hook: { text: hookText(trace.params.nRings), size: 60 },
    counter: { text: String(left), size: 118 },
    caption,
    subCaption,
    lastEscapeAge,
  };
}

// ---------------------------------------------------------------------------------------------------

export function drawRings(ctx: CanvasRenderingContext2D, trace: FieldView, pal: Palette, inner: number, c: number, t: number, z: number): void {
  const { gap, nRings } = trace.params;
  const half = gap / 2;
  if (inner >= nRings) return;
  const maxR = MAX_R * z;
  const grad = ctx.createRadialGradient(CX, CY, ringR(trace, inner, c), CX, CY, Math.max(maxR, ringR(trace, inner, c) + 1));
  grad.addColorStop(0, `rgba(${pal.ring},1)`);
  grad.addColorStop(0.3, `rgba(${pal.ring},0.9)`);
  grad.addColorStop(1, `rgba(${pal.ring},0.62)`);
  ctx.save();
  ctx.strokeStyle = grad;
  // when the camera pulls back the rings stay thin, but not invisible
  ctx.lineWidth = 1.5 * Math.sqrt(z);
  ctx.beginPath();
  for (let j = inner + 1; j < nRings; j++) {
    const R = ringR(trace, j, c);
    if (R > maxR) break;
    const a0 = gapAngleOf(trace, j, t) + half;
    ctx.moveTo(CX + R * Math.cos(a0), CY + R * Math.sin(a0));
    ctx.arc(CX, CY, R, a0, a0 + TAU - gap);
  }
  ctx.stroke();
  ctx.restore();
}

export function drawInnerRing(ctx: CanvasRenderingContext2D, trace: FieldView, pal: Palette, inner: number, c: number, t: number, flash: number, z: number): void {
  const { gap, nRings } = trace.params;
  if (inner >= nRings) return;
  const R = ringR(trace, inner, c);
  const a0 = gapAngleOf(trace, inner, t) + gap / 2;
  const a1 = a0 + TAU - gap;
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  const spill = ctx.createRadialGradient(CX, CY, Math.max(0, R - 26 * z), CX, CY, R + 90 * z);
  const s0 = 0.16 + 0.14 * flash;
  spill.addColorStop(0, `rgba(${pal.glow},0)`);
  spill.addColorStop(0.2, `rgba(${pal.glow},${(s0 * 0.9).toFixed(3)})`);
  spill.addColorStop(0.3, `rgba(${pal.glow},${s0.toFixed(3)})`);
  spill.addColorStop(0.55, `rgba(${pal.glow},${(s0 * 0.35).toFixed(3)})`);
  spill.addColorStop(1, `rgba(${pal.glow},0)`);
  ctx.fillStyle = spill;
  ctx.beginPath();
  ctx.moveTo(CX, CY);
  ctx.arc(CX, CY, R + 90 * z, a0 - 0.06, a1 + 0.06);
  ctx.closePath();
  ctx.fill();
  ctx.lineCap = "round";
  ctx.shadowColor = `rgba(${pal.glow},0.95)`;
  ctx.shadowBlur = 40 + 20 * flash;
  ctx.strokeStyle = `rgba(${pal.glow},${(0.3 + 0.2 * flash).toFixed(3)})`;
  ctx.lineWidth = 14 * z;
  ctx.beginPath();
  ctx.arc(CX, CY, R + 2 * z, a0, a1);
  ctx.stroke();
  ctx.shadowBlur = 12;
  ctx.strokeStyle = `rgba(${pal.glow},${(0.35 + 0.2 * flash).toFixed(3)})`;
  ctx.lineWidth = 4 * z;
  ctx.beginPath();
  ctx.arc(CX, CY, R, a0, a1);
  ctx.stroke();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = `rgba(${pal.ring},0.95)`;
  ctx.lineWidth = 2.2 * z;
  ctx.beginPath();
  ctx.arc(CX, CY, R, a0, a1);
  ctx.stroke();
  ctx.restore();
}

/** Fine light dust just inside the glowing ring (turns with it, twinkles). */
export function drawDust(ctx: CanvasRenderingContext2D, trace: FieldView, pal: Palette, inner: number, c: number, t: number, z: number): void {
  const { gap, nRings } = trace.params;
  if (inner >= nRings) return;
  const R = ringR(trace, inner, c);
  const g = gapAngleOf(trace, inner, t);
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  ctx.fillStyle = `rgb(${pal.glow})`;
  for (let i = 0; i < 260; i++) {
    const u = hash01(i, 11);
    const depth = 3 + 46 * hash01(i, 12) ** 2;
    const a = g + gap / 2 + u * (TAU - gap) + 0.05 * Math.sin(t * (0.6 + hash01(i, 13)) + i);
    const tw = 0.5 + 0.5 * Math.sin(t * (1.5 + 2.5 * hash01(i, 14)) + 6.28 * hash01(i, 15));
    ctx.globalAlpha = (0.12 + 0.5 * tw) * (1 - depth / 52);
    const rr = R - depth * z;
    const s = (0.8 + 1.0 * hash01(i, 16)) * z;
    ctx.fillRect(CX + rr * Math.cos(a) - s / 2, CY + rr * Math.sin(a) - s / 2, s, s);
  }
  ctx.restore();
}

export const SHATTER_LIFE = 0.55;
/** Light lines on screen at once, shared by every ring that broke in the last SHATTER_LIFE seconds. */
export const STREAK_BUDGET = 1100;
export const STREAKS_PER_RING_MAX = 64;
const AGE_BUCKETS = 6;
const SEGMENTS = 4;
const SEGMENT_ALPHA = [0.12, 0.3, 0.6, 1];

export function streaksPerRing(live: number): number {
  if (live <= 0) return 0;
  return Math.max(3, Math.min(STREAKS_PER_RING_MAX, Math.round(STREAK_BUDGET / live)));
}

function drawShatters(ctx: CanvasRenderingContext2D, trace: RingTrace, pal: Palette, t: number, rInner: number, z: number): void {
  const { gap } = trace.params;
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
    const g = gapAngleOf(trace, e.ring, e.t);
    if (age < 0.14 && i1 - i <= 3) {
      const rr = e.r + 120 * age;
      ripple.moveTo(CX + rr * Math.cos(g + gap / 2), CY + rr * Math.sin(g + gap / 2));
      ripple.arc(CX, CY, rr, g + gap / 2, g + TAU - gap / 2);
    }
    const b = Math.min(AGE_BUCKETS - 1, Math.floor(life * AGE_BUCKETS));
    for (let s = 0; s < per; s++) {
      const a = g + gap / 2 + hash01(e.ring, s * 3 + 1) * (TAU - gap);
      const speed = 340 + 1700 * hash01(e.ring, s * 3 + 2) ** 2;
      const head = e.r + speed * age * (1 - 0.45 * life);
      if (head < rInner) continue;
      const len = Math.min(head - e.r, 0.13 * speed * (0.6 + life));
      if (len < 2) continue;
      const tail = head - len;
      if (tail > MAX_R * z) continue;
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
  ctx.arc(CX, CY, (MAX_R + 40) * z, 0, TAU);
  ctx.arc(CX, CY, rInner, 0, TAU, true);
  ctx.clip();
  ctx.globalCompositeOperation = "lighter";
  ctx.lineCap = "butt";
  ctx.strokeStyle = `rgba(${pal.ring},0.42)`;
  ctx.lineWidth = 1.4 * z;
  ctx.stroke(ripple);
  const density = Math.min(1, Math.sqrt(150 / Math.max(1, per * n)));
  for (let b = 0; b < AGE_BUCKETS; b++) {
    const fade = (1 - (b + 0.5) / AGE_BUCKETS) ** 1.5;
    for (let k = 0; k < SEGMENTS; k++) {
      const a = 0.9 * fade * SEGMENT_ALPHA[k] * (0.55 + 0.45 * density);
      ctx.strokeStyle = `rgba(${pal.glow},${(0.16 * a).toFixed(4)})`;
      ctx.lineWidth = 4 * z;
      ctx.stroke(paths[b][k]);
      ctx.strokeStyle = `rgba(${pal.ring},${a.toFixed(4)})`;
      ctx.lineWidth = 1.1 * z;
      ctx.stroke(paths[b][k]);
    }
  }
  ctx.restore();
}

/** Tiny white sparkles where a ring broke (looks with `sparkles`): a few points per escape, gone in 0.45 s. */
export const SPARKLE_LIFE = 0.45;
export const SPARKLES_PER_ESCAPE = 5;
/** At most this many escapes sparkle at once (in a big run the newest ones). */
export const SPARKLE_ESCAPES_MAX = 60;

function drawSparkles(ctx: CanvasRenderingContext2D, trace: RingTrace, t: number, z: number): void {
  const i0 = lowerBound(trace.escapes, t - SPARKLE_LIFE);
  const i1 = lowerBound(trace.escapes, t + 1e-9);
  if (i1 <= i0) return;
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  ctx.fillStyle = "#ffffff";
  for (let i = Math.max(i0, i1 - SPARKLE_ESCAPES_MAX); i < i1; i++) {
    const e = trace.escapes[i];
    const age = t - e.t;
    const life = age / SPARKLE_LIFE;
    for (let s = 0; s < SPARKLES_PER_ESCAPE; s++) {
      const a = e.angle + (hash01(e.ring, 40 + s) - 0.5) * 1.6;
      const d = (8 + 70 * hash01(e.ring, 50 + s) * (0.3 + life)) * z;
      const x = CX + (e.r + d) * Math.cos(a);
      const y = CY + (e.r + d) * Math.sin(a);
      const tw = 0.6 + 0.4 * Math.sin(40 * age + 6.28 * hash01(e.ring, 60 + s));
      ctx.globalAlpha = Math.max(0, (1 - life) * tw);
      const r = (1.2 + 1.3 * hash01(e.ring, 70 + s)) * z;
      ctx.fillRect(x - r, y - 0.35 * z, 2 * r, 0.7 * z);
      ctx.fillRect(x - 0.35 * z, y - r, 0.7 * z, 2 * r);
    }
  }
  ctx.restore();
}

export function drawBounceGlints(
  ctx: CanvasRenderingContext2D,
  trace: Pick<RingTrace, "params"> & { bounces: readonly { t: number; x: number; y: number }[] },
  pal: Palette,
  t: number,
  z: number,
): void {
  const { ballR } = trace.params;
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  for (let i = trace.bounces.length - 1; i >= 0; i--) {
    const b = trace.bounces[i];
    if (b.t > t) continue;
    const age = t - b.t;
    if (age > 0.35) break;
    const r = Math.hypot(b.x, b.y);
    const R = r + ballR;
    const px = CX + (b.x / r) * R;
    const py = CY + (b.y / r) * R;
    const k = 1 - age / 0.35;
    const rad = (14 + 26 * (1 - k)) * z;
    const grd = ctx.createRadialGradient(px, py, 0, px, py, rad);
    grd.addColorStop(0, `rgba(${pal.glow},${(0.55 * k * k).toFixed(3)})`);
    grd.addColorStop(1, `rgba(${pal.glow},0)`);
    ctx.fillStyle = grd;
    ctx.beginPath();
    ctx.arc(px, py, rad, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
}

function drawBall(ctx: CanvasRenderingContext2D, trace: RingTrace, pal: Palette, frame: number, z: number): void {
  // drawn at the same size on screen however far the camera has pulled back
  const ballR = trace.params.ballR * z;
  const sx = (f: number) => CX + trace.bx[f];
  const sy = (f: number) => CY + trace.by[f];
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  ctx.lineCap = "round";
  for (let k = 5; k >= 1; k--) {
    const f0 = frame - k;
    if (f0 < 0) continue;
    const a = (1 - k / 6) * 0.22;
    ctx.strokeStyle = `rgba(${pal.ball},${a.toFixed(3)})`;
    ctx.lineWidth = ballR * 1.6 * (1 - k / 7);
    ctx.beginPath();
    ctx.moveTo(sx(f0), sy(f0));
    ctx.lineTo(sx(f0 + 1), sy(f0 + 1));
    ctx.stroke();
  }
  const x = sx(frame);
  const y = sy(frame);
  const glowR = 46 * z;
  const grd = ctx.createRadialGradient(x, y, 0, x, y, glowR);
  grd.addColorStop(0, `rgba(${pal.ball},0.55)`);
  grd.addColorStop(0.18, `rgba(${pal.ball},0.3)`);
  grd.addColorStop(0.5, `rgba(${pal.ball},0.08)`);
  grd.addColorStop(1, `rgba(${pal.ball},0)`);
  ctx.fillStyle = grd;
  ctx.beginPath();
  ctx.arc(x, y, glowR, 0, TAU);
  ctx.fill();
  ctx.globalCompositeOperation = "source-over";
  const core = ctx.createRadialGradient(x, y, 0, x, y, ballR);
  core.addColorStop(0, "rgba(255,255,255,0.97)");
  core.addColorStop(0.45, `rgba(${pal.ball},0.95)`);
  core.addColorStop(1, `rgb(${pal.ball})`);
  ctx.fillStyle = core;
  ctx.beginPath();
  ctx.arc(x, y, ballR, 0, TAU);
  ctx.fill();
  ctx.restore();
}

export function text(ctx: CanvasRenderingContext2D, t: HudText, x: number, y: number, weight: number, color: string, alpha = 1): void {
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

export type PaintOptions = { palette: Palette; standIn?: string | null };

export function paintRingEscape3(ctx: CanvasRenderingContext2D, trace: RingTrace, story: Story, frame: number, o: PaintOptions): void {
  const pal = o.palette;
  const f = Math.max(0, Math.min(frame, trace.bx.length - 1, story.sceneFrames));
  const t = f / story.fps;
  const inner = trace.inner[f];
  const c = trace.coll[f];
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = "source-over";
  ctx.fillStyle = "#000000";
  ctx.fillRect(0, 0, W, H);

  const hud = hudState(trace, story, f);
  const flash = Math.max(0, 1 - hud.lastEscapeAge / 0.5);
  const z = story.zoom[Math.min(f, story.zoom.length - 1)] || 1;
  // the field is drawn through the camera (scaled about the field centre); the words are not
  const camera = () => ctx.setTransform(1 / z, 0, 0, 1 / z, CX - CX / z, CY - CY / z);
  camera();
  drawRings(ctx, trace, pal, inner, c, t, z);
  drawShatters(ctx, trace, pal, t, inner < trace.params.nRings ? ringR(trace, inner, c) : 0, z);
  if (pal.sparkles) drawSparkles(ctx, trace, t, z);
  drawDust(ctx, trace, pal, inner, c, t, z);
  drawInnerRing(ctx, trace, pal, inner, c, t, flash, z);
  drawBounceGlints(ctx, trace, pal, t, z);
  ctx.setTransform(1, 0, 0, 1, 0, 0);

  const pulse = 1 + 0.05 * Math.max(0, 1 - hud.lastEscapeAge / 0.2);
  ctx.save();
  ctx.translate(CX, CY + 4);
  ctx.scale(pulse, pulse);
  text(ctx, hud.counter, 0, 0, 800, "#ffffff", 0.96);
  ctx.restore();

  camera();
  drawBall(ctx, trace, pal, f, z);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  drawFades(ctx);
  text(ctx, hud.hook, CX, 232, 700, "#ffffff");
  if (o.standIn) text(ctx, { text: o.standIn, size: 32 }, CX, 300, 700, "rgba(255,120,120,0.95)");
  if (hud.caption) text(ctx, hud.caption, CX, 1640, 700, "rgba(255,255,255,0.94)");
  if (hud.subCaption) text(ctx, hud.subCaption, CX, 1700, 600, "rgba(255,255,255,0.8)");
}
