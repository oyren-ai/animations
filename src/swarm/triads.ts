import { OYREN_BRAND } from "../brand/OyrenBrand.tsx";
import { VIDEO } from "../settings.ts";
import { easeOut } from "../theme.ts";
import { barSegments, POP_FRAMES, RING_FRAMES } from "./paint.ts";
import {
  DEFAULT_SWARM_PHYSICS,
  simulateSwarm,
  SWARM_ARENA,
  SWARM_HOLD_FRAMES,
  type SwarmArcCriteria,
  type SwarmConfig,
  type SwarmTrace,
} from "./sim.ts";
import { drawSprite, drawTypeIcon, lighten } from "./sprites.ts";
import type { SwarmDefinition, SwarmIcon, SwarmSkin } from "./themes.ts";

/**
 * Round 10 / Brief 7 viral three-way triads built directly on the exact SwarmElements engine:
 *   1. Fire, Water, Leaf: the rematch (`triad-elements-rematch`, seed 10045, score 25.54)
 *   2. Rock, Paper, Scissors with original flat-vector hand signs (`triad-rock-paper-scissors`, seed 15269, score 24.61)
 *   3. Code, Tests, Bugs (`triad-code-tests-bugs`, seed 20340, score 25.87)
 *
 * Every meaningful text label is strictly >= 30 px for phone readability, `a random simulation`
 * stays visibly on screen, and all three seeds were chosen purely by deterministic comeback search
 * (scripts/search-triad-seeds.ts) without scripting any outcome.
 */

export type TriadSlug =
  | "triad-elements-rematch"
  | "triad-rock-paper-scissors"
  | "triad-code-tests-bugs";

export interface TriadDefinition {
  readonly slug: TriadSlug;
  readonly id: string;
  readonly label: string;
  /** Header bar label shown inside the 48 px arena title bar (`>= 30 px`). */
  readonly headerBadge?: string;
  /** Optional opening badge pill shown at the top of the playfield during 0..2.8 s (e.g. `REMATCH`). */
  readonly openingPill?: string;
  /** Small on-screen chance disclaimer (`a random simulation`, `>= 30 px`). */
  readonly disclaimer: string;
  /** Optional plural verb override per team (`"WIN"` for `BUGS WIN`, default `"WINS"`). */
  readonly winVerbs?: readonly ("WINS" | "WIN")[];
  /** Optional dry subtitle line gated strictly on the actual unscripted winning team index. */
  readonly winnerSublines?: Readonly<Record<number, string>>;
  readonly rootHz: number;
  readonly skin: SwarmSkin;
  readonly config: SwarmConfig;
  readonly arc: SwarmArcCriteria;
  /** Deterministic score from `scripts/search-triad-seeds.ts`. */
  readonly seedScore: number;
}

const CYCLE_A = [
  [0, 0, 1],
  [1, 0, 0],
  [0, 1, 0],
];

const CYCLE_B = [
  [0, 1, 0],
  [0, 0, 1],
  [1, 0, 0],
];

