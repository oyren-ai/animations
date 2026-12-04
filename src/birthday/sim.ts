import { mulberry32 } from "../shared/prng.ts";

/**
 * Deterministic seeded Birthday Paradox simulation (10,000 rooms, 365-day calendar).
 * Every room draws uniformly random birthdays in [0, 364] one person at a time until two
 * people share the exact same day. Zero faking, zero scripting toward a result.
 */
export const BIRTHDAY_ID = "BirthdayParadox10000" as const;
export const BIRTHDAY_SLUG = "birthday-paradox-10000" as const;
export const BIRTHDAY_FPS = 30;
export const BIRTHDAY_ROOMS = 10_000;
export const BIRTHDAY_SEED = 10_000;
export const DAYS_IN_YEAR = 365;

/** Discrete histogram display window (every room in seed 10,000 lies in [2, 83]). */
export const HIST_MIN = 2;
export const HIST_MAX = 84;

export const MONTH_NAMES = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

export const MONTH_INITIALS = ["J", "F", "M", "A", "M", "J", "J", "A", "S", "O", "N", "D"] as const;
export const MONTH_LENGTHS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31] as const;
export const MONTH_STARTS = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334] as const;

// ---------------------------------------------------------------------------
// 30 fps timeline constants (39.00 s total = 36.00 s scene + 3.00 s end card)
// ---------------------------------------------------------------------------
export const INTRO_FRAMES = 24; // 0.00 s .. 0.80 s
export const ROOM1_MATCH_FRAME = 288; // 9.60 s (Person #16 lands Apr 22 matching #6)
export const ROOM1_HOLD_FRAMES = 102; // 3.40 s hold on Room #1 match
export const SLOW_END_FRAME = ROOM1_MATCH_FRAME + ROOM1_HOLD_FRAMES; // 390 (13.00 s)

export const FAST_ROOMS_COUNT = 14; // Rooms 2..15
export const FAST_FRAMES_PER_ROOM = 7; // ~4.3 rooms/s (display "4 rooms/s")
export const FAST_FRAMES = FAST_ROOMS_COUNT * FAST_FRAMES_PER_ROOM; // 98
export const FAST_END_FRAME = SLOW_END_FRAME + FAST_FRAMES; // 488 (16.27 s)

export const RAPID_ROOMS_COUNT = 85; // Rooms 16..100 (1 room/frame -> 30 rooms/s)
export const RAPID_END_FRAME = FAST_END_FRAME + RAPID_ROOMS_COUNT; // 573 (19.10 s)

export const TURBO_ROOMS_PER_FRAME = 10; // 300 rooms/s
export const TURBO_FRAMES = 90; // Rooms 101..1,000
export const TURBO_END_FRAME = RAPID_END_FRAME + TURBO_FRAMES; // 663 (22.10 s)

export const HYPER_ROOMS_PER_FRAME = 60; // 1,800 rooms/s
export const HYPER_FRAMES = 150; // Rooms 1,001..10,000
export const HYPER_END_FRAME = TURBO_END_FRAME + HYPER_FRAMES; // 813 (27.10 s)

export const LOCKED_HOLD_FRAMES = 81; // 2.70 s locked 10,000 histogram showcase
export const CARD_START_FRAME = HYPER_END_FRAME + LOCKED_HOLD_FRAMES; // 894 (29.80 s)
export const CARD_FRAMES = 186; // 6.20 s final payoff card (CTA enters at t = 33.50 s)
export const SCENE_FRAMES = CARD_START_FRAME + CARD_FRAMES; // 1080 (36.00 s)
export const END_CARD_FRAMES = 3 * BIRTHDAY_FPS; // 90 (3.00 s shared repo end card)
export const TOTAL_FRAMES = SCENE_FRAMES + END_CARD_FRAMES; // 1170 (39.00 s)

export type SpeedTierId = "intro" | "room1" | "fast" | "rapid" | "turbo" | "hyper" | "done";

