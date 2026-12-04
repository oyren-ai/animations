import { VIDEO } from "../../src/settings.ts";
import {
  DROP_HEIGHT,
  GATE,
  RADIUS,
  RELEASE,
  materials,
  pointAt,
  sceneTime,
  type DropTrace,
  type MaterialId,
} from "./sim.ts";

const TAU = 2 * Math.PI,
  W = VIDEO.width,
  H = VIDEO.height;
const origin = 178,
  xs = 265,
  ys = 194,
  radius = RADIUS * ys;
const floor = (i: number) => 730 + i * 334;
type Context = CanvasRenderingContext2D;
const clamp = (x: number) => Math.max(0, Math.min(1, x));

function rect(
  ctx: Context,
  x: number,
  y: number,
  w: number,
  h: number,
  c: string | CanvasGradient,
  r = 0,
) {
  ctx.fillStyle = c;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fill();
}
function ellipse(
  ctx: Context,
  x: number,
  y: number,
  rx: number,
  ry: number,
  c: string | CanvasGradient,
) {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, TAU);
  ctx.fillStyle = c;
  ctx.fill();
}
function path(
  ctx: Context,
  pts: number[][],
  c: string | CanvasGradient,
  w = 0,
) {
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  if (w) {
    ctx.strokeStyle = c;
    ctx.lineWidth = w;
    ctx.stroke();
  } else {
    ctx.closePath();
    ctx.fillStyle = c;
    ctx.fill();
  }
}
function metal(
  ctx: Context,
  x: number,
  y: number,
  x2: number,
  y2: number,
  ...col: string[]
) {
  const g = ctx.createLinearGradient(x, y, x2, y2);
  col.forEach((c, i) => g.addColorStop(i / (col.length - 1), c));
  return g;
}
function type(
  ctx: Context,
  s: string,
  x: number,
  y: number,
  size: number,
  fill: string,
  weight = 650,
  align: CanvasTextAlign = "left",
) {
  ctx.font = `${weight} ${size}px "Inter Variable",Arial,sans-serif`;
  ctx.textAlign = align;
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = fill;
  ctx.fillText(s, x, y);
}
function bolt(ctx: Context, x: number, y: number, r: number) {
  ellipse(ctx, x + 1, y + 2, r + 1, r + 1, "#070c0e");
  ellipse(
    ctx,
    x,
    y,
    r,
    r,
    metal(ctx, x - r, y - r, x + r, y + r, "#b1bab6", "#535e60", "#202c2d"),
  );
  path(
    ctx,
    [
      [x - r * 0.5, y + r * 0.28],
      [x + r * 0.48, y - r * 0.28],
    ],
    "#19282c",
    2,
  );
}
function sphere(
  ctx: Context,
  id: MaterialId,
  x: number,
  y: number,
  sy: number,
  angle: number,
) {
  const m = materials[id];
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(1 / Math.sqrt(sy), sy);
  ellipse(ctx, 0, 0, radius, radius, m.color);
  ctx.save();
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, TAU);
  ctx.clip();
  // The wood grain and molded rubber seam rotate with the body. The key light stays in the lab.
  ctx.rotate(angle);
  if (id === 0) {
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(-radius * 1.2, s * radius * 0.55);
      ctx.bezierCurveTo(
        -2,
        s * radius * 0.05,
        3,
        s * radius * 0.1,
        radius * 1.2,
        s * radius * 0.54,
      );
      ctx.strokeStyle = "#b9482b";
      ctx.lineWidth = 2.4;
      ctx.stroke();
    }
    for (let i = 0; i < 28; i++) {
      const a = i * 2.4,
        d = radius * 0.87 * Math.sqrt(i / 28);
      ellipse(ctx, Math.cos(a) * d, Math.sin(a) * d, 0.78, 1.1, "#f69867");
    }
  } else if (id === 1) {
    for (let i = 0; i < 7; i++) {
      const a = i * 2.38,
        d = radius * 0.67 * Math.sqrt(i / 7),
        xx = Math.cos(a) * d,
        yy = Math.sin(a) * d;
      ellipse(ctx, xx, yy, 2.1 + (i % 2), 1.1 + (i % 3), "#945fca");
      ellipse(ctx, xx, yy + 0.6, 1.4, 0.65, "#c093e0");
    }
  } else {
    for (let j = 0; j < 7; j++) {
      ctx.strokeStyle = j % 2 ? "#bd8948" : "#d4a25c";
      ctx.lineWidth = 0.8 + j * 0.1;
      ctx.beginPath();
      ctx.ellipse(
        -radius * 0.62,
        radius * 0.6,
        4 + j * 7,
        7 + j * 8,
        -0.32,
        0,
        TAU,
      );
      ctx.stroke();
    }
  }
  ctx.restore();
  ctx.save();
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, TAU);
  ctx.clip();
  const lamp = ctx.createRadialGradient(
    -radius * 0.43,
    -radius * 0.56,
    0,
    -radius * 0.17,
    -radius * 0.32,
    radius * 1.4,
  );
  lamp.addColorStop(0, "rgba(255,246,216,.73)");
  lamp.addColorStop(0.28, "rgba(255,245,225,.2)");
  lamp.addColorStop(0.52, "rgba(0,0,5,0)");
  lamp.addColorStop(0.84, "rgba(33,23,28,.34)");
  lamp.addColorStop(1, "rgba(28,19,25,.72)");
  rect(ctx, -radius, -radius, radius * 2, radius * 2, lamp);
  ctx.restore();
  ctx.strokeStyle = "#ffffff80";
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(0, 0, radius - 0.8, 3.62, 4.92);
  ctx.stroke();
  ctx.restore();
}
function runway(ctx: Context, i: MaterialId, secs: number, trace: DropTrace) {
  const m = materials[i],
    fy = floor(i),
    time = sceneTime(secs * VIDEO.fps),
    p = pointAt(trace, i, time);
  const x = origin + p.x * xs,
    y = fy - p.y * ys;
  rect(
    ctx,
    76,
    fy - 292,
    925,
    302,
    metal(
      ctx,
      76,
      fy - 292,
      965,
      fy,
      "#253235",
      "#233034",
      "#182526",
      "#111d1d",
    ),
    14,
  );
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(76, fy - 292, 925, 302, 14);
  ctx.clip();
  // A common close-up tracks the impact point in all three lanes at the same instant.
  // This preserves the timing comparison while making the different contact patches readable on a phone.
  const ease = (u: number) => {
    const v = clamp(u);
    return v * v * (3 - 2 * v);
  };
  const macro = ease((secs - 3.85) / 0.49) * (1 - ease((secs - 5.8) / 0.61));
  const zoom = 1 + 1.6 * macro;
  ctx.save();
  ctx.translate(x + (417 - x) * macro, fy - 13 * macro);
  ctx.scale(zoom, zoom);
  ctx.translate(-x, -fy);
  for (let k = 0; k < 19; k++) {
    const xx = 99 + k * 49.4;
    path(
      ctx,
      [
        [xx, fy - 290],
        [xx, fy - 12],
      ],
      "#f0f9dc07",
      1,
    );
  }
  [0, 0.25, 0.5, 0.75, 1, 1.2].forEach((h) => {
    const yy = fy - h * ys;
    path(
      ctx,
      [
        [87, yy],
        [1001, yy],
      ],
      h === 1.2 ? "#a9b8a52c" : "#e3eee810",
      1,
    );
    path(
      ctx,
      [
        [89, yy],
        [h === 1.2 ? 113 : 101, yy],
      ],
      "#abbbb0",
      1.5,
    );
  });
  const gateX = origin + GATE.x * xs,
    gw = GATE.width * xs,
    gateTop = fy - GATE.height * ys;
  // Release jaws withdraw from the ball. All three receive the same initial horizontal speed.
  const open = clamp((secs - RELEASE + 0.18) / 0.17),
    jawY = fy - (DROP_HEIGHT + RADIUS) * ys;
  for (const sign of [-1, 1]) {
    const jawX = origin + sign * (radius + 8 + open * 19);
    path(
      ctx,
      [
        [jawX, fy - 292],
        [jawX, jawY - 16],
        [jawX - sign * 4, jawY - 8],
      ],
      "#0d1618",
      11,
    );
    path(
      ctx,
      [
        [jawX - 1, fy - 292],
        [jawX - 1, jawY - 17],
        [jawX - 1 - sign * 4, jawY - 8],
      ],
      "#74847e",
      5,
    );
    rect(ctx, jawX - 6, jawY - 19, 12, 19, "#b9bab0", 3);
  }
  if (secs > RELEASE) {
    const age = Math.min(time, trace.samples[i].at(-1)!.t);
    ctx.beginPath();
    let n = 0;
    for (let t = 0; t <= age; t += 0.018) {
      const q = pointAt(trace, i, t);
      const xx = origin + xs * q.x,
        yy = fy - ys * q.y;
      if (!n++) ctx.moveTo(xx, yy);
      else ctx.lineTo(xx, yy);
    }
    ctx.setLineDash([4, 8]);
    ctx.lineWidth = 2.1;
    ctx.strokeStyle = m.color + "86";
    ctx.stroke();
    ctx.setLineDash([]);
  }
  // The gates are solid scenery. Their front faces are at the simulated x position.
  path(
    ctx,
    [
      [gateX - 1, gateTop],
      [gateX + 10, gateTop - 8],
      [gateX + gw + 10, gateTop - 8],
      [gateX + gw, gateTop],
    ],
    "#f8d88a",
  );
  path(
    ctx,
    [
      [gateX + gw, gateTop],
      [gateX + gw + 10, gateTop - 8],
      [gateX + gw + 10, fy - 9],
      [gateX + gw, fy],
    ],
    "#986c32",
  );
  rect(
    ctx,
    gateX,
    gateTop,
    gw,
    fy - gateTop,
    metal(ctx, gateX, gateTop, gateX + gw, fy, "#f3bc60", "#b88c43", "#ffce79"),
  );
  for (let d = 22; d < fy - gateTop - 6; d += 23)
    path(
      ctx,
      [
        [gateX + 1, gateTop + d],
        [gateX + gw - 1, gateTop + d - 6],
      ],
      "#795b37",
      3,
    );
  rect(ctx, gateX - 4, gateTop - 3, gw + 8, 6, "#ffdfa0", 2);
  rect(ctx, gateX - 7, fy - 8, gw + 15, 9, "#7f704e", 2);
  rect(
    ctx,
    86,
    fy,
    913,
    11,
    metal(ctx, 0, fy, 0, fy + 11, "#e0deba", "#7c8a83", "#48575b"),
  );
  rect(ctx, 85, fy + 11, 915, 9, "#0a1719");
  for (let j = 0; j < 18; j++) {
    const bx = 107 + j * 50;
    path(
      ctx,
      [
        [bx, fy + 2],
        [bx, fy + 6],
      ],
      "#415153",
      1,
    );
  }
  // A soft contact shadow grows as the ball approaches the floor.
  const lift = Math.max(0, p.y - RADIUS * p.stretch);
  ctx.globalAlpha = 0.34 * Math.exp(-lift * 3.3);
  ellipse(ctx, x + 3, fy - 2, Math.max(9, 43 / (1 + lift)), 5, "#090d12");
  ctx.globalAlpha = 1;
  sphere(ctx, i, x, y, p.stretch, p.angle);

  for (const impact of trace.impacts) {
    const d = (time - impact.t) / 0.095;
    if (impact.id !== i || d < 0 || d >= 1 || impact.kind === "clear") continue;
    const sx = origin + impact.x * xs,
      sy = fy - impact.y * ys;
    ctx.globalAlpha = (1 - d) * 0.62;
    if (impact.kind === "floor") {
      ctx.beginPath();
      ctx.ellipse(sx, sy - 1, 8 + 32 * d, 2.5 + 3 * d, 0, Math.PI, TAU);
      ctx.strokeStyle = m.light;
      ctx.lineWidth = 2.6 - d;
      ctx.stroke();
    } else {
      for (let j = 0; j < 4; j++) {
        const a = -2.8 + j * 0.78,
          k = 6 + d * 16;
        path(
          ctx,
          [
            [sx + Math.cos(a) * k, sy + Math.sin(a) * k],
            [sx + Math.cos(a) * (k + 5), sy + Math.sin(a) * (k + 5)],
          ],
          "#ffe5a1",
          2,
        );
      }
    }
    ctx.globalAlpha = 1;
  }
  ctx.restore();
  const tagX = 748;
  if (macro > 0) {
    ctx.globalAlpha = macro;
    rect(
      ctx,
      tagX - 23,
      fy - 272,
      265,
      122,
      metal(ctx, tagX - 23, 0, tagX + 18, 0, "#17242700", "#1b292c", "#1b292c"),
      9,
    );
    ctx.globalAlpha = 1;
  }
  type(ctx, m.name, tagX, fy - 223, 39, "#edf2e5", 720);
  type(
    ctx,
    `${Math.round(m.e * 100)}% speed back`,
    tagX + 1,
    fy - 181,
    23,
    m.light,
    590,
  );
  if (p.result) {
    type(
      ctx,
      p.result === "clear" ? "CLEARED" : "BLOCKED",
      tagX + 1,
      fy - 117,
      24,
      p.result === "clear" ? "#c8ff00" : "#c1b4a6",
      700,
    );
    if (secs > 9.8)
      type(
        ctx,
        `${Math.round(trace.peak[i] * 100)} cm rebound`,
        tagX + 1,
        fy - 78,
        21,
        "#bac8c3",
        520,
      );
  }
  ctx.restore();
}
export function paintMaterialDrop(
  ctx: Context,
  trace: DropTrace,
  frame: number,
) {
  const t = frame / VIDEO.fps;
  ctx.clearRect(0, 0, W, H);
  rect(
    ctx,
    0,
    0,
    W,
    H,
    metal(ctx, 0, 0, W, H, "#141e21", "#182426", "#101a1c", "#101a1c"),
  );
  type(ctx, "Which ball clears", 70, 248, 83, "#eff2df", 780);
  type(
    ctx,
    `the ${Math.round(GATE.height * 100)} cm gate?`,
    70,
    337,
    85,
    "#c8ff00",
    780,
  );
  type(
    ctx,
    "Same mass, drop height and launch speed.",
    74,
    395,
    30,
    "#c1c9be",
    530,
  );
  rect(ctx, 56, 422, 964, 1028, "#090f11", 24);
  rect(
    ctx,
    60,
    421,
    956,
    1025,
    metal(ctx, 60, 421, 1020, 1440, "#727c70", "#354949", "#172322", "#676958"),
    21,
  );
  for (const i of [0, 1, 2] as const) runway(ctx, i, t, trace);
  for (const [xx, yy] of [
    [69, 437],
    [1008, 437],
    [69, 1430],
    [1008, 1430],
  ])
    bolt(ctx, xx, yy, 5);
  if (t < 4.3) {
    type(ctx, "Drop height", 74, 1512, 28, "#bcc7bc", 560);
    type(ctx, `${DROP_HEIGHT.toFixed(2)} m`, 74, 1580, 58, "#f0f5e7", 710);
    type(ctx, "Gate height", 538, 1512, 28, "#bcc7bc", 560);
    type(ctx, `${GATE.height.toFixed(2)} m`, 538, 1580, 58, "#f3c36e", 710);
  } else if (t < 8.7) {
    type(ctx, "Watch the contact patch.", 74, 1519, 44, "#f0f5e7", 660);
    type(ctx, "Putty stays compressed longest.", 75, 1575, 30, "#b6c7be", 550);
  } else {
    const cleared = materials.filter(
      (_, i) => trace.samples[i].at(-1)!.result === "clear",
    );
    const verdict =
      cleared.length === 1
        ? `Only ${cleared[0].name.toLowerCase()} clears it.`
        : cleared.length === 0
          ? "All three are blocked."
          : `${cleared.length} of 3 clear it.`;
    type(ctx, verdict, 74, 1518, 52, "#eef3df", 720);
    type(ctx, "Try a lower gate in Oyren.", 75, 1576, 33, "#c8ff00", 640);
  }
}
