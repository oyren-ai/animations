import { OYREN_BRAND } from "../brand/OyrenBrand.tsx";
import { VIDEO } from "../settings.ts";
import { barSegments } from "../swarm/paint.ts";
import { lighten } from "../swarm/sprites.ts";
import { easeOut } from "../theme.ts";
import { drawFlagBadge } from "./flags.ts";
import { CONTEST_ARENA, FLAG_MINI, FLAG_SHIELD } from "./sim.ts";
import type { ContestDefinition, ContestShape, ContestTeam, ContestTrace } from "./types.ts";

/**
 * 1080 x 1920 60 fps canvas painter for the real-world WHO WINS contests.
 *
 * Framing & phone-legibility guarantees:
 * - Symmetric about x = 540; Oyren top wordmark (y 87..137) and bottom brand band (y >= 1712) stay clear.
 * - Every meaningful text label (hook, disclaimer, stage header, share bar codes, active roster names,
 *   traits, counts, elimination toast, winner card) is rendered strictly >= 30 px.
 * - Eliminated teams visibly shrink to 0 px on the share bar, flash OUT for 0.6 s, and drop off the roster.
 * - Zero logos or brand artwork: plain text, plain colours, simple geometric shapes, and official flags only.
 */

export const CONTEST_LAYOUT = {
  centerX: VIDEO.width / 2,
  hookBaseline: 230,
  disclaimerBaseline: 284,
  windowTop: 306,
  windowHeaderHeight: 50,
  windowRadius: 22,
  arenaLeft: (VIDEO.width - CONTEST_ARENA.width) / 2,
  arenaTop: 356,
  arenaWidth: CONTEST_ARENA.width,
  arenaHeight: CONTEST_ARENA.height,
  barLeft: (VIDEO.width - CONTEST_ARENA.width) / 2,
  barWidth: CONTEST_ARENA.width,
  barTop: 1346,
  barHeight: 54,
  rosterLeft: (VIDEO.width - CONTEST_ARENA.width) / 2,
  rosterWidth: CONTEST_ARENA.width,
  rosterTop: 1416,
  rosterBottom: 1696,
} as const;

export const CONTEST_SAFE = {
  left: 40,
  right: 1040,
  top: 148,
  bottom: 1704,
} as const;

export const MIN_MEANINGFUL_FONT_PX = 30;

