/**
 * Canonical seeded PRNG (mulberry32) shared across all deterministic simulations and audio synths.
 * Produces floats in [0, 1) using exact 32-bit bitwise operations so Node and Chromium agree bit-for-bit.
 */
export function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Alias kept for set-piece callers that expect `createMulberry32`. */
export const createMulberry32 = mulberry32;
