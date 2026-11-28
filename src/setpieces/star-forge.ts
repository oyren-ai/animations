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
 * SetPieceStarForge — "64 ATOMS: WILL IT IGNITE A STAR?"
 *
 * Circular magnetic fusion crucible centred at (540, 1068):
 * - A top mechanical plasma nozzle pulses open and injects 64 Hydrogen (H) atoms one by one.
 * - Matching-tier atoms visibly link with glowing plasma tethers when close and fuse on contact:
 *   Tier 0: H -> Tier 1: He -> Tier 2: C -> Tier 3: Ne -> Tier 4: Si -> Tier 5: Fe -> Tier 6: STAR!
 * - 63 deterministic binary fusions climb the 7-tier stellar badge bar until the last two massive
 *   Iron (Fe) cores slam together and ignite the blazing Oyren-lime-and-gold STAR at the center.
 *
 * Pure deterministic IEEE arithmetic (+ - * / sqrt) so Node stereo audio and browser Canvas video stay bit-identical.
 */

const FPS = SETPIECE_LAYOUT.fps;
const SUBSTEPS = 4;
const DT = 1 / (FPS * SUBSTEPS);
const HOLD_FRAMES = 210; // 3.5 s payoff celebration hold
const TOTAL_ATOMS = 64;
const TOTAL_FUSIONS = TOTAL_ATOMS - 1; // 63
const MAX_ACTIVE = TOTAL_ATOMS;
const CX = SETPIECE_LAYOUT.centerX;
const CY = 1072;
const RING_R = 420;
const MOUTH_HALF_W = 54;
const INJECT_Y = CY - RING_R - 14;
const FIRST_DROP_FRAME = 8;
const DROP_INTERVAL = 30; // 0.50 s between injections -> 64 drops finish at ~31.6 s -> STAR ignites ~36-38 s

export const STAR_FORGE_SEED = 20261202;

export interface StellarTier {
  readonly symbol: string;
  readonly name: string;
  readonly radius: number;
  readonly color: string;
  readonly rim: string;
  readonly textColor: string;
}

export const STELLAR_TIERS: readonly StellarTier[] = [
  { symbol: "H", name: "HYDROGEN", radius: 22, color: "#0b2e44", rim: "#38bdf8", textColor: "#e0f2fe" },
  { symbol: "He", name: "HELIUM", radius: 30, color: "#0b3536", rim: "#2dd4bf", textColor: "#ccfbf1" },
  { symbol: "C", name: "CARBON", radius: 40, color: "#1c2254", rim: "#818cf8", textColor: "#e0e7ff" },
  { symbol: "Ne", name: "NEON", radius: 52, color: "#311852", rim: "#c084fc", textColor: "#f3e8ff" },
  { symbol: "Si", name: "SILICON", radius: 66, color: "#4c1430", rim: "#fb7185", textColor: "#ffe4e6" },
  { symbol: "Fe", name: "IRON", radius: 84, color: "#4a2c0a", rim: "#fbbf24", textColor: "#fef3c7" },
  { symbol: "STAR", name: "STAR", radius: 112, color: "#2a3c06", rim: "#c8ff00", textColor: "#ffffff" },
];

export interface DropEvent {
  readonly frame: number;
  readonly t: number;
  readonly index: number;
}

export interface FusionEvent {
  readonly frame: number;
  readonly t: number;
  readonly newTier: number;
  readonly x: number;
  readonly y: number;
  readonly fusionNumber: number;
}

export interface ForgeBounceEvent {
  readonly frame: number;
  readonly t: number;
  readonly tier: number;
  readonly pan: number;
  readonly speed: number;
}

export interface ForgeSpark {
  readonly startFrame: number;
  readonly x0: number;
  readonly y0: number;
  readonly vx: number;
  readonly vy: number;
  readonly color: string;
  readonly size: number;
}

