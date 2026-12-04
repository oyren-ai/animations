import { CR_COLORS, CR_FONT, clamp01, drawRoundedRect, paintCodeReelBackdrop } from "../code-reels/chrome.ts";
import { drawCar, drawDoor, drawGoat, drawSwitchArc, MH_COLORS, type DoorHighlight } from "./art.ts";
import {
  CARD_START_FRAME,
  HYPER_END_FRAME,
  MONTY_FPS,
  formatInt,
  formatPct,
  frameViewAt,
  type FrameView,
  type MontyHallTrace,
  type SpeedTierId,
} from "./sim.ts";

/**
 * Canvas painter for MontyHall10000 (1080 x 1920, 30 fps).
 * Keeps OyrenBrandLayer top band (y < 172) and bottom band (y > 1705) completely clear.
 * Every text label is >= 30 px for effortless phone readability.
 */
export const MIN_TEXT_PX = 30;

export const MONTY_LAYOUT = {
  width: 1080,
  height: 1920,
  centerX: 540,
  safeTop: 172,
  safeBottom: 1705,
  hookY1: 222,
  hookY2: 284,
  ruleY: 338,
  statusY: 404,
  stageLeft: 54,
  stageRight: 1026,
  stageTop: 454,
  stageBottom: 984,
  doorW: 260,
  doorH: 278,
  doorY: 586,
  doorX: [104, 410, 716] as const,
  barsTop: 1002,
  barsBottom: 1356,
  chartTop: 1374,
  chartBottom: 1680,
} as const;

const easeOutCubic = (v: number): number => 1 - (1 - clamp01(v)) ** 3;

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

function paintHeader(ctx: CanvasRenderingContext2D): void {
  const cx = MONTY_LAYOUT.centerX;
  ctx.save();
  ctx.textBaseline = "middle";

  // Line 1: "Should you switch doors?" (lime highlight on "switch doors?")
  const pre1 = "Should you ";
  const hi1 = "switch doors?";
  const px1 = fitFont(ctx, pre1 + hi1, 800, 56, 980);
  ctx.font = `800 ${px1}px ${CR_FONT}`;
  const wPre1 = ctx.measureText(pre1).width;
  const wAll1 = ctx.measureText(pre1 + hi1).width;
  const x1 = cx - wAll1 / 2;
  ctx.textAlign = "left";
  ctx.fillStyle = CR_COLORS.ink;
  ctx.fillText(pre1, x1, MONTY_LAYOUT.hookY1);
  ctx.fillStyle = MH_COLORS.switch;
  ctx.fillText(hi1, x1 + wPre1, MONTY_LAYOUT.hookY1);

  // Line 2: "We played 10,000 times."
  const pre2 = "We played ";
  const hi2 = "10,000 times.";
  const px2 = fitFont(ctx, pre2 + hi2, 800, 50, 980);
  ctx.font = `800 ${px2}px ${CR_FONT}`;
  const wPre2 = ctx.measureText(pre2).width;
  const wAll2 = ctx.measureText(pre2 + hi2).width;
  const x2 = cx - wAll2 / 2;
  ctx.fillStyle = CR_COLORS.ink;
  ctx.fillText(pre2, x2, MONTY_LAYOUT.hookY2);
  ctx.fillStyle = CR_COLORS.cyan;
  ctx.fillText(hi2, x2 + wPre2, MONTY_LAYOUT.hookY2);

  // One-line crisp rules summary
  ctx.textAlign = "center";
  ctx.fillStyle = CR_COLORS.muted;
  const rule = "1 car · 2 goats · host always opens a goat";
  fitFont(ctx, rule, 600, 31, 980);
  ctx.fillText(rule, cx, MONTY_LAYOUT.ruleY);
  ctx.restore();
}

function speedPillStyle(tier: SpeedTierId): { bg: string; border: string; ink: string } {
  switch (tier) {
    case "intro":
    case "slow":
      return { bg: "rgba(12, 23, 35, 0.92)", border: "rgba(56, 189, 248, 0.55)", ink: CR_COLORS.ink };
    case "fast":
      return { bg: CR_COLORS.cyan, border: CR_COLORS.cyan, ink: "#03080a" };
    case "rapid":
      return { bg: CR_COLORS.amber, border: CR_COLORS.amber, ink: "#1a1204" };
    case "turbo":
      return { bg: "#f59e0b", border: "#fde047", ink: "#1a1204" };
    case "hyper":
    case "done":
      return { bg: MH_COLORS.switch, border: MH_COLORS.switch, ink: "#03080a" };
  }
}

