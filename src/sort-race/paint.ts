import { CR_COLORS, CR_FONT, clamp01, drawRoundedRect, paintCodeReelBackdrop } from "../code-reels/chrome.ts";
import {
  INTRO_FRAMES,
  LIVE_BUDGET,
  MAX_TONES_PER_PANEL_FRAME,
  SORT_FPS,
  STRIP_PX,
  formatCount,
  ordinal,
  simIndex,
  type PanelTrace,
  type SortRaceTrace,
} from "./sim.ts";

/**
 * Canvas painter for SortRace. Layout (1080 x 1920) keeps the brand bands clear:
 * top wordmark band y < 172, footer url / closing pill y > 1705. Every text is 30 px or larger.
 */
export const SORT_LAYOUT = {
  width: 1080,
  height: 1920,
  questionY1: 222,
  questionY2: 286,
  ruleY: 342,
  imgW: 300,
  imgH: 447,
  colX: [54, 390, 726] as const,
  rowY: [404, 1028] as const,
  statusY: 1660,
  safeTop: 172,
  safeBottom: 1705,
} as const;

export const MIN_TEXT_PX = 30;

const QUESTION_1 = "Which sorting algorithm";
const QUESTION_2_PRE = "rebuilds the ";
const QUESTION_2_HI = "Mona Lisa";
const QUESTION_2_POST = " first?";
const INTRO_QUESTION = "Which one finishes first?";

export type StripSource = CanvasImageSource | null;

const easeOut = (v: number) => 1 - (1 - clamp01(v)) ** 3;

function fitFont(ctx: CanvasRenderingContext2D, text: string, weight: number, size: number, maxW: number, minPx = MIN_TEXT_PX): number {
  let px = size;
  ctx.font = `${weight} ${px}px ${CR_FONT}`;
  while (px > minPx && ctx.measureText(text).width > maxW) {
    px -= 1;
    ctx.font = `${weight} ${px}px ${CR_FONT}`;
  }
  return px;
}

function paintHeader(ctx: CanvasRenderingContext2D): void {
  const L = SORT_LAYOUT;
  const cx = L.width / 2;
  ctx.save();
  ctx.textBaseline = "middle";
  ctx.textAlign = "center";
  ctx.fillStyle = CR_COLORS.ink;
  fitFont(ctx, QUESTION_1, 800, 56, 980);
  ctx.fillText(QUESTION_1, cx, L.questionY1);

  const line2 = QUESTION_2_PRE + QUESTION_2_HI + QUESTION_2_POST;
  fitFont(ctx, line2, 800, 56, 980);
  const wPre = ctx.measureText(QUESTION_2_PRE).width;
  const wHi = ctx.measureText(QUESTION_2_HI).width;
  const wAll = ctx.measureText(line2).width;
  const x0 = cx - wAll / 2;
  ctx.textAlign = "left";
  ctx.fillText(QUESTION_2_PRE, x0, L.questionY2);
  ctx.fillStyle = CR_COLORS.lime;
  ctx.fillText(QUESTION_2_HI, x0 + wPre, L.questionY2);
  ctx.fillStyle = CR_COLORS.ink;
  ctx.fillText(QUESTION_2_POST, x0 + wPre + wHi, L.questionY2);

  ctx.textAlign = "center";
  ctx.fillStyle = CR_COLORS.muted;
  const rule = `Same shuffle, same speed: ${LIVE_BUDGET} comparisons per frame`;
  fitFont(ctx, rule, 600, 32, 980);
  ctx.fillText(rule, cx, L.ruleY);
  ctx.restore();
}

function panelOrigin(index: number): { x: number; y: number } {
  const L = SORT_LAYOUT;
  return { x: L.colX[index % 3], y: L.rowY[Math.floor(index / 3)] };
}

function paintStrips(
  ctx: CanvasRenderingContext2D,
  trace: SortRaceTrace,
  panel: PanelTrace,
  si: number,
  x: number,
  y: number,
  src: StripSource,
): void {
  const L = SORT_LAYOUT;
  const n = trace.n;
  const base = si * n;
  if (!src) {
    // Test / no-image fallback: grey ramp by strip value so structure is still visible.
    for (let i = 0; i < n; i++) {
      const v = panel.snapshots[base + i];
      const g = Math.round(40 + (v / (n - 1)) * 180);
      ctx.fillStyle = `rgb(${g},${g},${g})`;
      ctx.fillRect(x + i * STRIP_PX, y, STRIP_PX, L.imgH);
    }
    return;
  }
  for (let i = 0; i < n; i++) {
    const v = panel.snapshots[base + i];
    ctx.drawImage(src, v * STRIP_PX, 0, STRIP_PX, L.imgH, x + i * STRIP_PX, y, STRIP_PX, L.imgH);
  }
}

