import { simulateMontyHall, type MontyHallTrace } from "./sim.ts";

export { drawCar, drawDoor, drawGoat, drawSwitchArc, MH_COLORS, type DoorDrawOptions, type DoorHighlight } from "./art.ts";
export { MONTY_SR, synthesizeMontyHallAudio } from "./audio.ts";
export { MIN_TEXT_PX, MONTY_LAYOUT, paintMontyHall } from "./paint.ts";
export {
  CARD_FRAMES,
  CARD_START_FRAME,
  END_CARD_FRAMES,
  FAST_END_FRAME,
  FAST_FRAMES_PER_GAME,
  FAST_GAMES_COUNT,
  HOLD_FRAMES,
  HYPER_END_FRAME,
  HYPER_FRAMES,
  HYPER_GAMES_PER_FRAME,
  INTRO_FRAMES,
  MONTY_FPS,
  MONTY_GAMES,
  MONTY_ID,
  MONTY_SEED,
  MONTY_SLUG,
  RAPID_END_FRAME,
  RAPID_GAMES_COUNT,
  SCENE_FRAMES,
  SLOW_END_FRAME,
  SLOW_GAME_COUNT,
  SLOW_GAME_DURATIONS,
  TOTAL_FRAMES,
  TURBO_END_FRAME,
  TURBO_FRAMES,
  TURBO_GAMES_PER_FRAME,
  formatInt,
  formatPct,
  frameViewAt,
  readGame,
  simulateMontyHall,
  type DoorStep,
  type FrameView,
  type MontyGame,
  type MontyHallTrace,
  type SlowGameSchedule,
  type SpeedTierId,
} from "./sim.ts";

let cachedTrace: MontyHallTrace | null = null;

/** Cached deterministic 10,000-game trace for the Remotion composition and asset generator. */
export function getMontyHallTrace(): MontyHallTrace {
  if (!cachedTrace) {
    cachedTrace = simulateMontyHall();
  }
  return cachedTrace;
}
