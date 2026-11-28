import { OYREN_END_CARD_FRAMES } from "../brand/OyrenBrand.tsx";
import {
  addBell,
  addBoom,
  addRiser,
  addSoftPad,
  addThud,
  addTick,
  addWhoosh,
  finishHitAudio,
  newHitBuffer,
  noteHz,
  PENTATONIC_MAJOR,
  scaleMidi,
  thinEvents,
} from "../hits/voices.ts";
import {
  clamp,
  clamp01,
  createMulberry32,
  paintPayoffBanner,
  paintSetPieceBackdrop,
  paintSetPieceChrome,
  SETPIECE_LAYOUT,
  SP_COLORS,
} from "./chrome.ts";
import type { SetPieceAudioResult, SetPieceModule, SetPieceSpec } from "./types.ts";

/**
 * SetPieceMarbleVault — "1,000 MARBLES: WILL THEY FILL THE VAULT?"
 *
 * Tall Swiss-style marble multiplier machine centred on x = 540:
 * - Top chrome drop chute opens at t = 0.20 s and releases Marble #1.
 * - Marbles cascade through 6 staggered rows of gleaming chrome bumper pins (39 pins) and 3
 *   oscillating glowing x2 prism splitter gates.
 * - Reaching the bottom funnels marbles into the rising glowing Oyren-lime Vault Reservoir
 *   while two visible side glass pneumatic return lift tubes carry marbles smoothly back up
 *   to the top intake elbows so circulation escalates organically until 1,000 marbles fill the vault!
 */

const FPS = SETPIECE_LAYOUT.fps;
const SUBSTEPS = 4;
const DT = 1 / (FPS * SUBSTEPS);
const HOLD_FRAMES = 210; // 3.5 s payoff celebration hold
const TARGET_VAULT = 1000;
const MAX_FLYING = 72;
const MAX_LIFT = 28; // up to 14 per glass lift tube
const CX = SETPIECE_LAYOUT.centerX;

const CHAMBER = {
  left: 196,
  right: 884,
  top: 504,
  vaultTop: 1336,
  bottom: 1528,
  leftTubeX: 144,
  rightTubeX: 936,
  tubeW: 40,
} as const;

const MARBLE_R = 9.5;
const PIN_R = 11.5;
const GRAVITY = 1280;
const DROP_FRAME = 12; // 0.20 s

export const MARBLE_VAULT_SEED = 20261215;

export interface BumperPin {
  readonly id: number;
  readonly x: number;
  readonly y: number;
  readonly row: number;
}

function buildPins(): readonly BumperPin[] {
  const pins: BumperPin[] = [];
  let id = 0;
  const rows = [
    { y: 618, cols: 5 },
    { y: 730, cols: 6 },
    { y: 842, cols: 5 },
    { y: 954, cols: 6 },
    { y: 1066, cols: 5 },
    { y: 1178, cols: 6 },
  ];
  for (let r = 0; r < rows.length; r++) {
    const { y, cols } = rows[r];
    const span = cols === 6 ? 540 : 450;
    for (let c = 0; c < cols; c++) {
      const u = cols === 1 ? 0.5 : c / (cols - 1);
      const x = CX - span * 0.5 + u * span;
      pins.push({ id: id++, x, y, row: r });
    }
  }
  return pins;
}

export const MARBLE_PINS: readonly BumperPin[] = buildPins();

interface GateDef {
  readonly y: number;
  readonly halfW: number;
  readonly ampX: number;
  readonly omega: number;
  readonly phase: number;
  readonly color: string;
}

const SPLITTER_GATES: readonly GateDef[] = [
  { y: 676, halfW: 78, ampX: 165, omega: 1.45, phase: 0.2, color: "#38bdf8" },
  { y: 900, halfW: 78, ampX: 180, omega: -1.75, phase: 1.8, color: "#a78bfa" },
  { y: 1122, halfW: 82, ampX: 170, omega: 2.05, phase: 3.4, color: "#c8ff00" },
];

export interface PinPingEvent {
  readonly frame: number;
  readonly t: number;
  readonly pinId: number;
  readonly pan: number;
}

