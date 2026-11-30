/**
 * Ulam prime spiral, computed for real.
 *
 * - A sieve of Eratosthenes marks every prime up to 501 x 501 = 251,001.
 * - The numbers 1, 2, 3 ... are walked out from the centre in a square spiral (the Ulam spiral).
 * - A timeline decides how many numbers are on screen at each moment; the prime counter shown is
 *   the exact prime-counting value pi(n) for that n, read from a prefix sum over the sieve.
 * - Euler's polynomial n^2 + n + 41 is evaluated for n = 0 ... 40 and every value is checked against
 *   the same sieve (n = 0 ... 39 are prime, n = 40 gives 1681 = 41 x 41).
 * - The densest diagonal of the finished spiral is found by counting primes on every diagonal line.
 *
 * Nothing on screen is typed in by hand: every number in the HUD is read from this trace.
 */

export const PRIME_FPS = 30;
export const SPIRAL_SIDE = 501;
export const N_MAX = SPIRAL_SIDE * SPIRAL_SIDE; // 251,001
export const SCENE_SECONDS = 37;
export const SCENE_FRAMES = SCENE_SECONDS * PRIME_FPS; // 1110
export const END_CARD_SECONDS = 3;
export const END_CARD_FRAMES = END_CARD_SECONDS * PRIME_FPS; // 90
export const TOTAL_FRAMES = SCENE_FRAMES + END_CARD_FRAMES; // 1200 = 40 s

/** Euler's spiral starts at this number instead of 1. */
export const EULER_START = 41;
export const EULER_SIDE = 41;
export const EULER_CELLS = EULER_SIDE * EULER_SIDE; // 1681 cells: values 41 ... 1721

/** Story beats, in seconds. */
export const BEATS = {
  countDone: 21.0, // the last of the 251,001 numbers is placed
  revealCaption: 21.6, // "see the diagonal lines?"
  diagonalPulse: 22.0, // the densest diagonal pulses (whole 501 x 501 view)
  zoomInStart: 23.2, // camera eases in so the diagonals read on a phone
  zoomInEnd: 24.8,
  eulerFadeIn: 26.0, // cross-fade to the spiral that starts at 41
  eulerBuildStart: 26.3,
  eulerBuildEnd: 27.8,
  eulerFirst: 28.0, // n = 0 lights
  eulerStep: 0.1, // one n every 0.1 s
  eulerBreak: 32.4, // n = 40 shows 1681 = 41 x 41
  closingFade: 33.3, // back to the big spiral, Hardy-Littlewood line
} as const;

/** (time s, numbers placed) keyframes; interpolated monotonically in log space. */
export const COUNT_KEYS: ReadonlyArray<readonly [number, number]> = [
  [0, 1],
  [0.6, 2],
  [3.0, 12],
  [6.0, 49],
  [9.0, 300],
  [12.0, 2_500],
  [15.5, 25_000],
  [19.0, 120_000],
  [BEATS.countDone, N_MAX],
];

export function sieve(limit: number): Uint8Array {
  const isPrime = new Uint8Array(limit + 1);
  if (limit < 2) return isPrime;
  isPrime.fill(1, 2);
  for (let i = 2; i * i <= limit; i++) {
    if (!isPrime[i]) continue;
    for (let j = i * i; j <= limit; j += i) isPrime[j] = 0;
  }
  return isPrime;
}

/**
 * Square-spiral coordinates for cells 1 ... count (index 0 unused).
 * Cell 1 at (0, 0), cell 2 to the right, then up, left, down ... (maths axes, y up).
 */
export function ulamCoords(count: number): { xs: Int16Array; ys: Int16Array } {
  const xs = new Int16Array(count + 1);
  const ys = new Int16Array(count + 1);
  let x = 0;
  let y = 0;
  let k = 1;
  let step = 1;
  let dir = 0;
  const dx = [1, 0, -1, 0];
  const dy = [0, 1, 0, -1];
  while (k < count) {
    for (let leg = 0; leg < 2 && k < count; leg++) {
      for (let s = 0; s < step && k < count; s++) {
        x += dx[dir];
        y += dy[dir];
        k++;
        xs[k] = x;
        ys[k] = y;
      }
      dir = (dir + 1) % 4;
    }
    step++;
  }
  return { xs, ys };
}

