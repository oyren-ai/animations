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
 * SetPieceRingEscape — "12 SPINNING RINGS: WILL IT ESCAPE?"
 *
 * Twelve concentric rotating neon vault rings centred at (540, 1020):
 * - A mechanical spring piston at the center core snaps at t = 0.25 s and launches 1 striker ball.
 * - Each ring spins smoothly in alternating CW/CCW directions with one crisp illuminated escape gap.
 * - Solid wall hits ripple the exact arc contact point, accelerate the ball slightly, and ring a rising pentatonic chime.
 * - Passing through the active ring's gap shatters that ring into tumbling arc shards and releases
 *   2 new striker balls from the broken gap lips (1 -> 3 -> 5 -> ... -> 25 comet-tailed balls).
 * - Shattering Ring 12 (the armored Oyren-lime outer vault) bursts all 25 balls into open celebration.
 *
 * Pure deterministic IEEE arithmetic (+ - * / sqrt) so Node stereo audio and browser Canvas video stay bit-identical.
 */

const FPS = SETPIECE_LAYOUT.fps;
const SUBSTEPS = 6;
const DT = 1 / (FPS * SUBSTEPS);
const HOLD_FRAMES = 210; // 3.5 s payoff celebration hold
const CX = SETPIECE_LAYOUT.centerX;
const CY = 1022;
const RING_COUNT = 12;
const MAX_BALLS = 1 + RING_COUNT * 2; // 25
const LAUNCH_FRAME = 15; // 0.25 s
const BALL_R = 10.5;
const OUTER_CHAMBER_R = 472;
const TRAIL_LEN = 8;

export const RING_ESCAPE_SEED = 20261201;

const RING_RADII: readonly number[] = Array.from({ length: RING_COUNT }, (_, i) => 92 + i * 31.5);
const RING_COLORS: readonly string[] = [
  "#22d3ee", // R1 cyan
  "#38bdf8", // R2 sky
  "#60a5fa", // R3 azure
  "#818cf8", // R4 indigo
  "#a78bfa", // R5 violet
  "#c084fc", // R6 orchid
  "#e879f9", // R7 fuchsia
  "#f472b6", // R8 rose
  "#fb7185", // R9 coral
  "#fb923c", // R10 orange
  "#fbbf24", // R11 amber
  "#c8ff00", // R12 armored Oyren-lime outer vault
];

/** Alternating angular velocities (rad/s) and narrowing escape gap half-angles (rad). */
const RING_OMEGA: readonly number[] = [
  1.15, -1.28, 1.38, -1.48, 1.58, -1.66, 1.74, -1.82, 1.90, -1.98, 2.08, -2.18,
];
const RING_GAP_HALF: readonly number[] = [
  0.42, 0.39, 0.36, 0.34, 0.32, 0.30, 0.285, 0.272, 0.26, 0.248, 0.236, 0.222,
];
/** Per-ring minimum integrity bounces before the escape gap lock opens cleanly (keeps dramatic pacing with zero stalls). */
const RING_LOCK_HITS: readonly number[] = [2, 6, 12, 18, 25, 32, 40, 48, 58, 68, 78, 92];

export interface RingHitRipple {
  readonly frame: number;
  readonly ring: number;
  readonly angle: number;
  readonly pan: number;
  readonly intensity: number;
}

export interface RingShatterEvent {
  readonly frame: number;
  readonly t: number;
  readonly ring: number;
  readonly gapAngle: number;
  readonly ballCountAfter: number;
}

export interface RingShard {
  readonly ring: number;
  readonly startFrame: number;
  readonly angle0: number;
  readonly arcLen: number;
  readonly r0: number;
  readonly vr: number;
  readonly vAngle: number;
  readonly color: string;
}

