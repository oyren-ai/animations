import { CR_COLORS, CR_FONT, clamp, clamp01, drawRoundedRect } from "../code-reels/chrome.ts";
import { VIDEO } from "../settings.ts";
import {
  COMPETITORS,
  PENDULUM_FPS,
  RACE_FRAMES,
  RACE_SECONDS,
  RAD_TO_DEG,
  TRAIL_HISTORY_POINTS,
  TRAIL_SAMPLES_PER_FRAME,
  type DoublePendulumTrace,
  type FlipEvent,
  type PendulumCompetitor,
} from "./sim.ts";

/**
 * High-contrast dark-studio 1080x1920 Canvas 2D renderer for DoublePendulumRace.
 *
 * Strictly obeys OyrenBrandLayer safe bands (y = 172..1705 clear of top wordmark and
 * bottom url/CTA pill) and phone-readable typography (every text >= 30 px).
 */

export const PENDULUM_LAYOUT = {
  width: VIDEO.width,
  height: VIDEO.height,
  centerX: VIDEO.width / 2,
  safeTop: 172,
  safeBottom: 1705,
  // Hook typography (y = 180..332)
  hookLine1Y: 202,
  hookLine2Y: 250,
  hookLine3Y: 306,
  // Arena frame (972 x 904, pivot centered at (540, 802), max reach radius 416 px)
  arenaX: 54,
  arenaY: 350,
  arenaW: 972,
  arenaH: 904,
  pivotX: 540,
  pivotY: 802,
  armPx: 208,
  // Dedicated contextual callout banner strip
  calloutX: 54,
  calloutY: 1270,
  calloutW: 972,
  calloutH: 84,
  // 3-card live scoreboard (y = 1372..1668, 37 px clear of footer band 1705)
  boardY: 1372,
  boardH: 296,
  cardW: 308,
  cardGap: 24,
  cardX: [54, 386, 718] as const,
} as const;

export const MIN_TEXT_PX = 30;

export const HOOK_TEXT = {
  line1: "3 pendulums.",
  line2Prefix: "they start ",
  line2Accent: "0.001 degrees",
  line2Suffix: " apart.",
  line3: "which flips first?",
  full: "3 pendulums. they start 0.001 degrees apart. which flips first?",
} as const;

export const SPLIT_REMINDER_TEXT = "they started 0.001 degrees apart";

function easeOutCubic(v: number): number {
  const u = clamp01(v);
  return 1 - (1 - u) ** 3;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const u = clamp01((x - edge0) / Math.max(1e-6, edge1 - edge0));
  return u * u * (3 - 2 * u);
}

/** Max adjacent angular difference in degrees across (Cyan-Gold) and (Gold-Pink). */
function computeAdjacentAngleGapDeg(trace: DoublePendulumTrace, f: number): number {
  const r0 = trace.runs[0];
  const r1 = trace.runs[1];
  const r2 = trace.runs[2];
  const g01 = Math.max(Math.abs(r1.theta1[f] - r0.theta1[f]), Math.abs(r1.theta2[f] - r0.theta2[f]));
  const g12 = Math.max(Math.abs(r2.theta1[f] - r1.theta1[f]), Math.abs(r2.theta2[f] - r1.theta2[f]));
  return Math.max(g01, g12) * RAD_TO_DEG;
}

function formatAngleGap(gapDeg: number): { label: string; isChaos: boolean } {
  if (gapDeg >= 180) return { label: "CHAOS", isChaos: true };
  if (gapDeg >= 10) return { label: `GAP ${Math.round(gapDeg)}°`, isChaos: true };
  if (gapDeg >= 0.1) return { label: `GAP ${gapDeg.toFixed(1)}°`, isChaos: false };
  return { label: `GAP ${gapDeg.toFixed(3)}°`, isChaos: false };
}

function paintBackdrop(
  ctx: CanvasRenderingContext2D,
  frame: number,
  leaderRgb: string,
  chaosMix: number,
): void {
  const { width: W, height: H, pivotX, pivotY } = PENDULUM_LAYOUT;

  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, "#060d17");
  bg.addColorStop(0.45, "#03070c");
  bg.addColorStop(1, "#020508");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Ambient central halo behind arena (softly shifts toward current leader during race)
  const breath = 0.5 + 0.5 * Math.sin(frame * 0.045);
  const halo = ctx.createRadialGradient(pivotX, pivotY, 40, pivotX, pivotY, 640);
  const tintAlpha = 0.055 + 0.045 * chaosMix + 0.015 * breath;
  halo.addColorStop(0, `rgba(${leaderRgb}, ${tintAlpha.toFixed(3)})`);
  halo.addColorStop(0.55, "rgba(18, 34, 52, 0.06)");
  halo.addColorStop(1, "rgba(2, 5, 8, 0)");
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, W, H);

  // Very faint vignette to anchor edges
  const vig = ctx.createRadialGradient(W / 2, H / 2, 420, W / 2, H / 2, 1180);
  vig.addColorStop(0, "rgba(0, 0, 0, 0)");
  vig.addColorStop(1, "rgba(0, 0, 0, 0.42)");
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, W, H);
}