export interface StarForgeTrace {
  readonly totalFrames: number;
  readonly payoffFrame: number;
  readonly drops: readonly DropEvent[];
  readonly fusions: readonly FusionEvent[];
  readonly bounces: readonly ForgeBounceEvent[];
  readonly sparks: readonly ForgeSpark[];
  readonly droppedAt: Uint8Array;
  readonly fusionCountAt: Uint8Array;
  readonly maxTierAt: Uint8Array;
  readonly activeCountAt: Uint8Array;
  readonly orbX: Float32Array;
  readonly orbY: Float32Array;
  readonly orbTier: Uint8Array;
}

let cachedForgeTrace: StarForgeTrace | null = null;

export function simulateStarForge(): StarForgeTrace {
  if (cachedForgeTrace) return cachedForgeTrace;

  const rand = createMulberry32(STAR_FORGE_SEED);
  const MAX_FRAMES = 48 * FPS;

  const droppedAt = new Uint8Array(MAX_FRAMES);
  const fusionCountAt = new Uint8Array(MAX_FRAMES);
  const maxTierAt = new Uint8Array(MAX_FRAMES);
  const activeCountAt = new Uint8Array(MAX_FRAMES);
  const orbX = new Float32Array(MAX_FRAMES * MAX_ACTIVE);
  const orbY = new Float32Array(MAX_FRAMES * MAX_ACTIVE);
  const orbTier = new Uint8Array(MAX_FRAMES * MAX_ACTIVE);

  const ox = new Float64Array(MAX_ACTIVE);
  const oy = new Float64Array(MAX_ACTIVE);
  const ovx = new Float64Array(MAX_ACTIVE);
  const ovy = new Float64Array(MAX_ACTIVE);
  const otier = new Uint8Array(MAX_ACTIVE);
  const oage = new Int32Array(MAX_ACTIVE);

  let count = 0;
  let dropped = 0;
  let fusionCount = 0;
  let highestTier = 0;
  let payoffFrame = -1;

  const drops: DropEvent[] = [];
  const fusions: FusionEvent[] = [];
  const bounces: ForgeBounceEvent[] = [];
  const sparks: ForgeSpark[] = [];

  const GRAVITY = 560;
  let totalFrames = MAX_FRAMES;

  for (let frame = 0; frame < MAX_FRAMES; frame++) {
    // Inject 64 Hydrogen atoms one by one from the top mechanical plasma nozzle
    if (dropped < TOTAL_ATOMS && frame >= FIRST_DROP_FRAME && (frame - FIRST_DROP_FRAME) % DROP_INTERVAL === 0) {
      const idx = dropped++;
      const angle = idx === 0 ? -0.14 : idx === 1 ? 0.14 : (rand() - 0.5) * 1.15;
      const spd = idx < 2 ? 290 : 240 + rand() * 140;
      ox[count] = CX + (idx === 0 ? -12 : idx === 1 ? 12 : (rand() - 0.5) * 28);
      oy[count] = INJECT_Y + 26;
      ovx[count] = Math.sin(angle) * spd;
      ovy[count] = Math.cos(angle) * spd + 135;
      otier[count] = 0;
      oage[count] = 0;
      count++;
      drops.push({ frame, t: frame / FPS, index: idx });
    }

    const allDropped = dropped >= TOTAL_ATOMS;
    const postDropSec = allDropped ? Math.max(0, (frame - (FIRST_DROP_FRAME + (TOTAL_ATOMS - 1) * DROP_INTERVAL)) / FPS) : 0;

    for (let sub = 0; sub < SUBSTEPS; sub++) {
      // Gentle pairwise attraction between same-tier pairs + physics integration
      for (let i = 0; i < count; i++) {
        oage[i]++;
        if (otier[i] === 6) {
          // Newly ignited STAR glides gracefully to the dead center of the crucible!
          ovx[i] += (CX - ox[i]) * 7.5 * DT;
          ovy[i] += (CY - oy[i]) * 7.5 * DT;
          ovx[i] *= 0.96;
          ovy[i] *= 0.96;
        } else {
          // Ease gravity gradually after all 64 atoms drop so massive cores orbit freely in magnetic suspension
          const grav = allDropped ? GRAVITY * Math.max(0.18, 1 - postDropSec * 0.09) : GRAVITY;
          ovy[i] += grav * DT;
          if (allDropped) {
            // Subtle magnetic crucible swirl prevents small cores from lodging behind giant Iron cores
            const cdx = ox[i] - CX;
            const cdy = oy[i] - CY;
            const cd = Math.sqrt(cdx * cdx + cdy * cdy) + 1e-4;
            const swirl = 72 * (1 + postDropSec * 0.18);
            ovx[i] += (-cdy / cd) * swirl * DT;
            ovy[i] += (cdx / cd) * swirl * DT;
          }
          ovx[i] *= 0.9985;
          ovy[i] *= 0.9985;
        }
      }

      // Same-tier magnetic attraction so matching pairs visibly pull together and fuse cleanly
      const pullBoost = allDropped ? 1.2 + postDropSec * 0.62 : 1.08;
      for (let i = 0; i < count; i++) {
        for (let j = i + 1; j < count; j++) {
          if (otier[i] !== otier[j] || otier[i] >= 6) continue;
          const dx = ox[j] - ox[i];
          const dy = oy[j] - oy[i];
          const d2 = dx * dx + dy * dy;
          const rSum = STELLAR_TIERS[otier[i]].radius * 2;
          const attractRange = allDropped ? RING_R * 2.5 : rSum * 4.8;
          if (d2 > 1e-4 && d2 < attractRange * attractRange) {
            const d = Math.sqrt(d2);
            const strength = (340 + otier[i] * 115) * pullBoost * (1.28 - 0.5 * (d / attractRange));
            const ax = (dx / d) * strength * DT;
            const ay = (dy / d) * strength * DT;
            ovx[i] += ax;
            ovy[i] += ay;
            ovx[j] -= ax;
            ovy[j] -= ay;
          }
        }
      }

      // Integrate positions & bounce inside the circular containment crucible
      for (let i = 0; i < count; i++) {
        ox[i] += ovx[i] * DT;
        oy[i] += ovy[i] * DT;
        const r = STELLAR_TIERS[otier[i]].radius;
        const dx = ox[i] - CX;
        const dy = oy[i] - CY;
        const dist = Math.sqrt(dx * dx + dy * dy);
        const maxDist = RING_R - r - 4;
        if (dist > maxDist && dist > 1e-6) {
          const nx = dx / dist;
          const ny = dy / dist;
          ox[i] = CX + nx * maxDist;
          oy[i] = CY + ny * maxDist;
          const vn = ovx[i] * nx + ovy[i] * ny;
          if (vn > 0) {
            ovx[i] -= 1.82 * vn * nx;
            ovy[i] -= 1.82 * vn * ny;
            if (vn > 150) {
              bounces.push({
                frame,
                t: frame / FPS,
                tier: otier[i],
                pan: clamp((ox[i] - CX) / RING_R, -0.8, 0.8),
                speed: vn,
              });
            }
          }
        }
      }

      // Collisions & binary fusions
      let fusedAny = true;
      let safety = 0;
      while (fusedAny && safety++ < 6) {
        fusedAny = false;
        for (let i = 0; i < count && !fusedAny; i++) {
          for (let j = i + 1; j < count; j++) {
            const dx = ox[j] - ox[i];
            const dy = oy[j] - oy[i];
            const ri = STELLAR_TIERS[otier[i]].radius;
            const rj = STELLAR_TIERS[otier[j]].radius;
            const minD = ri + rj;
            const d2 = dx * dx + dy * dy;
            if (d2 >= minD * minD) continue;

            if (otier[i] === otier[j] && otier[i] < 6 && oage[i] > 12 && oage[j] > 12) {
              // FUSION!
              const newTier = otier[i] + 1;
              const mx = (ox[i] + ox[j]) * 0.5;
              const my = (oy[i] + oy[j]) * 0.5;
              const mvx = (ovx[i] + ovx[j]) * 0.42;
              const mvy = (ovy[i] + ovy[j]) * 0.42 - 90;

              ox[i] = mx;
              oy[i] = my;
              ovx[i] = mvx;
              ovy[i] = mvy;
              otier[i] = newTier;
              oage[i] = 0;

              // Remove orb j by swapping with last
              const last = count - 1;
              ox[j] = ox[last];
              oy[j] = oy[last];
              ovx[j] = ovx[last];
              ovy[j] = ovy[last];
              otier[j] = otier[last];
              oage[j] = oage[last];
              count--;

              // Physical shockwave kick to nearby orbs
              for (let k = 0; k < count; k++) {
                if (k === i) continue;
                const sx = ox[k] - mx;
                const sy = oy[k] - my;
                const sd = Math.sqrt(sx * sx + sy * sy);
                if (sd > 1e-4 && sd < 240) {
                  const push = (1 - sd / 240) * (120 + newTier * 45);
                  ovx[k] += (sx / sd) * push;
                  ovy[k] += (sy / sd) * push;
                }
              }

              fusionCount++;
              if (newTier > highestTier) highestTier = newTier;

              fusions.push({
                frame,
                t: frame / FPS,
                newTier,
                x: mx,
                y: my,
                fusionNumber: fusionCount,
              });

              const sparkN = 12 + newTier * 4;
              const col = STELLAR_TIERS[newTier].rim;
              for (let s = 0; s < sparkN; s++) {
                const a = (s / sparkN) * Math.PI * 2 + rand() * 0.35;
                const sp = 140 + rand() * (160 + newTier * 45);
                sparks.push({
                  startFrame: frame,
                  x0: mx,
                  y0: my,
                  vx: Math.cos(a) * sp,
                  vy: Math.sin(a) * sp,
                  color: col,
                  size: 3 + newTier * 0.8 + rand() * 2.5,
                });
              }

              if (newTier === 6 && payoffFrame < 0) {
                payoffFrame = frame;
              }
              fusedAny = true;
              break;
            } else {
              // Elastic cross-tier collision
              const d = Math.max(1e-4, Math.sqrt(d2));
              const nx = dx / d;
              const ny = dy / d;
              const overlap = minD - d;
              const mi = ri * ri;
              const mj = rj * rj;
              const invSum = 1 / (mi + mj);
              ox[i] -= nx * overlap * (mj * invSum);
              oy[i] -= ny * overlap * (mj * invSum);
              ox[j] += nx * overlap * (mi * invSum);
              oy[j] += ny * overlap * (mi * invSum);

              const rvx = ovx[j] - ovx[i];
              const rvy = ovy[j] - ovy[i];
              const vn = rvx * nx + rvy * ny;
              if (vn < 0) {
                const restitution = 0.78;
                const jImp = (-(1 + restitution) * vn) / (1 / mi + 1 / mj);
                ovx[i] -= (jImp / mi) * nx;
                ovy[i] -= (jImp / mi) * ny;
                ovx[j] += (jImp / mj) * nx;
                ovy[j] += (jImp / mj) * ny;
              }
            }
          }
        }
      }
    }

    droppedAt[frame] = dropped;
    fusionCountAt[frame] = fusionCount;
    maxTierAt[frame] = highestTier;
    activeCountAt[frame] = count;
    const base = frame * MAX_ACTIVE;
    for (let i = 0; i < count; i++) {
      orbX[base + i] = ox[i];
      orbY[base + i] = oy[i];
      orbTier[base + i] = otier[i];
    }

    if (payoffFrame >= 0 && frame >= payoffFrame + HOLD_FRAMES) {
      totalFrames = frame + 1;
      break;
    }
  }

  if (payoffFrame < 0) {
    payoffFrame = totalFrames - HOLD_FRAMES;
  }

  cachedForgeTrace = {
    totalFrames,
    payoffFrame,
    drops,
    fusions,
    bounces,
    sparks,
    droppedAt: droppedAt.subarray(0, totalFrames),
    fusionCountAt: fusionCountAt.subarray(0, totalFrames),
    maxTierAt: maxTierAt.subarray(0, totalFrames),
    activeCountAt: activeCountAt.subarray(0, totalFrames),
    orbX: orbX.subarray(0, totalFrames * MAX_ACTIVE),
    orbY: orbY.subarray(0, totalFrames * MAX_ACTIVE),
    orbTier: orbTier.subarray(0, totalFrames * MAX_ACTIVE),
  };
  return cachedForgeTrace;
}

