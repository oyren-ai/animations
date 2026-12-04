import { VIDEO } from "../settings.ts";
import {
  EXACT_STEPS,
  MAX_STEPS,
  POLYA_3D_PROBABILITY,
  TRAIL_WALKERS,
  WALK_FPS,
  WALK_GEARS,
  WALK_PAYOFF_FRAME,
  WALK_SIM_END_FRAME,
  getTimelineState,
  type PolyaWalkTrace,
  type TimelineState,
  type WorldSimulation,
} from "./sim.ts";

const FONT = '"Inter Variable", Inter, sans-serif';

export const POLYA_PALETTE = {
  bg: "#04070d",
  cardBg: "#0a111a",
  cardViewportBg: "#050911",
  cardBorder: "rgba(148, 163, 184, 0.20)",
  ink: "#f8fafc",
  softInk: "#cbd5e1",
  muted: "#8ea0b5",
  lime: "#c8ff3d",
  limeBright: "#c8ff00",
  limeRgb: "200, 255, 61",
  cyan: "#38e8ff",
  cyanRgb: "56, 232, 255",
  coral: "#ff5c7c",
  coralSoft: "#ff8ba3",
  coralRgb: "255, 92, 124",
  homeGold: "#ffd866",
  homeGoldRgb: "255, 216, 102",
  amber: "#fbbf24",
  orange: "#fb923c",
} as const;

/** Safe vertical and typography geometry (1080x1920, Oyren wordmark y=87..137, CTA pill y=1712..1824). */
export const POLYA_LAYOUT = {
  width: VIDEO.width,
  height: VIDEO.height,
  safeTopY: 162,
  safeBottomY: 1692,
  minFontPx: 30,
  marginX: 36,
  contentWidth: 1008,
  cardGap: 18,
  cardWidth: 324,
  cardsTop: 432,
  cardsHeight: 684,
  viewportOffsetY: 68,
  viewportHeight: 436,
  chartTop: 1134,
  chartHeight: 374,
  bannerTop: 1524,
  bannerHeight: 168,
} as const;

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
const easeOutCubic = (v: number): number => 1 - (1 - clamp01(v)) ** 3;
const easeInOutCubic = (v: number): number => {
  const x = clamp01(v);
  return x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2;
};

function formatInt(n: number): string {
  return Math.round(n).toLocaleString("en-US");
}

function formatPct(count: number, total: number): string {
  return `${((100 * count) / total).toFixed(1)}%`;
}

function roundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

/** Deterministic low-discrepancy lane ordinate in [-1, 1] for 1D visual walkers. */
function lane1D(walkerIndex: number): number {
  const frac = (walkerIndex * 0.6180339887498949 + 0.17) % 1;
  return frac * 2 - 1;
}

/** Deterministic home-cluster angle/radius so settled 2D/3D walkers form a subtle hearth ring. */
function homeHaloOffset(walkerIndex: number): { readonly angle: number; readonly r: number } {
  const angle = walkerIndex * 2.399963229728653; // golden angle
  const r = 4 + 13 * Math.sqrt(((walkerIndex * 0.61803398875) % 1));
  return { angle, r };
}

/** Recent arrival pulse intensity in [0, 1] over the last ~14 frames (decays naturally after sim ends). */
function recentArrivalEnergy(world: WorldSimulation, frame: number): number {
  let energy = 0;
  const window = 14;
  for (let d = 0; d < window; d++) {
    const f = frame - d;
    if (f <= 0) break;
    if (f > WALK_SIM_END_FRAME) continue;
    const arrived = world.arrivalsAtFrame[f];
    if (arrived > 0) {
      const decay = (1 - d / window) ** 2;
      const strength = Math.min(1, 0.28 + Math.log10(arrived + 1) * 0.36);
      energy = Math.max(energy, strength * decay);
    }
  }
  return energy;
}

/** Smoothly interpolated position of a visual walker at the current timeline state. */
function sampleWalker1D(
  world: WorldSimulation,
  w: number,
  tl: TimelineState,
): { readonly x: number; readonly returned: boolean } {
  const ret = world.returnStep[w];
  if (ret > 0 && ret <= tl.step) return { x: 0, returned: true };

  if (tl.continuousStep < EXACT_STEPS) {
    const s0 = Math.floor(tl.continuousStep);
    const s1 = Math.min(EXACT_STEPS, s0 + 1);
    const frac = tl.continuousStep - s0;
    const hop = tl.gearIndex === 0 ? easeInOutCubic((frac - 0.34) / 0.66) : easeOutCubic(frac);
    const exBase = w * (EXACT_STEPS + 1);
    const x0 = world.exactPositions[exBase + s0];
    const x1 = ret === s1 ? 0 : world.exactPositions[exBase + s1];
    return { x: x0 + (x1 - x0) * hop, returned: false };
  }

  const x = world.framePositions[w * (WALK_SIM_END_FRAME + 1) + tl.simFrame];
  return { x, returned: false };
}

function sampleWalker2D(
  world: WorldSimulation,
  w: number,
  tl: TimelineState,
): { readonly x: number; readonly y: number; readonly returned: boolean } {
  const ret = world.returnStep[w];
  if (ret > 0 && ret <= tl.step) return { x: 0, y: 0, returned: true };

  if (tl.continuousStep < EXACT_STEPS) {
    const s0 = Math.floor(tl.continuousStep);
    const s1 = Math.min(EXACT_STEPS, s0 + 1);
    const frac = tl.continuousStep - s0;
    const hop = tl.gearIndex === 0 ? easeInOutCubic((frac - 0.34) / 0.66) : easeOutCubic(frac);
    const exBase = w * (EXACT_STEPS + 1) * 2;
    const x0 = world.exactPositions[exBase + s0 * 2];
    const y0 = world.exactPositions[exBase + s0 * 2 + 1];
    const x1 = ret === s1 ? 0 : world.exactPositions[exBase + s1 * 2];
    const y1 = ret === s1 ? 0 : world.exactPositions[exBase + s1 * 2 + 1];
    return { x: x0 + (x1 - x0) * hop, y: y0 + (y1 - y0) * hop, returned: false };
  }

  const idx = (w * (WALK_SIM_END_FRAME + 1) + tl.simFrame) * 2;
  return { x: world.framePositions[idx], y: world.framePositions[idx + 1], returned: false };
}

function sampleWalker3D(
  world: WorldSimulation,
  w: number,
  tl: TimelineState,
): { readonly x: number; readonly y: number; readonly z: number; readonly returned: boolean } {
  const ret = world.returnStep[w];
  if (ret > 0 && ret <= tl.step) return { x: 0, y: 0, z: 0, returned: true };

  if (tl.continuousStep < EXACT_STEPS) {
    const s0 = Math.floor(tl.continuousStep);
    const s1 = Math.min(EXACT_STEPS, s0 + 1);
    const frac = tl.continuousStep - s0;
    const hop = tl.gearIndex === 0 ? easeInOutCubic((frac - 0.34) / 0.66) : easeOutCubic(frac);
    const exBase = w * (EXACT_STEPS + 1) * 3;
    const x0 = world.exactPositions[exBase + s0 * 3];
    const y0 = world.exactPositions[exBase + s0 * 3 + 1];
    const z0 = world.exactPositions[exBase + s0 * 3 + 2];
    const x1 = ret === s1 ? 0 : world.exactPositions[exBase + s1 * 3];
    const y1 = ret === s1 ? 0 : world.exactPositions[exBase + s1 * 3 + 1];
    const z1 = ret === s1 ? 0 : world.exactPositions[exBase + s1 * 3 + 2];
    return {
      x: x0 + (x1 - x0) * hop,
      y: y0 + (y1 - y0) * hop,
      z: z0 + (z1 - z0) * hop,
      returned: false,
    };
  }

  const idx = (w * (WALK_SIM_END_FRAME + 1) + tl.simFrame) * 3;
  return {
    x: world.framePositions[idx],
    y: world.framePositions[idx + 1],
    z: world.framePositions[idx + 2],
    returned: false,
  };
}

