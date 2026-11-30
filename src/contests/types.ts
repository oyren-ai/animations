import type { SwarmSound } from "../swarm/themes.ts";

export type ContestSeries = "languages" | "agents" | "countries";

export type ContestSlug =
  | "contest-languages-1"
  | "contest-agents-1"
  | "contest-countries-1";

export type ContestShape =
  | "circle"
  | "hexagon"
  | "diamond"
  | "square"
  | "pill"
  | "framed-square"
  | "flag";

export type FlagId =
  | "japan"
  | "canada"
  | "brazil"
  | "sweden"
  | "ireland"
  | "botswana"
  | "jamaica"
  | "thailand";

export interface TeamTraitConfig {
  /** Number of sprites this team starts with at frame 0. */
  readonly startCount: number;
  /** Multiplier on base movement speed. */
  readonly speedScale: number;
  /** Hits needed to convert a fresh sprite (1 = normal, 2 = shield absorbs first loss). */
  readonly maxShield: number;
  /** Offensive clash offset for heavy-shielded defensive teams so 2-hit armor stays balanced. */
  readonly shieldOffensePenalty: number;
  /** When true, a full-size sprite splits into two nimble mini-workers on a clash win. */
  readonly splitsOnWin: boolean;
  /** Speed multiplier for mini-workers (used when `splitsOnWin` is true). */
  readonly miniSpeedScale: number;
  /** Radius multiplier for mini-workers (used when `splitsOnWin` is true). */
  readonly miniRadiusScale: number;
  /** Clash score penalty for mini-workers so splitting stays balanced. */
  readonly miniClashPenalty: number;
  /** Multiplier on collision contact reach when attacking. */
  readonly reachScale: number;
  /** Frames before a winning sprite can trigger its next clash (0 enables fast chain-spread). */
  readonly winCooldownFrames: number;
  /** Multiplier on nearby-teammate pack support bonus during clashes. */
  readonly packBonusScale: number;
  /** Gentle cohesion steering toward nearby allies (0 for normal teams). */
  readonly flockWeight: number;
  /** Multiplier on closing-velocity charge momentum bonus during clashes. */
  readonly momentumScale: number;
}

export const NEUTRAL_TRAIT: TeamTraitConfig = {
  startCount: 26,
  speedScale: 1,
  maxShield: 1,
  shieldOffensePenalty: 0,
  splitsOnWin: false,
  miniSpeedScale: 1,
  miniRadiusScale: 1,
  miniClashPenalty: 0,
  reachScale: 1,
  winCooldownFrames: 18,
  packBonusScale: 1,
  flockWeight: 0,
  momentumScale: 1,
};

export interface ContestTeam {
  readonly id: string;
  /** Plain-text name displayed in the roster and winner card. */
  readonly name: string;
  /** Short plain-text code drawn inside geometric tokens or wide share-bar segments. */
  readonly shortTag: string;
  /** Plain team colour used on sprites, rings, live share bar, and counters. */
  readonly color: string;
  /** Simple geometric shape (or `"flag"` for Countries). Zero brand logos. */
  readonly shape: ContestShape;
  /** Official geometric flag id (Countries series only). */
  readonly flag?: FlagId;
  /** Optional 2–3 word trait caption shown on screen (Programming Languages series). */
  readonly traitLabel?: string;
  /** Percussive timbre played when this team wins a contact. */
  readonly sound: SwarmSound;
  /** Physical simulation rules for this team. */
  readonly trait: TeamTraitConfig;
}

export interface ContestArcCriteria {
  readonly minWinSeconds: number;
  readonly maxWinSeconds: number;
  readonly targetWinSeconds: number;
  readonly minLeadChanges: number;
  readonly maxLeadChanges: number;
  readonly maxComebackShare: number;
}

export interface ContestDefinition {
  readonly slug: ContestSlug;
  /** Remotion composition id. */
  readonly id: string;
  readonly series: ContestSeries;
  readonly label: string;
  /** Hook headline visible at frame 0 (e.g. `WHICH LANGUAGE WINS?`). */
  readonly hookTitle: string;
  /** Explicit chance disclaimer shown on every frame (`>= 30 px`). */
  readonly disclaimer: string;
  /** True when every team shares identical numbers and rules. */
  readonly equalRules: boolean;
  /** Fixed deterministic seed written directly in code. */
  readonly seed: number;
  /** Root frequency (Hz) for the rising tension bed and victory chime. */
  readonly rootHz: number;
  readonly arena: { readonly width: number; readonly height: number };
  readonly baseRadius: number;
  readonly baseSpeed: number;
  readonly maxSlots: number;
  readonly maxPlayFrames: number;
  readonly holdFrames: number;
  readonly teams: readonly ContestTeam[];
  readonly arc: ContestArcCriteria;
}

export type ContestEventKind = "convert" | "shield-crack" | "split" | "pop-out";

export interface ContestEvent {
  readonly frame: number;
  readonly kind: ContestEventKind;
  readonly sprite: number;
  readonly by: number;
  readonly x: number;
  readonly y: number;
  readonly winner: number;
  readonly loser: number;
}

export interface ContestElimination {
  readonly frame: number;
  readonly team: number;
  /** Number of teams still alive immediately after this knockout. */
  readonly remainingAlive: number;
  /** Final finishing placement (e.g. 8th, 7th, ..., 2nd). */
  readonly rank: number;
}

export interface ContestTrace {
  readonly definition: ContestDefinition;
  readonly seed: number;
  readonly maxSlots: number;
  readonly teamCount: number;
  readonly winFrame: number;
  readonly totalFrames: number;
  readonly winner: number;
  readonly finished: boolean;
  /** Frame-major snapshots: `frame * maxSlots + slot`. Empty when `record: false`. */
  readonly x: Float32Array;
  readonly y: Float32Array;
  readonly angle: Float32Array;
  /** Team index `0..K-1`, or `255` when the slot is inactive. */
  readonly team: Uint8Array;
  /** Bitfield per slot: bit 0 = mini worker, bit 1 = active 2-hit shield intact. */
  readonly flags: Uint8Array;
  /** `frame * teamCount + team`: live sprite count per team on each frame. */
  readonly counts: Uint16Array;
  readonly events: readonly ContestEvent[];
  /** `eventStart[f]` is index of first event with `frame >= f`; length `totalFrames + 1`. */
  readonly eventStart: Uint32Array;
  readonly eliminations: readonly ContestElimination[];
}
