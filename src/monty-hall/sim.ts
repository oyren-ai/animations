import { mulberry32 } from "../shared/prng.ts";

export const MONTY_ID = "MontyHall10000";
export const MONTY_SLUG = "monty-hall-10000";
export const MONTY_FPS = 30;
export const MONTY_GAMES = 10_000;
export const MONTY_SEED = 10_000;

export const INTRO_FRAMES = 24; // 0.80 s
export const SLOW_GAME_DURATIONS = [90, 72, 60, 52, 46] as const; // Games 1..5 = 320 frames (10.67 s)
export const SLOW_GAME_COUNT = SLOW_GAME_DURATIONS.length; // 5
export const SLOW_END_FRAME = INTRO_FRAMES + SLOW_GAME_DURATIONS.reduce((a, b) => a + b, 0); // 344

export const FAST_GAMES_COUNT = 20; // Games 6..25
export const FAST_FRAMES_PER_GAME = 6; // 5 games/s
export const FAST_END_FRAME = SLOW_END_FRAME + FAST_GAMES_COUNT * FAST_FRAMES_PER_GAME; // 464

export const RAPID_GAMES_COUNT = 75; // Games 26..100 (1 game/frame = 30 games/s)
export const RAPID_END_FRAME = FAST_END_FRAME + RAPID_GAMES_COUNT; // 539

export const TURBO_GAMES_PER_FRAME = 10; // Games 101..1,000 (300 games/s)
export const TURBO_FRAMES = 90;
export const TURBO_END_FRAME = RAPID_END_FRAME + TURBO_FRAMES; // 629

export const HYPER_GAMES_PER_FRAME = 60; // Games 1,001..10,000 (1,800 games/s)
export const HYPER_FRAMES = 150;
export const HYPER_END_FRAME = TURBO_END_FRAME + HYPER_FRAMES; // 779 (10,000 reached on frame 778)

export const HOLD_FRAMES = 46; // 1.53 s hold on settled live stage
export const CARD_START_FRAME = HYPER_END_FRAME + HOLD_FRAMES; // 825 (27.50 s)
export const CARD_FRAMES = 225; // 7.50 s final result & punchline card
export const SCENE_FRAMES = CARD_START_FRAME + CARD_FRAMES; // 1050 (35.00 s)
export const END_CARD_FRAMES = 3 * MONTY_FPS; // 90 (3.00 s)
export const TOTAL_FRAMES = SCENE_FRAMES + END_CARD_FRAMES; // 1140 (38.00 s)

export type SpeedTierId = "intro" | "slow" | "fast" | "rapid" | "turbo" | "hyper" | "done";

export type DoorStep = "idle" | "pick" | "host" | "fork" | "reveal";

export interface SlowGameSchedule {
  readonly gameIndex: number; // 0-based
  readonly startFrame: number;
  readonly duration: number;
  readonly pickFrame: number;
  readonly hostFrame: number;
  readonly forkFrame: number;
  readonly revealFrame: number;
  readonly countFrame: number;
}

export interface MontyGame {
  readonly index: number; // 0..9999
  readonly car: number; // 0 | 1 | 2
  readonly pick: number; // 0 | 1 | 2
  readonly host: number; // 0 | 1 | 2 (guaranteed !== car && !== pick)
  readonly switched: number; // 0 | 1 | 2 (the remaining unopened door)
  readonly stayWon: boolean;
  readonly switchWon: boolean;
}

export interface MontyHallTrace {
  readonly seed: number;
  readonly totalGames: number;
  readonly fps: number;
  readonly sceneFrames: number;
  readonly totalFrames: number;
  /** Per-game door indices (0, 1, 2) and outcome flags (0 or 1). */
  readonly car: Uint8Array;
  readonly pick: Uint8Array;
  readonly host: Uint8Array;
  readonly switched: Uint8Array;
  readonly stayWon: Uint8Array;
  /** Cumulative wins after k completed games (index k in 0..totalGames). */
  readonly cumStayWins: Uint16Array;
  readonly cumSwitchWins: Uint16Array;
  readonly finalStayWins: number;
  readonly finalSwitchWins: number;
  readonly slowSchedule: readonly SlowGameSchedule[];
  /** First game index (1-based count) where Switch strictly passes Stay after Stay led, or -1. */
  readonly overtakeGame: number;
}

