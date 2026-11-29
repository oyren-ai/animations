import { VIDEO } from "../settings.ts";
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

const BUCKET_CAPACITY = 8;
const REFILL_RATE = 2; // 2 tokens / sec (every 0.50 s)
const INITIAL_TOKENS = 6;
const SCENE_SECONDS = 24.5;
const TOTAL_FRAMES = Math.round(SCENE_SECONDS * VIDEO.fps);
const PAYOFF_FRAME = Math.round(21.2 * VIDEO.fps);
const HOLD_FRAMES = TOTAL_FRAMES - PAYOFF_FRAME;

const NOZZLE_Y = 474;
const BUCKET_TOP = 610;
const BUCKET_W = 196;
const BUCKET_H = 382;
const BUCKET_X = CODE_REEL_LAYOUT.centerX - BUCKET_W / 2;
const RAIL_Y = 1152;
const GATE_X = CODE_REEL_LAYOUT.centerX;

const CODE_LINES: readonly CodeLine[] = [
  {
    tokens: [
      { text: "function ", color: CR_SYNTAX.kw },
      { text: "allowRequest", color: CR_SYNTAX.fn },
      { text: "(bucket, dt) {", color: CR_SYNTAX.ident },
    ],
  },
  {
    tokens: [
      { text: "  bucket.tokens = ", color: CR_SYNTAX.ident },
      { text: "Math.min", color: CR_SYNTAX.fn },
      { text: "(", color: CR_SYNTAX.ident },
      { text: "8", color: CR_SYNTAX.num },
      { text: ", tokens + dt * ", color: CR_SYNTAX.ident },
      { text: "2", color: CR_SYNTAX.num },
      { text: ");", color: CR_SYNTAX.ident },
    ],
  },
  {
    tokens: [
      { text: "  if (bucket.tokens >= ", color: CR_SYNTAX.kw },
      { text: "1", color: CR_SYNTAX.num },
      { text: ") {", color: CR_SYNTAX.ident },
    ],
  },
  {
    tokens: [
      { text: "    bucket.tokens -= ", color: CR_SYNTAX.ident },
      { text: "1", color: CR_SYNTAX.num },
      { text: ";", color: CR_SYNTAX.ident },
    ],
  },
  {
    tokens: [
      { text: "    return ", color: CR_SYNTAX.kw },
      { text: "{ status: ", color: CR_SYNTAX.ident },
      { text: "200", color: CR_SYNTAX.lime },
      { text: ", ok: true };", color: CR_SYNTAX.ident },
    ],
  },
  {
    tokens: [
      { text: "  } ", color: CR_SYNTAX.ident },
      { text: "return ", color: CR_SYNTAX.kw },
      { text: "{ status: ", color: CR_SYNTAX.ident },
      { text: "429", color: CR_COLORS.coral },
      { text: ", error: ", color: CR_SYNTAX.ident },
      { text: '"RATE_LIMIT"', color: CR_SYNTAX.str },
      { text: " }; }", color: CR_SYNTAX.ident },
    ],
  },
];

export interface TokenRefillEvent {
  readonly frame: number;
  readonly overflow: boolean;
  readonly tokensAfter: number;
}

export interface RequestEvent {
  readonly id: number;
  readonly spawnFrame: number;
  readonly gateFrame: number;
  readonly allowed: boolean;
  readonly tokensAfter: number;
  readonly phase: "steady" | "burst" | "recovery";
}

export interface TokenBucketTrace {
  readonly refills: readonly TokenRefillEvent[];
  readonly requests: readonly RequestEvent[];
  readonly tokensByFrame: Uint8Array;
  readonly allowedByFrame: Uint16Array;
  readonly rejectedByFrame: Uint16Array;
  readonly totalAllowed: number;
  readonly totalRejected: number;
  readonly totalFrames: number;
}

const TRAVEL_FRAMES = 44; // time for a request orb to roll from left rail edge to the intake gate