function paintStatusRow(ctx: CanvasRenderingContext2D, view: FrameView, trace: MontyHallTrace): void {
  const cy = MONTY_LAYOUT.statusY;
  const left = MONTY_LAYOUT.stageLeft;
  const right = MONTY_LAYOUT.stageRight;

  ctx.save();
  ctx.textBaseline = "middle";

  // Left: Live true game counter
  const lead = "GAMES ";
  const countStr = formatInt(view.completedGames);
  const denomStr = ` / ${formatInt(trace.totalGames)}`;
  ctx.textAlign = "left";
  ctx.font = `700 32px ${CR_FONT}`;
  ctx.fillStyle = CR_COLORS.muted;
  ctx.fillText(lead, left, cy);
  const wLead = ctx.measureText(lead).width;

  ctx.font = `900 40px ${CR_FONT}`;
  ctx.fillStyle = view.completedGames >= trace.totalGames ? MH_COLORS.switch : CR_COLORS.ink;
  ctx.fillText(countStr, left + wLead, cy);
  const wCount = ctx.measureText(countStr).width;

  ctx.font = `600 32px ${CR_FONT}`;
  ctx.fillStyle = CR_COLORS.muted;
  ctx.fillText(denomStr, left + wLead + wCount, cy);

  // Right: Visible speed label pill
  const style = speedPillStyle(view.tier);
  const label = view.speedLabel;
  ctx.font = `800 32px ${CR_FONT}`;
  const tw = ctx.measureText(label).width;
  const pillW = Math.max(210, tw + 44);
  const pillH = 54;
  const pillX = right - pillW;
  const pillY = cy - pillH / 2;

  drawRoundedRect(ctx, pillX, pillY, pillW, pillH, 27);
  ctx.fillStyle = style.bg;
  ctx.fill();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = style.border;
  ctx.stroke();

  ctx.textAlign = "center";
  ctx.fillStyle = style.ink;
  ctx.fillText(label, pillX + pillW / 2, cy + 1);
  ctx.restore();
}

function paintStepBanner(ctx: CanvasRenderingContext2D, view: FrameView): void {
  const cx = MONTY_LAYOUT.centerX;
  const cy = MONTY_LAYOUT.stageTop + 38;
  ctx.save();
  ctx.textBaseline = "middle";
  ctx.textAlign = "center";

  if (!view.activeGame) {
    fitFont(ctx, "Three doors. One hides the car.", 700, 34, 900);
    ctx.fillStyle = CR_COLORS.ink;
    ctx.fillText("Three doors. One hides the car.", cx, cy);
    ctx.restore();
    return;
  }

  const g = view.activeGame;
  const pickNum = g.pick + 1;
  const hostNum = g.host + 1;
  const swNum = g.switched + 1;

  if (view.tier === "slow") {
    if (view.step === "pick") {
      const txt = `Game ${g.index + 1} · Player picks Door ${pickNum}`;
      fitFont(ctx, txt, 800, 34, 900);
      ctx.fillStyle = CR_COLORS.cyan;
      ctx.fillText(txt, cx, cy);
    } else if (view.step === "host") {
      const txt = `Host opens Door ${hostNum} — it's a goat`;
      fitFont(ctx, txt, 800, 34, 900);
      ctx.fillStyle = CR_COLORS.ink;
      ctx.fillText(txt, cx, cy);
    } else if (view.step === "fork") {
      // Split-colored: "Stay on Door X   or   Switch to Door Z"
      const a = `Stay on ${pickNum}`;
      const mid = "   vs   ";
      const b = `Switch to ${swNum}`;
      const px = fitFont(ctx, a + mid + b, 800, 34, 900);
      ctx.font = `800 ${px}px ${CR_FONT}`;
      const wa = ctx.measureText(a).width;
      const wm = ctx.measureText(mid).width;
      const wAll = ctx.measureText(a + mid + b).width;
      const x0 = cx - wAll / 2;
      ctx.textAlign = "left";
      ctx.fillStyle = MH_COLORS.stay;
      ctx.fillText(a, x0, cy);
      ctx.fillStyle = CR_COLORS.muted;
      ctx.fillText(mid, x0 + wa, cy);
      ctx.fillStyle = MH_COLORS.switch;
      ctx.fillText(b, x0 + wa + wm, cy);
    } else {
      const winText = g.switchWon ? `SWITCH WINS! (+1)` : `STAY WINS! (+1)`;
      const accent = g.switchWon ? MH_COLORS.switch : MH_COLORS.stay;
      ctx.font = `900 34px ${CR_FONT}`;
      const tw = ctx.measureText(winText).width;
      const bw = tw + 46;
      const bh = 48;
      drawRoundedRect(ctx, cx - bw / 2, cy - bh / 2, bw, bh, 24);
      ctx.fillStyle = accent;
      ctx.fill();
      ctx.fillStyle = "#03080a";
      ctx.fillText(winText, cx, cy + 1);
    }
    ctx.restore();
    return;
  }

  // Fast / rapid / turbo / hyper / done banner
  if (view.tier === "done") {
    const txt = "10,000 games simulated · bars locked in";
    fitFont(ctx, txt, 800, 34, 900);
    ctx.fillStyle = MH_COLORS.switch;
    ctx.fillText(txt, cx, cy);
    ctx.restore();
    return;
  }

  const gameLabel = `Game #${formatInt(g.index + 1)}  ·  `;
  const outcome =
    view.step === "reveal" ? (g.switchWon ? "SWITCH WINS" : "STAY WINS") : `Door ${pickNum} vs Door ${swNum}`;
  const outcomeColor =
    view.step === "reveal" ? (g.switchWon ? MH_COLORS.switch : MH_COLORS.stay) : CR_COLORS.cyan;

  const px = fitFont(ctx, gameLabel + outcome, 800, 34, 900);
  ctx.font = `800 ${px}px ${CR_FONT}`;
  const wPre = ctx.measureText(gameLabel).width;
  const wAll = ctx.measureText(gameLabel + outcome).width;
  const x0 = cx - wAll / 2;
  ctx.textAlign = "left";
  ctx.fillStyle = CR_COLORS.muted;
  ctx.fillText(gameLabel, x0, cy);
  ctx.fillStyle = outcomeColor;
  ctx.fillText(outcome, x0 + wPre, cy);
  ctx.restore();
}

