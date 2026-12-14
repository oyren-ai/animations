import { drawSprite } from "../../src/swarm/sprites.ts";
import {
  W,
  H,
  N,
  R,
  gravity,
  trace,
  toSimulation,
  toScreen,
  slowStart,
  span,
} from "./sim.ts";
type Ctx = CanvasRenderingContext2D;
const names = ["FIRE", "WATER", "LEAF"];
const icon = ["fire", "water", "leaf"] as const;
const colors = ["#ff6037", "#38bdff", "#a2f735"];
const white = "#f9fcfc",
  sage = "#a6bfc5",
  lime = "#caff22";
const X = 75,
  Y = 370;
const TAU = Math.PI * 2;
function label(
  c: Ctx,
  s: string,
  x: number,
  y: number,
  size: number,
  weight = 700,
  color = white,
  align: CanvasTextAlign = "center",
) {
  c.textAlign = align;
  c.textBaseline = "middle";
  c.fillStyle = color;
  c.font = weight + " " + size + 'px "Inter Variable", sans-serif';
  c.fillText(s, x, y);
}
function disc(c: Ctx, x: number, y: number, r: number) {
  c.beginPath();
  c.arc(x, y, r, 0, TAU);
  c.fill();
}
// Thin light on the wall receiving the weight, plus an arrow at the top.
function box(c: Ctx, f: number) {
  const { x: dx, y: dy } = gravity(f);
  const a = Math.atan2(-dx, dy);
  c.save();
  c.translate(X, Y);
  const g = c.createLinearGradient(
    (W * (1 - dx)) / 2,
    (H * (1 - dy)) / 2,
    (W * (1 + dx)) / 2,
    (H * (1 + dy)) / 2,
  );
  g.addColorStop(0, "#091522");
  g.addColorStop(0.8, "#0e2533");
  g.addColorStop(1, "#254343");
  c.fillStyle = g;
  c.beginPath();
  c.roundRect(0, 0, W, H, 21);
  c.fill();
  c.lineWidth = 5;
  c.strokeStyle = "#48616c";
  c.stroke();
  c.save();
  c.clip();
  c.fillStyle = "#2d4555";
  for (let y = 25; y < H; y += 50)
    for (let x = 40; x < W; x += 50) disc(c, x, y, 1.6);
  for (let i = 0; i < 4; i++) {
    const q = Math.max(0, Math.cos(a - (i * Math.PI) / 2));
    if (q < 0.02) continue;
    c.save();
    c.translate(W / 2, H / 2);
    c.rotate((i * Math.PI) / 2);
    const edge = i % 2 ? W / 2 : H / 2,
      len = i % 2 ? H : W;
    c.fillStyle = lime;
    c.globalAlpha = q;
    c.fillRect(-len / 2, edge - 6, len, 6);
    c.restore();
  }
  c.restore();
  c.restore();
  c.save();
  c.translate(947, 208);
  c.strokeStyle = lime;
  c.lineWidth = 5;
  c.lineJoin = "round";
  c.lineCap = "round";
  c.beginPath();
  c.arc(0, 0, 54, 0, TAU);
  c.stroke();
  c.rotate(a);
  c.beginPath();
  c.moveTo(0, -26);
  c.lineTo(0, 25);
  c.moveTo(-20, 6);
  c.lineTo(0, 27);
  c.lineTo(20, 6);
  c.lineWidth = 9;
  c.stroke();
  c.restore();
}
const bursts = Array.from(
  { length: trace.finish + 1 },
  () => [] as (typeof trace.hits)[number][],
);
for (const impact of trace.hits) {
  const row = bursts[impact.frame];
  if (row.length < 2) row.push(impact);
}
export function paint(c: Ctx, frame: number) {
  const time = Math.min(trace.finish, toSimulation(frame));
  const f = Math.floor(time),
    final = frame >= toScreen(trace.finish);
  const row = trace.counts.subarray(3 * f, 3 * f + 3);
  const slow = f >= slowStart && f < slowStart + span;
  c.save();
  c.fillStyle = "#030a10";
  c.fillRect(0, 0, 1080, 1920);
  const winner = trace.winner;
  const title = final
    ? winner < 0
      ? "TIME UP"
      : names[winner] + " WINS"
    : slow
      ? "LAST CHANCE"
      : "WHO WINS?";
  label(
    c,
    title,
    74,
    210,
    slow ? 106 : 120,
    900,
    final && winner >= 0 ? colors[winner] : white,
    "left",
  );
  label(c, slow ? "SLOW MOTION" : "GRAVITY", 1003, 104, 26, 750, lime, "right");
  label(
    c,
    "Fire burns leaf. Leaf drinks water. Water puts out fire.",
    540,
    311,
    34,
    550,
    sage,
  );
  box(c, time);
  c.save();
  c.translate(X, Y);
  c.beginPath();
  c.roundRect(0, 0, W, H, 21);
  c.clip();
  // Use the simulation positions rather than a tween when time slows.
  for (let i = 0; i < N; i++) {
    const k = N * f + i,
      next = f < trace.finish ? k + N : k,
      t = time - f;
    const x = trace.x[k] + (trace.x[next] - trace.x[k]) * t,
      y = trace.y[k] + (trace.y[next] - trace.y[k]) * t,
      team = trace.team[k];
    if (row[team] === 1) {
      c.strokeStyle = colors[team];
      c.lineWidth = 4;
      c.beginPath();
      c.arc(x, y, 32 + 5 * Math.sin(frame * 0.21), 0, TAU);
      c.stroke();
    }
    drawSprite(c, icon[team], x, y, 2 * R - 1, 0, colors[team], i % 4);
  }
  for (let j = Math.max(0, f - 13); j <= f; j++)
    for (const hit of bursts[j]) {
      const progress = (frame - toScreen(j)) / 14;
      if (progress < 0 || progress >= 1) continue;
      c.globalAlpha = (1 - progress) * 0.92;
      c.strokeStyle = colors[hit.winner];
      c.lineWidth = 3 - progress * 2;
      c.beginPath();
      c.arc(hit.x, hit.y, 9 + progress * 32, 0, TAU);
      c.stroke();
      c.fillStyle = white;
      for (let m = 0; m < 4; m++) {
        const angle = hit.target + (m * TAU) / 4;
        disc(
          c,
          hit.x + Math.cos(angle) * (15 + progress * 37),
          hit.y + Math.sin(angle) * (15 + progress * 37),
          2.6 * (1 - progress),
        );
      }
    }
  c.restore();
  let x = X;
  for (let i = 0; i < 3; i++) {
    const dx = (row[i] * W) / N;
    c.fillStyle = colors[i];
    c.fillRect(x, 1448, dx, 18);
    x += dx;
    const xx = 118 + i * 305;
    drawSprite(c, icon[i], xx, 1555, 70, 0, colors[i]);
    label(c, names[i], xx + 57, 1517, 29, 730, sage, "left");
    label(c, String(row[i]), xx + 52, 1589, 84, 850, colors[i], "left");
  }
  label(
    c,
    final ? "Change the timing in Oyren." : "oyren.ai",
    540,
    1706,
    36,
    600,
    sage,
  );
  c.restore();
}
