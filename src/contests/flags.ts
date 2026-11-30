import type { FlagId } from "./types.ts";

/**
 * Clean, official-geometry national flag renderer for the neutral-arena Countries series.
 * All 8 flags use exact official proportions and simple vector primitives (zero external assets,
 * zero blurry coats of arms, zero political/religious additions beyond the official flag).
 */

const TAU = Math.PI * 2;

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const rad = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

/**
 * Official 11-point Canadian maple leaf outline in normalized coordinates `[-1, 1] x [-1, 1]`
 * (centered at `(0, 0)`, pointing straight up).
 */
const CANADA_LEAF_PTS: readonly (readonly [number, number])[] = [
  [0.0, -0.92],
  [0.14, -0.62],
  [0.32, -0.68],
  [0.24, -0.26],
  [0.52, -0.44],
  [0.56, -0.28],
  [0.82, -0.34],
  [0.72, -0.06],
  [0.86, 0.04],
  [0.44, 0.32],
  [0.5, 0.48],
  [0.08, 0.42],
  [0.09, 0.88],
  [-0.09, 0.88],
  [-0.08, 0.42],
  [-0.5, 0.48],
  [-0.44, 0.32],
  [-0.86, 0.04],
  [-0.72, -0.06],
  [-0.82, -0.34],
  [-0.56, -0.28],
  [-0.52, -0.44],
  [-0.24, -0.26],
  [-0.32, -0.68],
  [-0.14, -0.62],
];

function drawFlagField(ctx: CanvasRenderingContext2D, flag: FlagId, x: number, y: number, w: number, h: number) {
  switch (flag) {
    case "japan": {
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(x, y, w, h);
      ctx.fillStyle = "#bc002d";
      ctx.beginPath();
      // Official Hinomaru disc diameter = 3/5 of flag height -> radius = 0.3 * h.
      ctx.arc(x + w / 2, y + h / 2, h * 0.3, 0, TAU);
      ctx.fill();
      return;
    }

    case "canada": {
      // Official 1:2:1 Canadian pale.
      const side = w * 0.25;
      ctx.fillStyle = "#d80621";
      ctx.fillRect(x, y, side, h);
      ctx.fillRect(x + w - side, y, side, h);
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(x + side, y, w - side * 2, h);

      const cx = x + w / 2;
      const cy = y + h / 2;
      const scale = Math.min(w * 0.24, h * 0.41);
      ctx.fillStyle = "#d80621";
      ctx.beginPath();
      for (let i = 0; i < CANADA_LEAF_PTS.length; i++) {
        const px = cx + CANADA_LEAF_PTS[i][0] * scale;
        const py = cy + CANADA_LEAF_PTS[i][1] * scale;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      return;
    }

    case "brazil": {
      // Official 14:20 proportions: green field, yellow rhombus, blue disc, curved white band.
      ctx.fillStyle = "#009c3b";
      ctx.fillRect(x, y, w, h);

      const mx = w * (1.7 / 20);
      const my = h * (1.7 / 14);
      const cx = x + w / 2;
      const cy = y + h / 2;
      ctx.fillStyle = "#ffdf00";
      ctx.beginPath();
      ctx.moveTo(cx, y + my);
      ctx.lineTo(x + w - mx, cy);
      ctx.lineTo(cx, y + h - my);
      ctx.lineTo(x + mx, cy);
      ctx.closePath();
      ctx.fill();

      const globeR = h * (3.5 / 14);
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, globeR, 0, TAU);
      ctx.fillStyle = "#002776";
      ctx.fill();
      ctx.clip();

      // Official white equatorial arc sweeping upward slightly to the left, downward to the right.
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = Math.max(1.8, globeR * 0.2);
      ctx.beginPath();
      ctx.arc(cx - globeR * 0.28, cy + globeR * 1.52, globeR * 1.65, -Math.PI * 0.72, -Math.PI * 0.22);
      ctx.stroke();

      // Subtle star dots in the lower sky hemisphere.
      if (w >= 44) {
        ctx.fillStyle = "#ffffff";
        const dots: readonly (readonly [number, number])[] = [
          [-0.45, 0.28],
          [-0.12, 0.42],
          [0.14, 0.32],
          [0.42, 0.44],
          [0.02, 0.62],
          [0.24, -0.34],
        ];
        const dotR = Math.max(0.9, globeR * 0.065);
        for (const [dx, dy] of dots) {
          ctx.beginPath();
          ctx.arc(cx + dx * globeR, cy + dy * globeR, dotR, 0, TAU);
          ctx.fill();
        }
      }
      ctx.restore();
      return;
    }

    case "sweden": {
      // Official 5:2:9 horizontal and 4:2:4 vertical Nordic cross.
      ctx.fillStyle = "#006aa7";
      ctx.fillRect(x, y, w, h);
      ctx.fillStyle = "#fecc02";
      ctx.fillRect(x + (w * 5) / 16, y, (w * 2) / 16, h);
      ctx.fillRect(x, y + (h * 4) / 10, w, (h * 2) / 10);
      return;
    }

    case "ireland": {
      // Official 1:1:1 vertical tricolour: green, white, orange.
      const third = w / 3;
      ctx.fillStyle = "#169b62";
      ctx.fillRect(x, y, third + 0.5, h);
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(x + third, y, third + 0.5, h);
      ctx.fillStyle = "#ff883e";
      ctx.fillRect(x + third * 2, y, w - third * 2, h);
      return;
    }

    case "botswana": {
      // Official 9:1:4:1:9 horizontal proportions.
      ctx.fillStyle = "#6da9d2";
      ctx.fillRect(x, y, w, h);
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(x, y + (h * 9) / 24, w, (h * 6) / 24);
      ctx.fillStyle = "#111111";
      ctx.fillRect(x, y + (h * 10) / 24, w, (h * 4) / 24);
      return;
    }

    case "jamaica": {
      // Official diagonal gold saltire dividing green top/bottom and black hoist/fly triangles.
      ctx.fillStyle = "#009b3a";
      ctx.fillRect(x, y, w, h);

      ctx.fillStyle = "#111111";
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + w / 2, y + h / 2);
      ctx.lineTo(x, y + h);
      ctx.closePath();
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(x + w, y);
      ctx.lineTo(x + w / 2, y + h / 2);
      ctx.lineTo(x + w, y + h);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = "#fed100";
      ctx.lineWidth = Math.max(2.4, h * 0.17);
      ctx.lineCap = "butt";
      ctx.beginPath();
      ctx.moveTo(x - w * 0.08, y - h * 0.08);
      ctx.lineTo(x + w * 1.08, y + h * 1.08);
      ctx.moveTo(x + w * 1.08, y - h * 0.08);
      ctx.lineTo(x - w * 0.08, y + h * 1.08);
      ctx.stroke();
      return;
    }

    case "thailand": {
      // Official 1:1:2:1:1 horizontal stripes: red, white, deep navy, white, red.
      const unit = h / 6;
      ctx.fillStyle = "#a51931";
      ctx.fillRect(x, y, w, unit + 0.5);
      ctx.fillRect(x, y + unit * 5, w, h - unit * 5);
      ctx.fillStyle = "#f4f5f8";
      ctx.fillRect(x, y + unit, w, unit + 0.5);
      ctx.fillRect(x, y + unit * 4, w, unit + 0.5);
      ctx.fillStyle = "#2d2a4a";
      ctx.fillRect(x, y + unit * 2, w, unit * 2 + 0.5);
      return;
    }
  }
}