function paintMarkers(ctx: CanvasRenderingContext2D, panel: PanelTrace, si: number, x: number, y: number): void {
  const my = y - 15;
  const mark = (pos: number, color: string) => {
    if (pos < 0) return;
    ctx.fillStyle = color;
    ctx.beginPath();
    const cx = x + pos * STRIP_PX + STRIP_PX / 2;
    ctx.moveTo(cx - 6, my);
    ctx.lineTo(cx + 6, my);
    ctx.lineTo(cx, my + 10);
    ctx.closePath();
    ctx.fill();
  };
  mark(panel.cmpA[si], "rgba(244,247,250,0.95)");
  mark(panel.cmpB[si], "rgba(244,247,250,0.95)");
  mark(panel.moveA[si], CR_COLORS.lime);
  mark(panel.moveB[si], CR_COLORS.lime);
}

function paintPanel(
  ctx: CanvasRenderingContext2D,
  trace: SortRaceTrace,
  panel: PanelTrace,
  index: number,
  frame: number,
  src: StripSource,
): void {
  const L = SORT_LAYOUT;
  const { x, y } = panelOrigin(index);
  const si = simIndex(trace, frame);
  const finished = frame >= panel.finishFrame && frame >= INTRO_FRAMES;
  const sped = frame >= trace.liveEnd && !finished;
  const sinceFinish = frame - panel.finishFrame;

  // Frame and glow
  ctx.save();
  if (finished) {
    const pulse = sinceFinish < 20 ? 1 - sinceFinish / 20 : 0;
    ctx.shadowColor = "rgba(200,255,0,0.75)";
    ctx.shadowBlur = 18 + 30 * pulse;
    ctx.fillStyle = CR_COLORS.lime;
    drawRoundedRect(ctx, x - 7, y - 7, L.imgW + 14, L.imgH + 14, 10);
    ctx.fill();
  } else {
    ctx.fillStyle = sped ? "rgba(251,191,36,0.55)" : "rgba(158,178,196,0.28)";
    drawRoundedRect(ctx, x - 3, y - 3, L.imgW + 6, L.imgH + 6, 6);
    ctx.fill();
  }
  ctx.restore();

  ctx.save();
  ctx.imageSmoothingEnabled = false;
  paintStrips(ctx, trace, panel, si, x, y, src);
  ctx.restore();

  if (!finished && frame >= INTRO_FRAMES) paintMarkers(ctx, panel, si, x, y);

  if (finished) {
    // One left-to-right verification sweep of light right after the finish.
    if (sinceFinish < 16) {
      const p = sinceFinish / 15;
      const sx = x + p * L.imgW;
      const grad = ctx.createLinearGradient(sx - 40, 0, sx + 40, 0);
      grad.addColorStop(0, "rgba(255,255,255,0)");
      grad.addColorStop(0.5, "rgba(255,255,255,0.55)");
      grad.addColorStop(1, "rgba(255,255,255,0)");
      ctx.save();
      ctx.fillStyle = grad;
      ctx.fillRect(Math.max(x, sx - 40), y, Math.min(80, x + L.imgW - Math.max(x, sx - 40)), L.imgH);
      ctx.restore();
    }
    // Place badge
    const pop = easeOut(sinceFinish / 8);
    const label = ordinal(panel.rank);
    ctx.save();
    ctx.globalAlpha = pop;
    ctx.font = `900 44px ${CR_FONT}`;
    const tw = ctx.measureText(label).width;
    const bw = tw + 40;
    const bh = 66;
    const bx = x + L.imgW / 2 - bw / 2;
    const by = y + 18 + (1 - pop) * 12;
    ctx.fillStyle = CR_COLORS.lime;
    ctx.shadowColor = "rgba(0,0,0,0.5)";
    ctx.shadowBlur = 14;
    drawRoundedRect(ctx, bx, by, bw, bh, 33);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = "#03080a";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(label, x + L.imgW / 2, by + bh / 2 + 2);
    ctx.restore();
  }

  // Labels
  const textX = x;
  const nameY = y + L.imgH + 38;
  ctx.save();
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillStyle = finished ? CR_COLORS.lime : panel.meta.color;
  fitFont(ctx, panel.meta.name, 800, 37, L.imgW);
  ctx.fillText(panel.meta.name, textX, nameY);

  const drawCounter = (value: number, label: string, cy: number) => {
    ctx.font = `800 31px ${CR_FONT}`;
    ctx.fillStyle = CR_COLORS.ink;
    const num = formatCount(value);
    ctx.fillText(num, textX, cy);
    const w = ctx.measureText(num + " ").width;
    ctx.font = `600 30px ${CR_FONT}`;
    ctx.fillStyle = CR_COLORS.muted;
    ctx.fillText(label, textX + w, cy);
  };
  drawCounter(panel.comparisons[si], "compares", nameY + 42);
  drawCounter(panel.moves[si], panel.meta.moveLabel, nameY + 80);
  ctx.restore();
}