/** Pick two adjacent clean octave grid spacings (1, 2, 5, 10, 20, 50, ...) for smooth infinite zoom. */
function octaveGridLevels(radius: number, targetLinesHalf: number): readonly { readonly step: number; readonly alpha: number }[] {
  const ideal = Math.max(1, radius / targetLinesHalf);
  const exp = Math.floor(Math.log10(ideal));
  const base = 10 ** exp;
  const norm = ideal / base;
  let lowStep: number;
  let highStep: number;
  let blend: number;
  if (norm < 2) {
    lowStep = base;
    highStep = 2 * base;
    blend = (norm - 1) / 1;
  } else if (norm < 5) {
    lowStep = 2 * base;
    highStep = 5 * base;
    blend = (norm - 2) / 3;
  } else {
    lowStep = 5 * base;
    highStep = 10 * base;
    blend = (norm - 5) / 5;
  }
  return [
    { step: Math.max(1, lowStep), alpha: 1 - clamp01(blend) },
    { step: Math.max(1, highStep), alpha: clamp01(blend) },
  ];
}

function drawBackground(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  ctx.fillStyle = POLYA_PALETTE.bg;
  ctx.fillRect(0, 0, w, h);

  // Three subtle atmospheric washes aligned behind the 1D, 2D, and 3D worlds.
  const washes: readonly [number, number, number, string][] = [
    [198, 760, 420, "rgba(200, 255, 61, 0.055)"],
    [540, 760, 440, "rgba(56, 232, 255, 0.065)"],
    [882, 760, 420, "rgba(255, 92, 124, 0.065)"],
    [540, 1460, 520, "rgba(56, 189, 248, 0.045)"],
  ];
  for (const [cx, cy, r, color] of washes) {
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
    g.addColorStop(0, color);
    g.addColorStop(1, "rgba(4, 7, 13, 0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  }

  // Soft outer edge vignette
  const vig = ctx.createRadialGradient(w / 2, h * 0.48, w * 0.28, w / 2, h * 0.48, h * 0.68);
  vig.addColorStop(0, "rgba(0,0,0,0)");
  vig.addColorStop(1, "rgba(0,0,0,0.44)");
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, w, h);
}

function drawHookHeader(ctx: CanvasRenderingContext2D, trace: PolyaWalkTrace): void {
  const cx = POLYA_LAYOUT.width / 2;

  ctx.save();
  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "center";

  // Line 1: "a lost ant walks at random."
  ctx.font = `800 50px ${FONT}`;
  ctx.fillStyle = POLYA_PALETTE.ink;
  ctx.fillText("a lost ant walks at random.", cx, 212);

  // Line 2: "will it " + "ever get home?" (centered split with lime emphasis)
  const lead = "will it ";
  const emph = "ever get home?";
  ctx.font = `800 50px ${FONT}`;
  const wLead = ctx.measureText(lead).width;
  const wEmph = ctx.measureText(emph).width;
  const totalW = wLead + wEmph;
  const startX = cx - totalW / 2;

  ctx.textAlign = "left";
  ctx.fillStyle = POLYA_PALETTE.ink;
  ctx.fillText(lead, startX, 272);

  ctx.shadowColor = "rgba(200, 255, 0, 0.28)";
  ctx.shadowBlur = 18;
  ctx.fillStyle = POLYA_PALETTE.limeBright;
  ctx.fillText(emph, startX + wLead, 272);
  ctx.shadowBlur = 0;

  // Subtitle (30 px clean muted)
  ctx.textAlign = "center";
  ctx.font = `600 30px ${FONT}`;
  ctx.fillStyle = POLYA_PALETTE.muted;
  ctx.fillText(`${formatInt(trace.walkersPerWorld)} walkers per world · seed ${trace.seed}`, cx, 318);
  ctx.restore();
}

function speedPillStyle(gearIndex: number): {
  readonly bg: string;
  readonly border: string;
  readonly text: string;
  readonly glow: string;
} {
  switch (gearIndex) {
    case 0:
      return { bg: "#0b1e2e", border: "#38bdf8", text: "#7dd3fc", glow: "rgba(56, 189, 248, 0.22)" };
    case 1:
      return { bg: "#0a2534", border: "#38e8ff", text: "#67f0ff", glow: "rgba(56, 232, 255, 0.26)" };
    case 2:
      return { bg: "#0b2a2b", border: "#2dd4bf", text: "#5eead4", glow: "rgba(45, 212, 191, 0.26)" };
    case 3:
      return { bg: "#291e0a", border: "#fbbf24", text: "#fde047", glow: "rgba(251, 191, 36, 0.28)" };
    case 4:
      return { bg: "#321c09", border: "#fb923c", text: "#fed7aa", glow: "rgba(251, 146, 60, 0.30)" };
    case 5:
      return { bg: "#212e0b", border: "#c8ff3d", text: "#e4ff90", glow: "rgba(200, 255, 61, 0.32)" };
    default:
      return { bg: "#c8ff00", border: "#c8ff00", text: "#04070d", glow: "rgba(200, 255, 0, 0.42)" };
  }
}

function drawTelemetryBar(ctx: CanvasRenderingContext2D, tl: TimelineState): void {
  const left = POLYA_LAYOUT.marginX;
  const right = POLYA_LAYOUT.width - POLYA_LAYOUT.marginX;
  const baselineY = 394;

  ctx.save();
  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "left";

  // Left: STEP + live tabular integer step counter
  ctx.font = `700 30px ${FONT}`;
  ctx.fillStyle = POLYA_PALETTE.muted;
  ctx.fillText("STEP", left + 4, baselineY);
  const labelW = ctx.measureText("STEP ").width;

  ctx.font = `800 42px ${FONT}`;
  ctx.fillStyle = tl.isDone ? POLYA_PALETTE.lime : POLYA_PALETTE.ink;
  ctx.fillText(formatInt(tl.step), left + 10 + labelW, baselineY);

  // Right: visible speed pill with subtle pop on every gear change
  let gearPop = 0;
  if (tl.gearIndex >= 1 && tl.gearIndex <= 5) {
    const gearStart = WALK_GEARS[tl.gearIndex].startSec;
    const dt = tl.timeSec - gearStart;
    if (dt >= 0 && dt < 0.35) {
      gearPop = Math.sin((1 - dt / 0.35) * Math.PI) * 0.06;
    }
  } else if (tl.isDone) {
    const dt = tl.timeSec - WALK_SIM_END_FRAME / WALK_FPS;
    if (dt >= 0 && dt < 0.45) {
      gearPop = Math.sin((1 - dt / 0.45) * Math.PI) * 0.08;
    }
  }

  const style = speedPillStyle(tl.gearIndex);
  ctx.font = `800 30px ${FONT}`;
  const pillText = tl.speedLabel;
  const textW = ctx.measureText(pillText).width;
  const pillW = Math.max(196, textW + 46);
  const pillH = 54;
  const pillX = right - pillW;
  const pillY = 354;

  ctx.save();
  ctx.translate(pillX + pillW / 2, pillY + pillH / 2);
  ctx.scale(1 + gearPop, 1 + gearPop);
  ctx.translate(-(pillX + pillW / 2), -(pillY + pillH / 2));

  ctx.shadowColor = style.glow;
  ctx.shadowBlur = 16;
  roundedRectPath(ctx, pillX, pillY, pillW, pillH, 999);
  ctx.fillStyle = style.bg;
  ctx.fill();
  ctx.shadowBlur = 0;

  ctx.lineWidth = 2;
  ctx.strokeStyle = style.border;
  ctx.stroke();

  ctx.fillStyle = style.text;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(pillText, pillX + pillW / 2, pillY + pillH / 2 + 1);
  ctx.restore();

  ctx.restore();
}

function drawHomeBeacon(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  accentRgb: string,
  energy: number,
  returnedFrac: number,
  timeSec: number,
): void {
  const pulse = 0.5 + 0.5 * Math.sin(timeSec * 3.8);
  const glowR = 20 + returnedFrac * 18 + energy * 16;

  // Soft hearth glow
  const g = ctx.createRadialGradient(x, y, 0, x, y, glowR);
  g.addColorStop(0, `rgba(${POLYA_PALETTE.homeGoldRgb}, ${0.55 + energy * 0.35})`);
  g.addColorStop(0.45, `rgba(${accentRgb}, ${0.22 + returnedFrac * 0.2})`);
  g.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, glowR, 0, Math.PI * 2);
  ctx.fill();

  // Crisp gold diamond + white core
  const d = 6.5 + pulse * 0.8 + energy * 2.2;
  ctx.beginPath();
  ctx.moveTo(x, y - d);
  ctx.lineTo(x + d, y);
  ctx.lineTo(x, y + d);
  ctx.lineTo(x - d, y);
  ctx.closePath();
  ctx.fillStyle = POLYA_PALETTE.homeGold;
  ctx.fill();

  ctx.beginPath();
  ctx.arc(x, y, 2.7, 0, Math.PI * 2);
  ctx.fillStyle = "#ffffff";
  ctx.fill();
}

