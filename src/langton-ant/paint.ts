import { CR_COLORS, CR_FONT, clamp01, drawRoundedRect } from "../code-reels/chrome.ts";
import {
  DIR_DX,
  DIR_DY,
  GRID_OFFSET,
  GRID_SIZE,
  LANGTON_FPS,
  LangtonGridCursor,
  cameraForFrame,
  formatStep,
  gridToScreen,
  phaseAt,
  type CameraState,
  type LangtonTrace,
} from "./sim.ts";

/**
 * Canvas 2D painter for Langton's Ant (1080 x 1920, 30 fps).
 * Keeps top OyrenBrandLayer band (y < 172) and bottom brand band (y > 1705) clear of text,
 * with every text element >= 30 px and centered symmetrically around x = 540.
 */

export const LANGTON_LAYOUT = {
  width: 1080,
  height: 1920,
  centerX: 540,
  safeTop: 172,
  safeBottom: 1705,
  hookY1: 222,
  hookY2: 288,
  ruleBarY: 350,
  captionY: 1472,
  hudTop: 1568,
  hudHeight: 106,
  hudCenterY: 1621,
} as const;

export const MIN_TEXT_PX = 30;

export const HOOK_LINE_1 = "one ant. two rules.";
export const HOOK_LINE_2_LEAD = "watch ";
export const HOOK_LINE_2_ACCENT = "step 10,000.";
export const HIGHWAY_CALLOUT = "highway begins · 104-step loop";
export const CLOSING_CAPTION = "nobody has proven it always happens";

const easeOut = (v: number): number => 1 - (1 - clamp01(v)) ** 3;
const smoothstep = (edge0: number, edge1: number, x: number): number => {
  const t = clamp01((x - edge0) / Math.max(1e-6, edge1 - edge0));
  return t * t * (3 - 2 * t);
};

interface PaintCaches {
  cursor: LangtonGridCursor | null;
  cursorTrace: LangtonTrace | null;
  bloomCanvas: HTMLCanvasElement | null;
  bloomCtx: CanvasRenderingContext2D | null;
}

const caches: PaintCaches = {
  cursor: null,
  cursorTrace: null,
  bloomCanvas: null,
  bloomCtx: null,
};

const BLOOM_SCALE = 0.25;
const BLOOM_W = Math.round(LANGTON_LAYOUT.width * BLOOM_SCALE);
const BLOOM_H = Math.round(LANGTON_LAYOUT.height * BLOOM_SCALE);

function getCursor(trace: LangtonTrace): LangtonGridCursor {
  if (!caches.cursor || caches.cursorTrace !== trace) {
    caches.cursor = new LangtonGridCursor(trace);
    caches.cursorTrace = trace;
  }
  return caches.cursor;
}

function getBloomLayer(): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } | null {
  if (typeof document === "undefined") return null;
  if (!caches.bloomCanvas) {
    const canvas = document.createElement("canvas");
    canvas.width = BLOOM_W;
    canvas.height = BLOOM_H;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    caches.bloomCanvas = canvas;
    caches.bloomCtx = ctx;
  }
  return caches.bloomCtx ? { canvas: caches.bloomCanvas, ctx: caches.bloomCtx } : null;
}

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

/** Deep dark studio backdrop with subtle atmospheric glow that warms softly when the highway emerges. */
function paintBackdrop(ctx: CanvasRenderingContext2D, frame: number, highwayBlend: number): void {
  const { width: W, height: H } = LANGTON_LAYOUT;
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, "#050c14");
  bg.addColorStop(0.48, "#030810");
  bg.addColorStop(1, "#020509");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  const breath = 0.5 + 0.5 * Math.sin(frame * 0.045);
  const rad = ctx.createRadialGradient(W * 0.5, 960, 40, W * 0.5, 960, 820);
  const cyanAlpha = 0.11 + 0.025 * breath - 0.02 * highwayBlend;
  const limeAlpha = 0.02 + 0.065 * highwayBlend;
  rad.addColorStop(0, `rgba(42, 168, 224, ${cyanAlpha.toFixed(3)})`);
  rad.addColorStop(0.52, `rgba(140, 245, 90, ${limeAlpha.toFixed(3)})`);
  rad.addColorStop(1, "rgba(2, 5, 9, 0)");
  ctx.fillStyle = rad;
  ctx.fillRect(0, 0, W, H);

  if (highwayBlend > 0.01) {
    // Diagonal ambient light lifting the upper-right sky as the highway cuts through it.
    const diag = ctx.createRadialGradient(W * 0.82, 760, 30, W * 0.82, 760, 540);
    diag.addColorStop(0, `rgba(200, 255, 0, ${(0.095 * highwayBlend).toFixed(3)})`);
    diag.addColorStop(0.55, `rgba(56, 220, 200, ${(0.055 * highwayBlend).toFixed(3)})`);
    diag.addColorStop(1, "rgba(2, 5, 9, 0)");
    ctx.fillStyle = diag;
    ctx.fillRect(0, 0, W, H);
  }
}

