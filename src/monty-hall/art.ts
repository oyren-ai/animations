import { CR_COLORS, CR_FONT, clamp01, drawRoundedRect } from "../code-reels/chrome.ts";

export const MH_COLORS = {
  switch: CR_COLORS.lime, // #c8ff00
  stay: CR_COLORS.coral, // #fb7185
  pick: CR_COLORS.cyan, // #38bdf8
  carGold: "#fbbf24",
  carAmber: "#f59e0b",
  carDeep: "#d97706",
  carHighlight: "#fef08a",
  goatLight: "#f1f5f9",
  goatMid: "#cbd5e1",
  goatHorn: "#94a3b8",
  goatRidge: "#64748b",
  goatEarPink: "#f5b0be",
  goatInk: "#0f172a",
  doorFrame: "#0d1a27",
  doorRecess: "#050a11",
  doorTop: "#1c334a",
  doorBottom: "#102030",
  doorPanel: "#0c1926",
  doorPanelEdge: "rgba(148, 197, 238, 0.18)",
  doorEdgeThickness: "#2b4966",
} as const;

export type DoorHighlight = "none" | "pick" | "host" | "stay" | "switch" | "win-switch" | "win-stay";

function drawSparkle(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string): void {
  if (r <= 0.5) return;
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = color;
  ctx.beginPath();
  const inner = r * 0.28;
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    const rad = i % 2 === 0 ? r : inner;
    const px = Math.cos(a) * rad;
    const py = Math.sin(a) * rad;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/**
 * Friendly flat-illustrated front-facing golden sports car drawn purely in Canvas 2D.
 * Scales cleanly to any bounding square centered at (cx, cy).
 */
export function drawCar(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
  sparklePhase = 0,
): void {
  const s = size * 0.5;
  ctx.save();
  ctx.translate(cx, cy);

  // Warm golden aura behind the car
  const glow = ctx.createRadialGradient(0, 0, s * 0.1, 0, 0, s * 1.15);
  glow.addColorStop(0, "rgba(251, 191, 36, 0.34)");
  glow.addColorStop(0.6, "rgba(251, 191, 36, 0.10)");
  glow.addColorStop(1, "rgba(251, 191, 36, 0)");
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(0, 0, s * 1.15, 0, Math.PI * 2);
  ctx.fill();

  // Floor contact shadow
  ctx.fillStyle = "rgba(2, 6, 12, 0.65)";
  ctx.beginPath();
  ctx.ellipse(0, s * 0.58, s * 0.84, s * 0.14, 0, 0, Math.PI * 2);
  ctx.fill();

  // Tires (left & right)
  for (const dir of [-1, 1]) {
    const tx = dir * s * 0.56 - s * 0.15;
    drawRoundedRect(ctx, tx, s * 0.28, s * 0.3, s * 0.3, s * 0.08);
    ctx.fillStyle = "#0b121c";
    ctx.fill();
    ctx.fillStyle = "#263445";
    ctx.fillRect(tx + s * 0.09, s * 0.34, s * 0.04, s * 0.18);
    ctx.fillRect(tx + s * 0.17, s * 0.34, s * 0.04, s * 0.18);
  }

  // Side mirrors
  for (const dir of [-1, 1]) {
    ctx.fillStyle = MH_COLORS.carDeep;
    ctx.fillRect(dir * s * 0.62 - (dir < 0 ? s * 0.12 : 0), -s * 0.1, s * 0.12, s * 0.07);
    drawRoundedRect(ctx, dir * s * 0.78 - s * 0.11, -s * 0.16, s * 0.22, s * 0.13, s * 0.06);
    ctx.fillStyle = MH_COLORS.carAmber;
    ctx.fill();
  }

  // Roof / Cabin silhouette
  ctx.beginPath();
  ctx.moveTo(-s * 0.66, -s * 0.02);
  ctx.quadraticCurveTo(-s * 0.56, -s * 0.5, -s * 0.36, -s * 0.52);
  ctx.lineTo(s * 0.36, -s * 0.52);
  ctx.quadraticCurveTo(s * 0.56, -s * 0.5, s * 0.66, -s * 0.02);
  ctx.closePath();
  const roofGrad = ctx.createLinearGradient(0, -s * 0.54, 0, -s * 0.02);
  roofGrad.addColorStop(0, MH_COLORS.carHighlight);
  roofGrad.addColorStop(0.28, MH_COLORS.carGold);
  roofGrad.addColorStop(1, MH_COLORS.carAmber);
  ctx.fillStyle = roofGrad;
  ctx.fill();

  // Windshield glass
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(-s * 0.54, -s * 0.07);
  ctx.quadraticCurveTo(-s * 0.45, -s * 0.42, -s * 0.3, -s * 0.43);
  ctx.lineTo(s * 0.3, -s * 0.43);
  ctx.quadraticCurveTo(s * 0.45, -s * 0.42, s * 0.54, -s * 0.07);
  ctx.closePath();
  const glassGrad = ctx.createLinearGradient(0, -s * 0.44, 0, -s * 0.06);
  glassGrad.addColorStop(0, "#14304a");
  glassGrad.addColorStop(1, "#091726");
  ctx.fillStyle = glassGrad;
  ctx.fill();
  ctx.clip();

  // Diagonal reflection streaks on windshield
  ctx.fillStyle = "rgba(255, 255, 255, 0.20)";
  ctx.beginPath();
  ctx.moveTo(-s * 0.32, -s * 0.48);
  ctx.lineTo(-s * 0.14, -s * 0.48);
  ctx.lineTo(-s * 0.38, -s * 0.02);
  ctx.lineTo(-s * 0.56, -s * 0.02);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = "rgba(255, 255, 255, 0.12)";
  ctx.beginPath();
  ctx.moveTo(-s * 0.04, -s * 0.48);
  ctx.lineTo(s * 0.04, -s * 0.48);
  ctx.lineTo(-s * 0.2, -s * 0.02);
  ctx.lineTo(-s * 0.28, -s * 0.02);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Main front body & fenders
  ctx.beginPath();
  ctx.moveTo(-s * 0.84, s * 0.36);
  ctx.lineTo(-s * 0.84, s * 0.08);
  ctx.quadraticCurveTo(-s * 0.82, -s * 0.08, -s * 0.62, -s * 0.08);
  ctx.lineTo(s * 0.62, -s * 0.08);
  ctx.quadraticCurveTo(s * 0.82, -s * 0.08, s * 0.84, s * 0.08);
  ctx.lineTo(s * 0.84, s * 0.36);
  ctx.quadraticCurveTo(s * 0.84, s * 0.45, s * 0.72, s * 0.45);
  ctx.lineTo(-s * 0.72, s * 0.45);
  ctx.quadraticCurveTo(-s * 0.84, s * 0.45, -s * 0.84, s * 0.36);
  ctx.closePath();
  const bodyGrad = ctx.createLinearGradient(0, -s * 0.08, 0, s * 0.45);
  bodyGrad.addColorStop(0, MH_COLORS.carHighlight);
  bodyGrad.addColorStop(0.22, MH_COLORS.carGold);
  bodyGrad.addColorStop(0.75, MH_COLORS.carAmber);
  bodyGrad.addColorStop(1, MH_COLORS.carDeep);
  ctx.fillStyle = bodyGrad;
  ctx.fill();

  // Hood sculpted lines
  ctx.strokeStyle = "rgba(180, 83, 9, 0.45)";
  ctx.lineWidth = Math.max(1.5, s * 0.025);
  ctx.beginPath();
  ctx.moveTo(-s * 0.46, -s * 0.06);
  ctx.lineTo(-s * 0.32, s * 0.1);
  ctx.moveTo(s * 0.46, -s * 0.06);
  ctx.lineTo(s * 0.32, s * 0.1);
  ctx.stroke();

  // Lower bumper lip
  drawRoundedRect(ctx, -s * 0.8, s * 0.33, s * 1.6, s * 0.11, s * 0.055);
  ctx.fillStyle = MH_COLORS.carDeep;
  ctx.fill();
  drawRoundedRect(ctx, -s * 0.46, s * 0.36, s * 0.92, s * 0.05, s * 0.025);
  ctx.fillStyle = "rgba(254, 243, 199, 0.38)";
  ctx.fill();

  // Front grille
  drawRoundedRect(ctx, -s * 0.3, s * 0.11, s * 0.6, s * 0.19, s * 0.07);
  ctx.fillStyle = "#0f172a";
  ctx.fill();
  ctx.fillStyle = "rgba(248, 250, 252, 0.35)";
  ctx.fillRect(-s * 0.24, s * 0.16, s * 0.48, s * 0.022);
  ctx.fillRect(-s * 0.24, s * 0.22, s * 0.48, s * 0.022);

  // Center emblem
  ctx.fillStyle = MH_COLORS.carHighlight;
  ctx.beginPath();
  ctx.arc(0, s * 0.04, s * 0.048, 0, Math.PI * 2);
  ctx.fill();

  // Headlights (sporty rounded pods with glow)
  for (const dir of [-1, 1]) {
    const hx = dir * s * 0.57;
    const hy = s * 0.17;
    const hGlow = ctx.createRadialGradient(hx, hy, 0, hx, hy, s * 0.24);
    hGlow.addColorStop(0, "rgba(254, 249, 195, 0.72)");
    hGlow.addColorStop(1, "rgba(254, 249, 195, 0)");
    ctx.fillStyle = hGlow;
    ctx.beginPath();
    ctx.arc(hx, hy, s * 0.24, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.translate(hx, hy);
    ctx.rotate(dir * -0.14);
    drawRoundedRect(ctx, -s * 0.15, -s * 0.08, s * 0.3, s * 0.16, s * 0.07);
    ctx.fillStyle = "#fef9c3";
    ctx.fill();
    drawRoundedRect(ctx, -s * 0.09, -s * 0.045, s * 0.18, s * 0.09, s * 0.04);
    ctx.fillStyle = "#ffffff";
    ctx.fill();
    ctx.restore();
  }

  // Twinkling 4-point prize sparkles
  if (sparklePhase >= 0) {
    const p1 = 0.72 + 0.28 * Math.sin(sparklePhase);
    const p2 = 0.72 + 0.28 * Math.sin(sparklePhase + 2.1);
    drawSparkle(ctx, -s * 0.72, -s * 0.46, s * 0.14 * p1, MH_COLORS.carHighlight);
    drawSparkle(ctx, s * 0.74, -s * 0.36, s * 0.12 * p2, "#ffffff");
    drawSparkle(ctx, s * 0.48, -s * 0.62, s * 0.09 * p1, CR_COLORS.lime);
  }

  ctx.restore();
}

/**
 * Friendly, instantly recognizable flat-illustrated goat drawn purely in Canvas 2D:
 * swept-back ribbed horns, sideways pink-lined ears, cream face, expressive eyes, goatee beard.
 */
export function drawGoat(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
  wigglePhase = 0,
): void {
  const s = size * 0.5;
  ctx.save();
  ctx.translate(cx, cy);

  // Subtle cool backdrop halo so goat reads distinctly from golden car
  const glow = ctx.createRadialGradient(0, 0, s * 0.08, 0, 0, s * 0.98);
  glow.addColorStop(0, "rgba(148, 163, 184, 0.16)");
  glow.addColorStop(1, "rgba(148, 163, 184, 0)");
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(0, 0, s * 0.98, 0, Math.PI * 2);
  ctx.fill();

  // Ground shadow
  ctx.fillStyle = "rgba(2, 6, 12, 0.55)";
  ctx.beginPath();
  ctx.ellipse(0, s * 0.65, s * 0.58, s * 0.11, 0, 0, Math.PI * 2);
  ctx.fill();

  // Fluffy shoulders / neck
  ctx.beginPath();
  ctx.moveTo(-s * 0.46, s * 0.62);
  ctx.quadraticCurveTo(-s * 0.44, s * 0.22, -s * 0.24, s * 0.16);
  ctx.lineTo(s * 0.24, s * 0.16);
  ctx.quadraticCurveTo(s * 0.44, s * 0.22, s * 0.46, s * 0.62);
  ctx.quadraticCurveTo(0, s * 0.68, -s * 0.46, s * 0.62);
  ctx.closePath();
  ctx.fillStyle = MH_COLORS.goatMid;
  ctx.fill();

  // Subtle chest shading
  ctx.beginPath();
  ctx.ellipse(0, s * 0.46, s * 0.22, s * 0.18, 0, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(100, 116, 139, 0.26)";
  ctx.fill();

  // Swept-back curved horns (strongest goat silhouette cue)
  for (const dir of [-1, 1]) {
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(dir * s * 0.14, -s * 0.36);
    ctx.bezierCurveTo(dir * s * 0.24, -s * 0.72, dir * s * 0.56, -s * 0.84, dir * s * 0.66, -s * 0.66);
    ctx.bezierCurveTo(dir * s * 0.56, -s * 0.64, dir * s * 0.38, -s * 0.52, dir * s * 0.3, -s * 0.28);
    ctx.closePath();
    ctx.fillStyle = MH_COLORS.goatHorn;
    ctx.fill();

    // Ribbed horn ridges
    ctx.strokeStyle = MH_COLORS.goatRidge;
    ctx.lineWidth = Math.max(1.5, s * 0.032);
    ctx.lineCap = "round";
    for (const [x1, y1, x2, y2] of [
      [0.22, -0.45, 0.34, -0.4],
      [0.32, -0.57, 0.43, -0.5],
      [0.44, -0.66, 0.53, -0.58],
    ]) {
      ctx.beginPath();
      ctx.moveTo(dir * s * x1, s * y1);
      ctx.lineTo(dir * s * x2, s * y2);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Sideways expressive ears (subtle wiggle)
  const earWiggle = Math.sin(wigglePhase) * 0.06;
  for (const dir of [-1, 1]) {
    ctx.save();
    ctx.translate(dir * s * 0.34, -s * 0.24);
    ctx.rotate(dir * (0.28 + earWiggle));
    ctx.beginPath();
    ctx.moveTo(0, -s * 0.07);
    ctx.quadraticCurveTo(dir * s * 0.38, -s * 0.14, dir * s * 0.46, s * 0.04);
    ctx.quadraticCurveTo(dir * s * 0.28, s * 0.18, 0, s * 0.09);
    ctx.closePath();
    ctx.fillStyle = MH_COLORS.goatMid;
    ctx.fill();

    // Soft pink inner ear
    ctx.beginPath();
    ctx.moveTo(dir * s * 0.06, -s * 0.02);
    ctx.quadraticCurveTo(dir * s * 0.28, -s * 0.06, dir * s * 0.34, s * 0.03);
    ctx.quadraticCurveTo(dir * s * 0.2, s * 0.1, dir * s * 0.06, s * 0.04);
    ctx.closePath();
    ctx.fillStyle = MH_COLORS.goatEarPink;
    ctx.fill();
    ctx.restore();
  }

  // Iconic goatee beard under chin
  ctx.beginPath();
  ctx.moveTo(-s * 0.15, s * 0.32);
  ctx.quadraticCurveTo(-s * 0.14, s * 0.54, 0, s * 0.64);
  ctx.quadraticCurveTo(s * 0.14, s * 0.54, s * 0.15, s * 0.32);
  ctx.closePath();
  ctx.fillStyle = MH_COLORS.goatLight;
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(-s * 0.08, s * 0.38);
  ctx.quadraticCurveTo(0, s * 0.54, s * 0.08, s * 0.38);
  ctx.strokeStyle = MH_COLORS.goatHorn;
  ctx.lineWidth = Math.max(1.5, s * 0.024);
  ctx.stroke();

  // Tapered friendly goat head
  ctx.beginPath();
  ctx.moveTo(0, -s * 0.44);
  ctx.bezierCurveTo(s * 0.34, -s * 0.44, s * 0.42, -s * 0.18, s * 0.32, s * 0.12);
  ctx.bezierCurveTo(s * 0.26, s * 0.32, s * 0.16, s * 0.38, 0, s * 0.38);
  ctx.bezierCurveTo(-s * 0.16, s * 0.38, -s * 0.26, s * 0.32, -s * 0.32, s * 0.12);
  ctx.bezierCurveTo(-s * 0.42, -s * 0.18, -s * 0.34, -s * 0.44, 0, -s * 0.44);
  ctx.closePath();
  ctx.fillStyle = MH_COLORS.goatLight;
  ctx.fill();

  // Soft muzzle patch
  ctx.beginPath();
  ctx.ellipse(0, s * 0.21, s * 0.23, s * 0.16, 0, 0, Math.PI * 2);
  ctx.fillStyle = "#e2e8f0";
  ctx.fill();

  // Cute forehead wool tuft between horns
  ctx.fillStyle = "#e2e8f0";
  ctx.beginPath();
  ctx.arc(-s * 0.08, -s * 0.42, s * 0.085, 0, Math.PI * 2);
  ctx.arc(s * 0.08, -s * 0.41, s * 0.08, 0, Math.PI * 2);
  ctx.arc(0, -s * 0.46, s * 0.09, 0, Math.PI * 2);
  ctx.fill();

  // Wide-set expressive eyes
  for (const dir of [-1, 1]) {
    const ex = dir * s * 0.2;
    const ey = -s * 0.08;
    ctx.fillStyle = MH_COLORS.goatInk;
    ctx.beginPath();
    ctx.ellipse(ex, ey, s * 0.072, s * 0.085, 0, 0, Math.PI * 2);
    ctx.fill();
    // Bright specular catchlight
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(ex - s * 0.022, ey - s * 0.026, s * 0.028, 0, Math.PI * 2);
    ctx.fill();
  }

  // Nostrils & gentle cheerful smile
  ctx.fillStyle = "#475569";
  for (const dir of [-1, 1]) {
    ctx.save();
    ctx.translate(dir * s * 0.085, s * 0.16);
    ctx.rotate(dir * -0.45);
    ctx.beginPath();
    ctx.ellipse(0, 0, s * 0.036, s * 0.022, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  ctx.strokeStyle = "#475569";
  ctx.lineWidth = Math.max(1.8, s * 0.028);
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(0, s * 0.21);
  ctx.lineTo(0, s * 0.27);
  ctx.moveTo(-s * 0.085, s * 0.26);
  ctx.quadraticCurveTo(0, s * 0.32, s * 0.085, s * 0.26);
  ctx.stroke();

  ctx.restore();
}

export interface DoorDrawOptions {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly doorNumber: 1 | 2 | 3;
  readonly prize: "car" | "goat";
  /** 0 = closed, 1 = wide open. */
  readonly open: number;
  readonly highlight: DoorHighlight;
  readonly animPhase: number;
}

function highlightColors(h: DoorHighlight): { stroke: string; glow: string; width: number } {
  switch (h) {
    case "win-switch":
      return { stroke: MH_COLORS.switch, glow: "rgba(200, 255, 0, 0.65)", width: 6 };
    case "win-stay":
      return { stroke: MH_COLORS.stay, glow: "rgba(251, 113, 133, 0.65)", width: 6 };
    case "switch":
      return { stroke: MH_COLORS.switch, glow: "rgba(200, 255, 0, 0.35)", width: 4.5 };
    case "stay":
      return { stroke: MH_COLORS.stay, glow: "rgba(251, 113, 133, 0.35)", width: 4.5 };
    case "pick":
      return { stroke: MH_COLORS.pick, glow: "rgba(56, 189, 248, 0.38)", width: 4.5 };
    case "host":
      return { stroke: "rgba(158, 178, 196, 0.55)", glow: "rgba(158, 178, 196, 0.14)", width: 3 };
    default:
      return { stroke: "rgba(158, 178, 196, 0.26)", glow: "rgba(0, 0, 0, 0)", width: 2.5 };
  }
}

/**
 * Draw a flat-illustrated game-show door with smooth 2.5D hinged opening,
 * revealing the Car or Goat cleanly behind it.
 */
export function drawDoor(ctx: CanvasRenderingContext2D, opts: DoorDrawOptions): void {
  const { x, y, w, h, doorNumber, prize, highlight, animPhase } = opts;
  const open = clamp01(opts.open);
  const hl = highlightColors(highlight);
  const pad = 12;
  const ix = x + pad;
  const iy = y + pad;
  const iw = w - pad * 2;
  const ih = h - pad - 4;

  // 1. Outer architectural frame & spotlight rim
  ctx.save();
  if (hl.glow !== "rgba(0, 0, 0, 0)") {
    ctx.shadowColor = hl.glow;
    ctx.shadowBlur = highlight.startsWith("win-") ? 34 : 18;
  }
  drawRoundedRect(ctx, x, y, w, h, 22);
  ctx.fillStyle = MH_COLORS.doorFrame;
  ctx.fill();
  ctx.lineWidth = hl.width;
  ctx.strokeStyle = hl.stroke;
  ctx.stroke();
  ctx.restore();

  // 2. Interior dark recess + revealed prize (clipped cleanly inside doorway)
  ctx.save();
  drawRoundedRect(ctx, ix, iy, iw, ih, 14);
  ctx.fillStyle = MH_COLORS.doorRecess;
  ctx.fill();
  ctx.clip();

  if (open > 0.02) {
    // Subtle stage spotlight inside open doorway
    const spot = ctx.createRadialGradient(ix + iw / 2, iy + ih * 0.42, 10, ix + iw / 2, iy + ih * 0.5, iw * 0.85);
    if (prize === "car") {
      spot.addColorStop(0, "rgba(251, 191, 36, 0.26)");
      spot.addColorStop(0.65, "rgba(251, 191, 36, 0.06)");
      spot.addColorStop(1, "rgba(5, 10, 17, 0)");
    } else {
      spot.addColorStop(0, "rgba(148, 163, 184, 0.14)");
      spot.addColorStop(1, "rgba(5, 10, 17, 0)");
    }
    ctx.fillStyle = spot;
    ctx.fillRect(ix, iy, iw, ih);

    // Stage floor line inside doorway
    ctx.fillStyle = "rgba(158, 178, 196, 0.10)";
    ctx.fillRect(ix, iy + ih * 0.78, iw, ih * 0.22);

    const artSize = Math.min(iw * 0.84, ih * 0.64);
    const artCx = ix + iw / 2;
    const artCy = iy + ih * 0.49;
    if (prize === "car") {
      drawCar(ctx, artCx, artCy, artSize, animPhase);
    } else {
      drawGoat(ctx, artCx, artCy, artSize * 0.96, animPhase);
    }
  }
  ctx.restore();

  // 3. Hinged door panel (swings inward/left with clean perspective foreshortening)
  if (open < 0.985) {
    const theta = open * Math.PI * 0.485;
    const scaleX = Math.max(0.02, Math.cos(theta));
    const sinT = Math.sin(theta);
    const panelW = iw * scaleX;
    const edgeW = Math.max(0, 9 * sinT);
    const persp = 6 * sinT; // subtle top/bottom vertical flare at swinging edge

    ctx.save();
    // Door thickness strip on the swinging edge
    if (edgeW > 0.5) {
      ctx.beginPath();
      ctx.moveTo(ix + panelW, iy - persp);
      ctx.lineTo(ix + panelW + edgeW, iy - persp * 0.88);
      ctx.lineTo(ix + panelW + edgeW, iy + ih + persp * 0.88);
      ctx.lineTo(ix + panelW, iy + ih + persp);
      ctx.closePath();
      ctx.fillStyle = MH_COLORS.doorEdgeThickness;
      ctx.fill();
    }

    // Door face polygon (slight perspective trapezoid)
    ctx.beginPath();
    ctx.moveTo(ix, iy);
    ctx.lineTo(ix + panelW, iy - persp);
    ctx.lineTo(ix + panelW, iy + ih + persp);
    ctx.lineTo(ix, iy + ih);
    ctx.closePath();
    const faceGrad = ctx.createLinearGradient(ix, iy, ix + panelW, iy + ih);
    faceGrad.addColorStop(0, MH_COLORS.doorTop);
    faceGrad.addColorStop(1, MH_COLORS.doorBottom);
    ctx.fillStyle = faceGrad;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = "rgba(158, 178, 196, 0.24)";
    ctx.stroke();

    // Clip inner recessed panels & knob cleanly inside the door face trapezoid
    ctx.save();
    ctx.clip();
    ctx.translate(ix, 0);
    ctx.scale(scaleX, 1);

    const insetX = 28;
    const insetW = iw - insetX * 2;
    const panelH = ih * 0.37;
    const upperY = iy + 20;
    const lowerY = iy + ih - 20 - panelH;

    // Upper recessed panel
    drawRoundedRect(ctx, insetX, upperY, insetW, panelH, 10);
    ctx.fillStyle = MH_COLORS.doorPanel;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = MH_COLORS.doorPanelEdge;
    ctx.stroke();

    // Lower recessed panel (symmetric with upper panel)
    drawRoundedRect(ctx, insetX, lowerY, insetW, panelH, 10);
    ctx.fillStyle = MH_COLORS.doorPanel;
    ctx.fill();
    ctx.strokeStyle = MH_COLORS.doorPanelEdge;
    ctx.stroke();

    // Centered bold door number badge inside upper panel
    const badgeCy = upperY + panelH * 0.5;
    ctx.beginPath();
    ctx.arc(iw / 2, badgeCy, 40, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(244, 247, 250, 0.07)";
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = "rgba(244, 247, 250, 0.16)";
    ctx.stroke();

    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = `900 58px ${CR_FONT}`;
    ctx.fillStyle = CR_COLORS.ink;
    ctx.fillText(String(doorNumber), iw / 2, badgeCy + 2);

    // Brushed brass doorknob seated cleanly in the right stile rail (clear of panel borders)
    const kx = iw - 15;
    const ky = iy + ih * 0.5;
    ctx.fillStyle = "#d97706";
    ctx.beginPath();
    ctx.arc(kx, ky, 11.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = MH_COLORS.carGold;
    ctx.beginPath();
    ctx.arc(kx - 1.2, ky - 1.2, 8.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#fef9c3";
    ctx.beginPath();
    ctx.arc(kx - 3.2, ky - 3.2, 3, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
    ctx.restore();
  } else {
    // Slim resting edge of fully open door tucked neatly along left jamb
    ctx.fillStyle = MH_COLORS.doorEdgeThickness;
    ctx.fillRect(ix, iy + 2, 7, ih - 4);
  }
}

/**
 * Draw a glowing lime curved arrow arcing cleanly over the doors from the picked door to the switched door.
 */
export function drawSwitchArc(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  progress01: number,
): void {
  const p = clamp01(progress01);
  if (p <= 0.01) return;

  const midX = (x1 + x2) * 0.5;
  const span = Math.abs(x2 - x1);
  const archH = Math.min(82, 44 + span * 0.08);
  const ctrlY = Math.min(y1, y2) - archH;

  // Quadratic Bezier point & tangent at parameter t
  const pt = (t: number) => {
    const u = 1 - t;
    return {
      x: u * u * x1 + 2 * u * t * midX + t * t * x2,
      y: u * u * y1 + 2 * u * t * ctrlY + t * t * y2,
    };
  };
  const tangent = (t: number) => {
    const u = 1 - t;
    return {
      dx: 2 * u * (midX - x1) + 2 * t * (x2 - midX),
      dy: 2 * u * (ctrlY - y1) + 2 * t * (y2 - ctrlY),
    };
  };

  const steps = 28;
  ctx.save();
  ctx.strokeStyle = MH_COLORS.switch;
  ctx.lineWidth = 6;
  ctx.lineCap = "round";
  ctx.shadowColor = "rgba(200, 255, 0, 0.65)";
  ctx.shadowBlur = 16;

  ctx.beginPath();
  for (let i = 0; i <= steps; i++) {
    const t = (i / steps) * p;
    const { x, y } = pt(t);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();

  // Solid arrowhead at the tip
  const tip = pt(p);
  const tan = tangent(p);
  const angle = Math.atan2(tan.dy, tan.dx);
  const headLen = 20;
  ctx.fillStyle = MH_COLORS.switch;
  ctx.beginPath();
  ctx.moveTo(tip.x, tip.y);
  ctx.lineTo(tip.x - headLen * Math.cos(angle - 0.52), tip.y - headLen * Math.sin(angle - 0.52));
  ctx.lineTo(tip.x - headLen * Math.cos(angle + 0.52), tip.y - headLen * Math.sin(angle + 0.52));
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}