export interface RingEscapeTrace {
  readonly totalFrames: number;
  readonly payoffFrame: number;
  readonly maxBalls: number;
  readonly ringCount: number;
  readonly ringInitPhase: readonly number[];
  readonly shatterEvents: readonly RingShatterEvent[];
  readonly ringShatterFrame: readonly number[];
  readonly hitRipples: readonly RingHitRipple[];
  readonly shards: readonly RingShard[];
  // Per-frame dense state
  readonly activeRingAt: Uint8Array;
  readonly ballCounts: Uint8Array;
  readonly lockHitsAt: Uint16Array;
  readonly ballX: Float32Array;
  readonly ballY: Float32Array;
  readonly ballTrailX: Float32Array;
  readonly ballTrailY: Float32Array;
  readonly ballHueIdx: Uint8Array;
}

function wrapAngle(a: number): number {
  const tau = Math.PI * 2;
  let r = a % tau;
  if (r < -Math.PI) r += tau;
  if (r > Math.PI) r -= tau;
  return r;
}

let cachedRingTrace: RingEscapeTrace | null = null;

export function simulateRingEscape(): RingEscapeTrace {
  if (cachedRingTrace) return cachedRingTrace;

  const rand = createMulberry32(RING_ESCAPE_SEED);
  const ringInitPhase = Array.from({ length: RING_COUNT }, (_, i) => {
    if (i === 0) return -0.78; // guarantees crisp fast first escape inside 2 s!
    return (rand() * 2 - 1) * Math.PI;
  });

  const MAX_FRAMES = 46 * FPS;
  const activeRingAt = new Uint8Array(MAX_FRAMES);
  const ballCounts = new Uint8Array(MAX_FRAMES);
  const lockHitsAt = new Uint16Array(MAX_FRAMES);
  const ballX = new Float32Array(MAX_FRAMES * MAX_BALLS);
  const ballY = new Float32Array(MAX_FRAMES * MAX_BALLS);
  const ballTrailX = new Float32Array(MAX_FRAMES * MAX_BALLS * TRAIL_LEN);
  const ballTrailY = new Float32Array(MAX_FRAMES * MAX_BALLS * TRAIL_LEN);
  const ballHueIdx = new Uint8Array(MAX_BALLS);

  const bx = new Float64Array(MAX_BALLS);
  const by = new Float64Array(MAX_BALLS);
  const bvx = new Float64Array(MAX_BALLS);
  const bvy = new Float64Array(MAX_BALLS);
  const histX = new Float64Array(MAX_BALLS * TRAIL_LEN);
  const histY = new Float64Array(MAX_BALLS * TRAIL_LEN);

  let nBalls = 1;
  bx[0] = CX;
  by[0] = CY;
  bvx[0] = 0;
  bvy[0] = 0;
  ballHueIdx[0] = 0;
  for (let k = 0; k < TRAIL_LEN; k++) {
    histX[k] = CX;
    histY[k] = CY;
  }

  let activeRing = 0;
  let hitsOnRing = 0;
  let payoffFrame = -1;
  const ringShatterFrame = new Array<number>(RING_COUNT).fill(-1);
  const shatterEvents: RingShatterEvent[] = [];
  const hitRipples: RingHitRipple[] = [];
  const shards: RingShard[] = [];

  const GRAVITY = 280;
  let totalFrames = MAX_FRAMES;

  for (let frame = 0; frame < MAX_FRAMES; frame++) {
    // Launch striker Ball #1 from central spring piston
    if (frame === LAUNCH_FRAME) {
      const launchAngle = -1.12;
      const launchSpeed = 395;
      bvx[0] = Math.cos(launchAngle) * launchSpeed;
      bvy[0] = Math.sin(launchAngle) * launchSpeed;
    }

    if (frame >= LAUNCH_FRAME) {
      for (let sub = 0; sub < SUBSTEPS; sub++) {
        const t = (frame + sub / SUBSTEPS) / FPS;
        const limitR = activeRing < RING_COUNT ? RING_RADII[activeRing] : OUTER_CHAMBER_R;
        const curGapAngle = activeRing < RING_COUNT ? wrapAngle(ringInitPhase[activeRing] + RING_OMEGA[activeRing] * t) : 0;
        const curGapHalf = activeRing < RING_COUNT ? RING_GAP_HALF[activeRing] : 0;
        const gapUnlocked = activeRing < RING_COUNT && hitsOnRing >= RING_LOCK_HITS[activeRing];
        const minSpeed = activeRing < RING_COUNT ? 380 + activeRing * 20 : 320;
        const maxSpeed = activeRing < RING_COUNT ? 560 + activeRing * 26 : 640;

        let ringBrokeThisSub = false;

        for (let i = 0; i < nBalls; i++) {
          bvy[i] += GRAVITY * DT;
          bx[i] += bvx[i] * DT;
          by[i] += bvy[i] * DT;

          const dx = bx[i] - CX;
          const dy = by[i] - CY;
          const dist = Math.sqrt(dx * dx + dy * dy);
          if (dist < 1e-6) continue;

          if (dist + BALL_R >= limitR) {
            const nx = dx / dist;
            const ny = dy / dist;
            const ang = Math.atan2(dy, dx);
            const angDiff = Math.abs(wrapAngle(ang - curGapAngle));

            if (!ringBrokeThisSub && activeRing < RING_COUNT && gapUnlocked && angDiff <= curGapHalf) {
              // ESCAPE & SHATTER ACTIVE RING!
              ringBrokeThisSub = true;
              const broken = activeRing;
              ringShatterFrame[broken] = frame;

              // Create tumbling glowing arc shards for the broken ring
              const shardCount = 22 + broken * 2;
              const fullArc = Math.PI * 2 - curGapHalf * 2;
              const segArc = fullArc / shardCount;
              for (let s = 0; s < shardCount; s++) {
                const a0 = curGapAngle + curGapHalf + (s + 0.5) * segArc;
                shards.push({
                  ring: broken,
                  startFrame: frame,
                  angle0: a0,
                  arcLen: segArc * 0.84,
                  r0: RING_RADII[broken],
                  vr: 115 + rand() * 195,
                  vAngle: (rand() - 0.5) * 2.4,
                  color: RING_COLORS[broken],
                });
              }

              // Spawn 2 new striker balls cleanly from the glowing gap lips!
              const lips = [curGapAngle - curGapHalf * 0.72, curGapAngle + curGapHalf * 0.72];
              for (let k = 0; k < 2 && nBalls < MAX_BALLS; k++) {
                const la = lips[k];
                const spawnR = Math.max(24, RING_RADII[broken] - BALL_R * 1.4);
                const sx = CX + Math.cos(la) * spawnR;
                const sy = CY + Math.sin(la) * spawnR;
                const sp = 420 + broken * 22 + k * 25;
                const shootAng = la + (k === 0 ? -0.45 : 0.45);
                bx[nBalls] = sx;
                by[nBalls] = sy;
                bvx[nBalls] = Math.cos(shootAng) * sp;
                bvy[nBalls] = Math.sin(shootAng) * sp;
                ballHueIdx[nBalls] = broken;
                for (let h = 0; h < TRAIL_LEN; h++) {
                  histX[nBalls * TRAIL_LEN + h] = sx;
                  histY[nBalls * TRAIL_LEN + h] = sy;
                }
                nBalls++;
              }

              shatterEvents.push({
                frame,
                t: frame / FPS,
                ring: broken,
                gapAngle: curGapAngle,
                ballCountAfter: nBalls,
              });

              activeRing++;
              hitsOnRing = 0;
              if (activeRing === RING_COUNT && payoffFrame < 0) {
                payoffFrame = frame;
              }
            } else {
              // Solid wall bounce off the ring!
              const clampedR = limitR - BALL_R;
              bx[i] = CX + nx * clampedR;
              by[i] = CY + ny * clampedR;

              const vn = bvx[i] * nx + bvy[i] * ny;
              if (vn > 0) {
                const tx = -ny;
                const ty = nx;
                const vt = bvx[i] * tx + bvy[i] * ty;
                const spinKick = activeRing < RING_COUNT ? RING_OMEGA[activeRing] * 18 : 0;
                const boost = activeRing < RING_COUNT ? 1.012 : 0.995;
                const newVn = -vn * boost;
                const newVt = vt + spinKick + (rand() - 0.5) * 26;
                let nvx = nx * newVn + tx * newVt;
                let nvy = ny * newVn + ty * newVt;
                const spd = Math.sqrt(nvx * nvx + nvy * nvy);
                if (spd > maxSpeed) {
                  nvx = (nvx / spd) * maxSpeed;
                  nvy = (nvy / spd) * maxSpeed;
                } else if (spd < minSpeed && spd > 1e-4) {
                  nvx = (nvx / spd) * minSpeed;
                  nvy = (nvy / spd) * minSpeed;
                }
                bvx[i] = nvx;
                bvy[i] = nvy;

                if (activeRing < RING_COUNT) {
                  hitsOnRing++;
                  hitRipples.push({
                    frame,
                    ring: activeRing,
                    angle: ang,
                    pan: clamp((bx[i] - CX) / 460, -0.82, 0.82),
                    intensity: clamp01(vn / 520),
                  });
                }
              }
            }
          }
        }

        // Soft ball-ball separation so packs stay clean and sparkling
        for (let i = 0; i < nBalls; i++) {
          for (let j = i + 1; j < nBalls; j++) {
            const dx = bx[j] - bx[i];
            const dy = by[j] - by[i];
            const d2 = dx * dx + dy * dy;
            const minD = BALL_R * 2.02;
            if (d2 > 1e-5 && d2 < minD * minD) {
              const d = Math.sqrt(d2);
              const nx = dx / d;
              const ny = dy / d;
              const overlap = (minD - d) * 0.5;
              bx[i] -= nx * overlap;
              by[i] -= ny * overlap;
              bx[j] += nx * overlap;
              by[j] += ny * overlap;
              const rvx = bvx[j] - bvx[i];
              const rvy = bvy[j] - bvy[i];
              const rel = rvx * nx + rvy * ny;
              if (rel < 0) {
                const imp = rel * 0.92;
                bvx[i] += nx * imp;
                bvy[i] += ny * imp;
                bvx[j] -= nx * imp;
                bvy[j] -= ny * imp;
              }
            }
          }
        }
      }
    }

    // Update trails once per video frame
    for (let i = 0; i < nBalls; i++) {
      const base = i * TRAIL_LEN;
      for (let h = TRAIL_LEN - 1; h > 0; h--) {
        histX[base + h] = histX[base + h - 1];
        histY[base + h] = histY[base + h - 1];
      }
      histX[base] = bx[i];
      histY[base] = by[i];
    }

    activeRingAt[frame] = activeRing;
    ballCounts[frame] = nBalls;
    lockHitsAt[frame] = hitsOnRing;
    const fBase = frame * MAX_BALLS;
    const tBase = frame * MAX_BALLS * TRAIL_LEN;
    for (let i = 0; i < nBalls; i++) {
      ballX[fBase + i] = bx[i];
      ballY[fBase + i] = by[i];
      for (let h = 0; h < TRAIL_LEN; h++) {
        ballTrailX[tBase + i * TRAIL_LEN + h] = histX[i * TRAIL_LEN + h];
        ballTrailY[tBase + i * TRAIL_LEN + h] = histY[i * TRAIL_LEN + h];
      }
    }

    if (payoffFrame >= 0 && frame >= payoffFrame + HOLD_FRAMES) {
      totalFrames = frame + 1;
      break;
    }
  }

  if (payoffFrame < 0) {
    payoffFrame = totalFrames - HOLD_FRAMES;
  }

  cachedRingTrace = {
    totalFrames,
    payoffFrame,
    maxBalls: MAX_BALLS,
    ringCount: RING_COUNT,
    ringInitPhase,
    shatterEvents,
    ringShatterFrame,
    hitRipples,
    shards,
    activeRingAt: activeRingAt.subarray(0, totalFrames),
    ballCounts: ballCounts.subarray(0, totalFrames),
    lockHitsAt: lockHitsAt.subarray(0, totalFrames),
    ballX: ballX.subarray(0, totalFrames * MAX_BALLS),
    ballY: ballY.subarray(0, totalFrames * MAX_BALLS),
    ballTrailX: ballTrailX.subarray(0, totalFrames * MAX_BALLS * TRAIL_LEN),
    ballTrailY: ballTrailY.subarray(0, totalFrames * MAX_BALLS * TRAIL_LEN),
    ballHueIdx,
  };
  return cachedRingTrace;
}