export interface GateSplitEvent {
  readonly frame: number;
  readonly t: number;
  readonly gate: number;
  readonly x: number;
  readonly y: number;
}

export interface VaultMilestoneEvent {
  readonly frame: number;
  readonly t: number;
  readonly count: number;
}

export interface MarbleVaultTrace {
  readonly totalFrames: number;
  readonly payoffFrame: number;
  readonly pinPings: readonly PinPingEvent[];
  readonly splits: readonly GateSplitEvent[];
  readonly milestones: readonly VaultMilestoneEvent[];
  readonly vaultCountAt: Uint16Array;
  readonly flyingCountAt: Uint8Array;
  readonly flyingX: Float32Array;
  readonly flyingY: Float32Array;
  readonly flyingColorIdx: Uint8Array;
  readonly liftCountAt: Uint8Array;
  readonly liftSide: Uint8Array; // 0 = left tube, 1 = right tube
  readonly liftY: Float32Array;
  readonly pinFlashAt: Uint8Array; // totalFrames * MARBLE_PINS.length
}

const MARBLE_COLORS = ["#f8fafc", "#38bdf8", "#a78bfa", "#fbbf24", "#c8ff00"] as const;

let cachedVaultTrace: MarbleVaultTrace | null = null;

export function simulateMarbleVault(): MarbleVaultTrace {
  if (cachedVaultTrace) return cachedVaultTrace;

  const rand = createMulberry32(MARBLE_VAULT_SEED);
  const MAX_FRAMES = 46 * FPS;

  const vaultCountAt = new Uint16Array(MAX_FRAMES);
  const flyingCountAt = new Uint8Array(MAX_FRAMES);
  const flyingX = new Float32Array(MAX_FRAMES * MAX_FLYING);
  const flyingY = new Float32Array(MAX_FRAMES * MAX_FLYING);
  const flyingColorIdx = new Uint8Array(MAX_FRAMES * MAX_FLYING);
  const liftCountAt = new Uint8Array(MAX_FRAMES);
  const liftSide = new Uint8Array(MAX_FRAMES * MAX_LIFT);
  const liftY = new Float32Array(MAX_FRAMES * MAX_LIFT);
  const pinFlashAt = new Uint8Array(MAX_FRAMES * MARBLE_PINS.length);

  const fx = new Float64Array(MAX_FLYING);
  const fy = new Float64Array(MAX_FLYING);
  const fvx = new Float64Array(MAX_FLYING);
  const fvy = new Float64Array(MAX_FLYING);
  const fcol = new Uint8Array(MAX_FLYING);
  const fGateCd = new Int32Array(MAX_FLYING);

  const lSide = new Uint8Array(MAX_LIFT);
  const lY = new Float64Array(MAX_LIFT);
  const lCol = new Uint8Array(MAX_LIFT);

  const pinFlash = new Uint8Array(MARBLE_PINS.length);

  let nFly = 0;
  let nLift = 0;
  let vaultCount = 0;
  let payoffFrame = -1;
  let totalFrames = MAX_FRAMES;
  let nextMilestone = 100;

  const pinPings: PinPingEvent[] = [];
  const splits: GateSplitEvent[] = [];
  const milestones: VaultMilestoneEvent[] = [];

  const spawnFlying = (x: number, y: number, vx: number, vy: number, col: number, cd = 0) => {
    if (nFly >= MAX_FLYING) return false;
    fx[nFly] = x;
    fy[nFly] = y;
    fvx[nFly] = vx;
    fvy[nFly] = vy;
    fcol[nFly] = col;
    fGateCd[nFly] = cd;
    nFly++;
    return true;
  };

  for (let frame = 0; frame < MAX_FRAMES; frame++) {
    // Open top chute at DROP_FRAME and release opening pair aimed straight into the upper x2 gate!
    if (frame === DROP_FRAME) {
      spawnFlying(CX + 18, CHAMBER.top + 16, 22, 160, 0, 0);
    } else if (frame === DROP_FRAME + 24) {
      spawnFlying(CX - 18, CHAMBER.top + 16, -24, 155, 1, 0);
    }

    for (let p = 0; p < MARBLE_PINS.length; p++) {
      if (pinFlash[p] > 0) pinFlash[p]--;
    }

    for (let sub = 0; sub < SUBSTEPS; sub++) {
      const t = (frame + sub / SUBSTEPS) / FPS;
      const gateXs = SPLITTER_GATES.map((g) => CX + Math.sin(g.phase + g.omega * t) * g.ampX);

      // Move marbles up inside the left & right glass pneumatic lift tubes!
      for (let li = 0; li < nLift; ) {
        lY[li] -= 520 * DT;
        if (lY[li] <= CHAMBER.top + 28) {
          // Spill smoothly from top return elbow back into the main pin matrix!
          const side = lSide[li];
          const sx = side === 0 ? CHAMBER.left + 26 : CHAMBER.right - 26;
          const svx = (side === 0 ? 1 : -1) * (155 + rand() * 145);
          spawnFlying(sx, CHAMBER.top + 26, svx, 40 + rand() * 60, lCol[li], 10);
          // Swap-remove from lift tube
          const last = nLift - 1;
          lSide[li] = lSide[last];
          lY[li] = lY[last];
          lCol[li] = lCol[last];
          nLift--;
        } else {
          li++;
        }
      }

      // Integrate flying marbles through pin matrix & x2 gates
      for (let i = 0; i < nFly; ) {
        if (fGateCd[i] > 0) fGateCd[i]--;
        const prevY = fy[i];
        fvy[i] += GRAVITY * DT;
        fx[i] += fvx[i] * DT;
        fy[i] += fvy[i] * DT;

        // Side glass walls
        if (fx[i] < CHAMBER.left + MARBLE_R) {
          fx[i] = CHAMBER.left + MARBLE_R;
          fvx[i] = Math.abs(fvx[i]) * 0.84;
        } else if (fx[i] > CHAMBER.right - MARBLE_R) {
          fx[i] = CHAMBER.right - MARBLE_R;
          fvx[i] = -Math.abs(fvx[i]) * 0.84;
        }

        // Pin collisions
        const minD = MARBLE_R + PIN_R;
        const minD2 = minD * minD;
        for (let p = 0; p < MARBLE_PINS.length; p++) {
          const pin = MARBLE_PINS[p];
          const dx = fx[i] - pin.x;
          const dy = fy[i] - pin.y;
          const d2 = dx * dx + dy * dy;
          if (d2 < minD2 && d2 > 1e-6) {
            const d = Math.sqrt(d2);
            const nx = dx / d;
            const ny = dy / d;
            fx[i] = pin.x + nx * minD;
            fy[i] = pin.y + ny * minD;
            const vn = fvx[i] * nx + fvy[i] * ny;
            if (vn < 0) {
              fvx[i] -= 1.72 * vn * nx;
              fvy[i] -= 1.72 * vn * ny;
              fvx[i] += (rand() - 0.5) * 44;
              pinFlash[p] = 10;
              pinPings.push({
                frame,
                t: frame / FPS,
                pinId: p,
                pan: clamp((pin.x - CX) / 360, -0.8, 0.8),
              });
            }
          }
        }

        // Glowing x2 prism splitter gates (when crossing downward through active gate bar!)
        if (fGateCd[i] === 0 && fvy[i] > 0) {
          for (let gIdx = 0; gIdx < SPLITTER_GATES.length; gIdx++) {
            const g = SPLITTER_GATES[gIdx];
            if (prevY < g.y && fy[i] >= g.y && Math.abs(fx[i] - gateXs[gIdx]) <= g.halfW) {
              fGateCd[i] = 28;
              const nextCol = Math.min(MARBLE_COLORS.length - 1, fcol[i] + 1);
              fcol[i] = nextCol;
              fvx[i] = -Math.abs(fvx[i]) - 65;
              const spawned = spawnFlying(
                fx[i] + 6,
                fy[i],
                Math.abs(fvx[i]) + 65,
                fvy[i] * 0.92,
                nextCol,
                28,
              );
              if (!spawned && vaultCount < TARGET_VAULT) {
                // Overflow split feeds an extra charged marble into the rising vault!
                vaultCount = Math.min(TARGET_VAULT, vaultCount + 1);
              }
              splits.push({ frame, t: frame / FPS, gate: gIdx, x: fx[i], y: g.y });
              break;
            }
          }
        }

        // Bottom Vault Reservoir & Side Glass Return Lift Tubes!
        if (fy[i] >= CHAMBER.vaultTop) {
          const hitSide = fx[i] < CX ? 0 : 1;
          // Bank marble into vault counter (scaled cleanly once pressure builds so 1,000 is hit at ~36-38 s!)
          if (vaultCount < TARGET_VAULT) {
            const stepAdd = nFly >= 44 ? 2 : 1;
            vaultCount = Math.min(TARGET_VAULT, vaultCount + stepAdd);
            if (vaultCount >= nextMilestone && nextMilestone < TARGET_VAULT) {
              milestones.push({ frame, t: frame / FPS, count: nextMilestone });
              nextMilestone += 100;
            }
            if (vaultCount >= TARGET_VAULT && payoffFrame < 0) {
              payoffFrame = frame;
              milestones.push({ frame, t: frame / FPS, count: TARGET_VAULT });
            }
          }

          // Recycle into left or right glass pneumatic return lift tube (never disappears into thin air!)
          if (nLift < MAX_LIFT) {
            lSide[nLift] = hitSide;
            lY[nLift] = CHAMBER.vaultTop + 10;
            lCol[nLift] = fcol[i];
            nLift++;
          } else {
            // Tube full -> bounce gently back into top if still building
            spawnFlying(
              hitSide === 0 ? CHAMBER.left + 26 : CHAMBER.right - 26,
              CHAMBER.top + 26,
              (hitSide === 0 ? 1 : -1) * (140 + rand() * 140),
              50,
              fcol[i],
              10,
            );
          }

          // Remove from flying list
          const last = nFly - 1;
          fx[i] = fx[last];
          fy[i] = fy[last];
          fvx[i] = fvx[last];
          fvy[i] = fvy[last];
          fcol[i] = fcol[last];
          fGateCd[i] = fGateCd[last];
          nFly--;
        } else {
          i++;
        }
      }
    }

    // Guarantee at least 1 marble keeps circulating while vault < target
    if (frame > DROP_FRAME + 20 && nFly === 0 && nLift === 0 && vaultCount < TARGET_VAULT) {
      spawnFlying(CX, CHAMBER.top + 18, (rand() - 0.5) * 80, 140, 1, 0);
    }

    vaultCountAt[frame] = vaultCount;
    flyingCountAt[frame] = nFly;
    const fBase = frame * MAX_FLYING;
    for (let i = 0; i < nFly; i++) {
      flyingX[fBase + i] = fx[i];
      flyingY[fBase + i] = fy[i];
      flyingColorIdx[fBase + i] = fcol[i];
    }
    liftCountAt[frame] = nLift;
    const lBase = frame * MAX_LIFT;
    for (let i = 0; i < nLift; i++) {
      liftSide[lBase + i] = lSide[i];
      liftY[lBase + i] = lY[i];
    }
    pinFlashAt.set(pinFlash, frame * MARBLE_PINS.length);

    if (payoffFrame >= 0 && frame >= payoffFrame + HOLD_FRAMES) {
      totalFrames = frame + 1;
      break;
    }
  }

  if (payoffFrame < 0) payoffFrame = totalFrames - HOLD_FRAMES;

  cachedVaultTrace = {
    totalFrames,
    payoffFrame,
    pinPings,
    splits,
    milestones,
    vaultCountAt: vaultCountAt.subarray(0, totalFrames),
    flyingCountAt: flyingCountAt.subarray(0, totalFrames),
    flyingX: flyingX.subarray(0, totalFrames * MAX_FLYING),
    flyingY: flyingY.subarray(0, totalFrames * MAX_FLYING),
    flyingColorIdx: flyingColorIdx.subarray(0, totalFrames * MAX_FLYING),
    liftCountAt: liftCountAt.subarray(0, totalFrames),
    liftSide: liftSide.subarray(0, totalFrames * MAX_LIFT),
    liftY: liftY.subarray(0, totalFrames * MAX_LIFT),
    pinFlashAt: pinFlashAt.subarray(0, totalFrames * MARBLE_PINS.length),
  };
  return cachedVaultTrace;
}

