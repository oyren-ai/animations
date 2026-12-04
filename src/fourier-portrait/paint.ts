import { CR_COLORS, CR_FONT, clamp01, drawRoundedRect } from "../code-reels/chrome.ts";
import { FOURIER_MAX_CIRCLES, evaluateEpicycles } from "./dft.ts";
import { PORTRAIT_META } from "./portraitPath.ts";
import {
  REVEAL_SLIDE_FRAMES,
  frameStateAt,
  type FourierPortraitTrace,
  type FrameState,
} from "./sim.ts";

/**
 * Elegant dark-gallery canvas painter for FourierPortraitVanGogh (1080 x 1920 @ 30 fps).
 * Keeps top brand band (y < 172) and bottom brand band (y > 1705) completely clear.
 * Every text drawn on screen is >= 30 px for effortless phone readability.
 */

export const MIN_TEXT_PX = 30;

export const HOOK_LINE_1 = "300 spinning circles.";
export const HOOK_LINE_2 = "guess what they draw.";

export interface Rect {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

const ASPECT = PORTRAIT_META.imageW / PORTRAIT_META.imageH; // 640 / 778

/**
 * Center the actual portrait contour bounds (x in 0.304..0.880, y in 0.142..0.978)
 * dead-center inside stageCard (cx = 540, cy = 936) during drawing Acts 1-4,
 * leaving generous symmetric room around the portrait for the largest epicycle rings.
 */
const DRAW_BOX_H = 1090;
const DRAW_BOX_W = Math.round(DRAW_BOX_H * ASPECT);

export const FOURIER_LAYOUT = {
  width: 1080,
  height: 1920,
  centerX: 540,
  safeTop: 172,
  safeBottom: 1705,
  hookY1: 224,
  hookY2: 288,
  sublineY: 344,
  /** Stage card framing the spinning circles during Acts 1-4. */
  stageCard: { x: 48, y: 382, w: 984, h: 1108 } as Rect,
  /** Portrait coordinate box geometrically centered inside stageCard during Acts 1-4. */
  drawBox: {
    x: Math.round(540 - 0.5923 * DRAW_BOX_W),
    y: Math.round(936 - 0.56 * DRAW_BOX_H),
    w: DRAW_BOX_W,
    h: DRAW_BOX_H,
  } as Rect,
  /** Telemetry HUD bar under stageCard during Acts 1-4. */
  hudCard: { x: 60, y: 1520, w: 960, h: 146 } as Rect,
  /** Side-by-side panels during Act 5 reveal (exact portrait aspect ratio). */
  revealLeftBox: { x: 48, y: 422, w: 476, h: Math.round(476 / ASPECT) } as Rect,
  revealRightBox: { x: 556, y: 422, w: 476, h: Math.round(476 / ASPECT) } as Rect,
  revealCaptionY: 1044,
  revealDividerY: 1104,
  revealTitleY: 1172,
  revealArtistY: 1242,
  revealMuseumY: 1304,
  revealFactsCard: { x: 64, y: 1364, w: 952, h: 156 } as Rect,
} as const;

export type PaintingSource = CanvasImageSource | null;

const easeOutCubic = (v: number) => 1 - (1 - clamp01(v)) ** 3;
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

function fitFont(
  ctx: CanvasRenderingContext2D,
  text: string,
  weight: number,
  size: number,
  maxW: number,
  minPx = MIN_TEXT_PX,
): number {
  let px = size;
  ctx.font = `${weight} ${px}px ${CR_FONT}`;
  while (px > minPx && ctx.measureText(text).width > maxW) {
    px -= 1;
    ctx.font = `${weight} ${px}px ${CR_FONT}`;
  }
  return px;
}

function paintBackdrop(ctx: CanvasRenderingContext2D, frame: number, revealProgress: number): void {
  const { width: W, height: H, centerX: cx } = FOURIER_LAYOUT;
  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, "#08121e");
  grad.addColorStop(0.48, "#050b13");
  grad.addColorStop(1, "#03070b");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  // Subtle breathing nocturnal celestial glow
  const breath = 0.5 + 0.5 * Math.sin(frame * 0.05);
  const rad = ctx.createRadialGradient(cx, 900, 40, cx, 900, 720);
  rad.addColorStop(0, `rgba(56, 189, 248, ${(0.095 + 0.03 * breath).toFixed(3)})`);
  rad.addColorStop(0.55, `rgba(200, 255, 0, ${(0.025 + 0.018 * revealProgress).toFixed(3)})`);
  rad.addColorStop(1, "rgba(3, 7, 11, 0)");
  ctx.fillStyle = rad;
  ctx.fillRect(0, 0, W, H);

