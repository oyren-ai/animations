import { Path2D } from "@napi-rs/canvas";
import {
  OYREN_BRAND as B,
  WORDMARK_PATHS,
} from "../../src/brand/OyrenBrand.tsx";
import { END_CARD_COPY } from "../../src/components/GetTheCodeEndCard.tsx";
import { easeOut, theme } from "../../src/theme.ts";
import { VIDEO } from "../../src/settings.ts";

type Ctx = CanvasRenderingContext2D;
const W = VIDEO.width,
  H = VIDEO.height;
const markPaths = WORDMARK_PATHS.map((p) => ({
  path: new Path2D(p.d) as unknown as globalThis.Path2D,
  color: p.fill,
}));
export function logo(
  ctx: Ctx,
  x: number,
  y: number,
  h: number,
  center = false,
) {
  const scale = h / B.markHeight;
  ctx.save();
  ctx.translate(x - (center ? (B.markWidth * scale) / 2 : 0), y);
  ctx.scale(scale, scale);
  for (const p of markPaths) {
    ctx.fillStyle = p.color;
    ctx.fill(p.path, "evenodd");
  }
  ctx.restore();
}
export function text(
  ctx: Ctx,
  str: string,
  x: number,
  y: number,
  size: number,
  weight: number,
  col: string,
  align: CanvasTextAlign = "left",
  spacing = 0,
) {
  ctx.font = `${weight} ${size}px "Inter Variable", sans-serif`;
  ctx.fillStyle = col;
  ctx.letterSpacing = spacing + "px";
  ctx.textAlign = align;
  ctx.textBaseline = "middle";
  ctx.fillText(str, x, y);
  ctx.letterSpacing = "0px";
}
function pill(
  ctx: Ctx,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  bg: string,
  border: string,
) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fillStyle = bg;
  ctx.fill();
  ctx.strokeStyle = border;
  ctx.lineWidth = 2.5;
  ctx.stroke();
}
export function repoCard(
  ctx: Ctx,
  frame: number,
  copy: string,
  top = 87,
  height = 50,
) {
  const time = frame / VIDEO.fps;
  ctx.fillStyle = theme.colors.background;
  ctx.fillRect(0, 0, W, H);
  const grad = ctx.createRadialGradient(
    W * 0.5,
    H * 0.45,
    24,
    W * 0.5,
    H * 0.45,
    1000,
  );
  grad.addColorStop(0, "rgba(116,185,209,.16)");
  grad.addColorStop(1, "rgba(8,13,18,0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);
  const animate = (delay: number, y: number, paint: () => void) => {
    const p = easeOut((time - delay) / 0.42);
    ctx.save();
    ctx.globalAlpha *= p;
    ctx.translate(W / 2, y + (1 - p) * 24 + Math.sin(time * 1.4) * 1.5);
    ctx.scale(0.96 + 0.04 * p, 0.96 + 0.04 * p);
    paint();
    ctx.restore();
  };
  animate(0.02, 727, () => {
    ctx.fillStyle = B.lime;
    ctx.fillRect(-42, -2.5, 84, 5);
  });
  animate(0.06, 812, () =>
    text(ctx, B.repoSlug, 0, 0, 78, 800, B.white, "center", -1.8),
  );
  animate(0.14, 943, () => {
    ctx.font = '700 44px "Inter Variable"';
    const width = ctx.measureText(B.repoUrl).width + 92;
    pill(ctx, -width / 2, -49, width, 98, 49, "#101b24", "#749231");
    text(ctx, B.repoUrl, 0, 0, 44, 700, B.lime, "center", -0.6);
  });
  animate(0.22, 1046, () =>
    text(ctx, B.attribution, 0, 0, 34, 500, theme.colors.muted, "center", 0.3),
  );
  logo(ctx, W / 2, top, height, true);
  if (copy) {
    // The Remotion cup CTA is constrained to 890 px and wraps at word boundaries.
    ctx.font = '560 36px "Inter Variable"';
    const lines: string[] = [];
    let line = "";
    for (const word of copy.split(" ")) {
      if (line && ctx.measureText(line + " " + word).width > 890) {
        lines.push(line);
        line = word;
      } else line += (line ? " " : "") + word;
    }
    if (line) lines.push(line);
    lines.forEach((s, i) =>
      text(ctx, s, W / 2, 1314 + i * 44, 36, 560, "#d1e3dd", "center"),
    );
  }
}
export function swarmCard(ctx: Ctx, frame: number, remix: string) {
  const t = frame / VIDEO.fps;
  ctx.fillStyle = theme.colors.background;
  ctx.fillRect(0, 0, W, H);
  const grad = ctx.createRadialGradient(490, 860, 3, 490, 860, 880);
  grad.addColorStop(0, theme.colors.mesh);
  grad.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);
  logo(ctx, W / 2, 555, 42, true);
  const p = easeOut(t / 0.38);
  ctx.save();
  ctx.globalAlpha = p;
  ctx.translate(0, (1 - p) * 28);
  text(ctx, remix, W / 2, 815, 50, 700, theme.colors.ink, "center");
  ctx.font = '750 38px "Inter Variable"';
  const w = ctx.measureText(END_CARD_COPY.repository).width + 64;
  pill(
    ctx,
    (W - w) / 2,
    899,
    w,
    81,
    41,
    theme.colors.surface,
    theme.colors.line,
  );
  text(
    ctx,
    END_CARD_COPY.repository,
    W / 2,
    939,
    38,
    750,
    theme.colors.primary,
    "center",
    -0.8,
  );
  text(
    ctx,
    END_CARD_COPY.attribution,
    W / 2,
    1040,
    29,
    500,
    theme.colors.muted,
    "center",
  );
  ctx.restore();
}
export function materialOverlay(ctx: Ctx, frame: number, endStart: number) {
  logo(ctx, W / 2, 86, 44, true);
  const start = endStart / 60 - 2.5,
    t = frame / 60;
  if (t < start) {
    ctx.save();
    ctx.globalAlpha = Math.min(1, (start - t) / 0.2);
    text(ctx, B.url, W / 2, 1708, 32, 550, "#c6cfd2", "center");
    ctx.restore();
  } else {
    ctx.save();
    const p = easeOut((t - start) / 0.35);
    ctx.globalAlpha = p;
    pill(ctx, 210, 1658, 660, 100, 26, B.ink, "#839b24");
    text(ctx, B.ctaLead, 258, 1708, 40, 700, B.white);
    logo(ctx, 455, 1688, 40);
    ctx.restore();
  }
}