/** Monotone cubic (Fritsch-Carlson) interpolation through (t, ln n). */
function buildLogCountCurve(keys: ReadonlyArray<readonly [number, number]>) {
  const t = keys.map((k) => k[0]);
  const v = keys.map((k) => Math.log(k[1]));
  const m = t.length;
  const d: number[] = [];
  for (let i = 0; i < m - 1; i++) d.push((v[i + 1] - v[i]) / (t[i + 1] - t[i]));
  const tan: number[] = new Array(m).fill(0);
  tan[0] = d[0];
  tan[m - 1] = d[m - 2];
  for (let i = 1; i < m - 1; i++) {
    tan[i] = d[i - 1] * d[i] <= 0 ? 0 : (2 * d[i - 1] * d[i]) / (d[i - 1] + d[i]);
  }
  return (time: number): number => {
    if (time <= t[0]) return v[0];
    if (time >= t[m - 1]) return v[m - 1];
    let i = 0;
    while (i < m - 2 && time > t[i + 1]) i++;
    const h = t[i + 1] - t[i];
    const s = (time - t[i]) / h;
    const s2 = s * s;
    const s3 = s2 * s;
    return (
      (2 * s3 - 3 * s2 + 1) * v[i] +
      (s3 - 2 * s2 + s) * h * tan[i] +
      (-2 * s3 + 3 * s2) * v[i + 1] +
      (s3 - s2) * h * tan[i + 1]
    );
  };
}

const logCount = buildLogCountCurve(COUNT_KEYS);

/** Continuous count (float, >= 1) at time t seconds. */
export function countFloat(t: number): number {
  return Math.min(N_MAX, Math.max(1, Math.exp(logCount(t))));
}

/** Whole numbers placed at time t: number k is on screen once countFloat(t) >= k. */
export function countAt(t: number): number {
  return Math.min(N_MAX, Math.floor(countFloat(t) + 1e-9));
}

/** Exact moment number k is placed (inverse of countFloat), by bisection. */
export function timeOfNumber(k: number): number {
  if (k <= 1) return 0;
  let lo = 0;
  let hi: number = BEATS.countDone;
  for (let it = 0; it < 48; it++) {
    const mid = (lo + hi) / 2;
    if (countFloat(mid) + 1e-9 >= k) hi = mid;
    else lo = mid;
  }
  return hi;
}

/** Time the cell `i` of the 41-start spiral appears (cells 1 ... 1681, smoothstep build). */
export function eulerCellTime(i: number): number {
  const u = (i - 1) / (EULER_CELLS - 1);
  // inverse of 3s^2 - 2s^3 would be messy; use a sqrt ease so the centre fills first and fast cells follow
  const s = Math.sqrt(u);
  return BEATS.eulerBuildStart + s * (BEATS.eulerBuildEnd - BEATS.eulerBuildStart);
}

export function eulerCellsAt(t: number): number {
  if (t < BEATS.eulerBuildStart) return 1;
  if (t >= BEATS.eulerBuildEnd) return EULER_CELLS;
  const s = (t - BEATS.eulerBuildStart) / (BEATS.eulerBuildEnd - BEATS.eulerBuildStart);
  return Math.max(1, Math.min(EULER_CELLS, Math.floor(s * s * (EULER_CELLS - 1)) + 1));
}

export interface EulerTerm {
  readonly n: number;
  readonly value: number;
  readonly isPrime: boolean;
  /** Smallest factor > 1 (the value itself if prime). */
  readonly smallestFactor: number;
  /** Spiral cell index in the spiral that starts at 41 (value - 40). */
  readonly cell: number;
  readonly x: number;
  readonly y: number;
  readonly time: number;
}

export interface DiagonalLine {
  /** "sum": cells with x + y = c; "diff": cells with x - y = c (maths axes). */
  readonly kind: "sum" | "diff";
  readonly c: number;
  readonly primes: number;
  readonly cells: number;
  /** Prime numbers on this line, ascending. */
  readonly members: Uint32Array;
}

