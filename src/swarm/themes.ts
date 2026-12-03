import {
  cyclicRules,
  DEFAULT_SWARM_PHYSICS,
  simulateSwarm,
  SWARM_ARENA,
  SWARM_HOLD_FRAMES,
  type SwarmArcCriteria,
  type SwarmConfig,
  type SwarmTrace,
} from "./sim.ts";

/** Vector sprite drawn for a type (see `sprites.ts`). */
export type SwarmIcon =
  | "rock"
  | "paper"
  | "scissors"
  | "circle"
  | "triangle"
  | "square"
  | "star"
  | "hexagon"
  | "fire"
  | "water"
  | "leaf"
  | "king"
  | "queen"
  | "rook"
  | "bishop"
  | "knight"
  | "sword"
  | "axe"
  | "spear"
  | "sun"
  | "moon"
  | "planet"
  | "rocket"
  | "ufo"
  | "key"
  | "lock"
  | "chest"
  | "whale"
  | "octopus"
  | "turtle"
  | "shell"
  | "seahorse"
  | "battery"
  | "magnet"
  | "gear"
  | "bee"
  | "butterfly"
  | "flower"
  | "clover"
  | "bird"
  | "brush"
  | "eraser"
  | "pencil"
  | "apple"
  | "lemon"
  | "pear"
  | "berry"
  | "grape"
  | "hand-rock"
  | "hand-paper"
  | "hand-scissors"
  | "code-bracket"
  | "green-check"
  | "bug-beetle";

/** Conversion timbre played when this type wins a contact (see `audio.ts`). */
export type SwarmSound = "tok" | "fwip" | "snip" | "bloop" | "ting" | "blip" | "twinkle" | "knock";

export interface SwarmTypeSkin {
  /** Lower-case name used in rules text. */
  name: string;
  /** Upper-case caption word: `${caption} WINS`. */
  caption: string;
  color: string;
  icon: SwarmIcon;
  sound: SwarmSound;
}

export interface SwarmSkin {
  title: string;
  rules: string;
  types: readonly SwarmTypeSkin[];
}

export type SwarmSlug =
  | "swarm-rps-classic"
  | "swarm-five-rivals"
  | "swarm-elements"
  | "swarm-chess"
  | "swarm-weapons"
  | "swarm-cosmos"
  | "swarm-vault"
  | "swarm-ocean"
  | "swarm-circuits"
  | "swarm-meadow"
  | "swarm-studio"
  | "swarm-orchard";

export interface SwarmDefinition {
  slug: SwarmSlug;
  /** Remotion composition id. */
  id: string;
  label: string;
  /** Optional slim workspace title-bar label (`oyren / arena · ...`). */
  windowLabel?: string;
  /** Root of the tension bed in Hz. */
  rootHz: number;
  skin: SwarmSkin;
  config: SwarmConfig;
  /** What the chosen seed had to deliver (see `scripts/search-swarm-seed.ts`). */
  arc: SwarmArcCriteria;
}

const CLASSIC_SKIN: SwarmSkin = {
  title: "WHO WINS?",
  rules: "rock crushes scissors · scissors cut paper · paper covers rock",
  types: [
    { name: "rock", caption: "ROCK", color: "#64b5e5", icon: "rock", sound: "tok" },
    { name: "paper", caption: "PAPER", color: "#eef6fc", icon: "paper", sound: "fwip" },
    { name: "scissors", caption: "SCISSORS", color: "#c8ff00", icon: "scissors", sound: "snip" },
  ],
};

const FIVE_RIVALS_SKIN: SwarmSkin = {
  title: "WHO WINS?",
  rules: "every shape beats two rivals and loses to two others",
  types: [
    { name: "circle", caption: "CIRCLE", color: "#c8ff00", icon: "circle", sound: "bloop" },
    { name: "triangle", caption: "TRIANGLE", color: "#4db8ff", icon: "triangle", sound: "ting" },
    { name: "square", caption: "SQUARE", color: "#eef6fc", icon: "square", sound: "blip" },
    { name: "star", caption: "STAR", color: "#a86eff", icon: "star", sound: "twinkle" },
    { name: "hexagon", caption: "HEXAGON", color: "#ff7a59", icon: "hexagon", sound: "knock" },
  ],
};