export const TRIAD_DEFINITIONS: readonly TriadDefinition[] = [
  {
    slug: "triad-elements-rematch",
    id: "TriadElementsRematch",
    label: "Fire Water Leaf: Rematch",
    headerBadge: "REMATCH",
    disclaimer: "a random simulation",
    winnerSublines: {
      0: "from 1 to 180 · rematch",
      1: "from 1 to 180 · rematch",
      2: "from 1 to 180 · rematch",
    },
    rootHz: 130.81,
    seedScore: 25.54,
    skin: {
      title: "WHO WINS?",
      rules: "fire burns leaf · leaf drinks water · water douses fire",
      types: [
        { name: "fire", caption: "FIRE", color: "#ff6b35", icon: "fire", sound: "twinkle" },
        { name: "water", caption: "WATER", color: "#38bdf8", icon: "water", sound: "bloop" },
        { name: "leaf", caption: "LEAF", color: "#c8ff00", icon: "leaf", sound: "fwip" },
      ],
    },
    config: {
      id: "triad-elements-rematch",
      // Top #1 unscripted comeback seed over 10001..10550 (score 25.54):
      // 9 lead changes, first contact 0.17 s, Water hits 1/180 at 18.8 s, trails 166-14 at 75%, wins at 34.78 s (40.78 s total).
      seed: 10045,
      count: 180,
      types: 3,
      rules: CYCLE_A,
      radius: 25.5,
      arena: SWARM_ARENA,
      physics: { ...DEFAULT_SWARM_PHYSICS, speed: 66, chaseBoost: 0.17 },
      maxPlayFrames: 40 * 60,
      holdFrames: SWARM_HOLD_FRAMES,
    },
    arc: {
      minWinSeconds: 30,
      maxWinSeconds: 35,
      targetWinSeconds: 33,
      minLeadChanges: 4,
      maxLeadChanges: 16,
      maxComebackShare: 0.05,
    },
  },
  {
    slug: "triad-rock-paper-scissors",
    id: "TriadRockPaperScissors",
    label: "Rock Paper Scissors",
    disclaimer: "a random simulation",
    winnerSublines: {
      0: "from 1 to 180",
      1: "from 1 to 180",
      2: "from 1 to 180",
    },
    rootHz: 110.0,
    seedScore: 24.61,
    skin: {
      title: "WHO WINS?",
      rules: "rock blunts scissors · scissors cut paper · paper covers rock",
      types: [
        { name: "rock", caption: "ROCK", color: "#38bdf8", icon: "hand-rock", sound: "tok" },
        { name: "paper", caption: "PAPER", color: "#eef6fc", icon: "hand-paper", sound: "fwip" },
        { name: "scissors", caption: "SCISSORS", color: "#c8ff00", icon: "hand-scissors", sound: "snip" },
      ],
    },
    config: {
      id: "triad-rock-paper-scissors",
      // Top #1 unscripted comeback seed over 15001..15550 (score 24.61):
      // 4 lead changes, first contact 0.10 s, Paper hits 1/180 at 17.9 s, trails 166-14 at 75%, wins at 34.08 s (40.08 s total).
      seed: 15269,
      count: 180,
      types: 3,
      rules: CYCLE_A,
      radius: 25.5,
      arena: SWARM_ARENA,
      physics: { ...DEFAULT_SWARM_PHYSICS, speed: 67, chaseBoost: 0.17 },
      maxPlayFrames: 40 * 60,
      holdFrames: SWARM_HOLD_FRAMES,
    },
    arc: {
      minWinSeconds: 30,
      maxWinSeconds: 35,
      targetWinSeconds: 33,
      minLeadChanges: 4,
      maxLeadChanges: 16,
      maxComebackShare: 0.05,
    },
  },
  {
    slug: "triad-code-tests-bugs",
    id: "TriadCodeTestsBugs",
    label: "Code Tests Bugs",
    disclaimer: "a random simulation",
    winVerbs: ["WINS", "WIN", "WIN"],
    winnerSublines: {
      // Dry line shown ONLY if Bugs genuinely wins the unscripted seed (it did: seed 20340, score 25.87).
      2: "bugs win. as usual.",
    },
    rootHz: 123.47,
    seedScore: 25.87,
    skin: {
      title: "WHO WINS?",
      rules: "tests catch bugs · bugs break code · code passes tests",
      types: [
        { name: "code", caption: "CODE", color: "#38bdf8", icon: "code-bracket", sound: "blip" },
        { name: "tests", caption: "TESTS", color: "#22e568", icon: "green-check", sound: "ting" },
        { name: "bugs", caption: "BUGS", color: "#ff5c5c", icon: "bug-beetle", sound: "knock" },
      ],
    },
    config: {
      id: "triad-code-tests-bugs",
      // Top #1 unscripted comeback seed over 20001..20550 (score 25.87):
      // 6 lead changes, first contact 0.13 s, Bugs hits 1/180 at 17.5 s, trails 169-9 at 75%, wins at 32.65 s (38.65 s total).
      seed: 20340,
      count: 180,
      types: 3,
      rules: CYCLE_B,
      radius: 25.5,
      arena: SWARM_ARENA,
      physics: { ...DEFAULT_SWARM_PHYSICS, speed: 66.5, chaseBoost: 0.17 },
      maxPlayFrames: 40 * 60,
      holdFrames: SWARM_HOLD_FRAMES,
    },
    arc: {
      minWinSeconds: 30,
      maxWinSeconds: 35,
      targetWinSeconds: 33,
      minLeadChanges: 4,
      maxLeadChanges: 16,
      maxComebackShare: 0.05,
    },
  },
];

export function getTriadDefinition(slug: TriadSlug): TriadDefinition {
  const found = TRIAD_DEFINITIONS.find((d) => d.slug === slug);
  if (!found) throw new Error(`Unknown triad composition: ${slug}`);
  return found;
}

export function simulateTriadDefinition(slug: TriadSlug): SwarmTrace {
  return simulateSwarm(getTriadDefinition(slug).config);
}

export function getTriadTiming(slug: TriadSlug): { totalFrames: number; winFrame: number; holdFrames: number } {
  const trace = simulateTriadDefinition(slug);
  return { totalFrames: trace.totalFrames, winFrame: trace.winFrame, holdFrames: trace.config.holdFrames };
}

/** Adapter to feed any TriadDefinition into the unmodified `synthesizeSwarmWav` helper. */
export function asSwarmAudioDefinition(def: TriadDefinition): SwarmDefinition {
  return def as unknown as SwarmDefinition;
}

// ---------------------------------------------------------------------------
// Painter: exact SwarmElements look with >= 30 px phone-readable text everywhere
// ---------------------------------------------------------------------------