/** Crisp full-bleed square gridlines scaled smoothly to the active camera zoom. */
function paintGrid(ctx: CanvasRenderingContext2D, cam: CameraState): void {
  const { width: W, height: H } = LANGTON_LAYOUT;
  const cs = cam.cellSize;
  const alpha = 0.042 + 0.068 * clamp01((cs - 11) / 38);

  const minGx = Math.floor((0 - cam.anchorX) / cs + cam.centerX - 0.5);
  const maxGx = Math.ceil((W - cam.anchorX) / cs + cam.centerX + 0.5);
  const minGy = Math.floor((0 - cam.anchorY) / cs + cam.centerY - 0.5);
  const maxGy = Math.ceil((H - cam.anchorY) / cs + cam.centerY + 0.5);

  ctx.save();
  ctx.strokeStyle = `rgba(125, 195, 225, ${alpha.toFixed(3)})`;
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let gx = minGx; gx <= maxGx; gx++) {
    const sx = cam.anchorX + (gx - 0.5 - cam.centerX) * cs;
    if (sx < -2 || sx > W + 2) continue;
    const x = Math.round(sx) + 0.5;
    ctx.moveTo(x, 0);
    ctx.lineTo(x, H);
  }
  for (let gy = minGy; gy <= maxGy; gy++) {
    const sy = cam.anchorY + (gy - 0.5 - cam.centerY) * cs;
    if (sy < -2 || sy > H + 2) continue;
    const y = Math.round(sy) + 0.5;
    ctx.moveTo(0, y);
    ctx.lineTo(W, y);
  }
  ctx.stroke();

  // Subtle origin marker when zoomed in so the ant's starting cell feels grounded.
  if (cs >= 22) {
    const o = gridToScreen(cam, 0, 0);
    const oAlpha = 0.22 * clamp01((cs - 22) / 28);
    ctx.strokeStyle = `rgba(200, 255, 0, ${oAlpha.toFixed(3)})`;
    ctx.lineWidth = 1.5;
    const r = cs * 0.58;
    ctx.strokeRect(o.sx - r, o.sy - r, r * 2, r * 2);
  }
  ctx.restore();
}

function cellColors(age: number, isHighway: boolean): { core: string; bloom: string; spec: number } {
  if (isHighway) {
    if (age < 18) {
      return {
        core: "#c8ff3d",
        bloom: "rgba(195, 255, 55, 0.80)",
        spec: 0.34,
      };
    }
    if (age < 140) {
      return {
        core: "#a6f95c",
        bloom: "rgba(160, 250, 95, 0.72)",
        spec: 0.28,
      };
    }
    if (age < 520) {
      return {
        core: "#6ef0ba",
        bloom: "rgba(95, 240, 185, 0.64)",
        spec: 0.22,
      };
    }
    return {
      core: "#49dec8",
      bloom: "rgba(64, 224, 200, 0.56)",
      spec: 0.18,
    };
  }
  // Early & chaos cells: luminous aqua-cyan frontier cooling gracefully into deep cerulean core
  // without blowing out to white so the bright warm-gold ant always stands out cleanly.
  if (age < 18) {
    return {
      core: "#6ff4f0",
      bloom: "rgba(88, 240, 238, 0.70)",
      spec: 0.28,
    };
  }
  if (age < 100) {
    return {
      core: "#4edcf6",
      bloom: "rgba(66, 215, 245, 0.62)",
      spec: 0.22,
    };
  }
  if (age < 400) {
    return {
      core: "#33b7eb",
      bloom: "rgba(50, 182, 238, 0.54)",
      spec: 0.16,
    };
  }
  if (age < 1500) {
    return {
      core: "#2291ca",
      bloom: "rgba(36, 148, 208, 0.44)",
      spec: 0.1,
    };
  }
  return {
    core: "#1972a6",
    bloom: "rgba(28, 122, 178, 0.34)",
    spec: 0.06,
  };
}

