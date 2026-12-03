import { CONTEST_ARENA, CONTEST_HOLD_FRAMES, simulateContest } from "./sim.ts";
import { NEUTRAL_TRAIT, type ContestDefinition, type ContestSlug, type ContestTrace } from "./types.ts";

/**
 * Batch 1 definitions for the three real-world WHO WINS contest series:
 * 1. Programming Languages (6 teams, plain text + colour + simple shape, ONE visible balanced trait each)
 * 2. Coding Agents (6 teams, plain text only, IDENTICAL rules & numbers, seed decides)
 * 3. Countries (8 teams, official geometric flags, neutral sport arena, zero conflict/dispute pairs)
 *
 * Zero brand logos or brand artwork anywhere. Fixed deterministic seeds written right here so every
 * run reproduces bit-for-bit from code.
 */

export const CONTEST_DEFINITIONS: readonly ContestDefinition[] = [
  {
    slug: "contest-languages-1",
    id: "ContestLanguages1",
    series: "languages",
    label: "Programming Languages #1",
    hookTitle: "WHICH LANGUAGE WINS?",
    disclaimer: "a random simulation, not a benchmark",
    equalRules: false,
    // Tuned via scripts/tune-contests.ts (200-seed Monte Carlo: Py 20.7%, Go 19.7%, C++ 18.7%, TS 17.2%, Rs 13.6%, JS 10.1%).
    // Seed 81144: 6 lead changes, C++ dips to 9.9% at 6.7 s, beats Go in an 11.7 s final at 30.1 s (36.1 s incl. end card).
    seed: 81144,
    rootHz: 123.47,
    arena: CONTEST_ARENA,
    baseRadius: 22.0,
    baseSpeed: 60,
    maxSlots: 240,
    maxPlayFrames: 48 * 60,
    holdFrames: CONTEST_HOLD_FRAMES,
    teams: [
      {
        id: "python",
        name: "Python",
        shortTag: "Py",
        color: "#f59e0b",
        shape: "circle",
        traitLabel: "many, slower",
        sound: "tok",
        trait: {
          ...NEUTRAL_TRAIT,
          startCount: 40,
          speedScale: 0.8,
          momentumScale: 1.72,
        },
      },
      {
        id: "rust",
        name: "Rust",
        shortTag: "Rs",
        color: "#ff5c77",
        shape: "hexagon",
        traitLabel: "2-hit shield",
        sound: "ting",
        trait: {
          ...NEUTRAL_TRAIT,
          startCount: 19,
          speedScale: 0.95,
          maxShield: 2,
          shieldOffensePenalty: 0.4,
        },
      },
      {
        id: "cpp",
        name: "C++",
        shortTag: "C++",
        color: "#eef6fc",
        shape: "diamond",
        traitLabel: "few, fastest",
        sound: "snip",
        trait: {
          ...NEUTRAL_TRAIT,
          startCount: 17,
          speedScale: 1.32,
          momentumScale: 1.24,
        },
      },
      {
        id: "go",
        name: "Go",
        shortTag: "Go",
        color: "#22d3ee",
        shape: "square",
        traitLabel: "splits in two",
        sound: "blip",
        trait: {
          ...NEUTRAL_TRAIT,
          startCount: 21,
          speedScale: 1.0,
          splitsOnWin: true,
          miniSpeedScale: 1.16,
          miniRadiusScale: 0.74,
          miniClashPenalty: 0.23,
        },
      },
      {
        id: "javascript",
        name: "JavaScript",
        shortTag: "JS",
        color: "#c8ff00",
        shape: "pill",
        traitLabel: "fast spreader",
        sound: "fwip",
        trait: {
          ...NEUTRAL_TRAIT,
          startCount: 29,
          speedScale: 1.07,
          reachScale: 1.1,
          winCooldownFrames: 1,
          momentumScale: 1.42,
        },
      },
      {
        id: "typescript",
        name: "TypeScript",
        shortTag: "TS",
        color: "#a78bfa",
        shape: "framed-square",
        traitLabel: "pack bonus",
        sound: "knock",
        trait: {
          ...NEUTRAL_TRAIT,
          startCount: 24,
          speedScale: 0.98,
          packBonusScale: 1.48,
          flockWeight: 0.38,
        },
      },
    ],
    arc: {
      minWinSeconds: 30,
      maxWinSeconds: 37,
      targetWinSeconds: 33.5,
      minLeadChanges: 4,
      maxLeadChanges: 18,
      maxComebackShare: 0.2,
    },
  },
  {
    slug: "contest-agents-1",
    id: "ContestAgents1",
    series: "agents",
    label: "Coding Agents #1",
    hookTitle: "WHICH AGENT WINS?",
    disclaimer: "a random simulation, not a benchmark",
    equalRules: true,
    // Tuned via scripts/tune-contests.ts (200-seed Monte Carlo, identical rules: CR 21.3%, OC 18.8%, CC 17.3%, CX 16.2%, GM 16.2%, CP 10.2%).
    // Seed 83107: 13 lead changes, opencode dips to 13.5% at 17.1 s, beats Claude Code in an 8.4 s final at 36.6 s (42.6 s incl. end card).
    seed: 83107,
    rootHz: 130.81,
    arena: CONTEST_ARENA,
    baseRadius: 22.0,
    baseSpeed: 60,
    maxSlots: 180,
    maxPlayFrames: 48 * 60,
    holdFrames: CONTEST_HOLD_FRAMES,
    teams: [
      {
        id: "claude-code",
        name: "Claude Code",
        shortTag: "CC",
        color: "#ff7a59",
        shape: "circle",
        sound: "tok",
        trait: { ...NEUTRAL_TRAIT, startCount: 26 },
      },
      {
        id: "codex",
        name: "Codex",
        shortTag: "CX",
        color: "#c8ff00",
        shape: "circle",
        sound: "blip",
        trait: { ...NEUTRAL_TRAIT, startCount: 26 },
      },
      {
        id: "cursor",
        name: "Cursor",
        shortTag: "CR",
        color: "#eef6fc",
        shape: "circle",
        sound: "ting",
        trait: { ...NEUTRAL_TRAIT, startCount: 26 },
      },
      {
        id: "gemini-cli",
        name: "Gemini CLI",
        shortTag: "GM",
        color: "#38bdf8",
        shape: "circle",
        sound: "bloop",
        trait: { ...NEUTRAL_TRAIT, startCount: 26 },
      },
      {
        id: "opencode",
        name: "opencode",
        shortTag: "OC",
        color: "#fbbf24",
        shape: "circle",
        sound: "twinkle",
        trait: { ...NEUTRAL_TRAIT, startCount: 26 },
      },
      {
        id: "github-copilot",
        name: "GitHub Copilot",
        shortTag: "CP",
        color: "#b67cff",
        shape: "circle",
        sound: "knock",
        trait: { ...NEUTRAL_TRAIT, startCount: 26 },
      },
    ],
    arc: {
      minWinSeconds: 30,
      maxWinSeconds: 37,
      targetWinSeconds: 33.5,
      minLeadChanges: 4,
      maxLeadChanges: 18,
      maxComebackShare: 0.16,
    },
  },
  {
    slug: "contest-countries-1",
    id: "ContestCountries1",
    series: "countries",
    label: "Countries #1",
    hookTitle: "WHICH COUNTRY WINS?",
    disclaimer: "a random simulation, just for fun",
    equalRules: true,
    // Tuned via scripts/tune-contests.ts (200-seed Monte Carlo, identical rules: JPN 16.1%, THA 14.1%, BRA 13.0%, IRL 13.0%, BWA 12.5%, SWE 12.0%, CAN 10.4%, JAM 8.9%).
    // Seed 85069: 8 lead changes, Japan dips to 10.2% at 8.4 s, beats Brazil in a 7.7 s final at 33.9 s (39.9 s incl. end card).
    seed: 85069,
    rootHz: 138.59,
    arena: CONTEST_ARENA,
    baseRadius: 20.0,
    baseSpeed: 64,
    maxSlots: 200,
    maxPlayFrames: 48 * 60,
    holdFrames: CONTEST_HOLD_FRAMES,
    teams: [
      {
        id: "japan",
        name: "Japan",
        shortTag: "JPN",
        color: "#f8fafc",
        shape: "flag",
        flag: "japan",
        sound: "ting",
        trait: { ...NEUTRAL_TRAIT, startCount: 22 },
      },
      {
        id: "canada",
        name: "Canada",
        shortTag: "CAN",
        color: "#ff5263",
        shape: "flag",
        flag: "canada",
        sound: "tok",
        trait: { ...NEUTRAL_TRAIT, startCount: 22 },
      },
      {
        id: "brazil",
        name: "Brazil",
        shortTag: "BRA",
        color: "#22c55e",
        shape: "flag",
        flag: "brazil",
        sound: "bloop",
        trait: { ...NEUTRAL_TRAIT, startCount: 22 },
      },
      {
        id: "sweden",
        name: "Sweden",
        shortTag: "SWE",
        color: "#facc15",
        shape: "flag",
        flag: "sweden",
        sound: "twinkle",
        trait: { ...NEUTRAL_TRAIT, startCount: 22 },
      },
      {
        id: "ireland",
        name: "Ireland",
        shortTag: "IRL",
        color: "#fb923c",
        shape: "flag",
        flag: "ireland",
        sound: "fwip",
        trait: { ...NEUTRAL_TRAIT, startCount: 22 },
      },
      {
        id: "botswana",
        name: "Botswana",
        shortTag: "BWA",
        color: "#38bdf8",
        shape: "flag",
        flag: "botswana",
        sound: "blip",
        trait: { ...NEUTRAL_TRAIT, startCount: 22 },
      },
      {
        id: "jamaica",
        name: "Jamaica",
        shortTag: "JAM",
        color: "#c8ff00",
        shape: "flag",
        flag: "jamaica",
        sound: "snip",
        trait: { ...NEUTRAL_TRAIT, startCount: 22 },
      },
      {
        id: "thailand",
        name: "Thailand",
        shortTag: "THA",
        color: "#818cf8",
        shape: "flag",
        flag: "thailand",
        sound: "knock",
        trait: { ...NEUTRAL_TRAIT, startCount: 22 },
      },
    ],
    arc: {
      minWinSeconds: 30,
      maxWinSeconds: 37,
      targetWinSeconds: 33.5,
      minLeadChanges: 4,
      maxLeadChanges: 20,
      maxComebackShare: 0.14,
    },
  },
];

export function getContestDefinition(slug: ContestSlug): ContestDefinition {
  const found = CONTEST_DEFINITIONS.find((d) => d.slug === slug);
  if (!found) throw new Error(`Unknown contest composition: ${slug}`);
  return found;
}

export function simulateContestDefinition(slug: ContestSlug): ContestTrace {
  return simulateContest(getContestDefinition(slug));
}

export function getContestTiming(slug: ContestSlug): { totalFrames: number; winFrame: number; holdFrames: number } {
  const trace = simulateContestDefinition(slug);
  return { totalFrames: trace.totalFrames, winFrame: trace.winFrame, holdFrames: trace.definition.holdFrames };
}