function paintHookHeader(ctx: CanvasRenderingContext2D): void {
  const cx = PENDULUM_LAYOUT.centerX;
  ctx.save();
  ctx.textBaseline = "middle";

  // Line 1: "3 pendulums."
  ctx.textAlign = "center";
  ctx.font = `800 44px ${CR_FONT}`;
  ctx.fillStyle = CR_COLORS.ink;
  ctx.fillText(HOOK_TEXT.line1, cx, PENDULUM_LAYOUT.hookLine1Y);

  // Line 2: "they start 0.001 degrees apart." with crisp highlight on "0.001 degrees"
  ctx.font = `700 38px ${CR_FONT}`;
  const preW = ctx.measureText(HOOK_TEXT.line2Prefix).width;
  ctx.font = `800 38px ${CR_FONT}`;
  const accW = ctx.measureText(HOOK_TEXT.line2Accent).width;
  ctx.font = `700 38px ${CR_FONT}`;
  const sufW = ctx.measureText(HOOK_TEXT.line2Suffix).width;
  const startX = cx - (preW + accW + sufW) / 2;

  ctx.textAlign = "left";
  ctx.font = `700 38px ${CR_FONT}`;
  ctx.fillStyle = "#c7d6e6";
  ctx.fillText(HOOK_TEXT.line2Prefix, startX, PENDULUM_LAYOUT.hookLine2Y);

  ctx.font = `800 38px ${CR_FONT}`;
  ctx.fillStyle = "#ffffff";
  ctx.fillText(HOOK_TEXT.line2Accent, startX + preW, PENDULUM_LAYOUT.hookLine2Y);

  ctx.font = `700 38px ${CR_FONT}`;
  ctx.fillStyle = "#c7d6e6";
  ctx.fillText(HOOK_TEXT.line2Suffix, startX + preW + accW, PENDULUM_LAYOUT.hookLine2Y);

  // Line 3: "which flips first?" in luminous Oyren lime
  ctx.textAlign = "center";
  ctx.font = `900 48px ${CR_FONT}`;
  ctx.fillStyle = CR_COLORS.lime;
  ctx.fillText(HOOK_TEXT.line3, cx, PENDULUM_LAYOUT.hookLine3Y);

  ctx.restore();
}

