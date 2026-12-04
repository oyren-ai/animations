import bundledMarks from "./marks.json" with { type: "json" };
import {
  drawEmblemPaths,
  type LocalLogoAtlas,
} from "../../src/shared/reelUtils.ts";
import { STRING_ARENA, type ArenaBall } from "../../src/string-arena/sim.ts";
import { ARENA_RADIUS, type ArenaMatch } from "./matches.ts";

const atlas = bundledMarks as LocalLogoAtlas;
const TAU = 2 * Math.PI;
const flags = new Set(["jp", "br", "fr"]);
const TAUT_FRAMES = 9;

function circle(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
}

function line(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  x2: number,
  y2: number,
) {
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x2, y2);
  ctx.stroke();
}

/** Paint the same badge that appears on the actual moving orb. Radius includes its rim. */
export function paintAvatar(
  ctx: CanvasRenderingContext2D,
  ball: ArenaBall,
  x: number,
  y: number,
  r: number,
  override?: LocalLogoAtlas | null,
) {
  ctx.save();
  const color = ball.color;
  circle(ctx, x, y + r * 0.18, r * 1.02);
  ctx.fillStyle = "rgba(0, 3, 9, .74)";
  ctx.fill();

  const rim = ctx.createLinearGradient(x - r * 0.62, y - r, x + r * 0.4, y + r);
  rim.addColorStop(0, "#ffffff");
  rim.addColorStop(0.18, color);
  rim.addColorStop(0.49, "#333c50");
  rim.addColorStop(0.73, color);
  rim.addColorStop(1, "#233244");
  ctx.fillStyle = rim;
  circle(ctx, x, y, r);
  ctx.fill();

  const faceR = r * 0.86;
  ctx.save();
  circle(ctx, x, y, faceR);
  ctx.clip();
  const face = ctx.createRadialGradient(
    x - r * 0.43,
    y - r * 0.58,
    0,
    x,
    y,
    r * 1.3,
  );
  face.addColorStop(0, "#40566a");
  face.addColorStop(0.48, "#172234");
  face.addColorStop(1, "#070d18");
  ctx.fillStyle = face;
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
  const isFlag = flags.has(ball.logo);
  const selected = override?.[ball.logo] ? override : atlas;
  const iconSize = isFlag
    ? faceR * 2
    : r * (ball.logo === "claude" ? 1.4 : 1.31);
  drawEmblemPaths(
    ctx,
    ball.logo,
    ball.monogram,
    x,
    y,
    iconSize,
    isFlag
      ? "white"
      : ball.logo === "rust" || ball.logo === "typescript"
        ? "#eef6ff"
        : ball.color,
    selected,
  );
  const lens = ctx.createLinearGradient(
    x - r * 0.45,
    y - r,
    x + r * 0.5,
    y + r,
  );
  lens.addColorStop(0, "rgba(255,255,255,.22)");
  lens.addColorStop(0.3, "rgba(255,255,255,0)");
  lens.addColorStop(0.64, "rgba(0,0,0,0)");
  lens.addColorStop(1, "rgba(5,10,22,.44)");
  ctx.fillStyle = lens;
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
  ctx.restore();
  ctx.strokeStyle = "rgba(255,255,255,.69)";
  ctx.lineWidth = Math.max(0.7, r * 0.037);
  ctx.beginPath();
  ctx.arc(x, y, r * 0.92, 3.65, 5.05);
  ctx.stroke();
  ctx.restore();
}

interface ArenaBounds {
  x: number;
  y: number;
  size: number;
  atlas?: LocalLogoAtlas | null;
}

