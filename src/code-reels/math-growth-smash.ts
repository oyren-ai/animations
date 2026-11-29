import { VIDEO } from "../settings.ts";
import { mulberry32 } from "../shared/prng.ts";
import { addBellPing, addImpactBoom, addMechanicalTick, addPayoffChord, createStereoCanvas, finalizeCodeReelWav } from "./audio.ts";
import {
  clamp01,
  CODE_REEL_LAYOUT,
  CR_COLORS,
  CR_FONT,
  CR_MONO,
  CR_SYNTAX,
  drawRoundedRect,
  paintCodeReelBackdrop,
  paintCodeReelHeader,
  paintLiveCodeCard,
  paintPayoffBanner,
} from "./chrome.ts";
import type { CodeLine, CodeReelAudioResult, CodeReelModule, CodeReelSpec } from "./types.ts";

const SMASH_SEED = 20261130;
const SWARM_COUNT = 64;
const SWARM_DMG = 250;
const FLOOR_HPS: readonly number[] = [5_000, 50_000, 500_000, 5_000_000, 25_000_000, 100_000_000];
const FLOOR_LABELS: readonly string[] = ["5K", "50K", "500K", "5M", "25M", "100M"];

const SHAFT_W = 458;
const SHAFT_GAP = 44;
const LEFT_X = CODE_REEL_LAYOUT.stageLeft;
const RIGHT_X = LEFT_X + SHAFT_W + SHAFT_GAP;
const SHAFT_TOP = CODE_REEL_LAYOUT.stageTop + 14;
const SHAFT_BOTTOM = CODE_REEL_LAYOUT.stageBottom - 10;
const SHAFT_H = SHAFT_BOTTOM - SHAFT_TOP;
const FLOOR_BAND_H = Math.floor((SHAFT_H - 180) / FLOOR_HPS.length);
const FLOOR_START_Y = SHAFT_TOP + 180;

const SUBSTEPS = 4;
const DT = 1 / (VIDEO.fps * SUBSTEPS);
const HOLD_FRAMES = VIDEO.fps * 3.2;

const CODE_LINES: readonly CodeLine[] = [
  {
    tokens: [
      { text: "function ", color: CR_SYNTAX.kw },
      { text: "onFloorBounce", color: CR_SYNTAX.fn },
      { text: "(orb, floor) {", color: CR_SYNTAX.ident },
    ],
  },
  {
    tokens: [
      { text: "  const ", color: CR_SYNTAX.kw },
      { text: "next = orb.a + orb.b;", color: CR_SYNTAX.ident },
      { text: " // Fibonacci!", color: CR_SYNTAX.comment },
    ],
  },
  {
    tokens: [
      { text: "  orb.a = orb.b; orb.b = next;", color: CR_SYNTAX.ident },
    ],
  },
  {
    tokens: [
      { text: "  floor.hp = ", color: CR_SYNTAX.ident },
      { text: "Math.max", color: CR_SYNTAX.fn },
      { text: "(0, floor.hp - next);", color: CR_SYNTAX.ident },
    ],
  },
  {
    tokens: [
      { text: "  if (floor.hp === ", color: CR_SYNTAX.kw },
      { text: "0", color: CR_SYNTAX.num },
      { text: ") ", color: CR_SYNTAX.ident },
      { text: "shatterFloor", color: CR_SYNTAX.fn },
      { text: "(floor);", color: CR_SYNTAX.ident },
    ],
  },
  {
    tokens: [
      { text: "}", color: CR_SYNTAX.ident },
      { text: " // Left swarm: 64 orbs × 250 fixed dmg", color: CR_SYNTAX.comment },
    ],
  },
];

export interface SmashImpactEvent {
  readonly frame: number;
  readonly side: "left" | "right";
  readonly damage: number;
  readonly floorIndex: number;
  readonly shattered: boolean;
  readonly hitCount: number;
}