export function getStarForgeSpec(): SetPieceSpec {
  const trace = simulateStarForge();
  return {
    id: "SetPieceStarForge",
    slug: "setpiece-star-forge",
    title: "64 Atoms Star Forge",
    questionPrefix: "64 ATOMS:",
    questionHighlight: "WILL IT IGNITE A STAR?",
    ruleLine1: "64 Hydrogen atoms drop from the injector. Matching pairs fuse.",
    ruleLine2: "Climb 7 stellar tiers: H -> He -> C -> Ne -> Si -> Fe -> STAR.",
    seed: STAR_FORGE_SEED,
    totalFrames: trace.totalFrames,
    holdFrames: HOLD_FRAMES,
    payoffFrame: trace.payoffFrame,
  };
}

export function paintStarForgeFrame(
  ctx: CanvasRenderingContext2D,
  trace: StarForgeTrace,
  rawFrame: number,
): void {
  const frame = clamp(Math.floor(rawFrame), 0, trace.totalFrames - 1);
  const t = frame / FPS;
  const dropped = trace.droppedAt[frame];
  const fusions = trace.fusionCountAt[frame];
  const maxTier = trace.maxTierAt[frame];
  const activeCount = trace.activeCountAt[frame];
  const ignited = maxTier >= 6;
  const payoffT = ignited ? clamp01((frame - trace.payoffFrame) / 32) : 0;

  paintSetPieceBackdrop(ctx, frame, ignited ? "200, 255, 0" : "129, 140, 248");

  const tierObj = STELLAR_TIERS[maxTier];
  const counterText = ignited ? "STAR IGNITED!" : `TIER ${maxTier + 1}: ${tierObj.name}`;
  const counterColor = ignited ? SP_COLORS.lime : maxTier >= 4 ? tierObj.rim : SP_COLORS.ink;
  const subCounterText = ignited
    ? `${TOTAL_FUSIONS} / ${TOTAL_FUSIONS} FUSIONS · FINAL TIER EARNED`
    : `${dropped} / ${TOTAL_ATOMS} ATOMS · ${fusions} / ${TOTAL_FUSIONS} FUSIONS`;

  paintSetPieceChrome(ctx, {
    questionPrefix: "64 ATOMS:",
    questionHighlight: "WILL IT IGNITE A STAR?",
    ruleLine1: "64 Hydrogen atoms drop from the injector. Matching pairs fuse.",
    ruleLine2: "Climb 7 stellar tiers: H -> He -> C -> Ne -> Si -> Fe -> STAR.",
    counterText,
    counterColor,
    subCounterText,
    progress: fusions / TOTAL_FUSIONS,
    seed: STAR_FORGE_SEED,
  });

  ctx.save();

  // 7-tier stellar ladder badges cleanly centered above the crucible (y = 496..534)
  const badgeW = 104;
  const badgeGap = 12;
  const rowW = STELLAR_TIERS.length * badgeW + (STELLAR_TIERS.length - 1) * badgeGap;
  const bx0 = CX - rowW / 2;
  const by0 = 496;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = '800 20px ui-monospace, "JetBrains Mono", monospace';
  for (let k = 0; k < STELLAR_TIERS.length; k++) {
    const st = STELLAR_TIERS[k];
    const unlocked = k <= maxTier;
    const isTop = k === maxTier;
    const x = bx0 + k * (badgeW + badgeGap);
    ctx.fillStyle = unlocked ? st.color : "rgba(12, 20, 30, 0.78)";
    ctx.strokeStyle = unlocked ? st.rim : "rgba(158, 178, 196, 0.2)";
    ctx.lineWidth = isTop ? 3 : 1.5;
    ctx.beginPath();
    ctx.roundRect(x, by0, badgeW, 38, 10);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = unlocked ? st.rim : SP_COLORS.dim;
    ctx.fillText(st.symbol, x + badgeW / 2, by0 + 19.5);
  }

  // Circular magnetic containment crucible with open top plasma injector mouth
  const mouthHalfAngle = Math.asin(MOUTH_HALF_W / RING_R);
  const startAng = -Math.PI / 2 + mouthHalfAngle;
  const endAng = Math.PI * 1.5 - mouthHalfAngle;

  // Inner subtle cosmic radial depth
  const crucGrad = ctx.createRadialGradient(CX, CY, 30, CX, CY, RING_R);
  crucGrad.addColorStop(0, ignited ? "rgba(200, 255, 0, 0.22)" : "rgba(99, 102, 241, 0.14)");
  crucGrad.addColorStop(0.7, "rgba(8, 15, 25, 0.82)");
  crucGrad.addColorStop(1, "rgba(4, 9, 16, 0.94)");
  ctx.beginPath();
  ctx.arc(CX, CY, RING_R, 0, Math.PI * 2);
  ctx.fillStyle = crucGrad;
  ctx.fill();

  // Crucible outer luminous rim (leaves top mouth open cleanly)
  ctx.beginPath();
  ctx.arc(CX, CY, RING_R, startAng, endAng);
  ctx.strokeStyle = ignited ? SP_COLORS.lime : "rgba(226, 232, 240, 0.78)";
  ctx.lineWidth = ignited ? 6.5 : 5;
  ctx.lineCap = "round";
  ctx.stroke();

  // Top mechanical plasma injector nozzle + recoil flash on each drop
  let dropFlash = 0;
  for (let i = trace.drops.length - 1; i >= 0; i--) {
    const age = frame - trace.drops[i].frame;
    if (age >= 0 && age < 12) {
      dropFlash = Math.max(dropFlash, 1 - age / 12);
      break;
    }
    if (age >= 12) break;
  }
  const neckTop = CY - RING_R - 72;
  const neckBottom = CY - RING_R + 12;
  ctx.fillStyle = "#0e1a28";
  ctx.strokeStyle = dropFlash > 0.05 ? "#38bdf8" : "rgba(158, 178, 196, 0.45)";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.roundRect(CX - MOUTH_HALF_W, neckTop, MOUTH_HALF_W * 2, neckBottom - neckTop, 12);
  ctx.fill();
  ctx.stroke();

  // Injector valve glow bar
  ctx.fillStyle = dropped < TOTAL_ATOMS
    ? `rgba(56, 189, 248, ${(0.35 + dropFlash * 0.65).toFixed(3)})`
    : "rgba(200, 255, 0, 0.3)";
  ctx.beginPath();
  ctx.roundRect(CX - MOUTH_HALF_W + 14, neckTop + 14 + dropFlash * 8, (MOUTH_HALF_W - 14) * 2, 12, 6);
  ctx.fill();

  // Same-tier plasma attraction tethers (visible cause before every fusion!)
  const base = frame * MAX_ACTIVE;
  for (let i = 0; i < activeCount; i++) {
    const ti = trace.orbTier[base + i];
    if (ti >= 6) continue;
    const xi = trace.orbX[base + i];
    const yi = trace.orbY[base + i];
    const rSum = STELLAR_TIERS[ti].radius * 2;
    const maxLink = rSum * 3.1;
    for (let j = i + 1; j < activeCount; j++) {
      if (trace.orbTier[base + j] !== ti) continue;
      const xj = trace.orbX[base + j];
      const yj = trace.orbY[base + j];
      const d = Math.hypot(xj - xi, yj - yi);
      if (d < maxLink && d > 1) {
        const alpha = (1 - d / maxLink) * 0.62;
        ctx.strokeStyle = STELLAR_TIERS[ti].rim;
        ctx.globalAlpha = alpha;
        ctx.lineWidth = 2.5 + (1 - d / maxLink) * 2.5;
        ctx.beginPath();
        ctx.moveTo(xi, yi);
        ctx.lineTo(xj, yj);
        ctx.stroke();
      }
    }
  }
  ctx.globalAlpha = 1;

  // Fusion shockwave rings
  for (const fv of trace.fusions) {
    const age = frame - fv.frame;
    if (age < 0 || age > 30) continue;
    const u = age / 30;
    const tier = STELLAR_TIERS[fv.newTier];
    ctx.beginPath();
    ctx.arc(fv.x, fv.y, tier.radius * (0.85 + u * (fv.newTier === 6 ? 3.2 : 1.6)), 0, Math.PI * 2);
    ctx.strokeStyle = tier.rim;
    ctx.globalAlpha = (1 - u) * (fv.newTier === 6 ? 0.92 : 0.68);
    ctx.lineWidth = (fv.newTier === 6 ? 9 : 4.5) * (1 - u * 0.65);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  // Radial plasma sparks from fusions
  for (let i = 0; i < trace.sparks.length; i++) {
    const s = trace.sparks[i];
    const age = frame - s.startFrame;
    if (age < 0 || age > 32) continue;
    const dt = age / FPS;
    const alpha = 1 - age / 32;
    const sx = s.x0 + s.vx * dt;
    const sy = s.y0 + s.vy * dt;
    ctx.fillStyle = s.color;
    ctx.globalAlpha = alpha;
    ctx.beginPath();
    ctx.arc(sx, sy, s.size * alpha, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // Draw active orbs (with blazing solar coronal rays for Tier 6 STAR!)
  for (let i = 0; i < activeCount; i++) {
    const tierIdx = trace.orbTier[base + i];
    const st = STELLAR_TIERS[tierIdx];
    const x = trace.orbX[base + i];
    const y = trace.orbY[base + i];

    if (tierIdx === 6) {
      // Rotating coronal solar rays + warm radial halo
      const halo = ctx.createRadialGradient(x, y, st.radius * 0.4, x, y, st.radius * 2.9);
      halo.addColorStop(0, "rgba(255, 255, 240, 0.95)");
      halo.addColorStop(0.35, "rgba(200, 255, 0, 0.55)");
      halo.addColorStop(0.7, "rgba(251, 191, 36, 0.2)");
      halo.addColorStop(1, "rgba(200, 255, 0, 0)");
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(x, y, st.radius * 2.9, 0, Math.PI * 2);
      ctx.fill();

      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(t * 0.75);
      for (let ray = 0; ray < 12; ray++) {
        ctx.rotate((Math.PI * 2) / 12);
        ctx.fillStyle = ray % 2 === 0 ? "rgba(200, 255, 0, 0.52)" : "rgba(253, 224, 71, 0.45)";
        ctx.beginPath();
        ctx.moveTo(-14, -st.radius * 0.9);
        ctx.lineTo(0, -st.radius * (1.85 + 0.16 * Math.sin(t * 7 + ray)));
        ctx.lineTo(14, -st.radius * 0.9);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }

    // Crisp luminous orb body
    const g = ctx.createRadialGradient(x - st.radius * 0.28, y - st.radius * 0.28, st.radius * 0.12, x, y, st.radius);
    if (tierIdx === 6) {
      g.addColorStop(0, "#ffffff");
      g.addColorStop(0.55, "#eaff80");
      g.addColorStop(1, "#c8ff00");
    } else {
      g.addColorStop(0, st.rim);
      g.addColorStop(0.32, st.color);
      g.addColorStop(1, "#050b12");
    }
    ctx.beginPath();
    ctx.arc(x, y, st.radius, 0, Math.PI * 2);
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = st.rim;
    ctx.lineWidth = tierIdx === 6 ? 5 : 3.5;
    ctx.stroke();

    // Symbol label cleanly centred inside orb
    ctx.fillStyle = tierIdx === 6 ? "#03080a" : st.textColor;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const fontSize = Math.round(st.radius * (st.symbol.length > 2 ? 0.44 : st.symbol.length === 2 ? 0.68 : 0.85));
    ctx.font = `900 ${fontSize}px "Inter Variable", Inter, sans-serif`;
    ctx.fillText(st.symbol, x, y + 1);
  }

  // Bottom status bar showing live atom pool
  const statusY = SETPIECE_LAYOUT.footerBarY;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = '700 22px ui-monospace, "JetBrains Mono", monospace';
  ctx.fillStyle = ignited ? SP_COLORS.lime : SP_COLORS.muted;
  ctx.fillText(
    ignited
      ? "ALL 64 HYDROGEN ATOMS FUSED INTO 1 STAR"
      : `ACTIVE CORES IN CRUCIBLE: ${activeCount}  ·  NEXT DROP: ${Math.min(TOTAL_ATOMS, dropped)} / ${TOTAL_ATOMS}`,
    CX,
    statusY,
  );

  if (ignited) {
    paintPayoffBanner(
      ctx,
      CY + 245,
      "STAR IGNITED!",
      "64 ATOMS -> 63 FUSIONS -> FINAL TIER",
      payoffT,
    );
  }

  ctx.restore();
}

export function synthesizeStarForgeAudio(trace: StarForgeTrace): SetPieceAudioResult {
  const audioFrames = trace.totalFrames + OYREN_END_CARD_FRAMES;
  const buf = newHitBuffer(audioFrames);
  const payoffSec = trace.payoffFrame / FPS;

  // Warm cosmic sub-pad climbing gently with stellar synthesis
  addSoftPad(buf, { startSec: 0.1, durSec: payoffSec + 2.0, freqs: [98.0, 146.83], gain: 0.048 });
  addSoftPad(buf, { startSec: payoffSec * 0.5, durSec: payoffSec * 0.5 + 2.0, freqs: [146.83, 220], gain: 0.04 });

  // Soft pneumatic plasma nozzle ticks for drops
  for (const d of trace.drops) {
    addTick(buf, { t: d.t, gain: 0.075, hz: 880 + (d.index % 8) * 35, pan: 0 });
  }

  // Thinned wall bounces (max 11/s)
  const bounces = thinEvents(trace.bounces, 11);
  for (const b of bounces) {
    addThud(buf, {
      t: b.t,
      gain: 0.06 + clamp01(b.speed / 500) * 0.07,
      hz: Math.max(62, 130 - b.tier * 12),
      pan: b.pan,
      durSec: 0.12,
    });
  }

  // Rising harmonic fusion chords for every binary merge (tier 1..6)
  for (const fv of trace.fusions) {
    const pan = clamp((fv.x - CX) / RING_R, -0.78, 0.78);
    const isStar = fv.newTier === 6;
    const baseMidi = scaleMidi(50, PENTATONIC_MAJOR, fv.newTier * 2 + (fv.fusionNumber % 3));
    if (isStar) {
      addRiser(buf, { t: Math.max(0, fv.t - 1.3), durSec: 1.3, gain: 0.15, fromHz: 196, toHz: 784 });
      addBoom(buf, { t: fv.t, gain: 0.6, seed: 707 });
      addWhoosh(buf, { t: fv.t, durSec: 0.85, gain: 0.24, fromHz: 260, toHz: 1500, seed: 777 });
      for (const [delay, midi, p] of [
        [0.0, 62, 0.0],
        [0.06, 66, -0.35],
        [0.12, 69, 0.35],
        [0.18, 74, -0.2],
        [0.24, 78, 0.2],
      ] as const) {
        addBell(buf, { t: fv.t + delay, freq: noteHz(midi), gain: 0.22, pan: p, decay: 0.85, durSec: 4.8 });
      }
      addSoftPad(buf, { startSec: fv.t, durSec: 5.8, freqs: [noteHz(50), noteHz(57), noteHz(62)], gain: 0.14 });
    } else {
      addBell(buf, {
        t: fv.t,
        freq: noteHz(baseMidi),
        gain: 0.12 + fv.newTier * 0.025,
        pan,
        decay: Math.max(2.6, 6.2 - fv.newTier * 0.6),
        durSec: 0.55 + fv.newTier * 0.12,
      });
      if (fv.newTier >= 2) {
        addBell(buf, {
          t: fv.t + 0.02,
          freq: noteHz(baseMidi + 7),
          gain: 0.08 + fv.newTier * 0.018,
          pan: -pan * 0.5,
          decay: 4.0,
          durSec: 0.65,
        });
      }
      if (fv.newTier >= 4) {
        addBoom(buf, { t: fv.t, gain: 0.16 + (fv.newTier - 4) * 0.1, seed: 40 + fv.fusionNumber });
      }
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

export const STAR_FORGE_SETPIECE: SetPieceModule<StarForgeTrace> = {
  get spec() {
    return getStarForgeSpec();
  },
  simulate: simulateStarForge,
  paint: paintStarForgeFrame,
  synthesizeAudio: synthesizeStarForgeAudio,
};