function paintStatus(ctx: CanvasRenderingContext2D, trace: SortRaceTrace, frame: number, src: StripSource): void {
  const L = SORT_LAYOUT;
  let text: string;
  let fill: string;
  let ink: string;
  if (frame < INTRO_FRAMES) {
    text = `${trace.n} strips, shuffled (seed ${trace.seed})`;
    fill = "rgba(12,23,35,0.92)";
    ink = CR_COLORS.ink;
  } else if (frame < trace.liveEnd) {
    text = `LIVE · ${LIVE_BUDGET} comparisons per frame each`;
    fill = "rgba(12,23,35,0.92)";
    ink = CR_COLORS.ink;
  } else if (frame < trace.allDone) {
    text = `SPED UP ×${trace.speedMultiplier} · ${LIVE_BUDGET * trace.speedMultiplier} per frame each`;
    fill = "rgba(251,191,36,0.95)";
    ink = "#1a1204";
  } else {
    text = "All six paintings restored";
    fill = "rgba(200,255,0,0.95)";
    ink = "#03080a";
  }
  const thumbH = 64;
  const thumbW = Math.round((thumbH * L.imgW) / L.imgH);
  ctx.save();
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  const px = fitFont(ctx, text, 800, 34, 820);
  ctx.font = `800 ${px}px ${CR_FONT}`;
  const tw = ctx.measureText(text).width;
  const gap = 18;
  const pillW = tw + 52;
  const total = thumbW + gap + pillW;
  const x0 = L.width / 2 - total / 2;
  const y0 = L.statusY - thumbH / 2;
  // Goal thumbnail: the intact painting the six panels are rebuilding.
  if (src) {
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(src, 0, 0, L.imgW, L.imgH, x0, y0, thumbW, thumbH);
  } else {
    ctx.fillStyle = "#777";
    ctx.fillRect(x0, y0, thumbW, thumbH);
  }
  ctx.strokeStyle = "rgba(244,247,250,0.6)";
  ctx.lineWidth = 2;
  ctx.strokeRect(x0, y0, thumbW, thumbH);
  ctx.fillStyle = fill;
  drawRoundedRect(ctx, x0 + thumbW + gap, y0, pillW, thumbH, 32);
  ctx.fill();
  ctx.fillStyle = ink;
  ctx.fillText(text, x0 + thumbW + gap + 26, L.statusY + 1);
  ctx.restore();
}

function paintIntroOverlay(ctx: CanvasRenderingContext2D, frame: number): void {
  const fadeEnd = INTRO_FRAMES + 8;
  if (frame >= fadeEnd) return;
  const alpha = frame < INTRO_FRAMES ? 1 : 1 - (frame - INTRO_FRAMES) / 8;
  const L = SORT_LAYOUT;
  // Over the middle of the bottom row's shuffled images, so every algorithm name stays readable.
  const cy = 1250;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = `900 64px ${CR_FONT}`;
  const tw = ctx.measureText(INTRO_QUESTION).width;
  const w = Math.min(1000, tw + 80);
  ctx.fillStyle = "rgba(3,8,10,0.9)";
  ctx.shadowColor = "rgba(0,0,0,0.6)";
  ctx.shadowBlur = 30;
  drawRoundedRect(ctx, L.width / 2 - w / 2, cy - 66, w, 132, 30);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = "rgba(200,255,0,0.7)";
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.fillStyle = CR_COLORS.ink;
  fitFont(ctx, INTRO_QUESTION, 900, 64, w - 60);
  ctx.fillText(INTRO_QUESTION, L.width / 2, cy + 2);
  ctx.restore();
}

/** Footnotes for the ranking card, computed from the real counts. */
export function rankingFootnotes(trace: SortRaceTrace): string[] {
  const r = trace.ranking;
  const first = r[0];
  const last = r[r.length - 1];
  const notes: string[] = [];
  const ratio = last.log.comparisons / first.log.comparisons;
  notes.push(`${first.meta.name}: ${ratio.toFixed(1)}× fewer comparisons than ${last.meta.name.toLowerCase()}`);
  for (let i = r.length - 1; i > 0; i--) {
    const a = r[i - 1];
    const b = r[i];
    const diff = b.log.comparisons - a.log.comparisons;
    if (diff / b.log.comparisons < 0.02) {
      notes.push(`Photo finish: ${a.meta.name.toLowerCase()} beat ${b.meta.name.toLowerCase()} by ${formatCount(diff)}`);
      break;
    }
  }
  return notes;
}