function paintDoorBadge(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  text: string,
  bg: string,
  ink: string,
  border?: string,
): void {
  ctx.save();
  ctx.font = `800 30px ${CR_FONT}`;
  const tw = ctx.measureText(text).width;
  const bw = Math.min(254, Math.max(136, tw + 34));
  const bh = 44;
  drawRoundedRect(ctx, cx - bw / 2, cy - bh / 2, bw, bh, 22);
  ctx.fillStyle = bg;
  ctx.fill();
  if (border) {
    ctx.lineWidth = 2;
    ctx.strokeStyle = border;
    ctx.stroke();
  }
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = ink;
  ctx.fillText(text, cx, cy + 1);
  ctx.restore();
}

/** Recent 40 games horizontal dot tape at the bottom of the door stage (lime = Switch win, coral = Stay win). */
function paintRecentTape(ctx: CanvasRenderingContext2D, trace: MontyHallTrace, completedGames: number): void {
  const slots = 40;
  const tileW = 18;
  const gap = 4;
  const totalW = slots * tileW + (slots - 1) * gap; // 876 px
  const x0 = MONTY_LAYOUT.centerX - totalW / 2;
  const y0 = MONTY_LAYOUT.stageBottom - 44;
  const tileH = 26;

  const shown = Math.min(slots, completedGames);
  const startGame = completedGames - shown;

  ctx.save();
  for (let i = 0; i < slots; i++) {
    const tx = x0 + i * (tileW + gap);
    if (i < shown) {
      const stayWon = trace.stayWon[startGame + i] === 1;
      ctx.fillStyle = stayWon ? MH_COLORS.stay : MH_COLORS.switch;
      const isNewest = i === shown - 1;
      ctx.globalAlpha = isNewest ? 1 : 0.88;
    } else {
      ctx.fillStyle = "rgba(158, 178, 196, 0.12)";
      ctx.globalAlpha = 1;
    }
    drawRoundedRect(ctx, tx, y0, tileW, tileH, 5);
    ctx.fill();
  }
  ctx.restore();
}