export interface RoomRecord {
  /** 1-based room number (1..10,000). */
  readonly roomNumber: number;
  /** Exact number of people in the room when the first match happened. */
  readonly peopleCount: number;
  /** 0-based index of the earlier matching person. */
  readonly matchA: number;
  /** 0-based index of the newly arrived matching person (always peopleCount - 1). */
  readonly matchB: number;
  /** 0..364 day of year for the shared birthday. */
  readonly matchDay: number;
  /** Slice of every person's 0..364 birthday in arrival order. */
  readonly birthdays: Uint16Array;
}

export interface Room1Arrival {
  /** 0-based person index. */
  readonly personIndex: number;
  /** Frame when this person enters Room #1. */
  readonly startFrame: number;
  /** 0..364 day of year. */
  readonly day: number;
  /** If another earlier person sits within +/-1 day (not exact match), their 0-based index; else -1. */
  readonly nearMissOf: number;
}

export interface BirthdayTrace {
  readonly seed: number;
  readonly totalRooms: number;
  readonly fps: number;
  readonly sceneFrames: number;
  readonly totalFrames: number;
  /** Room size n (2..366) for each room 0..totalRooms-1. */
  readonly roomSizes: Uint16Array;
  /** 0-based earlier matching person index for each room. */
  readonly matchPersonA: Uint16Array;
  /** 0-based newly arrived matching person index for each room. */
  readonly matchPersonB: Uint16Array;
  /** 0..364 shared birthday day for each room. */
  readonly matchDay: Uint16Array;
  /** Packed array of every person's birthday across all rooms. */
  readonly allBirthdays: Uint16Array;
  /** Start offset in allBirthdays for each room (length = totalRooms + 1). */
  readonly roomOffsets: Uint32Array;
  /** Exact empirical 50% median after room r+1 (smallest k with cum(N <= k) >= (r+1)/2). */
  readonly medianAfter: Uint16Array;
  /** Exact cumulative count of rooms with N <= 23 after room r+1. */
  readonly le23After: Uint32Array;
  /** Exact running max room size after room r+1. */
  readonly maxNAfter: Uint16Array;
  /** Arrival schedule for Room #1 one-by-one walkthrough. */
  readonly room1Arrivals: readonly Room1Arrival[];
  /** Final 10,000-room exact statistics. */
  readonly finalHist: Uint32Array;
  readonly finalMedian: number;
  readonly finalMean: number;
  readonly finalMin: number;
  readonly finalMax: number;
  readonly finalMode: number;
  readonly finalModeCount: number;
  readonly finalLe22: number;
  readonly finalLe23: number;
  readonly finalLe50: number;
}

export interface FrameView {
  readonly frame: number;
  readonly tier: SpeedTierId;
  readonly speedLabel: string;
  /** Number of fully completed rooms reflected in the live histogram (0..10,000). */
  readonly completedRooms: number;
  /** 0-based index of the room currently spotlighted in the Room & Calendar cards. */
  readonly activeRoomIndex: number;
  /** Number of visible people currently inside the spotlighted room. */
  readonly visiblePeopleCount: number;
  /** True when the spotlighted room is currently highlighting its matching pair. */
  readonly showingMatch: boolean;
  /** 0..1 animation progress of the most recent person arrival in Room #1 (or 1 in fast modes). */
  readonly latestArrivalProgress: number;
  /** 0..1 celebration progress for the match highlight. */
  readonly matchProgress: number;
  /** Active 1-day near-miss pair during Room #1 (if currently arriving), else null. */
  readonly activeNearMiss: { readonly a: number; readonly b: number; readonly progress: number } | null;
  /** Exact empirical 50% median for completedRooms (0 when completedRooms === 0). */
  readonly currentMedian: number;
  /** Smoothly interpolated marker position in people units so rapid jumps glide cleanly. */
  readonly markerPeoplePos: number;
  /** Exact count of completed rooms with N <= 23. */
  readonly currentLe23: number;
  /** Exact running max room size across completedRooms. */
  readonly currentMaxN: number;
  /** 0..1 reveal transition into the final payoff card. */
  readonly cardReveal: number;
  /** True once all 10,000 rooms are complete. */
  readonly isComplete: boolean;
}