export interface SmashFrameSnapshot {
  readonly leftFloorIdx: number;
  readonly leftFloorHp: number;
  readonly rightFloorIdx: number;
  readonly rightFloorHp: number;
  readonly rightHits: number;
  readonly rightNextDmg: number;
  readonly rightOrbX: number;
  readonly rightOrbY: number;
  readonly leftSampleX: Float32Array;
  readonly leftSampleY: Float32Array;
  readonly rightFlash: number;
  readonly leftFlash: number;
  readonly lastRightDmg: number;
}

export interface MathSmashTrace {
  readonly frames: readonly SmashFrameSnapshot[];
  readonly events: readonly SmashImpactEvent[];
  readonly leftBreakFrames: readonly number[];
  readonly rightBreakFrames: readonly number[];
  readonly winFrame: number;
  readonly winner: "left" | "right";
  readonly totalFrames: number;
}

function floorTopY(idx: number): number {
  return FLOOR_START_Y + idx * FLOOR_BAND_H;
}

let cachedSmashTrace: MathSmashTrace | null = null;

export function simulateMathSmash(): MathSmashTrace {
  if (cachedSmashTrace) return cachedSmashTrace;

  const rand = mulberry32(SMASH_SEED);

  // Left swarm state
  const leftBalls = Array.from({ length: SWARM_COUNT }, (_, i) => ({
    x: 24 + ((i % 8) + 0.5) * ((SHAFT_W - 48) / 8) + (rand() - 0.5) * 14,
    y: 26 + Math.floor(i / 8) * 16 + (rand() - 0.5) * 6,
    vx: (rand() - 0.5) * 320,
    vy: 80 + rand() * 160,
    r: 8.5,
  }));
  let leftFloorIdx = 0;
  let leftFloorHp = FLOOR_HPS[0];
  let leftHits = 0;
  let leftFlash = 0;

  // Right Fibonacci orb state: tuned bounce height so Hit #40 (102,334,155) lands around ~24.5 s
  const rightOrb = {
    x: SHAFT_W * 0.5,
    y: 52,
    vx: 168,
    vy: 0,
    r: 22,
  };
  let rightFloorIdx = 0;
  let rightFloorHp = FLOOR_HPS[0];
  let fibA = 0;
  let fibB = 1;
  let rightHits = 0;
  let rightFlash = 0;
  let lastRightDmg = 1;

  const events: SmashImpactEvent[] = [];
  const leftBreakFrames: number[] = [];
  const rightBreakFrames: number[] = [];
  const frames: SmashFrameSnapshot[] = [];

  const leftGravity = 920;
  const leftBounceVy = -410;
  // Crisp ~0.61 s per Fibonacci bounce -> 40 bounces ~ 24.4 s!
  const rightGravity = 1650;
  const rightBounceVy = -505;

  let winFrame = -1;
  let winner: "left" | "right" = "right";
  const maxFrames = VIDEO.fps * 32;

  for (let frame = 0; frame < maxFrames; frame++) {
    if (winFrame >= 0 && frame >= winFrame + HOLD_FRAMES) break;

    leftFlash = Math.max(0, leftFlash - 0.08);
    rightFlash = Math.max(0, rightFlash - 0.06);

    for (let s = 0; s < SUBSTEPS; s++) {
      // Simulate left swarm
      if (leftFloorIdx < FLOOR_HPS.length) {
        const floorY = floorTopY(leftFloorIdx) - SHAFT_TOP;
        for (const b of leftBalls) {
          b.vy += leftGravity * DT;
          b.x += b.vx * DT;
          b.y += b.vy * DT;
          if (b.x < b.r + 8) {
            b.x = b.r + 8;
            b.vx = Math.abs(b.vx);
          } else if (b.x > SHAFT_W - b.r - 8) {
            b.x = SHAFT_W - b.r - 8;
            b.vx = -Math.abs(b.vx);
          }
          if (b.y < b.r + 8) {
            b.y = b.r + 8;
            b.vy = Math.abs(b.vy) * 0.7;
          }
          if (b.y + b.r >= floorY) {
            b.y = floorY - b.r;
            b.vy = leftBounceVy * (0.86 + rand() * 0.28);
            leftHits++;
            leftFloorHp -= SWARM_DMG;
            leftFlash = Math.min(1, leftFlash + 0.14);
            if (leftFloorHp <= 0) {
              events.push({
                frame,
                side: "left",
                damage: SWARM_DMG,
                floorIndex: leftFloorIdx,
                shattered: true,
                hitCount: leftHits,
              });
              leftBreakFrames.push(frame);
              leftFloorIdx++;
              leftFloorHp = leftFloorIdx < FLOOR_HPS.length ? FLOOR_HPS[leftFloorIdx] : 0;
              leftFlash = 1;
              if (leftFloorIdx >= FLOOR_HPS.length && winFrame < 0) {
                winFrame = frame;
                winner = "left";
              }
              break;
            } else if (leftHits % 9 === 0) {
              events.push({
                frame,
                side: "left",
                damage: SWARM_DMG,
                floorIndex: leftFloorIdx,
                shattered: false,
                hitCount: leftHits,
              });
            }
          }
        }
      }

      // Simulate right Fibonacci orb
      if (rightFloorIdx < FLOOR_HPS.length) {
        const floorY = floorTopY(rightFloorIdx) - SHAFT_TOP;
        rightOrb.vy += rightGravity * DT;
        rightOrb.x += rightOrb.vx * DT;
        rightOrb.y += rightOrb.vy * DT;

        if (rightOrb.x < rightOrb.r + 12) {
          rightOrb.x = rightOrb.r + 12;
          rightOrb.vx = Math.abs(rightOrb.vx);
        } else if (rightOrb.x > SHAFT_W - rightOrb.r - 12) {
          rightOrb.x = SHAFT_W - rightOrb.r - 12;
          rightOrb.vx = -Math.abs(rightOrb.vx);
        }
        if (rightOrb.y < rightOrb.r + 10) {
          rightOrb.y = rightOrb.r + 10;
          rightOrb.vy = Math.abs(rightOrb.vy) * 0.65;
        }
        if (rightOrb.y + rightOrb.r >= floorY) {
          rightOrb.y = floorY - rightOrb.r;
          rightOrb.vy = rightBounceVy;
          rightHits++;
          const dmg = rightHits === 1 ? 1 : fibA + fibB;
          if (rightHits > 1) {
            fibA = fibB;
            fibB = dmg;
          }
          lastRightDmg = dmg;
          rightFloorHp -= dmg;
          rightFlash = 1;

          const shattered = rightFloorHp <= 0;
          events.push({
            frame,
            side: "right",
            damage: dmg,
            floorIndex: rightFloorIdx,
            shattered,
            hitCount: rightHits,
          });
          if (shattered) {
            rightBreakFrames.push(frame);
            rightFloorIdx++;
            rightFloorHp = rightFloorIdx < FLOOR_HPS.length ? FLOOR_HPS[rightFloorIdx] : 0;
            // Drop slightly quicker onto the newly revealed vault floor
            rightOrb.vy = -260;
            if (rightFloorIdx >= FLOOR_HPS.length && winFrame < 0) {
              winFrame = frame;
              winner = "right";
            }
          }
        }
      } else {
        // Post-victory celebratory hover inside clear bottom chamber
        rightOrb.x += rightOrb.vx * DT * 0.6;
        if (rightOrb.x < rightOrb.r + 24) rightOrb.vx = Math.abs(rightOrb.vx);
        if (rightOrb.x > SHAFT_W - rightOrb.r - 24) rightOrb.vx = -Math.abs(rightOrb.vx);
        const targetY = SHAFT_H - 96 + Math.sin(frame * 0.14) * 24;
        rightOrb.y += (targetY - rightOrb.y) * 0.08;
      }
    }

    const sx = new Float32Array(SWARM_COUNT);
    const sy = new Float32Array(SWARM_COUNT);
    for (let i = 0; i < SWARM_COUNT; i++) {
      sx[i] = leftBalls[i].x;
      sy[i] = leftBalls[i].y;
    }

    frames.push({
      leftFloorIdx,
      leftFloorHp: Math.max(0, leftFloorHp),
      rightFloorIdx,
      rightFloorHp: Math.max(0, rightFloorHp),
      rightHits,
      rightNextDmg: rightHits === 0 ? 1 : fibA + fibB,
      rightOrbX: rightOrb.x,
      rightOrbY: rightOrb.y,
      leftSampleX: sx,
      leftSampleY: sy,
      rightFlash,
      leftFlash,
      lastRightDmg,
    });
  }

  if (winFrame < 0) winFrame = frames.length - 1;
  cachedSmashTrace = {
    frames,
    events,
    leftBreakFrames,
    rightBreakFrames,
    winFrame,
    winner,
    totalFrames: frames.length,
  };
  return cachedSmashTrace;
}

