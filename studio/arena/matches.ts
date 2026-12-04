import {
  simulateStringMatch,
  type StringArenaTrace,
  type StringMatchDefinition,
} from "../../src/string-arena/sim.ts";

export type ArenaEdition = "coding" | "flags" | "languages";
export const ARENA_RADIUS = 0.43;

export const ARENA_ROSTERS = {
  coding: {
    id: "CodingWireCup",
    slug: "coding-wire-cup",
    roundNumber: 1,
    category: "Coding agents",
    seed: 35,
    names: ["Claude Code", "Codex", "Qwen Code"],
    logos: ["claude", "codex", "qwen"],
    monograms: ["CC", "CX", "QW"],
    colors: ["#ff936c", "#6fe5ef", "#b89aff"],
  },
  flags: {
    id: "FlagWireCup",
    slug: "flag-wire-cup",
    roundNumber: 2,
    category: "Flags",
    seed: 16,
    names: ["Japan", "Brazil", "France"],
    logos: ["jp", "br", "fr"],
    monograms: ["JP", "BR", "FR"],
    colors: ["#ff767d", "#ffdc62", "#78baff"],
  },
  languages: {
    id: "LanguageWireCup",
    slug: "language-wire-cup",
    roundNumber: 3,
    category: "Programming languages",
    seed: 6,
    names: ["Rust", "Python", "TypeScript"],
    logos: ["rust", "python", "typescript"],
    monograms: ["RS", "PY", "TS"],
    colors: ["#ff9b77", "#fbd36b", "#73beff"],
  },
} as const satisfies Record<ArenaEdition, StringMatchDefinition>;

export type ArenaMatch = StringArenaTrace<StringMatchDefinition>;
const matches = new Map<string, ArenaMatch>();

export function getArenaMatch(
  edition: ArenaEdition,
  seed = Number(ARENA_ROSTERS[edition].seed),
): ArenaMatch {
  const key = edition + "/" + seed;
  let match = matches.get(key);
  if (!match) {
    match = simulateStringMatch(
      { ...ARENA_ROSTERS[edition], seed },
      { ballRadius: 35, initialStrings: 14 },
    );
    matches.set(key, match);
  }
  return match;
}