export interface FrameView {
  readonly frame: number;
  readonly tier: SpeedTierId;
  readonly speedLabel: string;
  /** Exact number of completed games counted in the live bars and counters (0..10,000). */
  readonly completedGames: number;
  readonly stayWins: number;
  readonly switchWins: number;
  /** Currently displayed game on the three-door stage (0-based), or null during intro. */
  readonly activeGameIndex: number | null;
  readonly activeGame: MontyGame | null;
  readonly step: DoorStep;
  /** Door open amount [0..1] for each of the 3 doors. */
  readonly doorOpen: readonly [number, number, number];
  /** Curved Switch arrow sweep progress [0..1] (0 = hidden, 1 = fully landed). */
  readonly switchArcProgress: number;
  /** Reveal celebration progress [0..1] (0 = pre-reveal, >0 = revealed). */
  readonly revealProgress: number;
  /** Number of games simulated during this exact frame (for kinetic cues). */
  readonly gamesThisFrame: number;
  /** Whether the final result card is visible. */
  readonly cardLocalFrame: number;
}

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
const easeOutCubic = (v: number): number => 1 - (1 - clamp01(v)) ** 3;

export function readGame(trace: MontyHallTrace, index: number): MontyGame {
  const stayWon = trace.stayWon[index] === 1;
  return {
    index,
    car: trace.car[index],
    pick: trace.pick[index],
    host: trace.host[index],
    switched: trace.switched[index],
    stayWon,
    switchWon: !stayWon,
  };
}

/** Run the exact seeded 10,000-game Monty Hall simulation. */
export function simulateMontyHall(seed: number = MONTY_SEED, totalGames: number = MONTY_GAMES): MontyHallTrace {
  const rng = mulberry32(seed);
  const car = new Uint8Array(totalGames);
  const pick = new Uint8Array(totalGames);
  const host = new Uint8Array(totalGames);
  const switched = new Uint8Array(totalGames);
  const stayWon = new Uint8Array(totalGames);
  const cumStayWins = new Uint16Array(totalGames + 1);
  const cumSwitchWins = new Uint16Array(totalGames + 1);

  let stayTotal = 0;
  let switchTotal = 0;
  let stayEverLed = false;
  let overtakeGame = -1;

  for (let i = 0; i < totalGames; i++) {
    const c = Math.floor(rng() * 3);
    const p = Math.floor(rng() * 3);
    let h: number;
    if (p !== c) {
      // Only one goat door is available for the host to open.
      h = 3 - c - p;
    } else {
      // Player picked the car: host opens one of the two goat doors uniformly at random.
      h = rng() < 0.5 ? (p + 1) % 3 : (p + 2) % 3;
    }
    const sw = 3 - p - h;
    const isStayWin = p === c;

    car[i] = c;
    pick[i] = p;
    host[i] = h;
    switched[i] = sw;
    stayWon[i] = isStayWin ? 1 : 0;

    if (isStayWin) stayTotal++;
    else switchTotal++;

    cumStayWins[i + 1] = stayTotal;
    cumSwitchWins[i + 1] = switchTotal;

    if (stayTotal > switchTotal) stayEverLed = true;
    else if (stayEverLed && overtakeGame === -1 && switchTotal > stayTotal) {
      overtakeGame = i + 1;
    }
  }

  const slowSchedule: SlowGameSchedule[] = [];
  let cursor = INTRO_FRAMES;
  for (let g = 0; g < SLOW_GAME_COUNT; g++) {
    const dur = SLOW_GAME_DURATIONS[g];
    slowSchedule.push({
      gameIndex: g,
      startFrame: cursor,
      duration: dur,
      pickFrame: cursor,
      hostFrame: cursor + Math.round(dur * 0.22),
      forkFrame: cursor + Math.round(dur * 0.48),
      revealFrame: cursor + Math.round(dur * 0.68),
      countFrame: cursor + Math.round(dur * 0.74),
    });
    cursor += dur;
  }

  return {
    seed,
    totalGames,
    fps: MONTY_FPS,
    sceneFrames: SCENE_FRAMES,
    totalFrames: TOTAL_FRAMES,
    car,
    pick,
    host,
    switched,
    stayWon,
    cumStayWins,
    cumSwitchWins,
    finalStayWins: stayTotal,
    finalSwitchWins: switchTotal,
    slowSchedule,
    overtakeGame,
  };
}