function paintStage(ctx: CanvasRenderingContext2D, trace: MontyHallTrace, view: FrameView): void {
  const { stageLeft: sx, stageRight, stageTop: sy, stageBottom, doorW, doorH, doorY, doorX } = MONTY_LAYOUT;
  const sw = stageRight - sx;
  const sh = stageBottom - sy;

  // Stage container card
  ctx.save();
  drawRoundedRect(ctx, sx, sy, sw, sh, 26);
  ctx.fillStyle = "rgba(8, 16, 24, 0.90)";
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle =
    view.tier === "done"
      ? "rgba(200, 255, 0, 0.45)"
      : view.tier === "hyper"
        ? "rgba(200, 255, 0, 0.28)"
        : CR_COLORS.border;
  ctx.stroke();

  // Subtle top studio spotlight wash
  ctx.save();
  drawRoundedRect(ctx, sx, sy, sw, sh, 26);
  ctx.clip();
  const wash = ctx.createRadialGradient(MONTY_LAYOUT.centerX, sy + 20, 30, MONTY_LAYOUT.centerX, sy + 220, 480);
  wash.addColorStop(0, "rgba(56, 189, 248, 0.09)");
  wash.addColorStop(1, "rgba(56, 189, 248, 0)");
  ctx.fillStyle = wash;
  ctx.fillRect(sx, sy, sw, sh);
  ctx.restore();
  ctx.restore();

  // Step / game banner at top of stage
  paintStepBanner(ctx, view);

  const g = view.activeGame;
  const animPhase = (view.frame / MONTY_FPS) * 4.5;

  // Curved Switch arc above the doors when fork/reveal is active
  if (g && view.switchArcProgress > 0.01) {
    const x1 = doorX[g.pick] + doorW / 2;
    const x2 = doorX[g.switched] + doorW / 2;
    const arcY = doorY - 12;
    drawSwitchArc(ctx, x1, arcY, x2, arcY, view.switchArcProgress);
  }

  // Draw the 3 doors
  const badgeY = doorY + doorH + 34;
  for (let d = 0; d < 3; d++) {
    const dx = doorX[d];
    const dcx = dx + doorW / 2;
    const prize: "car" | "goat" = g && g.car === d ? "car" : "goat";

    let highlight: DoorHighlight = "none";
    if (g) {
      if (view.step === "pick" && d === g.pick) {
        highlight = "pick";
      } else if (view.step === "host") {
        if (d === g.pick) highlight = "pick";
        else if (d === g.host) highlight = "host";
      } else if (view.step === "fork") {
        if (d === g.pick) highlight = "stay";
        else if (d === g.switched && view.switchArcProgress > 0.55) highlight = "switch";
        else if (d === g.host) highlight = "host";
      } else if (view.step === "reveal") {
        if (d === g.car) {
          highlight = g.switchWon ? "win-switch" : "win-stay";
        } else if (d === g.pick) {
          highlight = "stay";
        } else if (d === g.switched) {
          highlight = "switch";
        } else {
          highlight = "host";
        }
      }
    }

    drawDoor(ctx, {
      x: dx,
      y: doorY,
      w: doorW,
      h: doorH,
      doorNumber: (d + 1) as 1 | 2 | 3,
      prize,
      open: view.doorOpen[d],
      highlight,
      animPhase: animPhase + d * 1.1,
    });

    // Badges underneath each door
    if (g) {
      if (d === g.host && (view.step === "host" || view.step === "fork" || view.step === "reveal")) {
        paintDoorBadge(ctx, dcx, badgeY, "HOST", "rgba(20, 34, 48, 0.94)", CR_COLORS.muted, "rgba(158, 178, 196, 0.35)");
      } else if (d === g.pick) {
        if (view.step === "pick" || view.step === "host") {
          paintDoorBadge(ctx, dcx, badgeY, "PICK", "rgba(56, 189, 248, 0.20)", CR_COLORS.cyan, CR_COLORS.cyan);
        } else {
          const won = view.step === "reveal" && g.stayWon;
          paintDoorBadge(
            ctx,
            dcx,
            badgeY,
            won ? "STAY ★" : "STAY",
            won ? MH_COLORS.stay : "rgba(251, 113, 133, 0.18)",
            won ? "#03080a" : MH_COLORS.stay,
            MH_COLORS.stay,
          );
        }
      } else if (d === g.switched && (view.step === "fork" || view.step === "reveal") && view.switchArcProgress > 0.55) {
        const won = view.step === "reveal" && g.switchWon;
        paintDoorBadge(
          ctx,
          dcx,
          badgeY,
          won ? "SWITCH ★" : "SWITCH",
          won ? MH_COLORS.switch : "rgba(200, 255, 0, 0.16)",
          won ? "#03080a" : MH_COLORS.switch,
          MH_COLORS.switch,
        );
      }
    }
  }

  // Recent 40 games dot tape along bottom of stage
  paintRecentTape(ctx, trace, view.completedGames);
}