const ELEMENTS_SKIN: SwarmSkin = {
  title: "WHO WINS?",
  rules: "fire burns leaf · leaf drinks water · water douses fire",
  types: [
    { name: "fire", caption: "FIRE", color: "#ff6b35", icon: "fire", sound: "twinkle" },
    { name: "water", caption: "WATER", color: "#38bdf8", icon: "water", sound: "bloop" },
    { name: "leaf", caption: "LEAF", color: "#c8ff00", icon: "leaf", sound: "fwip" },
  ],
};

const CHESS_SKIN: SwarmSkin = {
  title: "WHO WINS?",
  rules: "every piece takes two rivals and falls to two others",
  types: [
    { name: "king", caption: "KING", color: "#c8ff00", icon: "king", sound: "tok" },
    { name: "queen", caption: "QUEEN", color: "#ff7a59", icon: "queen", sound: "twinkle" },
    { name: "rook", caption: "ROOK", color: "#4db8ff", icon: "rook", sound: "knock" },
    { name: "bishop", caption: "BISHOP", color: "#a86eff", icon: "bishop", sound: "ting" },
    { name: "knight", caption: "KNIGHT", color: "#eef6fc", icon: "knight", sound: "bloop" },
  ],
};

const WEAPONS_SKIN: SwarmSkin = {
  title: "WHO WINS?",
  rules: "sword beats axe · axe breaks spear · spear beats sword",
  types: [
    { name: "sword", caption: "SWORD", color: "#c8ff00", icon: "sword", sound: "snip" },
    { name: "axe", caption: "AXE", color: "#ff6b35", icon: "axe", sound: "knock" },
    { name: "spear", caption: "SPEAR", color: "#38bdf8", icon: "spear", sound: "ting" },
  ],
};

const COSMOS_SKIN: SwarmSkin = {
  title: "WHO WINS?",
  rules: "every rival takes two others and falls to two",
  types: [
    { name: "sun", caption: "SUN", color: "#fbbf24", icon: "sun", sound: "twinkle" },
    { name: "moon", caption: "MOON", color: "#eef6fc", icon: "moon", sound: "ting" },
    { name: "planet", caption: "PLANET", color: "#a86eff", icon: "planet", sound: "bloop" },
    { name: "rocket", caption: "ROCKET", color: "#ff7a59", icon: "rocket", sound: "tok" },
    { name: "ufo", caption: "UFO", color: "#c8ff00", icon: "ufo", sound: "blip" },
  ],
};

const VAULT_SKIN: SwarmSkin = {
  title: "WHO WINS?",
  rules: "key opens lock · lock seals chest · chest hides key",
  types: [
    { name: "key", caption: "KEY", color: "#c8ff00", icon: "key", sound: "ting" },
    { name: "lock", caption: "LOCK", color: "#38bdf8", icon: "lock", sound: "tok" },
    { name: "chest", caption: "CHEST", color: "#fbbf24", icon: "chest", sound: "knock" },
  ],
};

const OCEAN_SKIN: SwarmSkin = {
  title: "WHO WINS?",
  rules: "every sea rival takes two others and falls to two",
  types: [
    { name: "whale", caption: "WHALE", color: "#38bdf8", icon: "whale", sound: "bloop" },
    { name: "octopus", caption: "OCTOPUS", color: "#a86eff", icon: "octopus", sound: "fwip" },
    { name: "turtle", caption: "TURTLE", color: "#c8ff00", icon: "turtle", sound: "tok" },
    { name: "shell", caption: "SHELL", color: "#ff7a59", icon: "shell", sound: "twinkle" },
    { name: "seahorse", caption: "SEAHORSE", color: "#fbbf24", icon: "seahorse", sound: "ting" },
  ],
};

const CIRCUITS_SKIN: SwarmSkin = {
  title: "WHO WINS?",
  rules: "battery powers magnet · magnet turns gear · gear charges battery",
  types: [
    { name: "battery", caption: "BATTERY", color: "#c8ff00", icon: "battery", sound: "blip" },
    { name: "magnet", caption: "MAGNET", color: "#ff6b5b", icon: "magnet", sound: "knock" },
    { name: "gear", caption: "GEAR", color: "#38bdf8", icon: "gear", sound: "ting" },
  ],
};