function paintArenaContainer(
  ctx: CanvasRenderingContext2D,
  trace: DoublePendulumTrace,
  simFrame: number,
  isFinished: boolean,
  winner: PendulumCompetitor,
): void {
  const { arenaX, arenaY, arenaW, arenaH, pivotX, pivotY, armPx } = PENDULUM_LAYOUT;
  const maxR = armPx * 2;

  ctx.save();
  drawRoundedRect(ctx, arenaX, arenaY, arenaW, arenaH, 28);
  ctx.fillStyle = "rgba(5, 10, 17, 0.92)";
  ctx.fill();
  ctx.lineWidth = isFinished ? 2.5 : 1.75;
  ctx.strokeStyle = isFinished ? `rgba(${winner.rgb}, 0.52)` : "rgba(148, 163, 184, 0.2)";
  ctx.stroke();

  // Clip interior architectural guides cleanly
  ctx.save();
  drawRoundedRect(ctx, arenaX, arenaY, arenaW, arenaH, 28);
  ctx.clip();

  // Subtle concentric reach guides (L1 and L1+L2)
  ctx.strokeStyle = "rgba(148, 163, 184, 0.085)";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(pivotX, pivotY, armPx, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = "rgba(148, 163, 184, 0.11)";
  ctx.beginPath();
  ctx.arc(pivotX, pivotY, maxR, 0, Math.PI * 2);
  ctx.stroke();

  // Subtle horizontal & vertical axes through pivot
  ctx.strokeStyle = "rgba(148, 163, 184, 0.065)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(pivotX - maxR, pivotY);
  ctx.lineTo(pivotX + maxR, pivotY);
  ctx.moveTo(pivotX, pivotY);
  ctx.lineTo(pivotX, pivotY + maxR);
  ctx.stroke();

  // Subtle vertical dashed 12-o'clock crest reference above pivot ("over the top")
  ctx.save();
  ctx.setLineDash([6, 8]);
  ctx.strokeStyle = "rgba(200, 255, 0, 0.22)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(pivotX, pivotY - 18);
  ctx.lineTo(pivotX, pivotY - maxR);
  ctx.stroke();
  ctx.restore();

  // Crisp top-crest chevron marker at 12 o'clock (pure vector, no tiny sub-30px label)
  const apexY = pivotY - maxR - 14;
  ctx.fillStyle = "rgba(200, 255, 0, 0.55)";
  ctx.beginPath();
  ctx.moveTo(pivotX, apexY - 8);
  ctx.lineTo(pivotX - 10, apexY + 6);
  ctx.lineTo(pivotX + 10, apexY + 6);
  ctx.closePath();
  ctx.fill();

  // Top-left corner badge: live angular gap (geometrically outside reach circle!)
  const gapDeg = computeAdjacentAngleGapDeg(trace, simFrame);
  const gap = formatAngleGap(gapDeg);
  const pillH = 54;
  const pillY = arenaY + 20;

  ctx.font = `700 30px ${CR_FONT}`;
  const gapTextW = ctx.measureText(gap.label).width;
  const gapPillW = Math.max(176, gapTextW + 40);
  const gapPillX = arenaX + 20;

  drawRoundedRect(ctx, gapPillX, pillY, gapPillW, pillH, 16);
  ctx.fillStyle = gap.isChaos ? "rgba(251, 191, 36, 0.14)" : "rgba(15, 25, 38, 0.88)";
  ctx.fill();
  ctx.lineWidth = 1.8;
  ctx.strokeStyle = gap.isChaos ? "rgba(251, 191, 36, 0.55)" : "rgba(148, 163, 184, 0.28)";
  ctx.stroke();

  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = gap.isChaos ? "#fde68a" : "#cbd5e1";
  ctx.fillText(gap.label, gapPillX + gapPillW / 2, pillY + pillH / 2 + 1);

  // Top-right corner badge: live 40-second race clock (geometrically outside reach circle!)
  const elapsedSec = Math.min(RACE_SECONDS, simFrame / PENDULUM_FPS);
  const isFinalSprint = !isFinished && elapsedSec >= 35;
  const clockLabel = isFinished ? "40.0s · END" : `${elapsedSec.toFixed(1)}s / 40s`;
  ctx.font = `800 30px ${CR_FONT}`;
  const clockTextW = ctx.measureText(clockLabel).width;
  const clockPillW = Math.max(210, clockTextW + 38);
  const clockPillX = arenaX + arenaW - clockPillW - 20;

  drawRoundedRect(ctx, clockPillX, pillY, clockPillW, pillH, 16);
  ctx.fillStyle = isFinished
    ? `rgba(${winner.rgb}, 0.2)`
    : isFinalSprint
      ? "rgba(200, 255, 0, 0.16)"
      : "rgba(15, 25, 38, 0.88)";
  ctx.fill();
  ctx.lineWidth = 1.8;
  ctx.strokeStyle = isFinished
    ? `rgba(${winner.rgb}, 0.72)`
    : isFinalSprint
      ? "rgba(200, 255, 0, 0.65)"
      : "rgba(148, 163, 184, 0.28)";
  ctx.stroke();

  ctx.fillStyle = isFinished ? winner.coreColor : isFinalSprint ? CR_COLORS.lime : CR_COLORS.ink;
  ctx.fillText(clockLabel, clockPillX + clockPillW / 2, pillY + pillH / 2 + 1);

  ctx.restore();
  ctx.restore();
}

/**
 * Draw luminous, silky-smooth 240 Hz additive glowing trail for one pendulum.
 * Uses chunked tapered polylines under `lighter` blending for crisp neon bloom at high speed.
 */
function paintPendulumTrail(
  ctx: CanvasRenderingContext2D,
  trace: DoublePendulumTrace,
  compIdx: 0 | 1 | 2,
  simFrame: number,
  alphaScale: number,
): void {
  const run = trace.runs[compIdx];
  const comp = run.competitor;
  const endIdx = simFrame * TRAIL_SAMPLES_PER_FRAME;
  if (endIdx < 2) return;

  const startIdx = Math.max(0, endIdx - TRAIL_HISTORY_POINTS);
  const totalPts = endIdx - startIdx;
  if (totalPts < 2) return;

  const { pivotX, pivotY, armPx } = PENDULUM_LAYOUT;
  const tx = run.trailX2;
  const ty = run.trailY2;

  const segments = 28;
  const ptsPerSeg = Math.max(2, Math.ceil(totalPts / segments));

  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  ctx.lineJoin = "round";

  for (let s = 0; s < segments; s++) {
    const i0 = startIdx + s * ptsPerSeg;
    if (i0 >= endIdx) break;
    const i1 = Math.min(endIdx, i0 + ptsPerSeg);
    if (i1 <= i0) break;

    const u = ((i0 + i1) * 0.5 - startIdx) / Math.max(1, totalPts);
    const fade = u * u;
    if (fade * alphaScale < 0.008) continue;

    // Butt caps on interior chunks prevent additive double-brightening dots at seams!
    ctx.lineCap = i1 >= endIdx ? "round" : "butt";

    ctx.beginPath();
    ctx.moveTo(pivotX + tx[i0] * armPx, pivotY + ty[i0] * armPx);
    for (let i = i0 + 1; i <= i1; i++) {
      ctx.lineTo(pivotX + tx[i] * armPx, pivotY + ty[i] * armPx);
    }

    // Pass 1: Wide soft neon outer aura
    ctx.strokeStyle = `rgba(${comp.rgb}, ${(0.16 * fade * u * alphaScale).toFixed(3)})`;
    ctx.lineWidth = 3 + 18 * fade;
    ctx.stroke();

    // Pass 2: Saturated luminous core ribbon
    ctx.strokeStyle = `rgba(${comp.rgb}, ${(0.7 * fade * alphaScale).toFixed(3)})`;
    ctx.lineWidth = 1.6 + 6.8 * Math.pow(u, 1.5);
    ctx.stroke();

    // Pass 3: Bright incandescent center filament near the tip
    if (u > 0.36) {
      const hot = (u - 0.36) / 0.64;
      ctx.strokeStyle = comp.coreColor;
      ctx.globalAlpha = 0.74 * hot * hot * alphaScale;
      ctx.lineWidth = 0.9 + 2.5 * hot;
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
  }

  ctx.restore();
}

function paintPendulumBody(
  ctx: CanvasRenderingContext2D,
  trace: DoublePendulumTrace,
  compIdx: 0 | 1 | 2,
  simFrame: number,
  alphaScale: number,
  isSyncedCluster: boolean,
): void {
  const run = trace.runs[compIdx];
  const comp = run.competitor;
  const { pivotX, pivotY, armPx } = PENDULUM_LAYOUT;

  const ex = pivotX + run.x1[simFrame] * armPx;
  const ey = pivotY + run.y1[simFrame] * armPx;
  const bx = pivotX + run.x2[simFrame] * armPx;
  const by = pivotY + run.y2[simFrame] * armPx;

  ctx.save();
  ctx.lineCap = "round";

  // Soft glow behind rods
  ctx.strokeStyle = `rgba(${comp.rgb}, ${(0.28 * alphaScale).toFixed(3)})`;
  ctx.lineWidth = 9;
  ctx.beginPath();
  ctx.moveTo(pivotX, pivotY);
  ctx.lineTo(ex, ey);
  ctx.lineTo(bx, by);
  ctx.stroke();

  // Crisp inner metallic-neon rod core
  ctx.strokeStyle = `rgba(${comp.rgb}, ${(0.92 * alphaScale).toFixed(3)})`;
  ctx.lineWidth = 3.2;
  ctx.beginPath();
  ctx.moveTo(pivotX, pivotY);
  ctx.lineTo(ex, ey);
  ctx.lineTo(bx, by);
  ctx.stroke();

  // Elbow joint
  ctx.beginPath();
  ctx.arc(ex, ey, 6.8, 0, Math.PI * 2);
  ctx.fillStyle = "#08101a";
  ctx.fill();
  ctx.lineWidth = 2.6;
  ctx.strokeStyle = `rgba(${comp.rgb}, ${(0.95 * alphaScale).toFixed(3)})`;
  ctx.stroke();

  // Outer bob radiant halo (additive)
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  const haloR = isSyncedCluster ? 44 : 36;
  const bobGlow = ctx.createRadialGradient(bx, by, 4, bx, by, haloR);
  bobGlow.addColorStop(0, `rgba(${comp.rgb}, ${(0.78 * alphaScale).toFixed(3)})`);
  bobGlow.addColorStop(0.42, `rgba(${comp.rgb}, ${(0.28 * alphaScale).toFixed(3)})`);
  bobGlow.addColorStop(1, `rgba(${comp.rgb}, 0)`);
  ctx.fillStyle = bobGlow;
  ctx.beginPath();
  ctx.arc(bx, by, haloR, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Outer bob solid luminous orb with crisp dark contrast rim
  ctx.beginPath();
  ctx.arc(bx, by, 14.5, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(3, 7, 11, 0.85)";
  ctx.fill();

  ctx.beginPath();
  ctx.arc(bx, by, 12.2, 0, Math.PI * 2);
  ctx.fillStyle = comp.color;
  ctx.globalAlpha = 0.96 * alphaScale;
  ctx.fill();

  // Hot white-tinted specular core
  ctx.beginPath();
  ctx.arc(bx - 2.5, by - 2.5, 5.2, 0, Math.PI * 2);
  ctx.fillStyle = comp.coreColor;
  ctx.globalAlpha = 0.94 * alphaScale;
  ctx.fill();

  ctx.restore();
}

/** During unison (0..4.2s), show a sleek 3-color orbital halo ring around the stacked bobs so all 3 colors are visible from frame 0. */
function paintSyncedTriColorHalo(
  ctx: CanvasRenderingContext2D,
  trace: DoublePendulumTrace,
  simFrame: number,
  syncStrength: number,
): void {
  if (syncStrength <= 0.01) return;
  const run = trace.runs[1]; // middle pendulum (Gold) sits at exact center of the 0.001° triplet
  const { pivotX, pivotY, armPx } = PENDULUM_LAYOUT;
  const bx = pivotX + run.x2[simFrame] * armPx;
  const by = pivotY + run.y2[simFrame] * armPx;
  const ringR = 23;
  const step = (Math.PI * 2) / 3;
  const baseAngle = -Math.PI / 2 + simFrame * 0.02;

  ctx.save();
  ctx.globalAlpha = 0.92 * syncStrength;
  ctx.lineWidth = 4.2;
  ctx.lineCap = "round";
  for (let i = 0; i < 3; i++) {
    ctx.beginPath();
    ctx.arc(bx, by, ringR, baseAngle + i * step + 0.14, baseAngle + (i + 1) * step - 0.14);
    ctx.strokeStyle = COMPETITORS[i].color;
    ctx.stroke();
  }
  ctx.restore();
}

function paintPivotHub(ctx: CanvasRenderingContext2D): void {
  const { pivotX, pivotY } = PENDULUM_LAYOUT;
  ctx.save();
  ctx.beginPath();
  ctx.arc(pivotX, pivotY, 13, 0, Math.PI * 2);
  ctx.fillStyle = "#0a1320";
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = "rgba(226, 232, 240, 0.82)";
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(pivotX, pivotY, 4.5, 0, Math.PI * 2);
  ctx.fillStyle = "#f8fafc";
  ctx.fill();
  ctx.restore();
}

/** Paint expanding neon shockwaves and crisp "+1" callouts right at real flip crests. */
function paintFlipBursts(
  ctx: CanvasRenderingContext2D,
  trace: DoublePendulumTrace,
  simTime: number,
): void {
  const { pivotX, pivotY, armPx, arenaX, arenaY, arenaW, arenaH } = PENDULUM_LAYOUT;
  const burstDur = 0.72;

  ctx.save();
  for (const ev of trace.allFlips) {
    const dt = simTime - ev.crestTime;
    if (dt < 0 || dt > burstDur) continue;

    const p = dt / burstDur;
    const ease = easeOutCubic(p);
    const fade = 1 - p;
    const comp = COMPETITORS[ev.competitorIndex];
    const isFirst = ev === trace.firstFlip;

    const cx = pivotX + ev.crestX2 * armPx;
    const cy = pivotY + ev.crestY2 * armPx;

    // Expanding luminous ring
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    const radius = 16 + ease * (isFirst ? 116 : 74);
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(${comp.rgb}, ${(fade * fade * (isFirst ? 0.95 : 0.75)).toFixed(3)})`;
    ctx.lineWidth = isFirst ? 5.5 * fade + 1.5 : 4 * fade + 1;
    ctx.stroke();

    if (isFirst) {
      const outerR = 26 + ease * 156;
      ctx.beginPath();
      ctx.arc(cx, cy, outerR, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(200, 255, 0, ${(fade * fade * 0.72).toFixed(3)})`;
      ctx.lineWidth = 3 * fade + 1;
      ctx.stroke();
    }

    // Crisp 4-point crest sparkle in the first 0.32s
    if (dt < 0.34) {
      const sp = 1 - dt / 0.34;
      const arm = (isFirst ? 36 : 24) * sp;
      ctx.strokeStyle = comp.coreColor;
      ctx.globalAlpha = sp * 0.92;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(cx - arm, cy);
      ctx.lineTo(cx + arm, cy);
      ctx.moveTo(cx, cy - arm);
      ctx.lineTo(cx, cy + arm);
      ctx.stroke();
    }
    ctx.restore();

    // Floating "+1" tag clamped safely inside arena bounds
    const labelAlpha = clamp01(dt / 0.08) * (1 - smoothstep(0.4, burstDur, dt));
    const tx = clamp(cx, arenaX + 64, arenaX + arenaW - 64);
    const ty = clamp(cy - 22 - ease * 42, arenaY + 94, arenaY + arenaH - 44);
    ctx.save();
    ctx.globalAlpha = labelAlpha;
    ctx.font = `900 34px ${CR_FONT}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineWidth = 6;
    ctx.strokeStyle = "rgba(3, 7, 11, 0.92)";
    ctx.strokeText("+1", tx, ty);
    ctx.fillStyle = isFirst ? CR_COLORS.lime : comp.coreColor;
    ctx.fillText("+1", tx, ty);
    ctx.restore();
  }
  ctx.restore();
}

/** Paint in-arena highlight pill when the FIRST FLIP happens (7.33s..10.6s) and final Winner Card (>= 40.0s). */
function paintArenaOverlays(
  ctx: CanvasRenderingContext2D,
  trace: DoublePendulumTrace,
  frame: number,
  simTime: number,
  isFinished: boolean,
): void {
  const { centerX, arenaY, arenaH } = PENDULUM_LAYOUT;

  // 1) First-flip highlight spotlight banner at lower inside of arena (7.33s .. 10.6s)
  const first = trace.firstFlip;
  const firstElapsed = simTime - first.crestTime;
  if (!isFinished && firstElapsed >= 0 && firstElapsed <= 3.3) {
    const enter = easeOutCubic(firstElapsed / 0.12);
    const exit = 1 - smoothstep(2.8, 3.3, firstElapsed);
    const alpha = enter * exit;
    const comp = COMPETITORS[first.competitorIndex];

    const bw = 560;
    const bh = 68;
    const by = arenaY + arenaH - bh - 20;

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(centerX, by + bh / 2 + (1 - enter) * 12);
    drawRoundedRect(ctx, -bw / 2, -bh / 2, bw, bh, 20);
    ctx.fillStyle = "rgba(4, 9, 16, 0.97)";
    ctx.fill();
    ctx.lineWidth = 2.8;
    ctx.strokeStyle = comp.color;
    ctx.stroke();

    ctx.font = `900 34px ${CR_FONT}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#ffffff";
    ctx.fillText(`★ ${comp.name} FLIPS FIRST · ${first.crestTime.toFixed(1)}s`, 0, 1);
    ctx.restore();
  }

  // 2) Final Winner Payoff Card inside lower arena (40.0s .. 41.9s)
  if (isFinished) {
    const holdElapsed = (frame - RACE_FRAMES) / PENDULUM_FPS;
    const enter = easeOutCubic(holdElapsed / 0.32);
    const winner = COMPETITORS[trace.winnerIndex];
    const firstComp = COMPETITORS[trace.firstFlip.competitorIndex];
    const winFlips = trace.finalCounts[trace.winnerIndex];

    const bw = 780;
    const bh = 152;
    const cy = arenaY + arenaH - bh / 2 - 28;

    ctx.save();
    ctx.globalAlpha = enter;
    ctx.translate(centerX, cy + (1 - enter) * 18);
    ctx.scale(0.95 + 0.05 * enter, 0.95 + 0.05 * enter);

    drawRoundedRect(ctx, -bw / 2, -bh / 2, bw, bh, 26);
    ctx.fillStyle = "rgba(4, 9, 16, 0.94)";
    ctx.fill();
    ctx.lineWidth = 3.2;
    ctx.strokeStyle = winner.color;
    ctx.stroke();

    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = `900 48px ${CR_FONT}`;
    ctx.fillStyle = winner.color;
    ctx.fillText(`${winner.name} WINS · ${winFlips} FLIPS`, 0, -24);

    ctx.font = `700 32px ${CR_FONT}`;
    ctx.fillStyle = CR_COLORS.ink;
    const subline =
      firstComp.index !== winner.index
        ? `${firstComp.name} flipped first · ${winner.name} won the race`
        : `${winner.name} led from the first flip to 40s`;
    ctx.fillText(subline, 0, 32);
    ctx.restore();
  }
}

interface CalloutState {
  readonly text: string;
  readonly borderColor: string;
  readonly bgColor: string;
  readonly textColor: string;
  readonly fontSize: number;
}

function resolveCallout(
  trace: DoublePendulumTrace,
  simFrame: number,
  simTime: number,
  isFinished: boolean,
): CalloutState {
  // Finale: reinforce the thesis right below the winner card
  if (isFinished) {
    return {
      text: SPLIT_REMINDER_TEXT,
      borderColor: "rgba(200, 255, 0, 0.65)",
      bgColor: "rgba(12, 22, 16, 0.92)",
      textColor: CR_COLORS.ink,
      fontSize: 36,
    };
  }

  // Act 1: Moving together in eerie unison before the chaos split
  const splitCueTime = Math.max(0, trace.splitTime - 0.15);
  if (simTime < splitCueTime) {
    return {
      text: "moving together · 0.001° apart",
      borderColor: "rgba(148, 163, 184, 0.28)",
      bgColor: "rgba(9, 16, 26, 0.9)",
      textColor: "#cbd5e1",
      fontSize: 32,
    };
  }

  // Act 2: Dramatic split reminder — stays solid for > 6 seconds right through the split & first flips!
  if (simTime < trace.splitTime + 6.2) {
    return {
      text: SPLIT_REMINDER_TEXT,
      borderColor: "rgba(200, 255, 0, 0.72)",
      bgColor: "rgba(14, 24, 16, 0.94)",
      textColor: "#ffffff",
      fontSize: 36,
    };
  }

  // Act 4: Final 5-second sprint live gap readout!
  if (simTime >= 35.0) {
    const counts = [
      trace.runs[0].frameFlipCount[simFrame],
      trace.runs[1].frameFlipCount[simFrame],
      trace.runs[2].frameFlipCount[simFrame],
    ];
    const order = ([0, 1, 2] as const).slice().sort((a, b) => counts[b] - counts[a]);
    const leadComp = COMPETITORS[order[0]];
    const leadScore = counts[order[0]];
    const secondScore = counts[order[1]];
    const text =
      leadScore === secondScore
        ? `FINAL 5s · TIED AT ${leadScore}!`
        : `FINAL 5s · ${leadComp.name} LEADS ${leadScore}–${secondScore}`;
    return {
      text,
      borderColor: `rgba(${leadComp.rgb}, 0.75)`,
      bgColor: `rgba(${leadComp.rgb}, 0.14)`,
      textColor: "#ffffff",
      fontSize: 34,
    };
  }

  // Act 3: Real simulation milestones (solo lead changes & 3-way ties)
  for (let i = trace.milestones.length - 1; i >= 0; i--) {
    const m = trace.milestones[i];
    const dt = simTime - m.time;
    if (dt >= 0 && dt <= 2.6) {
      if (m.kind === "three-way-tie") {
        return {
          text: `3-way tie at ${m.scores[0]} flips!`,
          borderColor: "rgba(200, 255, 0, 0.62)",
          bgColor: "rgba(14, 24, 16, 0.92)",
          textColor: CR_COLORS.lime,
          fontSize: 34,
        };
      }
      if (m.leaderIndex !== null) {
        const comp = COMPETITORS[m.leaderIndex];
        return {
          text: `${comp.name} takes the lead · ${m.scores[m.leaderIndex]} flips`,
          borderColor: `rgba(${comp.rgb}, 0.72)`,
          bgColor: `rgba(${comp.rgb}, 0.14)`,
          textColor: comp.coreColor,
          fontSize: 34,
        };
      }
    }
  }

  // Quiet stretch between milestones: keep competition rule crisp
  return {
    text: "most flips over the top at 40s wins",
    borderColor: "rgba(148, 163, 184, 0.28)",
    bgColor: "rgba(9, 16, 26, 0.9)",
    textColor: "#cbd5e1",
    fontSize: 32,
  };
}

function paintCalloutStrip(
  ctx: CanvasRenderingContext2D,
  trace: DoublePendulumTrace,
  simFrame: number,
  simTime: number,
  isFinished: boolean,
): void {
  const { calloutX, calloutY, calloutW, calloutH, centerX } = PENDULUM_LAYOUT;
  const callout = resolveCallout(trace, simFrame, simTime, isFinished);

  ctx.save();
  drawRoundedRect(ctx, calloutX, calloutY, calloutW, calloutH, 22);
  ctx.fillStyle = callout.bgColor;
  ctx.fill();
  ctx.lineWidth = 2.2;
  ctx.strokeStyle = callout.borderColor;
  ctx.stroke();

  ctx.font = `800 ${callout.fontSize}px ${CR_FONT}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = callout.textColor;
  ctx.fillText(callout.text, centerX, calloutY + calloutH / 2 + 1);
  ctx.restore();
}

function paintScoreboard(
  ctx: CanvasRenderingContext2D,
  trace: DoublePendulumTrace,
  simFrame: number,
  simTime: number,
  isFinished: boolean,
): void {
  const { boardY, boardH, cardW, cardX } = PENDULUM_LAYOUT;
  const counts = [
    trace.runs[0].frameFlipCount[simFrame],
    trace.runs[1].frameFlipCount[simFrame],
    trace.runs[2].frameFlipCount[simFrame],
  ];
  const maxCount = Math.max(counts[0], counts[1], counts[2]);
  const leadersCount = counts.filter((c) => c === maxCount).length;
  const firstFlippedYet = simTime >= trace.firstFlip.crestTime;

  for (let i = 0; i < 3; i++) {
    const idx = i as 0 | 1 | 2;
    const comp = COMPETITORS[idx];
    const run = trace.runs[idx];
    const count = counts[idx];
    const x = cardX[idx];
    const y = boardY;

    // Pulse animation right after this pendulum scores a flip
    let flipPulse = 0;
    for (let k = run.flips.length - 1; k >= 0; k--) {
      const dt = simTime - run.flips[k].crestTime;
      if (dt >= 0 && dt < 0.48) {
        flipPulse = Math.max(flipPulse, 1 - dt / 0.48);
        break;
      }
      if (dt > 0.48) break;
    }

    const isLeader = maxCount > 0 && count === maxCount && leadersCount === 1;
    const isTiedTop = maxCount > 0 && count === maxCount && leadersCount > 1;
    const isFirstWinner = firstFlippedYet && trace.firstFlip.competitorIndex === idx;
    const isOverallWinner = isFinished && trace.winnerIndex === idx;
    const finalRank = trace.ranking.indexOf(idx) + 1;

    ctx.save();

    // Card background
    drawRoundedRect(ctx, x, y, cardW, boardH, 24);
    const tintAlpha = isOverallWinner
      ? 0.22
      : flipPulse > 0
        ? 0.08 + 0.18 * flipPulse
        : isLeader
          ? 0.1
          : 0.0;
    ctx.fillStyle = tintAlpha > 0 ? `rgba(${comp.rgb}, ${tintAlpha.toFixed(3)})` : "rgba(8, 15, 24, 0.92)";
    ctx.fill();

    // Solid dark base layer underneath tint so text contrast stays razor-sharp
    if (tintAlpha > 0) {
      ctx.save();
      drawRoundedRect(ctx, x, y, cardW, boardH, 24);
      ctx.fillStyle = "rgba(6, 12, 20, 0.72)";
      ctx.fill();
      ctx.fillStyle = `rgba(${comp.rgb}, ${tintAlpha.toFixed(3)})`;
      ctx.fill();
      ctx.restore();
    }

    ctx.lineWidth = isOverallWinner ? 3.5 : isLeader || flipPulse > 0.2 ? 2.6 : 1.75;
    ctx.strokeStyle = isOverallWinner
      ? comp.color
      : isLeader || flipPulse > 0.2
        ? `rgba(${comp.rgb}, ${(0.62 + 0.38 * flipPulse).toFixed(2)})`
        : "rgba(148, 163, 184, 0.24)";
    ctx.stroke();

    // Top luminous accent bar (clipped cleanly to top card radius)
    ctx.save();
    drawRoundedRect(ctx, x, y, cardW, boardH, 24);
    ctx.clip();
    ctx.fillStyle = comp.color;
    ctx.globalAlpha = isOverallWinner || isLeader || flipPulse > 0 ? 1 : 0.72;
    ctx.fillRect(x, y, cardW, 7);
    ctx.restore();

    const cx = x + cardW / 2;

    // Row 1: Colored indicator dot + Name ("CYAN" / "GOLD" / "PINK")
    ctx.font = `800 34px ${CR_FONT}`;
    ctx.textBaseline = "middle";
    const nameW = ctx.measureText(comp.name).width;
    const dotR = 9;
    const row1Y = y + 44;
    const row1StartX = cx - (dotR * 2 + 12 + nameW) / 2;

    ctx.beginPath();
    ctx.arc(row1StartX + dotR, row1Y, dotR, 0, Math.PI * 2);
    ctx.fillStyle = comp.color;
    ctx.fill();

    ctx.textAlign = "left";
    ctx.fillStyle = comp.color;
    ctx.fillText(comp.name, row1StartX + dotR * 2 + 12, row1Y + 1);

    // Row 2: Exact starting angle ("134.999°" / "135.000°" / "135.001°") — 30 px
    ctx.textAlign = "center";
    ctx.font = `600 30px ${CR_FONT}`;
    ctx.fillStyle = "#94a3b8";
    ctx.fillText(comp.startAngleLabel, cx, y + 88);

    // Row 3: Huge live flip counter with snappy pulse on flip
    const countY = y + 162;
    const scale = 1 + 0.16 * flipPulse;
    ctx.save();
    ctx.translate(cx, countY);
    ctx.scale(scale, scale);
    ctx.font = `900 76px ${CR_FONT}`;
    ctx.fillStyle = flipPulse > 0.15 || isOverallWinner ? comp.coreColor : "#ffffff";
    ctx.fillText(String(count), 0, 0);
    ctx.restore();

    // Unit caption ("FLIP" vs "FLIPS") — 30 px
    ctx.font = `700 30px ${CR_FONT}`;
    ctx.fillStyle = "#9eb2c4";
    ctx.fillText(count === 1 ? "FLIP" : "FLIPS", cx, y + 216);

    // Row 4: Persistent status pill (WINNER / 1ST FLIP / LEADING / TIED) — 30 px
    const badgeY = y + 260;
    let badgeText = "";
    let badgeFill = "rgba(15, 25, 38, 0.72)";
    let badgeStroke = "rgba(148, 163, 184, 0.25)";
    let badgeColor = "#94a3b8";

    if (isFinished) {
      const rankLabel = finalRank === 2 ? "2ND" : "3RD";
      const isTiedForSecond =
        finalRank > 1 && trace.finalCounts[trace.ranking[1]] === trace.finalCounts[trace.ranking[2]];
      if (isOverallWinner) {
        badgeText = "WINNER";
        badgeFill = comp.color;
        badgeStroke = comp.color;
        badgeColor = "#03070b";
      } else if (isFirstWinner) {
        badgeText = isTiedForSecond ? "★ 1ST FLIP" : `${rankLabel} · ★ 1ST`;
        badgeFill = `rgba(${comp.rgb}, 0.22)`;
        badgeStroke = comp.color;
        badgeColor = comp.coreColor;
      } else {
        badgeText = isTiedForSecond ? "TIED 2ND" : `${rankLabel} PLACE`;
        badgeFill = "rgba(15, 25, 38, 0.85)";
        badgeStroke = "rgba(148, 163, 184, 0.35)";
        badgeColor = "#cbd5e1";
      }
    } else if (isFirstWinner && isLeader) {
      badgeText = "★ 1ST · LEAD";
      badgeFill = `rgba(${comp.rgb}, 0.28)`;
      badgeStroke = comp.color;
      badgeColor = comp.coreColor;
    } else if (isFirstWinner) {
      badgeText = "★ 1ST FLIP";
      badgeFill = `rgba(${comp.rgb}, 0.22)`;
      badgeStroke = comp.color;
      badgeColor = comp.coreColor;
    } else if (isLeader) {
      badgeText = "LEADING";
      badgeFill = `rgba(${comp.rgb}, 0.22)`;
      badgeStroke = comp.color;
      badgeColor = comp.coreColor;
    } else if (isTiedTop) {
      badgeText = "TIED";
      badgeFill = "rgba(200, 255, 0, 0.14)";
      badgeStroke = "rgba(200, 255, 0, 0.48)";
      badgeColor = CR_COLORS.lime;
    }

    if (badgeText) {
      const pillW = cardW - 32;
      const pillH = 44;
      drawRoundedRect(ctx, cx - pillW / 2, badgeY - pillH / 2, pillW, pillH, 13);
      ctx.fillStyle = badgeFill;
      ctx.fill();
      ctx.lineWidth = 1.8;
      ctx.strokeStyle = badgeStroke;
      ctx.stroke();

      ctx.font = `800 30px ${CR_FONT}`;
      ctx.fillStyle = badgeColor;
      ctx.fillText(badgeText, cx, badgeY + 1);
    }

    ctx.restore();
  }
}

/** Paint a single 1080x1920 frame of DoublePendulumRace from the precomputed RK4 trace. */
export function paintDoublePendulumRace(
  ctx: CanvasRenderingContext2D,
  trace: DoublePendulumTrace,
  frame: number,
): void {
  const clampedFrame = Math.max(0, Math.min(frame, trace.sceneFrames - 1));
  const isFinished = clampedFrame >= RACE_FRAMES;
  const simFrame = Math.min(clampedFrame, RACE_FRAMES);
  const simTime = simFrame / PENDULUM_FPS;
  const winner = COMPETITORS[trace.winnerIndex];

  // Determine current leader color for subtle ambient atmosphere tint
  const counts = [
    trace.runs[0].frameFlipCount[simFrame],
    trace.runs[1].frameFlipCount[simFrame],
    trace.runs[2].frameFlipCount[simFrame],
  ];
  const maxCount = Math.max(counts[0], counts[1], counts[2]);
  let leaderIdx: 0 | 1 | 2 = trace.winnerIndex;
  if (!isFinished) {
    if (maxCount === 0) {
      leaderIdx = 0; // cool cyan studio glow during unison
    } else {
      const idx = counts.indexOf(maxCount) as 0 | 1 | 2;
      leaderIdx = idx;
    }
  }
  const chaosMix = smoothstep(trace.splitTime - 0.5, trace.splitTime + 1.8, simTime);
  const isSyncedCluster = trace.frameMaxTipSpreadM[simFrame] < 0.04;

  paintBackdrop(ctx, clampedFrame, COMPETITORS[leaderIdx].rgb, chaosMix);
  paintHookHeader(ctx);
  paintArenaContainer(ctx, trace, simFrame, isFinished, winner);

  // Draw order: non-leaders first, current leader/winner on top for crisp visual hierarchy
  const drawOrder: (0 | 1 | 2)[] = [0, 1, 2].filter((k) => k !== leaderIdx) as (0 | 1 | 2)[];
  drawOrder.push(leaderIdx);

  // 1) Glowing additive trails (dim non-winners subtly after finish so winner pops)
  for (const idx of drawOrder) {
    const trailAlpha = isFinished ? (idx === trace.winnerIndex ? 1.08 : 0.36) : 1.0;
    paintPendulumTrail(ctx, trace, idx, simFrame, trailAlpha);
  }

  // 2) Pendulum arms & glowing bobs
  for (const idx of drawOrder) {
    const bodyAlpha = isFinished ? (idx === trace.winnerIndex ? 1.0 : 0.42) : 1.0;
    paintPendulumBody(ctx, trace, idx, simFrame, bodyAlpha, isSyncedCluster);
  }
  const syncStrength = 1 - smoothstep(0.015, 0.08, trace.frameMaxTipSpreadM[simFrame]);
  paintSyncedTriColorHalo(ctx, trace, simFrame, syncStrength);

  // 3) Central pivot hub on top of arm origins
  paintPivotHub(ctx);

  // 4) Real flip crest shockwave bursts & floating "+1" tags
  if (!isFinished) {
    paintFlipBursts(ctx, trace, simTime);
  }

  // 5) First-flip arena spotlight & final winner payoff card
  paintArenaOverlays(ctx, trace, clampedFrame, simTime, isFinished);

  // 6) Contextual callout strip ("they started 0.001 degrees apart", lead changes, final sprint)
  paintCalloutStrip(ctx, trace, simFrame, simTime, isFinished);

  // 7) Live 3-column scoreboard
  paintScoreboard(ctx, trace, simFrame, simTime, isFinished);
}