function buildRequestSchedule(): Array<{ gateSec: number; phase: "steady" | "burst" | "recovery" }> {
  const items: Array<{ gateSec: number; phase: "steady" | "burst" | "recovery" }> = [];
  // Act 1: Steady traffic (0.9 s .. 5.4 s, every 0.75 s = 1.33 req/s < 2.0 refill/s)
  for (let t = 0.9; t <= 5.4; t += 0.75) {
    items.push({ gateSec: Number(t.toFixed(3)), phase: "steady" });
  }
  // Act 2: Heavy 32-request traffic surge (6.0 s .. 13.75 s, every 0.25 s = 4.0 req/s = 2× refill rate!)
  // Drains all 8 buffered tokens by ~10 s, then visibly sheds ~9 HTTP 429 rejections while live refills rescue alternating packets.
  for (let i = 0; i < 32; i++) {
    items.push({ gateSec: Number((6.0 + i * 0.25).toFixed(3)), phase: "burst" });
  }
  // Act 3: Recovery (16.4 s .. 20.6 s, every 0.84 s) -> nozzle visibly refills reservoir and gate re-opens
  for (let i = 0; i < 6; i++) {
    items.push({ gateSec: Number((16.4 + i * 0.84).toFixed(3)), phase: "recovery" });
  }
  return items;
}

let cachedBucketTrace: TokenBucketTrace | null = null;

export function simulateTokenBucket(): TokenBucketTrace {
  if (cachedBucketTrace) return cachedBucketTrace;

  const schedule = buildRequestSchedule();
  const refillFrames = new Set<number>();
  for (let step = 1; step * 30 < PAYOFF_FRAME + 30; step++) {
    refillFrames.add(step * 30); // every 0.50 s at 60 fps = 2 tokens/sec
  }

  const reqAtGate = new Map<number, { id: number; phase: "steady" | "burst" | "recovery" }[]>();
  schedule.forEach((item, idx) => {
    const gf = Math.round(item.gateSec * VIDEO.fps);
    const list = reqAtGate.get(gf) ?? [];
    list.push({ id: idx + 1, phase: item.phase });
    reqAtGate.set(gf, list);
  });

  let tokens = INITIAL_TOKENS;
  let allowed = 0;
  let rejected = 0;
  const refills: TokenRefillEvent[] = [];
  const requests: RequestEvent[] = [];
  const tokensByFrame = new Uint8Array(TOTAL_FRAMES);
  const allowedByFrame = new Uint16Array(TOTAL_FRAMES);
  const rejectedByFrame = new Uint16Array(TOTAL_FRAMES);

  for (let frame = 0; frame < TOTAL_FRAMES; frame++) {
    if (refillFrames.has(frame)) {
      const overflow = tokens >= BUCKET_CAPACITY;
      if (!overflow) tokens++;
      refills.push({ frame, overflow, tokensAfter: tokens });
    }
    const arrivals = reqAtGate.get(frame);
    if (arrivals) {
      for (const req of arrivals) {
        const ok = tokens >= 1;
        if (ok) {
          tokens--;
          allowed++;
        } else {
          rejected++;
        }
        requests.push({
          id: req.id,
          spawnFrame: Math.max(0, frame - TRAVEL_FRAMES),
          gateFrame: frame,
          allowed: ok,
          tokensAfter: tokens,
          phase: req.phase,
        });
      }
    }
    tokensByFrame[frame] = tokens;
    allowedByFrame[frame] = allowed;
    rejectedByFrame[frame] = rejected;
  }

  cachedBucketTrace = {
    refills,
    requests,
    tokensByFrame,
    allowedByFrame,
    rejectedByFrame,
    totalAllowed: allowed,
    totalRejected: rejected,
    totalFrames: TOTAL_FRAMES,
  };
  return cachedBucketTrace;
}

export const TOKEN_BUCKET_SPEC: CodeReelSpec = {
  id: "TokenBucketFlow",
  slug: "code-reel-token-bucket",
  title: "Token Bucket Rate Limiter",
  sourcePath: "src/code-reels/token-bucket-flow.ts",
  questionPrefix: "TOKEN BUCKET:",
  questionHighlight: "WILL THE BURST SURVIVE?",
  ruleLine: "Refill: 2 tokens/sec · Capacity: 8 · Each API request costs 1 token",
  seed: 20261131,
  totalFrames: TOTAL_FRAMES,
  payoffFrame: PAYOFF_FRAME,
  holdFrames: HOLD_FRAMES,
};