export const TRIAD_LAYOUT = {
  centerX: VIDEO.width / 2,
  titleBaseline: 262,
  rulesBaseline: 304,
  windowTop: 322,
  windowHeaderHeight: 48,
  windowRadius: 22,
  arenaLeft: (VIDEO.width - SWARM_ARENA.width) / 2,
  arenaTop: 370,
  arenaWidth: SWARM_ARENA.width,
  arenaHeight: SWARM_ARENA.height,
  barLeft: (VIDEO.width - SWARM_ARENA.width) / 2,
  barWidth: SWARM_ARENA.width,
  barTop: 1595,
  barHeight: 28,
  counterCenterY: 1662,
  columnsWidth: 840,
} as const;

export const TRIAD_SAFE = {
  left: 40,
  right: 1040,
  top: 146,
  bottom: 1708,
} as const;

export const TRIAD_MIN_FONT_PX = 30;

export interface TriadUiBox {
  readonly label: string;
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  readonly fontSize?: number;
  readonly meaningful?: boolean;
}

const FONT = '"Inter Variable", Inter, sans-serif';
const TAU = Math.PI * 2;
const DOT_STEP = 48;
const DOT_PERIOD = DOT_STEP * 3;
const CAPTION_POP_FRAMES = 14;
const OPENING_PILL_FRAMES = 168; // 2.8 s

const TRIAD_SPRITE_SCALE: Partial<Record<SwarmIcon, number>> = {
  fire: 1.16,
  water: 1.12,
  leaf: 1.16,
  "hand-rock": 1.16,
  "hand-paper": 1.22,
  "hand-scissors": 1.24,
  "code-bracket": 1.18,
  "green-check": 1.18,
  "bug-beetle": 1.2,
};

function roundRectPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const rad = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function bottomRoundRectPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const rad = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + w, y);
  ctx.lineTo(x + w, y + h - rad);
  ctx.arcTo(x + w, y + h, x + w - rad, y + h, rad);
  ctx.lineTo(x + rad, y + h);
  ctx.arcTo(x, y + h, x, y + h - rad, rad);
  ctx.closePath();
}

function easeOutBack(t: number): number {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  const u = Math.max(0, Math.min(1, t));
  return 1 + c3 * (u - 1) ** 3 + c1 * (u - 1) ** 2;
}

interface BackdropCache {
  ink: HTMLCanvasElement;
  dots: HTMLCanvasElement;
  vignette: HTMLCanvasElement;
}

let triadBackdrop: BackdropCache | null | undefined;

function getTriadBackdrop(): BackdropCache | null {
  if (triadBackdrop !== undefined) return triadBackdrop;
  triadBackdrop = null;
  if (typeof document === "undefined") return null;

  const W = VIDEO.width;
  const H = VIDEO.height;
  const L = TRIAD_LAYOUT;
  const windowCenterY = L.windowTop + (L.windowHeaderHeight + L.arenaHeight) / 2;

  const ink = document.createElement("canvas");
  ink.width = W;
  ink.height = H;
  const gi = ink.getContext("2d");
  if (!gi) return null;

  const bgGrad = gi.createLinearGradient(0, 0, 0, H);
  bgGrad.addColorStop(0, OYREN_BRAND.ink);
  bgGrad.addColorStop(0.45, "#06121a");
  bgGrad.addColorStop(0.75, "#051017");
  bgGrad.addColorStop(1, OYREN_BRAND.ink);
  gi.fillStyle = bgGrad;
  gi.fillRect(0, 0, W, H);

  const limeGlow = gi.createRadialGradient(L.centerX, windowCenterY, 120, L.centerX, windowCenterY, 720);
  limeGlow.addColorStop(0, "rgba(200, 255, 0, 0.11)");
  limeGlow.addColorStop(0.55, "rgba(200, 255, 0, 0.045)");
  limeGlow.addColorStop(1, "rgba(200, 255, 0, 0)");
  gi.fillStyle = limeGlow;
  gi.fillRect(0, 0, W, H);

  const blueGlow = gi.createRadialGradient(L.centerX, windowCenterY - 120, 40, L.centerX, windowCenterY, 820);
  blueGlow.addColorStop(0, "rgba(100, 181, 229, 0.08)");
  blueGlow.addColorStop(1, "rgba(100, 181, 229, 0)");
  gi.fillStyle = blueGlow;
  gi.fillRect(0, 0, W, H);

  const dots = document.createElement("canvas");
  dots.width = W + DOT_PERIOD;
  dots.height = H + DOT_PERIOD;
  const gd = dots.getContext("2d");
  if (!gd) return null;
  for (let row = 0, y = DOT_STEP / 2; y < dots.height; row++, y += DOT_STEP) {
    for (let col = 0, x = DOT_STEP / 2; x < dots.width; col++, x += DOT_STEP) {
      const accent = row % 3 === 0 && col % 3 === 0;
      gd.fillStyle = accent ? "rgba(200, 255, 0, 0.17)" : "rgba(148, 192, 218, 0.12)";
      gd.beginPath();
      gd.arc(x, y, accent ? 1.7 : 1.3, 0, TAU);
      gd.fill();
    }
  }

  const vignette = document.createElement("canvas");
  vignette.width = W;
  vignette.height = H;
  const gv = vignette.getContext("2d");
  if (!gv) return null;
  const vig = gv.createRadialGradient(L.centerX, H / 2, 470, L.centerX, H / 2, 1220);
  vig.addColorStop(0, "rgba(2, 5, 7, 0)");
  vig.addColorStop(1, "rgba(2, 5, 7, 0.56)");
  gv.fillStyle = vig;
  gv.fillRect(0, 0, W, H);

  triadBackdrop = { ink, dots, vignette };
  return triadBackdrop;
}

