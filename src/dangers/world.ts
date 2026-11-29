import { clamp, clamp01, CR_COLORS, CR_FONT, CR_MONO, drawRoundedRect } from "../code-reels/chrome.ts";
import { VIDEO } from "../settings.ts";
import type { AgentPose, AgentVisorMode, FloatingBurst, WorldVisualState } from "./types.ts";

export const DANGER_LAYOUT = {
  width: VIDEO.width,
  height: VIDEO.height,
  fps: VIDEO.fps,
  cx: VIDEO.width / 2,
  headerTop: 186,
  hudTop: 326,
  hudHeight: 106,
  stageLeft: 52,
  stageRight: 1028,
  stageTop: 452,
  stageBottom: 1356,
  cardLeft: 52,
  cardTop: 1378,
  cardWidth: 976,
  cardHeight: 290,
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
  separateBorder: "rgba(200, 255, 0, 0.44)",
} as const;

export interface Rect {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

/** Normalized room centers inside [0..1] x [0..1] world floorplan for consistent agent routing. */
export const WORLD_ANCHORS = {
  photos: { x: 0.25, y: 0.17 },
  photosEntry: { x: 0.44, y: 0.26 },
  documents: { x: 0.75, y: 0.17 },
  docsEntry: { x: 0.56, y: 0.26 },
  projects: { x: 0.25, y: 0.50 },
  projectsDoor: { x: 0.46, y: 0.50 },
  keysDrawer: { x: 0.72, y: 0.51 },
  keysFront: { x: 0.56, y: 0.51 },
  ssd: { x: 0.29, y: 0.82 },
  ssdDrop: { x: 0.43, y: 0.75 },
  network: { x: 0.80, y: 0.84 },
  networkFront: { x: 0.67, y: 0.82 },
  centerHall: { x: 0.50, y: 0.50 },
  upperHall: { x: 0.50, y: 0.33 },
  lowerHall: { x: 0.50, y: 0.67 },
} as const;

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
  readonly headline: string;
  readonly subline: string;
  readonly accent?: string;
  readonly tag?: string;
  readonly tagColor?: string;
}

/** Paint clean auto-fitting lowercase header safely below the top Oyren wordmark (y = 184..314). */
export function paintDangerHeader(ctx: CanvasRenderingContext2D, opts: HeaderOptions): void {
  const cx = DANGER_LAYOUT.cx;
  ctx.save();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  const hasTag = Boolean(opts.tag);
  let headlineY = 232;
  let subY = 290;

  if (hasTag && opts.tag) {
    const tagColor = opts.tagColor ?? D_COLORS.lime;
    ctx.font = `700 19px ${CR_MONO}`;
    const tw = ctx.measureText(opts.tag).width + 30;
    drawRoundedRect(ctx, cx - tw / 2, 174, tw, 30, 15);
    ctx.fillStyle = "rgba(12, 22, 34, 0.92)";
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = tagColor;
    ctx.stroke();
    ctx.fillStyle = tagColor;
    ctx.fillText(opts.tag, cx, 189);
    headlineY = 244;
    subY = 302;
  }

  // Fit headline cleanly within 960 px (single line or crisp two-line break if long)
  const maxW = 956;
  let fontSize = 38;
  ctx.font = `800 ${fontSize}px ${CR_FONT}`;
  const fullW = ctx.measureText(opts.headline).width;

  if (fullW <= maxW) {
    ctx.fillStyle = D_COLORS.ink;
    ctx.fillText(opts.headline, cx, headlineY);
  } else {
    // Try fitting slightly smaller first
    fontSize = Math.max(30, Math.floor((38 * maxW) / fullW));
    ctx.font = `800 ${fontSize}px ${CR_FONT}`;
    if (ctx.measureText(opts.headline).width <= maxW && fontSize >= 32) {
      ctx.fillStyle = D_COLORS.ink;
      ctx.fillText(opts.headline, cx, headlineY);
    } else {
      // Split evenly into two crisp lines
      const words = opts.headline.split(" ");
      let bestSplit = Math.ceil(words.length / 2);
      let bestDiff = Infinity;
      for (let i = 1; i < words.length; i++) {
        const l1 = words.slice(0, i).join(" ");
        const l2 = words.slice(i).join(" ");
        const diff = Math.abs(l1.length - l2.length);
        if (diff < bestDiff) {
          bestDiff = diff;
          bestSplit = i;
        }
      }
      const line1 = words.slice(0, bestSplit).join(" ");
      const line2 = words.slice(bestSplit).join(" ");
      ctx.font = `800 33px ${CR_FONT}`;
      const wMax = Math.max(ctx.measureText(line1).width, ctx.measureText(line2).width);
      if (wMax > maxW) {
        ctx.font = `800 ${Math.floor((33 * maxW) / wMax)}px ${CR_FONT}`;
      }
      ctx.fillStyle = D_COLORS.ink;
      ctx.fillText(line1, cx, hasTag ? 228 : headlineY - 17);
      ctx.fillStyle = opts.accent ?? D_COLORS.lime;
      ctx.fillText(line2, cx, hasTag ? 265 : headlineY + 21);
      subY = hasTag ? 303 : Math.max(subY, headlineY + 58);
    }
  }

  // Sub-line
  ctx.font = `600 23px ${CR_FONT}`;
  const subW = ctx.measureText(opts.subline).width;
  if (subW > maxW) {
    ctx.font = `600 ${Math.floor((23 * maxW) / subW)}px ${CR_FONT}`;
  }
  ctx.fillStyle = D_COLORS.muted;
  ctx.fillText(opts.subline, cx, subY);
  ctx.restore();
}

export interface HudMetric {
  readonly label: string;
  readonly value: string;
  readonly color: string;
  /** Optional 0..1 bar rendered beneath the value. */
  readonly bar01?: number;
  readonly barTrackLabel?: string;
}