function phaseAt(frame: number): { label: string; color: string } {
  const t = frame / VIDEO.fps;
  if (t < 5.8) return { label: "PHASE 1 · STEADY TRAFFIC (1.3 REQ/S)", color: CR_COLORS.cyan };
  if (t < 14.4) return { label: "PHASE 2 · TRAFFIC SURGE (4.0 REQ/S)", color: CR_COLORS.coral };
  return { label: "PHASE 3 · RECOVERY & REFILL", color: CR_COLORS.lime };
}

export function paintTokenBucket(ctx: CanvasRenderingContext2D, trace: TokenBucketTrace, frame: number): void {
  const f = Math.min(frame, trace.totalFrames - 1);
  const tokens = trace.tokensByFrame[f];
  const allowed = trace.allowedByFrame[f];
  const rejected = trace.rejectedByFrame[f];
  const phase = phaseAt(f);
  const cx = CODE_REEL_LAYOUT.centerX;

  paintCodeReelBackdrop(ctx, f, tokens === 0 ? "251, 113, 133" : "251, 191, 36");
  paintCodeReelHeader(
    ctx,
    TOKEN_BUCKET_SPEC.questionPrefix,
    TOKEN_BUCKET_SPEC.questionHighlight,
    TOKEN_BUCKET_SPEC.ruleLine,
  );

  // Top Telemetry HUD
  ctx.save();
  drawRoundedRect(ctx, 60, CODE_REEL_LAYOUT.hudTop + 6, 960, 68, 18);
  ctx.fillStyle = "rgba(8, 16, 24, 0.92)";
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = tokens === 0 ? "rgba(251, 113, 133, 0.55)" : CR_COLORS.border;
  ctx.stroke();

  const hudY = CODE_REEL_LAYOUT.hudTop + 40;
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  ctx.font = `800 22px ${CR_MONO}`;
  ctx.fillStyle = CR_COLORS.amber;
  ctx.fillText(`TOKENS ${tokens}/${BUCKET_CAPACITY}`, 86, hudY);

  ctx.textAlign = "center";
  ctx.fillStyle = CR_COLORS.lime;
  ctx.fillText(`200 OK: ${allowed}`, cx, hudY);

  ctx.textAlign = "right";
  ctx.fillStyle = CR_COLORS.coral;
  ctx.fillText(`429 REJECTED: ${rejected}`, 994, hudY);
  ctx.restore();

  // Stage container
  ctx.save();
  drawRoundedRect(
    ctx,
    CODE_REEL_LAYOUT.stageLeft,
    CODE_REEL_LAYOUT.stageTop,
    960,
    CODE_REEL_LAYOUT.stageBottom - CODE_REEL_LAYOUT.stageTop,
    22,
  );
  ctx.fillStyle = "rgba(6, 12, 19, 0.92)";
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = "rgba(158, 178, 196, 0.22)";
  ctx.stroke();

  // Phase pill at top of stage
  drawRoundedRect(ctx, cx - 260, CODE_REEL_LAYOUT.stageTop + 14, 520, 34, 17);
  ctx.fillStyle = "rgba(14, 24, 36, 0.95)";
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = phase.color;
  ctx.stroke();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = `800 16px ${CR_MONO}`;
  ctx.fillStyle = phase.color;
  ctx.fillText(phase.label, cx, CODE_REEL_LAYOUT.stageTop + 31);

  // Overhead mechanical refill nozzle
  const nextRefillIn = (30 - (f % 30)) / VIDEO.fps;
  const recentRefill = trace.refills.find((r) => f >= r.frame && f <= r.frame + 16);
  const nozzleKick = recentRefill ? Math.sin(((f - recentRefill.frame) / 16) * Math.PI) * 8 : 0;

  drawRoundedRect(ctx, cx - 54, NOZZLE_Y + 26 + nozzleKick, 108, 40, 10);
  ctx.fillStyle = "#162433";
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = CR_COLORS.amber;
  ctx.stroke();

  ctx.font = `700 15px ${CR_MONO}`;
  ctx.fillStyle = CR_COLORS.amber;
  ctx.fillText(`REFILL ${nextRefillIn.toFixed(1)}s`, cx, NOZZLE_Y + 46 + nozzleKick);

  // Falling refill token coins (visible physics drop from nozzle into glass bucket or overflow)
  for (const r of trace.refills) {
    const dt = f - r.frame;
    if (dt < 0 || dt > 22) continue;
    const u = dt / 22;
    if (r.overflow) {
      // Deflected off the top rim to the right ("OVERFLOW")
      const tx = cx + u * 155;
      const ty = NOZZLE_Y + 72 + u * 90 + u * u * 80;
      ctx.globalAlpha = 1 - u;
      ctx.beginPath();
      ctx.arc(tx, ty, 15, 0, Math.PI * 2);
      ctx.fillStyle = CR_COLORS.dim;
      ctx.fill();
      ctx.font = `700 14px ${CR_MONO}`;
      ctx.fillStyle = CR_COLORS.muted;
      ctx.fillText("FULL", tx + 34, ty);
      ctx.globalAlpha = 1;
    } else {
      const targetSlot = Math.max(0, r.tokensAfter - 1);
      const slotY = BUCKET_TOP + BUCKET_H - 28 - targetSlot * 44;
      const startY = NOZZLE_Y + 72;
      const ty = startY + (slotY - startY) * (u * u);
      ctx.beginPath();
      ctx.arc(cx, ty, 17, 0, Math.PI * 2);
      ctx.fillStyle = CR_COLORS.amber;
      ctx.shadowColor = CR_COLORS.amber;
      ctx.shadowBlur = 14;
      ctx.fill();
      ctx.shadowBlur = 0;
    }
  }

  // Feeder guide rails from nozzle down into top of bucket
  ctx.strokeStyle = "rgba(251, 191, 36, 0.26)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(cx - 24, NOZZLE_Y + 66);
  ctx.lineTo(cx - 24, BUCKET_TOP);
  ctx.moveTo(cx + 24, NOZZLE_Y + 66);
  ctx.lineTo(cx + 24, BUCKET_TOP);
  ctx.stroke();

  // Calibrated glass token reservoir
  drawRoundedRect(ctx, BUCKET_X, BUCKET_TOP, BUCKET_W, BUCKET_H, 24);
  ctx.fillStyle = tokens === 0 ? "rgba(251, 113, 133, 0.08)" : "rgba(18, 30, 44, 0.72)";
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = tokens === 0 ? CR_COLORS.coral : "rgba(251, 191, 36, 0.65)";
  ctx.stroke();

  // Graduated tick marks on right of bucket
  ctx.textAlign = "left";
  ctx.font = `700 16px ${CR_MONO}`;
  for (let s = 1; s <= BUCKET_CAPACITY; s++) {
    const sy = BUCKET_TOP + BUCKET_H - 28 - (s - 1) * 44;
    ctx.fillStyle = s <= tokens ? CR_COLORS.amber : CR_COLORS.dim;
    ctx.fillRect(BUCKET_X + BUCKET_W + 8, sy - 1, 12, 2);
    if (s === 1 || s === 4 || s === 8) {
      ctx.fillText(`${s}`, BUCKET_X + BUCKET_W + 26, sy);
    }
  }

  // Draw stacked glowing amber tokens inside the bucket
  for (let s = 0; s < tokens; s++) {
    const ty = BUCKET_TOP + BUCKET_H - 28 - s * 44;
    drawRoundedRect(ctx, BUCKET_X + 22, ty - 16, BUCKET_W - 44, 32, 16);
    const tGrad = ctx.createLinearGradient(BUCKET_X + 22, ty - 16, BUCKET_X + BUCKET_W - 22, ty + 16);
    tGrad.addColorStop(0, "#fde68a");
    tGrad.addColorStop(0.5, CR_COLORS.amber);
    tGrad.addColorStop(1, "#d97706");
    ctx.fillStyle = tGrad;
    ctx.shadowColor = "rgba(251, 191, 36, 0.45)";
    ctx.shadowBlur = 10;
    ctx.fill();
    ctx.shadowBlur = 0;

    ctx.textAlign = "center";
    ctx.font = `900 15px ${CR_MONO}`;
    ctx.fillStyle = "#1c1917";
    ctx.fillText("1 TOKEN", cx, ty + 1);
  }

  if (tokens === 0) {
    ctx.textAlign = "center";
    ctx.font = `900 26px ${CR_MONO}`;
    ctx.fillStyle = CR_COLORS.coral;
    ctx.fillText("EMPTY", cx, BUCKET_TOP + BUCKET_H / 2 - 12);
    ctx.font = `700 16px ${CR_MONO}`;
    ctx.fillText("0 / 8 TOKENS", cx, BUCKET_TOP + BUCKET_H / 2 + 18);
  }

  // Vertical release chute from bucket bottom to horizontal request rail
  ctx.strokeStyle = "rgba(158, 178, 196, 0.28)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(cx - 24, BUCKET_TOP + BUCKET_H);
  ctx.lineTo(cx - 24, RAIL_Y - 30);
  ctx.moveTo(cx + 24, BUCKET_TOP + BUCKET_H);
  ctx.lineTo(cx + 24, RAIL_Y - 30);
  ctx.stroke();

  // Horizontal API request rail (left intake -> center gate -> right exit)
  const railLeft = CODE_REEL_LAYOUT.stageLeft + 24;
  const railRight = CODE_REEL_LAYOUT.stageRight - 24;
  drawRoundedRect(ctx, railLeft, RAIL_Y - 26, railRight - railLeft, 52, 26);
  ctx.fillStyle = "rgba(15, 25, 38, 0.9)";
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = "rgba(158, 178, 196, 0.25)";
  ctx.stroke();

  // Rail labels
  ctx.textAlign = "left";
  ctx.font = `700 16px ${CR_MONO}`;
  ctx.fillStyle = CR_COLORS.cyan;
  ctx.fillText("API REQUESTS →", railLeft + 16, RAIL_Y - 42);

  ctx.textAlign = "right";
  ctx.fillStyle = CR_COLORS.lime;
  ctx.fillText("ALLOWED (200 OK) →", railRight - 16, RAIL_Y - 42);

  // Reject chute below gate
  ctx.strokeStyle = "rgba(251, 113, 133, 0.28)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(cx - 28, RAIL_Y + 28);
  ctx.lineTo(cx - 28, RAIL_Y + 132);
  ctx.moveTo(cx + 28, RAIL_Y + 28);
  ctx.lineTo(cx + 28, RAIL_Y + 132);
  ctx.stroke();

  ctx.textAlign = "center";
  ctx.fillStyle = CR_COLORS.coral;
  ctx.fillText("↓ HTTP 429 RATE LIMITED", cx, RAIL_Y + 168);

  // Gate barrier (green open vs crimson plasma barrier when bucket empty or recent 429)
  const recentReject = trace.requests.some((r) => !r.allowed && f >= r.gateFrame && f <= r.gateFrame + 18);
  const gateClosed = tokens === 0 || recentReject;
  ctx.beginPath();
  ctx.moveTo(GATE_X, RAIL_Y - 34);
  ctx.lineTo(GATE_X, RAIL_Y + 34);
  ctx.lineWidth = gateClosed ? 6 : 3;
  ctx.strokeStyle = gateClosed ? CR_COLORS.coral : "rgba(200, 255, 0, 0.55)";
  ctx.shadowColor = gateClosed ? CR_COLORS.coral : CR_COLORS.lime;
  ctx.shadowBlur = gateClosed ? 20 : 10;
  ctx.stroke();
  ctx.shadowBlur = 0;

  // Draw active request packets & token drop animations
  for (const req of trace.requests) {
    const dtGate = f - req.gateFrame;
    if (f < req.spawnFrame || dtGate > 52) continue;

    let px: number;
    let py = RAIL_Y;
    let color: string = CR_COLORS.cyan;
    let tag = `REQ`;

    if (dtGate < 0) {
      // Approaching gate
      const u = (f - req.spawnFrame) / TRAVEL_FRAMES;
      px = railLeft + 26 + u * (GATE_X - 24 - (railLeft + 26));
    } else if (req.allowed) {
      // Token drops down chute into request and packet turns lime (200 OK)
      const u = dtGate / 46;
      px = GATE_X + u * (railRight - 26 - GATE_X);
      color = CR_COLORS.lime;
      tag = "200";
      if (dtGate <= 12) {
        const dropU = dtGate / 12;
        const tokY = BUCKET_TOP + BUCKET_H + dropU * (RAIL_Y - (BUCKET_TOP + BUCKET_H));
        ctx.beginPath();
        ctx.arc(GATE_X, tokY, 13, 0, Math.PI * 2);
        ctx.fillStyle = CR_COLORS.amber;
        ctx.fill();
      }
    } else {
      // Slams crimson barrier and deflects into 429 reject chute
      const u = clamp01(dtGate / 32);
      px = GATE_X - 18 * (1 - u) - Math.sin(u * Math.PI) * 16;
      py = RAIL_Y + u * u * 114;
      color = CR_COLORS.coral;
      tag = "429";
      if (dtGate <= 10) {
        ctx.beginPath();
        ctx.arc(GATE_X - 8, RAIL_Y, 18 + dtGate * 4.5, 0, Math.PI * 2);
        ctx.lineWidth = 3;
        ctx.strokeStyle = CR_COLORS.coral;
        ctx.globalAlpha = 1 - dtGate / 10;
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
    }

    const alpha = dtGate > 38 ? clamp01(1 - (dtGate - 38) / 14) : 1;
    ctx.globalAlpha = alpha;
    ctx.beginPath();
    ctx.arc(px, py, 19, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.shadowColor = color;
    ctx.shadowBlur = 14;
    ctx.fill();
    ctx.shadowBlur = 0;

    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = `900 13px ${CR_MONO}`;
    ctx.fillStyle = "#03070b";
    ctx.fillText(tag, px, py + 0.5);
    ctx.globalAlpha = 1;
  }

  ctx.restore();

  // Live Code Card active line selection
  const recentAllow = trace.requests.some((r) => r.allowed && f >= r.gateFrame && f <= r.gateFrame + 16);
  let activeLine = 2;
  let activeColor: string = CR_COLORS.cyan;
  if (recentReject) {
    activeLine = 5;
    activeColor = CR_COLORS.coral;
  } else if (recentAllow) {
    activeLine = 4;
    activeColor = CR_COLORS.lime;
  } else if (recentRefill) {
    activeLine = 1;
    activeColor = CR_COLORS.amber;
  }

  paintLiveCodeCard(ctx, {
    sourcePath: TOKEN_BUCKET_SPEC.sourcePath,
    lines: CODE_LINES,
    activeLine,
    activeColor,
    liveBadge: `tokens=${tokens}/8 · 200:${allowed} · 429:${rejected}`,
  });

  if (f >= PAYOFF_FRAME) {
    paintPayoffBanner(
      ctx,
      "BURST ABSORBED · BACKEND PROTECTED",
      `${trace.totalAllowed} allowed (200 OK) · ${trace.totalRejected} shed cleanly (HTTP 429)`,
      CR_COLORS.lime,
      (f - PAYOFF_FRAME) / 22,
    );
  }
}

export function synthesizeTokenBucketAudio(trace: TokenBucketTrace): CodeReelAudioResult {
  const buf = createStereoCanvas(trace.totalFrames);

  for (const r of trace.refills) {
    const tSec = r.frame / VIDEO.fps;
    if (r.overflow) {
      addMechanicalTick(buf, tSec, 440, 0.06, 0.25);
    } else {
      addBellPing(buf, tSec, 440 + r.tokensAfter * 35, 0.09, 0, 0.14);
    }
  }

  for (const req of trace.requests) {
    const tSec = req.gateFrame / VIDEO.fps;
    if (req.allowed) {
      const pitch = 523.25 + (BUCKET_CAPACITY - req.tokensAfter) * 38;
      addBellPing(buf, tSec, pitch, 0.16, 0.45, 0.22);
      addMechanicalTick(buf, tSec, 980, 0.09, 0.2);
    } else {
      addImpactBoom(buf, tSec, 175, 58, 0.34, -0.3, 0.24);
      addMechanicalTick(buf, tSec, 260, 0.16, -0.35);
    }
  }

  addPayoffChord(buf, PAYOFF_FRAME / VIDEO.fps, [293.66, 369.99, 440.0, 587.33], 0.28, 2.0);
  return finalizeCodeReelWav(buf);
}

export const TOKEN_BUCKET_REEL: CodeReelModule<TokenBucketTrace> = {
  spec: TOKEN_BUCKET_SPEC,
  simulate: simulateTokenBucket,
  paint: paintTokenBucket,
  synthesizeAudio: synthesizeTokenBucketAudio,
};