export interface ContestUiBox {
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
const POP_FRAMES = 12;
const RING_FRAMES = 20;
const ELIM_FLASH_FRAMES = 36; // 0.6 s OUT flash before team drops cleanly off the active roster
const TOAST_FRAMES = 68; // 1.13 s crisp elimination toast at top of playfield
const CAPTION_POP_FRAMES = 14;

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

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace("#", "");
  const n = parseInt(clean, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** Pick dark ink or crisp white text for maximum WCAG contrast against a plain team colour. */
function contrastInk(hex: string): string {
  const [r, g, b] = hexToRgb(hex);
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return lum > 0.54 ? "#040a0f" : "#ffffff";
}

function easeOutBack(t: number): number {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  const u = Math.max(0, Math.min(1, t));
  return 1 + c3 * (u - 1) ** 3 + c1 * (u - 1) ** 2;
}

// ---------------------------------------------------------------------------
// Backdrop (Oyren ink + seamless drifting dot grid + subtle vignette)
// ---------------------------------------------------------------------------

interface BackdropCache {
  ink: HTMLCanvasElement;
  dots: HTMLCanvasElement;
  vignette: HTMLCanvasElement;
}

let backdropCache: BackdropCache | null | undefined;

function getBackdrop(): BackdropCache | null {
  if (backdropCache !== undefined) return backdropCache;
  backdropCache = null;
  if (typeof document === "undefined") return null;

  const W = VIDEO.width;
  const H = VIDEO.height;
  const L = CONTEST_LAYOUT;
  const midY = L.windowTop + (L.windowHeaderHeight + L.arenaHeight) / 2;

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

  const limeGlow = gi.createRadialGradient(L.centerX, midY, 120, L.centerX, midY, 700);
  limeGlow.addColorStop(0, "rgba(200, 255, 0, 0.10)");
  limeGlow.addColorStop(0.55, "rgba(200, 255, 0, 0.04)");
  limeGlow.addColorStop(1, "rgba(200, 255, 0, 0)");
  gi.fillStyle = limeGlow;
  gi.fillRect(0, 0, W, H);

  const dots = document.createElement("canvas");
  dots.width = W + DOT_PERIOD;
  dots.height = H + DOT_PERIOD;
  const gd = dots.getContext("2d");
  if (!gd) return null;
  for (let row = 0, y = DOT_STEP / 2; y < dots.height; row++, y += DOT_STEP) {
    for (let col = 0, x = DOT_STEP / 2; x < dots.width; col++, x += DOT_STEP) {
      const accent = row % 3 === 0 && col % 3 === 0;
      gd.fillStyle = accent ? "rgba(200, 255, 0, 0.15)" : "rgba(148, 192, 218, 0.11)";
      gd.beginPath();
      gd.arc(x, y, accent ? 1.6 : 1.25, 0, TAU);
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

  backdropCache = { ink, dots, vignette };
  return backdropCache;
}

function paintBackdrop(ctx: CanvasRenderingContext2D, f: number, totalFrames: number) {
  const assets = getBackdrop();
  if (!assets) {
    ctx.fillStyle = OYREN_BRAND.ink;
    ctx.fillRect(0, 0, VIDEO.width, VIDEO.height);
    return;
  }
  ctx.drawImage(assets.ink, 0, 0);
  const u = totalFrames > 0 ? f / totalFrames : 0;
  const ox = (u * DOT_PERIOD) % DOT_PERIOD;
  const oy = (u * 2 * DOT_PERIOD) % DOT_PERIOD;
  ctx.drawImage(assets.dots, -ox, -oy);
  ctx.drawImage(assets.vignette, 0, 0);
}

// ---------------------------------------------------------------------------
// Text layout helpers (enforcing >= 30 px on meaningful labels & safe bounds)
// ---------------------------------------------------------------------------

function pushBox(boxes: ContestUiBox[], box: ContestUiBox): ContestUiBox {
  if (
    !Number.isFinite(box.left + box.right + box.top + box.bottom) ||
    box.left < CONTEST_SAFE.left - 0.5 ||
    box.right > CONTEST_SAFE.right + 0.5 ||
    box.top < CONTEST_SAFE.top - 0.5 ||
    box.bottom > CONTEST_SAFE.bottom + 0.5
  ) {
    throw new RangeError(`Contest UI box escaped safe framing zone: ${JSON.stringify(box)}`);
  }
  boxes.push(box);
  return box;
}

function fitFontSize(
  ctx: CanvasRenderingContext2D,
  text: string,
  weight: number,
  maxSize: number,
  maxWidth: number,
  minSize: number,
): number {
  let size = maxSize;
  while (size > minSize) {
    ctx.font = `${weight} ${size}px ${FONT}`;
    if (ctx.measureText(text).width <= maxWidth) break;
    size -= 0.5;
  }
  return Math.max(minSize, size);
}

function drawHookTitle(ctx: CanvasRenderingContext2D, boxes: ContestUiBox[], title: string) {
  const L = CONTEST_LAYOUT;
  const hasQ = title.endsWith("?");
  const lead = hasQ ? title.slice(0, -1) : title;
  const accent = hasQ ? "?" : "";
  const sx = 0.94;
  const maxWidth = 930;

  let fontSize = 86;
  while (fontSize > 54) {
    ctx.font = `900 ${fontSize}px ${FONT}`;
    const wLead = ctx.measureText(lead).width;
    const wAcc = accent ? ctx.measureText(accent).width : 0;
    const kern = accent ? -fontSize * 0.02 : 0;
    if ((wLead + kern + wAcc) * sx <= maxWidth) break;
    fontSize -= 0.5;
  }

  ctx.font = `900 ${fontSize}px ${FONT}`;
  const mFull = ctx.measureText(title);
  const mLead = ctx.measureText(lead);
  const mAcc = accent ? ctx.measureText(accent) : null;
  const kern = accent ? -fontSize * 0.02 : 0;
  const rawW = mLead.width + kern + (mAcc ? mAcc.width : 0);
  const totalW = rawW * sx;
  const startX = L.centerX - totalW / 2;

  ctx.save();
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.translate(startX, L.hookBaseline);
  ctx.scale(sx, 1);

  ctx.fillStyle = "rgba(2, 6, 9, 0.68)";
  ctx.fillText(lead, 0, 4);
  if (accent) ctx.fillText(accent, mLead.width + kern, 4);

  ctx.fillStyle = OYREN_BRAND.white;
  ctx.fillText(lead, 0, 0);
  if (accent) {
    ctx.fillStyle = OYREN_BRAND.lime;
    ctx.fillText(accent, mLead.width + kern, 0);
  }
  ctx.restore();

  const ascent = mFull.actualBoundingBoxAscent || fontSize * 0.75;
  const descent = mFull.actualBoundingBoxDescent || fontSize * 0.2;
  pushBox(boxes, {
    label: title,
    left: L.centerX - totalW / 2,
    top: L.hookBaseline - ascent,
    right: L.centerX + totalW / 2,
    bottom: L.hookBaseline + descent,
    fontSize,
    meaningful: true,
  });
}

function drawCenteredText(
  ctx: CanvasRenderingContext2D,
  boxes: ContestUiBox[],
  text: string,
  cx: number,
  baseline: number,
  options: {
    size: number;
    minSize?: number;
    weight?: number;
    maxWidth?: number;
    fill: string;
    meaningful?: boolean;
  },
): ContestUiBox {
  const weight = options.weight ?? 600;
  const minSize = options.minSize ?? (options.meaningful !== false ? MIN_MEANINGFUL_FONT_PX : 20);
  const fontSize = fitFontSize(ctx, text, weight, options.size, options.maxWidth ?? 920, minSize);
  ctx.font = `${weight} ${fontSize}px ${FONT}`;
  const m = ctx.measureText(text);
  const x = cx - m.width / 2;
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = "rgba(2, 6, 9, 0.62)";
  ctx.fillText(text, x, baseline + 2.5);
  ctx.fillStyle = options.fill;
  ctx.fillText(text, x, baseline);
  const ascent = m.actualBoundingBoxAscent || fontSize * 0.74;
  const descent = m.actualBoundingBoxDescent || fontSize * 0.22;
  return pushBox(boxes, {
    label: text,
    left: x,
    top: baseline - ascent,
    right: x + m.width,
    bottom: baseline + descent,
    fontSize,
    meaningful: options.meaningful ?? true,
  });
}

// ---------------------------------------------------------------------------
// Stage header text
// ---------------------------------------------------------------------------

export function getStageHeaderLabel(definition: ContestDefinition, aliveCount: number, f: number, winFrame: number, winnerName: string): string {
  if (f >= winFrame) {
    if (definition.series === "countries") return `FINAL CHAMPION · SEED #${definition.seed}`;
    return `${winnerName.toUpperCase()} WINS · SEED #${definition.seed}`;
  }
  if (definition.series === "countries") {
    if (aliveCount >= 8) return `ROUND OF 8 · KNOCKOUT`;
    if (aliveCount >= 5) return `${aliveCount} LEFT · KNOCKOUT`;
    if (aliveCount >= 3) return `SEMIFINALS · ${aliveCount} LEFT`;
    return `FINAL · 2 LEFT`;
  }
  if (definition.series === "agents") {
    if (aliveCount <= 2) return `FINAL 2 · IDENTICAL RULES`;
    if (f < 180) return `IDENTICAL RULES · SEED #${definition.seed}`;
    return `IDENTICAL RULES · ${aliveCount} LEFT`;
  }
  // Programming languages
  if (aliveCount <= 2) return `FINAL 2 · BALANCED TRAITS`;
  if (f < 180) return `6 LANGUAGES · SEED #${definition.seed}`;
  return `${aliveCount} LANGUAGES LEFT · UNIQUE TRAITS`;
}

// ---------------------------------------------------------------------------
// Workspace arena window
// ---------------------------------------------------------------------------

function paintArenaWindowBase(
  ctx: CanvasRenderingContext2D,
  boxes: ContestUiBox[],
  definition: ContestDefinition,
  aliveCount: number,
  f: number,
  winFrame: number,
  winnerName: string,
) {
  const L = CONTEST_LAYOUT;
  const winW = L.arenaWidth;
  const winH = L.windowHeaderHeight + L.arenaHeight;

  const pulse = 0.86 + 0.14 * Math.sin((f / VIDEO.fps) * 2.1);
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  roundRectPath(ctx, L.arenaLeft, L.windowTop, winW, winH, L.windowRadius);
  ctx.strokeStyle = `rgba(200, 255, 0, ${(0.05 * pulse).toFixed(4)})`;
  ctx.lineWidth = 16;
  ctx.stroke();
  ctx.strokeStyle = `rgba(200, 255, 0, ${(0.11 * pulse).toFixed(4)})`;
  ctx.lineWidth = 5;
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

  // Subtle architectural coordinate grid inside the neutral playfield.
  const gridStep = 56;
  const midX = L.arenaLeft + L.arenaWidth / 2;
  const midY = L.arenaTop + L.arenaHeight / 2;
  ctx.lineWidth = 1;
  for (let m = 0; m * gridStep < L.arenaWidth / 2; m++) {
    const major = m % 4 === 0;
    ctx.strokeStyle = major ? "rgba(116, 185, 209, 0.11)" : "rgba(116, 185, 209, 0.05)";
    const xs = m === 0 ? [midX] : [midX - m * gridStep, midX + m * gridStep];
    for (const x of xs) {
      ctx.beginPath();
      ctx.moveTo(x, L.arenaTop);
      ctx.lineTo(x, L.arenaTop + L.arenaHeight);
      ctx.stroke();
    }
  }
  for (let m = 0; m * gridStep < L.arenaHeight / 2; m++) {
    const major = m % 4 === 0;
    ctx.strokeStyle = major ? "rgba(116, 185, 209, 0.11)" : "rgba(116, 185, 209, 0.05)";
    const ys = m === 0 ? [midY] : [midY - m * gridStep, midY + m * gridStep];
    for (const y of ys) {
      ctx.beginPath();
      ctx.moveTo(L.arenaLeft, y);
      ctx.lineTo(L.arenaLeft + L.arenaWidth, y);
      ctx.stroke();
    }
  }

  // Neutral geometric center marking (sport court circle for Countries; clean crosshair for dev contests).
  if (definition.series === "countries") {
    ctx.strokeStyle = "rgba(148, 197, 224, 0.18)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(midX, midY, 130, 0, TAU);
    ctx.stroke();
    ctx.strokeStyle = "rgba(200, 255, 0, 0.16)";
    ctx.beginPath();
    ctx.arc(midX, midY, 16, 0, TAU);
    ctx.stroke();
  } else {
    ctx.strokeStyle = "rgba(200, 255, 0, 0.22)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(midX - 14, midY);
    ctx.lineTo(midX + 14, midY);
    ctx.moveTo(midX, midY - 14);
    ctx.lineTo(midX, midY + 14);
    ctx.stroke();
  }

  // Arena header bar (50 px tall) carrying the >= 30 px stage / fairness label.
  ctx.fillStyle = "#0b1822";
  ctx.fillRect(L.arenaLeft, L.windowTop, winW, L.windowHeaderHeight);
  ctx.strokeStyle = "rgba(200, 255, 0, 0.26)";
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(L.arenaLeft, L.arenaTop);
  ctx.lineTo(L.arenaLeft + winW, L.arenaTop);
  ctx.stroke();

  const headerCy = L.windowTop + L.windowHeaderHeight / 2;
  const dotColors = [OYREN_BRAND.lime, "#64b5e5", "#435869"];
  for (let d = 0; d < 3; d++) {
    ctx.fillStyle = dotColors[d];
    ctx.beginPath();
    ctx.arc(L.arenaLeft + 24 + d * 16, headerCy, 4.6, 0, TAU);
    ctx.fill();
  }

  const stageText = getStageHeaderLabel(definition, aliveCount, f, winFrame, winnerName);
  const stageColor = aliveCount <= 2 && f < winFrame ? OYREN_BRAND.lime : "#e6f1f8";
  drawCenteredText(ctx, boxes, stageText, L.centerX + 12, headerCy + 10.5, {
    size: 30,
    minSize: MIN_MEANINGFUL_FONT_PX,
    weight: 700,
    maxWidth: 830,
    fill: stageColor,
    meaningful: true,
  });

  ctx.restore();
}

function paintArenaWindowRim(ctx: CanvasRenderingContext2D) {
  const L = CONTEST_LAYOUT;
  const winW = L.arenaWidth;
  const winH = L.windowHeaderHeight + L.arenaHeight;
  roundRectPath(ctx, L.arenaLeft, L.windowTop, winW, winH, L.windowRadius);
  ctx.strokeStyle = "rgba(200, 255, 0, 0.62)";
  ctx.lineWidth = 2;
  ctx.stroke();
}

// ---------------------------------------------------------------------------
// Simple geometric sprite tokens (NO logos, NO brand artwork) & upright flags
// ---------------------------------------------------------------------------

function traceSimpleShape(ctx: CanvasRenderingContext2D, shape: ContestShape, r: number) {
  switch (shape) {
    case "circle":
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, TAU);
      return;
    case "hexagon": {
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = -Math.PI / 2 + (i * TAU) / 6;
        const px = Math.cos(a) * r * 1.06;
        const py = Math.sin(a) * r * 1.06;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      return;
    }
    case "diamond": {
      const rx = r * 1.15;
      const ry = r * 1.08;
      ctx.beginPath();
      ctx.moveTo(0, -ry);
      ctx.lineTo(rx, 0);
      ctx.lineTo(0, ry);
      ctx.lineTo(-rx, 0);
      ctx.closePath();
      return;
    }
    case "square":
    case "framed-square": {
      const s = r * 1.78;
      roundRectPath(ctx, -s / 2, -s / 2, s, s, r * 0.34);
      return;
    }
    case "pill": {
      const pw = r * 2.18;
      const ph = r * 1.66;
      roundRectPath(ctx, -pw / 2, -ph / 2, pw, ph, ph / 2);
      return;
    }
    case "flag": {
      const fw = r * 2.4;
      const fh = r * 1.6;
      roundRectPath(ctx, -fw / 2, -fh / 2, fw, fh, r * 0.25);
      return;
    }
  }
}

function drawPlainTeamSwatch(
  ctx: CanvasRenderingContext2D,
  team: ContestTeam,
  cx: number,
  cy: number,
  r: number,
) {
  if (team.shape === "flag" && team.flag) {
    drawFlagBadge(ctx, team.flag, cx, cy, r * 2.45, r * 1.62, {
      cornerRadius: 6,
      borderColor: "rgba(255, 255, 255, 0.38)",
      borderWidth: 1.5,
    });
    return;
  }
  ctx.save();
  ctx.translate(cx, cy);
  traceSimpleShape(ctx, team.shape, r);
  ctx.fillStyle = team.color;
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = "#040a0f";
  ctx.stroke();

  if (team.shape === "framed-square") {
    const inner = r * 1.24;
    roundRectPath(ctx, -inner / 2, -inner / 2, inner, inner, r * 0.2);
    ctx.strokeStyle = "rgba(4, 10, 15, 0.52)";
    ctx.lineWidth = 1.8;
    ctx.stroke();
  }
  ctx.restore();
}

function drawArenaSprite(
  ctx: CanvasRenderingContext2D,
  team: ContestTeam,
  x: number,
  y: number,
  r: number,
  angle: number,
  isMini: boolean,
  hasShield: boolean,
  scale: number,
) {
  if (team.shape === "flag" && team.flag) {
    // Keep national flags strictly upright with only a gentle sportive banking tilt (±7 deg).
    const tilt = Math.sin(angle) * 0.12;
    const fw = r * 2.55 * scale;
    const fh = r * 1.68 * scale;
    drawFlagBadge(ctx, team.flag, x, y, fw, fh, {
      cornerRadius: 6,
      borderColor: "rgba(255, 255, 255, 0.42)",
      borderWidth: 1.6,
      tiltRad: tilt,
    });
    return;
  }

  const drawR = r * scale;
  ctx.save();
  ctx.translate(x, y);

  // Subtle motion wake behind fast C++ diamonds so "few, fastest" reads visually at a glance.
  if (team.trait.speedScale >= 1.25) {
    ctx.save();
    ctx.rotate(angle);
    ctx.strokeStyle = "rgba(238, 246, 252, 0.34)";
    ctx.lineWidth = 3;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(-drawR * 1.15, 0);
    ctx.lineTo(-drawR * 1.85, 0);
    ctx.stroke();
    ctx.restore();
  }

  // Visible 2-hit outer armor shield ring around intact Rust hexagons!
  if (hasShield) {
    ctx.save();
    traceSimpleShape(ctx, "hexagon", drawR * 1.28);
    ctx.strokeStyle = lighten(team.color, 0.48);
    ctx.lineWidth = 3.2;
    ctx.stroke();
    ctx.strokeStyle = "rgba(255, 255, 255, 0.45)";
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.restore();
  }

  // Subtle drop shadow.
  ctx.save();
  ctx.translate(0, 2.5);
  traceSimpleShape(ctx, team.shape, drawR);
  ctx.fillStyle = "rgba(0, 0, 0, 0.45)";
  ctx.fill();
  ctx.restore();

  // Main plain-colour simple geometric shape.
  traceSimpleShape(ctx, team.shape, drawR);
  ctx.fillStyle = team.color;
  ctx.fill();

  // Subtle top highlight for crisp readability.
  ctx.save();
  ctx.clip();
  const sheen = ctx.createLinearGradient(0, -drawR, 0, drawR);
  sheen.addColorStop(0, "rgba(255, 255, 255, 0.22)");
  sheen.addColorStop(0.5, "rgba(255, 255, 255, 0)");
  sheen.addColorStop(1, "rgba(0, 0, 0, 0.16)");
  ctx.fillStyle = sheen;
  ctx.fillRect(-drawR * 1.5, -drawR * 1.5, drawR * 3, drawR * 3);
  ctx.restore();

  traceSimpleShape(ctx, team.shape, drawR);
  ctx.lineWidth = 2.4;
  ctx.strokeStyle = "#040a0f";
  ctx.stroke();

  if (team.shape === "framed-square") {
    const inner = drawR * 1.28;
    roundRectPath(ctx, -inner / 2, -inner / 2, inner, inner, drawR * 0.22);
    ctx.strokeStyle = "rgba(4, 10, 15, 0.48)";
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  // Plain-text short tag centered inside the sprite (never upside-down!).
  const tag = team.shortTag;
  const tagPx = Math.round(drawR * (tag.length >= 3 ? 0.72 : 0.86) * (isMini ? 0.94 : 1));
  ctx.font = `800 ${Math.max(13, tagPx)}px ${FONT}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = contrastInk(team.color);
  ctx.fillText(tag, 0, 1);

  ctx.restore();
}

// ---------------------------------------------------------------------------
// Arena sprites, TypeScript pack links, conversion & trait effects, toast
// ---------------------------------------------------------------------------

let popAgeBuf = new Int16Array(0);

function popScale(age: number): number {
  if (age < 0 || age >= POP_FRAMES) return 1;
  return 1 + 0.32 * Math.sin((Math.PI * age) / POP_FRAMES);
}

function paintArenaPlayfield(
  ctx: CanvasRenderingContext2D,
  boxes: ContestUiBox[],
  definition: ContestDefinition,
  trace: ContestTrace,
  f: number,
) {
  const L = CONTEST_LAYOUT;
  const M = trace.maxSlots;
  const base = f * M;

  if (popAgeBuf.length !== M) popAgeBuf = new Int16Array(M);
  popAgeBuf.fill(-1);
  const firstPop = trace.eventStart[Math.max(0, f - POP_FRAMES + 1)];
  const lastEvent = trace.eventStart[f + 1];
  for (let e = firstPop; e < lastEvent; e++) {
    const ev = trace.events[e];
    popAgeBuf[ev.sprite] = f - ev.frame;
  }

  ctx.save();
  bottomRoundRectPath(ctx, L.arenaLeft, L.arenaTop, L.arenaWidth, L.arenaHeight, L.windowRadius);
  ctx.clip();
  ctx.translate(L.arenaLeft, L.arenaTop);

  // Subtle pack-link lines between close teammates of any team with `flockWeight > 0` (TypeScript "pack bonus").
  for (let k = 0; k < definition.teams.length; k++) {
    const teamSpec = definition.teams[k];
    if (teamSpec.trait.flockWeight <= 0) continue;
    const pts: number[] = [];
    for (let i = 0; i < M; i++) {
      if (trace.team[base + i] === k) pts.push(i);
    }
    if (pts.length > 1) {
      ctx.save();
      ctx.strokeStyle = teamSpec.color;
      ctx.globalAlpha = 0.24;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      const linkDist2 = 96 * 96;
      for (let a = 0; a < pts.length; a++) {
        const ia = pts[a];
        const ax = trace.x[base + ia];
        const ay = trace.y[base + ia];
        for (let b = a + 1; b < pts.length; b++) {
          const ib = pts[b];
          const dx = trace.x[base + ib] - ax;
          const dy = trace.y[base + ib] - ay;
          if (dx * dx + dy * dy <= linkDist2) {
            ctx.moveTo(ax, ay);
            ctx.lineTo(trace.x[base + ib], trace.y[base + ib]);
          }
        }
      }
      ctx.stroke();
      ctx.restore();
    }
  }

  // Draw active sprites.
  const winPulse = f >= trace.winFrame ? f - trace.winFrame : -1;
  for (let i = 0; i < M; i++) {
    const t = trace.team[base + i];
    if (t === 255) continue;
    const teamSpec = definition.teams[t];
    const fl = trace.flags[base + i];
    const isMini = (fl & FLAG_MINI) !== 0;
    const hasShield = (fl & FLAG_SHIELD) !== 0;
    let scale = popScale(popAgeBuf[i]);
    if (winPulse >= 0 && t === trace.winner) {
      scale *= 1 + 0.045 * Math.sin((winPulse / 38) * TAU + i * 0.7);
    }
    const r = definition.baseRadius * (isMini ? teamSpec.trait.miniRadiusScale : 1);
    drawArenaSprite(
      ctx,
      teamSpec,
      trace.x[base + i],
      trace.y[base + i],
      r,
      trace.angle[base + i],
      isMini,
      hasShield,
      scale,
    );
  }

  // Additive conversion rings, shield-crack flashes, and twin-split bursts.
  const ringFirst = trace.eventStart[Math.max(0, f - RING_FRAMES + 1)];
  ctx.globalCompositeOperation = "lighter";
  ctx.lineCap = "round";
  for (let e = ringFirst; e < lastEvent; e++) {
    const ev = trace.events[e];
    const age = f - ev.frame;
    const u = age / RING_FRAMES;
    const eased = easeOut(u);
    const fade = Math.max(0, 1 - u) ** 1.45;
    const baseColor =
      ev.kind === "shield-crack" ? definition.teams[ev.loser].color : definition.teams[ev.winner].color;
    const radius = definition.baseRadius * (0.85 + 2.4 * eased);

    ctx.globalAlpha = fade * 0.36;
    ctx.strokeStyle = baseColor;
    ctx.lineWidth = 7.5 * (1 - u) + 2;
    ctx.beginPath();
    ctx.arc(ev.x, ev.y, radius, 0, TAU);
    ctx.stroke();

    ctx.globalAlpha = fade * 0.9;
    ctx.strokeStyle = ev.kind === "shield-crack" ? "#ffffff" : lighten(baseColor, 0.36);
    ctx.lineWidth = 1.6 + 3.6 * (1 - u);
    ctx.beginPath();
    if (ev.kind === "shield-crack") {
      // Cracked dashed arcs flying off when Rust's 2-hit shield absorbs a clash!
      for (let seg = 0; seg < 4; seg++) {
        const a0 = seg * (Math.PI / 2) + u * 0.4;
        ctx.moveTo(ev.x + Math.cos(a0) * radius, ev.y + Math.sin(a0) * radius);
        ctx.arc(ev.x, ev.y, radius, a0, a0 + 0.72);
      }
    } else if (ev.kind === "split") {
      // Twin nested ripples when Go splits into 2 fast workers!
      ctx.arc(ev.x, ev.y, radius, 0, TAU);
      ctx.moveTo(ev.x + radius * 0.62, ev.y);
      ctx.arc(ev.x, ev.y, radius * 0.62, 0, TAU);
    } else {
      ctx.arc(ev.x, ev.y, radius, 0, TAU);
    }
    ctx.stroke();

    // Radial sparks.
    if (age < 13) {
      const su = age / 13;
      const se = easeOut(su);
      const innerR = definition.baseRadius * (0.55 + 1.65 * se);
      const outerR = innerR + definition.baseRadius * (0.68 * (1 - su * 0.65));
      const baseAngle = ((ev.frame * 11 + ev.sprite * 23) % 360) * (Math.PI / 180);
      ctx.globalAlpha = (1 - su) ** 1.3 * 0.9;
      ctx.strokeStyle = lighten(baseColor, 0.44);
      ctx.lineWidth = Math.max(1.5, 3.2 * (1 - su));
      ctx.beginPath();
      for (let s = 0; s < 6; s++) {
        const a = baseAngle + (s * TAU) / 6;
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        ctx.moveTo(ev.x + ca * innerR, ev.y + sa * innerR);
        ctx.lineTo(ev.x + ca * outerR, ev.y + sa * outerR);
      }
      ctx.stroke();
    }
  }
  ctx.restore();

  // Crisp non-intrusive elimination toast at the top inside edge of the arena (when a team drops to 0).
  if (f < trace.winFrame) {
    let latestElim: (typeof trace.eliminations)[number] | null = null;
    for (const el of trace.eliminations) {
      if (f >= el.frame && f - el.frame < TOAST_FRAMES) latestElim = el;
    }
    if (latestElim) {
      const age = f - latestElim.frame;
      const alpha = age < 8 ? age / 8 : age > TOAST_FRAMES - 14 ? (TOAST_FRAMES - age) / 14 : 1;
      const elTeam = definition.teams[latestElim.team];
      const remWord =
        definition.series === "countries" && latestElim.remainingAlive === 4
          ? "SEMIFINALS"
          : definition.series === "countries" && latestElim.remainingAlive === 2
            ? "FINAL 2"
            : `${latestElim.remainingAlive} LEFT`;
      const toastLabel =
        definition.series === "countries"
          ? `${elTeam.name} KNOCKED OUT · ${remWord}`
          : `${elTeam.name} OUT · ${remWord}`;
      const pillY = L.arenaTop + 18;
      const pillH = 52;
      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
      ctx.font = `700 30px ${FONT}`;
      const tw = ctx.measureText(toastLabel).width;
      const pillW = Math.min(880, tw + 56);
      const pillX = L.centerX - pillW / 2;
      roundRectPath(ctx, pillX, pillY, pillW, pillH, 26);
      ctx.fillStyle = "rgba(4, 10, 15, 0.90)";
      ctx.fill();
      ctx.strokeStyle = elTeam.color;
      ctx.lineWidth = 2.4;
      ctx.stroke();
      drawCenteredText(ctx, boxes, toastLabel, L.centerX, pillY + 36, {
        size: 30,
        minSize: MIN_MEANINGFUL_FONT_PX,
        weight: 700,
        maxWidth: pillW - 32,
        fill: "#f1f5f9",
        meaningful: true,
      });
      ctx.restore();
    }
  }
}

// ---------------------------------------------------------------------------
// Live share bar + Active Roster (eliminated teams visibly drop off!)
// ---------------------------------------------------------------------------

function paintShareBarAndRoster(
  ctx: CanvasRenderingContext2D,
  boxes: ContestUiBox[],
  definition: ContestDefinition,
  trace: ContestTrace,
  f: number,
) {
  const L = CONTEST_LAYOUT;
  const K = trace.teamCount;
  const counts = trace.counts.subarray(f * K, f * K + K);
  let totalAlive = 0;
  let leaderIdx = -1;
  let bestCount = -1;
  let secondCount = -1;
  for (let k = 0; k < K; k++) {
    const c = counts[k];
    totalAlive += c;
    if (c > bestCount) {
      secondCount = bestCount;
      bestCount = c;
      leaderIdx = k;
    } else if (c > secondCount) {
      secondCount = c;
    }
  }
  const hasStrictLeader = bestCount > secondCount && bestCount > 0;

  // 1. Live Share Bar (54 px tall pill): eliminated teams have width = 0 and are completely gone.
  ctx.save();
  roundRectPath(ctx, L.barLeft, L.barTop, L.barWidth, L.barHeight, L.barHeight / 2);
  ctx.fillStyle = "#061017";
  ctx.fill();
  ctx.clip();

  const segments = barSegments(counts, L.barLeft, L.barWidth);
  for (const seg of segments) {
    if (seg.width <= 0) continue;
    const teamSpec = definition.teams[seg.type];
    ctx.fillStyle = teamSpec.color;
    ctx.fillRect(seg.x, L.barTop, seg.width, L.barHeight);
  }
  ctx.fillStyle = OYREN_BRAND.ink;
  for (let k = 1; k < segments.length; k++) {
    if (segments[k].width > 0 && segments[k].x > L.barLeft + 1.5) {
      ctx.fillRect(segments[k].x - 2, L.barTop, 4, L.barHeight);
    }
  }

  // Crisp 30 px short tag inside any share-bar segment wide enough to fit cleanly.
  for (const seg of segments) {
    if (seg.width < 94) continue;
    const teamSpec = definition.teams[seg.type];
    const tag = teamSpec.shortTag;
    ctx.font = `800 30px ${FONT}`;
    const tw = ctx.measureText(tag).width;
    if (tw + 24 <= seg.width) {
      const cx = seg.x + seg.width / 2;
      const baseline = L.barTop + L.barHeight / 2 + 10.5;
      ctx.textAlign = "center";
      ctx.textBaseline = "alphabetic";
      ctx.fillStyle = contrastInk(teamSpec.color);
      ctx.fillText(tag, cx, baseline);
      pushBox(boxes, {
        label: `bar:${tag}`,
        left: cx - tw / 2,
        top: L.barTop + 8,
        right: cx + tw / 2,
        bottom: L.barTop + L.barHeight - 8,
        fontSize: 30,
        meaningful: true,
      });
    }
  }
  ctx.restore();

  roundRectPath(ctx, L.barLeft + 1, L.barTop + 1, L.barWidth - 2, L.barHeight - 2, L.barHeight / 2 - 1);
  ctx.strokeStyle = "rgba(184, 206, 224, 0.34)";
  ctx.lineWidth = 2;
  ctx.stroke();
  pushBox(boxes, {
    label: "bar",
    left: L.barLeft,
    top: L.barTop,
    right: L.barLeft + L.barWidth,
    bottom: L.barTop + L.barHeight,
  });

  // 2. Active-Only Roster Grid: teams at 0 flash OUT for 0.6 s then visibly DROP OFF!
  const elimFrameByTeam = new Int32Array(K).fill(-1);
  for (const el of trace.eliminations) elimFrameByTeam[el.team] = el.frame;

  const visibleTeams: { index: number; count: number; outAge: number }[] = [];
  for (let k = 0; k < K; k++) {
    const c = counts[k];
    if (c > 0) {
      visibleTeams.push({ index: k, count: c, outAge: -1 });
    } else {
      const ef = elimFrameByTeam[k];
      if (ef >= 0 && f >= ef && f - ef < ELIM_FLASH_FRAMES) {
        visibleTeams.push({ index: k, count: 0, outAge: f - ef });
      }
    }
  }

  const countVisible = visibleTeams.length;
  if (countVisible === 0) return;

  const cols = countVisible === 1 ? 1 : 2;
  const rows = Math.ceil(countVisible / cols);
  const availH = L.rosterBottom - L.rosterTop;
  const gapX = 16;
  const gapY = rows >= 4 ? 8 : rows === 3 ? 10 : 14;
  const maxCardH = rows >= 4 ? 64 : rows === 3 ? 86 : 112;
  const cardH = Math.min(maxCardH, Math.floor((availH - gapY * (rows - 1)) / rows));
  const totalGridH = rows * cardH + (rows - 1) * gapY;
  const startY = L.rosterTop + Math.floor((availH - totalGridH) / 2);
  const cardW = cols === 1 ? 660 : (L.rosterWidth - gapX) / 2;
  const gridLeft = cols === 1 ? L.centerX - cardW / 2 : L.rosterLeft;

  for (let idx = 0; idx < countVisible; idx++) {
    const entry = visibleTeams[idx];
    const teamSpec = definition.teams[entry.index];
    const row = Math.floor(idx / cols);
    const col = idx % cols;
    const isLastOdd = cols === 2 && idx === countVisible - 1 && countVisible % 2 === 1;
    const x = isLastOdd ? L.centerX - cardW / 2 : gridLeft + col * (cardW + gapX);
    const y = startY + row * (cardH + gapY);

    const isOutFlash = entry.outAge >= 0;
    const outProgress = isOutFlash ? entry.outAge / ELIM_FLASH_FRAMES : 0;
    const cardAlpha = isOutFlash ? Math.max(0.15, 1 - outProgress * 0.88) : 1;
    const isLeader = !isOutFlash && hasStrictLeader && entry.index === leaderIdx && totalAlive > 0;
    const share = totalAlive > 0 ? entry.count / totalAlive : 0;

    ctx.save();
    ctx.globalAlpha = cardAlpha;

    // Card surface.
    roundRectPath(ctx, x, y, cardW, cardH, 14);
    ctx.fillStyle = isOutFlash ? "rgba(28, 12, 16, 0.88)" : isLeader ? "rgba(13, 27, 36, 0.94)" : "rgba(8, 17, 24, 0.90)";
    ctx.fill();

    // Left colour accent strip + live bottom share meter inside card.
    ctx.save();
    roundRectPath(ctx, x, y, cardW, cardH, 14);
    ctx.clip();
    ctx.fillStyle = isOutFlash ? "#ef4444" : teamSpec.color;
    ctx.fillRect(x, y, 7, cardH);
    if (!isOutFlash && share > 0) {
      ctx.fillStyle = teamSpec.color;
      ctx.globalAlpha = 0.28;
      ctx.fillRect(x + 7, y + cardH - 5, (cardW - 7) * share, 5);
    }
    ctx.restore();

    roundRectPath(ctx, x + 0.75, y + 0.75, cardW - 1.5, cardH - 1.5, 13.25);
    ctx.strokeStyle = isOutFlash
      ? "rgba(248, 113, 113, 0.7)"
      : isLeader
        ? OYREN_BRAND.lime
        : "rgba(148, 192, 218, 0.24)";
    ctx.lineWidth = isLeader ? 2.2 : 1.4;
    ctx.stroke();

    const hasTrait = Boolean(teamSpec.traitLabel);
    const swatchX = x + (teamSpec.shape === "flag" ? 42 : 34);
    const topLineCy = hasTrait ? y + cardH * 0.35 : y + cardH * 0.5;
    drawPlainTeamSwatch(
      ctx,
      teamSpec,
      swatchX,
      topLineCy,
      teamSpec.shape === "flag" ? 19.5 : hasTrait ? 12.5 : 14.5,
    );

    const textLeft = x + (teamSpec.shape === "flag" ? 78 : 60);
    const rightPad = 18;
    const countStr = isOutFlash ? "OUT" : String(entry.count);
    const countSize = isOutFlash ? 30 : cardH <= 68 ? 34 : 38;
    ctx.font = `800 ${countSize}px ${FONT}`;
    const countW = ctx.measureText(countStr).width;
    const countX = x + cardW - rightPad - countW;
    const countBaseline = topLineCy + countSize * 0.35;

    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    ctx.fillStyle = isOutFlash ? "#f87171" : teamSpec.color;
    ctx.fillText(countStr, countX, countBaseline);
    pushBox(boxes, {
      label: isOutFlash ? `${teamSpec.name}:OUT` : `${teamSpec.name}:${countStr}`,
      left: countX,
      top: Math.max(y, countBaseline - countSize * 0.78),
      right: countX + countW,
      bottom: Math.min(y + cardH, countBaseline + countSize * 0.2),
      fontSize: countSize,
      meaningful: true,
    });

    // Team name (>= 30 px guaranteed!).
    const nameAvailW = Math.max(120, countX - textLeft - 14);
    const targetNamePx = cardH <= 68 ? 32 : 34;
    const nameSize = fitFontSize(ctx, teamSpec.name, 700, targetNamePx, nameAvailW, MIN_MEANINGFUL_FONT_PX);
    ctx.font = `700 ${nameSize}px ${FONT}`;
    const nameM = ctx.measureText(teamSpec.name);
    const nameBaseline = topLineCy + nameSize * 0.35;
    ctx.fillStyle = isOutFlash ? "#cbd5e1" : "#f8fafc";
    ctx.fillText(teamSpec.name, textLeft, nameBaseline);
    pushBox(boxes, {
      label: teamSpec.name,
      left: textLeft,
      top: Math.max(y, nameBaseline - nameSize * 0.78),
      right: textLeft + nameM.width,
      bottom: Math.min(y + cardH, nameBaseline + nameSize * 0.2),
      fontSize: nameSize,
      meaningful: true,
    });

    // Optional 2–3 word trait line for Programming Languages (strictly >= 30 px!).
    if (hasTrait && teamSpec.traitLabel) {
      const traitText = teamSpec.traitLabel;
      const traitAvailW = cardW - (textLeft - x) - 18;
      const traitSize = fitFontSize(ctx, traitText, 600, 30, traitAvailW, MIN_MEANINGFUL_FONT_PX);
      ctx.font = `600 ${traitSize}px ${FONT}`;
      const tm = ctx.measureText(traitText);
      const traitBaseline = y + cardH * 0.8 + traitSize * 0.12;
      ctx.fillStyle = "#c8dae8";
      ctx.fillText(traitText, textLeft, traitBaseline);
      pushBox(boxes, {
        label: traitText,
        left: textLeft,
        top: Math.max(y, traitBaseline - traitSize * 0.78),
        right: textLeft + tm.width,
        bottom: Math.min(y + cardH, traitBaseline + traitSize * 0.18),
        fontSize: traitSize,
        meaningful: true,
      });
    }

    ctx.restore();
  }
}

// ---------------------------------------------------------------------------
// Winner Card (3-second celebratory hold before standard repository end card)
// ---------------------------------------------------------------------------

function paintWinnerCard(
  ctx: CanvasRenderingContext2D,
  boxes: ContestUiBox[],
  definition: ContestDefinition,
  trace: ContestTrace,
  f: number,
) {
  const L = CONTEST_LAYOUT;
  const winner = definition.teams[trace.winner];
  const t = (f - trace.winFrame) / CAPTION_POP_FRAMES;
  const scale = 0.65 + 0.35 * easeOutBack(t);
  const alpha = Math.max(0, Math.min(1, t * 2.5));

  const isCountry = definition.series === "countries" && Boolean(winner.flag);
  const panelW = 810;
  const panelH = isCountry ? 320 : 250;
  const cx = L.centerX;
  const cy = L.arenaTop + L.arenaHeight / 2;

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(cx, cy);
  ctx.scale(scale, scale);

  // Outer Oyren lime glow.
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  roundRectPath(ctx, -panelW / 2, -panelH / 2, panelW, panelH, 34);
  ctx.strokeStyle = "rgba(200, 255, 0, 0.22)";
  ctx.lineWidth = 20;
  ctx.stroke();
  ctx.restore();

  roundRectPath(ctx, -panelW / 2, -panelH / 2, panelW, panelH, 34);
  ctx.fillStyle = "rgba(3, 8, 10, 0.95)";
  ctx.fill();
  ctx.strokeStyle = OYREN_BRAND.lime;
  ctx.lineWidth = 3.6;
  ctx.stroke();

  roundRectPath(ctx, -panelW / 2 + 10, -panelH / 2 + 10, panelW - 20, panelH - 20, 26);
  ctx.strokeStyle = "rgba(200, 255, 0, 0.24)";
  ctx.lineWidth = 1.4;
  ctx.stroke();

  if (isCountry && winner.flag) {
    drawFlagBadge(ctx, winner.flag, 0, -panelH / 2 + 86, 168, 110, {
      cornerRadius: 12,
      borderColor: "rgba(255, 255, 255, 0.52)",
      borderWidth: 2.2,
    });
  } else {
    drawPlainTeamSwatch(ctx, winner, 0, -panelH / 2 + 54, 24);
  }

  const nameUpper = winner.name.toUpperCase();
  const suffix = " WINS";
  const fullHeadline = `${nameUpper}${suffix}`;
  const headlineSize = fitFontSize(ctx, fullHeadline, 900, 78, panelW - 72, 46);
  ctx.font = `900 ${headlineSize}px ${FONT}`;
  const mFull = ctx.measureText(fullHeadline);
  const mName = ctx.measureText(nameUpper);
  const headBaseline = isCountry ? 62 : 24;
  const startX = -mFull.width / 2;

  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = "rgba(0, 0, 0, 0.55)";
  ctx.fillText(fullHeadline, startX, headBaseline + 3);
  ctx.fillStyle = winner.color;
  ctx.fillText(nameUpper, startX, headBaseline);
  ctx.fillStyle = winner.color.toLowerCase() === "#eef6fc" || winner.color.toLowerCase() === "#f8fafc" ? "#a8c1d4" : OYREN_BRAND.white;
  ctx.fillText(suffix, startX + mName.width, headBaseline);

  const subText =
    definition.series === "languages" && winner.traitLabel
      ? `${winner.traitLabel} · seed #${trace.seed}`
      : definition.series === "agents"
        ? `identical rules · seed #${trace.seed}`
        : `final champion · seed #${trace.seed}`;
  const subSize = fitFontSize(ctx, subText, 600, 32, panelW - 72, MIN_MEANINGFUL_FONT_PX);
  ctx.font = `600 ${subSize}px ${FONT}`;
  const mSub = ctx.measureText(subText);
  const subBaseline = headBaseline + 56;
  ctx.fillStyle = "#c8dae8";
  ctx.fillText(subText, -mSub.width / 2, subBaseline);

  ctx.restore();

  // Record safe-zone bounding boxes for tests.
  pushBox(boxes, {
    label: fullHeadline,
    left: cx - (scale * mFull.width) / 2,
    top: cy + scale * (headBaseline - headlineSize * 0.78),
    right: cx + (scale * mFull.width) / 2,
    bottom: cy + scale * (headBaseline + headlineSize * 0.2),
    fontSize: headlineSize,
    meaningful: true,
  });
  pushBox(boxes, {
    label: subText,
    left: cx - (scale * mSub.width) / 2,
    top: cy + scale * (subBaseline - subSize * 0.78),
    right: cx + (scale * mSub.width) / 2,
    bottom: cy + scale * (subBaseline + subSize * 0.2),
    fontSize: subSize,
    meaningful: true,
  });
}

// ---------------------------------------------------------------------------
// Public entry point
// ---------------------------------------------------------------------------

export function paintContestFrame(
  ctx: CanvasRenderingContext2D,
  definition: ContestDefinition,
  trace: ContestTrace,
  frame: number,
): ContestUiBox[] {
  if (trace.x.length === 0) throw new Error("paintContestFrame requires a trace recorded with positions");
  const L = CONTEST_LAYOUT;
  const boxes: ContestUiBox[] = [];
  const f = Math.max(0, Math.min(trace.totalFrames - 1, Math.round(frame)));

  const K = trace.teamCount;
  const counts = trace.counts.subarray(f * K, f * K + K);
  let aliveCount = 0;
  for (let k = 0; k < K; k++) if (counts[k] > 0) aliveCount++;

  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = "source-over";
  paintBackdrop(ctx, f, trace.totalFrames);

  // Hook title + explicit chance disclaimer (>= 30 px on every frame).
  drawHookTitle(ctx, boxes, definition.hookTitle);
  drawCenteredText(ctx, boxes, definition.disclaimer, L.centerX, L.disclaimerBaseline, {
    size: 31,
    minSize: MIN_MEANINGFUL_FONT_PX,
    weight: 600,
    maxWidth: 940,
    fill: "#c4d6e3",
    meaningful: true,
  });

  paintArenaWindowBase(ctx, boxes, definition, aliveCount, f, trace.winFrame, definition.teams[trace.winner].name);
  paintArenaPlayfield(ctx, boxes, definition, trace, f);
  paintArenaWindowRim(ctx);
  paintShareBarAndRoster(ctx, boxes, definition, trace, f);

  if (f >= trace.winFrame) {
    paintWinnerCard(ctx, boxes, definition, trace, f);
  }
  return boxes;
}