/** Exact simulation state & door animation pose at any 30 fps frame. */
export function frameViewAt(trace: MontyHallTrace, rawFrame: number): FrameView {
  const frame = Math.max(0, Math.min(trace.sceneFrames - 1, Math.floor(rawFrame)));
  const cardLocalFrame = frame - CARD_START_FRAME;

  // Intro: 3 closed doors ready, 0 games played
  if (frame < INTRO_FRAMES) {
    return {
      frame,
      tier: "intro",
      speedLabel: "1× · SLOW",
      completedGames: 0,
      stayWins: 0,
      switchWins: 0,
      activeGameIndex: null,
      activeGame: null,
      step: "idle",
      doorOpen: [0, 0, 0],
      switchArcProgress: 0,
      revealProgress: 0,
      gamesThisFrame: 0,
      cardLocalFrame,
    };
  }

  // Phase 1: Slow games (1..5) with step-by-step hinged doors
  if (frame < SLOW_END_FRAME) {
    let sched = trace.slowSchedule[trace.slowSchedule.length - 1];
    for (const s of trace.slowSchedule) {
      if (frame >= s.startFrame && frame < s.startFrame + s.duration) {
        sched = s;
        break;
      }
    }
    const g = readGame(trace, sched.gameIndex);
    const u = (frame - sched.startFrame) / sched.duration;
    const completed = frame >= sched.countFrame ? sched.gameIndex + 1 : sched.gameIndex;

    const open: [number, number, number] = [0, 0, 0];
    let step: DoorStep = "pick";
    let switchArcProgress = 0;
    let revealProgress = 0;

    if (u >= 0.22) {
      step = "host";
      open[g.host] = easeOutCubic((u - 0.22) / 0.16);
    }
    if (u >= 0.48) {
      step = "fork";
      open[g.host] = 1;
      switchArcProgress = easeOutCubic((u - 0.48) / 0.14);
    }
    if (u >= 0.68) {
      step = "reveal";
      open[g.host] = 1;
      switchArcProgress = 1;
      const rev = easeOutCubic((u - 0.68) / 0.12);
      open[g.pick] = rev;
      open[g.switched] = rev;
      revealProgress = clamp01((u - 0.68) / 0.24);
    }

    return {
      frame,
      tier: "slow",
      speedLabel: "1× · SLOW",
      completedGames: completed,
      stayWins: trace.cumStayWins[completed],
      switchWins: trace.cumSwitchWins[completed],
      activeGameIndex: sched.gameIndex,
      activeGame: g,
      step,
      doorOpen: open,
      switchArcProgress,
      revealProgress,
      gamesThisFrame: frame === sched.countFrame ? 1 : 0,
      cardLocalFrame,
    };
  }

  // Phase 2: Fast doors (Games 6..25, 6 frames each = 5 games/s)
  if (frame < FAST_END_FRAME) {
    const offset = frame - SLOW_END_FRAME;
    const gameOffset = Math.floor(offset / FAST_FRAMES_PER_GAME);
    const local = offset % FAST_FRAMES_PER_GAME;
    const gameIndex = SLOW_GAME_COUNT + gameOffset;
    const g = readGame(trace, gameIndex);
    const completed = local >= 3 ? gameIndex + 1 : gameIndex;

    const open: [number, number, number] = [0, 0, 0];
    let step: DoorStep = "pick";
    let switchArcProgress = 0;
    let revealProgress = 0;

    if (local === 1) {
      step = "host";
      open[g.host] = 0.85;
    } else if (local === 2) {
      step = "fork";
      open[g.host] = 1;
      switchArcProgress = 1;
    } else if (local >= 3) {
      step = "reveal";
      open[0] = 1;
      open[1] = 1;
      open[2] = 1;
      switchArcProgress = 1;
      revealProgress = (local - 2) / 3;
    }

    return {
      frame,
      tier: "fast",
      speedLabel: "5 games/s",
      completedGames: completed,
      stayWins: trace.cumStayWins[completed],
      switchWins: trace.cumSwitchWins[completed],
      activeGameIndex: gameIndex,
      activeGame: g,
      step,
      doorOpen: open,
      switchArcProgress,
      revealProgress,
      gamesThisFrame: local === 3 ? 1 : 0,
      cardLocalFrame,
    };
  }

  // Phase 3: Rapid (Games 26..100, 1 game/frame = 30 games/s)
  if (frame < RAPID_END_FRAME) {
    const stepIdx = frame - FAST_END_FRAME;
    const completed = SLOW_GAME_COUNT + FAST_GAMES_COUNT + stepIdx + 1;
    const gameIndex = completed - 1;
    return {
      frame,
      tier: "rapid",
      speedLabel: "30 games/s",
      completedGames: completed,
      stayWins: trace.cumStayWins[completed],
      switchWins: trace.cumSwitchWins[completed],
      activeGameIndex: gameIndex,
      activeGame: readGame(trace, gameIndex),
      step: "reveal",
      doorOpen: [1, 1, 1],
      switchArcProgress: 1,
      revealProgress: 1,
      gamesThisFrame: 1,
      cardLocalFrame,
    };
  }

  // Phase 4: Turbo (Games 101..1,000, 10 games/frame = 300 games/s)
  if (frame < TURBO_END_FRAME) {
    const stepIdx = frame - RAPID_END_FRAME;
    const completed = 100 + (stepIdx + 1) * TURBO_GAMES_PER_FRAME;
    const gameIndex = completed - 1;
    return {
      frame,
      tier: "turbo",
      speedLabel: "300 games/s",
      completedGames: completed,
      stayWins: trace.cumStayWins[completed],
      switchWins: trace.cumSwitchWins[completed],
      activeGameIndex: gameIndex,
      activeGame: readGame(trace, gameIndex),
      step: "reveal",
      doorOpen: [1, 1, 1],
      switchArcProgress: 1,
      revealProgress: 1,
      gamesThisFrame: TURBO_GAMES_PER_FRAME,
      cardLocalFrame,
    };
  }

  // Phase 5: Hyper (Games 1,001..10,000, 60 games/frame = 1,800 games/s)
  if (frame < HYPER_END_FRAME) {
    const stepIdx = frame - TURBO_END_FRAME;
    const completed = Math.min(trace.totalGames, 1000 + (stepIdx + 1) * HYPER_GAMES_PER_FRAME);
    const gameIndex = completed - 1;
    return {
      frame,
      tier: "hyper",
      speedLabel: "1,800 games/s",
      completedGames: completed,
      stayWins: trace.cumStayWins[completed],
      switchWins: trace.cumSwitchWins[completed],
      activeGameIndex: gameIndex,
      activeGame: readGame(trace, gameIndex),
      step: "reveal",
      doorOpen: [1, 1, 1],
      switchArcProgress: 1,
      revealProgress: 1,
      gamesThisFrame: HYPER_GAMES_PER_FRAME,
      cardLocalFrame,
    };
  }

  // Phase 6 & 7: 10,000 complete hold + final result card
  const lastIdx = trace.totalGames - 1;
  return {
    frame,
    tier: "done",
    speedLabel: "10,000 DONE",
    completedGames: trace.totalGames,
    stayWins: trace.finalStayWins,
    switchWins: trace.finalSwitchWins,
    activeGameIndex: lastIdx,
    activeGame: readGame(trace, lastIdx),
    step: "reveal",
    doorOpen: [1, 1, 1],
    switchArcProgress: 1,
    revealProgress: 1,
    gamesThisFrame: 0,
    cardLocalFrame,
  };
}

/** Format integer with standard English comma separators (no locale drift across runtimes). */
export function formatInt(n: number): string {
  return Math.round(n)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

/** Format win percentage cleanly (1 decimal during fast run, 2 decimals on final 10,000 card). */
export function formatPct(wins: number, total: number, decimals = 1): string {
  if (total <= 0) return "0.0%";
  return `${((wins * 100) / total).toFixed(decimals)}%`;
}