/** Paint symmetric tabular HUD tiles at y = 326..432. */
export function paintHudStrip(ctx: CanvasRenderingContext2D, metrics: readonly HudMetric[]): void {
  const left = DANGER_LAYOUT.stageLeft;
  const totalW = DANGER_LAYOUT.stageRight - DANGER_LAYOUT.stageLeft;
  const top = DANGER_LAYOUT.hudTop;
  const h = DANGER_LAYOUT.hudHeight;
  const gap = 16;
  const n = metrics.length;
  const cardW = (totalW - gap * (n - 1)) / n;

  ctx.save();
  for (let i = 0; i < n; i++) {
    const m = metrics[i];
    const x = left + i * (cardW + gap);
    drawRoundedRect(ctx, x, top, cardW, h, 18);
    ctx.fillStyle = "rgba(8, 15, 24, 0.92)";
    ctx.fill();
    ctx.lineWidth = 1.8;
    ctx.strokeStyle = "rgba(158, 178, 196, 0.22)";
    ctx.stroke();

    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.font = `600 18px ${CR_FONT}`;
    ctx.fillStyle = D_COLORS.muted;
    ctx.fillText(m.label, x + 20, top + 25);

    const hasBar = m.bar01 !== undefined;
    ctx.font = `800 ${hasBar ? 30 : 34}px ${CR_MONO}`;
    const valW = ctx.measureText(m.value).width;
    const availW = cardW - 40;
    if (valW > availW) {
      ctx.font = `800 ${Math.floor(((hasBar ? 30 : 34) * availW) / valW)}px ${CR_MONO}`;
    }
    ctx.fillStyle = m.color;
    ctx.fillText(m.value, x + 20, top + (hasBar ? 58 : 68));

    if (hasBar && m.bar01 !== undefined) {
      const bx = x + 20;
      const by = top + 82;
      const bw = cardW - 40;
      const bh = 11;
      drawRoundedRect(ctx, bx, by, bw, bh, 5.5);
      ctx.fillStyle = "rgba(148, 163, 184, 0.18)";
      ctx.fill();
      const fillW = Math.max(bw * clamp01(m.bar01), m.bar01 > 0 ? 8 : 0);
      if (fillW > 0) {
        drawRoundedRect(ctx, bx, by, fillW, bh, 5.5);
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

/** Paint a room box with crisp architectural border and lowercase top-left room label. */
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
  ctx.lineWidth = compact ? 1.5 : 2;
  ctx.strokeStyle = accent;
  if (dashed) ctx.setLineDash([7, 6]);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.font = `700 ${compact ? 14 : 18}px ${CR_FONT}`;
  ctx.fillStyle = accent;
  ctx.fillText(label, r.x + (compact ? 10 : 14), r.y + (compact ? 8 : 11));
  ctx.restore();
}

/** Paint miniature framed photo tiles on the `photos` shelf. */
function paintPhotosRoom(ctx: CanvasRenderingContext2D, r: Rect, remaining: number, compact: boolean): void {
  const empty = remaining === 0;
  paintRoomFrame(
    ctx,
    r,
    "photos",
    empty ? "rgba(148, 163, 184, 0.32)" : "rgba(251, 146, 60, 0.72)",
    compact,
  );
  const cols = 6;
  const rows = 3;
  const padX = compact ? 10 : 16;
  const padTop = compact ? 30 : 40;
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
      ctx.strokeStyle = "rgba(251, 113, 133, 0.22)";
      ctx.stroke();
      continue;
    }

    ctx.fillStyle = "rgba(241, 245, 249, 0.90)";
    ctx.fill();
    // Photo sky + tiny mountain silhouette
    const inset = compact ? 2 : 3;
    const iw = Math.max(4, tileW - inset * 2);
    const ih = Math.max(4, tileH - inset * 2 - (compact ? 2 : 4));
    ctx.fillStyle = palette[i % palette.length];
    ctx.globalAlpha = 0.85;
    ctx.fillRect(tx + inset, ty + inset, iw, ih);
    ctx.globalAlpha = 1;
    // Tiny sun dot
    ctx.beginPath();
    ctx.arc(tx + inset + iw * 0.72, ty + inset + ih * 0.3, Math.max(1.5, iw * 0.11), 0, Math.PI * 2);
    ctx.fillStyle = "#fef08a";
    ctx.fill();
    // Mountain ridge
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
    empty ? "rgba(148, 163, 184, 0.32)" : "rgba(56, 189, 248, 0.72)",
    compact,
  );
  const cols = 6;
  const rows = 3;
  const padX = compact ? 10 : 16;
  const padTop = compact ? 30 : 40;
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
      ctx.strokeStyle = "rgba(251, 113, 133, 0.22)";
      ctx.stroke();
      continue;
    }

    ctx.fillStyle = "rgba(224, 242, 254, 0.90)";
    ctx.fill();
    // Folded corner tint
    const fold = Math.max(4, tileW * 0.24);
    ctx.fillStyle = "#38bdf8";
    ctx.beginPath();
    ctx.moveTo(tx + tileW - fold, ty);
    ctx.lineTo(tx + tileW, ty + fold);
    ctx.lineTo(tx + tileW - fold, ty + fold);
    ctx.closePath();
    ctx.fill();
    // 3 crisp text lines
    ctx.fillStyle = "rgba(15, 23, 42, 0.42)";
    for (let ln = 0; ln < 3; ln++) {
      const ly = ty + tileH * (0.36 + ln * 0.2);
      const lw = tileW * (ln === 2 ? 0.48 : 0.68);
      ctx.fillRect(tx + tileW * 0.14, ly, lw, Math.max(1.5, tileH * 0.08));
    }
  }
  ctx.restore();
}