  // Delicate architectural dot field
  ctx.fillStyle = "rgba(158, 178, 196, 0.065)";
  const step = 48;
  for (let y = 184; y <= 1688; y += step) {
    for (let x = 60; x <= W - 60; x += step) {
      ctx.fillRect(x - 1, y - 1, 2, 2);
    }
  }
}

function paintHeader(ctx: CanvasRenderingContext2D, state: FrameState): void {
  const cx = FOURIER_LAYOUT.centerX;
  ctx.save();
  ctx.textBaseline = "middle";

  // Line 1: "300 spinning circles." with "300" highlighted in luminous lime
  const leadNum = "300";
  const rest1 = " spinning circles.";
  fitFont(ctx, HOOK_LINE_1, 800, 56, 980);
  const wNum = ctx.measureText(leadNum).width;
  const wRest = ctx.measureText(rest1).width;
  const x0 = cx - (wNum + wRest) / 2;
  ctx.textAlign = "left";
  ctx.fillStyle = CR_COLORS.lime;
  ctx.fillText(leadNum, x0, FOURIER_LAYOUT.hookY1);
  ctx.fillStyle = CR_COLORS.ink;
  ctx.fillText(rest1, x0 + wNum, FOURIER_LAYOUT.hookY1);

  // Line 2: "guess what they draw."
  ctx.textAlign = "center";
  fitFont(ctx, HOOK_LINE_2, 800, 52, 980);
  ctx.fillStyle = state.phase === "reveal" ? CR_COLORS.cyan : CR_COLORS.lime;
  ctx.fillText(HOOK_LINE_2, cx, FOURIER_LAYOUT.hookY2);

  // Subline
  const sub =
    state.phase === "reveal"
      ? "Discrete Fourier Transform · 1 continuous path"
      : "Real Fourier transform · 1 continuous line";
  fitFont(ctx, sub, 600, 30, 980);
  ctx.fillStyle = CR_COLORS.muted;
  ctx.fillText(sub, cx, FOURIER_LAYOUT.sublineY);
  ctx.restore();
}

function paintStageCard(ctx: CanvasRenderingContext2D, revealProgress: number): void {
  const fade = 1 - revealProgress;
  if (fade <= 0.005) return;
  const s = FOURIER_LAYOUT.stageCard;
  ctx.save();
  ctx.globalAlpha = fade;
  drawRoundedRect(ctx, s.x, s.y, s.w, s.h, 30);
  ctx.fillStyle = "rgba(6, 13, 22, 0.72)";
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = "rgba(125, 211, 252, 0.16)";
  ctx.stroke();

  // Faint crosshairs through the center of the drawing canvas
  ctx.strokeStyle = "rgba(148, 163, 184, 0.06)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(s.x + s.w / 2, s.y + 24);
  ctx.lineTo(s.x + s.w / 2, s.y + s.h - 24);
  ctx.moveTo(s.x + 24, s.y + s.h / 2);
  ctx.lineTo(s.x + s.w - 24, s.y + s.h / 2);
  ctx.stroke();
  ctx.restore();
}

function interpBox(a: Rect, b: Rect, t: number): Rect {
  return {
    x: lerp(a.x, b.x, t),
    y: lerp(a.y, b.y, t),
    w: lerp(a.w, b.w, t),
    h: lerp(a.h, b.h, t),
  };
}

