import { VIDEO } from "../settings.ts";
import type { CodeLine } from "./types.ts";

/**
 * Shared dark-ink architectural geometry for Instagram-inspired Code Reels.
 * Leaves top OyrenBrandLayer band (y = 0..172) and bottom OyrenBrandLayer band
 * (y = 1705..1920) completely clear; everything is symmetric around x = 540.
 */
export const CODE_REEL_LAYOUT = {
  width: VIDEO.width,
  height: VIDEO.height,
  fps: VIDEO.fps,
  centerX: VIDEO.width / 2,
  headerTop: 196,
  questionY: 240,
  ruleY: 286,
  hudTop: 316,
  hudHeight: 92,
  stageLeft: 60,
  stageRight: 1020,
  stageTop: 428,
  stageBottom: 1352,
  codeLeft: 60,
  codeTop: 1378,
  codeWidth: 960,
  codeHeight: 294,
} as const;

export const CR_COLORS = {
  bg0: "#03070b",
  bg1: "#09131d",
  panel: "#081018",
  panelAlt: "#0c1723",
  border: "rgba(158, 178, 196, 0.22)",
  limeBorder: "rgba(200, 255, 0, 0.36)",
  ink: "#f4f7fa",
  muted: "#9eb2c4",
  dim: "#5d7184",
  lime: "#c8ff00",
  cyan: "#38bdf8",
  violet: "#a78bfa",
  amber: "#fbbf24",
  coral: "#fb7185",
  emerald: "#34d399",
} as const;

export const CR_SYNTAX = {
  kw: "#c084fc",
  fn: "#38bdf8",
  num: "#fbbf24",
  str: "#34d399",
  op: "#94a3b8",
  ident: "#e2e8f0",
  comment: "#64748b",
  lime: "#c8ff00",
} as const;

export const CR_FONT = '"Inter Variable", Inter, sans-serif';
export const CR_MONO = 'ui-monospace, "JetBrains Mono", "SFMono-Regular", Menlo, Consolas, monospace';

export function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

export function clamp01(v: number): number {
  return clamp(v, 0, 1);
}

export function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

/** Paint dark-ink radial studio backdrop + subtle architectural dot grid. */
export function paintCodeReelBackdrop(
  ctx: CanvasRenderingContext2D,
  frame: number,
  accentRgb = "56, 189, 248",
): void {
  const W = CODE_REEL_LAYOUT.width;
  const H = CODE_REEL_LAYOUT.height;
  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, CR_COLORS.bg1);
  grad.addColorStop(0.5, "#050b12");
  grad.addColorStop(1, CR_COLORS.bg0);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  const breath = 0.5 + 0.5 * Math.sin(frame * 0.04);
  const rad = ctx.createRadialGradient(W * 0.5, 920, 40, W * 0.5, 920, 680);
  rad.addColorStop(0, `rgba(${accentRgb}, ${(0.11 + 0.035 * breath).toFixed(3)})`);
  rad.addColorStop(0.6, "rgba(200, 255, 0, 0.03)");
  rad.addColorStop(1, "rgba(3, 7, 11, 0)");
  ctx.fillStyle = rad;
  ctx.fillRect(0, 0, W, H);

  ctx.fillStyle = "rgba(158, 178, 196, 0.075)";
  const step = 48;
  for (let y = 180; y <= 1690; y += step) {
    for (let x = 60; x <= W - 60; x += step) {
      ctx.fillRect(x - 1, y - 1, 2, 2);
    }
  }
}

/** Centered frame-0 question + crisp one-line rule symmetrically aligned on x = 540. */
export function paintCodeReelHeader(
  ctx: CanvasRenderingContext2D,
  prefix: string,
  highlight: string,
  ruleLine: string,
): void {
  const cx = CODE_REEL_LAYOUT.centerX;
  ctx.save();
  ctx.textBaseline = "middle";

  // Measure combined headline to center prefix + lime highlight cleanly
  ctx.font = `800 42px ${CR_FONT}`;
  const preText = prefix + " ";
  const preW = ctx.measureText(preText).width;
  const hiW = ctx.measureText(highlight).width;
  const maxW = 940;
  const scale = preW + hiW > maxW ? maxW / (preW + hiW) : 1;
  const fontSize = Math.floor(42 * scale);
  ctx.font = `800 ${fontSize}px ${CR_FONT}`;
  const spW = ctx.measureText(preText).width;
  const shW = ctx.measureText(highlight).width;
  const startX = cx - (spW + shW) / 2;

  ctx.textAlign = "left";
  ctx.fillStyle = CR_COLORS.ink;
  ctx.fillText(preText, startX, CODE_REEL_LAYOUT.questionY);
  ctx.fillStyle = CR_COLORS.lime;
  ctx.fillText(highlight, startX + spW, CODE_REEL_LAYOUT.questionY);

  ctx.textAlign = "center";
  ctx.font = `600 24px ${CR_FONT}`;
  ctx.fillStyle = CR_COLORS.muted;
  ctx.fillText(ruleLine, cx, CODE_REEL_LAYOUT.ruleY);
  ctx.restore();
}

export interface CodeCardOptions {
  readonly sourcePath: string;
  readonly lines: readonly CodeLine[];
  /** Zero-based index of the currently executing line (highlighted in accentColor). */
  readonly activeLine: number;
  readonly activeColor?: string;
  /** Short live variable telemetry shown in the card title bar (e.g. "tokens = 3 / 8"). */
  readonly liveBadge?: string;
}