/** Format day index 0..364 as "Jan 1" .. "Dec 31" (365-day calendar, no Feb 29). */
export function formatDayOfYear(day: number): string {
  const d = ((Math.floor(day) % DAYS_IN_YEAR) + DAYS_IN_YEAR) % DAYS_IN_YEAR;
  let rem = d;
  for (let m = 0; m < 12; m++) {
    if (rem < MONTH_LENGTHS[m]) {
      return `${MONTH_NAMES[m]} ${rem + 1}`;
    }
    rem -= MONTH_LENGTHS[m];
  }
  return "Dec 31";
}

/** Return 0-based month index 0..11 for day 0..364. */
export function monthOfDay(day: number): number {
  const d = ((Math.floor(day) % DAYS_IN_YEAR) + DAYS_IN_YEAR) % DAYS_IN_YEAR;
  for (let m = 11; m >= 0; m--) {
    if (d >= MONTH_STARTS[m]) return m;
  }
  return 0;
}

export function formatInt(value: number): string {
  return Math.round(value).toLocaleString("en-US");
}

export function formatPct(numerator: number, denominator: number, digits = 1): string {
  if (denominator <= 0) return `0.${"0".repeat(digits)}%`;
  return `${((numerator * 100) / denominator).toFixed(digits)}%`;
}

/** Number of unique unordered pairs among n people: n * (n - 1) / 2. */
export function pairCount(n: number): number {
  return n < 2 ? 0 : (n * (n - 1)) / 2;
}

/** Exact theoretical probability of at least one shared birthday among n people (365 days). */
export function theoreticalMatchProb(n: number): number {
  if (n <= 1) return 0;
  if (n > DAYS_IN_YEAR) return 1;
  let noMatch = 1;
  for (let i = 0; i < n; i++) {
    noMatch *= (DAYS_IN_YEAR - i) / DAYS_IN_YEAR;
  }
  return 1 - noMatch;
}

/** Build the arrival frame schedule for Room #1's people (0..n1-1). */
function buildRoom1Arrivals(birthdays: Uint16Array): Room1Arrival[] {
  const n1 = birthdays.length;
  const arrivals: Room1Arrival[] = [];
  const seenDays: number[] = [];

  for (let i = 0; i < n1; i++) {
    let startFrame: number;
    if (n1 === 16) {
      // Canonical seed 10,000 schedule: first 4 arrivals at 22 frames (0.73 s), next 11 at 16 frames (0.53 s),
      // landing Person #16 (the match!) on exact frame 288 (9.60 s).
      if (i <= 4) {
        startFrame = INTRO_FRAMES + i * 22;
      } else {
        startFrame = INTRO_FRAMES + 4 * 22 + (i - 4) * 16;
      }
    } else if (n1 <= 1) {
      startFrame = INTRO_FRAMES;
    } else {
      startFrame = INTRO_FRAMES + Math.round(((ROOM1_MATCH_FRAME - INTRO_FRAMES) * i) / (n1 - 1));
    }

    const day = birthdays[i];
    let nearMissOf = -1;
    // Only mark as near-miss if not the final exact match itself
    if (i < n1 - 1) {
      for (let j = 0; j < seenDays.length; j++) {
        const diff = Math.abs(seenDays[j] - day);
        if (diff === 1 || diff === DAYS_IN_YEAR - 1) {
          nearMissOf = j;
          break;
        }
      }
    }
    seenDays.push(day);
    arrivals.push({ personIndex: i, startFrame, day, nearMissOf });
  }
  return arrivals;
}