/** Stroke a closed or partial Fourier curve inside `box` (isotropic scale = box.h). */
function strokeFourierPath(
  ctx: CanvasRenderingContext2D,
  xs: Float64Array,
  ys: Float64Array,
  box: Rect,
  fraction: number,
  closed: boolean,
): void {
  const n = xs.length;
  const count = closed ? n : Math.max(2, Math.floor(fraction * n));
  const scale = box.h;
  ctx.beginPath();
  ctx.moveTo(box.x + xs[0] * scale, box.y + ys[0] * scale);
  for (let i = 1; i < count; i++) {
    ctx.lineTo(box.x + xs[i] * scale, box.y + ys[i] * scale);
  }
  if (closed) ctx.closePath();
  ctx.stroke();
}

/** Multi-layer luminous pen trail + bright fresh-ink wake near the moving pen tip. */
function paintGlowingTrail(
  ctx: CanvasRenderingContext2D,
  xs: Float64Array,
  ys: Float64Array,
  box: Rect,
  fraction: number,
  closed: boolean,
  isReveal: boolean,
  completionPulse: number,
): void {
  if (fraction <= 0.001 && !closed) return;
  const scaleRatio = box.h / FOURIER_LAYOUT.drawBox.h;
  const widthScale = 0.65 + 0.35 * scaleRatio;

  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  // 1. Soft atmospheric lime-gold outer bloom
  ctx.strokeStyle = isReveal
    ? "rgba(200, 255, 0, 0.16)"
    : `rgba(200, 255, 0, ${(0.14 + 0.16 * completionPulse).toFixed(3)})`;
  ctx.lineWidth = (10 + 5 * completionPulse) * widthScale;
  strokeFourierPath(ctx, xs, ys, box, fraction, closed);

  // 2. Mid glow
  ctx.strokeStyle = `rgba(210, 255, 115, ${(0.42 + 0.25 * completionPulse).toFixed(3)})`;
  ctx.lineWidth = (4.6 + 1.5 * completionPulse) * widthScale;
  strokeFourierPath(ctx, xs, ys, box, fraction, closed);

  // 3. Crisp radiant core
  ctx.strokeStyle = completionPulse > 0.1 ? "#ffffff" : "#ebff9e";
  ctx.lineWidth = (2.3 + 0.4 * completionPulse) * widthScale;
  strokeFourierPath(ctx, xs, ys, box, fraction, closed);

  // 4. Fresh-ink warm comet tail behind the active pen tip while tracing
  if (!closed && fraction > 0.008) {
    const n = xs.length;
    const endIdx = Math.min(n - 1, Math.floor(fraction * n));
    const wakeSpan = Math.max(8, Math.floor(n * 0.055));
    const startIdx = Math.max(0, endIdx - wakeSpan);
    const scale = box.h;
    ctx.beginPath();
    ctx.moveTo(box.x + xs[startIdx] * scale, box.y + ys[startIdx] * scale);
    for (let i = startIdx + 1; i <= endIdx; i++) {
      ctx.lineTo(box.x + xs[i] * scale, box.y + ys[i] * scale);
    }
    ctx.strokeStyle = "rgba(255, 253, 224, 0.88)";
    ctx.lineWidth = 3.2 * widthScale;
    ctx.stroke();
  }

  ctx.restore();
}

