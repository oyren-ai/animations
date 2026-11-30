import { theme } from "../theme.ts";
import {
  BEATS,
  EULER_CELLS,
  EULER_START,
  N_MAX,
  PRIME_FPS,
  SCENE_SECONDS,
  countFloat,
  eulerCellsAt,
  formatInt,
  type PrimeSpiralTrace,
} from "./sim.ts";

export const W = 1080;
export const H = 1920;
export const STAGE = { x: 0, y: 440, size: 1080 } as const;
const STAGE_CX = STAGE.x + STAGE.size / 2;
const STAGE_CY = STAGE.y + STAGE.size / 2;
const FONT = `"${theme.fontFamily}", Inter, system-ui, sans-serif`;

export const COLORS = {
  bg: "#03070b",
  cell: "#0e1925",
  cellFar: "#081019",
  path: "rgba(255,255,255,0.22)",
  numberDim: "#71859a",
  prime: "#ffd23f",
  primeFar: "#ffe789",
  primeInk: "#1a1200",
  flash: "#fff8dc",
  lime: "#c8ff00",
  red: "#ff4d5e",
  ink: "#f4f7fb",
  muted: "#b4c2d0",
  panel: "rgba(9,16,24,0.92)",
  panelEdge: "rgba(200,255,0,0.28)",
} as const;

/** Smallest UI font size used for captions and HUD (in-cell digits are part of the picture, not UI). */
export const MIN_UI_FONT_PX = 32;

function mixHex(a: string, b: string, t: number): string {
  const pa = [1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16));
  const pb = [1, 3, 5].map((i) => parseInt(b.slice(i, i + 2), 16));
  const c = pa.map((v, i) => Math.round(v + (pb[i] - v) * Math.max(0, Math.min(1, t))));
  return `rgb(${c[0]},${c[1]},${c[2]})`;
}

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const smooth = (a: number, b: number, t: number) => {
  const u = clamp01((t - a) / (b - a));
  return u * u * (3 - 2 * u);
};

/** Fraction of the main (start-at-1) spiral and the Euler (start-at-41) spiral visible at time t. */
export function layerAlphas(t: number): { main: number; euler: number } {
  const toEuler = smooth(BEATS.eulerFadeIn, BEATS.eulerFadeIn + 0.4, t);
  const back = smooth(BEATS.closingFade, BEATS.closingFade + 0.4, t);
  const euler = toEuler * (1 - back);
  return { main: 1 - euler, euler };
}

/** Number of cells along the visible stage edge for the main spiral. */
export const REVEAL_VIEW_SIDE = 181;
export const CLOSING_VIEW_SIDE = 241;

export function mainViewSide(t: number): number {
  const counting = Math.max(7.4, Math.sqrt(countFloat(t)) + 1.2);
  if (t <= BEATS.zoomInStart) return counting;
  // after every number is placed, the camera eases in (log scale), then drifts back out under the closing line
  const zIn = smooth(BEATS.zoomInStart, BEATS.zoomInEnd, t);
  let side = Math.exp(Math.log(counting) + (Math.log(REVEAL_VIEW_SIDE) - Math.log(counting)) * zIn);
  const out = clamp01((t - BEATS.closingFade) / (SCENE_SECONDS - BEATS.closingFade));
  side = Math.exp(Math.log(side) + (Math.log(CLOSING_VIEW_SIDE) - Math.log(side)) * out);
  return side;
}

interface SpiralDraw {
  startValue: number; // 1 or 41
  cells: number; // cells placed
  viewSide: number;
  /** frame at which cell index i was placed, for the flash (null: no flash). */
  placedFrame: ((i: number) => number) | null;
  frame: number;
  showNumbers: boolean;
}

function cellRect(trace: PrimeSpiralTrace, i: number, s: number) {
  const cx = STAGE_CX + trace.xs[i] * s;
  const cy = STAGE_CY - trace.ys[i] * s;
  return { cx, cy };
}