/** Run the exact seeded Birthday Paradox simulation for `totalRooms` independent rooms. */
export function simulateBirthdayParadox(
  totalRooms = BIRTHDAY_ROOMS,
  seed = BIRTHDAY_SEED,
): BirthdayTrace {
  const rng = mulberry32(seed);
  const roomSizes = new Uint16Array(totalRooms);
  const matchPersonA = new Uint16Array(totalRooms);
  const matchPersonB = new Uint16Array(totalRooms);
  const matchDay = new Uint16Array(totalRooms);
  const roomOffsets = new Uint32Array(totalRooms + 1);
  const medianAfter = new Uint16Array(totalRooms);
  const le23After = new Uint32Array(totalRooms);
  const maxNAfter = new Uint16Array(totalRooms);

  const runningHist = new Uint32Array(DAYS_IN_YEAR + 2);
  const seen = new Int32Array(DAYS_IN_YEAR);
  const allBdayChunks: number[] = [];

  let runningLe23 = 0;
  let runningMax = 0;
  let runningMin = DAYS_IN_YEAR + 2;
  let sumN = 0;
  let curMedian = 2;
  let cumAtMedian = 0;

  for (let r = 0; r < totalRooms; r++) {
    seen.fill(-1);
    roomOffsets[r] = allBdayChunks.length;
    let mA = 0;
    let mB = 0;
    let mDay = 0;

    for (let p = 0; p <= DAYS_IN_YEAR; p++) {
      const d = Math.floor(rng() * DAYS_IN_YEAR);
      allBdayChunks.push(d);
      if (seen[d] !== -1) {
        mA = seen[d];
        mB = p;
        mDay = d;
        break;
      }
      seen[d] = p;
    }

    const n = mB + 1;
    roomSizes[r] = n;
    matchPersonA[r] = mA;
    matchPersonB[r] = mB;
    matchDay[r] = mDay;

    runningHist[n] += 1;
    sumN += n;
    if (n <= 23) runningLe23 += 1;
    if (n > runningMax) runningMax = n;
    if (n < runningMin) runningMin = n;

    // Maintain exact running empirical median (smallest k where count(N <= k) * 2 >= r + 1) in O(1) amortized
    if (r === 0) {
      curMedian = n;
      cumAtMedian = 1;
    } else {
      if (n <= curMedian) cumAtMedian += 1;
      const half = (r + 1) / 2;
      while (cumAtMedian < half && curMedian <= DAYS_IN_YEAR) {
        curMedian += 1;
        cumAtMedian += runningHist[curMedian];
      }
      while (curMedian > 2 && cumAtMedian - runningHist[curMedian] >= half) {
        cumAtMedian -= runningHist[curMedian];
        curMedian -= 1;
      }
    }

    medianAfter[r] = curMedian;
    le23After[r] = runningLe23;
    maxNAfter[r] = runningMax;
  }
  roomOffsets[totalRooms] = allBdayChunks.length;

  const allBirthdays = Uint16Array.from(allBdayChunks);
  const room1Birthdays = allBirthdays.subarray(roomOffsets[0], roomOffsets[1]);
  const room1Arrivals = buildRoom1Arrivals(room1Birthdays);

  let finalMode = 2;
  let finalModeCount = 0;
  let finalLe22 = 0;
  let finalLe50 = 0;
  for (let k = 2; k <= DAYS_IN_YEAR + 1; k++) {
    const c = runningHist[k];
    if (c > finalModeCount) {
      finalModeCount = c;
      finalMode = k;
    }
    if (k <= 22) finalLe22 += c;
    if (k <= 50) finalLe50 += c;
  }

  return {
    seed,
    totalRooms,
    fps: BIRTHDAY_FPS,
    sceneFrames: SCENE_FRAMES,
    totalFrames: TOTAL_FRAMES,
    roomSizes,
    matchPersonA,
    matchPersonB,
    matchDay,
    allBirthdays,
    roomOffsets,
    medianAfter,
    le23After,
    maxNAfter,
    room1Arrivals,
    finalHist: runningHist,
    finalMedian: totalRooms > 0 ? medianAfter[totalRooms - 1] : 0,
    finalMean: totalRooms > 0 ? sumN / totalRooms : 0,
    finalMin: totalRooms > 0 ? runningMin : 0,
    finalMax: runningMax,
    finalMode,
    finalModeCount,
    finalLe22,
    finalLe23: runningLe23,
    finalLe50,
  };
}