/** Paint the live chain of rotating epicycle circles, radial vector arms, and glowing pen tip. */
function paintEpicycleChain(
  ctx: CanvasRenderingContext2D,
  trace: FourierPortraitTrace,
  state: FrameState,
  box: Rect,
  alpha: number,
): void {
  if (alpha <= 0.005) return;
  const { links, tipX, tipY } = evaluateEpicycles(
    trace.model,
    state.activeCircles,
    state.angle,
    state.prevCircles,
    state.morphAlpha,
  );
  const scale = box.h;
  const n = links.length;

  ctx.save();
  // Clip rings gently to the stage card so big outer circles stay elegantly framed
  const sc = FOURIER_LAYOUT.stageCard;
  drawRoundedRect(ctx, sc.x + 2, sc.y + 2, sc.w - 4, sc.h - 4, 28);
  ctx.clip();

  // 1. Thin bright rotating circles (skip sub-pixel rings < 0.7 px to keep the tip crisp)
  for (let i = 0; i < n; i++) {
    const link = links[i];
    const r = link.radius * scale;
    if (r < 0.7) continue;
    const cx = box.x + link.fromX * scale;
    const cy = box.y + link.fromY * scale;
    const rankFrac = i / Math.max(1, n);
    const isNew = i >= state.prevCircles && state.phase === "morph";
    const ringAlpha = alpha * (isNew ? 0.68 : 0.58 - 0.24 * rankFrac);
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.strokeStyle = isNew
      ? `rgba(200, 255, 0, ${ringAlpha.toFixed(3)})`
      : `rgba(147, 224, 255, ${ringAlpha.toFixed(3)})`;
    ctx.lineWidth = i < 10 ? 2.0 : 1.3;
    ctx.stroke();
  }

  // 2. Radial vector arms linking circle centers end-to-end
  ctx.beginPath();
  const originX = box.x + trace.model.dc.re * scale;
  const originY = box.y + trace.model.dc.im * scale;
  ctx.moveTo(originX, originY);
  for (let i = 0; i < n; i++) {
    ctx.lineTo(box.x + links[i].toX * scale, box.y + links[i].toY * scale);
  }
  ctx.strokeStyle = `rgba(241, 245, 249, ${(0.72 * alpha).toFixed(3)})`;
  ctx.lineWidth = 1.75;
  ctx.lineJoin = "round";
  ctx.stroke();

  // 3. Tiny bright pivot pins on the largest 16 mechanical joints + DC anchor
  ctx.fillStyle = `rgba(224, 242, 254, ${(0.88 * alpha).toFixed(3)})`;
  ctx.beginPath();
  ctx.arc(originX, originY, 4.4, 0, Math.PI * 2);
  ctx.fill();
  const pinCount = Math.min(16, n);
  for (let i = 0; i < pinCount; i++) {
    const r = links[i].radius * scale;
    if (r < 4) continue;
    ctx.beginPath();
    ctx.arc(box.x + links[i].toX * scale, box.y + links[i].toY * scale, 2.7, 0, Math.PI * 2);
    ctx.fill();
  }

  // 4. Radiant glowing pen tip at exact chain tip
  const px = box.x + tipX * scale;
  const py = box.y + tipY * scale;
  const halo = ctx.createRadialGradient(px, py, 0, px, py, 26);
  halo.addColorStop(0, `rgba(255, 255, 255, ${(0.95 * alpha).toFixed(3)})`);
  halo.addColorStop(0.28, `rgba(200, 255, 0, ${(0.78 * alpha).toFixed(3)})`);
  halo.addColorStop(0.65, `rgba(200, 255, 0, ${(0.22 * alpha).toFixed(3)})`);
  halo.addColorStop(1, "rgba(200, 255, 0, 0)");
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(px, py, 26, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = `rgba(255, 255, 255, ${alpha.toFixed(3)})`;
  ctx.beginPath();
  ctx.arc(px, py, 4.2, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

/** Paint previous stage's completed curve as a soft fading blueprint ghost during transitions. */
function paintPreviousGhost(
  ctx: CanvasRenderingContext2D,
  trace: FourierPortraitTrace,
  state: FrameState,
  box: Rect,
): void {
  if (state.stage.index === 0 || state.phase === "reveal") return;
  const local = state.frame - state.stage.startFrame;
  const ghostDuration = state.stage.morphFrames + Math.round(state.stage.traceFrames * 0.55);
  if (local >= ghostDuration) return;
  const alpha = 0.24 * (1 - local / ghostDuration);
  if (alpha <= 0.005) return;

  const prevCurve = trace.stageCurves[state.stage.index - 1];
  ctx.save();
  ctx.strokeStyle = `rgba(125, 211, 252, ${alpha.toFixed(3)})`;
  ctx.lineWidth = 1.8;
  ctx.lineJoin = "round";
  strokeFourierPath(ctx, prevCurve.xs, prevCurve.ys, box, 1, true);
  ctx.restore();
}

/** Live telemetry bar below the drawing stage (all text >= 30 px). */
function paintTelemetryHud(ctx: CanvasRenderingContext2D, trace: FourierPortraitTrace, state: FrameState): void {
  const alpha = 1 - clamp01(state.revealProgress * 1.4);
  if (alpha <= 0.005) return;
  const h = FOURIER_LAYOUT.hudCard;

  ctx.save();
  ctx.globalAlpha = alpha;
  drawRoundedRect(ctx, h.x, h.y, h.w, h.h, 24);
  ctx.fillStyle = "rgba(8, 16, 26, 0.90)";
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle =
    state.activeCircles === FOURIER_MAX_CIRCLES
      ? "rgba(200, 255, 0, 0.42)"
      : "rgba(148, 163, 184, 0.24)";
  ctx.stroke();

  const rowY = h.y + 52;
  ctx.textBaseline = "middle";

  // Left: live circle counter
  const numStr = String(state.displayCircles);
  const unitStr = ` / ${FOURIER_MAX_CIRCLES} circles`;
  ctx.textAlign = "left";
  ctx.font = `900 48px ${CR_FONT}`;
  ctx.fillStyle = CR_COLORS.lime;
  ctx.fillText(numStr, h.x + 34, rowY);
  const numW = ctx.measureText(numStr).width;
  ctx.font = `700 32px ${CR_FONT}`;
  ctx.fillStyle = CR_COLORS.ink;
  ctx.fillText(unitStr, h.x + 34 + numW, rowY + 3);

  // Right: live mathematical match %
  const pctStr = `${state.matchPercent.toFixed(1)}%`;
  const matchLabel = " match";
  ctx.textAlign = "right";
  ctx.font = `600 30px ${CR_FONT}`;
  ctx.fillStyle = CR_COLORS.muted;
  const matchW = ctx.measureText(matchLabel).width;
  ctx.fillText(matchLabel, h.x + h.w - 34, rowY + 3);
  ctx.font = `800 44px ${CR_FONT}`;
  ctx.fillStyle = CR_COLORS.cyan;
  ctx.fillText(pctStr, h.x + h.w - 34 - matchW, rowY);

  // Bottom row: 4 clean segmented stage bars (5 · 20 · 75 · 300)
  const barLeft = h.x + 34;
  const barTotalW = h.w - 68;
  const barY = h.y + 106;
  const barH = 12;
  const gap = 14;
  const segCount = trace.stages.length;
  const segW = (barTotalW - gap * (segCount - 1)) / segCount;

  for (let i = 0; i < segCount; i++) {
    const sx = barLeft + i * (segW + gap);
    drawRoundedRect(ctx, sx, barY, segW, barH, 6);
    ctx.fillStyle = "rgba(148, 163, 184, 0.18)";
    ctx.fill();

    let fill = 0;
    if (i < state.stage.index) fill = 1;
    else if (i === state.stage.index) {
      fill = state.phase === "morph" ? 0.08 * state.morphAlpha : Math.max(0.08, state.traceProgress);
    }
    if (fill > 0.001) {
      const fw = Math.max(barH, segW * fill);
      drawRoundedRect(ctx, sx, barY, fw, barH, 6);
      ctx.fillStyle = i === segCount - 1 ? CR_COLORS.lime : CR_COLORS.cyan;
      ctx.fill();
    }
  }

  ctx.restore();
}

/** Paint the side-by-side reveal: glowing 300-circle drawing on left, original Van Gogh painting on right. */
function paintRevealPanelsAndCard(
  ctx: CanvasRenderingContext2D,
  trace: FourierPortraitTrace,
  state: FrameState,
  painting: PaintingSource,
): void {
  if (state.revealProgress <= 0.001) return;
  const p = state.revealProgress;
  const leftBox = FOURIER_LAYOUT.revealLeftBox;
  const rightBox = FOURIER_LAYOUT.revealRightBox;

  // Frame behind the left drawing panel
  ctx.save();
  ctx.globalAlpha = p;
  drawRoundedRect(ctx, leftBox.x - 4, leftBox.y - 4, leftBox.w + 8, leftBox.h + 8, 22);
  ctx.fillStyle = "rgba(7, 14, 24, 0.92)";
  ctx.fill();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = "rgba(200, 255, 0, 0.58)";
  ctx.stroke();
  ctx.restore();

  // Right panel: original public-domain painting sliding in from the right
  const slideOffset = (1 - p) * 64;
  const rx = rightBox.x + slideOffset;
  const ry = rightBox.y;

  ctx.save();
  ctx.globalAlpha = p;
  drawRoundedRect(ctx, rx - 4, ry - 4, rightBox.w + 8, rightBox.h + 8, 22);
  ctx.fillStyle = "rgba(7, 14, 24, 0.95)";
  ctx.fill();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = "rgba(241, 245, 249, 0.45)";
  ctx.stroke();

  // Clipped high-quality painting render
  ctx.save();
  drawRoundedRect(ctx, rx, ry, rightBox.w, rightBox.h, 18);
  ctx.clip();
  if (painting) {
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(painting, 0, 0, PORTRAIT_META.imageW, PORTRAIT_META.imageH, rx, ry, rightBox.w, rightBox.h);
  } else {
    // Fallback gradient for headless mock-canvas tests
    const fb = ctx.createLinearGradient(rx, ry, rx, ry + rightBox.h);
    fb.addColorStop(0, "#5c7a7c");
    fb.addColorStop(1, "#334752");
    ctx.fillStyle = fb;
    ctx.fillRect(rx, ry, rightBox.w, rightBox.h);
  }

  // Brief subtle 1:1 mathematical alignment gleam over the painting (frames +24..+94 of reveal)
  const gleamLocal = state.revealLocalFrame - 24;
  if (gleamLocal > 0 && gleamLocal < 70) {
    const gleamAlpha = Math.sin((gleamLocal / 70) * Math.PI) * 0.34;
    const fullCurve = trace.stageCurves[trace.stageCurves.length - 1];
    ctx.strokeStyle = `rgba(200, 255, 0, ${gleamAlpha.toFixed(3)})`;
    ctx.lineWidth = 2.0;
    ctx.lineJoin = "round";
    strokeFourierPath(ctx, fullCurve.xs, fullCurve.ys, { x: rx, y: ry, w: rightBox.w, h: rightBox.h }, 1, true);
  }
  ctx.restore();
  ctx.restore();

  // Panel captions and artwork reveal metadata card
  const textAlpha = easeOutCubic((state.revealLocalFrame - 12) / 22);
  if (textAlpha <= 0.005) return;

  ctx.save();
  ctx.globalAlpha = textAlpha;
  ctx.textBaseline = "middle";
  ctx.textAlign = "center";

  // Left & right panel captions
  ctx.font = `800 34px ${CR_FONT}`;
  ctx.fillStyle = CR_COLORS.lime;
  ctx.fillText("300 circles", leftBox.x + leftBox.w / 2, FOURIER_LAYOUT.revealCaptionY);

  ctx.font = `700 34px ${CR_FONT}`;
  ctx.fillStyle = CR_COLORS.ink;
  ctx.fillText("Original painting", rightBox.x + rightBox.w / 2, FOURIER_LAYOUT.revealCaptionY);

  // Subtle accent bar
  drawRoundedRect(ctx, FOURIER_LAYOUT.centerX - 42, FOURIER_LAYOUT.revealDividerY, 84, 5, 3);
  ctx.fillStyle = CR_COLORS.lime;
  ctx.fill();

  // Artwork title + artist + provenance
  const rise = (1 - textAlpha) * 18;
  ctx.fillStyle = CR_COLORS.ink;
  fitFont(ctx, PORTRAIT_META.title, 900, 58, 960);
  ctx.fillText(PORTRAIT_META.title, FOURIER_LAYOUT.centerX, FOURIER_LAYOUT.revealTitleY + rise);

  const artistLine = `${PORTRAIT_META.artist} · ${PORTRAIT_META.year}`;
  ctx.fillStyle = CR_COLORS.lime;
  fitFont(ctx, artistLine, 800, 42, 960);
  ctx.fillText(artistLine, FOURIER_LAYOUT.centerX, FOURIER_LAYOUT.revealArtistY + rise);

  const museumLine = `${PORTRAIT_META.museum} · ${PORTRAIT_META.licence}`;
  ctx.fillStyle = CR_COLORS.muted;
  fitFont(ctx, museumLine, 600, 31, 960);
  ctx.fillText(museumLine, FOURIER_LAYOUT.centerX, FOURIER_LAYOUT.revealMuseumY + rise);

  // Real DFT math summary card
  const cardAlpha = easeOutCubic((state.revealLocalFrame - 24) / 22);
  if (cardAlpha > 0.005) {
    const fc = FOURIER_LAYOUT.revealFactsCard;
    const fcRise = (1 - cardAlpha) * 16;
    ctx.globalAlpha = cardAlpha;
    drawRoundedRect(ctx, fc.x, fc.y + fcRise, fc.w, fc.h, 24);
    ctx.fillStyle = "rgba(8, 16, 26, 0.90)";
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = "rgba(125, 211, 252, 0.28)";
    ctx.stroke();

    const finalMatch = trace.stageCurves[trace.stageCurves.length - 1].matchPercent.toFixed(1);
    const line1 = `${FOURIER_MAX_CIRCLES} Fourier circles · ${finalMatch}% outline match`;
    const line2 = `1 continuous path · ${PORTRAIT_META.sampleCount.toLocaleString("en-US")} DFT samples`;

    ctx.fillStyle = CR_COLORS.ink;
    fitFont(ctx, line1, 800, 34, fc.w - 48);
    ctx.fillText(line1, FOURIER_LAYOUT.centerX, fc.y + fcRise + 52);

    ctx.fillStyle = CR_COLORS.muted;
    fitFont(ctx, line2, 600, 30, fc.w - 48);
    ctx.fillText(line2, FOURIER_LAYOUT.centerX, fc.y + fcRise + 108);
  }

  ctx.restore();
}

/** Paint a single 1080 x 1920 frame of FourierPortraitVanGogh. */
export function paintFourierPortrait(
  ctx: CanvasRenderingContext2D,
  trace: FourierPortraitTrace,
  frame: number,
  painting: PaintingSource = null,
): void {
  const state = frameStateAt(trace, frame);

  paintBackdrop(ctx, frame, state.revealProgress);
  paintHeader(ctx, state);
  paintStageCard(ctx, state.revealProgress);

  // Active portrait drawing box smoothly glides from center stage to left reveal panel
  const activeBox =
    state.revealProgress > 0
      ? interpBox(FOURIER_LAYOUT.drawBox, FOURIER_LAYOUT.revealLeftBox, state.revealProgress)
      : FOURIER_LAYOUT.drawBox;

  // Draw reveal panels behind/beside the gliding Fourier drawing once reveal begins
  if (state.revealProgress > 0) {
    paintRevealPanelsAndCard(ctx, trace, state, painting);
  }

  // Previous stage faint blueprint ghost
  paintPreviousGhost(ctx, trace, state, activeBox);

  // Active glowing Fourier pen trail
  const curve = trace.stageCurves[state.stage.index];
  const isFinalStage = state.stage.index === trace.stages.length - 1;
  const isHoldComplete = state.phase === "hold" || state.phase === "reveal";
  let completionPulse = 0;
  if (isFinalStage && state.phase === "hold") {
    const holdLocal = state.frame - (state.stage.startFrame + state.stage.morphFrames + state.stage.traceFrames);
    completionPulse = Math.max(0, 1 - holdLocal / Math.max(1, state.stage.holdFrames));
  }

  if (state.phase === "trace" || isHoldComplete) {
    paintGlowingTrail(
      ctx,
      curve.xs,
      curve.ys,
      activeBox,
      isHoldComplete ? 1 : state.traceProgress,
      isHoldComplete,
      state.phase === "reveal",
      completionPulse,
    );
  }

  // Epicycle circles & rotating vector arms (fade smoothly out as reveal slides open)
  const chainAlpha = state.phase === "reveal" ? Math.max(0, 1 - state.revealLocalFrame / (REVEAL_SLIDE_FRAMES * 0.65)) : 1;
  paintEpicycleChain(ctx, trace, state, activeBox, chainAlpha);

  // Live telemetry HUD during drawing
  paintTelemetryHud(ctx, trace, state);
}