function drawSpiral(ctx: CanvasRenderingContext2D, trace: PrimeSpiralTrace, d: SpiralDraw): number {
  const s = STAGE.size / d.viewSide;
  const gap = s >= 10 ? Math.max(1, s * 0.07) : 0;
  const inner = s - gap;
  const lastValue = d.startValue + d.cells - 1;

  // 1) cells reached so far (composite colour; primes painted over). Darker when zoomed out so primes pop.
  const near = clamp01((s - 3) / 7); // 1 when cells are >= 10 px, 0 when ~3 px
  ctx.fillStyle = mixHex(COLORS.cellFar, COLORS.cell, near);
  if (gap > 0) {
    for (let i = 1; i <= d.cells; i++) {
      const { cx, cy } = cellRect(trace, i, s);
      ctx.fillRect(cx - inner / 2, cy - inner / 2, inner, inner);
    }
  } else {
    let r = 0;
    while ((2 * (r + 1) + 1) ** 2 <= d.cells) r++;
    const full = (2 * r + 1) ** 2;
    if (full <= d.cells) {
      ctx.fillRect(STAGE_CX - (r + 0.5) * s, STAGE_CY - (r + 0.5) * s, (2 * r + 1) * s, (2 * r + 1) * s);
    }
    for (let i = full + 1; i <= d.cells; i++) {
      const { cx, cy } = cellRect(trace, i, s);
      ctx.fillRect(cx - s / 2, cy - s / 2, s, s);
    }
  }

  // 2) the spiral path itself while the cells are big enough to read it
  if (s >= 18 && d.cells > 1) {
    ctx.save();
    ctx.globalAlpha *= clamp01((s - 18) / 20);
    ctx.strokeStyle = COLORS.path;
    ctx.lineWidth = Math.max(2, s * 0.045);
    ctx.lineJoin = "round";
    ctx.beginPath();
    for (let i = 1; i <= d.cells; i++) {
      const { cx, cy } = cellRect(trace, i, s);
      if (i === 1) ctx.moveTo(cx, cy);
      else ctx.lineTo(cx, cy);
    }
    ctx.stroke();
    ctx.restore();
  }

  // 3) primes
  const pLo = trace.primeCount[d.startValue - 1]; // index of first prime >= startValue
  const pHi = trace.primeCount[lastValue]; // primes[0 .. pHi-1] are <= lastValue
  ctx.fillStyle = mixHex(COLORS.primeFar, COLORS.prime, near);
  const dot = gap > 0 ? inner : s * (1 + 0.18 * (1 - near)); // slight bloom when each prime is only ~2 px wide
  for (let k = pLo; k < pHi; k++) {
    const i = trace.primes[k] - d.startValue + 1;
    const { cx, cy } = cellRect(trace, i, s);
    ctx.fillRect(cx - dot / 2, cy - dot / 2, dot, dot);
  }

  // 4) flash on primes that were just reached
  if (d.placedFrame) {
    const flashFrames = Math.round(0.45 * PRIME_FPS);
    ctx.save();
    for (let k = pHi - 1; k >= pLo; k--) {
      const i = trace.primes[k] - d.startValue + 1;
      const age = d.frame - d.placedFrame(i);
      if (age > flashFrames) break;
      const a = 1 - age / flashFrames;
      const grow = inner * (1 + (s >= 30 ? 0.35 : 0.9) * a) + (s < 6 ? 3 * a : 0);
      const { cx, cy } = cellRect(trace, i, s);
      ctx.globalAlpha = a * 0.85;
      ctx.fillStyle = COLORS.flash;
      ctx.fillRect(cx - grow / 2, cy - grow / 2, grow, grow);
    }
    ctx.restore();
  }

  // 5) the digits, while they are big
  if (d.showNumbers && s >= 28) {
    ctx.save();
    ctx.globalAlpha *= clamp01((s - 28) / 14);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (let i = 1; i <= d.cells; i++) {
      const value = d.startValue + i - 1;
      const digits = value.toString().length;
      const size = Math.min(s * 0.46, (s * 0.86) / (digits * 0.62));
      ctx.font = `800 ${size.toFixed(1)}px ${FONT}`;
      ctx.fillStyle = trace.isPrime[value] ? COLORS.primeInk : COLORS.numberDim;
      const { cx, cy } = cellRect(trace, i, s);
      ctx.fillText(value.toString(), cx, cy + s * 0.02);
    }
    ctx.restore();
  }

  // 6) the head of the spiral
  if (s >= 14 && d.cells < (d.startValue === 1 ? N_MAX : EULER_CELLS)) {
    const { cx, cy } = cellRect(trace, d.cells, s);
    ctx.save();
    ctx.strokeStyle = COLORS.ink;
    ctx.lineWidth = Math.max(2, s * 0.05);
    ctx.strokeRect(cx - s / 2 + 1, cy - s / 2 + 1, s - 2, s - 2);
    ctx.restore();
  }
  return s;
}