const MEADOW_SKIN: SwarmSkin = {
  title: "WHO WINS?",
  rules: "every meadow rival tags two others and yields to two",
  types: [
    { name: "bee", caption: "BEE", color: "#fbbf24", icon: "bee", sound: "twinkle" },
    { name: "butterfly", caption: "BUTTERFLY", color: "#a86eff", icon: "butterfly", sound: "fwip" },
    { name: "flower", caption: "FLOWER", color: "#fb7185", icon: "flower", sound: "bloop" },
    { name: "clover", caption: "CLOVER", color: "#c8ff00", icon: "clover", sound: "tok" },
    { name: "bird", caption: "BIRD", color: "#38bdf8", icon: "bird", sound: "ting" },
  ],
};

const STUDIO_SKIN: SwarmSkin = {
  title: "WHO WINS?",
  rules: "brush paints eraser · eraser rubs pencil · pencil marks brush",
  types: [
    { name: "brush", caption: "BRUSH", color: "#38bdf8", icon: "brush", sound: "fwip" },
    { name: "eraser", caption: "ERASER", color: "#c8ff00", icon: "eraser", sound: "blip" },
    { name: "pencil", caption: "PENCIL", color: "#fbbf24", icon: "pencil", sound: "tok" },
  ],
};

const ORCHARD_SKIN: SwarmSkin = {
  title: "WHO WINS?",
  rules: "every orchard rival tags two others and yields to two",
  types: [
    { name: "apple", caption: "APPLE", color: "#fb7185", icon: "apple", sound: "tok" },
    { name: "lemon", caption: "LEMON", color: "#fbbf24", icon: "lemon", sound: "ting" },
    { name: "pear", caption: "PEAR", color: "#c8ff00", icon: "pear", sound: "bloop" },
    { name: "berry", caption: "BERRY", color: "#38bdf8", icon: "berry", sound: "twinkle" },
    { name: "grape", caption: "GRAPE", color: "#a86eff", icon: "grape", sound: "fwip" },
  ],
};

/** rock(0) beats scissors(2), paper(1) beats rock(0), scissors(2) beat paper(1). */
const CLASSIC_RULES = [
  [0, 0, 1],
  [1, 0, 0],
  [0, 1, 0],
];

/** sword(0) beats axe(1), axe(1) breaks spear(2), spear(2) beats sword(0). */
const WEAPONS_RULES = [
  [0, 1, 0],
  [0, 0, 1],
  [1, 0, 0],
];