function drawArrivalRipples2D(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  world: WorldSimulation,
  frame: number,
  accentRgb: string,
  maxRadius: number,
): void {
  const window = 18;
  for (let d = 0; d < window; d += 3) {
    const f = frame - d;
    if (f <= 0) break;
    if (f > WALK_SIM_END_FRAME) continue;
    const arrived = world.arrivalsAtFrame[f];
    if (arrived <= 0) continue;
    const p = d / window;
    const r = 10 + easeOutCubic(p) * maxRadius;
    const alpha = (1 - p) * (1 - p) * Math.min(0.75, 0.25 + Math.log10(arrived + 1) * 0.22);
    ctx.strokeStyle = `rgba(${accentRgb}, ${alpha.toFixed(3)})`;
    ctx.lineWidth = 2.4 * (1 - p * 0.5);
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
  }
}

function drawWorld1DViewport(
  ctx: CanvasRenderingContext2D,
  vx: number,
  vy: number,
  vw: number,
  vh: number,
  trace: PolyaWalkTrace,
  tl: TimelineState,
): void {
  const world = trace.world1D;
  const cx = vx + vw / 2;
  const cy = vy + vh / 2;
  const halfSpanPx = vw * 0.44;
  const radius = world.cameraRadius[tl.simFrame];
  const pxPerUnit = halfSpanPx / radius;
  const energy = recentArrivalEnergy(world, tl.frame);
  const returnedFrac = world.returnedAtFrame[tl.simFrame] / trace.walkersPerWorld;

  // Vertical octave guide ticks across the 1D line + crisp horizontal axis notches
  const levels = octaveGridLevels(radius, 4);
  for (const lv of levels) {
    if (lv.alpha <= 0.02) continue;
    ctx.strokeStyle = `rgba(200, 255, 61, ${(0.1 * lv.alpha).toFixed(3)})`;
    ctx.lineWidth = 1;
    const maxK = Math.ceil(radius / lv.step);
    for (let k = -maxK; k <= maxK; k++) {
      if (k === 0) continue;
      const gx = cx + k * lv.step * pxPerUnit;
      if (gx < vx + 6 || gx > vx + vw - 6) continue;
      ctx.beginPath();
      ctx.moveTo(gx, vy + 18);
      ctx.lineTo(gx, vy + vh - 18);
      ctx.stroke();
    }
    // Crisp tick notches along the central number-line axis
    ctx.strokeStyle = `rgba(200, 255, 61, ${(0.34 * lv.alpha).toFixed(3)})`;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    for (let k = -maxK; k <= maxK; k++) {
      if (k === 0) continue;
      const gx = cx + k * lv.step * pxPerUnit;
      if (gx < vx + 8 || gx > vx + vw - 8) continue;
      ctx.moveTo(gx, cy - 7);
      ctx.lineTo(gx, cy + 7);
    }
    ctx.stroke();
  }

  // Main horizontal 1D number-line spine
  ctx.strokeStyle = "rgba(200, 255, 61, 0.34)";
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(vx + 12, cy);
  ctx.lineTo(vx + vw - 12, cy);
  ctx.stroke();

  // Central HOME x=0 vertical pillar (brightens steadily as walkers return home!)
  const pillarGlow = ctx.createLinearGradient(cx - 24, cy, cx + 24, cy);
  pillarGlow.addColorStop(0, "rgba(200, 255, 61, 0)");
  pillarGlow.addColorStop(0.5, `rgba(200, 255, 61, ${(0.08 + returnedFrac * 0.26 + energy * 0.24).toFixed(3)})`);
  pillarGlow.addColorStop(1, "rgba(200, 255, 61, 0)");
  ctx.fillStyle = pillarGlow;
  ctx.fillRect(cx - 24, vy + 14, 48, vh - 28);

  ctx.strokeStyle = `rgba(255, 216, 102, ${(0.45 + returnedFrac * 0.45).toFixed(3)})`;
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(cx, vy + 18);
  ctx.lineTo(cx, vy + vh - 18);
  ctx.stroke();

  // Horizontal shockwave ripples off x = 0 on arrival frames (fade smoothly after sim ends)
  for (let d = 0; d < 16; d += 3) {
    const f = tl.frame - d;
    if (f <= 0) break;
    if (f > WALK_SIM_END_FRAME) continue;
    const arrived = world.arrivalsAtFrame[f];
    if (arrived <= 0) continue;
    const p = d / 16;
    const dx = 6 + easeOutCubic(p) * (vw * 0.36);
    const alpha = (1 - p) * (1 - p) * Math.min(0.65, 0.22 + Math.log10(arrived + 1) * 0.2);
    ctx.strokeStyle = `rgba(${POLYA_PALETTE.limeRgb}, ${alpha.toFixed(3)})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx - dx, vy + 24);
    ctx.lineTo(cx - dx, vy + vh - 24);
    ctx.moveTo(cx + dx, vy + 24);
    ctx.lineTo(cx + dx, vy + vh - 24);
    ctx.stroke();
  }

  const laneSpanY = vh * 0.43;

  // Draw trails for active featured 1D walkers
  const trailLen = 12;
  for (let w = 0; w < TRAIL_WALKERS; w++) {
    const cur = sampleWalker1D(world, w, tl);
    if (cur.returned) continue;
    const ly = cy + lane1D(w) * laneSpanY;
    let minX = cur.x;
    let maxX = cur.x;

    if (tl.continuousStep < EXACT_STEPS) {
      const s0 = Math.floor(tl.continuousStep);
      const exBase = w * (EXACT_STEPS + 1);
      const startS = Math.max(0, s0 - trailLen);
      for (let s = startS; s <= s0; s++) {
        const vxVal = world.exactPositions[exBase + s];
        if (vxVal < minX) minX = vxVal;
        if (vxVal > maxX) maxX = vxVal;
      }
    } else {
      const frBase = w * (WALK_SIM_END_FRAME + 1);
      const startF = Math.max(0, tl.simFrame - trailLen);
      for (let f = startF; f <= tl.simFrame; f++) {
        const vxVal = world.framePositions[frBase + f];
        if (vxVal < minX) minX = vxVal;
        if (vxVal > maxX) maxX = vxVal;
      }
    }

    const xA = cx + minX * pxPerUnit;
    const xB = cx + maxX * pxPerUnit;
    if (Math.abs(xB - xA) > 1) {
      ctx.strokeStyle = "rgba(200, 255, 61, 0.34)";
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(xA, ly);
      ctx.lineTo(xB, ly);
      ctx.stroke();
    }
  }

  // Draw all 250 real visual walkers
  for (let w = 0; w < trace.visualWalkers; w++) {
    const ly = cy + lane1D(w) * laneSpanY;
    const sample = sampleWalker1D(world, w, tl);
    if (sample.returned) {
      // Settled star locked on the vertical HOME pillar
      ctx.fillStyle = "rgba(200, 255, 61, 0.58)";
      ctx.beginPath();
      ctx.arc(cx, ly, 2.2, 0, Math.PI * 2);
      ctx.fill();
    } else {
      const px = cx + sample.x * pxPerUnit;
      const isHero = w < TRAIL_WALKERS || returnedFrac > 0.94;
      if (isHero) {
        ctx.fillStyle = "rgba(200, 255, 61, 0.25)";
        ctx.beginPath();
        ctx.arc(px, ly, 7.2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = isHero ? "#eaff9c" : POLYA_PALETTE.lime;
      ctx.beginPath();
      ctx.arc(px, ly, isHero ? 3.8 : 2.8, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  drawHomeBeacon(ctx, cx, cy, POLYA_PALETTE.limeRgb, energy, returnedFrac, tl.timeSec);
}

function drawWorld2DViewport(
  ctx: CanvasRenderingContext2D,
  vx: number,
  vy: number,
  vw: number,
  vh: number,
  trace: PolyaWalkTrace,
  tl: TimelineState,
): void {
  const world = trace.world2D;
  const cx = vx + vw / 2;
  const cy = vy + vh / 2;
  const halfSpanPx = Math.min(vw, vh) * 0.44;
  const radius = world.cameraRadius[tl.simFrame];
  const pxPerUnit = halfSpanPx / radius;
  const energy = recentArrivalEnergy(world, tl.frame);
  const returnedFrac = world.returnedAtFrame[tl.simFrame] / trace.walkersPerWorld;

  // Seamless octave square lattice grid
  const levels = octaveGridLevels(radius, 4.5);
  for (const lv of levels) {
    if (lv.alpha <= 0.02) continue;
    ctx.strokeStyle = `rgba(56, 232, 255, ${(0.13 * lv.alpha).toFixed(3)})`;
    ctx.lineWidth = 1;
    const maxKx = Math.ceil((vw / 2) / (lv.step * pxPerUnit));
    const maxKy = Math.ceil((vh / 2) / (lv.step * pxPerUnit));
    ctx.beginPath();
    for (let k = -maxKx; k <= maxKx; k++) {
      if (k === 0) continue;
      const gx = cx + k * lv.step * pxPerUnit;
      ctx.moveTo(gx, vy + 8);
      ctx.lineTo(gx, vy + vh - 8);
    }
    for (let k = -maxKy; k <= maxKy; k++) {
      if (k === 0) continue;
      const gy = cy + k * lv.step * pxPerUnit;
      ctx.moveTo(vx + 8, gy);
      ctx.lineTo(vx + vw - 8, gy);
    }
    ctx.stroke();
  }

  // Subtle origin crosshairs through (0, 0)
  ctx.strokeStyle = "rgba(56, 232, 255, 0.30)";
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(vx + 10, cy);
  ctx.lineTo(vx + vw - 10, cy);
  ctx.moveTo(cx, vy + 10);
  ctx.lineTo(cx, vy + vh - 10);
  ctx.stroke();

  drawArrivalRipples2D(ctx, cx, cy, world, tl.frame, POLYA_PALETTE.cyanRgb, halfSpanPx * 0.72);

  // Featured walker trails (exact 90-degree Manhattan grid paths during slow/pickup, smooth polylines at high speed)
  const trailLen = 14;
  for (let w = 0; w < TRAIL_WALKERS; w++) {
    const cur = sampleWalker2D(world, w, tl);
    if (cur.returned) continue;

    ctx.beginPath();
    let started = false;
    if (tl.continuousStep < EXACT_STEPS) {
      const s0 = Math.floor(tl.continuousStep);
      const startS = Math.max(0, s0 - trailLen);
      const exBase = w * (EXACT_STEPS + 1) * 2;
      for (let s = startS; s <= s0; s++) {
        const px = cx + world.exactPositions[exBase + s * 2] * pxPerUnit;
        const py = cy - world.exactPositions[exBase + s * 2 + 1] * pxPerUnit;
        if (!started) {
          ctx.moveTo(px, py);
          started = true;
        } else {
          ctx.lineTo(px, py);
        }
      }
      ctx.lineTo(cx + cur.x * pxPerUnit, cy - cur.y * pxPerUnit);
    } else {
      const startF = Math.max(0, tl.simFrame - trailLen);
      const frBase = w * (WALK_SIM_END_FRAME + 1) * 2;
      for (let f = startF; f <= tl.simFrame; f++) {
        const px = cx + world.framePositions[frBase + f * 2] * pxPerUnit;
        const py = cy - world.framePositions[frBase + f * 2 + 1] * pxPerUnit;
        if (!started) {
          ctx.moveTo(px, py);
          started = true;
        } else {
          ctx.lineTo(px, py);
        }
      }
    }
    ctx.strokeStyle = "rgba(56, 232, 255, 0.30)";
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  // Draw all 250 visual walkers
  for (let w = 0; w < trace.visualWalkers; w++) {
    const sample = sampleWalker2D(world, w, tl);
    if (sample.returned) {
      const h = homeHaloOffset(w);
      const px = cx + Math.cos(h.angle) * h.r;
      const py = cy + Math.sin(h.angle) * h.r;
      ctx.fillStyle = "rgba(56, 232, 255, 0.42)";
      ctx.beginPath();
      ctx.arc(px, py, 1.8, 0, Math.PI * 2);
      ctx.fill();
    } else {
      const px = cx + sample.x * pxPerUnit;
      const py = cy - sample.y * pxPerUnit;
      const isHero = w < TRAIL_WALKERS || returnedFrac > 0.94;
      if (isHero) {
        ctx.fillStyle = "rgba(56, 232, 255, 0.24)";
        ctx.beginPath();
        ctx.arc(px, py, 7, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = isHero ? "#bbf7ff" : POLYA_PALETTE.cyan;
      ctx.beginPath();
      ctx.arc(px, py, isHero ? 3.7 : 2.7, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  drawHomeBeacon(ctx, cx, cy, POLYA_PALETTE.cyanRgb, energy, returnedFrac, tl.timeSec);
}

interface Projected3D {
  readonly sx: number;
  readonly sy: number;
  readonly depth: number;
  readonly scale: number;
}

function makeProjector3D(cx: number, cy: number, halfPx: number, yaw: number, pitch: number) {
  const cosY = Math.cos(yaw);
  const sinY = Math.sin(yaw);
  const cosP = Math.cos(pitch);
  const sinP = Math.sin(pitch);
  const camDist = 4.35;
  const focal = halfPx * 3.15;

  return (nx: number, ny: number, nz: number): Projected3D => {
    // Rotate around Y (yaw), then around X (pitch)
    const rx = nx * cosY + nz * sinY;
    const rz1 = -nx * sinY + nz * cosY;
    const ry = ny * cosP - rz1 * sinP;
    const rz = ny * sinP + rz1 * cosP;
    const depth = camDist - rz;
    const safeDepth = Math.max(0.8, depth);
    const scale = focal / safeDepth;
    return {
      sx: cx + rx * scale,
      sy: cy - ry * scale,
      depth: safeDepth,
      scale: scale / (focal / camDist),
    };
  };
}

const CUBE_CORNERS: readonly [number, number, number][] = [
  [-1, -1, -1],
  [1, -1, -1],
  [1, 1, -1],
  [-1, 1, -1],
  [-1, -1, 1],
  [1, -1, 1],
  [1, 1, 1],
  [-1, 1, 1],
];

const CUBE_EDGES: readonly [number, number][] = [
  [0, 1],
  [1, 2],
  [2, 3],
  [3, 0],
  [4, 5],
  [5, 6],
  [6, 7],
  [7, 4],
  [0, 4],
  [1, 5],
  [2, 6],
  [3, 7],
];

function drawWorld3DViewport(
  ctx: CanvasRenderingContext2D,
  vx: number,
  vy: number,
  vw: number,
  vh: number,
  trace: PolyaWalkTrace,
  tl: TimelineState,
): void {
  const world = trace.world3D;
  const cx = vx + vw / 2;
  const cy = vy + vh / 2 + 8;
  const halfPx = Math.min(vw, vh) * 0.415;
  const radius = world.cameraRadius[tl.simFrame];
  const energy = recentArrivalEnergy(world, tl.frame);
  const returnedFrac = world.returnedAtFrame[tl.simFrame] / trace.walkersPerWorld;

  // Continuous silky architectural rotation even after step 200,000 locks in
  const yaw = 0.56 + tl.timeSec * 0.27;
  const pitch = 0.39 + Math.sin(tl.timeSec * 0.45) * 0.04;
  const project = makeProjector3D(cx, cy, halfPx, yaw, pitch);

  // 1. Floor lattice plane (y = -1) for unmistakable 3D spatial grounding
  ctx.lineWidth = 1.1;
  ctx.strokeStyle = "rgba(255, 92, 124, 0.18)";
  ctx.beginPath();
  for (let i = -2; i <= 2; i++) {
    const u = i / 2;
    const a1 = project(u, -1, -1);
    const b1 = project(u, -1, 1);
    ctx.moveTo(a1.sx, a1.sy);
    ctx.lineTo(b1.sx, b1.sy);
    const a2 = project(-1, -1, u);
    const b2 = project(1, -1, u);
    ctx.moveTo(a2.sx, a2.sy);
    ctx.lineTo(b2.sx, b2.sy);
  }
  ctx.stroke();

  // 2. Depth-cued outer 3D lattice cube wireframe
  const projCorners = CUBE_CORNERS.map(([x, y, z]) => project(x, y, z));
  const sortedEdges = CUBE_EDGES.map(([i, j]) => ({
    a: projCorners[i],
    b: projCorners[j],
    avgDepth: (projCorners[i].depth + projCorners[j].depth) * 0.5,
  })).sort((e1, e2) => e2.avgDepth - e1.avgDepth);

  for (const edge of sortedEdges) {
    const nearFactor = clamp01((5.6 - edge.avgDepth) / 2.6);
    ctx.strokeStyle = `rgba(255, 118, 148, ${(0.16 + nearFactor * 0.30).toFixed(3)})`;
    ctx.lineWidth = 1.2 + nearFactor * 0.9;
    ctx.beginPath();
    ctx.moveTo(edge.a.sx, edge.a.sy);
    ctx.lineTo(edge.b.sx, edge.b.sy);
    ctx.stroke();
  }

  // 3. Central 3D X, Y, Z lattice axes passing through HOME (0,0,0)
  const axisPairs: readonly [[number, number, number], [number, number, number]][] = [
    [[-1, 0, 0], [1, 0, 0]],
    [[0, -1, 0], [0, 1, 0]],
    [[0, 0, -1], [0, 0, 1]],
  ];
  ctx.strokeStyle = "rgba(255, 140, 165, 0.26)";
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  for (const [pA, pB] of axisPairs) {
    const a = project(pA[0], pA[1], pA[2]);
    const b = project(pB[0], pB[1], pB[2]);
    ctx.moveTo(a.sx, a.sy);
    ctx.lineTo(b.sx, b.sy);
  }
  ctx.stroke();

  // Subtle tick marks along the 3 coordinate axes
  ctx.strokeStyle = "rgba(255, 160, 180, 0.22)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (const t of [-0.5, 0.5]) {
    const a = project(t, -0.05, 0);
    const b = project(t, 0.05, 0);
    ctx.moveTo(a.sx, a.sy);
    ctx.lineTo(b.sx, b.sy);
    const c = project(-0.05, t, 0);
    const d = project(0.05, t, 0);
    ctx.moveTo(c.sx, c.sy);
    ctx.lineTo(d.sx, d.sy);
    const e = project(0, -0.05, t);
    const f = project(0, 0.05, t);
    ctx.moveTo(e.sx, e.sy);
    ctx.lineTo(f.sx, f.sy);
  }
  ctx.stroke();

  // 4. 3D perspective equatorial arrival ripples around HOME (0,0,0)
  for (let d = 0; d < 18; d += 3) {
    const f = tl.frame - d;
    if (f <= 0) break;
    if (f > WALK_SIM_END_FRAME) continue;
    const arrived = world.arrivalsAtFrame[f];
    if (arrived <= 0) continue;
    const p = d / 18;
    const ringR = 0.09 + easeOutCubic(p) * 0.65;
    const alpha = (1 - p) * (1 - p) * Math.min(0.75, 0.24 + Math.log10(arrived + 1) * 0.22);
    ctx.strokeStyle = `rgba(${POLYA_PALETTE.coralRgb}, ${alpha.toFixed(3)})`;
    ctx.lineWidth = 2.2 * (1 - p * 0.5);
    ctx.beginPath();
    for (let k = 0; k <= 28; k++) {
      const ang = (k / 28) * Math.PI * 2;
      const pt = project(Math.cos(ang) * ringR, 0, Math.sin(ang) * ringR);
      if (k === 0) ctx.moveTo(pt.sx, pt.sy);
      else ctx.lineTo(pt.sx, pt.sy);
    }
    ctx.stroke();
  }

  // 5. Featured 3D walker trails (depth-cued orthogonal lattice ribbons)
  const invR = 1 / radius;
  const trailLen = 12;
  for (let w = 0; w < TRAIL_WALKERS; w++) {
    const cur = sampleWalker3D(world, w, tl);
    if (cur.returned) continue;

    ctx.beginPath();
    let started = false;
    if (tl.continuousStep < EXACT_STEPS) {
      const s0 = Math.floor(tl.continuousStep);
      const startS = Math.max(0, s0 - trailLen);
      const exBase = w * (EXACT_STEPS + 1) * 3;
      for (let s = startS; s <= s0; s++) {
        const pt = project(
          world.exactPositions[exBase + s * 3] * invR,
          world.exactPositions[exBase + s * 3 + 1] * invR,
          world.exactPositions[exBase + s * 3 + 2] * invR,
        );
        if (!started) {
          ctx.moveTo(pt.sx, pt.sy);
          started = true;
        } else {
          ctx.lineTo(pt.sx, pt.sy);
        }
      }
      const endPt = project(cur.x * invR, cur.y * invR, cur.z * invR);
      ctx.lineTo(endPt.sx, endPt.sy);
    } else {
      const startF = Math.max(0, tl.simFrame - trailLen);
      const frBase = w * (WALK_SIM_END_FRAME + 1) * 3;
      for (let f = startF; f <= tl.simFrame; f++) {
        const pt = project(
          world.framePositions[frBase + f * 3] * invR,
          world.framePositions[frBase + f * 3 + 1] * invR,
          world.framePositions[frBase + f * 3 + 2] * invR,
        );
        if (!started) {
          ctx.moveTo(pt.sx, pt.sy);
          started = true;
        } else {
          ctx.lineTo(pt.sx, pt.sy);
        }
      }
    }
    ctx.strokeStyle = "rgba(255, 92, 124, 0.30)";
    ctx.lineWidth = 1.9;
    ctx.stroke();
  }

  // 6. Depth-sorted (painter's algorithm) 3D walkers + HOME beacon
  interface RenderDot {
    readonly kind: "walker" | "home";
    readonly sx: number;
    readonly sy: number;
    readonly depth: number;
    readonly scale: number;
    readonly isHero: boolean;
    readonly returned: boolean;
  }

  const originProj = project(0, 0, 0);
  const items: RenderDot[] = [
    {
      kind: "home",
      sx: originProj.sx,
      sy: originProj.sy,
      depth: originProj.depth,
      scale: originProj.scale,
      isHero: false,
      returned: false,
    },
  ];

  for (let w = 0; w < trace.visualWalkers; w++) {
    const sample = sampleWalker3D(world, w, tl);
    if (sample.returned) {
      const h = homeHaloOffset(w);
      const rNorm = (h.r / halfPx) * 0.85;
      const elev = Math.sin(w * 1.7) * 0.06;
      const pt = project(Math.cos(h.angle) * rNorm, elev, Math.sin(h.angle) * rNorm);
      items.push({
        kind: "walker",
        sx: pt.sx,
        sy: pt.sy,
        depth: pt.depth,
        scale: pt.scale,
        isHero: false,
        returned: true,
      });
    } else {
      const pt = project(sample.x * invR, sample.y * invR, sample.z * invR);
      items.push({
        kind: "walker",
        sx: pt.sx,
        sy: pt.sy,
        depth: pt.depth,
        scale: pt.scale,
        isHero: w < TRAIL_WALKERS,
        returned: false,
      });
    }
  }

  items.sort((a, b) => b.depth - a.depth);

  for (const item of items) {
    if (item.kind === "home") {
      drawHomeBeacon(ctx, item.sx, item.sy, POLYA_PALETTE.coralRgb, energy, returnedFrac, tl.timeSec);
      continue;
    }

    const near = clamp01((5.7 - item.depth) / 2.7);
    if (item.returned) {
      ctx.fillStyle = `rgba(255, 130, 156, ${(0.28 + near * 0.25).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(item.sx, item.sy, 1.7 * item.scale, 0, Math.PI * 2);
      ctx.fill();
      continue;
    }

    const dotR = (item.isHero ? 3.8 : 2.8) * Math.max(0.65, Math.min(1.45, item.scale));
    if (item.isHero) {
      ctx.fillStyle = `rgba(255, 92, 124, ${(0.18 + near * 0.16).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(item.sx, item.sy, dotR * 2.1, 0, Math.PI * 2);
      ctx.fill();
    }

    // Atmospheric perspective color shift: vivid coral-rose in front, deeper magenta-rose in back
    const rCol = Math.round(185 + near * 70);
    const gCol = Math.round(58 + near * (item.isHero ? 140 : 62));
    const bCol = Math.round(98 + near * (item.isHero ? 115 : 42));
    const alpha = 0.48 + near * 0.52;
    ctx.fillStyle = `rgba(${rCol}, ${gCol}, ${bCol}, ${alpha.toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(item.sx, item.sy, dotR, 0, Math.PI * 2);
    ctx.fill();
  }
}

interface WorldCardSpec {
  readonly dim: 1 | 2 | 3;
  readonly tag: string;
  readonly name: string;
  readonly accent: string;
  readonly accentRgb: string;
  readonly world: WorldSimulation;
}

function drawWorldCards(ctx: CanvasRenderingContext2D, trace: PolyaWalkTrace, tl: TimelineState): void {
  const specs: readonly WorldCardSpec[] = [
    { dim: 1, tag: "1D", name: "LINE", accent: POLYA_PALETTE.lime, accentRgb: POLYA_PALETTE.limeRgb, world: trace.world1D },
    { dim: 2, tag: "2D", name: "GRID", accent: POLYA_PALETTE.cyan, accentRgb: POLYA_PALETTE.cyanRgb, world: trace.world2D },
    { dim: 3, tag: "3D", name: "LATTICE", accent: POLYA_PALETTE.coral, accentRgb: POLYA_PALETTE.coralRgb, world: trace.world3D },
  ];

  const { marginX, cardGap, cardWidth, cardsTop, cardsHeight, viewportOffsetY, viewportHeight } = POLYA_LAYOUT;

  for (let i = 0; i < specs.length; i++) {
    const spec = specs[i];
    const x = marginX + i * (cardWidth + cardGap);
    const y = cardsTop;
    const energy = recentArrivalEnergy(spec.world, tl.frame);
    const count = spec.world.returnedAtFrame[tl.simFrame];
    const frac = count / trace.walkersPerWorld;

    // Outer card shell
    ctx.save();
    roundedRectPath(ctx, x, y, cardWidth, cardsHeight, 22);
    ctx.fillStyle = POLYA_PALETTE.cardBg;
    ctx.fill();
    ctx.lineWidth = 1.8;
    ctx.strokeStyle =
      energy > 0.05
        ? `rgba(${spec.accentRgb}, ${(0.24 + energy * 0.42).toFixed(3)})`
        : `rgba(${spec.accentRgb}, 0.22)`;
    ctx.stroke();

    // Header: e.g. "1D LINE" / "2D GRID" / "3D LATTICE" (centered, >= 30px)
    ctx.textBaseline = "alphabetic";
    ctx.font = `900 36px ${FONT}`;
    const tagW = ctx.measureText(spec.tag).width;
    ctx.font = `700 30px ${FONT}`;
    const nameW = ctx.measureText(` ${spec.name}`).width;
    const headerStart = x + (cardWidth - (tagW + nameW)) / 2;

    ctx.textAlign = "left";
    ctx.font = `900 36px ${FONT}`;
    ctx.fillStyle = spec.accent;
    ctx.fillText(spec.tag, headerStart, y + 48);

    ctx.font = `700 30px ${FONT}`;
    ctx.fillStyle = POLYA_PALETTE.softInk;
    ctx.fillText(` ${spec.name}`, headerStart + tagW, y + 48);

    // Recessed viewport
    const vx = x + 12;
    const vy = y + viewportOffsetY;
    const vw = cardWidth - 24;
    const vh = viewportHeight;

    ctx.save();
    roundedRectPath(ctx, vx, vy, vw, vh, 16);
    ctx.fillStyle = POLYA_PALETTE.cardViewportBg;
    ctx.fill();
    ctx.clip();

    if (spec.dim === 1) {
      drawWorld1DViewport(ctx, vx, vy, vw, vh, trace, tl);
    } else if (spec.dim === 2) {
      drawWorld2DViewport(ctx, vx, vy, vw, vh, trace, tl);
    } else {
      drawWorld3DViewport(ctx, vx, vy, vw, vh, trace, tl);
    }
    ctx.restore();

    // Viewport subtle inner border
    roundedRectPath(ctx, vx, vy, vw, vh, 16);
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = "rgba(148, 163, 184, 0.14)";
    ctx.stroke();

    // Live Counter Footer: big percentage + exact count + fill bar
    const cx = x + cardWidth / 2;
    ctx.textAlign = "center";
    ctx.textBaseline = "alphabetic";

    ctx.font = `900 50px ${FONT}`;
    ctx.fillStyle = spec.accent;
    ctx.fillText(formatPct(count, trace.walkersPerWorld), cx, y + 570);

    ctx.font = `700 30px ${FONT}`;
    ctx.fillStyle = POLYA_PALETTE.softInk;
    ctx.fillText(`${formatInt(count)} / ${formatInt(trace.walkersPerWorld)}`, cx, y + 612);

    // Fill bar
    const barX = x + 22;
    const barY = y + 634;
    const barW = cardWidth - 44;
    const barH = 18;

    roundedRectPath(ctx, barX, barY, barW, barH, 999);
    ctx.fillStyle = "rgba(148, 163, 184, 0.16)";
    ctx.fill();

    if (frac > 0.001) {
      const fillW = Math.max(barH, barW * frac);
      ctx.save();
      ctx.shadowColor = `rgba(${spec.accentRgb}, 0.45)`;
      ctx.shadowBlur = 10;
      roundedRectPath(ctx, barX, barY, fillW, barH, 999);
      ctx.fillStyle = spec.accent;
      ctx.fill();
      ctx.restore();
    }

    // On 3D bar, fade in the exact 34.05% Polya wall tick once step >= 1,000
    if (spec.dim === 3 && tl.step >= 500) {
      const markerAlpha = clamp01((Math.log10(Math.max(500, tl.step)) - Math.log10(500)) / 1.0);
      const mx = barX + barW * POLYA_3D_PROBABILITY;
      ctx.strokeStyle = `rgba(255, 255, 255, ${(0.82 * markerAlpha).toFixed(3)})`;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(mx, barY - 5);
      ctx.lineTo(mx, barY + barH + 5);
      ctx.stroke();
    }

    ctx.restore();
  }
}

function drawConvergenceChart(ctx: CanvasRenderingContext2D, trace: PolyaWalkTrace, tl: TimelineState): void {
  const x = POLYA_LAYOUT.marginX;
  const y = POLYA_LAYOUT.chartTop;
  const w = POLYA_LAYOUT.contentWidth;
  const h = POLYA_LAYOUT.chartHeight;

  ctx.save();
  roundedRectPath(ctx, x, y, w, h, 22);
  ctx.fillStyle = POLYA_PALETTE.cardBg;
  ctx.fill();
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = POLYA_PALETTE.cardBorder;
  ctx.stroke();

  // Header
  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "left";
  ctx.font = `800 30px ${FONT}`;
  ctx.fillStyle = POLYA_PALETTE.ink;
  ctx.fillText("RETURNED HOME", x + 28, y + 42);

  ctx.textAlign = "right";
  ctx.font = `600 30px ${FONT}`;
  ctx.fillStyle = POLYA_PALETTE.muted;
  ctx.fillText("LOG STEPS", x + w - 28, y + 42);

  // Plot geometry (airy top gap below header, clean right rail for 1D/2D/3D tip labels)
  const plotLeft = x + 118;
  const plotRight = x + w - 88;
  const plotTop = y + 88;
  const plotBottom = y + h - 58;
  const plotW = plotRight - plotLeft;
  const plotH = plotBottom - plotTop;

  const logMax = Math.log10(MAX_STEPS);
  const stepToX = (s: number): number => {
    const clamped = Math.max(1, Math.min(MAX_STEPS, s));
    return plotLeft + (Math.log10(clamped) / logMax) * plotW;
  };
  const fracToY = (f: number): number => plotBottom - clamp01(f) * plotH;

  // Horizontal grid lines + 30px Y-axis ticks (0%, 50%, 100%)
  ctx.font = `600 30px ${FONT}`;
  ctx.textBaseline = "middle";
  ctx.textAlign = "right";
  for (const pct of [0, 50, 100]) {
    const gy = fracToY(pct / 100);
    ctx.strokeStyle = pct === 100 ? "rgba(200, 255, 61, 0.22)" : "rgba(148, 163, 184, 0.14)";
    ctx.lineWidth = pct === 100 ? 1.5 : 1.2;
    ctx.beginPath();
    ctx.moveTo(plotLeft, gy);
    ctx.lineTo(plotRight, gy);
    ctx.stroke();

    ctx.fillStyle = pct === 100 ? "rgba(200, 255, 61, 0.85)" : POLYA_PALETTE.muted;
    ctx.fillText(`${pct}%`, plotLeft - 14, gy + 1);
  }

  // Vertical log-decade guides + 30px X-axis ticks
  const xTicks: readonly [number, string][] = [
    [1, "1"],
    [10, "10"],
    [100, "100"],
    [1000, "1K"],
    [10000, "10K"],
    [100000, "100K"],
  ];
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  for (const [sv, label] of xTicks) {
    const gx = stepToX(sv);
    ctx.strokeStyle = "rgba(148, 163, 184, 0.10)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(gx, plotTop);
    ctx.lineTo(gx, plotBottom);
    ctx.stroke();

    ctx.font = `600 30px ${FONT}`;
    ctx.fillStyle = tl.step >= sv ? POLYA_PALETTE.softInk : "rgba(142, 160, 181, 0.48)";
    ctx.fillText(label, gx, y + h - 18);
  }

  // Polya 34.05% dashed reference line fades in smoothly as 3D stalls past step 400
  if (tl.step >= 400) {
    const refAlpha = clamp01((Math.log10(Math.max(400, tl.step)) - Math.log10(400)) / 1.1);
    const ry = fracToY(POLYA_3D_PROBABILITY);
    ctx.save();
    ctx.setLineDash([8, 7]);
    ctx.strokeStyle = `rgba(${POLYA_PALETTE.coralRgb}, ${(0.62 * refAlpha).toFixed(3)})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(plotLeft, ry);
    ctx.lineTo(plotRight, ry);
    ctx.stroke();
    ctx.setLineDash([]);

    // Clean inline reference callout sitting in the open space above the 3D flatline
    const refX = stepToX(6000);
    ctx.font = `700 30px ${FONT}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "alphabetic";
    ctx.lineWidth = 6;
    ctx.strokeStyle = `rgba(10, 17, 26, ${(0.88 * refAlpha).toFixed(3)})`;
    ctx.strokeText("≈ 34%", refX, ry - 12);
    ctx.fillStyle = `rgba(255, 138, 162, ${(0.95 * refAlpha).toFixed(3)})`;
    ctx.fillText("≈ 34%", refX, ry - 12);
    ctx.restore();
  }

  // Draw the three real live return-rate curves up to current step
  const curves: readonly {
    readonly tag: string;
    readonly world: WorldSimulation;
    readonly color: string;
    readonly rgb: string;
  }[] = [
    { tag: "3D", world: trace.world3D, color: POLYA_PALETTE.coral, rgb: POLYA_PALETTE.coralRgb },
    { tag: "2D", world: trace.world2D, color: POLYA_PALETTE.cyan, rgb: POLYA_PALETTE.cyanRgb },
    { tag: "1D", world: trace.world1D, color: POLYA_PALETTE.lime, rgb: POLYA_PALETTE.limeRgb },
  ];

  const tipLabels: { readonly tag: string; readonly color: string; readonly x: number; y: number }[] = [];

  if (tl.step >= 1) {
    const curStep = Math.max(1, tl.step);
    const curX = stepToX(curStep);

    for (const c of curves) {
      const endFrac = c.world.returnedAtFrame[tl.simFrame] / trace.walkersPerWorld;
      const endY = fracToY(endFrac);

      ctx.save();
      ctx.beginPath();
      let started = false;
      for (let i = 0; i < trace.chartSteps.length; i++) {
        const s = trace.chartSteps[i];
        if (s > curStep) break;
        const px = stepToX(s);
        const py = fracToY(c.world.chartReturned[i] / trace.walkersPerWorld);
        if (!started) {
          ctx.moveTo(px, py);
          started = true;
        } else {
          ctx.lineTo(px, py);
        }
      }
      if (!started) {
        ctx.moveTo(plotLeft, plotBottom);
      }
      ctx.lineTo(curX, endY);

      ctx.shadowColor = `rgba(${c.rgb}, 0.45)`;
      ctx.shadowBlur = 10;
      ctx.strokeStyle = c.color;
      ctx.lineWidth = 4.6;
      ctx.lineJoin = "round";
      ctx.lineCap = "round";
      ctx.stroke();
      ctx.restore();

      // Glowing endpoint dot
      ctx.fillStyle = c.color;
      ctx.beginPath();
      ctx.arc(curX, endY, 6.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(curX, endY, 2.5, 0, Math.PI * 2);
      ctx.fill();

      tipLabels.push({ tag: c.tag, color: c.color, x: curX, y: endY });
    }

    // De-conflict live endpoint tags vertically so 1D / 2D / 3D NEVER overlap!
    if (tl.step >= 2) {
      tipLabels.sort((a, b) => a.y - b.y);
      const minSep = 34;
      for (let i = 1; i < tipLabels.length; i++) {
        if (tipLabels[i].y - tipLabels[i - 1].y < minSep) {
          tipLabels[i].y = tipLabels[i - 1].y + minSep;
        }
      }
      // Keep inside plot vertical window
      for (let i = tipLabels.length - 1; i >= 0; i--) {
        if (tipLabels[i].y > plotBottom - 10) tipLabels[i].y = plotBottom - 10;
        if (i > 0 && tipLabels[i].y - tipLabels[i - 1].y < minSep) {
          tipLabels[i - 1].y = tipLabels[i].y - minSep;
        }
      }

      // Always place 1D / 2D / 3D cleanly to the right of the glowing endpoint dot (zero jump, zero overlap)
      ctx.font = `800 30px ${FONT}`;
      ctx.textBaseline = "middle";
      ctx.textAlign = "left";
      for (const lbl of tipLabels) {
        const lx = lbl.x + 14;
        ctx.lineWidth = 6;
        ctx.strokeStyle = "rgba(10, 17, 26, 0.88)";
        ctx.strokeText(lbl.tag, lx, lbl.y);
        ctx.fillStyle = lbl.color;
        ctx.fillText(lbl.tag, lx, lbl.y);
      }
    }
  }

  ctx.restore();
}

function drawPayoffBanner(ctx: CanvasRenderingContext2D, tl: TimelineState): void {
  const x = POLYA_LAYOUT.marginX;
  const y = POLYA_LAYOUT.bannerTop;
  const w = POLYA_LAYOUT.contentWidth;
  const h = POLYA_LAYOUT.bannerHeight;
  const cx = x + w / 2;

  ctx.save();

  if (tl.phase === "payoff") {
    const enter = easeOutCubic((tl.frame - WALK_PAYOFF_FRAME) / 14);
    const lift = (1 - enter) * 14;

    ctx.save();
    ctx.globalAlpha = enter;
    ctx.translate(0, lift);

    // Elevated glowing lime-rimmed punchline card
    ctx.shadowColor = "rgba(200, 255, 0, 0.22)";
    ctx.shadowBlur = 24;
    roundedRectPath(ctx, x, y, w, h, 24);
    ctx.fillStyle = "#08121c";
    ctx.fill();
    ctx.shadowBlur = 0;

    ctx.lineWidth = 2.6;
    ctx.strokeStyle = "rgba(200, 255, 61, 0.72)";
    ctx.stroke();

    // Line 1: "a drunk ant " + "always finds home."
    ctx.textBaseline = "alphabetic";
    ctx.font = `900 42px ${FONT}`;
    const l1a = "a drunk ant ";
    const l1b = "always finds home.";
    const w1a = ctx.measureText(l1a).width;
    const w1b = ctx.measureText(l1b).width;
    const x1 = cx - (w1a + w1b) / 2;

    ctx.textAlign = "left";
    ctx.fillStyle = "#ffffff";
    ctx.fillText(l1a, x1, y + 72);
    ctx.fillStyle = POLYA_PALETTE.lime;
    ctx.fillText(l1b, x1 + w1a, y + 72);

    // Line 2: "a drunk bird " + "might not."
    const l2a = "a drunk bird ";
    const l2b = "might not.";
    const w2a = ctx.measureText(l2a).width;
    const w2b = ctx.measureText(l2b).width;
    const x2 = cx - (w2a + w2b) / 2;

    ctx.fillStyle = "#ffffff";
    ctx.fillText(l2a, x2, y + 130);
    ctx.fillStyle = POLYA_PALETTE.coralSoft;
    ctx.fillText(l2b, x2 + w2a, y + 130);

    ctx.restore();
    ctx.restore();
    return;
  }

  // Story progression banners during simulation & Polya theorem lock-in
  let borderColor = "rgba(148, 163, 184, 0.22)";
  let line1 = "";
  let line1Color: string = POLYA_PALETTE.ink;
  let line2 = "";
  let line2Color: string = POLYA_PALETTE.muted;

  if (tl.phase === "intro" || tl.phase === "slow") {
    line1 = "every step picks a random direction";
    line1Color = POLYA_PALETTE.ink;
    line2 = "gold center = home · watch who returns";
    line2Color = POLYA_PALETTE.muted;
  } else if (tl.phase === "pickup") {
    borderColor = "rgba(56, 232, 255, 0.28)";
    line1 = "1D surges ahead · 2D follows";
    line1Color = POLYA_PALETTE.ink;
    line2 = "3D already falls behind in open space";
    line2Color = "#93c5fd";
  } else if (tl.phase === "race") {
    borderColor = "rgba(56, 232, 255, 0.34)";
    line1 = "1D passes 90% · 2D keeps climbing";
    line1Color = POLYA_PALETTE.ink;
    line2 = "3D slows down as walkers drift away";
    line2Color = "#93c5fd";
  } else if (tl.phase === "stall") {
    borderColor = "rgba(255, 92, 124, 0.44)";
    line1 = "3D hits a wall near a third";
    line1Color = POLYA_PALETTE.coralSoft;
    line2 = "1D nears 100% · 2D climbs every decade";
    line2Color = POLYA_PALETTE.softInk;
  } else if (tl.phase === "hyper") {
    borderColor = "rgba(255, 92, 124, 0.50)";
    line1 = "3D stalls near 34% — lost in space";
    line1Color = POLYA_PALETTE.coralSoft;
    line2 = "1D nears 100% · 2D still climbing";
    line2Color = POLYA_PALETTE.softInk;
  } else {
    // theorem phase (26.0..28.5s)
    borderColor = "rgba(200, 255, 61, 0.56)";
    line1 = "Pólya's theorem (1921)";
    line1Color = POLYA_PALETTE.lime;
    line2 = "1D & 2D return 100% · 3D only ~34%";
    line2Color = POLYA_PALETTE.ink;
  }

  roundedRectPath(ctx, x, y, w, h, 24);
  ctx.fillStyle = POLYA_PALETTE.cardBg;
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = borderColor;
  ctx.stroke();

  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  ctx.font = `800 38px ${FONT}`;
  ctx.fillStyle = line1Color;
  ctx.fillText(line1, cx, y + 72);

  ctx.font = `600 31px ${FONT}`;
  ctx.fillStyle = line2Color;
  ctx.fillText(line2, cx, y + 124);

  ctx.restore();
}

/** Pure 1080x1920 30 fps frame renderer for Polya's Random Walk. */
export function paintPolyaWalk(ctx: CanvasRenderingContext2D, trace: PolyaWalkTrace, frame: number): void {
  const tl = getTimelineState(frame);
  drawBackground(ctx, POLYA_LAYOUT.width, POLYA_LAYOUT.height);
  drawHookHeader(ctx, trace);
  drawTelemetryBar(ctx, tl);
  drawWorldCards(ctx, trace, tl);
  drawConvergenceChart(ctx, trace, tl);
  drawPayoffBanner(ctx, tl);
}