/** Read a single room record (zero-copy subarray for birthdays). */
export function readRoom(trace: BirthdayTrace, roomIndex: number): RoomRecord {
  const idx = Math.max(0, Math.min(trace.totalRooms - 1, roomIndex));
  return {
    roomNumber: idx + 1,
    peopleCount: trace.roomSizes[idx],
    matchA: trace.matchPersonA[idx],
    matchB: trace.matchPersonB[idx],
    matchDay: trace.matchDay[idx],
    birthdays: trace.allBirthdays.subarray(trace.roomOffsets[idx], trace.roomOffsets[idx + 1]),
  };
}

/** Build the exact histogram counts for the first `completedRooms` rooms. */
export function computeHistogramUpTo(trace: BirthdayTrace, completedRooms: number): Uint32Array {
  const counts = new Uint32Array(DAYS_IN_YEAR + 2);
  const limit = Math.max(0, Math.min(trace.totalRooms, completedRooms));
  for (let r = 0; r < limit; r++) {
    counts[trace.roomSizes[r]] += 1;
  }
  return counts;
}

/** Count how many times each day 0..364 was the match day across the first `completedRooms` rooms. */
export function computeMatchDayHeat(trace: BirthdayTrace, completedRooms: number): Uint16Array {
  const heat = new Uint16Array(DAYS_IN_YEAR);
  const limit = Math.max(0, Math.min(trace.totalRooms, completedRooms));
  for (let r = 0; r < limit; r++) {
    heat[trace.matchDay[r]] += 1;
  }
  return heat;
}

/** Compute completedRooms strictly as a monotonic function of frame (used for both visuals and marker smoothing). */
export function completedRoomsAtFrame(trace: BirthdayTrace, rawFrame: number): number {
  const f = Math.max(0, Math.min(SCENE_FRAMES - 1, Math.floor(rawFrame)));
  const total = trace.totalRooms;
  if (f < ROOM1_MATCH_FRAME) return 0;
  if (f < SLOW_END_FRAME) return Math.min(1, total);
  if (f < FAST_END_FRAME) {
    const step = Math.floor((f - SLOW_END_FRAME) / FAST_FRAMES_PER_ROOM);
    return Math.min(total, 1 + step + 1);
  }
  if (f < RAPID_END_FRAME) {
    return Math.min(total, 1 + FAST_ROOMS_COUNT + (f - FAST_END_FRAME) + 1);
  }
  if (f < TURBO_END_FRAME) {
    const base = 1 + FAST_ROOMS_COUNT + RAPID_ROOMS_COUNT; // 100
    return Math.min(total, base + (f - RAPID_END_FRAME + 1) * TURBO_ROOMS_PER_FRAME);
  }
  if (f < HYPER_END_FRAME) {
    const base = 1 + FAST_ROOMS_COUNT + RAPID_ROOMS_COUNT + TURBO_FRAMES * TURBO_ROOMS_PER_FRAME; // 1,000
    return Math.min(total, base + (f - TURBO_END_FRAME + 1) * HYPER_ROOMS_PER_FRAME);
  }
  return total;
}