export const SWARM_DEFINITIONS: readonly SwarmDefinition[] = [
  {
    slug: "swarm-rps-classic",
    id: "SwarmRpsClassic",
    label: "Rock Paper Scissors",
    rootHz: 110,
    skin: CLASSIC_SKIN,
    config: {
      id: "swarm-rps-classic",
      // Picked with scripts/search-swarm-seed.ts (36 of 1000 seeds qualify): 7 lead changes, scissors drops to 2/180 at 20.9 s and wins at 33.0 s.
      seed: 76,
      count: 180,
      types: 3,
      rules: CLASSIC_RULES,
      radius: 25.5,
      arena: SWARM_ARENA,
      physics: { ...DEFAULT_SWARM_PHYSICS, speed: 64, chaseBoost: 0.16 },
      maxPlayFrames: 52 * 60,
      holdFrames: SWARM_HOLD_FRAMES,
    },
    arc: {
      minWinSeconds: 32,
      maxWinSeconds: 38,
      targetWinSeconds: 35,
      minLeadChanges: 4,
      maxLeadChanges: 10,
      maxComebackShare: 0.15,
    },
  },
  {
    slug: "swarm-five-rivals",
    id: "SwarmFiveRivals",
    label: "Five Rivals",
    rootHz: 146.83,
    skin: FIVE_RIVALS_SKIN,
    config: {
      id: "swarm-five-rivals",
      // Picked with scripts/search-swarm-seed.ts (92 of 1000 seeds qualify): 10 lead changes, hexagon drops to 1/160 at 21.7 s and wins at 34.2 s.
      seed: 479,
      count: 160,
      types: 5,
      rules: cyclicRules(5, 2),
      radius: 24.0,
      arena: SWARM_ARENA,
      physics: { ...DEFAULT_SWARM_PHYSICS, speed: 74, chaseBoost: 0.18, sight: 145 },
      maxPlayFrames: 52 * 60,
      holdFrames: SWARM_HOLD_FRAMES,
    },
    arc: {
      minWinSeconds: 32,
      maxWinSeconds: 38,
      targetWinSeconds: 35,
      minLeadChanges: 4,
      maxLeadChanges: 16,
      maxComebackShare: 0.1,
    },
  },
  {
    slug: "swarm-elements",
    id: "SwarmElements",
    label: "Fire Water Leaf",
    windowLabel: "oyren / arena · elements",
    rootHz: 130.81,
    skin: ELEMENTS_SKIN,
    config: {
      id: "swarm-elements",
      // Picked with scripts/search-swarm-seed.ts over 1001..2200 (47 of 1200 qualify): 8 lead changes, fire drops to 1/180 at 25.0 s and wins at 34.7 s.
      seed: 1881,
      count: 180,
      types: 3,
      rules: CLASSIC_RULES,
      radius: 25.5,
      arena: SWARM_ARENA,
      physics: { ...DEFAULT_SWARM_PHYSICS, speed: 66, chaseBoost: 0.17 },
      maxPlayFrames: 52 * 60,
      holdFrames: SWARM_HOLD_FRAMES,
    },
    arc: {
      minWinSeconds: 32,
      maxWinSeconds: 38,
      targetWinSeconds: 35,
      minLeadChanges: 4,
      maxLeadChanges: 12,
      maxComebackShare: 0.15,
    },
  },
  {
    slug: "swarm-chess",
    id: "SwarmChess",
    label: "Chess Rivals",
    windowLabel: "oyren / arena · chess",
    rootHz: 123.47,
    skin: CHESS_SKIN,
    config: {
      id: "swarm-chess",
      // Picked with scripts/search-swarm-seed.ts over 1001..1500: 7 lead changes, king drops to 1/160 at 16.0 s, first contact at 1.48 s, and wins at 36.4 s.
      seed: 1206,
      count: 160,
      types: 5,
      rules: cyclicRules(5, 2),
      radius: 24.0,
      arena: SWARM_ARENA,
      physics: { ...DEFAULT_SWARM_PHYSICS, speed: 75, chaseBoost: 0.18, sight: 146 },
      maxPlayFrames: 52 * 60,
      holdFrames: SWARM_HOLD_FRAMES,
    },
    arc: {
      minWinSeconds: 32,
      maxWinSeconds: 38,
      targetWinSeconds: 35,
      minLeadChanges: 4,
      maxLeadChanges: 16,
      maxComebackShare: 0.1,
    },
  },
  {
    slug: "swarm-weapons",
    id: "SwarmWeapons",
    label: "Sword Axe Spear",
    windowLabel: "oyren / arena · weapons",
    rootHz: 116.54,
    skin: WEAPONS_SKIN,
    config: {
      id: "swarm-weapons",
      // Picked over 2001..2900 (57 seeds qualify): 8 lead changes, spear drops to 1/180 (0.6%) at 23.8 s, first contact at 0.13 s, wins at 35.8 s.
      seed: 2550,
      count: 180,
      types: 3,
      rules: WEAPONS_RULES,
      radius: 25.5,
      arena: SWARM_ARENA,
      physics: { ...DEFAULT_SWARM_PHYSICS, speed: 67, chaseBoost: 0.17 },
      maxPlayFrames: 52 * 60,
      holdFrames: SWARM_HOLD_FRAMES,
    },
    arc: {
      minWinSeconds: 32,
      maxWinSeconds: 38,
      targetWinSeconds: 35,
      minLeadChanges: 4,
      maxLeadChanges: 12,
      maxComebackShare: 0.15,
    },
  },
  {
    slug: "swarm-cosmos",
    id: "SwarmCosmos",
    label: "Cosmos Rivals",
    windowLabel: "oyren / arena · cosmos",
    rootHz: 138.59,
    skin: COSMOS_SKIN,
    config: {
      id: "swarm-cosmos",
      // Picked over 2001..2900 (33 seeds qualify): 10 lead changes, moon drops to 1/160 (0.6%) at 21.5 s, first contact at 1.47 s, wins at 35.5 s.
      seed: 2461,
      count: 160,
      types: 5,
      rules: cyclicRules(5, 2),
      radius: 24.0,
      arena: SWARM_ARENA,
      physics: { ...DEFAULT_SWARM_PHYSICS, speed: 76, chaseBoost: 0.18, sight: 147 },
      maxPlayFrames: 52 * 60,
      holdFrames: SWARM_HOLD_FRAMES,
    },
    arc: {
      minWinSeconds: 32,
      maxWinSeconds: 38,
      targetWinSeconds: 35,
      minLeadChanges: 4,
      maxLeadChanges: 16,
      maxComebackShare: 0.1,
    },
  },
  {
    slug: "swarm-vault",
    id: "SwarmVault",
    label: "Key Lock Chest",
    windowLabel: "oyren / arena · vault",
    rootHz: 127.09,
    skin: VAULT_SKIN,
    config: {
      id: "swarm-vault",
      // Picked over 3001..3900 (50 seeds qualify): 12 lead changes, chest drops to 1/180 (0.6%) at 17.6 s, first contact at 0.10 s, wins at 34.4 s.
      seed: 3137,
      count: 180,
      types: 3,
      rules: WEAPONS_RULES, // 0(key) beats 1(lock), 1(lock) beats 2(chest), 2(chest) beats 0(key)
      radius: 25.5,
      arena: SWARM_ARENA,
      physics: { ...DEFAULT_SWARM_PHYSICS, speed: 68, chaseBoost: 0.17 },
      maxPlayFrames: 52 * 60,
      holdFrames: SWARM_HOLD_FRAMES,
    },
    arc: {
      minWinSeconds: 32,
      maxWinSeconds: 38,
      targetWinSeconds: 35,
      minLeadChanges: 4,
      maxLeadChanges: 12,
      maxComebackShare: 0.15,
    },
  },
  {
    slug: "swarm-ocean",
    id: "SwarmOcean",
    label: "Ocean Rivals",
    windowLabel: "oyren / arena · ocean",
    rootHz: 110.0,
    skin: OCEAN_SKIN,
    config: {
      id: "swarm-ocean",
      // Picked over 3001..3900 (35 seeds qualify): 10 lead changes, octopus drops to 1/160 (0.6%) at 26.7 s, first contact at 1.48 s, wins at 34.4 s.
      seed: 3637,
      count: 160,
      types: 5,
      rules: cyclicRules(5, 2),
      radius: 24.0,
      arena: SWARM_ARENA,
      physics: { ...DEFAULT_SWARM_PHYSICS, speed: 77, chaseBoost: 0.18, sight: 148 },
      maxPlayFrames: 52 * 60,
      holdFrames: SWARM_HOLD_FRAMES,
    },
    arc: {
      minWinSeconds: 32,
      maxWinSeconds: 38,
      targetWinSeconds: 35,
      minLeadChanges: 4,
      maxLeadChanges: 16,
      maxComebackShare: 0.1,
    },
  },
  {
    slug: "swarm-circuits",
    id: "SwarmCircuits",
    label: "Battery Magnet Gear",
    windowLabel: "oyren / arena · circuits",
    rootHz: 118.0,
    skin: CIRCUITS_SKIN,
    config: {
      id: "swarm-circuits",
      // Picked over 4001..4900 (51 seeds qualify): 11 lead changes, magnet drops to 1/180 (0.6%) at 25.2 s, wins at 36.0 s.
      seed: 4769,
      count: 180,
      types: 3,
      rules: WEAPONS_RULES, // 0(battery) beats 1(magnet), 1(magnet) beats 2(gear), 2(gear) beats 0(battery)
      radius: 25.5,
      arena: SWARM_ARENA,
      physics: { ...DEFAULT_SWARM_PHYSICS, speed: 69, chaseBoost: 0.17 },
      maxPlayFrames: 52 * 60,
      holdFrames: SWARM_HOLD_FRAMES,
    },
    arc: {
      minWinSeconds: 32,
      maxWinSeconds: 38,
      targetWinSeconds: 35,
      minLeadChanges: 4,
      maxLeadChanges: 12,
      maxComebackShare: 0.15,
    },
  },
  {
    slug: "swarm-meadow",
    id: "SwarmMeadow",
    label: "Meadow Rivals",
    windowLabel: "oyren / arena · meadow",
    rootHz: 130.81,
    skin: MEADOW_SKIN,
    config: {
      id: "swarm-meadow",
      // Picked over 4001..4900 (96 seeds qualify): 9 lead changes, bird drops to 1/160 (0.6%) at 25.1 s, wins at 34.6 s.
      seed: 4334,
      count: 160,
      types: 5,
      rules: cyclicRules(5, 2),
      radius: 24.0,
      arena: SWARM_ARENA,
      physics: { ...DEFAULT_SWARM_PHYSICS, speed: 78, chaseBoost: 0.18, sight: 149 },
      maxPlayFrames: 52 * 60,
      holdFrames: SWARM_HOLD_FRAMES,
    },
    arc: {
      minWinSeconds: 32,
      maxWinSeconds: 38,
      targetWinSeconds: 35,
      minLeadChanges: 4,
      maxLeadChanges: 16,
      maxComebackShare: 0.1,
    },
  },
  {
    slug: "swarm-studio",
    id: "SwarmStudio",
    label: "Brush Eraser Pencil",
    windowLabel: "oyren / arena · studio",
    rootHz: 146.83,
    skin: STUDIO_SKIN,
    config: {
      id: "swarm-studio",
      // Picked via scripts/search-swarm-seed.ts over 5001..5900 (45 seeds qualify): 10 lead changes, eraser drops to 1/180 (0.6%) at 26.1 s and sweeps at 35.7 s.
      seed: 5587,
      count: 180,
      types: 3,
      rules: WEAPONS_RULES, // 0(brush) beats 1(eraser), 1(eraser) beats 2(pencil), 2(pencil) beats 0(brush)
      radius: 25.5,
      arena: SWARM_ARENA,
      physics: { ...DEFAULT_SWARM_PHYSICS, speed: 69, chaseBoost: 0.17 },
      maxPlayFrames: 52 * 60,
      holdFrames: SWARM_HOLD_FRAMES,
    },
    arc: {
      minWinSeconds: 32,
      maxWinSeconds: 38,
      targetWinSeconds: 35,
      minLeadChanges: 4,
      maxLeadChanges: 12,
      maxComebackShare: 0.15,
    },
  },
  {
    slug: "swarm-orchard",
    id: "SwarmOrchard",
    label: "Orchard Rivals",
    windowLabel: "oyren / arena · orchard",
    rootHz: 138.59,
    skin: ORCHARD_SKIN,
    config: {
      id: "swarm-orchard",
      // Picked via scripts/search-swarm-seed.ts over 6001..6160 (16 seeds qualify): 7 lead changes, grape drops to 3/160 (1.9%) at 26.2 s and sweeps at 37.9 s.
      seed: 6139,
      count: 160,
      types: 5,
      rules: cyclicRules(5, 2),
      radius: 24.0,
      arena: SWARM_ARENA,
      physics: { ...DEFAULT_SWARM_PHYSICS, speed: 78, chaseBoost: 0.18, sight: 149 },
      maxPlayFrames: 52 * 60,
      holdFrames: SWARM_HOLD_FRAMES,
    },
    arc: {
      minWinSeconds: 32,
      maxWinSeconds: 38,
      targetWinSeconds: 35,
      minLeadChanges: 4,
      maxLeadChanges: 16,
      maxComebackShare: 0.1,
    },
  },
];

export function getSwarmDefinition(slug: SwarmSlug): SwarmDefinition {
  const found = SWARM_DEFINITIONS.find((definition) => definition.slug === slug);
  if (!found) throw new Error(`Unknown swarm composition: ${slug}`);
  return found;
}

/** Whole-run trace for a composition (module-level cache lives in `simulateSwarm`). */
export function simulateSwarmDefinition(slug: SwarmSlug): SwarmTrace {
  return simulateSwarm(getSwarmDefinition(slug).config);
}

export function getSwarmTiming(slug: SwarmSlug): { totalFrames: number; winFrame: number; holdFrames: number } {
  const trace = simulateSwarmDefinition(slug);
  return { totalFrames: trace.totalFrames, winFrame: trace.winFrame, holdFrames: trace.config.holdFrames };
}