/** Draw all lit cells (plus fading embers for freshly cleared cells) with a soft optical bloom pass. */
function paintCells(
  ctx: CanvasRenderingContext2D,
  trace: LangtonTrace,
  cursor: LangtonGridCursor,
  cam: CameraState,
  step: number,
): void {
  const { width: W, height: H } = LANGTON_LAYOUT;
  const cs = cam.cellSize;
  const gap = cs >= 20 ? Math.max(2, cs * 0.1) : Math.max(0.9, cs * 0.085);
  const tile = Math.max(2, cs - gap);
  const halfTile = tile * 0.5;
  const radius = cs >= 18 ? Math.min(8, tile * 0.22) : Math.min(3.5, tile * 0.22);

  const bloom = getBloomLayer();
  if (bloom) {
    const bctx = bloom.ctx;
    bctx.save();
    bctx.setTransform(1, 0, 0, 1, 0, 0);
    bctx.clearRect(0, 0, BLOOM_W, BLOOM_H);
    bctx.restore();
  }

  const minGx = Math.max(cursor.minGx, Math.floor((0 - cam.anchorX) / cs + cam.centerX - 1) + GRID_OFFSET);
  const maxGx = Math.min(cursor.maxGx, Math.ceil((W - cam.anchorX) / cs + cam.centerX + 1) + GRID_OFFSET);
  const minGy = Math.max(cursor.minGy, Math.floor((0 - cam.anchorY) / cs + cam.centerY - 1) + GRID_OFFSET);
  const maxGy = Math.min(cursor.maxGy, Math.ceil((H - cam.anchorY) / cs + cam.centerY + 1) + GRID_OFFSET);

  const { state, lastLitStep, lastClearedStep } = cursor;
  const hwStart = trace.highwayStartStep;

  // Pass 1: Fading embers for recently cleared cells + populate offscreen bloom buffer + draw crisp lit cores
  ctx.save();
  for (let gy = minGy; gy <= maxGy; gy++) {
    const rowOff = gy * GRID_SIZE;
    const sy = cam.anchorY + (gy - GRID_OFFSET - cam.centerY) * cs;
    if (sy < -cs || sy > H + cs) continue;

    for (let gx = minGx; gx <= maxGx; gx++) {
      const idx = rowOff + gx;
      const sx = cam.anchorX + (gx - GRID_OFFSET - cam.centerX) * cs;
      if (sx < -cs || sx > W + cs) continue;

      if (state[idx] === 1) {
        const litAt = lastLitStep[idx];
        const age = Math.max(0, step - litAt);
        const isHw = litAt >= hwStart;
        const pal = cellColors(age, isHw);

        if (bloom) {
          const bSize = Math.max(2.6, cs * BLOOM_SCALE * 1.48);
          bloom.ctx.fillStyle = pal.bloom;
          bloom.ctx.fillRect(sx * BLOOM_SCALE - bSize * 0.5, sy * BLOOM_SCALE - bSize * 0.5, bSize, bSize);
        }

        ctx.fillStyle = pal.core;
        if (radius >= 1.5) {
          drawRoundedRect(ctx, sx - halfTile, sy - halfTile, tile, tile, radius);
          ctx.fill();
        } else {
          ctx.fillRect(sx - halfTile, sy - halfTile, tile, tile);
        }

        // Subtle inner luminous specular glint on close/fresh tiles for jewel-like depth
        if (pal.spec > 0.12 && tile >= 7) {
          ctx.fillStyle = `rgba(255, 255, 255, ${(pal.spec * 0.34).toFixed(3)})`;
          const inner = tile * 0.42;
          ctx.fillRect(sx - inner * 0.5, sy - inner * 0.5, inner, inner);
        }
      } else {
        const clearedAt = lastClearedStep[idx];
        if (clearedAt >= 0) {
          const clearAge = step - clearedAt;
          if (clearAge >= 0 && clearAge < 42) {
            const fade = (1 - clearAge / 42) ** 2 * 0.24;
            ctx.fillStyle = `rgba(90, 210, 245, ${fade.toFixed(3)})`;
            ctx.fillRect(sx - halfTile, sy - halfTile, tile, tile);
          }
        }
      }
    }
  }
  ctx.restore();

  // Pass 2: Composite blurred soft bloom additively over the crisp cells
  if (bloom) {
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    // Wide soft halo
    ctx.globalAlpha = 0.36;
    ctx.filter = "blur(9px)";
    ctx.drawImage(bloom.canvas, 0, 0, BLOOM_W, BLOOM_H, 0, 0, W, H);
    // Tight inner glow
    ctx.globalAlpha = 0.22;
    ctx.filter = "blur(3px)";
    ctx.drawImage(bloom.canvas, 0, 0, BLOOM_W, BLOOM_H, 0, 0, W, H);
    ctx.filter = "none";
    ctx.restore();
  }
}