function paintWinBars(ctx: CanvasRenderingContext2D, view: FrameView): void {
  const left = MONTY_LAYOUT.stageLeft;
  const right = MONTY_LAYOUT.stageRight;
  const top = MONTY_LAYOUT.barsTop;
  const bottom = MONTY_LAYOUT.barsBottom;
  const w = right - left;
  const h = bottom - top;

  ctx.save();
  drawRoundedRect(ctx, left, top, w, h, 26);
  ctx.fillStyle = "rgba(8, 16, 24, 0.92)";
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = CR_COLORS.border;
  ctx.stroke();

  const barX = left + 34; // 88
  const barW = w - 68; // 904 -> 50% sits dead center at x = 540
  const midX = barX + barW * 0.5;
  const oneThirdX = barX + barW / 3;
  const twoThirdsX = barX + (barW * 2) / 3;

  // Card header row
  ctx.textBaseline = "middle";
  ctx.font = `700 30px ${CR_FONT}`;
  ctx.textAlign = "left";
  ctx.fillStyle = CR_COLORS.muted;
  ctx.fillText("LIVE WIN RATE", barX, top + 34);
  ctx.textAlign = "right";
  ctx.font = `600 30px ${CR_FONT}`;
  ctx.fillText("50% = coin flip", barX + barW, top + 34);

  const total = view.completedGames;
  const switchRate = total > 0 ? view.switchWins / total : 0;
  const stayRate = total > 0 ? view.stayWins / total : 0;
  const decimals = total >= 1000 ? 1 : 1;

  const drawBarRow = (
    title: string,
    wins: number,
    rate: number,
    color: string,
    fillGradStart: string,
    labelY: number,
    trackY: number,
  ) => {
    // Strategy title on left
    ctx.textAlign = "left";
    ctx.font = `800 35px ${CR_FONT}`;
    ctx.fillStyle = color;
    ctx.fillText(title, barX, labelY);

    // Right side: percentage (big bold) + exact wins count just to its left
    const pctStr = formatPct(wins, total, decimals);
    ctx.textAlign = "right";
    ctx.font = `900 46px ${CR_FONT}`;
    ctx.fillStyle = color;
    ctx.fillText(pctStr, barX + barW, labelY);
    const pctW = ctx.measureText(pctStr).width;

    const winsStr = wins === 1 ? "1 win" : `${formatInt(wins)} wins`;
    ctx.font = `700 31px ${CR_FONT}`;
    ctx.fillStyle = CR_COLORS.ink;
    ctx.fillText(winsStr, barX + barW - pctW - 22, labelY + 2);

    // Bar track
    const trackH = 46;
    drawRoundedRect(ctx, barX, trackY, barW, trackH, 23);
    ctx.fillStyle = "rgba(158, 178, 196, 0.13)";
    ctx.fill();

    // Filled bar to exact true win rate
    if (rate > 0.0005) {
      const fillW = Math.max(28, barW * rate);
      const grad = ctx.createLinearGradient(barX, 0, barX + fillW, 0);
      grad.addColorStop(0, fillGradStart);
      grad.addColorStop(1, color);
      ctx.save();
      drawRoundedRect(ctx, barX, trackY, Math.min(barW, fillW), trackH, 23);
      ctx.fillStyle = grad;
      ctx.fill();
      ctx.restore();
    }
  };

  drawBarRow("ALWAYS SWITCH", view.switchWins, switchRate, MH_COLORS.switch, "#8fd600", top + 92, top + 124);
  drawBarRow("ALWAYS STAY", view.stayWins, stayRate, MH_COLORS.stay, "#e11d48", top + 220, top + 252);

  // Reference vertical lines across both tracks
  const lineTop = top + 116;
  const lineBot = top + 306;

  // Subtle 1/3 and 2/3 guides fade in once >= 30 games have been played
  const theoryAlpha = clamp01((total - 25) / 60);
  if (theoryAlpha > 0.01) {
    ctx.save();
    ctx.setLineDash([6, 6]);
    ctx.lineWidth = 2;
    ctx.strokeStyle = `rgba(251, 113, 133, ${(0.45 * theoryAlpha).toFixed(3)})`;
    ctx.beginPath();
    ctx.moveTo(oneThirdX, lineTop);
    ctx.lineTo(oneThirdX, lineBot);
    ctx.stroke();

    ctx.strokeStyle = `rgba(200, 255, 0, ${(0.45 * theoryAlpha).toFixed(3)})`;
    ctx.beginPath();
    ctx.moveTo(twoThirdsX, lineTop);
    ctx.lineTo(twoThirdsX, lineBot);
    ctx.stroke();
    ctx.restore();
  }

  // Prominent 50% coin-flip vertical dashed line
  ctx.save();
  ctx.setLineDash([8, 7]);
  ctx.lineWidth = 3;
  ctx.strokeStyle = "rgba(244, 247, 250, 0.72)";
  ctx.beginPath();
  ctx.moveTo(midX, lineTop);
  ctx.lineTo(midX, lineBot);
  ctx.stroke();
  ctx.restore();

  // Reference tick labels under tracks (all 30 px!)
  const tickY = bottom - 22;
  ctx.textAlign = "center";
  ctx.font = `700 30px ${CR_FONT}`;
  ctx.fillStyle = CR_COLORS.ink;
  ctx.fillText("50%", midX, tickY);

  if (theoryAlpha > 0.05) {
    ctx.save();
    ctx.globalAlpha = theoryAlpha;
    ctx.font = `700 30px ${CR_FONT}`;
    ctx.fillStyle = MH_COLORS.stay;
    ctx.fillText("1/3", oneThirdX, tickY);
    ctx.fillStyle = MH_COLORS.switch;
    ctx.fillText("2/3", twoThirdsX, tickY);
    ctx.restore();
  }

  ctx.restore();
}

/** Build exact integer game indices to plot smoothly along a log10(1..10,000) x-axis. */
function buildChartSamples(completedGames: number): number[] {
  if (completedGames <= 0) return [];
  const pts: number[] = [];
  const linearCap = Math.min(completedGames, 40);
  for (let g = 1; g <= linearCap; g++) pts.push(g);
  if (completedGames > 40) {
    const logMin = Math.log10(40);
    const logMax = Math.log10(completedGames);
    const steps = 140;
    let last = 40;
    for (let i = 1; i <= steps; i++) {
      const g = Math.round(10 ** (logMin + ((logMax - logMin) * i) / steps));
      if (g > last && g <= completedGames) {
        pts.push(g);
        last = g;
      }
    }
    if (pts[pts.length - 1] !== completedGames) pts.push(completedGames);
  }
  return pts;
}