function fitFont(ctx: CanvasRenderingContext2D, text: string, weight: number, size: number, maxWidth: number): number {
  let px = size;
  ctx.font = `${weight} ${px}px ${FONT}`;
  while (px > MIN_UI_FONT_PX && ctx.measureText(text).width > maxWidth) {
    px -= 2;
    ctx.font = `${weight} ${px}px ${FONT}`;
  }
  return px;
}

interface CaptionLine {
  text: string;
  color: string;
  size: number;
  weight?: number;
}

function drawCaption(ctx: CanvasRenderingContext2D, lines: readonly CaptionLine[], top: number, alpha: number): void {
  if (alpha <= 0.001) return;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  ctx.shadowColor = "rgba(0,0,0,0.65)";
  ctx.shadowBlur = 10;
  let y = top;
  for (const line of lines) {
    const px = fitFont(ctx, line.text, line.weight ?? 800, line.size, 990);
    y += px < 44 ? px * 1.6 : px * 1.18;
    ctx.fillStyle = line.color;
    ctx.fillText(line.text, W / 2, y);
  }
  ctx.restore();
}

/** Draw digits in fixed-width slots so a changing counter does not wobble. */
function drawTabular(ctx: CanvasRenderingContext2D, text: string, cx: number, y: number): void {
  const digitW = ctx.measureText("0").width;
  const commaW = ctx.measureText(",").width;
  const widths = [...text].map((ch) => (ch >= "0" && ch <= "9" ? digitW : ch === "," ? commaW : ctx.measureText(ch).width));
  const total = widths.reduce((a, b) => a + b, 0);
  let x = cx - total / 2;
  ctx.textAlign = "center";
  [...text].forEach((ch, i) => {
    ctx.fillText(ch, x + widths[i] / 2, y);
    x += widths[i];
  });
}

const PANEL = { x: 60, y: 1544, w: 960, h: 156 } as const;

function drawPanel(ctx: CanvasRenderingContext2D, alpha: number): void {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = COLORS.panel;
  ctx.strokeStyle = COLORS.panelEdge;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.roundRect(PANEL.x, PANEL.y, PANEL.w, PANEL.h, 28);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function drawCounters(ctx: CanvasRenderingContext2D, left: [string, string], right: [string, string], alpha: number): void {
  if (alpha <= 0.001) return;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.textBaseline = "alphabetic";
  const cols: Array<[number, string, string, string]> = [
    [PANEL.x + PANEL.w * 0.27, left[0], left[1], COLORS.ink],
    [PANEL.x + PANEL.w * 0.73, right[0], right[1], COLORS.prime],
  ];
  for (const [cx, label, value, color] of cols) {
    ctx.font = `600 34px ${FONT}`;
    ctx.fillStyle = COLORS.muted;
    ctx.textAlign = "center";
    ctx.fillText(label, cx, PANEL.y + 50);
    ctx.font = `900 72px ${FONT}`;
    ctx.fillStyle = color;
    drawTabular(ctx, value, cx, PANEL.y + 130);
  }
  ctx.strokeStyle = "rgba(180,194,208,0.25)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(PANEL.x + PANEL.w / 2, PANEL.y + 26);
  ctx.lineTo(PANEL.x + PANEL.w / 2, PANEL.y + PANEL.h - 26);
  ctx.stroke();
  ctx.restore();
}

function firstFrameAtLeast(countByFrame: Uint32Array, k: number): number {
  let lo = 0;
  let hi = countByFrame.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (countByFrame[mid] >= k) hi = mid;
    else lo = mid + 1;
  }
  return lo;
}