export function getRingEscapeSpec(): SetPieceSpec {
  const trace = simulateRingEscape();
  return {
    id: "SetPieceRingEscape",
    slug: "setpiece-ring-escape",
    title: "12 Spinning Rings",
    questionPrefix: "12 SPINNING RINGS:",
    questionHighlight: "WILL IT ESCAPE?",
    ruleLine1: "1 ball launches at the core. Every wall hit speeds it up.",
    ruleLine2: "Slip through a gap to shatter the ring and release 2 new balls.",
    seed: RING_ESCAPE_SEED,
    totalFrames: trace.totalFrames,
    holdFrames: HOLD_FRAMES,
    payoffFrame: trace.payoffFrame,
  };
}

export function paintRingEscapeFrame(
  ctx: CanvasRenderingContext2D,
  trace: RingEscapeTrace,
  rawFrame: number,
): void {
  const frame = clamp(Math.floor(rawFrame), 0, trace.totalFrames - 1);
  const t = frame / FPS;
  const activeRing = trace.activeRingAt[frame];
  const nBalls = trace.ballCounts[frame];
  const escaped = activeRing >= RING_COUNT;
  const payoffT = escaped ? clamp01((frame - trace.payoffFrame) / 28) : 0;

  paintSetPieceBackdrop(ctx, frame, escaped ? "200, 255, 0" : "56, 189, 248");

  const counterText = escaped ? "ESCAPED!" : `RING ${activeRing + 1} / ${RING_COUNT}`;
  const counterColor = escaped
    ? SP_COLORS.lime
    : activeRing >= 10
      ? RING_COLORS[activeRing]
      : SP_COLORS.ink;
  const subCounterText = escaped
    ? `${nBalls} BALLS FREE · ALL ${RING_COUNT} RINGS SHATTERED`
    : `${nBalls} ${nBalls === 1 ? "BALL" : "BALLS"} · ${activeRing} / ${RING_COUNT} BROKEN`;

  paintSetPieceChrome(ctx, {
    questionPrefix: "12 SPINNING RINGS:",
    questionHighlight: "WILL IT ESCAPE?",
    ruleLine1: "1 ball launches at the core. Every wall hit speeds it up.",
    ruleLine2: "Slip through a gap to shatter the ring and release 2 new balls.",
    counterText,
    counterColor,
    subCounterText,
    progress: activeRing / RING_COUNT,
    seed: RING_ESCAPE_SEED,
  });

  ctx.save();
  // Outer vault reference chamber circle
  ctx.beginPath();
  ctx.arc(CX, CY, OUTER_CHAMBER_R + 10, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(6, 13, 21, 0.72)";
  ctx.fill();
  ctx.strokeStyle = escaped ? "rgba(200, 255, 0, 0.72)" : "rgba(158, 178, 196, 0.2)";
  ctx.lineWidth = escaped ? 4 : 2;
  ctx.stroke();

  // Subtle concentric ghost traces of already-shattered rings
  for (let r = 0; r < activeRing; r++) {
    ctx.beginPath();
    ctx.arc(CX, CY, RING_RADII[r], 0, Math.PI * 2);
    ctx.strokeStyle = "rgba(158, 178, 196, 0.08)";
    ctx.lineWidth = 1.5;
    ctx.setLineDash([6, 10]);
    ctx.stroke();
  }
  ctx.setLineDash([]);

  // Draw all intact concentric rotating rings (activeRing .. RING_COUNT - 1)
  for (let r = activeRing; r < RING_COUNT; r++) {
    const rad = RING_RADII[r];
    const gapCenter = trace.ringInitPhase[r] + RING_OMEGA[r] * t;
    const gapHalf = RING_GAP_HALF[r];
    const isActive = r === activeRing;
    const lockUnlocked = isActive && trace.lockHitsAt[frame] >= RING_LOCK_HITS[r];
    const col = RING_COLORS[r];

    // Ring arc (from gapCenter + gapHalf around to gapCenter + 2*PI - gapHalf)
    ctx.beginPath();
    ctx.arc(CX, CY, rad, gapCenter + gapHalf, gapCenter + Math.PI * 2 - gapHalf);
    ctx.strokeStyle = col;
    ctx.globalAlpha = isActive ? 1.0 : 0.42 + (r / RING_COUNT) * 0.25;
    ctx.lineWidth = isActive ? 10 : 7;
    ctx.lineCap = "round";
    ctx.stroke();

    // If active ring's gap is still charging its hits, draw a subtle glowing plasma gate bar across the gap
    if (isActive && !lockUnlocked) {
      const charge = clamp01(trace.lockHitsAt[frame] / RING_LOCK_HITS[r]);
      ctx.beginPath();
      ctx.arc(CX, CY, rad, gapCenter - gapHalf + 0.04, gapCenter + gapHalf - 0.04);
      ctx.strokeStyle = "rgba(244, 247, 250, 0.35)";
      ctx.globalAlpha = 0.7 - charge * 0.45;
      ctx.lineWidth = 3.5;
      ctx.setLineDash([4, 6]);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Crisp bright beacon dots on the two gap lips so every opening reads instantaneously on a phone!
    const lipAngles = [gapCenter - gapHalf, gapCenter + gapHalf];
    ctx.globalAlpha = isActive ? 1.0 : 0.65;
    for (const la of lipAngles) {
      const lx = CX + Math.cos(la) * rad;
      const ly = CY + Math.sin(la) * rad;
      ctx.fillStyle = isActive && lockUnlocked ? SP_COLORS.lime : "#ffffff";
      ctx.beginPath();
      ctx.arc(lx, ly, isActive ? 6.5 : 4.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;

  // Impact ripples along the exact arc hit spots (recent 16 frames)
  for (let i = trace.hitRipples.length - 1; i >= 0; i--) {
    const h = trace.hitRipples[i];
    const age = frame - h.frame;
    if (age < 0) continue;
    if (age > 16) break;
    const u = age / 16;
    const rad = RING_RADII[h.ring];
    const spread = 0.08 + u * 0.24;
    ctx.beginPath();
    ctx.arc(CX, CY, rad, h.angle - spread, h.angle + spread);
    ctx.strokeStyle = `rgba(255, 255, 255, ${((1 - u) * 0.85).toFixed(3)})`;
    ctx.lineWidth = 12 * (1 - u * 0.6);
    ctx.lineCap = "round";
    ctx.stroke();
  }

  // Tumbling radial arc shards from shattered rings (visible for 48 frames)
  for (let i = 0; i < trace.shards.length; i++) {
    const s = trace.shards[i];
    const age = frame - s.startFrame;
    if (age < 0 || age > 48) continue;
    const dt = age / FPS;
    const alpha = Math.max(0, 1 - age / 48);
    const rr = s.r0 + s.vr * dt;
    const ang = s.angle0 + s.vAngle * dt;
    ctx.beginPath();
    ctx.arc(CX, CY, rr, ang - s.arcLen * 0.5, ang + s.arcLen * 0.5);
    ctx.strokeStyle = s.color;
    ctx.globalAlpha = alpha * 0.9;
    ctx.lineWidth = 7.5 * (0.4 + 0.6 * alpha);
    ctx.lineCap = "round";
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  // Shatter shockwave rings
  for (const ev of trace.shatterEvents) {
    const age = frame - ev.frame;
    if (age < 0 || age > 30) continue;
    const u = age / 30;
    ctx.beginPath();
    ctx.arc(CX, CY, RING_RADII[ev.ring] + u * 70, 0, Math.PI * 2);
    ctx.strokeStyle = ev.ring === RING_COUNT - 1 ? SP_COLORS.lime : RING_COLORS[ev.ring];
    ctx.globalAlpha = (1 - u) * 0.72;
    ctx.lineWidth = 6 * (1 - u);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  // Central mechanical launch hub (visibly compresses during frames 0..14 and kicks Ball #1!)
  const pistonPulse = frame < LAUNCH_FRAME ? clamp01(frame / LAUNCH_FRAME) : Math.max(0, 1 - (frame - LAUNCH_FRAME) / 14);
  const hubR = 22 - pistonPulse * 4;
  ctx.beginPath();
  ctx.arc(CX, CY, hubR, 0, Math.PI * 2);
  ctx.fillStyle = "#0b1622";
  ctx.fill();
  ctx.strokeStyle = frame <= LAUNCH_FRAME + 10 ? SP_COLORS.lime : "rgba(158, 178, 196, 0.32)";
  ctx.lineWidth = 3;
  ctx.stroke();

  // Draw comet trails and glowing striker balls
  const fBase = frame * MAX_BALLS;
  const tBase = frame * MAX_BALLS * TRAIL_LEN;
  for (let i = 0; i < nBalls; i++) {
    const col = escaped ? SP_COLORS.lime : i === 0 ? "#ffffff" : RING_COLORS[trace.ballHueIdx[i]];
    // Comet trail
    for (let h = TRAIL_LEN - 1; h >= 1; h--) {
      const tx = trace.ballTrailX[tBase + i * TRAIL_LEN + h];
      const ty = trace.ballTrailY[tBase + i * TRAIL_LEN + h];
      const frac = 1 - h / TRAIL_LEN;
      ctx.fillStyle = col;
      ctx.globalAlpha = frac * 0.38;
      ctx.beginPath();
      ctx.arc(tx, ty, BALL_R * (0.35 + 0.55 * frac), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    const x = trace.ballX[fBase + i];
    const y = trace.ballY[fBase + i];
    // Crisp dark rim + bright core
    ctx.beginPath();
    ctx.arc(x, y, BALL_R + 2, 0, Math.PI * 2);
    ctx.fillStyle = "#03070b";
    ctx.fill();

    ctx.beginPath();
    ctx.arc(x, y, BALL_R, 0, Math.PI * 2);
    ctx.fillStyle = col;
    ctx.fill();

    ctx.beginPath();
    ctx.arc(x - 3, y - 3, BALL_R * 0.34, 0, Math.PI * 2);
    ctx.fillStyle = "#ffffff";
    ctx.fill();
  }

  // Bottom 12-ring indicator pills well above OyrenBrandLayer footer
  const pillW = 62;
  const pillGap = 10;
  const totalRowW = RING_COUNT * pillW + (RING_COUNT - 1) * pillGap;
  const startX = CX - totalRowW / 2;
  const rowY = SETPIECE_LAYOUT.footerBarY - 12;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = '700 17px ui-monospace, "JetBrains Mono", monospace';
  for (let r = 0; r < RING_COUNT; r++) {
    const px = startX + r * (pillW + pillGap);
    const broken = r < activeRing;
    const isCur = r === activeRing;
    ctx.fillStyle = broken
      ? "rgba(200, 255, 0, 0.2)"
      : isCur
        ? "rgba(56, 189, 248, 0.25)"
        : "rgba(15, 25, 36, 0.8)";
    ctx.strokeStyle = broken ? SP_COLORS.lime : isCur ? RING_COLORS[r] : "rgba(158, 178, 196, 0.22)";
    ctx.lineWidth = isCur ? 2.5 : 1.5;
    ctx.beginPath();
    ctx.roundRect(px, rowY, pillW, 28, 8);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = broken ? SP_COLORS.lime : isCur ? "#ffffff" : SP_COLORS.dim;
    ctx.fillText(`R${r + 1}`, px + pillW / 2, rowY + 14.5);
  }

  if (escaped) {
    paintPayoffBanner(
      ctx,
      CY,
      "ESCAPED!",
      `${nBalls} BALLS FREE · ALL ${RING_COUNT} RINGS SHATTERED`,
      payoffT,
    );
  }

  ctx.restore();
}

export function synthesizeRingEscapeAudio(trace: RingEscapeTrace): SetPieceAudioResult {
  // Include the 3-second end card tail so the triumphant resolving chord fades smoothly under the card!
  const audioFrames = trace.totalFrames + OYREN_END_CARD_FRAMES;
  const buf = newHitBuffer(audioFrames);

  // Subtle warm tension pad through the chase
  const payoffSec = trace.payoffFrame / FPS;
  addSoftPad(buf, { startSec: 0.1, durSec: payoffSec + 2.2, freqs: [110, 164.81], gain: 0.052 });
  addSoftPad(buf, { startSec: payoffSec * 0.45, durSec: payoffSec * 0.55 + 2.0, freqs: [146.83, 220], gain: 0.042 });

  // Mechanical spring launcher kick at LAUNCH_FRAME
  const launchSec = LAUNCH_FRAME / FPS;
  addThud(buf, { t: launchSec, gain: 0.36, hz: 120, pan: 0 });
  addTick(buf, { t: launchSec, gain: 0.2, hz: 1250, pan: 0 });

  // Thinned wall-hit metallic pentatonic pings (max 18/s so crisp, never harsh)
  const rawHits = trace.hitRipples.map((h) => ({
    t: h.frame / FPS,
    ring: h.ring,
    pan: h.pan,
    intensity: h.intensity,
  }));
  const hits = thinEvents(rawHits, 18);
  for (let i = 0; i < hits.length; i++) {
    const h = hits[i];
    const midi = scaleMidi(55, PENTATONIC_MAJOR, h.ring + (i % 5));
    addBell(buf, {
      t: h.t,
      freq: noteHz(midi),
      gain: 0.075 + h.intensity * 0.065,
      pan: h.pan,
      decay: 9.5,
      durSec: 0.28,
    });
    if (i % 2 === 0) {
      addTick(buf, { t: h.t, gain: 0.055, hz: 980 + h.ring * 45, pan: h.pan });
    }
  }

  // Ring shatter resonant chord pulses + whoosh shards
  for (const ev of trace.shatterEvents) {
    const isFinal = ev.ring === RING_COUNT - 1;
    const baseMidi = scaleMidi(55, PENTATONIC_MAJOR, ev.ring);
    addBoom(buf, { t: ev.t, gain: isFinal ? 0.56 : 0.24, seed: 30 + ev.ring });
    addWhoosh(buf, {
      t: ev.t,
      durSec: isFinal ? 0.7 : 0.32,
      gain: isFinal ? 0.22 : 0.12,
      fromHz: 320,
      toHz: 1400,
      seed: 100 + ev.ring * 13,
    });
    addBell(buf, { t: ev.t, freq: noteHz(baseMidi), gain: isFinal ? 0.28 : 0.17, pan: -0.22, decay: isFinal ? 1.5 : 4.2, durSec: isFinal ? 2.4 : 0.85 });
    addBell(buf, { t: ev.t + 0.03, freq: noteHz(baseMidi + 7), gain: isFinal ? 0.24 : 0.13, pan: 0.22, decay: isFinal ? 1.5 : 4.5, durSec: isFinal ? 2.4 : 0.8 });
    if (isFinal) {
      // Pre-payoff riser + soaring triumphant G-major-9th resolving chord ringing smoothly into the end card
      addRiser(buf, { t: Math.max(0, ev.t - 1.2), durSec: 1.2, gain: 0.14, fromHz: 220, toHz: 784 });
      for (const [delay, midi, pan] of [
        [0.06, 67, -0.35],
        [0.12, 71, 0.35],
        [0.18, 74, -0.18],
        [0.24, 79, 0.18],
      ] as const) {
        addBell(buf, { t: ev.t + delay, freq: noteHz(midi), gain: 0.22, pan, decay: 0.9, durSec: 4.5 });
      }
      addSoftPad(buf, { startSec: ev.t, durSec: 5.8, freqs: [noteHz(55), noteHz(62), noteHz(67)], gain: 0.14 });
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
  const peakDb = 20 * Math.log10(Math.max(1e-9, peak));
  const rmsDb = 20 * Math.log10(Math.max(1e-9, rms));
  return { wav: out.wav, peakDb, rmsDb };
}

export const RING_ESCAPE_SETPIECE: SetPieceModule<RingEscapeTrace> = {
  get spec() {
    return getRingEscapeSpec();
  },
  simulate: simulateRingEscape,
  paint: paintRingEscapeFrame,
  synthesizeAudio: synthesizeRingEscapeAudio,
};