/** Pure deterministic frame-to-view mapping for painter, audio synth, and unit tests. */
export function frameViewAt(trace: BirthdayTrace, rawFrame: number): FrameView {
  const f = Math.max(0, Math.min(SCENE_FRAMES - 1, Math.floor(rawFrame)));
  const completedRooms = completedRoomsAtFrame(trace, f);

  let tier: SpeedTierId;
  let speedLabel: string;
  let activeRoomIndex = 0;
  let visiblePeopleCount = 0;
  let showingMatch = false;
  let latestArrivalProgress = 1;
  let matchProgress = 0;
  let activeNearMiss: { readonly a: number; readonly b: number; readonly progress: number } | null = null;

  if (f < INTRO_FRAMES) {
    tier = "intro";
    speedLabel = "ROOM #1 · LIVE";
    activeRoomIndex = 0;
    visiblePeopleCount = 0;
    showingMatch = false;
    latestArrivalProgress = 0;
  } else if (f < SLOW_END_FRAME) {
    tier = "room1";
    speedLabel = "ROOM #1 · LIVE";
    activeRoomIndex = 0;
    const arrivals = trace.room1Arrivals;
    let count = 0;
    for (let i = 0; i < arrivals.length; i++) {
      if (f >= arrivals[i].startFrame) {
        count = i + 1;
      } else {
        break;
      }
    }
    visiblePeopleCount = count;
    const latest = arrivals[Math.max(0, count - 1)];
    latestArrivalProgress = Math.max(0, Math.min(1, (f - latest.startFrame) / 10));

    // Near-miss pulse for ~28 frames (~0.9 s) when a non-matching person lands 1 day from an earlier person
    if (latest && latest.nearMissOf >= 0 && f - latest.startFrame < 30) {
      activeNearMiss = {
        a: latest.nearMissOf,
        b: latest.personIndex,
        progress: (f - latest.startFrame) / 30,
      };
    }

    if (f >= ROOM1_MATCH_FRAME) {
      showingMatch = true;
      matchProgress = Math.max(0, Math.min(1, (f - ROOM1_MATCH_FRAME) / 22));
    }
  } else if (f < FAST_END_FRAME) {
    tier = "fast";
    speedLabel = "4 rooms/s";
    activeRoomIndex = Math.max(0, completedRooms - 1);
    const localF = (f - SLOW_END_FRAME) % FAST_FRAMES_PER_ROOM;
    visiblePeopleCount = trace.roomSizes[activeRoomIndex];
    showingMatch = true;
    latestArrivalProgress = Math.min(1, localF / 2);
    matchProgress = Math.min(1, (localF + 1) / 3);
  } else if (f < RAPID_END_FRAME) {
    tier = "rapid";
    speedLabel = "30 rooms/s";
    activeRoomIndex = Math.max(0, completedRooms - 1);
    visiblePeopleCount = trace.roomSizes[activeRoomIndex];
    showingMatch = true;
    matchProgress = 1;
  } else if (f < TURBO_END_FRAME) {
    tier = "turbo";
    speedLabel = "300 rooms/s";
    activeRoomIndex = Math.max(0, completedRooms - 1);
    visiblePeopleCount = trace.roomSizes[activeRoomIndex];
    showingMatch = true;
    matchProgress = 1;
  } else if (f < HYPER_END_FRAME) {
    tier = "hyper";
    speedLabel = "1,800 rooms/s";
    activeRoomIndex = Math.max(0, completedRooms - 1);
    visiblePeopleCount = trace.roomSizes[activeRoomIndex];
    showingMatch = true;
    matchProgress = 1;
  } else {
    tier = "done";
    speedLabel = "10,000 DONE";
    activeRoomIndex = Math.max(0, trace.totalRooms - 1);
    visiblePeopleCount = trace.roomSizes[activeRoomIndex];
    showingMatch = true;
    matchProgress = 1;
  }

  const currentMedian = completedRooms > 0 ? trace.medianAfter[completedRooms - 1] : 0;
  const currentLe23 = completedRooms > 0 ? trace.le23After[completedRooms - 1] : 0;
  const currentMaxN = completedRooms > 0 ? trace.maxNAfter[completedRooms - 1] : 0;

  // Compute gently damped continuous marker position from true historical median values
  let markerPeoplePos = currentMedian;
  if (completedRooms > 0) {
    let acc = 0;
    let weightSum = 0;
    const lookback = 8;
    for (let k = 0; k < lookback; k++) {
      const pf = Math.max(ROOM1_MATCH_FRAME, f - k);
      const pr = completedRoomsAtFrame(trace, pf);
      if (pr > 0) {
        const w = lookback - k;
        acc += trace.medianAfter[pr - 1] * w;
        weightSum += w;
      }
    }
    if (weightSum > 0) markerPeoplePos = acc / weightSum;
  }

  const cardReveal =
    f < CARD_START_FRAME ? 0 : Math.max(0, Math.min(1, (f - CARD_START_FRAME) / 14));

  return {
    frame: f,
    tier,
    speedLabel,
    completedRooms,
    activeRoomIndex,
    visiblePeopleCount,
    showingMatch,
    latestArrivalProgress,
    matchProgress,
    activeNearMiss,
    currentMedian,
    markerPeoplePos,
    currentLe23,
    currentMaxN,
    cardReveal,
    isComplete: completedRooms >= trace.totalRooms,
  };
}