/**
 * Paint a sleek Oyren Codespace / GitHub code card underneath the stage.
 * Highlights the exact executing rule line in sync with the simulation so viewers see
 * how concise and remixable the underlying TypeScript really is.
 */
export function paintLiveCodeCard(ctx: CanvasRenderingContext2D, opts: CodeCardOptions): void {
  const { codeLeft: x, codeTop: y, codeWidth: w, codeHeight: h } = CODE_REEL_LAYOUT;
  const activeColor = opts.activeColor ?? CR_COLORS.lime;

  ctx.save();
  // Outer card
  drawRoundedRect(ctx, x, y, w, h, 22);
  ctx.fillStyle = "rgba(7, 13, 20, 0.94)";
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = "rgba(158, 178, 196, 0.24)";
  ctx.stroke();

  // Title bar
  const barH = 48;
  ctx.save();
  drawRoundedRect(ctx, x, y, w, h, 22);
  ctx.clip();
  ctx.fillStyle = "rgba(15, 25, 38, 0.95)";
  ctx.fillRect(x, y, w, barH);
  ctx.fillStyle = "rgba(158, 178, 196, 0.16)";
  ctx.fillRect(x, y + barH - 1, w, 1);

  // Traffic dots
  const dotY = y + barH / 2;
  const dotColors = ["#fb7185", "#fbbf24", "#34d399"];
  for (let i = 0; i < 3; i++) {
    ctx.beginPath();
    ctx.arc(x + 26 + i * 20, dotY, 6, 0, Math.PI * 2);
    ctx.fillStyle = dotColors[i];
    ctx.fill();
  }

  // File path
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  ctx.font = `600 19px ${CR_MONO}`;
  ctx.fillStyle = CR_COLORS.muted;
  ctx.fillText(opts.sourcePath, x + 94, dotY);

  // Right-side pill: live badge or "FREE ON GITHUB"
  const pillText = opts.liveBadge ?? "FREE ON GITHUB · REMIX IN OYREN";
  ctx.font = `700 17px ${CR_MONO}`;
  const pillW = Math.min(410, ctx.measureText(pillText).width + 28);
  const pillX = x + w - pillW - 18;
  const pillY = y + 9;
  drawRoundedRect(ctx, pillX, pillY, pillW, 30, 15);
  ctx.fillStyle = "rgba(200, 255, 0, 0.13)";
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = "rgba(200, 255, 0, 0.45)";
  ctx.stroke();
  ctx.textAlign = "center";
  ctx.fillStyle = CR_COLORS.lime;
  ctx.fillText(pillText, pillX + pillW / 2, dotY);

  // Code lines (up to 6 crisp lines)
  const lineH = 38;
  const startY = y + barH + 14;
  ctx.textBaseline = "middle";

  for (let i = 0; i < opts.lines.length; i++) {
    const ly = startY + i * lineH + lineH / 2;
    const isActive = i === opts.activeLine;

    if (isActive) {
      ctx.fillStyle =
        activeColor === CR_COLORS.coral
          ? "rgba(251, 113, 133, 0.16)"
          : activeColor === CR_COLORS.cyan
            ? "rgba(56, 189, 248, 0.15)"
            : activeColor === CR_COLORS.amber
              ? "rgba(251, 191, 36, 0.15)"
              : "rgba(200, 255, 0, 0.14)";
      ctx.fillRect(x + 8, ly - lineH / 2 + 2, w - 16, lineH - 4);
      ctx.fillStyle = activeColor;
      ctx.fillRect(x + 8, ly - lineH / 2 + 2, 5, lineH - 4);
    }

    // Line number / active caret
    ctx.textAlign = "right";
    ctx.font = `600 18px ${CR_MONO}`;
    ctx.fillStyle = isActive ? activeColor : CR_COLORS.dim;
    ctx.fillText(isActive ? "▸" : String(i + 1), x + 44, ly);

    // Syntax tokens
    ctx.textAlign = "left";
    ctx.font = `${isActive ? 700 : 500} 21px ${CR_MONO}`;
    let cursorX = x + 62;
    for (const tok of opts.lines[i].tokens) {
      ctx.fillStyle = tok.color ?? CR_SYNTAX.ident;
      ctx.fillText(tok.text, cursorX, ly);
      cursorX += ctx.measureText(tok.text).width;
    }
  }
  ctx.restore();
  ctx.restore();
}

/** Paint a celebratory payoff pill centered over the lower stage without overlapping brand chrome. */
export function paintPayoffBanner(
  ctx: CanvasRenderingContext2D,
  title: string,
  subtitle: string,
  accent: string,
  progress01: number,
): void {
  const p = clamp01(progress01);
  if (p <= 0.001) return;
  const ease = 1 - (1 - p) ** 3;
  const cx = CODE_REEL_LAYOUT.centerX;
  const cy = 1268;
  const bw = 780;
  const bh = 112;

  ctx.save();
  ctx.globalAlpha = ease;
  ctx.translate(cx, cy + (1 - ease) * 18);
  ctx.scale(0.94 + 0.06 * ease, 0.94 + 0.06 * ease);

  drawRoundedRect(ctx, -bw / 2, -bh / 2, bw, bh, 26);
  ctx.fillStyle = "rgba(4, 10, 16, 0.94)";
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = accent;
  ctx.stroke();

  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = `900 38px ${CR_FONT}`;
  ctx.fillStyle = accent;
  ctx.fillText(title, 0, -16);

  ctx.font = `600 22px ${CR_FONT}`;
  ctx.fillStyle = CR_COLORS.ink;
  ctx.fillText(subtitle, 0, 24);
  ctx.restore();
}
