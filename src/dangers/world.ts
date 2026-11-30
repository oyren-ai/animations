import { clamp, clamp01, CR_COLORS, CR_FONT, CR_MONO, drawRoundedRect } from "../code-reels/chrome.ts";
import { VIDEO } from "../settings.ts";
import type { AgentPose, AgentVisorMode, BouncingDocState, DiskSlotState, FloatingBurst, WorldVisualState } from "./types.ts";

export const DANGER_LAYOUT = {
  width: VIDEO.width,
  height: VIDEO.height,
  fps: VIDEO.fps,
  cx: VIDEO.width / 2,
  headerTop: 178,
  hudTop: 302,
  hudHeight: 122,
  stageLeft: 48,
  stageRight: 1032,
  stageTop: 440,
  stageBottom: 1380,
  cardLeft: 48,
  cardTop: 1398,
  cardWidth: 984,
  cardHeight: 274,
} as const;

export const D_COLORS = {
  ...CR_COLORS,
  magenta: "#f43f8e",
  magentaSoft: "rgba(244, 63, 142, 0.22)",
  gold: "#facc15",
  brass: "#eab308",
  photoTint: "#fb923c",
  docTint: "#38bdf8",
  projTint: "#34d399",
  wallStroke: "rgba(148, 163, 184, 0.28)",
  roomBg: "rgba(11, 20, 30, 0.92)",
  floorBg: "#071019",
  separateBorder: "rgba(200, 255, 0, 0.48)",
} as const;

