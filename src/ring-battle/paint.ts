/**
 * Canvas painter for the ring battle. Pure function of (trace, story, frame): no state between frames.
 *
 * The field is drawn exactly as version 3 draws it (src/ring-escape-3/paint.ts: thin white rings on pure black, a
 * soft glow on the innermost ring with fine dust inside it, glints where a ball hits), moved down to make room for
 * the scoreboard. New here: three balls in their own colours, the light lines of a broken ring tinted with the
 * colour of the ball that broke it, a few sparks in that colour, a soft flash where two balls collide, and the
 * scoreboard.
 *
 * Every number and caption is read from the trace and is true when it shows: the scores count the escapes credited
 * to each ball so far; "takes the lead" shows only right after a real lead change; "+N" under a score counts the
 * escapes of that ball's current burst; "so close" follows a real graze of the innermost ring's gap; "the gaps are
 * lining up" shows only while the two innermost gaps really overlap; the winner and the margin are the final count.
 */
import { theme } from "../theme.ts";
import { rgbOf } from "../ring-escape-3/looks.ts";
import {
  CX,
  CY,
  drawBounceGlints,
  drawDust,
  drawInnerRing,
  drawRings,
  H,
  hash01,
  LINING_UP_FRACTION,
  LINING_UP_MIN_SECONDS,
  MAX_R,
  ringR,
  text,
  W,
  wedgeOffsetAt,
  type HudText,
  type Palette,
} from "../ring-escape-3/paint.ts";
import { isNearMiss } from "../ring-escape-3/search.ts";
import { formatInt, gapAngleOf } from "../ring-escape-3/sim.ts";
import { burstsOf, firstLeadOf, leadChangesOf, leaderOf, marginOf, type Burst, type LeadChange } from "./score.ts";
import { noticeableClashes, type BattleEscape, type BattleTrace, type Clash } from "./sim.ts";

export { H, W };

const FONT = `"${theme.fontFamily}", Inter, system-ui, sans-serif`;
const TAU = Math.PI * 2;

/** The contestants: plain names (no logos), one colour each, in ball order. */
export const CONTESTANTS = [
  { name: "Claude", color: "#FF8A50" },
  { name: "Codex", color: "#34D399" },
  { name: "Gemini", color: "#60A5FA" },
] as const;

/** The field's centre on screen (version 3 draws it at CY; the battle moves it down under the scoreboard). */
export const FIELD_CY = 1060;
/** The camera keeps the innermost ring and the balls within this radius (px) of the field centre on screen. */
export const BATTLE_VIEW_RADIUS = 470;
export const MIN_UI_FONT_PX = 30;

/** The field look: version 3's classic white rings. */
export const FIELD_PALETTE: Palette = { ring: rgbOf("#FFFFFF"), glow: rgbOf("#FFFFFF"), ball: rgbOf("#FFFFFF"), sparkles: false };

export const HOOK_LINES = (rings: number, balls: number): [string, string] => [
  `${balls} AIs. ${rings.toLocaleString("en-US")} rings.`,
  "who escapes the most?",
];
export const DISCLAIMER = "just physics, not a benchmark";

/** A lead-change caption stays this long (s). */
export const LEAD_CAPTION_SECONDS = 1.6;
/** The first escape gets a caption for this long (s). */
export const FIRST_CAPTION_SECONDS = 1.6;
/** A burst shows "+N" under its ball's score once it has this many escapes, and keeps it this long after (s). */
export const BURST_MIN = 5;
export const BURST_HOLD = 1.2;
/** Escapes this close together by the same ball are one burst. */
export const BURST_GAP = 0.3;
/** "so close" stays this long, at most this often (s). */
export const SO_CLOSE_SECONDS = 0.9;
export const SO_CLOSE_EVERY = 2.5;
/** The scoreboard card of a new leader pulses for this long (s). */
export const PULSE_SECONDS = 0.5;