export function getMarbleVaultSpec(): SetPieceSpec {
  const trace = simulateMarbleVault();
  return {
    id: "SetPieceMarbleVault",
    slug: "setpiece-marble-vault",
    title: "1,000 Marbles Vault",
    questionPrefix: "1,000 MARBLES:",
    questionHighlight: "WILL THEY FILL THE VAULT?",
    ruleLine1: "Marbles bounce through pins and x2 gates into the vault.",
    ruleLine2: "Side glass lift tubes cycle marbles back to the top.",
    seed: MARBLE_VAULT_SEED,
    totalFrames: trace.totalFrames,
    holdFrames: HOLD_FRAMES,
    payoffFrame: trace.payoffFrame,
  };
}

export function paintMarbleVaultFrame(
  ctx: CanvasRenderingContext2D,
  trace: MarbleVaultTrace,
  rawFrame: number,
): void {
  const frame = clamp(Math.floor(rawFrame), 0, trace.totalFrames - 1);
  const t = frame / FPS;
  const vaultCount = trace.vaultCountAt[frame];
  const filled = vaultCount >= TARGET_VAULT;
  const payoffT = filled ? clamp01((frame - trace.payoffFrame) / 28) : 0;
  const fillFrac = clamp01(vaultCount / TARGET_VAULT);

  paintSetPieceBackdrop(ctx, frame, filled ? "200, 255, 0" : "56, 189, 248");

  const counterText = filled ? "VAULT FILLED!" : `${vaultCount.toLocaleString("en-US")} / 1,000`;
  const counterColor = filled ? SP_COLORS.lime : vaultCount >= 800 ? SP_COLORS.amber : SP_COLORS.ink;
  const subCounterText = filled
    ? "1,000 MARBLES BANKED · OVERDRIVE LOCKED"
    : `${trace.flyingCountAt[frame]} IN PLAY · ${trace.liftCountAt[frame]} IN LIFT TUBES`;

  paintSetPieceChrome(ctx, {
    questionPrefix: "1,000 MARBLES:",
    questionHighlight: "WILL THEY FILL THE VAULT?",
    ruleLine1: "Marbles bounce through pins and x2 gates into the vault.",
    ruleLine2: "Side glass lift tubes cycle marbles back to the top.",
    counterText,
    counterColor,
    subCounterText,
    progress: fillFrac,
    seed: MARBLE_VAULT_SEED,
  });

  ctx.save();

  // Left and right illuminated glass pneumatic return lift tubes
  for (const tubeX of [CHAMBER.leftTubeX, CHAMBER.rightTubeX]) {
    ctx.fillStyle = "rgba(8, 17, 27, 0.86)";
    ctx.strokeStyle = filled ? "rgba(200, 255, 0, 0.65)" : "rgba(56, 189, 248, 0.42)";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.roundRect(tubeX - CHAMBER.tubeW / 2, CHAMBER.top + 8, CHAMBER.tubeW, CHAMBER.vaultTop - CHAMBER.top + 60, 18);
    ctx.fill();
    ctx.stroke();

    // Upward moving air-lift chevron stripes inside each glass tube
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(tubeX - CHAMBER.tubeW / 2 + 2, CHAMBER.top + 10, CHAMBER.tubeW - 4, CHAMBER.vaultTop - CHAMBER.top + 56, 16);
    ctx.clip();
    ctx.strokeStyle = "rgba(56, 189, 248, 0.16)";
    ctx.lineWidth = 2;
    const offset = (t * 220) % 44;
    for (let y = CHAMBER.vaultTop + 60; y >= CHAMBER.top; y -= 44) {
      const yy = y - offset;
      ctx.beginPath();
      ctx.moveTo(tubeX - 10, yy + 6);
      ctx.lineTo(tubeX, yy - 4);
      ctx.lineTo(tubeX + 10, yy + 6);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Top curved return elbow conduits connecting lift tubes back into the central pin chamber
  ctx.strokeStyle = "rgba(56, 189, 248, 0.48)";
  ctx.lineWidth = 10;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(CHAMBER.leftTubeX, CHAMBER.top + 26);
  ctx.lineTo(CHAMBER.left + 8, CHAMBER.top + 26);
  ctx.moveTo(CHAMBER.rightTubeX, CHAMBER.top + 26);
  ctx.lineTo(CHAMBER.right - 8, CHAMBER.top + 26);
  ctx.stroke();

  // Main central pin chamber frame
  ctx.fillStyle = "rgba(6, 12, 20, 0.88)";
  ctx.strokeStyle = filled ? SP_COLORS.lime : "rgba(158, 178, 196, 0.32)";
  ctx.lineWidth = filled ? 4 : 2.5;
  ctx.beginPath();
  ctx.roundRect(CHAMBER.left, CHAMBER.top, CHAMBER.right - CHAMBER.left, CHAMBER.bottom - CHAMBER.top, 22);
  ctx.fill();
  ctx.stroke();

  // Top chrome marble dispenser chute
  ctx.fillStyle = "#111f2e";
  ctx.strokeStyle = frame <= DROP_FRAME + 15 ? SP_COLORS.lime : "rgba(158, 178, 196, 0.5)";
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.roundRect(CX - 46, CHAMBER.top - 16, 92, 34, 10);
  ctx.fill();
  ctx.stroke();

  // Bottom glowing Oyren-lime Vault Reservoir with real rising level + stacked glowing marbles!
  const vaultH = CHAMBER.bottom - CHAMBER.vaultTop;
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(CHAMBER.left + 4, CHAMBER.vaultTop, CHAMBER.right - CHAMBER.left - 8, vaultH - 4, [6, 6, 18, 18]);
  ctx.clip();
  ctx.fillStyle = "rgba(12, 22, 12, 0.72)";
  ctx.fillRect(CHAMBER.left, CHAMBER.vaultTop, CHAMBER.right - CHAMBER.left, vaultH);

  const liquidH = Math.max(0, fillFrac * vaultH);
  const liquidTop = CHAMBER.bottom - liquidH;
  const vGrad = ctx.createLinearGradient(0, liquidTop, 0, CHAMBER.bottom);
  vGrad.addColorStop(0, "rgba(200, 255, 0, 0.72)");
  vGrad.addColorStop(1, "rgba(101, 163, 13, 0.45)");
  ctx.fillStyle = vGrad;
  ctx.fillRect(CHAMBER.left, liquidTop, CHAMBER.right - CHAMBER.left, liquidH);

  // Stacked glowing vault marbles inside the filled region
  const cols = 34;
  const rows = 9;
  const shown = Math.round(fillFrac * cols * rows);
  for (let m = 0; m < shown; m++) {
    const r = Math.floor(m / cols);
    const c = m % cols;
    const mx = CHAMBER.left + 14 + (c + (r % 2) * 0.5) * 19.6;
    const my = CHAMBER.bottom - 12 - r * 18.8;
    ctx.fillStyle = r % 2 === 0 ? "#c8ff00" : "#ecfccb";
    ctx.beginPath();
    ctx.arc(mx, my, 7.6, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Vault rim line + label
  ctx.strokeStyle = filled ? SP_COLORS.lime : "rgba(200, 255, 0, 0.55)";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(CHAMBER.left + 8, CHAMBER.vaultTop);
  ctx.lineTo(CHAMBER.right - 8, CHAMBER.vaultTop);
  ctx.stroke();

  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = '800 22px ui-monospace, "JetBrains Mono", monospace';
  ctx.fillStyle = fillFrac > 0.62 ? "#03080a" : "rgba(200, 255, 0, 0.78)";
  ctx.fillText(`OYREN VAULT · ${vaultCount} / 1,000`, CX, CHAMBER.vaultTop + vaultH * 0.52);

  // 39 gleaming chrome bumper pins with hit flashes
  const pfBase = frame * MARBLE_PINS.length;
  for (let p = 0; p < MARBLE_PINS.length; p++) {
    const pin = MARBLE_PINS[p];
    const flash = trace.pinFlashAt[pfBase + p] / 10;
    if (flash > 0.05) {
      ctx.beginPath();
      ctx.arc(pin.x, pin.y, PIN_R + 6 + (1 - flash) * 10, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(200, 255, 0, ${(flash * 0.8).toFixed(3)})`;
      ctx.lineWidth = 3;
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(pin.x, pin.y, PIN_R, 0, Math.PI * 2);
    ctx.fillStyle = flash > 0.15 ? SP_COLORS.lime : "#1e293b";
    ctx.fill();
    ctx.strokeStyle = flash > 0.15 ? "#ffffff" : "#94a3b8";
    ctx.lineWidth = 2.5;
    ctx.stroke();
  }

  // 3 oscillating glowing x2 prism splitter gates
  for (let gIdx = 0; gIdx < SPLITTER_GATES.length; gIdx++) {
    const g = SPLITTER_GATES[gIdx];
    const gx = CX + Math.sin(g.phase + g.omega * t) * g.ampX;
    // Track guide rail
    ctx.strokeStyle = "rgba(148, 163, 184, 0.15)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(CHAMBER.left + 20, g.y);
    ctx.lineTo(CHAMBER.right - 20, g.y);
    ctx.stroke();

    // Glowing splitter bar
    ctx.fillStyle = "rgba(6, 15, 24, 0.92)";
    ctx.strokeStyle = g.color;
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.roundRect(gx - g.halfW, g.y - 14, g.halfW * 2, 28, 14);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = g.color;
    ctx.font = '900 20px ui-monospace, "JetBrains Mono", monospace';
    ctx.fillText("×2 SPLIT", gx, g.y + 1);
  }

  // Split flash halos (recent 16 frames)
  for (let i = trace.splits.length - 1; i >= 0; i--) {
    const sp = trace.splits[i];
    const age = frame - sp.frame;
    if (age < 0) continue;
    if (age > 16) break;
    const u = age / 16;
    ctx.beginPath();
    ctx.arc(sp.x, sp.y, 14 + u * 34, 0, Math.PI * 2);
    ctx.strokeStyle = SPLITTER_GATES[sp.gate].color;
    ctx.globalAlpha = (1 - u) * 0.85;
    ctx.lineWidth = 4 * (1 - u);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  // Marbles rising visibly inside the left & right glass lift tubes
  const nLift = trace.liftCountAt[frame];
  const lBase = frame * MAX_LIFT;
  for (let i = 0; i < nLift; i++) {
    const x = trace.liftSide[lBase + i] === 0 ? CHAMBER.leftTubeX : CHAMBER.rightTubeX;
    const y = trace.liftY[lBase + i];
    ctx.beginPath();
    ctx.arc(x, y, MARBLE_R * 0.9, 0, Math.PI * 2);
    ctx.fillStyle = SP_COLORS.cyan;
    ctx.fill();
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 1.8;
    ctx.stroke();
  }

  // Active flying marbles inside the pin matrix
  const nFly = trace.flyingCountAt[frame];
  const fBase = frame * MAX_FLYING;
  for (let i = 0; i < nFly; i++) {
    const x = trace.flyingX[fBase + i];
    const y = trace.flyingY[fBase + i];
    const col = filled ? SP_COLORS.lime : MARBLE_COLORS[trace.flyingColorIdx[fBase + i] % MARBLE_COLORS.length];
    ctx.beginPath();
    ctx.arc(x, y, MARBLE_R + 2, 0, Math.PI * 2);
    ctx.fillStyle = "#03070b";
    ctx.fill();

    ctx.beginPath();
    ctx.arc(x, y, MARBLE_R, 0, Math.PI * 2);
    ctx.fillStyle = col;
    ctx.fill();

    ctx.beginPath();
    ctx.arc(x - 3, y - 3, 3.2, 0, Math.PI * 2);
    ctx.fillStyle = "#ffffff";
    ctx.fill();
  }

  if (filled) {
    paintPayoffBanner(
      ctx,
      920,
      "VAULT FILLED!",
      "1,000 / 1,000 MARBLES BANKED",
      payoffT,
    );
  }

  ctx.restore();
}

export function synthesizeMarbleVaultAudio(trace: MarbleVaultTrace): SetPieceAudioResult {
  const audioFrames = trace.totalFrames + OYREN_END_CARD_FRAMES;
  const buf = newHitBuffer(audioFrames);
  const payoffSec = trace.payoffFrame / FPS;

  addSoftPad(buf, { startSec: 0.1, durSec: payoffSec + 2.0, freqs: [110, 164.81], gain: 0.044 });
  addSoftPad(buf, { startSec: payoffSec * 0.45, durSec: payoffSec * 0.55 + 2.0, freqs: [146.83, 220], gain: 0.036 });

  // Drop chute click
  addTick(buf, { t: DROP_FRAME / FPS, gain: 0.22, hz: 1180, pan: 0 });

  // Pin ricochet chimes (max 18/s)
  const pings = thinEvents(trace.pinPings, 18);
  for (let i = 0; i < pings.length; i++) {
    const pg = pings[i];
    const midi = scaleMidi(57, PENTATONIC_MAJOR, (pg.pinId + i) % 10);
    addBell(buf, { t: pg.t, freq: noteHz(midi), gain: 0.075, pan: pg.pan, decay: 11, durSec: 0.22 });
  }

  // x2 gate sparkle chords (max 10/s)
  const splits = thinEvents(trace.splits, 10);
  for (const sp of splits) {
    const pan = clamp((sp.x - CX) / 360, -0.78, 0.78);
    const midi = scaleMidi(64, PENTATONIC_MAJOR, sp.gate * 2);
    addBell(buf, { t: sp.t, freq: noteHz(midi), gain: 0.11, pan, decay: 6.5, durSec: 0.36 });
    addBell(buf, { t: sp.t + 0.02, freq: noteHz(midi + 7), gain: 0.08, pan: -pan * 0.4, decay: 7.0, durSec: 0.32 });
  }

  // Every 100-marble milestone pulse + grand 1,000 payoff
  for (const ms of trace.milestones) {
    const isFinal = ms.count >= TARGET_VAULT;
    if (isFinal) {
      addRiser(buf, { t: Math.max(0, ms.t - 1.3), durSec: 1.3, gain: 0.15, fromHz: 220, toHz: 880 });
      addBoom(buf, { t: ms.t, gain: 0.58, seed: 1000 });
      addWhoosh(buf, { t: ms.t, durSec: 0.75, gain: 0.22, fromHz: 280, toHz: 1500, seed: 1001 });
      for (const [delay, midi, pan] of [
        [0.02, 57, 0],
        [0.08, 61, -0.34],
        [0.14, 64, 0.34],
        [0.2, 69, -0.18],
        [0.26, 73, 0.18],
      ] as const) {
        addBell(buf, { t: ms.t + delay, freq: noteHz(midi), gain: 0.22, pan, decay: 0.88, durSec: 4.6 });
      }
      addSoftPad(buf, { startSec: ms.t, durSec: 5.8, freqs: [noteHz(45), noteHz(57), noteHz(64)], gain: 0.14 });
    } else {
      addThud(buf, { t: ms.t, gain: 0.22, hz: 92, pan: 0 });
      addBell(buf, { t: ms.t, freq: noteHz(scaleMidi(57, PENTATONIC_MAJOR, Math.floor(ms.count / 100))), gain: 0.16, pan: 0, decay: 3.5, durSec: 0.7 });
    }
  }

  const out = finishHitAudio(buf);
  let peak = 0;
  let sq = 0;
  for (let i = 0; i < out.buffer.left.length; i++) {
    const l = out.buffer.left[i];
    const r = out.buffer.right[i];
    const a = Math.max(Math.abs(l), Math.abs(r));
    if (a > peak) peak = a;
    sq += l * l + r * r;
  }
  const rms = Math.sqrt(sq / Math.max(1, out.buffer.left.length * 2));
  return {
    wav: out.wav,
    peakDb: 20 * Math.log10(Math.max(1e-9, peak)),
    rmsDb: 20 * Math.log10(Math.max(1e-9, rms)),
  };
}

export const MARBLE_VAULT_SETPIECE: SetPieceModule<MarbleVaultTrace> = {
  get spec() {
    return getMarbleVaultSpec();
  },
  simulate: simulateMarbleVault,
  paint: paintMarbleVaultFrame,
  synthesizeAudio: synthesizeMarbleVaultAudio,
};