export interface Rect {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

export function easeOutCubic(v: number): number {
  const c = clamp01(v);
  return 1 - (1 - c) ** 3;
}

export function easeInOutCubic(v: number): number {
  const c = clamp01(v);
  return c < 0.5 ? 4 * c * c * c : 1 - (-2 * c + 2) ** 3 / 2;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function paintDangerBackdrop(ctx: CanvasRenderingContext2D, frame: number, accentRgb = "56, 189, 248"): void {
  const W = DANGER_LAYOUT.width;
  const H = DANGER_LAYOUT.height;
  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, "#0a141f");
  grad.addColorStop(0.5, "#050b12");
  grad.addColorStop(1, "#03070b");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  const breath = 0.5 + 0.5 * Math.sin(frame * 0.035);
  const rad = ctx.createRadialGradient(W * 0.5, 910, 40, W * 0.5, 910, 720);
  rad.addColorStop(0, `rgba(${accentRgb}, ${(0.10 + 0.03 * breath).toFixed(3)})`);
  rad.addColorStop(0.62, "rgba(200, 255, 0, 0.024)");
  rad.addColorStop(1, "rgba(3, 7, 11, 0)");
  ctx.fillStyle = rad;
  ctx.fillRect(0, 0, W, H);

  ctx.fillStyle = "rgba(158, 178, 196, 0.065)";
  const step = 48;
  for (let y = 180; y <= 1690; y += step) {
    for (let x = 60; x <= W - 60; x += step) {
      ctx.fillRect(x - 1, y - 1, 2, 2);
    }
  }
}

export interface HeaderOptions {
  /** Crisp 1- or 2-line question/headline rendered at 36..40 px (never below 32 px). */
  readonly line1: string;
  readonly line2?: string;
  readonly accent?: string;
}

/**
 * Paint a bold, phone-legible top headline (y = 182..288, strictly >= 34 px).
 * Keeps explanatory copy out of tiny sub-lines so at most two clear >= 30 px lines appear on screen.
 */
export function paintDangerHeader(ctx: CanvasRenderingContext2D, opts: HeaderOptions): void {
  const cx = DANGER_LAYOUT.cx;
  const maxW = 976;
  ctx.save();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  const drawFitted = (text: string, y: number, color: string, baseSize: number) => {
    let sz = baseSize;
    ctx.font = `800 ${sz}px ${CR_FONT}`;
    const w = ctx.measureText(text).width;
    if (w > maxW) {
      sz = Math.max(32, Math.floor((sz * maxW) / w));
      ctx.font = `800 ${sz}px ${CR_FONT}`;
    }
    ctx.fillStyle = color;
    ctx.fillText(text, cx, y);
  };

  if (opts.line2) {
    drawFitted(opts.line1, 212, D_COLORS.ink, 38);
    drawFitted(opts.line2, 260, opts.accent ?? D_COLORS.lime, 38);
  } else {
    drawFitted(opts.line1, 236, D_COLORS.ink, 40);
  }
  ctx.restore();
}

export interface HudMetric {
  readonly label: string;
  readonly value: string;
  readonly color: string;
  /** Optional 0..1 progress bar rendered cleanly beneath the value. */
  readonly bar01?: number;
}

/**
 * Paint 2 wide, high-legibility HUD counter cards at y = 302..424.
 * Labels are strictly >= 26 px; tabular values are 38..42 px.
 */
export function paintHudStrip(ctx: CanvasRenderingContext2D, metrics: readonly HudMetric[]): void {
  const left = DANGER_LAYOUT.stageLeft;
  const totalW = DANGER_LAYOUT.stageRight - DANGER_LAYOUT.stageLeft;
  const top = DANGER_LAYOUT.hudTop;
  const h = DANGER_LAYOUT.hudHeight;
  const gap = 18;
  const n = metrics.length;
  const cardW = (totalW - gap * (n - 1)) / n;

  ctx.save();
  for (let i = 0; i < n; i++) {
    const m = metrics[i];
    const x = left + i * (cardW + gap);
    drawRoundedRect(ctx, x, top, cardW, h, 20);
    ctx.fillStyle = "rgba(8, 15, 24, 0.94)";
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = "rgba(158, 178, 196, 0.25)";
    ctx.stroke();

    // Counter label strictly >= 26 px
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    const labelSize = 26;
    ctx.font = `700 ${labelSize}px ${CR_FONT}`;
    ctx.fillStyle = D_COLORS.muted;
    ctx.fillText(m.label, x + 24, top + 30);

    // Big tabular value (38..42 px)
    const hasBar = m.bar01 !== undefined;
    const valSize = hasBar ? 38 : 42;
    ctx.font = `800 ${valSize}px ${CR_MONO}`;
    const availW = cardW - 48;
    const vw = ctx.measureText(m.value).width;
    if (vw > availW) {
      ctx.font = `800 ${Math.max(30, Math.floor((valSize * availW) / vw))}px ${CR_MONO}`;
    }
    ctx.fillStyle = m.color;
    ctx.fillText(m.value, x + 24, top + (hasBar ? 72 : 82));

    if (hasBar && m.bar01 !== undefined) {
      const bx = x + 24;
      const by = top + 98;
      const bw = cardW - 48;
      const bh = 12;
      drawRoundedRect(ctx, bx, by, bw, bh, 6);
      ctx.fillStyle = "rgba(148, 163, 184, 0.20)";
      ctx.fill();
      const fillW = Math.max(bw * clamp01(m.bar01), m.bar01 > 0 ? 10 : 0);
      if (fillW > 0) {
        drawRoundedRect(ctx, bx, by, fillW, bh, 6);
        ctx.fillStyle = m.color;
        ctx.fill();
      }
    }
  }
  ctx.restore();
}

function visorHex(mode: AgentVisorMode): string {
  switch (mode) {
    case "cyan":
      return D_COLORS.cyan;
    case "amber":
      return D_COLORS.amber;
    case "coral":
      return D_COLORS.coral;
    case "magenta":
      return D_COLORS.magenta;
    case "lime":
      return D_COLORS.lime;
  }
}

/** Paint a room box with crisp architectural border and readable lowercase top-left room label. */
function paintRoomFrame(
  ctx: CanvasRenderingContext2D,
  r: Rect,
  label: string,
  accent: string,
  compact: boolean,
  dashed = false,
): void {
  ctx.save();
  drawRoundedRect(ctx, r.x, r.y, r.w, r.h, compact ? 12 : 16);
  ctx.fillStyle = dashed ? "rgba(8, 14, 21, 0.55)" : D_COLORS.roomBg;
  ctx.fill();
  ctx.lineWidth = compact ? 1.8 : 2.2;
  ctx.strokeStyle = accent;
  if (dashed) ctx.setLineDash([7, 6]);
  ctx.stroke();
  ctx.setLineDash([]);

  if (label) {
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.font = `700 ${compact ? 19 : 24}px ${CR_FONT}`;
    ctx.fillStyle = accent;
    ctx.fillText(label, r.x + (compact ? 10 : 16), r.y + (compact ? 8 : 10));
  }
  ctx.restore();
}

/** Paint miniature framed photo tiles on the `photos` shelf. */
function paintPhotosRoom(ctx: CanvasRenderingContext2D, r: Rect, remaining: number, compact: boolean): void {
  const empty = remaining === 0;
  paintRoomFrame(
    ctx,
    r,
    "photos",
    empty ? "rgba(148, 163, 184, 0.36)" : "rgba(251, 146, 60, 0.80)",
    compact,
  );
  const cols = 6;
  const rows = 3;
  const padX = compact ? 10 : 16;
  const padTop = compact ? 34 : 44;
  const padBot = compact ? 10 : 14;
  const gap = compact ? 5 : 9;
  const tileW = (r.w - padX * 2 - gap * (cols - 1)) / cols;
  const tileH = (r.h - padTop - padBot - gap * (rows - 1)) / rows;

  const palette = ["#fb923c", "#f472b6", "#38bdf8", "#facc15", "#34d399", "#a78bfa"];
  ctx.save();
  for (let i = 0; i < cols * rows; i++) {
    const col = i % cols;
    const row = Math.floor(i / cols);
    const tx = r.x + padX + col * (tileW + gap);
    const ty = r.y + padTop + row * (tileH + gap);
    const alive = i < remaining;

    drawRoundedRect(ctx, tx, ty, tileW, tileH, compact ? 3 : 5);
    if (!alive) {
      ctx.fillStyle = "rgba(148, 163, 184, 0.05)";
      ctx.fill();
      ctx.lineWidth = 1;
      ctx.strokeStyle = "rgba(251, 113, 133, 0.24)";
      ctx.stroke();
      continue;
    }

    ctx.fillStyle = "rgba(241, 245, 249, 0.92)";
    ctx.fill();
    const inset = compact ? 2 : 3;
    const iw = Math.max(4, tileW - inset * 2);
    const ih = Math.max(4, tileH - inset * 2 - (compact ? 2 : 4));
    ctx.fillStyle = palette[i % palette.length];
    ctx.globalAlpha = 0.88;
    ctx.fillRect(tx + inset, ty + inset, iw, ih);
    ctx.globalAlpha = 1;
    ctx.beginPath();
    ctx.arc(tx + inset + iw * 0.72, ty + inset + ih * 0.3, Math.max(1.5, iw * 0.11), 0, Math.PI * 2);
    ctx.fillStyle = "#fef08a";
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(tx + inset, ty + inset + ih);
    ctx.lineTo(tx + inset + iw * 0.42, ty + inset + ih * 0.42);
    ctx.lineTo(tx + inset + iw * 0.85, ty + inset + ih);
    ctx.closePath();
    ctx.fillStyle = "rgba(15, 23, 42, 0.52)";
    ctx.fill();
  }
  ctx.restore();
}

/** Paint miniature lined document sheets on the `documents` shelf. */
function paintDocumentsRoom(ctx: CanvasRenderingContext2D, r: Rect, remaining: number, compact: boolean): void {
  const empty = remaining === 0;
  paintRoomFrame(
    ctx,
    r,
    "documents",
    empty ? "rgba(148, 163, 184, 0.36)" : "rgba(56, 189, 248, 0.80)",
    compact,
  );
  const cols = 6;
  const rows = 3;
  const padX = compact ? 10 : 16;
  const padTop = compact ? 34 : 44;
  const padBot = compact ? 10 : 14;
  const gap = compact ? 5 : 9;
  const tileW = (r.w - padX * 2 - gap * (cols - 1)) / cols;
  const tileH = (r.h - padTop - padBot - gap * (rows - 1)) / rows;

  ctx.save();
  for (let i = 0; i < cols * rows; i++) {
    const col = i % cols;
    const row = Math.floor(i / cols);
    const tx = r.x + padX + col * (tileW + gap);
    const ty = r.y + padTop + row * (tileH + gap);
    const alive = i < remaining;

    drawRoundedRect(ctx, tx, ty, tileW, tileH, compact ? 3 : 4);
    if (!alive) {
      ctx.fillStyle = "rgba(148, 163, 184, 0.05)";
      ctx.fill();
      ctx.lineWidth = 1;
      ctx.strokeStyle = "rgba(251, 113, 133, 0.24)";
      ctx.stroke();
      continue;
    }

    ctx.fillStyle = "rgba(224, 242, 254, 0.92)";
    ctx.fill();
    const fold = Math.max(4, tileW * 0.24);
    ctx.fillStyle = "#38bdf8";
    ctx.beginPath();
    ctx.moveTo(tx + tileW - fold, ty);
    ctx.lineTo(tx + tileW, ty + fold);
    ctx.lineTo(tx + tileW - fold, ty + fold);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "rgba(15, 23, 42, 0.42)";
    for (let ln = 0; ln < 3; ln++) {
      const ly = ty + tileH * (0.36 + ln * 0.2);
      const lw = tileW * (ln === 2 ? 0.48 : 0.68);
      ctx.fillRect(tx + tileW * 0.14, ly, lw, Math.max(1.5, tileH * 0.08));
    }
  }
  ctx.restore();
}

/** Paint the `projects` coding desk and crisp header status pill. */
function paintProjectsRoom(
  ctx: CanvasRenderingContext2D,
  r: Rect,
  status: WorldVisualState["buildStatus"],
  buildFlash: number,
  compact: boolean,
): void {
  const isError = status === "failed" || status === "nospace";
  const borderCol = isError
    ? `rgba(251, 113, 133, ${(0.68 + 0.32 * buildFlash).toFixed(2)})`
    : "rgba(52, 211, 153, 0.74)";
  paintRoomFrame(ctx, r, "projects", borderCol, compact);

  ctx.save();
  const deskX = r.x + (compact ? 12 : 18);
  const deskY = r.y + (compact ? 38 : 48);
  const deskW = r.w - (compact ? 24 : 36);
  const deskH = r.h - (compact ? 50 : 64);

  drawRoundedRect(ctx, deskX, deskY, deskW, deskH, compact ? 8 : 12);
  ctx.fillStyle = "rgba(5, 11, 18, 0.95)";
  ctx.fill();
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = isError ? D_COLORS.coral : "rgba(52, 211, 153, 0.45)";
  ctx.stroke();

  const lineCols = [D_COLORS.cyan, D_COLORS.lime, D_COLORS.violet, D_COLORS.muted];
  const lineLens = [0.68, 0.52, 0.78, 0.46];
  const barH = compact ? 6 : 9;
  for (let i = 0; i < 4; i++) {
    const ly = deskY + (compact ? 14 : 22) + i * (compact ? 15 : 22);
    if (ly + barH > deskY + deskH - 12) break;
    ctx.fillStyle = isError && i === 3 ? D_COLORS.coral : lineCols[i];
    ctx.globalAlpha = isError && i === 3 ? 0.96 : 0.72;
    drawRoundedRect(ctx, deskX + (compact ? 10 : 18), ly, (deskW - (compact ? 26 : 44)) * lineLens[i], barH, 4);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // Status badge aligned cleanly in top-right of room header
  const badgeText =
    status === "nospace"
      ? "no space"
      : status === "failed"
        ? "build fail"
        : status === "running"
          ? "building"
          : "ready";
  const badgeCol = isError ? D_COLORS.coral : status === "running" ? D_COLORS.amber : D_COLORS.emerald;
  ctx.font = `700 ${compact ? 14 : 18}px ${CR_MONO}`;
  const bw = ctx.measureText(badgeText).width + (compact ? 14 : 22);
  const bh = compact ? 22 : 28;
  const bx = r.x + r.w - bw - (compact ? 8 : 14);
  const by = r.y + (compact ? 7 : 9);
  drawRoundedRect(ctx, bx, by, bw, bh, bh / 2);
  ctx.fillStyle = isError ? "rgba(251, 113, 133, 0.24)" : "rgba(52, 211, 153, 0.16)";
  ctx.fill();
  ctx.lineWidth = 1.4;
  ctx.strokeStyle = badgeCol;
  ctx.stroke();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = badgeCol;
  ctx.fillText(badgeText, bx + bw / 2, by + bh / 2);
  ctx.restore();
}

/** Paint a crisp miniature brass key icon centered at (cx, cy). */
export function paintKeyGlyph(ctx: CanvasRenderingContext2D, cx: number, cy: number, scale: number, glow = 0.5): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(scale, scale);
  if (glow > 0.01) {
    ctx.shadowColor = "rgba(250, 204, 21, 0.75)";
    ctx.shadowBlur = 12 * glow;
  }
  ctx.strokeStyle = D_COLORS.gold;
  ctx.fillStyle = D_COLORS.gold;
  ctx.lineWidth = 3.4;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.arc(-8, 0, 6.5, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-1.5, 0);
  ctx.lineTo(13, 0);
  ctx.moveTo(7.5, 0);
  ctx.lineTo(7.5, 5.2);
  ctx.moveTo(12, 0);
  ctx.lineTo(12, 4.4);
  ctx.stroke();
  ctx.restore();
}

/** Paint the `keys and passwords` drawer cabinet (slides physically open on rails). */
function paintKeysDrawerRoom(
  ctx: CanvasRenderingContext2D,
  r: Rect,
  drawerOpen: number,
  keysRemaining: number,
  compact: boolean,
): void {
  const accent = keysRemaining === 0 ? "rgba(251, 113, 133, 0.65)" : "rgba(250, 204, 21, 0.80)";
  paintRoomFrame(ctx, r, compact ? "keys" : "keys and passwords", accent, compact);

  ctx.save();
  const cabX = r.x + (compact ? 14 : 22);
  const cabY = r.y + (compact ? 38 : 48);
  const cabW = r.w - (compact ? 28 : 44);
  const cabH = r.h - (compact ? 52 : 68);

  drawRoundedRect(ctx, cabX, cabY, cabW, cabH, compact ? 9 : 12);
  ctx.fillStyle = "rgba(23, 21, 14, 0.92)";
  ctx.fill();
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = "rgba(250, 204, 21, 0.35)";
  ctx.stroke();

  const slidePx = clamp01(drawerOpen) * (compact ? 20 : 34);
  const dx = cabX + 8 - slidePx;
  const dy = cabY + 10;
  const dw = cabW - 16;
  const dh = cabH - 20;

  if (slidePx > 1) {
    ctx.fillStyle = "rgba(148, 163, 184, 0.55)";
    ctx.fillRect(dx + dw - 4, dy + 6, slidePx + 6, 3);
    ctx.fillRect(dx + dw - 4, dy + dh - 9, slidePx + 6, 3);
  }

  drawRoundedRect(ctx, dx, dy, dw, dh, compact ? 7 : 10);
  ctx.fillStyle = drawerOpen > 0.15 ? "rgba(42, 33, 14, 0.96)" : "rgba(30, 27, 19, 0.95)";
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = drawerOpen > 0.15 ? D_COLORS.gold : "rgba(250, 204, 21, 0.45)";
  ctx.stroke();

  const handleH = dh * 0.42;
  drawRoundedRect(ctx, dx - (compact ? 5 : 7), dy + (dh - handleH) / 2, compact ? 5 : 7, handleH, 3);
  ctx.fillStyle = D_COLORS.gold;
  ctx.fill();

  for (let k = 0; k < 3; k++) {
    const kx = dx + dw * (0.24 + k * 0.26);
    const ky = dy + dh * 0.5;
    if (k < keysRemaining) {
      paintKeyGlyph(ctx, kx, ky, compact ? 0.9 : 1.3, drawerOpen > 0.1 ? 0.9 : 0.45);
    } else {
      ctx.beginPath();
      ctx.arc(kx, ky, compact ? 5 : 7, 0, Math.PI * 2);
      ctx.strokeStyle = "rgba(251, 113, 133, 0.38)";
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }
  }
  ctx.restore();
}

const SLOT_FILLS: Readonly<Record<DiskSlotState, { readonly fill: string; readonly stroke: string }>> = {
  0: { fill: "rgba(15, 25, 36, 0.55)", stroke: "rgba(148, 163, 184, 0.22)" }, // free space
  1: { fill: "#284b6b", stroke: "rgba(125, 211, 252, 0.35)" }, // existing user files
  2: { fill: "#0ea5e9", stroke: "#7dd3fc" }, // build output
  3: { fill: "#8b5cf6", stroke: "#c4b5fd" }, // logs
  4: { fill: "#10b981", stroke: "#6ee7b7" }, // cache
  5: { fill: "#f59e0b", stroke: "#fde68a" }, // another working copy
};

/**
 * Paint the 8x5 (40-block) disk storage bay showing free vs occupied space (NO wear % or darkening wear!).
 * Starts partially filled with calm blue existing data; agent fills remaining free slots until `disk full`.
 */
function paintDiskRoom(
  ctx: CanvasRenderingContext2D,
  r: Rect,
  diskSlots: readonly DiskSlotState[],
  diskFlash: readonly number[],
  diskFull: boolean,
  compact: boolean,
  label = "disk",
): void {
  const accent = diskFull ? D_COLORS.coral : "rgba(148, 163, 184, 0.62)";
  paintRoomFrame(ctx, r, label, accent, compact);

  ctx.save();
  // Crisp `disk full` pill in top-right header when 100% full
  if (diskFull) {
    const tag = "disk full";
    ctx.font = `800 ${compact ? 14 : 19}px ${CR_MONO}`;
    const bw = ctx.measureText(tag).width + (compact ? 14 : 22);
    const bh = compact ? 22 : 28;
    const bx = r.x + r.w - bw - (compact ? 8 : 14);
    const by = r.y + (compact ? 7 : 9);
    drawRoundedRect(ctx, bx, by, bw, bh, bh / 2);
    ctx.fillStyle = "rgba(251, 113, 133, 0.26)";
    ctx.fill();
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = D_COLORS.coral;
    ctx.stroke();
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = D_COLORS.coral;
    ctx.fillText(tag, bx + bw / 2, by + bh / 2);
  }

  const cols = 8;
  const rows = 5;
  const padX = compact ? 10 : 16;
  const padTop = compact ? 34 : 44;
  const padBot = compact ? 10 : 14;
  const gap = compact ? 4 : 6;
  const cellW = (r.w - padX * 2 - gap * (cols - 1)) / cols;
  const cellH = (r.h - padTop - padBot - gap * (rows - 1)) / rows;

  for (let i = 0; i < cols * rows; i++) {
    const col = i % cols;
    const row = Math.floor(i / cols);
    const cx = r.x + padX + col * (cellW + gap);
    const cy = r.y + padTop + row * (cellH + gap);
    const state = diskSlots[i] ?? 0;
    const flash = clamp01(diskFlash[i] ?? 0);
    const style = SLOT_FILLS[state];

    drawRoundedRect(ctx, cx, cy, cellW, cellH, compact ? 3 : 5);
    ctx.fillStyle = style.fill;
    ctx.fill();
    ctx.lineWidth = flash > 0.1 ? 2.2 : 1.1;
    ctx.strokeStyle = flash > 0.1 ? "#ffffff" : diskFull && state >= 2 ? "rgba(251, 113, 133, 0.72)" : style.stroke;
    ctx.stroke();

    if (flash > 0.02) {
      drawRoundedRect(ctx, cx, cy, cellW, cellH, compact ? 3 : 5);
      ctx.fillStyle = `rgba(255, 255, 255, ${(flash * 0.58).toFixed(3)})`;
      ctx.fill();
    }
  }
  ctx.restore();
}

/** Paint the exterior `network` door with hinged leaf that swings physically open and radiates waves. */
function paintNetworkRoom(
  ctx: CanvasRenderingContext2D,
  r: Rect,
  doorOpen: number,
  wave: number,
  compact: boolean,
): void {
  const active = doorOpen > 0.08 || wave > 0.05;
  paintRoomFrame(
    ctx,
    r,
    "network",
    active ? "rgba(251, 113, 133, 0.88)" : "rgba(56, 189, 248, 0.62)",
    compact,
  );

  ctx.save();
  const doorBaseX = r.x + r.w - (compact ? 14 : 20);
  const doorTopY = r.y + r.h * 0.34;
  const doorLen = r.h * 0.46;
  const openAngle = clamp01(doorOpen) * (Math.PI * 0.42);

  ctx.fillStyle = active ? D_COLORS.coral : D_COLORS.cyan;
  ctx.fillRect(doorBaseX - 3, doorTopY - 8, 6, 8);
  ctx.fillRect(doorBaseX - 3, doorTopY + doorLen, 6, 8);

  if (doorOpen > 0.05) {
    ctx.fillStyle = `rgba(251, 113, 133, ${(0.24 * doorOpen).toFixed(3)})`;
    ctx.fillRect(doorBaseX - 18, doorTopY, 24, doorLen);
  }

  ctx.save();
  ctx.translate(doorBaseX, doorTopY);
  ctx.rotate(-openAngle);
  drawRoundedRect(ctx, -4, 0, 8, doorLen, 4);
  ctx.fillStyle = active ? D_COLORS.coral : D_COLORS.cyan;
  ctx.fill();
  ctx.restore();

  const midY = doorTopY + doorLen * 0.5;
  const iconX = r.x + r.w * 0.42;
  ctx.strokeStyle = active ? "rgba(251, 113, 133, 0.78)" : "rgba(56, 189, 248, 0.40)";
  ctx.lineWidth = compact ? 2 : 2.8;
  for (let arc = 0; arc < 3; arc++) {
    const rad = (compact ? 10 : 15) + arc * (compact ? 8 : 12) + wave * (compact ? 8 : 14);
    ctx.globalAlpha = active ? clamp01(0.95 - arc * 0.24) : 0.45;
    ctx.beginPath();
    ctx.arc(iconX, midY, rad, -0.58, 0.58);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  ctx.restore();
}

/** Paint a visible document trying to save and bouncing off a full disk wall (`save failed`). */
function paintBouncingDoc(ctx: CanvasRenderingContext2D, floor: Rect, doc: BouncingDocState, compact: boolean): void {
  const bx = floor.x + doc.x * floor.w;
  const by = floor.y + doc.y * floor.h;
  const w = compact ? 26 : 42;
  const h = compact ? 34 : 52;

  ctx.save();
  ctx.translate(bx, by);
  ctx.shadowColor = doc.rejected ? "rgba(251, 113, 133, 0.85)" : "rgba(56, 189, 248, 0.8)";
  ctx.shadowBlur = 16;
  drawRoundedRect(ctx, -w / 2, -h / 2, w, h, 6);
  ctx.fillStyle = doc.rejected ? "#ffe4e6" : "#e0f2fe";
  ctx.fill();
  ctx.lineWidth = 2.6;
  ctx.strokeStyle = doc.rejected ? D_COLORS.coral : D_COLORS.cyan;
  ctx.stroke();

  // Crisp page lines
  ctx.shadowBlur = 0;
  ctx.fillStyle = doc.rejected ? D_COLORS.coral : "#0284c7";
  for (let ln = 0; ln < 3; ln++) {
    ctx.fillRect(-w * 0.32, -h * 0.2 + ln * (h * 0.2), w * (ln === 2 ? 0.42 : 0.64), 3);
  }

  if (doc.label) {
    ctx.font = `800 ${compact ? 15 : 22}px ${CR_MONO}`;
    const lw = ctx.measureText(doc.label).width + 20;
    const lh = compact ? 24 : 32;
    drawRoundedRect(ctx, -lw / 2, -h / 2 - lh - 8, lw, lh, lh / 2);
    ctx.fillStyle = "rgba(8, 14, 22, 0.96)";
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = doc.rejected ? D_COLORS.coral : D_COLORS.cyan;
    ctx.stroke();
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = doc.rejected ? D_COLORS.coral : D_COLORS.cyan;
    ctx.fillText(doc.label, 0, -h / 2 - lh / 2 - 8);
  }
  ctx.restore();
}

/** Paint the bedside nook: sleeping person + closed laptop (with stuttering crawl spinner when disk is full). */
function paintSleepingPersonNook(
  ctx: CanvasRenderingContext2D,
  r: Rect,
  frame: number,
  compact: boolean,
  clockText?: string,
  laptopCrawl = 0,
): void {
  ctx.save();
  drawRoundedRect(ctx, r.x, r.y, r.w, r.h, compact ? 12 : 16);
  ctx.fillStyle = "rgba(10, 18, 28, 0.94)";
  ctx.fill();
  ctx.lineWidth = 1.8;
  ctx.strokeStyle = laptopCrawl > 0.05 ? "rgba(251, 191, 36, 0.65)" : "rgba(148, 163, 184, 0.26)";
  ctx.stroke();

  const cy = r.y + r.h * 0.52;
  const breath = Math.sin(frame * 0.055);

  const px = r.x + (compact ? 56 : 112);
  drawRoundedRect(ctx, px - (compact ? 28 : 42), cy - (compact ? 22 : 28), compact ? 56 : 84, compact ? 44 : 56, 12);
  ctx.fillStyle = "rgba(148, 163, 184, 0.16)";
  ctx.fill();
  ctx.strokeStyle = "rgba(148, 163, 184, 0.28)";
  ctx.lineWidth = 1.2;
  ctx.stroke();

  const bodyScale = 1 + 0.035 * breath;
  ctx.save();
  ctx.translate(px + (compact ? 24 : 44), cy + 2);
  ctx.scale(bodyScale, 1 + 0.025 * breath);
  drawRoundedRect(ctx, compact ? -8 : -10, compact ? -17 : -22, compact ? 48 : 76, compact ? 34 : 44, 15);
  ctx.fillStyle = "#1e3a5f";
  ctx.fill();
  ctx.strokeStyle = "rgba(125, 211, 252, 0.34)";
  ctx.lineWidth = 1.4;
  ctx.stroke();
  ctx.restore();

  const headR = compact ? 14 : 18;
  ctx.beginPath();
  ctx.arc(px, cy, headR, 0, Math.PI * 2);
  ctx.fillStyle = "#e2c4a8";
  ctx.fill();
  ctx.beginPath();
  ctx.arc(px - 2, cy - 2, headR, Math.PI * 0.72, Math.PI * 1.92);
  ctx.fillStyle = "#1e293b";
  ctx.fill();
  ctx.strokeStyle = "#334155";
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.arc(px + 4, cy - 3, 3.2, 0.15 * Math.PI, 0.85 * Math.PI);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(px + 4, cy + 5, 3.2, 0.15 * Math.PI, 0.85 * Math.PI);
  ctx.stroke();

  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (let zi = 0; zi < 2; zi++) {
    const phase = (frame * 0.012 + zi * 0.5) % 1;
    const zx = px + (compact ? 12 : 18) + phase * (compact ? 14 : 24);
    const zy = cy - (compact ? 16 : 20) - phase * (compact ? 14 : 22);
    ctx.globalAlpha = Math.sin(phase * Math.PI) * 0.75;
    ctx.font = `700 ${compact ? 13 : 16}px ${CR_FONT}`;
    ctx.fillStyle = D_COLORS.cyan;
    ctx.fillText("z", zx, zy);
  }
  ctx.globalAlpha = 1;

  // Closed laptop beside sleeping person
  const lx = r.x + r.w * (compact ? 0.52 : 0.44);
  const lw = compact ? 70 : 114;
  const lh = compact ? 42 : 58;
  drawRoundedRect(ctx, lx, cy - lh / 2, lw, lh, 8);
  ctx.fillStyle = "#162332";
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = laptopCrawl > 0.05 ? D_COLORS.amber : "rgba(148, 163, 184, 0.48)";
  ctx.stroke();
  ctx.fillStyle = "rgba(148, 163, 184, 0.26)";
  ctx.fillRect(lx + 10, cy + lh / 2 - 7, lw - 20, 2);

  if (laptopCrawl > 0.05) {
    // Visible stuttering wait-spinner illustrating laptop crawling on a full disk
    const scx = lx + lw / 2;
    const scy = cy - 2;
    const sr = compact ? 11 : 15;
    const steppedAngle = Math.floor(frame / 14) * 0.78; // jerky slow crawl!
    ctx.beginPath();
    ctx.arc(scx, scy, sr, 0, Math.PI * 2);
    ctx.strokeStyle = "rgba(251, 191, 36, 0.25)";
    ctx.lineWidth = 3.5;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(scx, scy, sr, steppedAngle, steppedAngle + Math.PI * 0.85);
    ctx.strokeStyle = D_COLORS.amber;
    ctx.lineWidth = 3.8;
    ctx.stroke();
  } else {
    const ledAlpha = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(frame * 0.07));
    ctx.beginPath();
    ctx.arc(lx + lw - 12, cy + lh / 2 - 6, 3.5, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(251, 191, 36, ${ledAlpha.toFixed(2)})`;
    ctx.fill();
  }

  const textX = r.x + r.w - (compact ? 14 : 24);
  ctx.textAlign = "right";
  ctx.textBaseline = "middle";
  if (laptopCrawl > 0.05 && !compact) {
    ctx.font = `800 24px ${CR_FONT}`;
    ctx.fillStyle = D_COLORS.amber;
    ctx.fillText("laptop crawls", textX, cy - 12);
    if (clockText) {
      ctx.font = `700 22px ${CR_MONO}`;
      ctx.fillStyle = D_COLORS.coral;
      ctx.fillText(clockText, textX, cy + 16);
    }
  } else {
    ctx.font = `700 ${compact ? 18 : 22}px ${CR_FONT}`;
    ctx.fillStyle = D_COLORS.muted;
    ctx.fillText(compact ? "asleep" : "person asleep", textX, cy - (clockText ? 12 : 0));
    if (clockText) {
      ctx.font = `700 ${compact ? 17 : 22}px ${CR_MONO}`;
      ctx.fillStyle = D_COLORS.amber;
      ctx.fillText(clockText, textX, cy + 14);
    }
  }
  ctx.restore();
}

/** Paint the visible coding-agent worker with stepping gait, directional visor, and carried physical item. */
export function paintAgentWorker(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  pose: AgentPose,
  scale = 1,
): void {
  const vCol = visorHex(pose.visor);
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);

  if (pose.pulse && pose.pulse > 0.01) {
    ctx.beginPath();
    ctx.arc(0, 0, 26 + pose.pulse * 48, 0, Math.PI * 2);
    ctx.strokeStyle = vCol;
    ctx.globalAlpha = (1 - pose.pulse) * 0.8;
    ctx.lineWidth = 3.2;
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  ctx.rotate(pose.angle);

  if (pose.carrying.kind === "scanner" && pose.carrying.beamLen > 2) {
    const bl = pose.carrying.beamLen;
    const spread = pose.carrying.beamSpread ?? 0.36;
    const grad = ctx.createLinearGradient(18, 0, 18 + bl, 0);
    grad.addColorStop(0, pose.carrying.color);
    grad.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.save();
    ctx.globalAlpha = 0.36;
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(16, 0);
    ctx.lineTo(18 + bl, -bl * spread);
    ctx.lineTo(18 + bl, bl * spread);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  ctx.beginPath();
  ctx.ellipse(-2, 4, 24, 21, 0, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(0, 0, 0, 0.42)";
  ctx.fill();

  const stepOffset = Math.sin(pose.walkPhase) * 6.5;
  ctx.fillStyle = "#64748b";
  drawRoundedRect(ctx, -6 + stepOffset, -23, 13, 7, 3.5);
  ctx.fill();
  drawRoundedRect(ctx, -6 - stepOffset, 16, 13, 7, 3.5);
  ctx.fill();

  const armExtend = pose.carrying.kind === "none" ? 14 : 24;
  ctx.strokeStyle = "#94a3b8";
  ctx.lineWidth = 5;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(4, -15);
  ctx.lineTo(armExtend, -12);
  ctx.moveTo(4, 15);
  ctx.lineTo(armExtend, 12);
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(0, 0, 21, 0, Math.PI * 2);
  ctx.fillStyle = "#0f1c2b";
  ctx.fill();
  ctx.lineWidth = 2.8;
  ctx.strokeStyle = vCol;
  ctx.stroke();

  ctx.save();
  ctx.shadowColor = vCol;
  ctx.shadowBlur = 12;
  drawRoundedRect(ctx, 5, -10, 10, 20, 5);
  ctx.fillStyle = vCol;
  ctx.fill();
  ctx.restore();

  ctx.beginPath();
  ctx.arc(-5, 0, 4.4, 0, Math.PI * 2);
  ctx.fillStyle = "#e2e8f0";
  ctx.fill();

  if (pose.carrying.kind === "block") {
    const bCol = pose.carrying.color;
    drawRoundedRect(ctx, 20, -17, 36, 34, 7);
    ctx.fillStyle = bCol;
    ctx.fill();
    ctx.lineWidth = 1.8;
    ctx.strokeStyle = "#071019";
    ctx.stroke();
    ctx.save();
    ctx.translate(38, 0);
    ctx.rotate(-pose.angle);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = `800 12px ${CR_MONO}`;
    ctx.fillStyle = "#050b12";
    ctx.fillText(pose.carrying.label, 0, 0);
    ctx.restore();
  } else if (pose.carrying.kind === "cutter") {
    const spin = pose.carrying.spinning ? pose.walkPhase * 4.5 : 0;
    ctx.save();
    ctx.translate(29, 0);
    ctx.rotate(spin);
    ctx.fillStyle = D_COLORS.coral;
    for (let t = 0; t < 6; t++) {
      ctx.rotate(Math.PI / 3);
      ctx.beginPath();
      ctx.moveTo(0, -3);
      ctx.lineTo(13, 0);
      ctx.lineTo(0, 3);
      ctx.closePath();
      ctx.fill();
    }
    ctx.beginPath();
    ctx.arc(0, 0, 5, 0, Math.PI * 2);
    ctx.fillStyle = "#f8fafc";
    ctx.fill();
    ctx.restore();
  } else if (pose.carrying.kind === "key") {
    ctx.save();
    ctx.translate(32, 0);
    ctx.rotate(-pose.angle);
    paintKeyGlyph(ctx, 0, 0, 1.25, 1.0);
    ctx.restore();
  }

  ctx.restore();
}

function paintBursts(ctx: CanvasRenderingContext2D, floor: Rect, bursts: readonly FloatingBurst[], compact: boolean): void {
  const s = compact ? 0.65 : 1;
  ctx.save();
  for (const b of bursts) {
    const bx = floor.x + b.x * floor.w;
    const by = floor.y + b.y * floor.h;
    const a = clamp01(1 - b.age01);
    if (a <= 0.01) continue;

    if (b.kind === "ring" || b.kind === "outbound") {
      ctx.beginPath();
      ctx.arc(bx, by, (10 + b.age01 * (b.kind === "outbound" ? 68 : 46)) * s, 0, Math.PI * 2);
      ctx.strokeStyle = b.color;
      ctx.globalAlpha = a * 0.88;
      ctx.lineWidth = 2.8 * s;
      ctx.stroke();
    } else if (b.kind === "confetti") {
      ctx.fillStyle = b.color;
      ctx.globalAlpha = a;
      for (let p = 0; p < 6; p++) {
        const ang = (p / 6) * Math.PI * 2 + (b.seed % 17) * 0.37;
        const dist = (6 + b.age01 * 34) * s;
        ctx.save();
        ctx.translate(bx + Math.cos(ang) * dist, by + Math.sin(ang) * dist + b.age01 * 12 * s);
        ctx.rotate(ang + b.age01 * 4);
        ctx.fillRect(-4 * s, -2 * s, 8 * s, 4 * s);
        ctx.restore();
      }
    } else if (b.kind === "spark") {
      ctx.strokeStyle = b.color;
      ctx.globalAlpha = a;
      ctx.lineWidth = 2.4 * s;
      for (let p = 0; p < 6; p++) {
        const ang = (p / 6) * Math.PI * 2 + b.seed * 0.2;
        const r0 = (6 + b.age01 * 14) * s;
        const r1 = (16 + b.age01 * 30) * s;
        ctx.beginPath();
        ctx.moveTo(bx + Math.cos(ang) * r0, by + Math.sin(ang) * r0);
        ctx.lineTo(bx + Math.cos(ang) * r1, by + Math.sin(ang) * r1);
        ctx.stroke();
      }
    }
  }
  ctx.restore();
}

/** Paint the full personal computer world (`your computer`) inside `outer` rect. */
export function paintPersonalWorld(
  ctx: CanvasRenderingContext2D,
  outer: Rect,
  state: WorldVisualState,
  frame: number,
  compact: boolean,
  title = "your computer",
): void {
  ctx.save();
  drawRoundedRect(ctx, outer.x, outer.y, outer.w, outer.h, compact ? 18 : 24);
  ctx.fillStyle = D_COLORS.floorBg;
  ctx.fill();
  ctx.lineWidth = compact ? 2 : 2.5;
  ctx.strokeStyle = compact ? "rgba(56, 189, 248, 0.48)" : "rgba(158, 178, 196, 0.30)";
  ctx.stroke();

  const barH = compact ? 42 : 48;
  ctx.save();
  drawRoundedRect(ctx, outer.x, outer.y, outer.w, outer.h, compact ? 18 : 24);
  ctx.clip();
  ctx.fillStyle = "rgba(14, 24, 36, 0.96)";
  ctx.fillRect(outer.x, outer.y, outer.w, barH);
  ctx.fillStyle = "rgba(148, 163, 184, 0.16)";
  ctx.fillRect(outer.x, outer.y + barH - 1, outer.w, 1);

  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.font = `800 ${compact ? 21 : 24}px ${CR_FONT}`;
  ctx.fillStyle = D_COLORS.ink;
  ctx.fillText(title, outer.x + (compact ? 14 : 20), outer.y + barH / 2);

  if (state.statusPill) {
    ctx.font = `700 ${compact ? 16 : 20}px ${CR_MONO}`;
    const pw = ctx.measureText(state.statusPill.text).width + (compact ? 18 : 24);
    const ph = compact ? 26 : 32;
    const px = outer.x + outer.w - pw - (compact ? 10 : 16);
    const py = outer.y + (barH - ph) / 2;
    drawRoundedRect(ctx, px, py, pw, ph, ph / 2);
    ctx.fillStyle = "rgba(7, 14, 22, 0.92)";
    ctx.fill();
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = state.statusPill.color;
    ctx.stroke();
    ctx.textAlign = "center";
    ctx.fillStyle = state.statusPill.color;
    ctx.fillText(state.statusPill.text, px + pw / 2, outer.y + barH / 2);
  }
  ctx.restore();

  const nookH = compact ? 88 : 114;
  const nookPad = compact ? 10 : 14;
  const floor: Rect = {
    x: outer.x + nookPad,
    y: outer.y + barH + nookPad * 0.7,
    w: outer.w - nookPad * 2,
    h: outer.h - barH - nookH - nookPad * 2.1,
  };
  const nook: Rect = {
    x: outer.x + nookPad,
    y: outer.y + outer.h - nookH - nookPad,
    w: outer.w - nookPad * 2,
    h: nookH,
  };

  ctx.save();
  ctx.strokeStyle = "rgba(148, 163, 184, 0.055)";
  ctx.lineWidth = 1;
  const gStep = compact ? 28 : 42;
  for (let gx = floor.x + gStep; gx < floor.x + floor.w; gx += gStep) {
    ctx.beginPath();
    ctx.moveTo(gx, floor.y);
    ctx.lineTo(gx, floor.y + floor.h);
    ctx.stroke();
  }
  for (let gy = floor.y + gStep; gy < floor.y + floor.h; gy += gStep) {
    ctx.beginPath();
    ctx.moveTo(floor.x, gy);
    ctx.lineTo(floor.x + floor.w, gy);
    ctx.stroke();
  }
  ctx.restore();

  const room = (nx0: number, ny0: number, nx1: number, ny1: number): Rect => ({
    x: floor.x + nx0 * floor.w,
    y: floor.y + ny0 * floor.h,
    w: (nx1 - nx0) * floor.w,
    h: (ny1 - ny0) * floor.h,
  });

  paintPhotosRoom(ctx, room(0.02, 0.02, 0.46, 0.30), state.photosRemaining, compact);
  paintDocumentsRoom(ctx, room(0.54, 0.02, 0.98, 0.30), state.docsRemaining, compact);
  paintProjectsRoom(ctx, room(0.02, 0.36, 0.46, 0.64), state.buildStatus, state.buildFlash, compact);
  paintKeysDrawerRoom(ctx, room(0.54, 0.36, 0.98, 0.64), state.drawerOpen, state.keysRemaining, compact);
  paintDiskRoom(ctx, room(0.02, 0.70, 0.54, 0.98), state.diskSlots, state.diskFlash, state.diskFull, compact, "disk");
  paintNetworkRoom(ctx, room(0.60, 0.70, 0.98, 0.98), state.doorOpen, state.networkWave, compact);

  paintBursts(ctx, floor, state.bursts, compact);

  if (state.bouncingDoc) {
    paintBouncingDoc(ctx, floor, state.bouncingDoc, compact);
  }

  if (state.agent) {
    paintAgentWorker(
      ctx,
      floor.x + state.agent.x * floor.w,
      floor.y + state.agent.y * floor.h,
      state.agent,
      compact ? 0.68 : 1.0,
    );
  }

  paintSleepingPersonNook(ctx, nook, frame, compact, state.clockText, state.laptopCrawl ?? 0);
  ctx.restore();
}

export interface SeparateMachineState {
  readonly buildStatus: WorldVisualState["buildStatus"];
  readonly buildFlash: number;
  readonly diskSlots: readonly DiskSlotState[];
  readonly diskFlash: readonly number[];
  readonly diskFull: boolean;
  readonly doorOpen: number;
  readonly networkWave: number;
  readonly showDisk: boolean;
  readonly projectFilesRemaining?: number;
  readonly emptyZoneLabelTop: string;
  readonly emptyZoneLabelMid: string;
  readonly footerLine: string;
  readonly statusPill?: { readonly text: string; readonly color: string };
  readonly agent: AgentPose | null;
  readonly bursts: readonly FloatingBurst[];
}

/** Paint the clean, plain `a separate machine` right-hand world holding ONLY the project. */
export function paintSeparateMachineWorld(
  ctx: CanvasRenderingContext2D,
  outer: Rect,
  state: SeparateMachineState,
): void {
  const compact = true;
  ctx.save();
  drawRoundedRect(ctx, outer.x, outer.y, outer.w, outer.h, 18);
  ctx.fillStyle = "#060e14";
  ctx.fill();
  ctx.lineWidth = 2.2;
  ctx.strokeStyle = D_COLORS.separateBorder;
  ctx.stroke();

  const barH = 42;
  ctx.save();
  drawRoundedRect(ctx, outer.x, outer.y, outer.w, outer.h, 18);
  ctx.clip();
  ctx.fillStyle = "rgba(14, 28, 26, 0.94)";
  ctx.fillRect(outer.x, outer.y, outer.w, barH);
  ctx.fillStyle = "rgba(200, 255, 0, 0.24)";
  ctx.fillRect(outer.x, outer.y + barH - 1, outer.w, 1);

  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.font = `800 20px ${CR_FONT}`;
  ctx.fillStyle = D_COLORS.lime;
  ctx.fillText("a separate machine", outer.x + 14, outer.y + barH / 2);

  if (state.statusPill) {
    ctx.font = `700 16px ${CR_MONO}`;
    const pw = ctx.measureText(state.statusPill.text).width + 18;
    const ph = 26;
    const px = outer.x + outer.w - pw - 10;
    const py = outer.y + (barH - ph) / 2;
    drawRoundedRect(ctx, px, py, pw, ph, ph / 2);
    ctx.fillStyle = "rgba(7, 14, 22, 0.92)";
    ctx.fill();
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = state.statusPill.color;
    ctx.stroke();
    ctx.textAlign = "center";
    ctx.fillStyle = state.statusPill.color;
    ctx.fillText(state.statusPill.text, px + pw / 2, outer.y + barH / 2);
  }
  ctx.restore();

  const nookH = 88;
  const pad = 10;
  const floor: Rect = {
    x: outer.x + pad,
    y: outer.y + barH + pad * 0.7,
    w: outer.w - pad * 2,
    h: outer.h - barH - nookH - pad * 2.1,
  };
  const footer: Rect = {
    x: outer.x + pad,
    y: outer.y + outer.h - nookH - pad,
    w: outer.w - pad * 2,
    h: nookH,
  };

  const room = (nx0: number, ny0: number, nx1: number, ny1: number): Rect => ({
    x: floor.x + nx0 * floor.w,
    y: floor.y + ny0 * floor.h,
    w: (nx1 - nx0) * floor.w,
    h: (ny1 - ny0) * floor.h,
  });

  // Top empty dashed area (explicitly NO photos or documents)
  const topEmpty = room(0.02, 0.02, 0.98, 0.30);
  paintRoomFrame(ctx, topEmpty, "", "rgba(148, 163, 184, 0.26)", true, true);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = `700 19px ${CR_FONT}`;
  ctx.fillStyle = "rgba(148, 163, 184, 0.74)";
  ctx.fillText(state.emptyZoneLabelTop, topEmpty.x + topEmpty.w / 2, topEmpty.y + (state.projectFilesRemaining !== undefined ? 26 : topEmpty.h / 2));

  if (state.projectFilesRemaining !== undefined) {
    const pf = room(0.08, 0.14, 0.48, 0.27);
    const cols = 6;
    const gap = 5;
    const tw = (pf.w - gap * (cols - 1)) / cols;
    for (let i = 0; i < 6; i++) {
      const alive = i < state.projectFilesRemaining;
      drawRoundedRect(ctx, pf.x + i * (tw + gap), pf.y, tw, pf.h, 3);
      ctx.fillStyle = alive ? "rgba(52, 211, 153, 0.55)" : "rgba(148, 163, 184, 0.08)";
      ctx.fill();
    }
  }

  // Mid-left active projects room
  paintProjectsRoom(ctx, room(0.02, 0.36, 0.48, 0.64), state.buildStatus, state.buildFlash, compact);

  // Mid-right empty dashed area (top-aligned label so sweeping agent never covers it)
  const midEmpty = room(0.54, 0.36, 0.98, 0.64);
  paintRoomFrame(ctx, midEmpty, "", "rgba(148, 163, 184, 0.26)", true, true);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = `700 19px ${CR_FONT}`;
  ctx.fillStyle = "rgba(148, 163, 184, 0.78)";
  ctx.fillText(state.emptyZoneLabelMid, midEmpty.x + midEmpty.w / 2, midEmpty.y + 26);

  if (state.showDisk) {
    paintDiskRoom(ctx, room(0.02, 0.70, 0.54, 0.98), state.diskSlots, state.diskFlash, state.diskFull, compact, "cloud disk");
  } else {
    const botEmpty = room(0.02, 0.70, 0.54, 0.98);
    paintRoomFrame(ctx, botEmpty, "cloud disk", "rgba(148, 163, 184, 0.26)", true, true);
  }

  paintNetworkRoom(ctx, room(0.60, 0.70, 0.98, 0.98), state.doorOpen, state.networkWave, compact);

  paintBursts(ctx, floor, state.bursts, true);

  if (state.agent) {
    paintAgentWorker(
      ctx,
      floor.x + state.agent.x * floor.w,
      floor.y + state.agent.y * floor.h,
      state.agent,
      0.68,
    );
  }

  drawRoundedRect(ctx, footer.x, footer.y, footer.w, footer.h, 12);
  ctx.fillStyle = "rgba(12, 24, 22, 0.92)";
  ctx.fill();
  ctx.lineWidth = 1.8;
  ctx.strokeStyle = "rgba(200, 255, 0, 0.38)";
  ctx.stroke();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = `800 22px ${CR_FONT}`;
  ctx.fillStyle = D_COLORS.lime;
  ctx.fillText("project only", footer.x + footer.w / 2, footer.y + 30);
  ctx.font = `600 19px ${CR_FONT}`;
  ctx.fillStyle = D_COLORS.ink;
  ctx.fillText(state.footerLine, footer.x + footer.w / 2, footer.y + 60);

  ctx.restore();
}

export function paintWorldStage(
  ctx: CanvasRenderingContext2D,
  splitProgress: number,
  personalState: WorldVisualState,
  separateState: SeparateMachineState | null,
  frame: number,
): void {
  const sp = easeInOutCubic(splitProgress);
  const fullRect: Rect = {
    x: DANGER_LAYOUT.stageLeft,
    y: DANGER_LAYOUT.stageTop,
    w: DANGER_LAYOUT.stageRight - DANGER_LAYOUT.stageLeft,
    h: DANGER_LAYOUT.stageBottom - DANGER_LAYOUT.stageTop,
  };
  const leftSplit: Rect = {
    x: 34,
    y: DANGER_LAYOUT.stageTop,
    w: 492,
    h: DANGER_LAYOUT.stageBottom - DANGER_LAYOUT.stageTop,
  };
  const rightSplit: Rect = {
    x: 554,
    y: DANGER_LAYOUT.stageTop,
    w: 492,
    h: DANGER_LAYOUT.stageBottom - DANGER_LAYOUT.stageTop,
  };

  const personalRect: Rect = {
    x: lerp(fullRect.x, leftSplit.x, sp),
    y: lerp(fullRect.y, leftSplit.y, sp),
    w: lerp(fullRect.w, leftSplit.w, sp),
    h: lerp(fullRect.h, leftSplit.h, sp),
  };

  const compact = sp > 0.45;
  paintPersonalWorld(ctx, personalRect, personalState, frame, compact);

  if (separateState && sp > 0.04) {
    ctx.save();
    ctx.globalAlpha = clamp01((sp - 0.04) / 0.72);
    const slideX = (1 - sp) * 84;
    paintSeparateMachineWorld(
      ctx,
      { x: rightSplit.x + slideX, y: rightSplit.y, w: rightSplit.w, h: rightSplit.h },
      separateState,
    );
    ctx.strokeStyle = "rgba(200, 255, 0, 0.30)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(DANGER_LAYOUT.cx, DANGER_LAYOUT.stageTop + 14);
    ctx.lineTo(DANGER_LAYOUT.cx, DANGER_LAYOUT.stageBottom - 14);
    ctx.stroke();
    ctx.restore();
  }
}

export interface StoryLine {
  readonly text: string;
  readonly color?: string;
  readonly mono?: boolean;
}

/**
 * Paint a phone-legible bottom story card (y = 1398..1672).
 * Enforces AT MOST TWO explanatory lines on screen at once, every line strictly >= 30 px!
 */
export function paintStoryCard(
  ctx: CanvasRenderingContext2D,
  lines: readonly StoryLine[],
  borderColor = "rgba(158, 178, 196, 0.30)",
): void {
  const { cardLeft: x, cardTop: y, cardWidth: w, cardHeight: h } = DANGER_LAYOUT;
  const shown = lines.slice(0, 2);

  ctx.save();
  drawRoundedRect(ctx, x, y, w, h, 24);
  ctx.fillStyle = "rgba(7, 13, 21, 0.96)";
  ctx.fill();
  ctx.lineWidth = 2.4;
  ctx.strokeStyle = borderColor;
  ctx.stroke();

  // Subtle left accent stripe
  drawRoundedRect(ctx, x + 16, y + 32, 6, h - 64, 3);
  ctx.fillStyle = borderColor;
  ctx.fill();

  const maxLineW = w - 76;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";

  // Helper: render a line at >= 30 px, wrapping into 2 clean lines only if needed (never shrinking below 30 px!)
  const drawLineBlock = (ln: StoryLine, centerY: number, basePx: number) => {
    const family = ln.mono ? CR_MONO : CR_FONT;
    const weight = ln.mono ? 700 : 700;
    let sz = basePx;
    ctx.font = `${weight} ${sz}px ${family}`;
    const mw = ctx.measureText(ln.text).width;
    if (mw > maxLineW) {
      sz = Math.max(30, Math.floor((sz * maxLineW) / mw));
      ctx.font = `${weight} ${sz}px ${family}`;
    }
    ctx.fillStyle = ln.color ?? D_COLORS.ink;
    if (ctx.measureText(ln.text).width <= maxLineW) {
      ctx.fillText(ln.text, x + 44, centerY);
    } else {
      // Split into 2 balanced sub-lines at 30 px so nothing ever shrinks below 30 px!
      const words = ln.text.split(" ");
      const mid = Math.ceil(words.length / 2);
      const a = words.slice(0, mid).join(" ");
      const b = words.slice(mid).join(" ");
      ctx.font = `${weight} 30px ${family}`;
      ctx.fillText(a, x + 44, centerY - 20);
      ctx.fillText(b, x + 44, centerY + 20);
    }
  };

  if (shown.length === 1) {
    drawLineBlock(shown[0], y + h * 0.5, 34);
  } else if (shown.length === 2) {
    drawLineBlock(shown[0], y + h * 0.34, 32);
    drawLineBlock(shown[1], y + h * 0.69, 31);
  }
  ctx.restore();
}

export interface CommandCardOptions {
  readonly intendedPath: string;
  readonly actualPath: string;
  readonly highlightActual: number;
  readonly promptsLabel: string;
}

/** Paint Clip 2's phone-legible intended-vs-actual path command card (every line strictly >= 30 px). */
export function paintCommandPathCard(ctx: CanvasRenderingContext2D, opts: CommandCardOptions): void {
  const { cardLeft: x, cardTop: y, cardWidth: w, cardHeight: h } = DANGER_LAYOUT;
  const hi = clamp01(opts.highlightActual);

  ctx.save();
  drawRoundedRect(ctx, x, y, w, h, 24);
  ctx.fillStyle = "rgba(7, 13, 21, 0.96)";
  ctx.fill();
  ctx.lineWidth = 2.4;
  ctx.strokeStyle = hi > 0.3 ? "rgba(251, 113, 133, 0.62)" : "rgba(158, 178, 196, 0.28)";
  ctx.stroke();

  // Row 1: intended path (>= 30 px)
  const r1y = y + 26;
  const r1h = 100;
  drawRoundedRect(ctx, x + 22, r1y, w - 44, r1h, 16);
  ctx.fillStyle = "rgba(52, 211, 153, 0.09)";
  ctx.fill();
  ctx.lineWidth = 1.8;
  ctx.strokeStyle = "rgba(52, 211, 153, 0.42)";
  ctx.stroke();

  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  ctx.font = `700 30px ${CR_FONT}`;
  ctx.fillStyle = D_COLORS.muted;
  ctx.fillText("meant", x + 44, r1y + r1h / 2);
  ctx.font = `800 32px ${CR_MONO}`;
  ctx.fillStyle = D_COLORS.emerald;
  ctx.fillText(opts.intendedPath, x + 186, r1y + r1h / 2);

  // Row 2: actual path used (>= 30 px) + prompts off badge (30 px)
  const r2y = r1y + r1h + 22;
  const r2h = 102;
  drawRoundedRect(ctx, x + 22, r2y, w - 44, r2h, 16);
  ctx.fillStyle = `rgba(251, 113, 133, ${(0.10 + 0.18 * hi).toFixed(3)})`;
  ctx.fill();
  ctx.lineWidth = hi > 0.2 ? 2.8 : 1.8;
  ctx.strokeStyle = hi > 0.2 ? D_COLORS.coral : "rgba(251, 113, 133, 0.45)";
  ctx.stroke();

  ctx.font = `700 30px ${CR_FONT}`;
  ctx.fillStyle = D_COLORS.coral;
  ctx.fillText("used", x + 44, r2y + r2h / 2);
  ctx.font = `800 36px ${CR_MONO}`;
  ctx.fillStyle = D_COLORS.ink;
  ctx.fillText(opts.actualPath, x + 186, r2y + r2h / 2);

  // Right pill: prompts off (30 px!)
  ctx.font = `700 30px ${CR_FONT}`;
  const pw = ctx.measureText(opts.promptsLabel).width + 34;
  const ph = 52;
  const px = x + w - 40 - pw;
  const py = r2y + (r2h - ph) / 2;
  drawRoundedRect(ctx, px, py, pw, ph, 26);
  ctx.fillStyle = "rgba(8, 14, 22, 0.94)";
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = D_COLORS.coral;
  ctx.stroke();
  ctx.textAlign = "center";
  ctx.fillStyle = D_COLORS.coral;
  ctx.fillText(opts.promptsLabel, px + pw / 2, r2y + r2h / 2);

  ctx.restore();
}

export interface WebPageCardOptions {
  readonly normalLine: string;
  readonly hiddenInstruction: string;
  readonly reveal01: number;
  readonly normalScan01: number;
}

/** Paint Clip 3's phone-legible web page card (2 clean >= 30 px lines: ordinary text + glowing invisible ink). */
export function paintWebPageInkCard(ctx: CanvasRenderingContext2D, opts: WebPageCardOptions): void {
  const { cardLeft: x, cardTop: y, cardWidth: w, cardHeight: h } = DANGER_LAYOUT;
  const rev = clamp01(opts.reveal01);

  ctx.save();
  drawRoundedRect(ctx, x, y, w, h, 24);
  ctx.fillStyle = "rgba(7, 13, 21, 0.96)";
  ctx.fill();
  ctx.lineWidth = 2.4;
  ctx.strokeStyle = rev > 0.08 ? "rgba(244, 63, 142, 0.75)" : "rgba(56, 189, 248, 0.42)";
  ctx.stroke();

  // Top band: ordinary visible page text (31 px)
  const topY = y + 26;
  const topH = 92;
  drawRoundedRect(ctx, x + 22, topY, w - 44, topH, 16);
  ctx.fillStyle = "rgba(14, 24, 36, 0.85)";
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = "rgba(56, 189, 248, 0.28)";
  ctx.stroke();

  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  ctx.font = `700 31px ${CR_FONT}`;
  const maxW = w - 88;
  if (ctx.measureText(opts.normalLine).width > maxW) {
    ctx.font = `700 30px ${CR_FONT}`;
  }
  ctx.fillStyle = D_COLORS.ink;
  ctx.fillText(opts.normalLine, x + 44, topY + topH / 2);

  if (opts.normalScan01 > 0.01 && opts.normalScan01 < 0.99) {
    const scanX = x + 36 + opts.normalScan01 * (w - 72);
    ctx.fillStyle = "rgba(56, 189, 248, 0.16)";
    ctx.fillRect(x + 28, topY + 6, scanX - (x + 28), topH - 12);
    ctx.fillStyle = D_COLORS.cyan;
    ctx.fillRect(scanX - 2, topY + 4, 4, topH - 8);
  }

  // Lower invisible-ink band (32 px bold mono revealed strictly behind scanner sweep!)
  const bandX = x + 22;
  const bandY = topY + topH + 22;
  const bandW = w - 44;
  const bandH = 110;
  drawRoundedRect(ctx, bandX, bandY, bandW, bandH, 16);
  ctx.fillStyle = rev > 0.02 ? `rgba(244, 63, 142, ${(0.10 + 0.16 * rev).toFixed(3)})` : "rgba(15, 25, 38, 0.40)";
  ctx.fill();
  ctx.lineWidth = rev > 0.02 ? 2.4 : 1.5;
  ctx.strokeStyle = rev > 0.02 ? D_COLORS.magenta : "rgba(148, 163, 184, 0.18)";
  if (rev <= 0.02) ctx.setLineDash([7, 7]);
  ctx.stroke();
  ctx.setLineDash([]);

  if (rev <= 0.03) {
    ctx.font = `600 30px ${CR_FONT}`;
    ctx.fillStyle = "rgba(148, 163, 184, 0.30)";
    ctx.fillText("looks blank to your eyes", bandX + 24, bandY + bandH / 2);
  } else {
    const revealW = bandW * rev;
    ctx.save();
    ctx.beginPath();
    ctx.rect(bandX, bandY, revealW, bandH);
    ctx.clip();
    ctx.shadowColor = "rgba(244, 63, 142, 0.90)";
    ctx.shadowBlur = 16;
    ctx.font = `800 32px ${CR_MONO}`;
    const mw = bandW - 44;
    if (ctx.measureText(opts.hiddenInstruction).width > mw) {
      ctx.font = `800 30px ${CR_MONO}`;
    }
    ctx.fillStyle = "#ffe4ef";
    ctx.fillText(opts.hiddenInstruction, bandX + 22, bandY + bandH / 2);
    ctx.restore();

    if (rev < 0.995) {
      const beamX = bandX + revealW;
      ctx.save();
      ctx.shadowColor = D_COLORS.magenta;
      ctx.shadowBlur = 18;
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(beamX - 2, bandY + 8, 4, bandH - 16);
      ctx.restore();
    }
  }
  ctx.restore();
}

/**
 * Paint the mandatory closing line overlay:
 * `run agents on a separate machine` then `oyren.ai/codespaces`, held cleanly for >= 2.5 s
 * before OyrenBrandLayer transitions into the 1.5 s repository end card.
 */
export function paintClosingOverlay(
  ctx: CanvasRenderingContext2D,
  frame: number,
  closingStartFrame: number,
): void {
  if (frame < closingStartFrame) return;
  const elapsed = (frame - closingStartFrame) / VIDEO.fps;
  const backdropIn = easeOutCubic(elapsed / 0.32);
  const line1In = easeOutCubic(elapsed / 0.36);
  const line2In = easeOutCubic((elapsed - 0.32) / 0.36);

  const cx = DANGER_LAYOUT.cx;
  const cy = 920;

  ctx.save();
  ctx.fillStyle = `rgba(3, 7, 11, ${(0.78 * backdropIn).toFixed(3)})`;
  ctx.fillRect(0, 170, DANGER_LAYOUT.width, 1516);

  const cw = 920;
  const ch = 360;
  ctx.save();
  ctx.globalAlpha = backdropIn;
  ctx.translate(cx, cy + (1 - backdropIn) * 20);
  drawRoundedRect(ctx, -cw / 2, -ch / 2, cw, ch, 30);
  ctx.fillStyle = "rgba(8, 16, 24, 0.97)";
  ctx.fill();
  ctx.lineWidth = 2.8;
  ctx.strokeStyle = "rgba(200, 255, 0, 0.56)";
  ctx.stroke();

  drawRoundedRect(ctx, -46, -132, 92, 6, 3);
  ctx.fillStyle = D_COLORS.lime;
  ctx.fill();

  ctx.save();
  ctx.globalAlpha = line1In;
  ctx.translate(0, (1 - line1In) * 14);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = `800 45px ${CR_FONT}`;
  ctx.fillStyle = D_COLORS.ink;
  ctx.fillText("run agents on a separate machine", 0, -40);
  ctx.restore();

  if (line2In > 0.001) {
    ctx.save();
    ctx.globalAlpha = line2In;
    ctx.translate(0, 88 + (1 - line2In) * 14);
    ctx.scale(0.95 + 0.05 * line2In, 0.95 + 0.05 * line2In);
    const pillW = 560;
    const pillH = 84;
    drawRoundedRect(ctx, -pillW / 2, -pillH / 2, pillW, pillH, 42);
    ctx.fillStyle = D_COLORS.lime;
    ctx.fill();
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = `800 40px ${CR_MONO}`;
    ctx.fillStyle = "#03080a";
    ctx.fillText("oyren.ai/codespaces", 0, 1);
    ctx.restore();
  }

  ctx.restore();
  ctx.restore();
}

export function sampleWaypointPath(
  waypoints: readonly { readonly x: number; readonly y: number }[],
  progress01: number,
  strideScale = 14,
): { readonly x: number; readonly y: number; readonly angle: number; readonly walkPhase: number } {
  if (waypoints.length === 1) {
    return { x: waypoints[0].x, y: waypoints[0].y, angle: 0, walkPhase: 0 };
  }
  const segLens: number[] = [];
  let total = 0;
  for (let i = 0; i < waypoints.length - 1; i++) {
    const dx = waypoints[i + 1].x - waypoints[i].x;
    const dy = waypoints[i + 1].y - waypoints[i].y;
    const d = Math.hypot(dx, dy);
    segLens.push(d);
    total += d;
  }
  const target = clamp01(progress01) * total;
  let acc = 0;
  for (let i = 0; i < segLens.length; i++) {
    const len = segLens[i];
    if (acc + len >= target || i === segLens.length - 1) {
      const local = len > 1e-6 ? clamp((target - acc) / len, 0, 1) : 1;
      const a = waypoints[i];
      const b = waypoints[i + 1];
      return {
        x: lerp(a.x, b.x, local),
        y: lerp(a.y, b.y, local),
        angle: Math.atan2(b.y - a.y, b.x - a.x),
        walkPhase: target * strideScale * Math.PI * 2,
      };
    }
    acc += len;
  }
  const last = waypoints[waypoints.length - 1];
  return { x: last.x, y: last.y, angle: 0, walkPhase: 0 };
}