function lowerBound(escapes: readonly { t: number }[], t: number): number {
  let lo = 0;
  let hi = escapes.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (escapes[mid].t < t) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/**
 * The camera pulls back when a big run carries the innermost ring (and the balls inside it) out of the view, as in
 * version 3, and comes back slowly. A pure function of the trace.
 */
export function battleZoom(trace: BattleTrace, sceneFrames: number): Float32Array {
  const n = Math.min(sceneFrames, trace.inner.length - 1) + 1;
  const raw = new Float32Array(n);
  for (let f = 0; f < n; f++) {
    const k = trace.inner[f];
    if (k >= trace.params.nRings) {
      raw[f] = 1;
      continue;
    }
    let need = ringR(trace, k, trace.coll[f]);
    for (let i = 0; i < trace.bx.length; i++) need = Math.max(need, Math.hypot(trace.bx[i][f], trace.by[i][f]));
    raw[f] = Math.max(1, (need + 40) / BATTLE_VIEW_RADIUS);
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

/** A caption line: segments (a contestant's name drawn in its colour), its size, and what it is about. */
export type Caption = { segs: { text: string; ball: number | null }[]; size: number; kind: "lead" | "first" | "chase" | "close" | "lining" | "result" };

export type BattleStory = {
  fps: number;
  sceneFrames: number;
  balls: number;
  /** per ball, per scene frame: escapes so far */
  scores: Int32Array[];
  /** per scene frame: the leader, -1 when nobody leads */
  leader: Int8Array;
  leadChanges: LeadChange[];
  first: { t: number; ball: number } | null;
  bursts: Burst[];
  final: number[];
  winner: number;
  margin: number;
  emptied: boolean;
  /** the race is over (the final escape in the scene) at this time (s); Infinity when rings are left */
  overAt: number;
  zoom: Float32Array;
  /** the ball-to-ball hits that get a flash */
  hits: Clash[];
  /** per scene frame: index into `captions`, -1 for none */
  captionAt: Int16Array;
  captions: Caption[];
};

/** The caption text of a lead change. */
export const leadCaption = (ball: number): Caption => ({ segs: [{ text: CONTESTANTS[ball]?.name ?? `ball ${ball}`, ball }, { text: " takes the lead", ball: null }], size: 50, kind: "lead" });
export const firstCaption = (ball: number): Caption => ({ segs: [{ text: CONTESTANTS[ball]?.name ?? `ball ${ball}`, ball }, { text: " escapes first", ball: null }], size: 50, kind: "first" });
export const soCloseCaption = (ball: number): Caption => ({ segs: [{ text: CONTESTANTS[ball]?.name ?? `ball ${ball}`, ball }, { text: ": so close", ball: null }], size: 50, kind: "close" });
export const chaseCaption = (ball: number, need: number): Caption => ({
  segs: [
    { text: CONTESTANTS[ball]?.name ?? `ball ${ball}`, ball },
    { text: ` needs ${formatInt(need)} to lead`, ball: null },
  ],
  size: 50,
  kind: "chase",
});

export function storyOf(trace: BattleTrace, sceneFrames: number, fps = trace.params.fps): BattleStory {
  const sceneT = sceneFrames / fps;
  const nb = trace.params.balls;
  const escapes = trace.escapes.filter((e) => e.t <= sceneT);
  const scores = Array.from({ length: nb }, () => new Int32Array(sceneFrames + 1));
  const leader = new Int8Array(sceneFrames + 1).fill(-1);
  const run = new Array<number>(nb).fill(0);
  let ei = 0;
  for (let f = 0; f <= sceneFrames; f++) {
    const t = f / fps;
    while (ei < escapes.length && escapes[ei].t <= t + 1e-9) run[escapes[ei++].ball]++;
    for (let i = 0; i < nb; i++) scores[i][f] = run[i];
    leader[f] = leaderOf(run);
  }
  const final = new Array<number>(nb).fill(0);
  for (const e of escapes) final[e.ball]++;
  const emptied = escapes.length >= trace.params.nRings;
  const overAt = emptied ? escapes[escapes.length - 1].t : Infinity;
  const story: BattleStory = {
    fps,
    sceneFrames,
    balls: nb,
    scores,
    leader,
    leadChanges: leadChangesOf(escapes, nb),
    first: firstLeadOf(escapes, nb),
    bursts: burstsOf(escapes, BURST_GAP),
    final,
    winner: leaderOf(final),
    margin: marginOf(final),
    emptied,
    overAt,
    zoom: battleZoom(trace, sceneFrames),
    hits: noticeableClashes(trace.clashes),
    captionAt: new Int16Array(sceneFrames + 1).fill(-1),
    captions: [],
  };
  buildCaptions(trace, story, escapes);
  return story;
}

/**
 * The bottom caption, frame by frame. Priority: a lead change (for LEAD_CAPTION_SECONDS, a newer one replaces it),
 * the first escape, "so close" (a real graze of the innermost gap, away from any escape), "the gaps are lining up"
 * (only while the two innermost gaps overlap, for at least LINING_UP_MIN_SECONDS). Nothing after the race is over:
 * the winner takes the screen.
 */
function buildCaptions(trace: BattleTrace, story: BattleStory, escapes: readonly BattleEscape[]): void {
  const { fps, sceneFrames } = story;
  const frames = Math.min(sceneFrames, trace.inner.length - 1);
  const add = (c: Caption) => story.captions.push(c) - 1;
  const set = (t0: number, t1: number, id: number, onlyEmpty: boolean) => {
    const f0 = Math.max(0, Math.ceil(t0 * fps - 1e-6));
    const f1 = Math.min(frames, Math.floor(Math.min(t1, story.overAt) * fps - 1e-6));
    for (let f = f0; f <= f1; f++) if (!onlyEmpty || story.captionAt[f] < 0) story.captionAt[f] = id;
  };
  // lead changes, in order (a later one overwrites the tail of an earlier one)
  for (const lc of story.leadChanges) set(lc.t, lc.t + LEAD_CAPTION_SECONDS, add(leadCaption(lc.to)), false);
  if (story.first) set(story.first.t, story.first.t + FIRST_CAPTION_SECONDS, add(firstCaption(story.first.ball)), true);
  // so close: a ball grazed the gap of the innermost ring, with no escape just before it; it ends at the next escape
  const soClose = new Map<number, number>();
  let lastShown = -Infinity;
  for (const b of trace.bounces) {
    if (b.t > story.overAt || !isNearMiss(b)) continue;
    const i = lowerBound(escapes, b.t - 0.6);
    if (i < escapes.length && escapes[i].t <= b.t + 0.3) continue;
    if (b.t - lastShown < SO_CLOSE_EVERY) continue;
    const f0 = Math.ceil(b.t * fps);
    if (f0 <= frames && story.captionAt[f0] >= 0) continue;
    lastShown = b.t;
    if (!soClose.has(b.ball)) soClose.set(b.ball, add(soCloseCaption(b.ball)));
    const next = lowerBound(escapes, b.t);
    const until = Math.min(b.t + SO_CLOSE_SECONDS, next < escapes.length ? escapes[next].t - 1 / fps : Infinity);
    set(b.t, until, soClose.get(b.ball) ?? -1, true);
  }
  // the gaps are lining up
  const lining = add({ segs: [{ text: "the gaps are lining up", ball: null }], size: 42, kind: "lining" });
  const on = new Uint8Array(frames + 1);
  for (let f = 0; f <= frames; f++) {
    const t = f / fps;
    const k = trace.inner[f];
    on[f] = t > 1.5 && t < story.overAt && k < trace.params.nRings && story.captionAt[f] < 0 && wedgeOffsetAt(trace, k, t) < LINING_UP_FRACTION * trace.params.gap ? 1 : 0;
  }
  const minFrames = Math.round(LINING_UP_MIN_SECONDS * fps);
  for (let f = 0; f <= frames; ) {
    if (!on[f]) {
      f++;
      continue;
    }
    let g = f;
    while (g <= frames && on[g]) g++;
    if (g - f >= minFrames) for (let h = f; h < g; h++) story.captionAt[h] = lining;
    f = g;
  }
}

export type CardState = { ball: number; name: string; score: number; leader: boolean; pulse: number; burst: number; burstAlpha: number };

/** How far the pulse of a new leader's card has got at time t (0 = none, 1 = the peak). */
export function leadPulse(story: Pick<BattleStory, "leadChanges" | "first">, ball: number, t: number): number {
  let best = 0;
  const bump = (t0: number) => {
    const age = t - t0;
    if (age >= 0 && age < PULSE_SECONDS) best = Math.max(best, Math.sin((Math.PI * age) / PULSE_SECONDS));
  };
  for (const lc of story.leadChanges) if (lc.to === ball) bump(lc.t);
  if (story.first && story.first.ball === ball) bump(story.first.t);
  return best;
}

/**
 * The burst label of a ball at time t: the escapes so far in its latest burst that has reached BURST_MIN (a smaller
 * burst just after a big one does not hide the big one's count), and the label's opacity (it fades after the burst).
 */
export function burstAt(story: Pick<BattleStory, "bursts">, escapes: readonly BattleEscape[], ball: number, t: number): { n: number; alpha: number } {
  for (let i = story.bursts.length - 1; i >= 0; i--) {
    const b = story.bursts[i];
    if (b.ball !== ball || b.start > t) continue;
    if (t > b.end + BURST_HOLD) return { n: 0, alpha: 0 };
    let n = 0;
    for (let j = lowerBound(escapes, b.start); j < escapes.length; j++) {
      const e = escapes[j];
      if (e.t > t || e.t > b.end) break;
      if (e.ball === ball) n++;
    }
    if (n < BURST_MIN) continue;
    return { n, alpha: t <= b.end ? 1 : Math.max(0, 1 - (t - b.end) / BURST_HOLD) };
  }
  return { n: 0, alpha: 0 };
}

/**
 * The chase: a ball that is not leading, is on a run right now (BURST_MIN or more in a row, still going) and can
 * still pass the leader with the rings left: "Claude needs 146 to lead". The closest such chaser.
 */
export function chaseOf(cards: readonly CardState[], leader: number, left: number): Caption | null {
  if (leader < 0) return null;
  const lead = cards.find((c) => c.ball === leader);
  if (!lead) return null;
  let best: { ball: number; need: number } | null = null;
  for (const c of cards) {
    if (c.ball === leader || c.burst < BURST_MIN || c.burstAlpha < 1) continue;
    const need = lead.score - c.score + 1;
    if (need > left) continue;
    if (!best || need < best.need) best = { ball: c.ball, need };
  }
  return best ? chaseCaption(best.ball, best.need) : null;
}

/** When the winner took the lead for good, in rings to go (true from the escape log): "took the lead with 7 rings to go". */
export function deciderLine(story: Pick<BattleStory, "leadChanges" | "winner" | "first">, nRings: number): HudText | null {
  if (story.winner < 0) return null;
  const last = story.leadChanges[story.leadChanges.length - 1];
  if (!last) return story.first?.ball === story.winner ? { text: "led from the first ring to the last", size: 40 } : null;
  if (last.to !== story.winner) return null;
  const toGo = nRings - (last.ring + 1);
  if (toGo > nRings / 3) return null;
  if (toGo === 0) return { text: "took the lead on the very last ring", size: 40 };
  return { text: `took the lead with ${formatInt(toGo)} ring${toGo === 1 ? "" : "s"} to go`, size: 40 };
}

export type BattleHud = {
  t: number;
  over: boolean;
  left: number;
  hook: [HudText, HudText];
  cards: CardState[];
  caption: Caption | null;
  /** after the race: the winner (or a tie), the margin, and when the winner took the lead for good */
  result: { headline: Caption; sub: HudText; decider: HudText | null } | null;
  disclaimer: HudText | null;
  lastEscapeAge: number;
};

export function hudOf(trace: BattleTrace, story: BattleStory, frame: number): BattleHud {
  const f = Math.max(0, Math.min(frame, story.sceneFrames));
  const t = f / story.fps;
  const nb = story.balls;
  const idx = lowerBound(trace.escapes, t + 1e-9);
  const lastEscapeAge = idx > 0 ? t - trace.escapes[idx - 1].t : Infinity;
  const over = t >= story.overAt;
  let sum = 0;
  const cards: CardState[] = [];
  for (let i = 0; i < nb; i++) {
    const score = story.scores[i][f];
    sum += score;
    const b = burstAt(story, trace.escapes, i, t);
    cards.push({
      ball: i,
      name: CONTESTANTS[i]?.name ?? `ball ${i}`,
      score,
      leader: story.leader[f] === i,
      pulse: leadPulse(story, i, t),
      burst: b.n,
      burstAlpha: b.alpha,
    });
  }
  const [h1, h2] = HOOK_LINES(trace.params.nRings, nb);
  let result: BattleHud["result"] = null;
  if (over) {
    const w = story.winner;
    result =
      w >= 0
        ? {
            headline: { segs: [{ text: `${CONTESTANTS[w]?.name ?? `ball ${w}`} wins`, ball: w }], size: 96, kind: "result" },
            sub: { text: `by ${formatInt(story.margin)} ring${story.margin === 1 ? "" : "s"}`, size: 52 },
            decider: deciderLine(story, trace.params.nRings),
          }
        : { headline: { segs: [{ text: "a tie", ball: null }], size: 96, kind: "result" }, sub: { text: `${formatInt(Math.max(...story.final))} each`, size: 52 }, decider: null };
  }
  const ci = story.captionAt[f];
  let caption = !over && ci >= 0 ? story.captions[ci] : null;
  // a trailing ball on a run that can still pass the leader: how many it needs (below a lead change or a first escape)
  if (!over && (!caption || caption.kind === "close" || caption.kind === "lining")) caption = chaseOf(cards, story.leader[f], trace.params.nRings - sum) ?? caption;
  return {
    t,
    over,
    left: trace.params.nRings - sum,
    hook: [
      { text: h1, size: 54 },
      { text: h2, size: 54 },
    ],
    cards,
    caption,
    result,
    disclaimer: over ? { text: DISCLAIMER, size: 36 } : null,
    lastEscapeAge,
  };
}

// ---------------------------------------------------------------------------------------------------
// drawing

const ballRgb = (i: number): string => rgbOf(CONTESTANTS[i]?.color ?? "#FFFFFF");
/** A light tint of a ball's colour (for thin lines that must read on black). */
function tintRgb(i: number, w: number): string {
  const [r, g, b] = ballRgb(i).split(",").map(Number);
  return `${Math.round(r + (255 - r) * w)},${Math.round(g + (255 - g) * w)},${Math.round(b + (255 - b) * w)}`;
}

export const SHATTER_LIFE = 0.55;
export const STREAK_BUDGET = 1100;
const AGE_BUCKETS = 6;
const SEGMENTS = 4;
const SEGMENT_ALPHA = [0.12, 0.3, 0.6, 1];

/** Version 3's broken-ring light lines, tinted with the colour of the ball that broke the ring. */
function drawShatters(ctx: CanvasRenderingContext2D, trace: BattleTrace, t: number, rInner: number, z: number): void {
  const { gap } = trace.params;
  const nb = trace.params.balls;
  const i0 = lowerBound(trace.escapes, t - SHATTER_LIFE);
  const i1 = lowerBound(trace.escapes, t + 1e-9);
  const n = i1 - i0;
  if (n <= 0) return;
  const per = Math.max(3, Math.min(64, Math.round(STREAK_BUDGET / n)));
  const paths: Path2D[][][] = Array.from({ length: nb }, () => Array.from({ length: AGE_BUCKETS }, () => Array.from({ length: SEGMENTS }, () => new Path2D())));
  const ripples: Path2D[] = Array.from({ length: nb }, () => new Path2D());
  for (let i = i0; i < i1; i++) {
    const e = trace.escapes[i];
    const age = t - e.t;
    const life = age / SHATTER_LIFE;
    const g = gapAngleOf(trace, e.ring, e.t);
    if (age < 0.14 && i1 - i <= 3) {
      const rr = e.r + 120 * age;
      ripples[e.ball].moveTo(CX + rr * Math.cos(g + gap / 2), CY + rr * Math.sin(g + gap / 2));
      ripples[e.ball].arc(CX, CY, rr, g + gap / 2, g + TAU - gap / 2);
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
        paths[e.ball][b][k].moveTo(CX + ra * ca, CY + ra * sa);
        paths[e.ball][b][k].lineTo(CX + rb * ca, CY + rb * sa);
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
  const density = Math.min(1, Math.sqrt(150 / Math.max(1, per * n)));
  for (let ball = 0; ball < nb; ball++) {
    const col = ballRgb(ball);
    const tint = tintRgb(ball, 0.45);
    ctx.strokeStyle = `rgba(${tint},0.5)`;
    ctx.lineWidth = 1.6 * z;
    ctx.stroke(ripples[ball]);
    for (let b = 0; b < AGE_BUCKETS; b++) {
      const fade = (1 - (b + 0.5) / AGE_BUCKETS) ** 1.5;
      for (let k = 0; k < SEGMENTS; k++) {
        const a = 0.9 * fade * SEGMENT_ALPHA[k] * (0.55 + 0.45 * density);
        ctx.strokeStyle = `rgba(${col},${(0.3 * a).toFixed(4)})`;
        ctx.lineWidth = 4 * z;
        ctx.stroke(paths[ball][b][k]);
        ctx.strokeStyle = `rgba(${tint},${a.toFixed(4)})`;
        ctx.lineWidth = 1.2 * z;
        ctx.stroke(paths[ball][b][k]);
      }
    }
  }
  ctx.restore();
}

/** Sparks in the escaping ball's colour where its ring broke: a few glowing points per escape, gone in SPARK_LIFE. */
export const SPARK_LIFE = 0.6;
export const SPARKS_PER_ESCAPE = 6;
export const SPARK_ESCAPES_MAX = 60;

function drawSparks(ctx: CanvasRenderingContext2D, trace: BattleTrace, t: number, z: number): void {
  const i0 = lowerBound(trace.escapes, t - SPARK_LIFE);
  const i1 = lowerBound(trace.escapes, t + 1e-9);
  if (i1 <= i0) return;
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  for (let i = Math.max(i0, i1 - SPARK_ESCAPES_MAX); i < i1; i++) {
    const e = trace.escapes[i];
    const age = t - e.t;
    const life = age / SPARK_LIFE;
    const col = ballRgb(e.ball);
    for (let s = 0; s < SPARKS_PER_ESCAPE; s++) {
      const a = e.angle + (hash01(e.ring, 40 + s) - 0.5) * 1.4;
      const d = (6 + 90 * hash01(e.ring, 50 + s) * (0.25 + life)) * z;
      const x = CX + (e.r + d) * Math.cos(a);
      const y = CY + (e.r + d) * Math.sin(a);
      const alpha = Math.max(0, 1 - life) * (0.7 + 0.3 * Math.sin(30 * age + 6.28 * hash01(e.ring, 60 + s)));
      const r = (2.2 + 2.2 * hash01(e.ring, 70 + s)) * z * (1 - 0.5 * life);
      const grd = ctx.createRadialGradient(x, y, 0, x, y, r * 3);
      grd.addColorStop(0, `rgba(255,255,255,${(0.9 * alpha).toFixed(3)})`);
      grd.addColorStop(0.3, `rgba(${col},${(0.8 * alpha).toFixed(3)})`);
      grd.addColorStop(1, `rgba(${col},0)`);
      ctx.fillStyle = grd;
      ctx.beginPath();
      ctx.arc(x, y, r * 3, 0, TAU);
      ctx.fill();
    }
  }
  ctx.restore();
}

/** A soft white flash where two balls hit each other (real hits only: see noticeableClashes). */
function drawClashes(ctx: CanvasRenderingContext2D, hits: readonly Clash[], t: number, z: number): void {
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  for (let i = hits.length - 1; i >= 0; i--) {
    const c = hits[i];
    if (c.t > t) continue;
    const age = t - c.t;
    if (age > 0.4) break;
    const k = 1 - age / 0.4;
    const rad = (16 + 40 * (1 - k)) * z;
    const grd = ctx.createRadialGradient(CX + c.x, CY + c.y, 0, CX + c.x, CY + c.y, rad);
    grd.addColorStop(0, `rgba(255,255,255,${(0.7 * k * k).toFixed(3)})`);
    grd.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = grd;
    ctx.beginPath();
    ctx.arc(CX + c.x, CY + c.y, rad, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
}

export const TRAIL_FRAMES = 7;

function drawBalls(ctx: CanvasRenderingContext2D, trace: BattleTrace, frame: number, z: number): void {
  const ballR = trace.params.ballR * z * 1.15;
  for (let i = 0; i < trace.bx.length; i++) {
    const col = ballRgb(i);
    const sx = (f: number) => CX + trace.bx[i][f];
    const sy = (f: number) => CY + trace.by[i][f];
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.lineCap = "round";
    for (let k = TRAIL_FRAMES; k >= 1; k--) {
      const f0 = frame - k;
      if (f0 < 0) continue;
      const a = (1 - k / (TRAIL_FRAMES + 1)) * 0.4;
      ctx.strokeStyle = `rgba(${col},${a.toFixed(3)})`;
      ctx.lineWidth = ballR * 1.8 * (1 - k / (TRAIL_FRAMES + 2));
      ctx.beginPath();
      ctx.moveTo(sx(f0), sy(f0));
      ctx.lineTo(sx(f0 + 1), sy(f0 + 1));
      ctx.stroke();
    }
    const x = sx(frame);
    const y = sy(frame);
    const glowR = 54 * z;
    const grd = ctx.createRadialGradient(x, y, 0, x, y, glowR);
    grd.addColorStop(0, `rgba(${col},0.7)`);
    grd.addColorStop(0.18, `rgba(${col},0.38)`);
    grd.addColorStop(0.5, `rgba(${col},0.1)`);
    grd.addColorStop(1, `rgba(${col},0)`);
    ctx.fillStyle = grd;
    ctx.beginPath();
    ctx.arc(x, y, glowR, 0, TAU);
    ctx.fill();
    ctx.globalCompositeOperation = "source-over";
    const core = ctx.createRadialGradient(x, y, 0, x, y, ballR);
    core.addColorStop(0, "rgba(255,255,255,0.97)");
    core.addColorStop(0.4, `rgba(${col},0.98)`);
    core.addColorStop(1, `rgb(${col})`);
    ctx.fillStyle = core;
    ctx.beginPath();
    ctx.arc(x, y, ballR, 0, TAU);
    ctx.fill();
    ctx.restore();
  }
}

/** Names next to the balls at the start, so the colours are learnt at once; they fade out by NAME_TAG_SECONDS. */
export const NAME_TAG_SECONDS = 2.2;

function drawNameTags(ctx: CanvasRenderingContext2D, trace: BattleTrace, frame: number, t: number, z: number, toScreen: (x: number, y: number) => [number, number]): void {
  if (t >= NAME_TAG_SECONDS) return;
  const alpha = t < NAME_TAG_SECONDS - 0.6 ? 1 : (NAME_TAG_SECONDS - t) / 0.6;
  for (let i = 0; i < trace.bx.length; i++) {
    const [x, y] = toScreen(CX + trace.bx[i][frame], CY + trace.by[i][frame]);
    text(ctx, { text: CONTESTANTS[i]?.name ?? `ball ${i}`, size: 34 }, x, y - 40 / Math.sqrt(z), 700, CONTESTANTS[i]?.color ?? "#fff", alpha);
  }
}

function richText(ctx: CanvasRenderingContext2D, c: Caption, x: number, y: number, weight: number, alpha = 1): void {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.font = `${weight} ${c.size}px ${FONT}`;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  const widths = c.segs.map((s) => ctx.measureText(s.text).width);
  const total = widths.reduce((a, b) => a + b, 0);
  for (const pass of [0, 1]) {
    let cx = x - total / 2;
    ctx.shadowColor = "rgba(0,0,0,0.9)";
    ctx.shadowBlur = pass === 0 ? 18 : 0;
    c.segs.forEach((s, i) => {
      ctx.fillStyle = s.ball === null ? "rgba(255,255,255,0.95)" : (CONTESTANTS[s.ball]?.color ?? "#fff");
      ctx.fillText(s.text, cx, y);
      cx += widths[i];
    });
  }
  ctx.restore();
}

export const CARD_Y = 380;
export const CARD_W = 316;
export const CARD_H = 168;
export const CARD_XS = [W / 2 - 350, W / 2, W / 2 + 350];

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawScoreboard(ctx: CanvasRenderingContext2D, hud: BattleHud, winner: number): void {
  for (const c of hud.cards) {
    const cx = CARD_XS[c.ball] ?? W / 2;
    const col = ballRgb(c.ball);
    const won = hud.over && winner === c.ball;
    const lit = c.leader || won;
    const s = 1 + 0.12 * c.pulse;
    ctx.save();
    ctx.translate(cx, CARD_Y);
    ctx.scale(s, s);
    roundRect(ctx, -CARD_W / 2, -CARD_H / 2, CARD_W, CARD_H, 30);
    ctx.fillStyle = lit ? `rgba(${col},${(0.16 + 0.22 * c.pulse).toFixed(3)})` : "rgba(255,255,255,0.045)";
    ctx.fill();
    ctx.lineWidth = lit ? 4 : 2;
    ctx.strokeStyle = lit ? `rgba(${col},0.95)` : `rgba(${col},0.32)`;
    if (lit) {
      ctx.shadowColor = `rgba(${col},0.8)`;
      ctx.shadowBlur = 24 + 30 * c.pulse;
    }
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.restore();
    ctx.save();
    ctx.translate(cx, CARD_Y);
    ctx.scale(s, s);
    text(ctx, { text: c.name, size: 42 }, 0, -44, 700, CONTESTANTS[c.ball]?.color ?? "#fff");
    text(ctx, { text: formatInt(c.score), size: 84 }, 0, 26, 800, "#ffffff");
    ctx.restore();
    if (c.burst > 0 && c.burstAlpha > 0) text(ctx, { text: `+${formatInt(c.burst)} in a row`, size: 32 }, cx, CARD_Y + CARD_H / 2 + 34, 700, CONTESTANTS[c.ball]?.color ?? "#fff", c.burstAlpha);
  }
}

function drawFades(ctx: CanvasRenderingContext2D): void {
  const top = ctx.createLinearGradient(0, 0, 0, 640);
  top.addColorStop(0, "rgba(0,0,0,0.97)");
  top.addColorStop(0.62, "rgba(0,0,0,0.9)");
  top.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = top;
  ctx.fillRect(0, 0, W, 640);
  const bot = ctx.createLinearGradient(0, 1500, 0, H);
  bot.addColorStop(0, "rgba(0,0,0,0)");
  bot.addColorStop(0.5, "rgba(0,0,0,0.78)");
  bot.addColorStop(1, "rgba(0,0,0,0.97)");
  ctx.fillStyle = bot;
  ctx.fillRect(0, 1500, W, H - 1500);
}

export type BattlePaintOptions = { standIn?: string | null };

export function paintRingBattle(ctx: CanvasRenderingContext2D, trace: BattleTrace, story: BattleStory, frame: number, o: BattlePaintOptions = {}): void {
  const f = Math.max(0, Math.min(frame, trace.inner.length - 1, story.sceneFrames));
  const t = f / story.fps;
  const inner = trace.inner[f];
  const c = trace.coll[f];
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = "source-over";
  ctx.fillStyle = "#000000";
  ctx.fillRect(0, 0, W, H);

  const hud = hudOf(trace, story, f);
  const flash = Math.max(0, 1 - hud.lastEscapeAge / 0.5);
  const z = story.zoom[Math.min(f, story.zoom.length - 1)] || 1;
  // the field is drawn through the camera: version 3's coordinates (centre CX, CY), scaled about the field centre
  // and moved down to FIELD_CY; the words are not
  const camera = () => ctx.setTransform(1 / z, 0, 0, 1 / z, CX - CX / z, FIELD_CY - CY / z);
  const toScreen = (x: number, y: number): [number, number] => [CX + (x - CX) / z, FIELD_CY + (y - CY) / z];
  camera();
  drawRings(ctx, trace, FIELD_PALETTE, inner, c, t, z);
  drawShatters(ctx, trace, t, inner < trace.params.nRings ? ringR(trace, inner, c) : 0, z);
  drawSparks(ctx, trace, t, z);
  drawDust(ctx, trace, FIELD_PALETTE, inner, c, t, z);
  drawInnerRing(ctx, trace, FIELD_PALETTE, inner, c, t, flash, z);
  drawBounceGlints(ctx, trace, FIELD_PALETTE, t, z);
  drawClashes(ctx, story.hits, t, z);
  ctx.setTransform(1, 0, 0, 1, 0, 0);

  // rings left, dim, in the middle of the field (the series' counter, smaller: the race is on the scoreboard); it fades
  // in only as the name tags fade out, so the tags of balls passing the centre never sit on top of it
  const counterIn = Math.min(1, Math.max(0, (t - (NAME_TAG_SECONDS - 0.6)) / 0.6));
  if (!hud.over && counterIn > 0) {
    text(ctx, { text: formatInt(hud.left), size: 64 }, CX, FIELD_CY - 8, 800, "#ffffff", 0.5 * counterIn);
    text(ctx, { text: "rings left", size: 30 }, CX, FIELD_CY + 42, 600, "#ffffff", 0.42 * counterIn);
  }

  camera();
  drawBalls(ctx, trace, f, z);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  drawNameTags(ctx, trace, f, t, z, toScreen);
  drawFades(ctx);

  text(ctx, hud.hook[0], CX, 176, 700, "#ffffff");
  text(ctx, hud.hook[1], CX, 240, 700, "#ffffff");
  drawScoreboard(ctx, hud, story.winner);
  if (o.standIn) text(ctx, { text: o.standIn, size: 32 }, CX, 600, 700, "rgba(255,120,120,0.95)");
  if (hud.caption) richText(ctx, hud.caption, CX, 1650, 700);
  if (hud.result) {
    const age = t - story.overAt;
    const a = Math.min(1, age / 0.25);
    const s = 1 + 0.25 * Math.max(0, 1 - age / 0.3);
    if (story.winner >= 0) {
      // a soft glow in the winner's colour behind the result
      const col = ballRgb(story.winner);
      const g = ctx.createRadialGradient(CX, FIELD_CY + 20, 0, CX, FIELD_CY + 20, 460);
      g.addColorStop(0, `rgba(${col},${(0.26 * a).toFixed(3)})`);
      g.addColorStop(0.45, `rgba(${col},${(0.1 * a).toFixed(3)})`);
      g.addColorStop(1, `rgba(${col},0)`);
      ctx.fillStyle = g;
      ctx.fillRect(0, FIELD_CY - 460, W, 960);
    }
    ctx.save();
    ctx.translate(CX, FIELD_CY - 30);
    ctx.scale(s, s);
    richText(ctx, hud.result.headline, 0, 0, 800, a);
    ctx.restore();
    text(ctx, hud.result.sub, CX, FIELD_CY + 70, 700, "#ffffff", a);
    if (hud.result.decider) text(ctx, hud.result.decider, CX, FIELD_CY + 138, 600, "rgba(255,255,255,0.86)", Math.min(1, Math.max(0, (age - 0.35) / 0.3)));
  }
  if (hud.disclaimer) text(ctx, hud.disclaimer, CX, 1640, 600, "rgba(255,255,255,0.78)", Math.min(1, (t - story.overAt) / 0.4));
}