/** What the HUD reads at frame f (exported for tests: every value comes from the trace). */
export function hudState(trace: PrimeSpiralTrace, frame: number) {
  const t = frame / PRIME_FPS;
  const count = trace.countByFrame[Math.min(frame, trace.countByFrame.length - 1)];
  const eulerCells = eulerCellsAt(t);
  const eulerLast = EULER_START + eulerCells - 1;
  const eulerPrimes = trace.primeCount[eulerLast] - trace.primeCount[EULER_START - 1];
  const litTerms = trace.euler.filter((e) => e.time <= t + 1e-9);
  return {
    t,
    count,
    primes: trace.primeCount[count],
    eulerCells,
    eulerLast,
    eulerPrimes,
    litTerms,
    currentTerm: litTerms.length ? litTerms[litTerms.length - 1] : null,
  };
}

export function paintPrimeSpiral(ctx: CanvasRenderingContext2D, trace: PrimeSpiralTrace, frame: number): void {
  const hud = hudState(trace, frame);
  const t = hud.t;
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.fillStyle = COLORS.bg;
  ctx.fillRect(0, 0, W, H);

  const { main, euler } = layerAlphas(t);

  ctx.save();
  ctx.beginPath();
  ctx.rect(STAGE.x, STAGE.y, STAGE.size, STAGE.size);
  ctx.clip();

  // --- main spiral: 1, 2, 3 ... ---
  if (main > 0.001) {
    ctx.globalAlpha = main;
    const s = drawSpiral(ctx, trace, {
      startValue: 1,
      cells: hud.count,
      viewSide: mainViewSide(t),
      placedFrame: (i) => firstFrameAtLeast(trace.countByFrame, i),
      frame,
      showNumbers: true,
    });
    // the densest diagonal pulses after the reveal
    const pulseIn = smooth(BEATS.diagonalPulse, BEATS.diagonalPulse + 0.5, t) * (1 - smooth(25.5, 26.0, t));
    if (pulseIn > 0.001) {
      const wave = 0.65 + 0.35 * Math.sin((t - BEATS.diagonalPulse) * Math.PI * 2 * 1.2);
      ctx.save();
      ctx.globalAlpha = main * pulseIn * wave;
      ctx.fillStyle = COLORS.lime;
      const size = Math.max(5, Math.min(s * 2.4, s + 4));
      for (const v of trace.densestDiagonal.members) {
        const cx = STAGE_CX + trace.xs[v] * s;
        const cy = STAGE_CY - trace.ys[v] * s;
        ctx.fillRect(cx - size / 2, cy - size / 2, size, size);
      }
      ctx.restore();
    }
  }

  // --- Euler: a spiral that starts at 41 ---
  if (euler > 0.001) {
    ctx.globalAlpha = euler;
    ctx.fillStyle = COLORS.bg;
    ctx.fillRect(STAGE.x, STAGE.y, STAGE.size, STAGE.size);
    const buildStartFrame = Math.round(BEATS.eulerBuildStart * PRIME_FPS);
    const buildFrames = (BEATS.eulerBuildEnd - BEATS.eulerBuildStart) * PRIME_FPS;
    const s = drawSpiral(ctx, trace, {
      startValue: EULER_START,
      cells: hud.eulerCells,
      viewSide: 42.4,
      placedFrame: (i) =>
        buildStartFrame + Math.ceil(Math.sqrt((i - 1) / (EULER_CELLS - 1)) * buildFrames),
      frame,
      showNumbers: false,
    });
    for (const term of hud.litTerms) {
      const age = t - term.time;
      const cx = STAGE_CX + term.x * s;
      const cy = STAGE_CY - term.y * s;
      const pop = Math.exp(-age * 7);
      const size = s * (1.25 + 0.9 * pop);
      ctx.save();
      ctx.globalAlpha = euler;
      ctx.shadowColor = term.isPrime ? COLORS.lime : COLORS.red;
      ctx.shadowBlur = 18 + 20 * pop;
      ctx.fillStyle = term.isPrime ? COLORS.lime : COLORS.red;
      ctx.fillRect(cx - size / 2, cy - size / 2, size, size);
      ctx.restore();
    }
    // label the starting cell
    ctx.save();
    ctx.globalAlpha = euler;
    ctx.font = `800 36px ${FONT}`;
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.lineWidth = 8;
    ctx.strokeStyle = "rgba(3,7,11,0.9)";
    const lx = STAGE_CX + s * 1.3;
    const ly = STAGE_CY + s * 2.6;
    ctx.strokeText("start: 41", lx, ly);
    ctx.fillStyle = COLORS.ink;
    ctx.fillText("start: 41", lx, ly);
    ctx.restore();
  }
  ctx.restore(); // stage clip

  // --- header captions ---
  const qAlpha = 1 - smooth(21.3, 21.6, t);
  drawCaption(
    ctx,
    [
      { text: "numbers in a spiral.", color: COLORS.ink, size: 60 },
      { text: "light up only the primes.", color: COLORS.prime, size: 60 },
      { text: "what do you see?", color: COLORS.lime, size: 64, weight: 900 },
    ],
    168,
    qAlpha,
  );
  const revealAlpha = smooth(BEATS.revealCaption, BEATS.revealCaption + 0.3, t) * (1 - smooth(25.7, 26.0, t));
  drawCaption(ctx, [{ text: "see the diagonal lines?", color: COLORS.lime, size: 70, weight: 900 }], 196, revealAlpha);
  drawCaption(
    ctx,
    [
      {
        text: `this one diagonal line: ${formatInt(trace.densestDiagonal.primes)} primes`,
        color: COLORS.ink,
        size: 40,
        weight: 700,
      },
    ],
    300,
    revealAlpha * smooth(BEATS.diagonalPulse, BEATS.diagonalPulse + 0.3, t),
  );
  const eulerCapAlpha = smooth(BEATS.eulerFadeIn, BEATS.eulerFadeIn + 0.3, t) * (1 - smooth(33.0, 33.3, t));
  drawCaption(
    ctx,
    [
      { text: "the diagonals come from simple", color: COLORS.ink, size: 56 },
      { text: "formulas like n² + n + 41", color: COLORS.lime, size: 64, weight: 900 },
      { text: "spiral started at 41, then n = 0, 1, 2 …", color: COLORS.muted, size: 38, weight: 600 },
    ],
    168,
    eulerCapAlpha,
  );
  const closeAlpha = smooth(BEATS.closingFade, BEATS.closingFade + 0.35, t);
  drawCaption(
    ctx,
    [
      { text: "mathematicians have a conjecture", color: COLORS.ink, size: 54 },
      { text: "for why (Hardy and Littlewood),", color: COLORS.ink, size: 54 },
      { text: "but no proof yet.", color: COLORS.lime, size: 62, weight: 900 },
    ],
    168,
    closeAlpha,
  );

  // --- counter panel ---
  drawPanel(ctx, 1);
  const mainHud = 1 - euler;
  drawCounters(ctx, ["numbers", formatInt(hud.count)], ["primes so far", formatInt(hud.primes)], mainHud);
  if (euler > 0.001) {
    ctx.save();
    ctx.globalAlpha = euler;
    ctx.textAlign = "center";
    ctx.textBaseline = "alphabetic";
    const term = hud.currentTerm;
    if (!term) {
      ctx.restore();
      drawCounters(
        ctx,
        [`numbers 41 … ${formatInt(hud.eulerLast)}`, formatInt(hud.eulerCells)],
        ["primes", formatInt(hud.eulerPrimes)],
        euler,
      );
    } else {
      const formula = `${term.n}² + ${term.n} + 41 = ${formatInt(term.value)}`;
      fitFont(ctx, formula, 900, 64, 900);
      ctx.fillStyle = term.isPrime ? COLORS.ink : COLORS.red;
      ctx.fillText(formula, W / 2, PANEL.y + 74);
      const inARow = trace.euler.filter((e) => e.n <= term.n && e.isPrime).length;
      const verdict = term.isPrime
        ? `prime  ·  ${inARow} prime${inARow === 1 ? "" : "s"} in a row`
        : `= ${term.smallestFactor} × ${term.value / term.smallestFactor}, not prime`;
      ctx.font = `800 40px ${FONT}`;
      ctx.fillStyle = term.isPrime ? COLORS.lime : COLORS.red;
      ctx.fillText(verdict, W / 2, PANEL.y + 130);
      ctx.restore();
    }
  }

  // fade the scene out under the end card is handled by the brand layer; keep last scene frame stable
  if (t > SCENE_SECONDS) {
    // nothing extra
  }
  ctx.restore();
}