function paintRankingCard(ctx: CanvasRenderingContext2D, trace: SortRaceTrace, frame: number): void {
  const local = frame - trace.rankStart;
  if (local < 0) return;
  const L = SORT_LAYOUT;
  const appear = easeOut(local / 12);
  const top = 372;
  const bottom = 1692;
  ctx.save();
  ctx.globalAlpha = appear;
  ctx.fillStyle = "#04090e";
  drawRoundedRect(ctx, 36, top + (1 - appear) * 40, L.width - 72, bottom - top, 28);
  ctx.fill();
  ctx.strokeStyle = "rgba(200,255,0,0.45)";
  ctx.lineWidth = 3;
  ctx.stroke();

  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = CR_COLORS.lime;
  ctx.font = `900 50px ${CR_FONT}`;
  ctx.fillText("FINAL RANKING", L.width / 2, top + 62);
  ctx.fillStyle = CR_COLORS.muted;
  ctx.font = `600 32px ${CR_FONT}`;
  ctx.fillText("comparisons each one needed", L.width / 2, top + 114);

  const maxCmp = trace.ranking[trace.ranking.length - 1].log.comparisons;
  const rowH = 166;
  const rowTop0 = top + 160;
  const barX = 152;
  const barMaxW = 1000 - barX;
  trace.ranking.forEach((p, i) => {
    const rowStart = 12 + i * 10;
    const t = local - rowStart;
    if (t < 0) return;
    const a = easeOut(t / 8);
    const rt = rowTop0 + i * rowH + (1 - a) * 16;
    ctx.save();
    ctx.globalAlpha = appear * a;
    // Place
    ctx.fillStyle = i === 0 ? CR_COLORS.lime : "rgba(158,178,196,0.22)";
    ctx.beginPath();
    ctx.arc(96, rt + 44, 34, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = i === 0 ? "#03080a" : CR_COLORS.ink;
    ctx.textAlign = "center";
    ctx.font = `900 40px ${CR_FONT}`;
    ctx.fillText(String(p.rank), 96, rt + 46);
    // Name and count
    ctx.textAlign = "left";
    ctx.fillStyle = p.meta.color;
    ctx.font = `800 42px ${CR_FONT}`;
    ctx.fillText(p.meta.name, barX, rt + 30);
    ctx.textAlign = "right";
    ctx.fillStyle = CR_COLORS.ink;
    ctx.font = `900 44px ${CR_FONT}`;
    ctx.fillText(formatCount(p.log.comparisons), 1000, rt + 30);
    ctx.font = `600 30px ${CR_FONT}`;
    ctx.fillStyle = CR_COLORS.muted;
    ctx.fillText("compares", 1000, rt + 74);
    ctx.textAlign = "left";
    const moves = p.meta.moveLabel === "writes" ? p.log.writes : p.log.swaps;
    ctx.fillText(`${formatCount(moves)} ${p.meta.moveLabel}`, barX, rt + 74);
    // Bar, linear in comparisons
    const grow = easeOut(t / 20);
    ctx.fillStyle = "rgba(158,178,196,0.14)";
    drawRoundedRect(ctx, barX, rt + 104, barMaxW, 22, 11);
    ctx.fill();
    ctx.fillStyle = p.meta.color;
    drawRoundedRect(ctx, barX, rt + 104, Math.max(22, barMaxW * (p.log.comparisons / maxCmp) * grow), 22, 11);
    ctx.fill();
    ctx.restore();
  });

  const notesStart = 12 + trace.ranking.length * 10 + 16;
  if (local >= notesStart) {
    const a = easeOut((local - notesStart) / 10);
    const notes = rankingFootnotes(trace);
    ctx.globalAlpha = appear * a;
    ctx.textAlign = "center";
    notes.forEach((note, k) => {
      ctx.fillStyle = k === 0 ? CR_COLORS.lime : CR_COLORS.amber;
      fitFont(ctx, note, 700, 34, 940);
      ctx.fillText(note, L.width / 2, rowTop0 + trace.ranking.length * rowH + 14 + k * 48);
    });
  }
  ctx.restore();
}

export function paintSortRace(ctx: CanvasRenderingContext2D, trace: SortRaceTrace, frame: number, src: StripSource): void {
  paintCodeReelBackdrop(ctx, frame);
  paintHeader(ctx);
  trace.panels.forEach((panel, i) => paintPanel(ctx, trace, panel, i, frame, src));
  paintStatus(ctx, trace, frame, src);
  paintIntroOverlay(ctx, frame);
  paintRankingCard(ctx, trace, frame);
}

/** Time in seconds of each tone of a panel in a frame (tones are spread evenly across the frame). */
export function toneTimeSec(frame: number, k: number, count: number): number {
  return (frame + (k + 0.5) / Math.max(1, count)) / SORT_FPS;
}

export { MAX_TONES_PER_PANEL_FRAME };
