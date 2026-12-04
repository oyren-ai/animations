/**
 * Real complex Discrete Fourier Transform (DFT) and epicycle chain evaluator.
 *
 * Operates in an isotropic complex plane x in [0, aspect], y in [0, 1] where
 * aspect = imageW / imageH so every rotating epicycle c_k * exp(i * k * t)
 * is a true Euclidean circle when uniformly scaled to screen pixels.
 */

export const FOURIER_MAX_K = 150;
/** Exact number of non-zero rotating epicycles: k in {-150..-1, +1..+150}. */
export const FOURIER_MAX_CIRCLES = FOURIER_MAX_K * 2;

export interface FourierMode {
  readonly k: number;
  readonly re: number;
  readonly im: number;
  readonly amplitude: number;
  readonly phase: number;
}

export interface EpicycleLink {
  readonly fromX: number;
  readonly fromY: number;
  readonly toX: number;
  readonly toY: number;
  readonly radius: number;
  readonly k: number;
}

export interface FourierModel {
  readonly sampleCount: number;
  readonly aspect: number;
  readonly pathX: Float64Array;
  readonly pathY: Float64Array;
  readonly dc: { readonly re: number; readonly im: number };
  /** All non-zero modes sorted by descending amplitude (largest epicycle first). */
  readonly modes: readonly FourierMode[];
  /** Mean squared distance of path samples from DC centroid (exact Parseval total variance). */
  readonly centeredVariance: number;
  /** Cumulative mode energy sum_{j < n} |c_j|^2 for n = 0..modes.length. */
  readonly cumulativeEnergy: Float64Array;
}

/**
 * Compute the exact complex Discrete Fourier Transform of a closed polyline
 * given as interleaved normalized [x0, y0, x1, y1, ...] in [0, 1] x [0, 1].
 */
export function computePortraitDft(
  pathXY: readonly number[],
  imageW: number,
  imageH: number,
  maxK: number = FOURIER_MAX_K,
): FourierModel {
  if (pathXY.length < 4 || pathXY.length % 2 !== 0) {
    throw new RangeError("pathXY must contain an even number of at least 4 coordinates");
  }
  const M = pathXY.length / 2;
  const aspect = imageW / imageH;
  const pathX = new Float64Array(M);
  const pathY = new Float64Array(M);

  let sumX = 0;
  let sumY = 0;
  for (let m = 0; m < M; m++) {
    const x = pathXY[m * 2] * aspect;
    const y = pathXY[m * 2 + 1];
    pathX[m] = x;
    pathY[m] = y;
    sumX += x;
    sumY += y;
  }
  const dcRe = sumX / M;
  const dcIm = sumY / M;

  let varSum = 0;
  for (let m = 0; m < M; m++) {
    const dx = pathX[m] - dcRe;
    const dy = pathY[m] - dcIm;
    varSum += dx * dx + dy * dy;
  }
  const centeredVariance = varSum / M;

  const limit = Math.min(maxK, Math.floor((M - 1) / 2));
  const stepAngle = (-2 * Math.PI) / M;
  const cosStep = new Float64Array(M);
  const sinStep = new Float64Array(M);
  for (let m = 0; m < M; m++) {
    const theta = stepAngle * m;
    cosStep[m] = Math.cos(theta);
    sinStep[m] = Math.sin(theta);
  }
  const curCos = new Float64Array(M).fill(1);
  const curSin = new Float64Array(M).fill(0);

  const modes: FourierMode[] = [];
  for (let k = 1; k <= limit; k++) {
    let posRe = 0;
    let posIm = 0;
    let negRe = 0;
    let negIm = 0;
    for (let m = 0; m < M; m++) {
      const nextCos = curCos[m] * cosStep[m] - curSin[m] * sinStep[m];
      const nextSin = curCos[m] * sinStep[m] + curSin[m] * cosStep[m];
      curCos[m] = nextCos;
      curSin[m] = nextSin;
      const x = pathX[m];
      const y = pathY[m];
      // e^(-i k t_m) = nextCos + i * nextSin (since stepAngle < 0)
      posRe += x * nextCos - y * nextSin;
      posIm += x * nextSin + y * nextCos;
      // e^(+i k t_m) = nextCos - i * nextSin
      negRe += x * nextCos + y * nextSin;
      negIm += -x * nextSin + y * nextCos;
    }
    posRe /= M;
    posIm /= M;
    negRe /= M;
    negIm /= M;
    modes.push({
      k,
      re: posRe,
      im: posIm,
      amplitude: Math.hypot(posRe, posIm),
      phase: Math.atan2(posIm, posRe),
    });
    modes.push({
      k: -k,
      re: negRe,
      im: negIm,
      amplitude: Math.hypot(negRe, negIm),
      phase: Math.atan2(negIm, negRe),
    });
  }

  // Sort strictly by descending amplitude so every prefix 1..N is the optimal L2 approximation
  modes.sort((a, b) => b.amplitude - a.amplitude || Math.abs(a.k) - Math.abs(b.k) || b.k - a.k);

  const cumulativeEnergy = new Float64Array(modes.length + 1);
  for (let i = 0; i < modes.length; i++) {
    cumulativeEnergy[i + 1] = cumulativeEnergy[i] + modes[i].amplitude * modes[i].amplitude;
  }

  return {
    sampleCount: M,
    aspect,
    pathX,
    pathY,
    dc: { re: dcRe, im: dcIm },
    modes,
    centeredVariance,
    cumulativeEnergy,
  };
}