const initialSmash = simulateMathSmash();

export const MATH_SMASH_SPEC: CodeReelSpec = {
  id: "MathGrowthSmash",
  slug: "code-reel-math-smash",
  title: "64× Swarm vs 1 Fibonacci Orb",
  sourcePath: "src/code-reels/math-growth-smash.ts",
  questionPrefix: "64× SWARM vs FIBONACCI:",
  questionHighlight: "WHO SMASHES 100M?",
  ruleLine: "Left: 64 orbs × 250 dmg · Right: 1 orb whose damage = Fib(hits)",
  seed: SMASH_SEED,
  totalFrames: initialSmash.totalFrames,
  payoffFrame: initialSmash.winFrame,
  holdFrames: HOLD_FRAMES,
};

function formatCompact(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(n >= 10_000_000 ? 1 : 2)}M`;
  if (n >= 10_000) return `${Math.round(n / 1_000)}K`;
  return Math.round(n).toLocaleString("en-US");
}

function paintShaft(
  ctx: CanvasRenderingContext2D,
  x: number,
  label: string,
  sub: string,
  accent: string,
  floorIdx: number,
  floorHp: number,
  flash: number,
  isWinner: boolean,
): void {
  ctx.save();
  drawRoundedRect(ctx, x, SHAFT_TOP, SHAFT_W, SHAFT_H, 20);
  ctx.fillStyle = "rgba(7, 14, 22, 0.94)";
  ctx.fill();
  ctx.lineWidth = isWinner ? 3.5 : 2;
  ctx.strokeStyle = isWinner ? accent : "rgba(158, 178, 196, 0.24)";
  ctx.stroke();

  // Header strip inside shaft
  ctx.save();
  drawRoundedRect(ctx, x, SHAFT_TOP, SHAFT_W, SHAFT_H, 20);
  ctx.clip();
  ctx.fillStyle = "rgba(14, 24, 36, 0.92)";
  ctx.fillRect(x, SHAFT_TOP, SHAFT_W, 70);

  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  ctx.font = `900 22px ${CR_FONT}`;
  ctx.fillStyle = accent;
  ctx.fillText(label, x + 18, SHAFT_TOP + 24);

  ctx.font = `600 17px ${CR_MONO}`;
  ctx.fillStyle = CR_COLORS.muted;
  ctx.fillText(sub, x + 18, SHAFT_TOP + 51);

  ctx.textAlign = "right";
  ctx.font = `800 20px ${CR_MONO}`;
  ctx.fillStyle = floorIdx >= FLOOR_HPS.length ? accent : CR_COLORS.ink;
  ctx.fillText(
    floorIdx >= FLOOR_HPS.length ? "CLEARED!" : `FLOOR ${floorIdx + 1}/6`,
    x + SHAFT_W - 18,
    SHAFT_TOP + 35,
  );

  // Faint architectural ghost slots for shattered floors so progress reads immediately
  for (let i = 0; i < Math.min(floorIdx, FLOOR_HPS.length); i++) {
    const fy = floorTopY(i);
    const barH = FLOOR_BAND_H - 12;
    ctx.save();
    ctx.setLineDash([6, 6]);
    drawRoundedRect(ctx, x + 12, fy, SHAFT_W - 24, barH, 12);
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = "rgba(158, 178, 196, 0.14)";
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = `700 16px ${CR_MONO}`;
    ctx.fillStyle = "rgba(158, 178, 196, 0.22)";
    ctx.fillText(`${FLOOR_LABELS[i]} SHATTERED ✓`, x + SHAFT_W / 2, fy + barH / 2);
    ctx.restore();
  }

  // Draw remaining armored vault floors
  for (let i = floorIdx; i < FLOOR_HPS.length; i++) {
    const fy = floorTopY(i);
    const maxHp = FLOOR_HPS[i];
    const hp = i === floorIdx ? floorHp : maxHp;
    const ratio = clamp01(hp / maxHp);
    const isActive = i === floorIdx;
    const barH = FLOOR_BAND_H - 12;

    // Backing armor slab
    drawRoundedRect(ctx, x + 12, fy, SHAFT_W - 24, barH, 12);
    ctx.fillStyle = isActive ? "rgba(22, 34, 48, 0.96)" : "rgba(13, 21, 31, 0.9)";
    ctx.fill();

    // Remaining HP fill
    ctx.save();
    drawRoundedRect(ctx, x + 12, fy, SHAFT_W - 24, barH, 12);
    ctx.clip();
    ctx.fillStyle = isActive
      ? accent === CR_COLORS.cyan
        ? "rgba(56, 189, 248, 0.34)"
        : "rgba(200, 255, 0, 0.32)"
      : "rgba(158, 178, 196, 0.14)";
    ctx.fillRect(x + 12, fy, (SHAFT_W - 24) * ratio, barH);
    if (isActive && flash > 0.05) {
      ctx.fillStyle = `rgba(255, 255, 255, ${(flash * 0.24).toFixed(3)})`;
      ctx.fillRect(x + 12, fy, SHAFT_W - 24, barH);
    }
    ctx.restore();

    drawRoundedRect(ctx, x + 12, fy, SHAFT_W - 24, barH, 12);
    ctx.lineWidth = isActive ? 2.5 : 1.5;
    ctx.strokeStyle = isActive ? accent : "rgba(158, 178, 196, 0.2)";
    ctx.stroke();

    // Floor HP label
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = `800 ${isActive ? 28 : 22}px ${CR_MONO}`;
    ctx.fillStyle = isActive ? CR_COLORS.ink : CR_COLORS.muted;
    ctx.fillText(isActive ? Math.ceil(hp).toLocaleString("en-US") : FLOOR_LABELS[i], x + SHAFT_W / 2, fy + barH / 2);
  }

  ctx.restore();
  ctx.restore();
}

export function paintMathSmash(ctx: CanvasRenderingContext2D, trace: MathSmashTrace, frame: number): void {
  const f = Math.min(frame, trace.frames.length - 1);
  const snap = trace.frames[f];
  const won = f >= trace.winFrame;

  paintCodeReelBackdrop(ctx, f, "200, 255, 0");
  paintCodeReelHeader(
    ctx,
    MATH_SMASH_SPEC.questionPrefix,
    MATH_SMASH_SPEC.questionHighlight,
    MATH_SMASH_SPEC.ruleLine,
  );

  // Top telemetry comparison bar
  ctx.save();
  drawRoundedRect(ctx, 60, CODE_REEL_LAYOUT.hudTop + 6, 960, 68, 18);
  ctx.fillStyle = "rgba(8, 16, 24, 0.92)";
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = CR_COLORS.border;
  ctx.stroke();

  const hudY = CODE_REEL_LAYOUT.hudTop + 40;
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  ctx.font = `800 22px ${CR_MONO}`;
  ctx.fillStyle = CR_COLORS.cyan;
  ctx.fillText(`SWARM: FLOOR ${Math.min(6, snap.leftFloorIdx + 1)}/6 · 250/hit`, 86, hudY);

  ctx.textAlign = "right";
  ctx.fillStyle = CR_COLORS.lime;
  ctx.fillText(
    `FIB HIT #${snap.rightHits} · DMG ${formatCompact(snap.lastRightDmg)}`,
    994,
    hudY,
  );
  ctx.restore();

  // Twin shafts
  paintShaft(
    ctx,
    LEFT_X,
    "64× LINEAR SWARM",
    "fixed 250 dmg / bounce",
    CR_COLORS.cyan,
    snap.leftFloorIdx,
    snap.leftFloorHp,
    snap.leftFlash,
    won && trace.winner === "left",
  );
  paintShaft(
    ctx,
    RIGHT_X,
    "1 FIBONACCI ORB",
    `next strike: ${formatCompact(snap.rightNextDmg)}`,
    CR_COLORS.lime,
    snap.rightFloorIdx,
    snap.rightFloorHp,
    snap.rightFlash,
    won && trace.winner === "right",
  );

  // Draw Left 64 swarm orbs
  ctx.save();
  ctx.fillStyle = CR_COLORS.cyan;
  for (let i = 0; i < SWARM_COUNT; i++) {
    const bx = LEFT_X + snap.leftSampleX[i];
    const by = SHAFT_TOP + snap.leftSampleY[i];
    ctx.beginPath();
    ctx.arc(bx, by, 8.2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Draw Right Fibonacci orb comet trail (past 10 frames) + glowing orb + strike label
  ctx.save();
  const power01 = clamp01(Math.log10(Math.max(1, snap.lastRightDmg)) / 8);
  const orbR = 22 + power01 * 12;
  const ox = RIGHT_X + snap.rightOrbX;
  const oy = SHAFT_TOP + snap.rightOrbY;

  for (let back = 10; back >= 1; back--) {
    const pf = Math.max(0, f - back);
    const ps = trace.frames[pf];
    const alpha = (1 - back / 11) * (0.28 + 0.3 * power01);
    ctx.beginPath();
    ctx.arc(RIGHT_X + ps.rightOrbX, SHAFT_TOP + ps.rightOrbY, orbR * (1 - back * 0.06), 0, Math.PI * 2);
    ctx.fillStyle = power01 > 0.65 ? `rgba(251, 191, 36, ${alpha.toFixed(3)})` : `rgba(200, 255, 0, ${alpha.toFixed(3)})`;
    ctx.fill();
  }

  // Impact shockwave ring on right shaft
  if (snap.rightFlash > 0.08) {
    const ringR = orbR + (1 - snap.rightFlash) * (65 + power01 * 110);
    ctx.beginPath();
    ctx.arc(ox, oy, ringR, 0, Math.PI * 2);
    ctx.lineWidth = 3 + power01 * 4;
    ctx.strokeStyle = power01 > 0.65 ? CR_COLORS.amber : CR_COLORS.lime;
    ctx.globalAlpha = snap.rightFlash * 0.85;
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  // Fibonacci orb body
  const orbGrad = ctx.createRadialGradient(ox - 5, oy - 5, 3, ox, oy, orbR);
  orbGrad.addColorStop(0, "#ffffff");
  orbGrad.addColorStop(0.45, power01 > 0.72 ? CR_COLORS.amber : CR_COLORS.lime);
  orbGrad.addColorStop(1, power01 > 0.72 ? "#ea580c" : "#65a30d");
  ctx.beginPath();
  ctx.arc(ox, oy, orbR, 0, Math.PI * 2);
  ctx.fillStyle = orbGrad;
  ctx.shadowColor = power01 > 0.72 ? CR_COLORS.amber : CR_COLORS.lime;
  ctx.shadowBlur = 18 + power01 * 24;
  ctx.fill();
  ctx.shadowBlur = 0;

  // Floating strike value right above the Fibonacci orb (clamped safely inside shaft bezel)
  if (snap.rightHits > 0) {
    const clampedLabelX = Math.max(RIGHT_X + 74, Math.min(RIGHT_X + SHAFT_W - 74, ox));
    ctx.textAlign = "center";
    ctx.textBaseline = "bottom";
    ctx.font = `900 ${20 + Math.round(power01 * 10)}px ${CR_MONO}`;
    ctx.fillStyle = power01 > 0.72 ? CR_COLORS.amber : CR_COLORS.lime;
    ctx.fillText(`+${formatCompact(snap.lastRightDmg)}`, clampedLabelX, oy - orbR - 10);
  }
  ctx.restore();

  // Highlight active line in live code strip
  const recentShatter = trace.rightBreakFrames.some((bf) => f >= bf && f <= bf + 22);
  const activeLine = recentShatter ? 4 : snap.rightFlash > 0.55 ? 1 : 3;
  paintLiveCodeCard(ctx, {
    sourcePath: MATH_SMASH_SPEC.sourcePath,
    lines: CODE_LINES,
    activeLine,
    activeColor: recentShatter ? CR_COLORS.amber : CR_COLORS.lime,
    liveBadge: `fib(${snap.rightHits}) = ${formatCompact(snap.lastRightDmg)}`,
  });

  if (won) {
    paintPayoffBanner(
      ctx,
      `FIBONACCI WINS · HIT #${snap.rightHits}`,
      `Final strike: ${snap.lastRightDmg.toLocaleString("en-US")} dmg cleaved the 100M vault`,
      CR_COLORS.lime,
      (f - trace.winFrame) / 22,
    );
  }
}

export function synthesizeMathSmashAudio(trace: MathSmashTrace): CodeReelAudioResult {
  const buf = createStereoCanvas(trace.totalFrames);
  let lastLeftSec = -1;

  for (const ev of trace.events) {
    const tSec = ev.frame / VIDEO.fps;
    if (ev.side === "left") {
      if (ev.shattered) {
        addImpactBoom(buf, tSec, 220, 62, 0.34, -0.55, 0.36);
        addBellPing(buf, tSec, 523.25 + ev.floorIndex * 70, 0.16, -0.55, 0.25);
      } else if (tSec - lastLeftSec >= 0.085) {
        lastLeftSec = tSec;
        addMechanicalTick(buf, tSec, 680 + (ev.hitCount % 7) * 55, 0.08, -0.55);
      }
    } else {
      const power = clamp01(Math.log10(Math.max(1, ev.damage)) / 8);
      const pitch = 220 * 2 ** (power * 1.85);
      addBellPing(buf, tSec, pitch, 0.14 + 0.14 * power, 0.55, 0.22 + 0.16 * power);
      if (power > 0.45) {
        addImpactBoom(buf, tSec, 130 + 60 * power, 42, 0.16 + 0.24 * power, 0.55, 0.32);
      }
      if (ev.shattered) {
        addImpactBoom(buf, tSec, 180, 38, 0.46, 0.45, 0.55);
        addPayoffChord(buf, tSec, [329.63, 440, 659.25], 0.22, 0.9);
      }
    }
  }

  addPayoffChord(buf, trace.winFrame / VIDEO.fps, [261.63, 329.63, 392.0, 523.25, 659.25], 0.34, 2.4);
  return finalizeCodeReelWav(buf);
}

export const MATH_SMASH_REEL: CodeReelModule<MathSmashTrace> = {
  spec: MATH_SMASH_SPEC,
  simulate: simulateMathSmash,
  paint: paintMathSmash,
  synthesizeAudio: synthesizeMathSmashAudio,
};