/** Paint moving hardware on transparent pixels; a separate plate or backdrop can show through. */
export function drawArena(
  ctx: CanvasRenderingContext2D,
  trace: ArenaMatch,
  localFrame: number,
  bounds: ArenaBounds,
) {
  const frame = Math.max(
    0,
    Math.min(trace.frames.length - 1, Math.floor(localFrame)),
  );
  const state = trace.frames[frame];
  const px = (bounds.size * ARENA_RADIUS) / STRING_ARENA.r;
  ctx.save();
  ctx.translate(bounds.x + bounds.size / 2, bounds.y + bounds.size / 2);
  ctx.scale(px, px);
  ctx.translate(-STRING_ARENA.cx, -STRING_ARENA.cy);
  // The wire bed sits underneath the orb faces, preserving each actual swept-contact point.
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  for (const b of state.balls) {
    if (!b.alive) continue;
    const wires = state.stringsByOwner[b.id];
    const critical = wires.length === 1;
    for (const id of wires) {
      const a = trace.anchors[id];
      const age = frame - a.bornFrame;
      const fresh = a.bornFrame > 0 && age <= TAUT_FRAMES;
      ctx.strokeStyle = "#030810a6";
      ctx.lineWidth = critical ? 6.6 : 4.2;
      line(ctx, a.x + 1.5, a.y + 2.9, b.x + 1.5, b.y + 2.9);
      ctx.strokeStyle = b.color;
      ctx.globalAlpha = critical || fresh ? 0.99 : 0.77;
      ctx.lineWidth = critical ? 3.8 : 2.1;
      line(ctx, a.x, a.y, b.x, b.y);
      ctx.strokeStyle = "#fbffff";
      ctx.globalAlpha = fresh ? 0.93 : critical ? 0.61 : 0.12;
      ctx.lineWidth = fresh ? 2.5 : 0.8;
      line(ctx, a.x, a.y, b.x, b.y);
      ctx.globalAlpha = 1;
      circle(ctx, a.x, a.y, critical ? 4.2 : 2.7);
      ctx.fillStyle = b.color;
      ctx.fill();
      circle(ctx, a.x - 0.5, a.y - 0.8, critical ? 1.6 : 1.05);
      ctx.fillStyle = "#f9ffff";
      ctx.fill();
    }
  }

  // Snap back from the recorded impact point to each surviving end of the wire.
  for (const event of trace.events) {
    if (event.frame > frame) break;
    const age = frame - event.frame;
    if (age >= 17 || event.kind !== "cut") continue;
    const ball = trace.frames[event.frame].balls[event.owner];
    const pin = trace.anchors[event.id];
    const u = age / 17;
    const fade = 1 - u;
    ctx.strokeStyle = ball.color;
    ctx.globalAlpha = fade * 0.9;
    ctx.lineWidth = 1.9 * fade + 0.65;
    for (const endpoint of [pin, ball]) {
      const dx = event.x - endpoint.x,
        dy = event.y - endpoint.y;
      const length = Math.hypot(dx, dy);
      if (length < 2) continue;
      const reach = fade * fade;
      const wave =
        Math.sin(u * Math.PI) *
        Math.min(13, length * 0.11) *
        (event.id % 2 ? -1 : 1);
      ctx.beginPath();
      ctx.moveTo(endpoint.x, endpoint.y);
      ctx.quadraticCurveTo(
        endpoint.x + dx * reach * 0.6 - (dy / length) * wave,
        endpoint.y + dy * reach * 0.6 + (dx / length) * wave,
        endpoint.x + dx * reach,
        endpoint.y + dy * reach,
      );
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  // Short continuous motion trails from the actual earlier centers, never projected ahead.
  for (const b of state.balls) {
    if (!b.alive) continue;
    const back = trace.frames[Math.max(0, frame - 5)].balls[b.id];
    if (back.x === b.x && back.y === b.y) continue;
    const grad = ctx.createLinearGradient(back.x, back.y, b.x, b.y);
    grad.addColorStop(0, b.color + "00");
    grad.addColorStop(1, b.color + "51");
    ctx.strokeStyle = grad;
    ctx.lineWidth = b.r * 0.88;
    line(ctx, back.x, back.y, b.x, b.y);
  }

  for (const b of state.balls) {
    if (b.alive) paintAvatar(ctx, b, b.x, b.y, b.r, bounds.atlas);
  }

  // All glints, impacts and knockouts use exact solver coordinates, owner, and time.
  for (const e of trace.events) {
    if (e.frame > frame) break;
    const age = frame - e.frame;
    if (e.kind === "finish" || age > 33) continue;
    if (e.kind === "out") {
      const u = age / 34,
        fade = 1 - u;
      const color = state.balls[e.owner].color;
      ctx.globalAlpha = fade * 0.92;
      ctx.strokeStyle = color;
      ctx.lineWidth = 3 * fade + 0.7;
      circle(ctx, e.x, e.y, 35 + Math.sqrt(u) * 44);
      ctx.stroke();
      for (let k = 0; k < 12; k++) {
        const a = (k * TAU) / 12 + e.owner * 0.61,
          radius = 29 + (27 + (k % 3) * 11) * Math.sqrt(u);
        const x = e.x + Math.cos(a) * radius,
          y = e.y + Math.sin(a) * radius + u * u * 15;
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(a + u * (k % 2 ? 2 : -3));
        ctx.fillStyle = k % 3 ? color : "#e8fbff";
        const w = 4.8 * fade + 0.5;
        ctx.beginPath();
        ctx.moveTo(w * 1.22, 0);
        ctx.lineTo(-w, w * 0.63);
        ctx.lineTo(-w * 0.57, -w * 0.8);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    } else if (e.kind === "cut" && age < 13) {
      const u = age / 13,
        fade = 1 - u;
      ctx.strokeStyle = age < 3 ? "#fff5cb" : state.balls[e.owner].color;
      ctx.globalAlpha = fade;
      ctx.lineWidth = 1.4 + fade;
      for (let j = 0; j < 5; j++) {
        const a = (j * TAU) / 5 + e.id * 1.73,
          dist = 3 + u * (12 + (j % 3) * 3);
        line(
          ctx,
          e.x + Math.cos(a) * dist,
          e.y + Math.sin(a) * dist,
          e.x + Math.cos(a) * (dist + 5 * fade),
          e.y + Math.sin(a) * (dist + 5 * fade),
        );
      }
    } else if (e.kind === "gain" && age < 14) {
      const u = age / 14;
      ctx.globalAlpha = (1 - u) * 0.85;
      ctx.strokeStyle = state.balls[e.owner].color;
      ctx.lineWidth = 2.3 - u;
      circle(ctx, e.x, e.y, 3 + u * 15);
      ctx.stroke();
    } else if (e.kind === "body" && age < 9) {
      const u = age / 9;
      ctx.globalAlpha = (1 - u) * 0.65;
      ctx.strokeStyle = "#c4f4ff";
      ctx.lineWidth = 1.7;
      circle(ctx, e.x, e.y, 2 + u * 13);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }
  ctx.restore();
}