/**
 * Exact path match percentage (1 - relative RMSE) * 100 using Parseval's identity.
 * Supports smooth partial-weight morphing between prevCircles and activeCircles.
 */
export function computeMatchPercent(
  model: FourierModel,
  activeCircles: number,
  prevCircles: number = activeCircles,
  morphAlpha = 1,
): number {
  if (model.centeredVariance <= 1e-15) return 100;
  const n = Math.max(0, Math.min(model.modes.length, activeCircles));
  const p = Math.max(0, Math.min(n, prevCircles));
  const w = Math.max(0, Math.min(1, morphAlpha));
  // For orthogonal modes weighted by w_j:
  // E[|z - sum w_j c_j|^2] = Var(z) - sum (2 w_j - w_j^2) |c_j|^2
  const baseEnergy = model.cumulativeEnergy[p];
  const addedEnergy = model.cumulativeEnergy[n] - baseEnergy;
  const explained = baseEnergy + (2 * w - w * w) * addedEnergy;
  const relRmse = Math.sqrt(Math.max(0, 1 - explained / model.centeredVariance));
  return Math.max(0, Math.min(100, (1 - relRmse) * 100));
}

/**
 * Evaluate the exact chain of rotating circles at angle t in [0, 2pi].
 * Circles 0..prevCircles-1 have weight 1; circles prevCircles..activeCircles-1 scale smoothly by morphAlpha.
 */
export function evaluateEpicycles(
  model: FourierModel,
  activeCircles: number,
  t: number,
  prevCircles: number = activeCircles,
  morphAlpha = 1,
): { readonly links: EpicycleLink[]; readonly tipX: number; readonly tipY: number } {
  const n = Math.max(0, Math.min(model.modes.length, activeCircles));
  const p = Math.max(0, Math.min(n, prevCircles));
  const w = Math.max(0, Math.min(1, morphAlpha));

  let x = model.dc.re;
  let y = model.dc.im;
  const links: EpicycleLink[] = new Array(n);

  for (let i = 0; i < n; i++) {
    const mode = model.modes[i];
    const weight = i < p ? 1 : w;
    const angle = mode.k * t;
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    const dx = (mode.re * c - mode.im * s) * weight;
    const dy = (mode.re * s + mode.im * c) * weight;
    const nextX = x + dx;
    const nextY = y + dy;
    links[i] = {
      fromX: x,
      fromY: y,
      toX: nextX,
      toY: nextY,
      radius: mode.amplitude * weight,
      k: mode.k,
    };
    x = nextX;
    y = nextY;
  }

  return { links, tipX: x, tipY: y };
}

/** Evaluate just the pen tip (x, y) without allocating link objects. */
export function evaluateTip(
  model: FourierModel,
  activeCircles: number,
  t: number,
  prevCircles: number = activeCircles,
  morphAlpha = 1,
): { readonly x: number; readonly y: number } {
  const n = Math.max(0, Math.min(model.modes.length, activeCircles));
  const p = Math.max(0, Math.min(n, prevCircles));
  const w = Math.max(0, Math.min(1, morphAlpha));
  let x = model.dc.re;
  let y = model.dc.im;
  for (let i = 0; i < n; i++) {
    const mode = model.modes[i];
    const weight = i < p ? 1 : w;
    if (weight <= 0) continue;
    const angle = mode.k * t;
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    x += (mode.re * c - mode.im * s) * weight;
    y += (mode.re * s + mode.im * c) * weight;
  }
  return { x, y };
}

/** Sample the full closed curve z_N(t) at uniform t in [0, 2pi). */
export function sampleFourierCurve(
  model: FourierModel,
  activeCircles: number,
  sampleCount: number,
): { readonly xs: Float64Array; readonly ys: Float64Array } {
  const xs = new Float64Array(sampleCount);
  const ys = new Float64Array(sampleCount);
  const n = Math.max(0, Math.min(model.modes.length, activeCircles));
  for (let m = 0; m < sampleCount; m++) {
    const t = (2 * Math.PI * m) / sampleCount;
    let x = model.dc.re;
    let y = model.dc.im;
    for (let i = 0; i < n; i++) {
      const mode = model.modes[i];
      const angle = mode.k * t;
      const c = Math.cos(angle);
      const s = Math.sin(angle);
      x += mode.re * c - mode.im * s;
      y += mode.re * s + mode.im * c;
    }
    xs[m] = x;
    ys[m] = y;
  }
  return { xs, ys };
}
