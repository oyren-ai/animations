import { simulateBirthdayParadox, type BirthdayTrace } from "./sim.ts";

export {
  BP_COLORS,
  drawFlatPersonAvatar,
  drawMatchArc,
  drawMiniFlatPerson,
  drawSparkle,
  type AvatarOptions,
  type PersonMood,
} from "./art.ts";
export { BIRTHDAY_SR, synthesizeBirthdayAudio } from "./audio.ts";
export { BIRTHDAY_LAYOUT, MIN_TEXT_PX, paintBirthdayParadox } from "./paint.ts";
export {
  BIRTHDAY_FPS,
  BIRTHDAY_ID,
  BIRTHDAY_ROOMS,
  BIRTHDAY_SEED,
  BIRTHDAY_SLUG,
  CARD_FRAMES,
  CARD_START_FRAME,
  DAYS_IN_YEAR,
  END_CARD_FRAMES,
  FAST_END_FRAME,
  FAST_FRAMES,
  FAST_FRAMES_PER_ROOM,
  FAST_ROOMS_COUNT,
  HIST_MAX,
  HIST_MIN,
  HYPER_END_FRAME,
  HYPER_FRAMES,
  HYPER_ROOMS_PER_FRAME,
  INTRO_FRAMES,
  LOCKED_HOLD_FRAMES,
  MONTH_INITIALS,
  MONTH_LENGTHS,
  MONTH_NAMES,
  MONTH_STARTS,
  RAPID_END_FRAME,
  RAPID_ROOMS_COUNT,
  ROOM1_HOLD_FRAMES,
  ROOM1_MATCH_FRAME,
  SCENE_FRAMES,
  SLOW_END_FRAME,
  TOTAL_FRAMES,
  TURBO_END_FRAME,
  TURBO_FRAMES,
  TURBO_ROOMS_PER_FRAME,
  completedRoomsAtFrame,
  computeHistogramUpTo,
  computeMatchDayHeat,
  formatDayOfYear,
  formatInt,
  formatPct,
  frameViewAt,
  monthOfDay,
  pairCount,
  readRoom,
  simulateBirthdayParadox,
  theoreticalMatchProb,
  type BirthdayTrace,
  type FrameView,
  type Room1Arrival,
  type RoomRecord,
  type SpeedTierId,
} from "./sim.ts";

let cachedTrace: BirthdayTrace | null = null;

/** Cached deterministic 10,000-room trace for the Remotion composition and asset generator. */
export function getBirthdayTrace(): BirthdayTrace {
  if (!cachedTrace) {
    cachedTrace = simulateBirthdayParadox();
  }
  return cachedTrace;
}
