import { ALGO_RACE_REEL } from "./algo-race-maze.ts";
import { MATH_SMASH_REEL } from "./math-growth-smash.ts";
import { TOKEN_BUCKET_REEL } from "./token-bucket-flow.ts";
import type { CodeReelModule, CodeReelSlug } from "./types.ts";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const CODE_REEL_COMPOSITIONS: readonly CodeReelModule<any>[] = [
  ALGO_RACE_REEL,
  MATH_SMASH_REEL,
  TOKEN_BUCKET_REEL,
];

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function getCodeReel(slug: CodeReelSlug): CodeReelModule<any> {
  const found = CODE_REEL_COMPOSITIONS.find((c) => c.spec.slug === slug);
  if (!found) throw new Error(`Unknown code reel: ${slug}`);
  return found;
}

export type { CodeLine, CodeReelAudioResult, CodeReelModule, CodeReelSlug, CodeReelSpec } from "./types.ts";
export { ALGO_RACE_REEL, ALGO_RACE_SPEC, simulateAlgoRace } from "./algo-race-maze.ts";
export { MATH_SMASH_REEL, MATH_SMASH_SPEC, simulateMathSmash } from "./math-growth-smash.ts";
export { TOKEN_BUCKET_REEL, TOKEN_BUCKET_SPEC, simulateTokenBucket } from "./token-bucket-flow.ts";