/**
 * Draw a crisp, upright rounded flag badge centered at `(cx, cy)` with width `w`, height `h`,
 * subtle specular edge, and clean border so even light-field flags stand out on dark ink.
 */
export function drawFlagBadge(
  ctx: CanvasRenderingContext2D,
  flag: FlagId,
  cx: number,
  cy: number,
  w: number,
  h: number,
  options: { cornerRadius?: number; borderColor?: string; borderWidth?: number; tiltRad?: number } = {},
) {
  const { cornerRadius = Math.min(8, h * 0.18), borderColor = "rgba(255, 255, 255, 0.32)", borderWidth = 1.6, tiltRad = 0 } = options;
  ctx.save();
  ctx.translate(cx, cy);
  if (tiltRad !== 0) ctx.rotate(tiltRad);

  const x = -w / 2;
  const y = -h / 2;

  // Soft dark drop shadow for crisp separation inside the arena.
  ctx.save();
  roundRect(ctx, x, y + 2, w, h, cornerRadius);
  ctx.fillStyle = "rgba(0, 0, 0, 0.45)";
  ctx.fill();
  ctx.restore();

  // Clipped flag field.
  ctx.save();
  roundRect(ctx, x, y, w, h, cornerRadius);
  ctx.clip();
  drawFlagField(ctx, flag, x, y, w, h);

  // Subtle top-edge sheen for clean broadcast polish.
  const sheen = ctx.createLinearGradient(0, y, 0, y + h);
  sheen.addColorStop(0, "rgba(255, 255, 255, 0.14)");
  sheen.addColorStop(0.45, "rgba(255, 255, 255, 0)");
  sheen.addColorStop(1, "rgba(0, 0, 0, 0.14)");
  ctx.fillStyle = sheen;
  ctx.fillRect(x, y, w, h);
  ctx.restore();

  // Crisp outer rim.
  roundRect(ctx, x + borderWidth / 2, y + borderWidth / 2, w - borderWidth, h - borderWidth, Math.max(0, cornerRadius - borderWidth / 2));
  ctx.strokeStyle = borderColor;
  ctx.lineWidth = borderWidth;
  ctx.stroke();

  ctx.restore();
}