function pushBox(boxes: TriadUiBox[], box: TriadUiBox) {
  if (
    !Number.isFinite(box.left + box.right + box.top + box.bottom) ||
    box.left < TRIAD_SAFE.left - 0.5 ||
    box.right > TRIAD_SAFE.right + 0.5 ||
    box.top < TRIAD_SAFE.top - 0.5 ||
    box.bottom > TRIAD_SAFE.bottom + 0.5
  ) {
    throw new RangeError(`Triad UI box escaped safe zone: ${JSON.stringify(box)}`);
  }
  boxes.push(box);
}

let popAgeBuf = new Int16Array(0);

function popScale(age: number): number {
  if (age < 0 || age >= POP_FRAMES) return 1;
  return 1 + 0.34 * Math.sin((Math.PI * age) / POP_FRAMES);
}

export function paintTriadFrame(
  ctx: CanvasRenderingContext2D,
  definition: TriadDefinition,
  trace: SwarmTrace,
  frame: number,
): TriadUiBox[] {
  if (trace.x.length === 0) throw new Error("paintTriadFrame needs a trace recorded with positions");
  const L = TRIAD_LAYOUT;
  const boxes: TriadUiBox[] = [];
  const f = Math.max(0, Math.min(trace.totalFrames - 1, Math.round(frame)));

  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = "source-over";

  // 1. Backdrop.
  const assets = getTriadBackdrop();
  if (!assets) {
    ctx.fillStyle = OYREN_BRAND.ink;
    ctx.fillRect(0, 0, VIDEO.width, VIDEO.height);
  } else {
    ctx.drawImage(assets.ink, 0, 0);
    const u = trace.totalFrames > 0 ? f / trace.totalFrames : 0;
    ctx.drawImage(assets.dots, -((u * DOT_PERIOD) % DOT_PERIOD), -((u * 2 * DOT_PERIOD) % DOT_PERIOD));
    ctx.drawImage(assets.vignette, 0, 0);
  }

  // 2. Massive "WHO WINS?" headline (136 px Inter 900, white + lime ?).
  const title = definition.skin.title;
  const lead = title.endsWith("?") ? title.slice(0, -1) : title;
  const accent = title.endsWith("?") ? "?" : "";
  const titleFont = 136;
  const titleScaleX = 0.92;
  ctx.font = `900 ${titleFont}px ${FONT}`;
  const mFull = ctx.measureText(title);
  const mLead = ctx.measureText(lead);
  const mAcc = accent ? ctx.measureText(accent) : null;
  const kern = accent ? -titleFont * 0.02 : 0;
  const totalTitleW = (mLead.width + kern + (mAcc ? mAcc.width : 0)) * titleScaleX;
  const titleStartX = L.centerX - totalTitleW / 2;

  ctx.save();
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.translate(titleStartX, L.titleBaseline);
  ctx.scale(titleScaleX, 1);
  ctx.fillStyle = "rgba(2, 6, 9, 0.65)";
  ctx.fillText(lead, 0, 5);
  if (accent) ctx.fillText(accent, mLead.width + kern, 5);
  ctx.fillStyle = OYREN_BRAND.white;
  ctx.fillText(lead, 0, 0);
  if (accent) {
    ctx.fillStyle = OYREN_BRAND.lime;
    ctx.fillText(accent, mLead.width + kern, 0);
  }
  ctx.restore();
  pushBox(boxes, {
    label: title,
    left: L.centerX - totalTitleW / 2,
    top: L.titleBaseline - (mFull.actualBoundingBoxAscent || titleFont * 0.74),
    right: L.centerX + totalTitleW / 2,
    bottom: L.titleBaseline + (mFull.actualBoundingBoxDescent || titleFont * 0.2),
    fontSize: titleFont,
    meaningful: true,
  });

  // 3. Single-line cycle rule strictly >= 30 px (compact horizontal scaleX only if needed to fit 960 px cleanly).
  const rulesText = definition.skin.rules;
  const rulesFont = 30;
  ctx.font = `600 ${rulesFont}px ${FONT}`;
  const rm = ctx.measureText(rulesText);
  const rulesScaleX = rm.width > 950 ? 950 / rm.width : 1;
  const drawnRulesW = rm.width * rulesScaleX;
  ctx.save();
  ctx.translate(L.centerX - drawnRulesW / 2, L.rulesBaseline);
  ctx.scale(rulesScaleX, 1);
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = "rgba(2, 6, 9, 0.6)";
  ctx.fillText(rulesText, 0, 2.5);
  ctx.fillStyle = "#d5e4ef";
  ctx.fillText(rulesText, 0, 0);
  ctx.restore();
  pushBox(boxes, {
    label: rulesText,
    left: L.centerX - drawnRulesW / 2,
    top: L.rulesBaseline - (rm.actualBoundingBoxAscent || rulesFont * 0.74),
    right: L.centerX + drawnRulesW / 2,
    bottom: L.rulesBaseline + (rm.actualBoundingBoxDescent || rulesFont * 0.22),
    fontSize: rulesFont,
    meaningful: true,
  });

  // 4. Workspace arena window with 48 px header bar (>= 30 px disclaimer & rematch badge).
  const winW = L.arenaWidth;
  const winH = L.windowHeaderHeight + L.arenaHeight;
  const pulse = 0.85 + 0.15 * Math.sin((f / VIDEO.fps) * 2.1);
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  roundRectPath(ctx, L.arenaLeft, L.windowTop, winW, winH, L.windowRadius);
  ctx.strokeStyle = `rgba(200, 255, 0, ${(0.055 * pulse).toFixed(4)})`;
  ctx.lineWidth = 18;
  ctx.stroke();
  ctx.strokeStyle = `rgba(200, 255, 0, ${(0.12 * pulse).toFixed(4)})`;
  ctx.lineWidth = 6;
  ctx.stroke();
  ctx.restore();

  ctx.save();
  roundRectPath(ctx, L.arenaLeft, L.windowTop, winW, winH, L.windowRadius);
  ctx.clip();

  const surfaceGrad = ctx.createLinearGradient(0, L.arenaTop, 0, L.arenaTop + L.arenaHeight);
  surfaceGrad.addColorStop(0, "#061018");
  surfaceGrad.addColorStop(0.5, "#050c12");
  surfaceGrad.addColorStop(1, "#04090e");
  ctx.fillStyle = surfaceGrad;
  ctx.fillRect(L.arenaLeft, L.arenaTop, L.arenaWidth, L.arenaHeight);

  // Subtle symmetric coordinate grid.
  const gridStep = 56;
  const midX = L.arenaLeft + L.arenaWidth / 2;
  const midY = L.arenaTop + L.arenaHeight / 2;
  ctx.lineWidth = 1;
  for (let m = 0; m * gridStep < L.arenaWidth / 2; m++) {
    ctx.strokeStyle = m % 4 === 0 ? "rgba(116, 185, 209, 0.11)" : "rgba(116, 185, 209, 0.055)";
    const xs = m === 0 ? [midX] : [midX - m * gridStep, midX + m * gridStep];
    for (const x of xs) {
      ctx.beginPath();
      ctx.moveTo(x, L.arenaTop);
      ctx.lineTo(x, L.arenaTop + L.arenaHeight);
      ctx.stroke();
    }
  }
  for (let m = 0; m * gridStep < L.arenaHeight / 2; m++) {
    ctx.strokeStyle = m % 4 === 0 ? "rgba(116, 185, 209, 0.11)" : "rgba(116, 185, 209, 0.055)";
    const ys = m === 0 ? [midY] : [midY - m * gridStep, midY + m * gridStep];
    for (const y of ys) {
      ctx.beginPath();
      ctx.moveTo(L.arenaLeft, y);
      ctx.lineTo(L.arenaLeft + L.arenaWidth, y);
      ctx.stroke();
    }
  }
  ctx.strokeStyle = "rgba(200, 255, 0, 0.22)";
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(midX - 12, midY);
  ctx.lineTo(midX + 12, midY);
  ctx.moveTo(midX, midY - 12);
  ctx.lineTo(midX, midY + 12);
  ctx.stroke();

  // Header bar (`48 px` tall) with `>= 30 px` `a random simulation` (plus `REMATCH` on Elements Rematch).
  ctx.fillStyle = "#0b1822";
  ctx.fillRect(L.arenaLeft, L.windowTop, winW, L.windowHeaderHeight);
  ctx.strokeStyle = "rgba(200, 255, 0, 0.24)";
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(L.arenaLeft, L.arenaTop);
  ctx.lineTo(L.arenaLeft + winW, L.arenaTop);
  ctx.stroke();

  const headerCy = L.windowTop + L.windowHeaderHeight / 2;
  const dotColors = [OYREN_BRAND.lime, "#64b5e5", "#435869"];
  for (let d = 0; d < 3; d++) {
    ctx.fillStyle = dotColors[d];
    ctx.beginPath();
    ctx.arc(L.arenaLeft + 24 + d * 16, headerCy, 4.5, 0, TAU);
    ctx.fill();
  }

  const headerFont = 30;
  const headerBaseline = headerCy + 10;
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  if (definition.headerBadge) {
    const leadPart = `${definition.headerBadge}  ·  `;
    const restPart = definition.disclaimer;
    ctx.font = `800 ${headerFont}px ${FONT}`;
    const wLead = ctx.measureText(leadPart).width;
    ctx.font = `600 ${headerFont}px ${FONT}`;
    const wRest = ctx.measureText(restPart).width;
    const totalW = wLead + wRest;
    const startX = L.centerX - totalW / 2;
    ctx.font = `800 ${headerFont}px ${FONT}`;
    ctx.fillStyle = OYREN_BRAND.lime;
    ctx.fillText(leadPart, startX, headerBaseline);
    ctx.font = `600 ${headerFont}px ${FONT}`;
    ctx.fillStyle = "#b8cad8";
    ctx.fillText(restPart, startX + wLead, headerBaseline);
    pushBox(boxes, {
      label: `${definition.headerBadge} · ${definition.disclaimer}`,
      left: startX,
      top: headerBaseline - headerFont * 0.74,
      right: startX + totalW,
      bottom: headerBaseline + headerFont * 0.22,
      fontSize: headerFont,
      meaningful: true,
    });
  } else {
    ctx.font = `600 ${headerFont}px ${FONT}`;
    const dm = ctx.measureText(definition.disclaimer);
    const startX = L.centerX - dm.width / 2;
    ctx.fillStyle = "#b8cad8";
    ctx.fillText(definition.disclaimer, startX, headerBaseline);
    pushBox(boxes, {
      label: definition.disclaimer,
      left: startX,
      top: headerBaseline - headerFont * 0.74,
      right: startX + dm.width,
      bottom: headerBaseline + headerFont * 0.22,
      fontSize: headerFont,
      meaningful: true,
    });
  }
  ctx.restore();

  // 5. Sprites & additive conversion rings/sparks (exact SwarmElements look).
  const N = trace.count;
  const { types } = definition.skin;
  const base = f * N;
  const baseSize = 2.1 * trace.config.radius;
  if (popAgeBuf.length !== N) popAgeBuf = new Int16Array(N);
  popAgeBuf.fill(-1);
  const firstPop = trace.eventStart[Math.max(0, f - POP_FRAMES + 1)];
  const lastEvent = trace.eventStart[f + 1];
  for (let e = firstPop; e < lastEvent; e++) {
    popAgeBuf[trace.events[e].sprite] = f - trace.events[e].frame;
  }

  ctx.save();
  bottomRoundRectPath(ctx, L.arenaLeft, L.arenaTop, L.arenaWidth, L.arenaHeight, L.windowRadius);
  ctx.clip();
  ctx.translate(L.arenaLeft, L.arenaTop);

  const winPulse = f >= trace.winFrame ? f - trace.winFrame : -1;
  for (let i = 0; i < N; i++) {
    const t = trace.type[base + i];
    const skin = types[t];
    let scale = popScale(popAgeBuf[i]);
    if (winPulse >= 0 && t === trace.winner) {
      scale *= 1 + 0.045 * Math.sin((winPulse / 40) * TAU + i * 0.7);
    }
    const size = baseSize * (TRIAD_SPRITE_SCALE[skin.icon] ?? 1.18) * scale;
    const open = 0.5 + 0.5 * Math.sin(f * 0.19 + i * 1.7);
    drawSprite(ctx, skin.icon, trace.x[base + i], trace.y[base + i], size, trace.angle[base + i], skin.color, i, open);
  }

  const ringFirst = trace.eventStart[Math.max(0, f - RING_FRAMES + 1)];
  ctx.globalCompositeOperation = "lighter";
  ctx.lineCap = "round";
  for (let e = ringFirst; e < lastEvent; e++) {
    const event = trace.events[e];
    const age = f - event.frame;
    const u = age / RING_FRAMES;
    const color = types[event.winner].color;
    const eased = easeOut(u);
    const radius = trace.config.radius * (0.85 + 2.35 * eased);
    const fade = Math.max(0, 1 - u) ** 1.45;

    ctx.globalAlpha = fade * 0.34;
    ctx.strokeStyle = color;
    ctx.lineWidth = 8 * (1 - u) + 2;
    ctx.beginPath();
    ctx.arc(event.x, event.y, radius, 0, TAU);
    ctx.stroke();

    ctx.globalAlpha = fade * 0.88;
    ctx.strokeStyle = lighten(color, 0.35);
    ctx.lineWidth = 1.4 + 3.8 * (1 - u);
    ctx.beginPath();
    ctx.arc(event.x, event.y, radius, 0, TAU);
    ctx.stroke();

    if (age < 13) {
      const su = age / 13;
      const se = easeOut(su);
      const innerR = trace.config.radius * (0.55 + 1.65 * se);
      const outerR = innerR + trace.config.radius * (0.68 * (1 - su * 0.65));
      const baseAngle = ((event.frame * 11 + event.sprite * 23) % 360) * (Math.PI / 180);
      ctx.globalAlpha = (1 - su) ** 1.3 * 0.92;
      ctx.strokeStyle = lighten(color, 0.42);
      ctx.lineWidth = Math.max(1.4, 3.2 * (1 - su));
      ctx.beginPath();
      for (let s = 0; s < 6; s++) {
        const a = baseAngle + (s * TAU) / 6;
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        ctx.moveTo(event.x + ca * innerR, event.y + sa * innerR);
        ctx.lineTo(event.x + ca * outerR, event.y + sa * outerR);
      }
      ctx.stroke();
    }
  }
  ctx.restore();

  // Outer workspace window rim.
  roundRectPath(ctx, L.arenaLeft, L.windowTop, winW, winH, L.windowRadius);
  ctx.strokeStyle = "rgba(200, 255, 0, 0.64)";
  ctx.lineWidth = 1.8;
  ctx.stroke();

  // Optional opening pill (`REMATCH` during first 2.8 s of Elements Rematch).
  if (definition.openingPill && f < OPENING_PILL_FRAMES) {
    const fadeOut = f > OPENING_PILL_FRAMES - 24 ? (OPENING_PILL_FRAMES - f) / 24 : 1;
    const pillText = definition.openingPill;
    const pillFont = 34;
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, fadeOut));
    ctx.font = `900 ${pillFont}px ${FONT}`;
    const pm = ctx.measureText(pillText);
    const pillW = pm.width + 64;
    const pillH = 58;
    const px = L.centerX - pillW / 2;
    const py = L.arenaTop + 20;
    roundRectPath(ctx, px, py, pillW, pillH, pillH / 2);
    ctx.fillStyle = "rgba(3, 8, 10, 0.92)";
    ctx.fill();
    ctx.strokeStyle = OYREN_BRAND.lime;
    ctx.lineWidth = 2.6;
    ctx.stroke();
    ctx.textAlign = "center";
    ctx.textBaseline = "alphabetic";
    ctx.fillStyle = OYREN_BRAND.lime;
    ctx.fillText(pillText, L.centerX, py + 41);
    ctx.restore();
    pushBox(boxes, {
      label: pillText,
      left: px,
      top: py,
      right: px + pillW,
      bottom: py + pillH,
      fontSize: pillFont,
      meaningful: true,
    });
  }

  // 6. Live share bar + 3 bold icons & 66 px tabular counters.
  const K = trace.types;
  const counts = trace.counts.subarray(f * K, f * K + K);
  ctx.save();
  roundRectPath(ctx, L.barLeft, L.barTop, L.barWidth, L.barHeight, L.barHeight / 2);
  ctx.fillStyle = "#061017";
  ctx.fill();
  ctx.clip();
  const segments = barSegments(counts, L.barLeft, L.barWidth);
  for (const seg of segments) {
    if (seg.width <= 0) continue;
    ctx.fillStyle = types[seg.type].color;
    ctx.fillRect(seg.x, L.barTop, seg.width, L.barHeight);
  }
  ctx.fillStyle = OYREN_BRAND.ink;
  for (let k = 1; k < segments.length; k++) {
    if (segments[k].width > 0 && segments[k].x > L.barLeft + 1.5) {
      ctx.fillRect(segments[k].x - 2, L.barTop, 4, L.barHeight);
    }
  }
  ctx.restore();
  roundRectPath(ctx, L.barLeft + 0.75, L.barTop + 0.75, L.barWidth - 1.5, L.barHeight - 1.5, L.barHeight / 2 - 0.75);
  ctx.strokeStyle = "rgba(184, 206, 224, 0.28)";
  ctx.lineWidth = 1.5;
  ctx.stroke();
  pushBox(boxes, {
    label: "bar",
    left: L.barLeft,
    top: L.barTop,
    right: L.barLeft + L.barWidth,
    bottom: L.barTop + L.barHeight,
  });

  const iconSize = 50;
  const gap = 14;
  const numFont = 66;
  ctx.font = `800 ${numFont}px ${FONT}`;
  const cellW = Math.max(ctx.measureText("0").width, numFont * 0.58);
  const digitStrings = Array.from({ length: K }, (_, k) => String(counts[k]));
  const groupWidths = digitStrings.map((s) => iconSize + gap + s.length * cellW);
  const totalGroupsW = groupWidths.reduce((a, b) => a + b, 0);
  const spacing = Math.min(110, (L.columnsWidth - totalGroupsW) / Math.max(1, K - 1));
  const rowW = totalGroupsW + spacing * (K - 1);
  let cursor = L.centerX - rowW / 2;

  for (let k = 0; k < K; k++) {
    const left = cursor;
    cursor += groupWidths[k] + spacing;
    const iconCx = left + iconSize / 2;
    drawTypeIcon(ctx, types[k].icon, iconCx, L.counterCenterY, iconSize, types[k].color);

    const digitsLeft = left + iconSize + gap;
    const baseline = L.counterCenterY + numFont * 0.36;
    ctx.font = `800 ${numFont}px ${FONT}`;
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    for (let di = 0; di < digitStrings[k].length; di++) {
      const ch = digitStrings[k][di];
      const cw = ctx.measureText(ch).width;
      const dx = digitsLeft + di * cellW + (cellW - cw) / 2;
      ctx.fillStyle = "rgba(2, 6, 9, 0.65)";
      ctx.fillText(ch, dx, baseline + 3);
      ctx.fillStyle = types[k].color;
      ctx.fillText(ch, dx, baseline);
    }
    pushBox(boxes, {
      label: digitStrings[k],
      left: digitsLeft,
      top: baseline - numFont * 0.74,
      right: digitsLeft + digitStrings[k].length * cellW,
      bottom: baseline + numFont * 0.2,
      fontSize: numFont,
      meaningful: true,
    });
  }

  // 7. Clear 3-second winner card (`<WINNER> WINS` / `BUGS WIN` + optional sub-line).
  if (f >= trace.winFrame) {
    const skin = types[trace.winner];
    const verb = definition.winVerbs?.[trace.winner] ?? "WINS";
    const winnerWord = skin.caption;
    const suffixWord = ` ${verb}`;
    const fullLabel = `${winnerWord}${suffixWord}`;
    const subline = definition.winnerSublines?.[trace.winner];

    const t = (f - trace.winFrame) / CAPTION_POP_FRAMES;
    const scale = 0.6 + 0.4 * easeOutBack(t);
    const alpha = Math.max(0, Math.min(1, t * 2.4));
    const cx = L.centerX;
    const cy = L.arenaTop + L.arenaHeight / 2;
    const panelW = 780;
    const panelH = subline ? 224 : 168;

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(cx, cy);
    ctx.scale(scale, scale);

    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    roundRectPath(ctx, -panelW / 2, -panelH / 2, panelW, panelH, 36);
    ctx.strokeStyle = "rgba(200, 255, 0, 0.18)";
    ctx.lineWidth = 18;
    ctx.stroke();
    ctx.restore();

    roundRectPath(ctx, -panelW / 2, -panelH / 2, panelW, panelH, 36);
    ctx.fillStyle = "rgba(3, 8, 10, 0.94)";
    ctx.fill();
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = OYREN_BRAND.lime;
    ctx.stroke();

    roundRectPath(ctx, -panelW / 2 + 8, -panelH / 2 + 8, panelW - 16, panelH - 16, 28);
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = "rgba(200, 255, 0, 0.22)";
    ctx.stroke();

    let headFont = 104;
    while (headFont > 58) {
      ctx.font = `900 ${headFont}px ${FONT}`;
      if (ctx.measureText(fullLabel).width <= panelW - 88) break;
      headFont -= 1;
    }
    ctx.font = `900 ${headFont}px ${FONT}`;
    const mWin = ctx.measureText(fullLabel);
    const mName = ctx.measureText(winnerWord);
    const headBase = subline ? 12 : 30;
    const px = -mWin.width / 2;

    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    ctx.fillStyle = "rgba(0, 0, 0, 0.55)";
    ctx.fillText(fullLabel, px, headBase + 3);
    ctx.fillStyle = skin.color;
    ctx.fillText(winnerWord, px, headBase);
    ctx.fillStyle = skin.color.toLowerCase() === "#eef6fc" ? "#9cb6c9" : OYREN_BRAND.white;
    ctx.fillText(suffixWord, px + mName.width, headBase);

    if (subline) {
      const subFont = 34;
      ctx.font = `600 ${subFont}px ${FONT}`;
      const sm = ctx.measureText(subline);
      ctx.fillStyle = "#d5e4ef";
      ctx.fillText(subline, -sm.width / 2, headBase + 62);
      pushBox(boxes, {
        label: subline,
        left: cx - (scale * sm.width) / 2,
        top: cy + scale * (headBase + 62 - subFont * 0.74),
        right: cx + (scale * sm.width) / 2,
        bottom: cy + scale * (headBase + 62 + subFont * 0.22),
        fontSize: subFont,
        meaningful: true,
      });
    }
    ctx.restore();

    pushBox(boxes, {
      label: fullLabel,
      left: cx - (scale * mWin.width) / 2,
      top: cy + scale * (headBase - headFont * 0.76),
      right: cx + (scale * mWin.width) / 2,
      bottom: cy + scale * (headBase + headFont * 0.2),
      fontSize: headFont,
      meaningful: true,
    });
  }

  return boxes;
}