function dirToAngle(dir: number): number {
  // 0=N (-pi/2), 1=E (0), 2=S (+pi/2), 3=W (pi)
  return (dir - 1) * (Math.PI * 0.5);
}

function lerpAngle(a: number, b: number, t: number): number {
  let diff = b - a;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

/** Paint the bright luminous ant, its recent wake ribbon, step-10,000 ripple, and off-screen edge glow. */
function paintAnt(
  ctx: CanvasRenderingContext2D,
  trace: LangtonTrace,
  cam: CameraState,
  frame: number,
  step: number,
): void {
  const { width: W, height: H } = LANGTON_LAYOUT;
  const speed = trace.frameSpeedMult[frame];
  const frac = trace.frameStepFrac[frame];

  let antGx: number = trace.stepX[step];
  let antGy: number = trace.stepY[step];
  let angle = dirToAngle(trace.stepDir[step]);

  // At 1x (5 steps/sec = 6 frames per step), animate a crisp 2-frame step-and-turn glide into the new cell.
  if (speed <= 1.5 && step > 0) {
    const moveT = easeOut(frac / 0.38);
    antGx = trace.stepX[step - 1] + (trace.stepX[step] - trace.stepX[step - 1]) * moveT;
    antGy = trace.stepY[step - 1] + (trace.stepY[step] - trace.stepY[step - 1]) * moveT;
    angle = lerpAngle(dirToAngle(trace.stepDir[step - 1]), dirToAngle(trace.stepDir[step]), moveT);
  }

  const pos = gridToScreen(cam, antGx, antGy);

  // Subtle luminous wake ribbon of the ant's real recent trail
  const wakeLen = speed > 10 ? 34 : 10;
  const startStep = Math.max(0, step - wakeLen);
  if (step > startStep) {
    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    for (let s = startStep; s < step; s++) {
      const p0 = gridToScreen(cam, trace.stepX[s], trace.stepY[s]);
      const p1 = gridToScreen(cam, trace.stepX[s + 1], trace.stepY[s + 1]);
      const u = (s - startStep + 1) / (step - startStep);
      ctx.strokeStyle = `rgba(255, 222, 115, ${(u * u * 0.56).toFixed(3)})`;
      ctx.lineWidth = Math.max(1.8, cam.cellSize * 0.22 * u);
      ctx.beginPath();
      ctx.moveTo(p0.sx, p0.sy);
      ctx.lineTo(p1.sx, p1.sy);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Delicate expanding pulse ring right at step 10,000!
  const since10k = frame - trace.frameStep10000;
  if (since10k >= 0 && since10k < 44) {
    const p = (since10k + 1) / 44;
    const origin10k = gridToScreen(cam, trace.stepX[10000], trace.stepY[10000]);
    const r = 24 + easeOut(p) * 165;
    ctx.save();
    ctx.strokeStyle = `rgba(200, 255, 0, ${((1 - p) ** 1.5 * 0.85).toFixed(3)})`;
    ctx.lineWidth = 4.5 * (1 - p * 0.55);
    ctx.beginPath();
    ctx.arc(origin10k.sx, origin10k.sy, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // If the ant has marched off the right edge of the screen, paint a soft departing glow at the screen edge!
  if (pos.sx > W - 6) {
    const distOff = pos.sx - W;
    const edgeAlpha = clamp01(1 - distOff / 320) * 0.72;
    if (edgeAlpha > 0.01) {
      const ey = Math.max(410, Math.min(1380, pos.sy));
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      const eg = ctx.createRadialGradient(W, ey, 6, W, ey, 145);
      eg.addColorStop(0, `rgba(255, 240, 175, ${edgeAlpha.toFixed(3)})`);
      eg.addColorStop(0.42, `rgba(251, 191, 36, ${(edgeAlpha * 0.45).toFixed(3)})`);
      eg.addColorStop(1, "rgba(200, 255, 0, 0)");
      ctx.fillStyle = eg;
      ctx.fillRect(W - 155, ey - 155, 155, 310);
      ctx.restore();
    }
    return;
  }

  if (pos.sx < -80 || pos.sy < -80 || pos.sy > H + 80) return;

  const cs = cam.cellSize;
  const coronaR = Math.max(32, cs * 1.48);
  const coreR = Math.max(9.5, cs * 0.48);

  ctx.save();
  // Warm golden-amber radial halo contrasting crisply against cool cyan/lime cells
  ctx.globalCompositeOperation = "lighter";
  const halo = ctx.createRadialGradient(pos.sx, pos.sy, 2, pos.sx, pos.sy, coronaR);
  halo.addColorStop(0, "rgba(255, 252, 225, 0.94)");
  halo.addColorStop(0.24, "rgba(253, 210, 75, 0.72)");
  halo.addColorStop(0.55, "rgba(249, 140, 35, 0.28)");
  halo.addColorStop(1, "rgba(249, 115, 22, 0)");
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(pos.sx, pos.sy, coronaR, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Crisp bright directional ant chevron with subtle dark contrast rim so it pops even over fresh lit tiles
  ctx.save();
  ctx.translate(pos.sx, pos.sy);
  ctx.rotate(angle);

  ctx.shadowColor = "rgba(253, 224, 71, 0.95)";
  ctx.shadowBlur = 16;
  ctx.beginPath();
  ctx.moveTo(coreR * 0.98, 0);
  ctx.lineTo(-coreR * 0.68, -coreR * 0.7);
  ctx.lineTo(-coreR * 0.3, 0);
  ctx.lineTo(-coreR * 0.68, coreR * 0.7);
  ctx.closePath();
  ctx.lineWidth = Math.max(2.2, cs * 0.085);
  ctx.strokeStyle = "rgba(4, 10, 18, 0.90)";
  ctx.lineJoin = "round";
  ctx.stroke();
  ctx.fillStyle = "#fffdf2";
  ctx.fill();

  // Warm gold inner spine accent for instant readability at close zoom
  ctx.shadowBlur = 0;
  ctx.fillStyle = "#fde047";
  ctx.beginPath();
  ctx.arc(coreR * 0.14, 0, Math.max(2.6, coreR * 0.25), 0, Math.PI * 2);
  ctx.fill();

  // Delicate golden antennae when zoomed in closely
  if (cs >= 24) {
    ctx.strokeStyle = "#fde047";
    ctx.lineWidth = Math.max(2, cs * 0.06);
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(coreR * 0.74, -coreR * 0.16);
    ctx.lineTo(coreR * 1.32, -coreR * 0.46);
    ctx.moveTo(coreR * 0.74, coreR * 0.16);
    ctx.lineTo(coreR * 1.32, coreR * 0.46);
    ctx.stroke();

    // Subtle next-step direction indicator dot in front of nose at 1x
    if (speed <= 1.5) {
      const dir = trace.stepDir[step];
      const next = gridToScreen(cam, trace.stepX[step] + DIR_DX[dir], trace.stepY[step] + DIR_DY[dir]);
      ctx.restore();
      ctx.save();
      ctx.fillStyle = "rgba(253, 224, 71, 0.48)";
      ctx.beginPath();
      ctx.arc(next.sx, next.sy, Math.max(3.5, cs * 0.085), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return;
    }
  }
  ctx.restore();
}

/** Gentle top and bottom dark gradient scrims so floating typography stays effortlessly readable over full-bleed cells. */
function paintEdgeScrims(ctx: CanvasRenderingContext2D): void {
  const { width: W, height: H } = LANGTON_LAYOUT;

  const top = ctx.createLinearGradient(0, 0, 0, 415);
  top.addColorStop(0, "rgba(3, 7, 12, 0.94)");
  top.addColorStop(0.68, "rgba(3, 7, 12, 0.76)");
  top.addColorStop(1, "rgba(3, 7, 12, 0)");
  ctx.fillStyle = top;
  ctx.fillRect(0, 0, W, 415);

  const bot = ctx.createLinearGradient(0, 1390, 0, H);
  bot.addColorStop(0, "rgba(3, 7, 12, 0)");
  bot.addColorStop(0.32, "rgba(3, 7, 12, 0.72)");
  bot.addColorStop(0.62, "rgba(3, 7, 12, 0.93)");
  bot.addColorStop(1, "rgba(3, 7, 12, 0.97)");
  ctx.fillStyle = bot;
  ctx.fillRect(0, 1390, W, H - 1390);
}

/** Frame-0 hook header ('one ant. two rules. watch step 10,000.') + compact visual 2-rule legend. */
function paintHeader(ctx: CanvasRenderingContext2D, trace: LangtonTrace, frame: number, step: number): void {
  const cx = LANGTON_LAYOUT.centerX;
  const since10k = frame - trace.frameStep10000;
  const pulse10k = since10k >= 0 && since10k < 42 ? (1 - since10k / 42) ** 1.4 : 0;

  ctx.save();
  ctx.textBaseline = "middle";
  ctx.textAlign = "center";

  // Line 1: "one ant. two rules."
  ctx.fillStyle = CR_COLORS.ink;
  fitFont(ctx, HOOK_LINE_1, 800, 56, 980);
  ctx.fillText(HOOK_LINE_1, cx, LANGTON_LAYOUT.hookY1);

  // Line 2: "watch " + "step 10,000." (lime highlight)
  const fullLine2 = HOOK_LINE_2_LEAD + HOOK_LINE_2_ACCENT;
  fitFont(ctx, fullLine2, 800, 56, 980);
  const wLead = ctx.measureText(HOOK_LINE_2_LEAD).width;
  const wAll = ctx.measureText(fullLine2).width;
  const x0 = cx - wAll * 0.5;

  ctx.textAlign = "left";
  ctx.fillStyle = CR_COLORS.ink;
  ctx.fillText(HOOK_LINE_2_LEAD, x0, LANGTON_LAYOUT.hookY2);

  if (pulse10k > 0.02) {
    ctx.shadowColor = "rgba(200, 255, 0, 0.9)";
    ctx.shadowBlur = 24 * pulse10k;
  }
  ctx.fillStyle = CR_COLORS.lime;
  ctx.fillText(HOOK_LINE_2_ACCENT, x0 + wLead, LANGTON_LAYOUT.hookY2);
  ctx.shadowBlur = 0;

  // Compact visual two-rule chips, measured & symmetrically centered around x = 540.
  const activeRule = step > 0 && step <= 32 ? trace.stepPrevState[step - 1] : -1;
  const sw = 24;
  const padX = 22;
  const innerGap = 14;
  const chipGap = 22;
  const chipH = 48;
  ctx.font = `600 30px ${CR_FONT}`;
  const labelLeft = "dark → right, flip";
  const labelRight = "lit → left, flip";
  const wLeft = padX * 2 + sw + innerGap + ctx.measureText(labelLeft).width;
  const wRight = padX * 2 + sw + innerGap + ctx.measureText(labelRight).width;
  const pairStartX = cx - (wLeft + chipGap + wRight) * 0.5;

  const drawRuleChip = (
    bx: number,
    w: number,
    litSwatch: boolean,
    label: string,
    highlighted: boolean,
  ): void => {
    const by = LANGTON_LAYOUT.ruleBarY - chipH * 0.5;

    ctx.fillStyle = highlighted
      ? litSwatch
        ? "rgba(200, 255, 0, 0.18)"
        : "rgba(56, 189, 248, 0.18)"
      : "rgba(10, 20, 31, 0.78)";
    drawRoundedRect(ctx, bx, by, w, chipH, 24);
    ctx.fill();
    ctx.strokeStyle = highlighted
      ? litSwatch
        ? "rgba(200, 255, 0, 0.82)"
        : "rgba(56, 189, 248, 0.82)"
      : "rgba(158, 178, 196, 0.25)";
    ctx.lineWidth = highlighted ? 2.5 : 1.5;
    ctx.stroke();

    // Swatch square showing dark (off) vs glowing (on) cell
    const sx = bx + padX;
    const sy = LANGTON_LAYOUT.ruleBarY - sw * 0.5;
    if (litSwatch) {
      ctx.fillStyle = "#5eead4";
      ctx.shadowColor = "rgba(94, 234, 212, 0.85)";
      ctx.shadowBlur = 10;
      drawRoundedRect(ctx, sx, sy, sw, sw, 5);
      ctx.fill();
      ctx.shadowBlur = 0;
    } else {
      ctx.fillStyle = "#08121d";
      drawRoundedRect(ctx, sx, sy, sw, sw, 5);
      ctx.fill();
      ctx.strokeStyle = "rgba(158, 178, 196, 0.65)";
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    ctx.textAlign = "left";
    ctx.font = `600 30px ${CR_FONT}`;
    ctx.fillStyle = highlighted ? CR_COLORS.ink : CR_COLORS.muted;
    ctx.fillText(label, sx + sw + innerGap, LANGTON_LAYOUT.ruleBarY + 1);
  };

  drawRuleChip(pairStartX, wLeft, false, labelLeft, activeRule === 0);
  drawRuleChip(pairStartX + wLeft + chipGap, wRight, true, labelRight, activeRule === 1);
  ctx.restore();
}

/** Reveal callout when the highway breaks out, then the closing caption as it marches off screen. */
function paintCaptionPill(ctx: CanvasRenderingContext2D, frame: number): void {
  const t = frame / LANGTON_FPS;

  // 1) Highway emergence callout (21.6s .. 28.6s)
  const hwIn = smoothstep(21.5, 22.1, t);
  const hwOut = 1 - smoothstep(27.9, 28.6, t);
  const hwAlpha = hwIn * hwOut;

  // 2) Closing caption: "nobody has proven it always happens" (29.2s .. 36.0s)
  const closeAlpha = smoothstep(29.2, 30.0, t);

  const drawPill = (text: string, alpha: number, accent: boolean, fontSize: number): void => {
    if (alpha <= 0.005) return;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const px = fitFont(ctx, text, accent ? 700 : 800, fontSize, 920);
    ctx.font = `${accent ? 700 : 800} ${px}px ${CR_FONT}`;
    const tw = ctx.measureText(text).width;
    const w = Math.min(990, tw + 72);
    const h = accent ? 78 : 92;
    const yOff = (1 - easeOut(alpha)) * 14;
    const cy = LANGTON_LAYOUT.captionY + yOff;

    ctx.fillStyle = "rgba(5, 11, 18, 0.90)";
    ctx.shadowColor = "rgba(0, 0, 0, 0.65)";
    ctx.shadowBlur = 24;
    drawRoundedRect(ctx, LANGTON_LAYOUT.centerX - w * 0.5, cy - h * 0.5, w, h, h * 0.5);
    ctx.fill();
    ctx.shadowBlur = 0;

    ctx.strokeStyle = accent ? "rgba(200, 255, 0, 0.55)" : "rgba(200, 255, 0, 0.72)";
    ctx.lineWidth = accent ? 2 : 2.8;
    ctx.stroke();

    ctx.fillStyle = accent ? CR_COLORS.lime : CR_COLORS.ink;
    ctx.fillText(text, LANGTON_LAYOUT.centerX, cy + 1);
    ctx.restore();
  };

  drawPill(HIGHWAY_CALLOUT, hwAlpha, true, 36);
  drawPill(CLOSING_CAPTION, closeAlpha, false, 42);
}

/** Bottom telemetry bar: live real step counter, phase tag, and clear visible speed label. */
function paintTelemetryBar(ctx: CanvasRenderingContext2D, trace: LangtonTrace, frame: number, step: number): void {
  const t = frame / LANGTON_FPS;
  const speed = trace.frameSpeedMult[frame];
  const phase = phaseAt(trace, step);
  const since10k = frame - trace.frameStep10000;
  const flash10k = since10k >= 0 && since10k < 42 ? (1 - since10k / 42) ** 1.4 : 0;

  const barX = 54;
  const barW = 972;
  const barY = LANGTON_LAYOUT.hudTop;
  const barH = LANGTON_LAYOUT.hudHeight;
  const cy = LANGTON_LAYOUT.hudCenterY;

  const isHighway = phase === "highway";
  const isFastChaos = !isHighway && speed >= 60;
  const isHighwaySlow = isHighway && t < 26.8;

  ctx.save();
  // Outer glass capsule
  drawRoundedRect(ctx, barX, barY, barW, barH, 26);
  ctx.fillStyle = "rgba(7, 14, 23, 0.92)";
  ctx.fill();
  ctx.lineWidth = isHighway || isFastChaos ? 2.5 : 2;
  ctx.strokeStyle = isHighway
    ? "rgba(200, 255, 0, 0.52)"
    : isFastChaos
      ? "rgba(251, 191, 36, 0.50)"
      : "rgba(158, 178, 196, 0.28)";
  ctx.stroke();

  // Left: STEP + tabular live counter
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  ctx.font = `700 30px ${CR_FONT}`;
  ctx.fillStyle = CR_COLORS.muted;
  ctx.fillText("STEP", barX + 32, cy + 2);

  ctx.font = `900 50px ${CR_FONT}`;
  if (flash10k > 0.05) {
    ctx.shadowColor = "rgba(200, 255, 0, 0.85)";
    ctx.shadowBlur = 18 * flash10k;
    ctx.fillStyle = CR_COLORS.lime;
  } else {
    ctx.fillStyle = CR_COLORS.ink;
  }
  ctx.fillText(formatStep(step), barX + 124, cy + 2);
  ctx.shadowBlur = 0;

  // Rightmost: visible speed badge (truthful rounded speed multiplier)
  const roundedSpeed = Math.max(1, Math.round(speed));
  const speedText = isHighwaySlow ? `${roundedSpeed}× SLOW` : `${roundedSpeed}×`;
  ctx.font = `800 34px ${CR_FONT}`;
  const speedW = Math.max(118, ctx.measureText(speedText).width + 44);
  const speedH = 66;
  const speedX = barX + barW - 22 - speedW;
  const speedY = cy - speedH * 0.5;

  let speedFill: string;
  let speedStroke: string;
  let speedInk: string;
  if (isHighwaySlow) {
    speedFill = CR_COLORS.lime;
    speedStroke = CR_COLORS.lime;
    speedInk = "#040a0e";
  } else if (isHighway) {
    speedFill = "rgba(200, 255, 0, 0.18)";
    speedStroke = "rgba(200, 255, 0, 0.72)";
    speedInk = CR_COLORS.lime;
  } else if (isFastChaos) {
    speedFill = CR_COLORS.amber;
    speedStroke = CR_COLORS.amber;
    speedInk = "#1a1204";
  } else {
    speedFill = "rgba(56, 189, 248, 0.16)";
    speedStroke = "rgba(56, 189, 248, 0.62)";
    speedInk = "#7dd3fc";
  }

  drawRoundedRect(ctx, speedX, speedY, speedW, speedH, 33);
  ctx.fillStyle = speedFill;
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = speedStroke;
  ctx.stroke();

  ctx.textAlign = "center";
  ctx.fillStyle = speedInk;
  ctx.fillText(speedText, speedX + speedW * 0.5, cy + 2);

  // Left of speed badge: Phase label pill
  const phaseLabel =
    phase === "rules"
      ? "RULES"
      : phase === "symmetry"
        ? "SYMMETRY"
        : phase === "chaos"
          ? "CHAOS"
          : "HIGHWAY";
  ctx.font = `700 30px ${CR_FONT}`;
  const phaseW = ctx.measureText(phaseLabel).width + 36;
  const phaseH = 56;
  const phaseX = speedX - 16 - phaseW;
  const phaseY = cy - phaseH * 0.5;

  drawRoundedRect(ctx, phaseX, phaseY, phaseW, phaseH, 28);
  ctx.fillStyle = isHighway ? "rgba(200, 255, 0, 0.12)" : "rgba(148, 163, 184, 0.12)";
  ctx.fill();
  ctx.strokeStyle = isHighway ? "rgba(200, 255, 0, 0.42)" : "rgba(148, 163, 184, 0.24)";
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.fillStyle = isHighway ? CR_COLORS.lime : CR_COLORS.muted;
  ctx.fillText(phaseLabel, phaseX + phaseW * 0.5, cy + 2);
  ctx.restore();
}

/** Paint one complete 1080 x 1920 frame of the Langton's Ant animation. */
export function paintLangtonAnt(ctx: CanvasRenderingContext2D, trace: LangtonTrace, rawFrame: number): void {
  const frame = Math.max(0, Math.min(trace.sceneFrames - 1, Math.floor(rawFrame)));
  const step = trace.frameStep[frame];
  const cam = cameraForFrame(frame, step);
  const t = frame / LANGTON_FPS;
  const highwayBlend = smoothstep(trace.frameHighwayStart / LANGTON_FPS, trace.frameHighwayStart / LANGTON_FPS + 3.5, t);

  const cursor = getCursor(trace);
  cursor.seekTo(step);

  paintBackdrop(ctx, frame, highwayBlend);
  paintGrid(ctx, cam);
  paintCells(ctx, trace, cursor, cam, step);
  paintAnt(ctx, trace, cam, frame, step);
  paintEdgeScrims(ctx);
  paintHeader(ctx, trace, frame, step);
  paintCaptionPill(ctx, frame);
  paintTelemetryBar(ctx, trace, frame, step);
}