export interface PrimeSpiralTrace {
  readonly isPrime: Uint8Array;
  /** primeCount[n] = pi(n), the number of primes <= n. */
  readonly primeCount: Uint32Array;
  readonly primes: Uint32Array;
  readonly xs: Int16Array;
  readonly ys: Int16Array;
  readonly euler: readonly EulerTerm[];
  readonly densestDiagonal: DiagonalLine;
  /** numbers placed at each video frame (0 ... TOTAL_FRAMES-1). */
  readonly countByFrame: Uint32Array;
}

function smallestFactor(v: number): number {
  if (v % 2 === 0) return 2;
  for (let f = 3; f * f <= v; f += 2) if (v % f === 0) return f;
  return v;
}

export function findDensestDiagonal(isPrime: Uint8Array, xs: Int16Array, ys: Int16Array, count: number): DiagonalLine {
  const offset = SPIRAL_SIDE; // x+y and x-y range within [-500, 500]
  const sumP = new Uint32Array(2 * offset + 1);
  const diffP = new Uint32Array(2 * offset + 1);
  const sumC = new Uint32Array(2 * offset + 1);
  const diffC = new Uint32Array(2 * offset + 1);
  for (let v = 1; v <= count; v++) {
    const s = xs[v] + ys[v] + offset;
    const d = xs[v] - ys[v] + offset;
    sumC[s]++;
    diffC[d]++;
    if (isPrime[v]) {
      sumP[s]++;
      diffP[d]++;
    }
  }
  let best: { kind: "sum" | "diff"; idx: number; primes: number } = { kind: "sum", idx: offset, primes: -1 };
  for (let i = 0; i < sumP.length; i++) {
    if (sumP[i] > best.primes) best = { kind: "sum", idx: i, primes: sumP[i] };
    if (diffP[i] > best.primes) best = { kind: "diff", idx: i, primes: diffP[i] };
  }
  const c = best.idx - offset;
  const members: number[] = [];
  for (let v = 2; v <= count; v++) {
    if (!isPrime[v]) continue;
    const key = best.kind === "sum" ? xs[v] + ys[v] : xs[v] - ys[v];
    if (key === c) members.push(v);
  }
  return {
    kind: best.kind,
    c,
    primes: best.primes,
    cells: best.kind === "sum" ? sumC[best.idx] : diffC[best.idx],
    members: Uint32Array.from(members),
  };
}

export function simulatePrimeSpiral(): PrimeSpiralTrace {
  const isPrime = sieve(N_MAX);
  const primeCount = new Uint32Array(N_MAX + 1);
  const primeList: number[] = [];
  let running = 0;
  for (let v = 0; v <= N_MAX; v++) {
    if (isPrime[v]) {
      running++;
      primeList.push(v);
    }
    primeCount[v] = running;
  }
  const { xs, ys } = ulamCoords(N_MAX);

  const euler: EulerTerm[] = [];
  for (let n = 0; n <= 40; n++) {
    const value = n * n + n + EULER_START;
    const cell = value - (EULER_START - 1);
    euler.push({
      n,
      value,
      isPrime: isPrime[value] === 1,
      smallestFactor: smallestFactor(value),
      cell,
      x: xs[cell],
      y: ys[cell],
      time: n < 40 ? BEATS.eulerFirst + n * BEATS.eulerStep : BEATS.eulerBreak,
    });
  }

  const countByFrame = new Uint32Array(TOTAL_FRAMES);
  for (let f = 0; f < TOTAL_FRAMES; f++) countByFrame[f] = countAt(f / PRIME_FPS);

  return {
    isPrime,
    primeCount,
    primes: Uint32Array.from(primeList),
    xs,
    ys,
    euler,
    densestDiagonal: findDensestDiagonal(isPrime, xs, ys, N_MAX),
    countByFrame,
  };
}

/** 251001 -> "251,001" (deterministic, no locale). */
export function formatInt(v: number): string {
  const s = Math.floor(v).toString();
  let out = "";
  for (let i = 0; i < s.length; i++) {
    if (i > 0 && (s.length - i) % 3 === 0) out += ",";
    out += s[i];
  }
  return out;
}