function paintConvergenceChart(ctx: CanvasRenderingContext2D, trace: MontyHallTrace, view: FrameView): void {
  const left = MONTY_LAYOUT.stageLeft;
  const right = MONTY_LAYOUT.stageRight;
  const top = MONTY_LAYOUT.chartTop;
  const bottom = MONTY_LAYOUT.chartBottom;
  const w = right - left;
  const h = bottom - top;

  ctx.save();
  drawRoundedRect(ctx, left, top, w, h, 26);
  ctx.fillStyle = "rgba(8, 16, 24, 0.92)";
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = CR_COLORS.border;
  ctx.stroke();

  // Header (clear breathing room above 100% Y-axis label)
  ctx.textBaseline = "middle";
  ctx.font = `700 30px ${CR_FONT}`;
  ctx.textAlign = "left";
  ctx.fillStyle = CR_COLORS.muted;
  ctx.fillText("CONVERGENCE (LOG SCALE)", left + 34, top + 28);

  ctx.textAlign = "right";
  ctx.font = `600 30px ${CR_FONT}`;
  ctx.fillStyle = CR_COLORS.dim;
  ctx.fillText(`seed ${formatInt(trace.seed)}`, right - 34, top + 28);

  const plotX = left + 114; // 168 (leaves clean room for 100%, 50%, 0% at 30 px)
  const plotRight = right - 34; // 992
  const plotW = plotRight - plotX; // 824
  const plotY = top + 74; // 1448 (46 px clear below card header)
  const plotH = 178; // 1448..1626
  const plotBottom = plotY + plotH;

  const xOf = (g: number) => plotX + (Math.log10(Math.max(1, g)) / 4) * plotW;
  const yOf = (rate: number) => plotBottom - clamp01(rate) * plotH;

  // Vertical decade grid lines (1, 10, 100, 1K, 10K)
  const decades: readonly [number, string][] = [
    [1, "1"],
    [10, "10"],
    [100, "100"],
    [1000, "1K"],
    [10000, "10K"],
  ];
  ctx.strokeStyle = "rgba(158, 178, 196, 0.12)";
  ctx.lineWidth = 1.5;
  for (const [g] of decades) {
    const gx = xOf(g);
    ctx.beginPath();
    ctx.moveTo(gx, plotY);
    ctx.lineTo(gx, plotBottom);
    ctx.stroke();
  }

  // Horizontal grid: 0%, 100% solid faint; 50% crisp dashed; 33.3% & 66.7% subtle color dashed
  ctx.strokeStyle = "rgba(158, 178, 196, 0.18)";
  ctx.beginPath();
  ctx.moveTo(plotX, plotY);
  ctx.lineTo(plotRight, plotY);
  ctx.moveTo(plotX, plotBottom);
  ctx.lineTo(plotRight, plotBottom);
  ctx.stroke();

  ctx.save();
  ctx.setLineDash([7, 7]);
  ctx.lineWidth = 2;
  ctx.strokeStyle = "rgba(244, 247, 250, 0.42)";
  ctx.beginPath();
  ctx.moveTo(plotX, yOf(0.5));
  ctx.lineTo(plotRight, yOf(0.5));
  ctx.stroke();

  ctx.strokeStyle = "rgba(200, 255, 0, 0.30)";
  ctx.beginPath();
  ctx.moveTo(plotX, yOf(2 / 3));
  ctx.lineTo(plotRight, yOf(2 / 3));
  ctx.stroke();

  ctx.strokeStyle = "rgba(251, 113, 133, 0.30)";
  ctx.beginPath();
  ctx.moveTo(plotX, yOf(1 / 3));
  ctx.lineTo(plotRight, yOf(1 / 3));
  ctx.stroke();
  ctx.restore();

  // Y-axis labels (30 px, spacious 94 px vertical gaps!)
  ctx.textAlign = "right";
  ctx.font = `600 30px ${CR_FONT}`;
  ctx.fillStyle = CR_COLORS.muted;
  ctx.fillText("100%", plotX - 14, yOf(1));
  ctx.fillStyle = CR_COLORS.ink;
  ctx.fillText("50%", plotX - 14, yOf(0.5));
  ctx.fillStyle = CR_COLORS.muted;
  ctx.fillText("0%", plotX - 14, yOf(0));

  // X-axis decade labels (30 px)
  const axisY = bottom - 24;
  ctx.font = `600 30px ${CR_FONT}`;
  ctx.fillStyle = CR_COLORS.muted;
  for (let i = 0; i < decades.length; i++) {
    const [g, label] = decades[i];
    ctx.textAlign = i === 0 ? "left" : i === decades.length - 1 ? "right" : "center";
    ctx.fillText(label, xOf(g), axisY);
  }

  // Plot true cumulative win-rate curves from Game 1 to completedGames
  const samples = buildChartSamples(view.completedGames);
  if (samples.length > 0) {
    const drawCurve = (counts: Uint16Array, color: string, glowColor: string) => {
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = 4.5;
      ctx.lineJoin = "round";
      ctx.lineCap = "round";
      ctx.shadowColor = glowColor;
      ctx.shadowBlur = 10;

      if (samples.length > 1) {
        ctx.beginPath();
        for (let i = 0; i < samples.length; i++) {
          const g = samples[i];
          const px = xOf(g);
          const py = yOf(counts[g] / g);
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.stroke();
      }

      // Live glowing tip dot at completedGames
      const lastG = samples[samples.length - 1];
      const tipX = xOf(lastG);
      const tipY = yOf(counts[lastG] / lastG);
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(tipX, tipY, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#03080a";
      ctx.beginPath();
      ctx.arc(tipX, tipY, 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    };

    drawCurve(trace.cumStayWins, MH_COLORS.stay, "rgba(251, 113, 133, 0.45)");
    drawCurve(trace.cumSwitchWins, MH_COLORS.switch, "rgba(200, 255, 0, 0.55)");
  }

  ctx.restore();
}

function paintFinalCard(ctx: CanvasRenderingContext2D, trace: MontyHallTrace, view: FrameView): void {
  const local = view.cardLocalFrame;
  if (local < 0) return;

  const appear = easeOutCubic(local / 14);
  const yShift = (1 - appear) * 30;
  const top = 374 + yShift;
  const bottom = 1676 + yShift;
  const left = 46;
  const w = MONTY_LAYOUT.width - left * 2; // 988
  const h = bottom - top; // 1302
  const cx = MONTY_LAYOUT.centerX;

  ctx.save();
  ctx.globalAlpha = appear;

  // Outer card
  drawRoundedRect(ctx, left, top, w, h, 30);
  ctx.fillStyle = "#040a11";
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = "rgba(200, 255, 0, 0.50)";
  ctx.stroke();

  // Header
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = MH_COLORS.switch;
  ctx.font = `900 44px ${CR_FONT}`;
  ctx.fillText(`FINAL RESULT · ${formatInt(trace.totalGames)} GAMES`, cx, top + 62);

  ctx.fillStyle = CR_COLORS.muted;
  ctx.font = `600 30px ${CR_FONT}`;
  ctx.fillText(`Seeded run (seed ${formatInt(trace.seed)}) · every count exact`, cx, top + 112);

  // Two bold strategy result cards
  const boxX = left + 36;
  const boxW = w - 72; // 916
  const boxH = 212;
  const barX = boxX + 28;
  const barW = boxW - 56; // 860

  const drawHeroResult = (
    baseBoxY: number,
    delay: number,
    title: string,
    theoryBadge: string,
    wins: number,
    accent: string,
    tintBg: string,
    tintBorder: string,
  ) => {
    const t = local - delay;
    if (t < 0) return;
    const a = easeOutCubic(t / 12);
    const barGrow = easeOutCubic(t / 22);
    const rate = wins / trace.totalGames;
    const boxY = baseBoxY + (1 - a) * 18;

    ctx.save();
    ctx.globalAlpha = appear * a;

    drawRoundedRect(ctx, boxX, boxY, boxW, boxH, 24);
    ctx.fillStyle = tintBg;
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = tintBorder;
    ctx.stroke();

    // Top row: Strategy title + theory badge on left, exact win count on right
    ctx.textAlign = "left";
    ctx.font = `800 36px ${CR_FONT}`;
    ctx.fillStyle = accent;
    ctx.fillText(title, barX, boxY + 46);
    const tw = ctx.measureText(title).width;

    // Small theory pill right beside title
    ctx.font = `800 30px ${CR_FONT}`;
    const bW = ctx.measureText(theoryBadge).width + 28;
    drawRoundedRect(ctx, barX + tw + 18, boxY + 26, bW, 40, 20);
    ctx.fillStyle = "rgba(3, 8, 10, 0.72)";
    ctx.fill();
    ctx.strokeStyle = tintBorder;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.textAlign = "center";
    ctx.fillStyle = CR_COLORS.ink;
    ctx.fillText(theoryBadge, barX + tw + 18 + bW / 2, boxY + 47);

    // Huge exact percentage (2 decimals!)
    ctx.textAlign = "left";
    ctx.font = `900 76px ${CR_FONT}`;
    ctx.fillStyle = accent;
    ctx.fillText(formatPct(wins, trace.totalGames, 2), barX, boxY + 114);

    // Exact win count on right
    ctx.textAlign = "right";
    ctx.font = `800 40px ${CR_FONT}`;
    ctx.fillStyle = CR_COLORS.ink;
    ctx.fillText(`${formatInt(wins)} wins`, barX + barW, boxY + 108);
    ctx.font = `600 30px ${CR_FONT}`;
    ctx.fillStyle = CR_COLORS.muted;
    ctx.fillText(`out of ${formatInt(trace.totalGames)}`, barX + barW, boxY + 146);

    // Bar with 50% vertical mark
    const ty = boxY + 168;
    drawRoundedRect(ctx, barX, ty, barW, 24, 12);
    ctx.fillStyle = "rgba(158, 178, 196, 0.16)";
    ctx.fill();

    drawRoundedRect(ctx, barX, ty, Math.max(24, barW * rate * barGrow), 24, 12);
    ctx.fillStyle = accent;
    ctx.fill();

    // 50% tick notch
    ctx.strokeStyle = "rgba(244, 247, 250, 0.85)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(barX + barW * 0.5, ty - 6);
    ctx.lineTo(barX + barW * 0.5, ty + 30);
    ctx.stroke();

    ctx.restore();
  };

  drawHeroResult(
    top + 152,
    8,
    "ALWAYS SWITCH",
    "≈ 2/3",
    trace.finalSwitchWins,
    MH_COLORS.switch,
    "rgba(200, 255, 0, 0.08)",
    "rgba(200, 255, 0, 0.45)",
  );

  drawHeroResult(
    top + 388,
    20,
    "ALWAYS STAY",
    "≈ 1/3",
    trace.finalStayWins,
    MH_COLORS.stay,
    "rgba(251, 113, 133, 0.08)",
    "rgba(251, 113, 133, 0.42)",
  );

  // Visual "Why?" mini diagram (Goat, Goat, Car + true ratio line)
  const whyDelay = 36;
  if (local >= whyDelay) {
    const a = easeOutCubic((local - whyDelay) / 14);
    const wy = top + 628 + (1 - a) * 16;
    const wh = 318;
    ctx.save();
    ctx.globalAlpha = appear * a;

    drawRoundedRect(ctx, boxX, wy, boxW, wh, 24);
    ctx.fillStyle = "rgba(11, 21, 32, 0.92)";
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = CR_COLORS.border;
    ctx.stroke();

    // Grouped visual: [GOAT GOAT]  ——→  [CAR]
    const iconY = wy + 92;
    const iconSize = 110;
    const animPhase = (view.frame / MONTY_FPS) * 3.5;
    const goat1X = cx - 240;
    const goat2X = cx - 90;
    const carX = cx + 225;
    drawGoat(ctx, goat1X, iconY, iconSize, animPhase);
    drawGoat(ctx, goat2X, iconY, iconSize, animPhase + 1.4);
    drawCar(ctx, carX, iconY, iconSize, animPhase);

    // Coral bracket cleanly grouping the two goats (2/3 first picks)
    ctx.strokeStyle = "rgba(251, 113, 133, 0.62)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(goat1X - 62, iconY + 60);
    ctx.lineTo(goat1X - 62, iconY + 72);
    ctx.lineTo(goat2X + 62, iconY + 72);
    ctx.lineTo(goat2X + 62, iconY + 60);
    ctx.stroke();

    // Generous lime arrow pointing from the grouped goats to the golden car
    ctx.strokeStyle = MH_COLORS.switch;
    ctx.lineWidth = 4;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(cx + 12, iconY);
    ctx.lineTo(cx + 122, iconY);
    ctx.lineTo(cx + 106, iconY - 12);
    ctx.moveTo(cx + 122, iconY);
    ctx.lineTo(cx + 106, iconY + 12);
    ctx.stroke();

    ctx.textAlign = "center";
    ctx.font = `800 35px ${CR_FONT}`;
    ctx.fillStyle = CR_COLORS.ink;
    ctx.fillText("2 in 3 first picks hit a goat → switch wins", cx, wy + 222);

    const ratio = (trace.finalSwitchWins / Math.max(1, trace.finalStayWins)).toFixed(2);
    ctx.font = `800 34px ${CR_FONT}`;
    ctx.fillStyle = MH_COLORS.switch;
    ctx.fillText(`Switching won ${ratio}× as often in this run`, cx, wy + 272);
    ctx.restore();
  }

  // Closing punchline: "Still think it is 50/50?"
  const punchDelay = 64;
  if (local >= punchDelay) {
    const a = easeOutCubic((local - punchDelay) / 14);
    const py = top + 986 + (1 - a) * 18;
    const ph = 248;
    const pcy = py + ph / 2;
    ctx.save();
    ctx.globalAlpha = appear * a;

    // Soft ambient lime glow behind punchline box
    drawRoundedRect(ctx, boxX, py, boxW, ph, 28);
    ctx.fillStyle = "rgba(8, 18, 26, 0.98)";
    ctx.shadowColor = "rgba(200, 255, 0, 0.25)";
    ctx.shadowBlur = 28;
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.lineWidth = 3;
    ctx.strokeStyle = MH_COLORS.switch;
    ctx.stroke();

    // Single punchy centered line: "Still think it is 50/50?"
    const lead = "Still think it is ";
    const end = "50/50?";
    const px = fitFont(ctx, lead + end, 900, 62, boxW - 60);
    ctx.font = `900 ${px}px ${CR_FONT}`;
    const wLead = ctx.measureText(lead).width;
    const wAll = ctx.measureText(lead + end).width;
    const x0 = cx - wAll / 2;
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillStyle = CR_COLORS.ink;
    ctx.fillText(lead, x0, pcy - 24);
    ctx.fillStyle = MH_COLORS.switch;
    ctx.fillText(end, x0 + wLead, pcy - 24);

    // Clean subtitle
    ctx.textAlign = "center";
    ctx.font = `700 34px ${CR_FONT}`;
    ctx.fillStyle = CR_COLORS.muted;
    ctx.fillText("Always switch doors.", cx, pcy + 48);
    ctx.restore();
  }

  ctx.restore();
}

/** Paint one 1080 x 1920 frame of the Monty Hall 10,000 simulation. */
export function paintMontyHall(ctx: CanvasRenderingContext2D, trace: MontyHallTrace, frame: number): void {
  const view = frameViewAt(trace, frame);

  // Subtle backdrop pulse shifts toward lime as Switch dominates
  const accentRgb = view.completedGames >= 100 || frame >= HYPER_END_FRAME ? "200, 255, 0" : "56, 189, 248";
  paintCodeReelBackdrop(ctx, frame * 2, accentRgb);

  paintHeader(ctx);

  // Keep live simulation underneath while final card fades in
  const cardOpaque = frame >= CARD_START_FRAME + 16;
  if (!cardOpaque) {
    paintStatusRow(ctx, view, trace);
    paintStage(ctx, trace, view);
    paintWinBars(ctx, view);
    paintConvergenceChart(ctx, trace, view);
  }

  if (frame >= CARD_START_FRAME) {
    paintFinalCard(ctx, trace, view);
  }
}