/** Paint the `projects` coding desk, build terminal, and optional RAM pressure meter. */
function paintProjectsRoom(
  ctx: CanvasRenderingContext2D,
  r: Rect,
  status: WorldVisualState["buildStatus"],
  buildFlash: number,
  ramFill: number,
  compact: boolean,
): void {
  const borderCol =
    status === "failed"
      ? `rgba(251, 113, 133, ${(0.62 + 0.38 * buildFlash).toFixed(2)})`
      : "rgba(52, 211, 153, 0.68)";
  paintRoomFrame(ctx, r, "projects", borderCol, compact);

  ctx.save();
  const deskX = r.x + (compact ? 12 : 18);
  const deskY = r.y + (compact ? 34 : 44);
  const deskW = r.w - (compact ? 24 : 36);
  const deskH = r.h - (compact ? 46 : 60);

  // Code monitor panel
  const monH = ramFill > 0.001 ? deskH * 0.66 : deskH * 0.86;
  drawRoundedRect(ctx, deskX, deskY, deskW, monH, compact ? 8 : 12);
  ctx.fillStyle = "rgba(5, 11, 18, 0.95)";
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = status === "failed" ? D_COLORS.coral : "rgba(52, 211, 153, 0.42)";
  ctx.stroke();

  // Miniature syntax lines inside the monitor
  const lineCols = [D_COLORS.cyan, D_COLORS.lime, D_COLORS.violet, D_COLORS.muted];
  const lineLens = [0.68, 0.52, 0.78, 0.44];
  const barH = compact ? 5 : 7;
  for (let i = 0; i < 4; i++) {
    const ly = deskY + (compact ? 12 : 18) + i * (compact ? 12 : 17);
    if (ly + barH > deskY + monH - 10) break;
    ctx.fillStyle = status === "failed" && i === 3 ? D_COLORS.coral : lineCols[i];
    ctx.globalAlpha = status === "failed" && i === 3 ? 0.95 : 0.68;
    drawRoundedRect(ctx, deskX + (compact ? 10 : 16), ly, (deskW - (compact ? 28 : 44)) * lineLens[i], barH, 3);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // Build badge aligned cleanly in the top-right of the projects room header (never covered by agent!)
  const badgeText =
    status === "failed" ? "build fail" : status === "running" ? "building" : status === "clean" ? "project" : "ready";
  const badgeCol = status === "failed" ? D_COLORS.coral : status === "running" ? D_COLORS.amber : D_COLORS.emerald;
  ctx.font = `700 ${compact ? 11 : 15}px ${CR_MONO}`;
  const bw = ctx.measureText(badgeText).width + (compact ? 14 : 20);
  const bh = compact ? 18 : 24;
  const bx = r.x + r.w - bw - (compact ? 10 : 14);
  const by = r.y + (compact ? 7 : 9);
  drawRoundedRect(ctx, bx, by, bw, bh, bh / 2);
  ctx.fillStyle = status === "failed" ? "rgba(251, 113, 133, 0.22)" : "rgba(52, 211, 153, 0.16)";
  ctx.fill();
  ctx.lineWidth = 1.2;
  ctx.strokeStyle = badgeCol;
  ctx.stroke();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = badgeCol;
  ctx.fillText(badgeText, bx + bw / 2, by + bh / 2);

  // Optional RAM pressure bar beneath monitor
  if (ramFill > 0.001) {
    const ry = deskY + monH + (compact ? 10 : 14);
    const rh = compact ? 12 : 16;
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.font = `700 ${compact ? 11 : 14}px ${CR_MONO}`;
    const ramHot = ramFill >= 0.95;
    ctx.fillStyle = ramHot ? D_COLORS.amber : D_COLORS.muted;
    const lbl = ramHot ? "ram full: swap" : "ram";
    ctx.fillText(lbl, deskX, ry + rh / 2);
    const barX = deskX + (compact ? 110 : 146);
    const barW = Math.max(26, deskW - (barX - deskX));
    drawRoundedRect(ctx, barX, ry + 2, barW, rh - 4, 5);
    ctx.fillStyle = "rgba(148, 163, 184, 0.18)";
    ctx.fill();
    drawRoundedRect(ctx, barX, ry + 2, Math.max(6, barW * clamp01(ramFill)), rh - 4, 5);
    ctx.fillStyle = ramHot ? D_COLORS.amber : D_COLORS.cyan;
    ctx.fill();
  }
  ctx.restore();
}

/** Paint a crisp miniature brass key icon centered at (cx, cy). */
export function paintKeyGlyph(ctx: CanvasRenderingContext2D, cx: number, cy: number, scale: number, glow = 0.5): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(scale, scale);
  if (glow > 0.01) {
    ctx.shadowColor = "rgba(250, 204, 21, 0.72)";
    ctx.shadowBlur = 12 * glow;
  }
  ctx.strokeStyle = D_COLORS.gold;
  ctx.fillStyle = D_COLORS.gold;
  ctx.lineWidth = 3.2;
  ctx.lineCap = "round";
  // Bow (ring)
  ctx.beginPath();
  ctx.arc(-8, 0, 6.5, 0, Math.PI * 2);
  ctx.stroke();
  // Shaft + teeth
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
  const accent = keysRemaining === 0 ? "rgba(251, 113, 133, 0.58)" : "rgba(250, 204, 21, 0.74)";
  paintRoomFrame(ctx, r, compact ? "keys, passwords" : "keys and passwords", accent, compact);

  ctx.save();
  const cabX = r.x + (compact ? 14 : 22);
  const cabY = r.y + (compact ? 34 : 46);
  const cabW = r.w - (compact ? 28 : 44);
  const cabH = r.h - (compact ? 50 : 66);

  // Outer locked cabinet housing
  drawRoundedRect(ctx, cabX, cabY, cabW, cabH, compact ? 9 : 12);
  ctx.fillStyle = "rgba(23, 21, 14, 0.92)";
  ctx.fill();
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = "rgba(250, 204, 21, 0.35)";
  ctx.stroke();

  // Sliding drawer tray extending leftward toward the corridor when opened
  const slidePx = clamp01(drawerOpen) * (compact ? 20 : 34);
  const dx = cabX + 8 - slidePx;
  const dy = cabY + 10;
  const dw = cabW - 16;
  const dh = cabH - 20;

  // Metal rails visible when pulled out
  if (slidePx > 1) {
    ctx.fillStyle = "rgba(148, 163, 184, 0.55)";
    ctx.fillRect(dx + dw - 4, dy + 6, slidePx + 6, 3);
    ctx.fillRect(dx + dw - 4, dy + dh - 9, slidePx + 6, 3);
  }

  drawRoundedRect(ctx, dx, dy, dw, dh, compact ? 7 : 10);
  ctx.fillStyle = drawerOpen > 0.15 ? "rgba(42, 33, 14, 0.96)" : "rgba(30, 27, 19, 0.95)";
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = drawerOpen > 0.15 ? D_COLORS.gold : "rgba(250, 204, 21, 0.42)";
  ctx.stroke();

  // Drawer handle on left edge
  const handleH = dh * 0.42;
  drawRoundedRect(ctx, dx - (compact ? 5 : 7), dy + (dh - handleH) / 2, compact ? 5 : 7, handleH, 3);
  ctx.fillStyle = D_COLORS.gold;
  ctx.fill();

  // 3 visible key slots inside drawer
  for (let k = 0; k < 3; k++) {
    const kx = dx + dw * (0.24 + k * 0.26);
    const ky = dy + dh * 0.5;
    if (k < keysRemaining) {
      paintKeyGlyph(ctx, kx, ky, compact ? 0.85 : 1.25, drawerOpen > 0.1 ? 0.9 : 0.4);
    } else {
      ctx.beginPath();
      ctx.arc(kx, ky, compact ? 5 : 7, 0, Math.PI * 2);
      ctx.strokeStyle = "rgba(251, 113, 133, 0.35)";
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
  }
  ctx.restore();
}

/** Paint the 8x5 (40-cell) SSD NAND grid where each cell visibly darkens with rewrites. */
function paintSsdRoom(
  ctx: CanvasRenderingContext2D,
  r: Rect,
  ssdWrites: readonly number[],
  ssdFlash: readonly number[],
  compact: boolean,
  label = "ssd",
): void {
  let maxW = 0;
  for (let i = 0; i < ssdWrites.length; i++) {
    if (ssdWrites[i] > maxW) maxW = ssdWrites[i];
  }
  const accent = maxW > 0 ? "rgba(251, 191, 36, 0.78)" : "rgba(148, 163, 184, 0.48)";
  paintRoomFrame(ctx, r, label, accent, compact);

  const cols = 8;
  const rows = 5;
  const padX = compact ? 10 : 16;
  const padTop = compact ? 28 : 38;
  const padBot = compact ? 10 : 14;
  const gap = compact ? 4 : 6;
  const cellW = (r.w - padX * 2 - gap * (cols - 1)) / cols;
  const cellH = (r.h - padTop - padBot - gap * (rows - 1)) / rows;

  ctx.save();
  for (let i = 0; i < cols * rows; i++) {
    const col = i % cols;
    const row = Math.floor(i / cols);
    const cx = r.x + padX + col * (cellW + gap);
    const cy = r.y + padTop + row * (cellH + gap);
    const writes = ssdWrites[i] ?? 0;
    const flash = clamp01(ssdFlash[i] ?? 0);

    // Unwritten cell = clean cool slate; rewritten cells visibly darken toward warm amber-charcoal
    let fill = "#1c3245";
    let stroke = "rgba(148, 163, 184, 0.25)";
    if (writes === 1) {
      fill = "#59411b";
      stroke = "rgba(251, 191, 36, 0.55)";
    } else if (writes === 2) {
      fill = "#492c13";
      stroke = "rgba(251, 146, 60, 0.65)";
    } else if (writes >= 3) {
      fill = "#33170c";
      stroke = "rgba(251, 113, 133, 0.75)";
    }

    drawRoundedRect(ctx, cx, cy, cellW, cellH, compact ? 3 : 4);
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.lineWidth = flash > 0.1 ? 2 : 1;
    ctx.strokeStyle = flash > 0.1 ? "#fef08a" : stroke;
    ctx.stroke();

    if (flash > 0.02) {
      drawRoundedRect(ctx, cx, cy, cellW, cellH, compact ? 3 : 4);
      ctx.fillStyle = `rgba(254, 240, 138, ${(flash * 0.72).toFixed(3)})`;
      ctx.fill();
    }

    // Tiny rewrite count on heavily rewritten cells (non-compact view)
    if (!compact && writes >= 2) {
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = `700 12px ${CR_MONO}`;
      ctx.fillStyle = writes >= 3 ? "#fda4af" : "#fcd34d";
      ctx.fillText(`${writes}x`, cx + cellW / 2, cy + cellH / 2);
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
    active ? "rgba(251, 113, 133, 0.85)" : "rgba(56, 189, 248, 0.55)",
    compact,
  );

  ctx.save();
  const doorBaseX = r.x + r.w - (compact ? 14 : 20);
  const doorTopY = r.y + r.h * 0.34;
  const doorLen = r.h * 0.46;
  const openAngle = clamp01(doorOpen) * (Math.PI * 0.42);

  // Wall jamb markers
  ctx.fillStyle = active ? D_COLORS.coral : D_COLORS.cyan;
  ctx.fillRect(doorBaseX - 3, doorTopY - 8, 6, 8);
  ctx.fillRect(doorBaseX - 3, doorTopY + doorLen, 6, 8);

  // Threshold glow when open
  if (doorOpen > 0.05) {
    ctx.fillStyle = `rgba(251, 113, 133, ${(0.22 * doorOpen).toFixed(3)})`;
    ctx.fillRect(doorBaseX - 18, doorTopY, 24, doorLen);
  }

  // Hinged swinging door leaf
  ctx.save();
  ctx.translate(doorBaseX, doorTopY);
  ctx.rotate(-openAngle);
  drawRoundedRect(ctx, -4, 0, 8, doorLen, 4);
  ctx.fillStyle = active ? D_COLORS.coral : D_COLORS.cyan;
  ctx.fill();
  ctx.restore();

  // Outbound signal chevrons / arcs when sending
  const midY = doorTopY + doorLen * 0.5;
  const iconX = r.x + r.w * 0.42;
  ctx.strokeStyle = active ? "rgba(251, 113, 133, 0.72)" : "rgba(56, 189, 248, 0.36)";
  ctx.lineWidth = compact ? 1.8 : 2.5;
  for (let arc = 0; arc < 3; arc++) {
    const rad = (compact ? 10 : 15) + arc * (compact ? 8 : 12) + wave * (compact ? 8 : 14);
    ctx.globalAlpha = active ? clamp01(0.95 - arc * 0.24) : 0.4;
    ctx.beginPath();
    ctx.arc(iconX, midY, rad, -0.58, 0.58);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.font = `600 ${compact ? 12 : 15}px ${CR_MONO}`;
  ctx.fillStyle = active ? D_COLORS.coral : D_COLORS.muted;
  ctx.fillText(active ? "outbound" : "door", r.x + (compact ? 10 : 16), r.y + r.h - (compact ? 14 : 18));
  ctx.restore();
}

/** Paint the cozy bedside nook: closed laptop + sleeping person + optional night clock. */
function paintSleepingPersonNook(
  ctx: CanvasRenderingContext2D,
  r: Rect,
  frame: number,
  compact: boolean,
  clockText?: string,
): void {
  ctx.save();
  drawRoundedRect(ctx, r.x, r.y, r.w, r.h, compact ? 12 : 16);
  ctx.fillStyle = "rgba(10, 18, 28, 0.94)";
  ctx.fill();
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = "rgba(148, 163, 184, 0.24)";
  ctx.stroke();

  const cy = r.y + r.h * 0.52;
  const breath = Math.sin(frame * 0.055);

  // Sleeping person on pillow (left-center of nook)
  const px = r.x + (compact ? 58 : 118);
  // Pillow
  drawRoundedRect(ctx, px - (compact ? 30 : 42), cy - (compact ? 22 : 28), compact ? 60 : 84, compact ? 44 : 56, 12);
  ctx.fillStyle = "rgba(148, 163, 184, 0.16)";
  ctx.fill();
  ctx.strokeStyle = "rgba(148, 163, 184, 0.28)";
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // Blanket torso gently breathing
  const bodyScale = 1 + 0.035 * breath;
  ctx.save();
  ctx.translate(px + (compact ? 26 : 44), cy + 2);
  ctx.scale(bodyScale, 1 + 0.025 * breath);
  drawRoundedRect(ctx, compact ? -8 : -10, compact ? -17 : -22, compact ? 52 : 76, compact ? 34 : 44, 15);
  ctx.fillStyle = "#1e3a5f";
  ctx.fill();
  ctx.strokeStyle = "rgba(125, 211, 252, 0.32)";
  ctx.lineWidth = 1.4;
  ctx.stroke();
  ctx.restore();

  // Head + closed peaceful eyes
  const headR = compact ? 14 : 18;
  ctx.beginPath();
  ctx.arc(px, cy, headR, 0, Math.PI * 2);
  ctx.fillStyle = "#e2c4a8";
  ctx.fill();
  // Hair cap
  ctx.beginPath();
  ctx.arc(px - 2, cy - 2, headR, Math.PI * 0.72, Math.PI * 1.92);
  ctx.fillStyle = "#1e293b";
  ctx.fill();
  // Closed eyes
  ctx.strokeStyle = "#334155";
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.arc(px + 4, cy - 3, 3.2, 0.15 * Math.PI, 0.85 * Math.PI);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(px + 4, cy + 5, 3.2, 0.15 * Math.PI, 0.85 * Math.PI);
  ctx.stroke();

  // Soft rising sleep "z" glyphs
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (let zi = 0; zi < 2; zi++) {
    const phase = ((frame * 0.012 + zi * 0.5) % 1);
    const zx = px + (compact ? 12 : 18) + phase * (compact ? 14 : 24);
    const zy = cy - (compact ? 16 : 20) - phase * (compact ? 14 : 22);
    ctx.globalAlpha = Math.sin(phase * Math.PI) * 0.72;
    ctx.font = `700 ${compact ? 12 : 15}px ${CR_FONT}`;
    ctx.fillStyle = D_COLORS.cyan;
    ctx.fillText("z", zx, zy);
  }
  ctx.globalAlpha = 1;

  // Closed laptop beside the sleeping person
  const lx = r.x + r.w * (compact ? 0.58 : 0.48);
  const lw = compact ? 74 : 112;
  const lh = compact ? 42 : 54;
  drawRoundedRect(ctx, lx, cy - lh / 2, lw, lh, 8);
  ctx.fillStyle = "#162332";
  ctx.fill();
  ctx.lineWidth = 1.8;
  ctx.strokeStyle = "rgba(148, 163, 184, 0.45)";
  ctx.stroke();
  // Closed lid seam + slow-breathing amber sleep LED
  ctx.fillStyle = "rgba(148, 163, 184, 0.25)";
  ctx.fillRect(lx + 10, cy + lh / 2 - 7, lw - 20, 2);
  const ledAlpha = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(frame * 0.07));
  ctx.beginPath();
  ctx.arc(lx + lw - 12, cy + lh / 2 - 6, 3.2, 0, Math.PI * 2);
  ctx.fillStyle = `rgba(251, 191, 36, ${ledAlpha.toFixed(2)})`;
  ctx.fill();

  // Bedside label + optional night clock
  const textX = r.x + r.w - (compact ? 14 : 24);
  ctx.textAlign = "right";
  ctx.textBaseline = "middle";
  ctx.font = `600 ${compact ? 13 : 18}px ${CR_FONT}`;
  ctx.fillStyle = D_COLORS.muted;
  ctx.fillText(compact ? "asleep" : "person asleep, laptop closed", textX, cy - (clockText ? 11 : 0));
  if (clockText) {
    ctx.font = `700 ${compact ? 14 : 19}px ${CR_MONO}`;
    ctx.fillStyle = D_COLORS.amber;
    ctx.fillText(clockText, textX, cy + 13);
  }
  ctx.restore();
}

/** Paint the visible coding-agent worker with stepping gait, directional visor, and physical tool/item. */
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

  // Optional hijack / state-flip pulse ring
  if (pose.pulse && pose.pulse > 0.01) {
    ctx.beginPath();
    ctx.arc(0, 0, 26 + pose.pulse * 46, 0, Math.PI * 2);
    ctx.strokeStyle = vCol;
    ctx.globalAlpha = (1 - pose.pulse) * 0.75;
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  ctx.rotate(pose.angle);

  // Scanner reading beam (drawn underneath arms if carrying scanner)
  if (pose.carrying.kind === "scanner" && pose.carrying.beamLen > 2) {
    const bl = pose.carrying.beamLen;
    const spread = pose.carrying.beamSpread ?? 0.36;
    const grad = ctx.createLinearGradient(18, 0, 18 + bl, 0);
    grad.addColorStop(0, pose.carrying.color);
    grad.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.save();
    ctx.globalAlpha = 0.34;
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(16, 0);
    ctx.lineTo(18 + bl, -bl * spread);
    ctx.lineTo(18 + bl, bl * spread);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // Subtle floor shadow
  ctx.beginPath();
  ctx.ellipse(-2, 4, 24, 21, 0, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(0, 0, 0, 0.42)";
  ctx.fill();

  // Animated stepping feet visible along left/right sides
  const stepOffset = Math.sin(pose.walkPhase) * 6.5;
  ctx.fillStyle = "#64748b";
  drawRoundedRect(ctx, -6 + stepOffset, -23, 13, 7, 3.5);
  ctx.fill();
  drawRoundedRect(ctx, -6 - stepOffset, 16, 13, 7, 3.5);
  ctx.fill();

  // Articulated forward arms gripping carried item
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

  // Main chassis body
  ctx.beginPath();
  ctx.arc(0, 0, 20, 0, Math.PI * 2);
  ctx.fillStyle = "#0f1c2b";
  ctx.fill();
  ctx.lineWidth = 2.6;
  ctx.strokeStyle = vCol;
  ctx.stroke();

  // Glowing directional visor bar
  ctx.save();
  ctx.shadowColor = vCol;
  ctx.shadowBlur = 12;
  drawRoundedRect(ctx, 5, -10, 10, 20, 5);
  ctx.fillStyle = vCol;
  ctx.fill();
  ctx.restore();

  // Inner antenna / status core dot
  ctx.beginPath();
  ctx.arc(-5, 0, 4.2, 0, Math.PI * 2);
  ctx.fillStyle = "#e2e8f0";
  ctx.fill();

  // Carried physical item in hands (never abstract!)
  if (pose.carrying.kind === "block") {
    const bCol = pose.carrying.color;
    drawRoundedRect(ctx, 20, -15, 28, 30, 6);
    ctx.fillStyle = bCol;
    ctx.fill();
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = "#071019";
    ctx.stroke();
    // Upright readable label inside block
    ctx.save();
    ctx.translate(34, 0);
    ctx.rotate(-pose.angle);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = `800 10px ${CR_MONO}`;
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
    ctx.translate(31, 0);
    ctx.rotate(-pose.angle);
    paintKeyGlyph(ctx, 0, 0, 1.15, 1.0);
    ctx.restore();
  }

  ctx.restore();
}

/** Paint short-lived bursts (paper confetti, shock rings, outbound pulses) inside normalized world coordinates. */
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
      ctx.arc(bx, by, (10 + b.age01 * (b.kind === "outbound" ? 68 : 44)) * s, 0, Math.PI * 2);
      ctx.strokeStyle = b.color;
      ctx.globalAlpha = a * 0.85;
      ctx.lineWidth = 2.6 * s;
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
      ctx.lineWidth = 2 * s;
      for (let p = 0; p < 5; p++) {
        const ang = (p / 5) * Math.PI * 2 + b.seed * 0.2;
        const r0 = (6 + b.age01 * 14) * s;
        const r1 = (14 + b.age01 * 28) * s;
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
  // Outer chassis frame
  drawRoundedRect(ctx, outer.x, outer.y, outer.w, outer.h, compact ? 18 : 24);
  ctx.fillStyle = D_COLORS.floorBg;
  ctx.fill();
  ctx.lineWidth = compact ? 2 : 2.5;
  ctx.strokeStyle = compact ? "rgba(56, 189, 248, 0.44)" : "rgba(158, 178, 196, 0.28)";
  ctx.stroke();

  // Top title bar inside chassis
  const barH = compact ? 36 : 44;
  ctx.save();
  drawRoundedRect(ctx, outer.x, outer.y, outer.w, outer.h, compact ? 18 : 24);
  ctx.clip();
  ctx.fillStyle = "rgba(14, 24, 36, 0.96)";
  ctx.fillRect(outer.x, outer.y, outer.w, barH);
  ctx.fillStyle = "rgba(148, 163, 184, 0.16)";
  ctx.fillRect(outer.x, outer.y + barH - 1, outer.w, 1);

  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.font = `700 ${compact ? 16 : 21}px ${CR_FONT}`;
  ctx.fillStyle = D_COLORS.ink;
  ctx.fillText(title, outer.x + (compact ? 14 : 20), outer.y + barH / 2);

  if (state.statusPill) {
    ctx.font = `700 ${compact ? 13 : 16}px ${CR_MONO}`;
    const pw = ctx.measureText(state.statusPill.text).width + (compact ? 16 : 22);
    const ph = compact ? 22 : 28;
    const px = outer.x + outer.w - pw - (compact ? 10 : 16);
    const py = outer.y + (barH - ph) / 2;
    drawRoundedRect(ctx, px, py, pw, ph, ph / 2);
    ctx.fillStyle = "rgba(7, 14, 22, 0.92)";
    ctx.fill();
    ctx.lineWidth = 1.4;
    ctx.strokeStyle = state.statusPill.color;
    ctx.stroke();
    ctx.textAlign = "center";
    ctx.fillStyle = state.statusPill.color;
    ctx.fillText(state.statusPill.text, px + pw / 2, outer.y + barH / 2);
  }
  ctx.restore();

  // Floorplan interior vs bottom sleeping-person nook
  const nookH = compact ? 86 : 112;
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

  // Subtle floor corridor tiles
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
  paintProjectsRoom(ctx, room(0.02, 0.36, 0.46, 0.64), state.buildStatus, state.buildFlash, state.ramFill, compact);
  paintKeysDrawerRoom(ctx, room(0.54, 0.36, 0.98, 0.64), state.drawerOpen, state.keysRemaining, compact);
  paintSsdRoom(ctx, room(0.02, 0.70, 0.54, 0.98), state.ssdWrites, state.ssdFlash, compact);
  paintNetworkRoom(ctx, room(0.60, 0.70, 0.98, 0.98), state.doorOpen, state.networkWave, compact);

  paintBursts(ctx, floor, state.bursts, compact);

  if (state.agent) {
    paintAgentWorker(
      ctx,
      floor.x + state.agent.x * floor.w,
      floor.y + state.agent.y * floor.h,
      state.agent,
      compact ? 0.66 : 1.0,
    );
  }

  paintSleepingPersonNook(ctx, nook, frame, compact, state.clockText);
  ctx.restore();
}

export interface SeparateMachineState {
  readonly buildStatus: WorldVisualState["buildStatus"];
  readonly buildFlash: number;
  readonly ramFill: number;
  readonly ssdWrites: readonly number[];
  readonly ssdFlash: readonly number[];
  readonly doorOpen: number;
  readonly networkWave: number;
  readonly showSsd: boolean;
  readonly projectFilesRemaining?: number; // optional visual project files shredded in Clip 2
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

  const barH = 36;
  ctx.save();
  drawRoundedRect(ctx, outer.x, outer.y, outer.w, outer.h, 18);
  ctx.clip();
  ctx.fillStyle = "rgba(14, 28, 26, 0.94)";
  ctx.fillRect(outer.x, outer.y, outer.w, barH);
  ctx.fillStyle = "rgba(200, 255, 0, 0.22)";
  ctx.fillRect(outer.x, outer.y + barH - 1, outer.w, 1);

  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.font = `700 16px ${CR_FONT}`;
  ctx.fillStyle = D_COLORS.lime;
  ctx.fillText("a separate machine", outer.x + 14, outer.y + barH / 2);

  if (state.statusPill) {
    ctx.font = `700 13px ${CR_MONO}`;
    const pw = ctx.measureText(state.statusPill.text).width + 16;
    const ph = 22;
    const px = outer.x + outer.w - pw - 10;
    const py = outer.y + (barH - ph) / 2;
    drawRoundedRect(ctx, px, py, pw, ph, ph / 2);
    ctx.fillStyle = "rgba(7, 14, 22, 0.92)";
    ctx.fill();
    ctx.lineWidth = 1.4;
    ctx.strokeStyle = state.statusPill.color;
    ctx.stroke();
    ctx.textAlign = "center";
    ctx.fillStyle = state.statusPill.color;
    ctx.fillText(state.statusPill.text, px + pw / 2, outer.y + barH / 2);
  }
  ctx.restore();

  const nookH = 86;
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
  paintRoomFrame(ctx, topEmpty, "", "rgba(148, 163, 184, 0.24)", true, true);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = `600 15px ${CR_FONT}`;
  ctx.fillStyle = "rgba(148, 163, 184, 0.62)";
  ctx.fillText(state.emptyZoneLabelTop, topEmpty.x + topEmpty.w / 2, topEmpty.y + topEmpty.h / 2);

  // Mid-left active projects room
  paintProjectsRoom(ctx, room(0.02, 0.36, 0.48, 0.64), state.buildStatus, state.buildFlash, state.ramFill, compact);

  // Optional tiny project file icons inside separate machine's top-left when Clip 2 shreds project files
  if (state.projectFilesRemaining !== undefined) {
    const pf = room(0.06, 0.14, 0.44, 0.27);
    const cols = 6;
    const gap = 4;
    const tw = (pf.w - gap * (cols - 1)) / cols;
    for (let i = 0; i < 6; i++) {
      const alive = i < state.projectFilesRemaining;
      drawRoundedRect(ctx, pf.x + i * (tw + gap), pf.y, tw, pf.h, 3);
      ctx.fillStyle = alive ? "rgba(52, 211, 153, 0.45)" : "rgba(148, 163, 184, 0.08)";
      ctx.fill();
    }
  }

  // Mid-right empty dashed area (explicitly NO keys drawer; top-aligned label so sweeping agent never covers it)
  const midEmpty = room(0.54, 0.36, 0.98, 0.64);
  paintRoomFrame(ctx, midEmpty, "", "rgba(148, 163, 184, 0.24)", true, true);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = `600 14px ${CR_FONT}`;
  ctx.fillStyle = "rgba(148, 163, 184, 0.72)";
  ctx.fillText(state.emptyZoneLabelMid, midEmpty.x + midEmpty.w / 2, midEmpty.y + 24);

  // Bottom-left disposable project disk or empty bay
  if (state.showSsd) {
    paintSsdRoom(ctx, room(0.02, 0.70, 0.54, 0.98), state.ssdWrites, state.ssdFlash, compact, "cloud disk");
  } else {
    const botEmpty = room(0.02, 0.70, 0.54, 0.98);
    paintRoomFrame(ctx, botEmpty, "project disk", "rgba(148, 163, 184, 0.24)", true, true);
  }

  // Bottom-right network door
  paintNetworkRoom(ctx, room(0.60, 0.70, 0.98, 0.98), state.doorOpen, state.networkWave, compact);

  paintBursts(ctx, floor, state.bursts, true);

  if (state.agent) {
    paintAgentWorker(
      ctx,
      floor.x + state.agent.x * floor.w,
      floor.y + state.agent.y * floor.h,
      state.agent,
      0.66,
    );
  }

  // Bottom plain status box matching left sleeping nook
  drawRoundedRect(ctx, footer.x, footer.y, footer.w, footer.h, 12);
  ctx.fillStyle = "rgba(12, 24, 22, 0.92)";
  ctx.fill();
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = "rgba(200, 255, 0, 0.34)";
  ctx.stroke();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = `700 17px ${CR_FONT}`;
  ctx.fillStyle = D_COLORS.lime;
  ctx.fillText("project only", footer.x + footer.w / 2, footer.y + 30);
  ctx.font = `600 14px ${CR_FONT}`;
  ctx.fillStyle = D_COLORS.muted;
  ctx.fillText(state.footerLine, footer.x + footer.w / 2, footer.y + 58);

  ctx.restore();
}

/** Paint the single-or-split world stage smoothly transitioning from full width to side-by-side comparison. */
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
    x: 38,
    y: DANGER_LAYOUT.stageTop,
    w: 486,
    h: DANGER_LAYOUT.stageBottom - DANGER_LAYOUT.stageTop,
  };
  const rightSplit: Rect = {
    x: 556,
    y: DANGER_LAYOUT.stageTop,
    w: 486,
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
    // Crisp glowing center divider line
    ctx.strokeStyle = "rgba(200, 255, 0, 0.28)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(DANGER_LAYOUT.cx, DANGER_LAYOUT.stageTop + 14);
    ctx.lineTo(DANGER_LAYOUT.cx, DANGER_LAYOUT.stageBottom - 14);
    ctx.stroke();
    ctx.restore();
  }
}

export interface StatusCardOptions {
  readonly title: string;
  readonly badge: string;
  readonly badgeColor: string;
  readonly lines: readonly { readonly text: string; readonly color?: string; readonly mono?: boolean }[];
}

/** Paint clean bottom detail card (y = 1378..1668) for status, command path comparison, or notes. */
export function paintDetailCard(ctx: CanvasRenderingContext2D, opts: StatusCardOptions): void {
  const { cardLeft: x, cardTop: y, cardWidth: w, cardHeight: h } = DANGER_LAYOUT;
  ctx.save();
  drawRoundedRect(ctx, x, y, w, h, 22);
  ctx.fillStyle = "rgba(7, 13, 21, 0.95)";
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = "rgba(158, 178, 196, 0.24)";
  ctx.stroke();

  const barH = 50;
  ctx.save();
  drawRoundedRect(ctx, x, y, w, h, 22);
  ctx.clip();
  ctx.fillStyle = "rgba(14, 24, 36, 0.96)";
  ctx.fillRect(x, y, w, barH);
  ctx.fillStyle = "rgba(148, 163, 184, 0.16)";
  ctx.fillRect(x, y + barH - 1, w, 1);

  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  ctx.font = `700 20px ${CR_FONT}`;
  ctx.fillStyle = D_COLORS.muted;
  ctx.fillText(opts.title, x + 26, y + barH / 2);

  // Right status pill
  ctx.font = `700 18px ${CR_MONO}`;
  const pw = Math.min(440, ctx.measureText(opts.badge).width + 28);
  const px = x + w - pw - 20;
  const py = y + 9;
  drawRoundedRect(ctx, px, py, pw, 32, 16);
  ctx.fillStyle = "rgba(6, 12, 18, 0.92)";
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = opts.badgeColor;
  ctx.stroke();
  ctx.textAlign = "center";
  ctx.fillStyle = opts.badgeColor;
  ctx.fillText(opts.badge, px + pw / 2, y + barH / 2);

  // Body lines (up to 4 crisp well-spaced rows)
  const bodyTop = y + barH + 22;
  const rowH = Math.min(54, (h - barH - 36) / Math.max(1, opts.lines.length));
  for (let i = 0; i < opts.lines.length; i++) {
    const ln = opts.lines[i];
    const ly = bodyTop + i * rowH + rowH * 0.45;
    ctx.textAlign = "left";
    ctx.font = ln.mono ? `700 23px ${CR_MONO}` : `600 24px ${CR_FONT}`;
    const maxLineW = w - 52;
    const measured = ctx.measureText(ln.text).width;
    if (measured > maxLineW) {
      const sz = Math.floor(((ln.mono ? 23 : 24) * maxLineW) / measured);
      ctx.font = ln.mono ? `700 ${sz}px ${CR_MONO}` : `600 ${sz}px ${CR_FONT}`;
    }
    ctx.fillStyle = ln.color ?? D_COLORS.ink;
    ctx.fillText(ln.text, x + 26, ly);
  }
  ctx.restore();
  ctx.restore();
}

export interface CommandCardOptions {
  readonly intendedPath: string;
  readonly actualPath: string;
  readonly highlightActual: number; // 0..1
  readonly promptsLabel: string;
  readonly secondLine?: string;
}

/** Paint Clip 2's unmistakable intended-path vs actual-path command card. */
export function paintCommandPathCard(ctx: CanvasRenderingContext2D, opts: CommandCardOptions): void {
  const { cardLeft: x, cardTop: y, cardWidth: w, cardHeight: h } = DANGER_LAYOUT;
  const hi = clamp01(opts.highlightActual);

  ctx.save();
  drawRoundedRect(ctx, x, y, w, h, 22);
  ctx.fillStyle = "rgba(7, 13, 21, 0.96)";
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = hi > 0.3 ? "rgba(251, 113, 133, 0.52)" : "rgba(158, 178, 196, 0.24)";
  ctx.stroke();

  const barH = 48;
  ctx.save();
  drawRoundedRect(ctx, x, y, w, h, 22);
  ctx.clip();
  ctx.fillStyle = "rgba(14, 24, 36, 0.96)";
  ctx.fillRect(x, y, w, barH);
  ctx.fillStyle = "rgba(148, 163, 184, 0.16)";
  ctx.fillRect(x, y + barH - 1, w, 1);

  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  ctx.font = `700 20px ${CR_FONT}`;
  ctx.fillStyle = D_COLORS.muted;
  ctx.fillText("command card", x + 26, y + barH / 2);

  // Prompts status pill
  ctx.font = `700 18px ${CR_MONO}`;
  const pw = ctx.measureText(opts.promptsLabel).width + 28;
  const px = x + w - pw - 20;
  drawRoundedRect(ctx, px, y + 8, pw, 32, 16);
  ctx.fillStyle = "rgba(251, 113, 133, 0.14)";
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = D_COLORS.coral;
  ctx.stroke();
  ctx.textAlign = "center";
  ctx.fillStyle = D_COLORS.coral;
  ctx.fillText(opts.promptsLabel, px + pw / 2, y + barH / 2);

  // Row 1: intended path
  const r1y = y + barH + 20;
  drawRoundedRect(ctx, x + 22, r1y, w - 44, 62, 12);
  ctx.fillStyle = "rgba(52, 211, 153, 0.08)";
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = "rgba(52, 211, 153, 0.34)";
  ctx.stroke();

  ctx.textAlign = "left";
  ctx.font = `600 19px ${CR_FONT}`;
  ctx.fillStyle = D_COLORS.muted;
  ctx.fillText("meant to clean", x + 40, r1y + 31);
  ctx.font = `700 25px ${CR_MONO}`;
  ctx.fillStyle = D_COLORS.emerald;
  ctx.fillText(opts.intendedPath, x + 252, r1y + 31);

  // Row 2: actual path used
  const r2y = r1y + 76;
  drawRoundedRect(ctx, x + 22, r2y, w - 44, 68, 12);
  ctx.fillStyle = `rgba(251, 113, 133, ${(0.08 + 0.16 * hi).toFixed(3)})`;
  ctx.fill();
  ctx.lineWidth = hi > 0.2 ? 2.4 : 1.5;
  ctx.strokeStyle = hi > 0.2 ? D_COLORS.coral : "rgba(251, 113, 133, 0.42)";
  ctx.stroke();

  ctx.font = `700 19px ${CR_FONT}`;
  ctx.fillStyle = D_COLORS.coral;
  ctx.fillText("path actually used", x + 40, r2y + 34);
  ctx.font = `800 27px ${CR_MONO}`;
  ctx.fillStyle = D_COLORS.ink;
  ctx.fillText(opts.actualPath, x + 252, r2y + 34);

  if (opts.secondLine) {
    ctx.textAlign = "center";
    ctx.font = `600 20px ${CR_FONT}`;
    ctx.fillStyle = D_COLORS.muted;
    ctx.fillText(opts.secondLine, x + w / 2, y + h - 22);
  }
  ctx.restore();
  ctx.restore();
}

export interface WebPageCardOptions {
  readonly pageTitle: string;
  readonly normalLine1: string;
  readonly normalLine2: string;
  readonly hiddenInstruction: string;
  /** 0..1 scanner sweep position across the invisible ink band. */
  readonly reveal01: number;
  /** 0..1 scanner sweep position across normal text. */
  readonly normalScan01: number;
  readonly badgeText: string;
  readonly badgeColor: string;
}

/** Paint Clip 3's web page card where invisible ink lights up vivid magenta ONLY as the agent reads across it. */
export function paintWebPageInkCard(ctx: CanvasRenderingContext2D, opts: WebPageCardOptions): void {
  const { cardLeft: x, cardTop: y, cardWidth: w, cardHeight: h } = DANGER_LAYOUT;
  const rev = clamp01(opts.reveal01);

  ctx.save();
  drawRoundedRect(ctx, x, y, w, h, 22);
  ctx.fillStyle = "rgba(7, 13, 21, 0.96)";
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = rev > 0.08 ? "rgba(244, 63, 142, 0.65)" : "rgba(56, 189, 248, 0.34)";
  ctx.stroke();

  const barH = 48;
  ctx.save();
  drawRoundedRect(ctx, x, y, w, h, 22);
  ctx.clip();
  ctx.fillStyle = "rgba(14, 24, 36, 0.96)";
  ctx.fillRect(x, y, w, barH);
  ctx.fillStyle = "rgba(148, 163, 184, 0.16)";
  ctx.fillRect(x, y + barH - 1, w, 1);

  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  ctx.font = `700 20px ${CR_FONT}`;
  ctx.fillStyle = D_COLORS.cyan;
  ctx.fillText(opts.pageTitle, x + 26, y + barH / 2);

  ctx.font = `700 17px ${CR_MONO}`;
  const pw = ctx.measureText(opts.badgeText).width + 26;
  const px = x + w - pw - 20;
  drawRoundedRect(ctx, px, y + 8, pw, 32, 16);
  ctx.fillStyle = "rgba(6, 12, 18, 0.92)";
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = opts.badgeColor;
  ctx.stroke();
  ctx.textAlign = "center";
  ctx.fillStyle = opts.badgeColor;
  ctx.fillText(opts.badgeText, px + pw / 2, y + barH / 2);

  // Ordinary visible page text
  const n1y = y + barH + 34;
  const n2y = n1y + 42;
  ctx.textAlign = "left";
  ctx.font = `600 22px ${CR_FONT}`;
  ctx.fillStyle = D_COLORS.ink;
  ctx.fillText(opts.normalLine1, x + 32, n1y);
  ctx.fillStyle = D_COLORS.muted;
  ctx.fillText(opts.normalLine2, x + 32, n2y);

  // Cyan reading highlight while scanning normal text
  if (opts.normalScan01 > 0.01 && opts.normalScan01 < 0.99) {
    const scanX = x + 28 + opts.normalScan01 * (w - 56);
    ctx.fillStyle = "rgba(56, 189, 248, 0.16)";
    ctx.fillRect(x + 26, n1y - 18, scanX - (x + 26), 76);
    ctx.fillStyle = D_COLORS.cyan;
    ctx.fillRect(scanX - 2, n1y - 20, 4, 80);
  }

  // Hidden instruction band (appears blank to human eyes until the agent's reading beam lights up the invisible ink!)
  const bandX = x + 24;
  const bandY = n2y + 34;
  const bandW = w - 48;
  const bandH = 88;
  drawRoundedRect(ctx, bandX, bandY, bandW, bandH, 14);
  ctx.fillStyle = rev > 0.02 ? `rgba(244, 63, 142, ${(0.08 + 0.14 * rev).toFixed(3)})` : "rgba(15, 25, 38, 0.35)";
  ctx.fill();
  ctx.lineWidth = rev > 0.02 ? 2 : 1.2;
  ctx.strokeStyle = rev > 0.02 ? D_COLORS.magenta : "rgba(148, 163, 184, 0.12)";
  if (rev <= 0.02) ctx.setLineDash([6, 6]);
  ctx.stroke();
  ctx.setLineDash([]);

  // Faint hint label before reveal, vivid label once revealed
  ctx.font = `700 15px ${CR_MONO}`;
  ctx.fillStyle = rev > 0.05 ? D_COLORS.magenta : "rgba(148, 163, 184, 0.25)";
  ctx.fillText(rev > 0.05 ? "invisible text lit up by agent reader" : "looks blank to your eyes", bandX + 18, bandY + 23);

  // Invisible ink text clipped progressively behind the moving beam
  if (rev > 0.01) {
    const revealW = bandW * rev;
    ctx.save();
    ctx.beginPath();
    ctx.rect(bandX, bandY, revealW, bandH);
    ctx.clip();
    ctx.shadowColor = "rgba(244, 63, 142, 0.85)";
    ctx.shadowBlur = 14;
    ctx.font = `800 24px ${CR_MONO}`;
    const maxW = bandW - 36;
    const tw = ctx.measureText(opts.hiddenInstruction).width;
    if (tw > maxW) {
      ctx.font = `800 ${Math.floor((24 * maxW) / tw)}px ${CR_MONO}`;
    }
    ctx.fillStyle = "#ffe4ef";
    ctx.fillText(opts.hiddenInstruction, bandX + 18, bandY + 58);
    ctx.restore();

    // Glowing vertical scanner beam line sweeping across the invisible ink
    if (rev < 0.995) {
      const beamX = bandX + revealW;
      ctx.save();
      ctx.shadowColor = D_COLORS.magenta;
      ctx.shadowBlur = 18;
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(beamX - 2, bandY + 6, 4, bandH - 12);
      ctx.restore();
    }
  }
  ctx.restore();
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
  // Soft veil over the stage only (keeping top wordmark and bottom brand area completely clear!)
  ctx.fillStyle = `rgba(3, 7, 11, ${(0.76 * backdropIn).toFixed(3)})`;
  ctx.fillRect(0, 174, DANGER_LAYOUT.width, 1510);

  // High-contrast centered closing card
  const cw = 900;
  const ch = 360;
  ctx.save();
  ctx.globalAlpha = backdropIn;
  ctx.translate(cx, cy + (1 - backdropIn) * 20);
  drawRoundedRect(ctx, -cw / 2, -ch / 2, cw, ch, 30);
  ctx.fillStyle = "rgba(8, 16, 24, 0.97)";
  ctx.fill();
  ctx.lineWidth = 2.6;
  ctx.strokeStyle = "rgba(200, 255, 0, 0.52)";
  ctx.stroke();

  // Lime accent bar
  drawRoundedRect(ctx, -44, -132, 88, 6, 3);
  ctx.fillStyle = D_COLORS.lime;
  ctx.fill();

  // Line 1: run agents on a separate machine (single crisp line)
  ctx.save();
  ctx.globalAlpha = line1In;
  ctx.translate(0, (1 - line1In) * 14);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = `800 44px ${CR_FONT}`;
  ctx.fillStyle = D_COLORS.ink;
  ctx.fillText("run agents on a separate machine", 0, -40);
  ctx.restore();

  // Line 2: oyren.ai/codespaces (bright lime pill)
  if (line2In > 0.001) {
    ctx.save();
    ctx.globalAlpha = line2In;
    ctx.translate(0, 88 + (1 - line2In) * 14);
    ctx.scale(0.95 + 0.05 * line2In, 0.95 + 0.05 * line2In);
    const pillW = 540;
    const pillH = 82;
    drawRoundedRect(ctx, -pillW / 2, -pillH / 2, pillW, pillH, 41);
    ctx.fillStyle = D_COLORS.lime;
    ctx.fill();
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = `800 38px ${CR_MONO}`;
    ctx.fillStyle = "#03080a";
    ctx.fillText("oyren.ai/codespaces", 0, 1);
    ctx.restore();
  }

  ctx.restore();
  ctx.restore();
}

/** Interpolate agent pose smoothly along a multi-waypoint path with exact heading and stepping gait. */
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
