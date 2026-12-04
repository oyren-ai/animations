/**
 * Everything the video derives from a recorded race, in frames: when the gate opens, who leads, where the
 * camera is, when the winner crosses, when the results card comes in. Pure and deterministic, shared by the
 * painter, the soundtrack, the render command and the tests.
 */
import { buildCourse, type Course } from "./course.ts";
import { DEFAULT_LEAD_RULES, leadTimelineOf, leaderAt, type LeadRules, type LeadTimeline } from "./race.ts";
import { sampleAt, type RaceTrace } from "./trace.ts";

export const RACE_FPS = 30;
export const FRAME_W = 1080;
export const FRAME_H = 1920;
/** The hook and the countdown play before the gate opens. */
export const HOOK_SECONDS = 2.2;
export const RELEASE_FRAME = Math.round(HOOK_SECONDS * RACE_FPS);
/** After the winner crosses: the field comes in, then the results card. */
export const WINNER_HOLD_SECONDS = 3.2;
export const RESULTS_SECONDS = 5.6;
export const END_CARD_SECONDS = 3;
/** The leader is kept this far down the screen (below the header, with room for the chasers above). */
export const CAMERA_ANCHOR = 0.44 * FRAME_H;
/** Once the race is decided the finish line sits this far down the screen. */
export const FINISH_ANCHOR = 0.48 * FRAME_H;
/** Spring rate of the camera (rad/s): quick enough to keep the leader in view, slow enough to stay smooth. */
export const CAMERA_OMEGA = 5.5;
/** The camera aims at where the leader will be this many seconds later. */
export const CAMERA_LOOK_AHEAD = 0.15;

export interface RaceStory {
  readonly trace: RaceTrace;
  readonly course: Course;
  readonly lead: LeadTimeline;
  readonly n: number;
  /** Race time at which each racer crossed the line (Infinity if never). */
  readonly finishT: readonly number[];
  /** 1-based finishing place per racer (0 if never). */
  readonly place: readonly number[];
  readonly order: readonly number[];
  readonly winner: number;
  readonly margin: number;
  readonly releaseFrame: number;
  /** First video frame on which the winner is over the line. */
  readonly winFrame: number;
  readonly resultsFrame: number;
  /** The end card starts here. */
  readonly sceneFrames: number;
  readonly totalFrames: number;
  /** Camera top edge (world y) per video frame. */
  readonly cameraY: Float32Array;
}

/** Race time (s after the gate) shown on video frame f. */
export function raceTimeOf(frame: number, releaseFrame: number = RELEASE_FRAME): number {
  return (frame - releaseFrame) / RACE_FPS;
}

export function videoTimeOfRace(t: number, releaseFrame: number = RELEASE_FRAME): number {
  return releaseFrame / RACE_FPS + t;
}

/** Frame counts of the video for a race whose winner crosses at race time `winT`. */
export function timelineFor(winT: number): { winFrame: number; resultsFrame: number; sceneFrames: number; totalFrames: number } {
  const winFrame = RELEASE_FRAME + Math.ceil(winT * RACE_FPS);
  const resultsFrame = winFrame + Math.round(WINNER_HOLD_SECONDS * RACE_FPS);
  const sceneFrames = resultsFrame + Math.round(RESULTS_SECONDS * RACE_FPS);
  return { winFrame, resultsFrame, sceneFrames, totalFrames: sceneFrames + END_CARD_SECONDS * RACE_FPS };
}

/** The ball the camera follows at race time t: the official leader, or the lowest ball before there is one. */
export function followedAt(trace: RaceTrace, lead: LeadTimeline, t: number): number {
  const who = leaderAt(lead, t);
  if (who >= 0) return who;
  let best = 0;
  for (let r = 1; r < trace.y.length; r++) if (sampleAt(trace.y[r], t, trace.sampleHz) > sampleAt(trace.y[best], t, trace.sampleHz)) best = r;
  return best;
}

/**
 * Camera top edge per frame: a critically damped spring towards (followed ball's y - anchor), clamped to the
 * course; it parks on the finish line once the winner is across.
 */
export function cameraPath(trace: RaceTrace, lead: LeadTimeline, course: Course, frames: number, winT: number): Float32Array {
  const out = new Float32Array(frames);
  const minY = 0;
  const parkY = course.finishY - FINISH_ANCHOR;
  const target = (f: number) => {
    const t = raceTimeOf(f);
    if (t <= 0) return minY;
    if (t >= winT) return parkY;
    const who = followedAt(trace, lead, t);
    // aim where the followed ball will be a moment later (the race is recorded), so a fast fall does not drag it
    // off the bottom of the frame
    const y = sampleAt(trace.y[who], Math.min(t + CAMERA_LOOK_AHEAD, winT), trace.sampleHz) - CAMERA_ANCHOR;
    return Math.max(minY, Math.min(parkY, y));
  };
  let y = target(0);
  let v = 0;
  const sub = 8;
  const h = 1 / RACE_FPS / sub;
  const w = CAMERA_OMEGA;
  for (let f = 0; f < frames; f++) {
    const goal = target(f);
    for (let s = 0; s < sub; s++) {
      const a = w * w * (goal - y) - 2 * w * v;
      v += a * h;
      y += v * h;
    }
    out[f] = Math.max(minY, Math.min(parkY, y));
  }
  return out;
}

export function buildStory(trace: RaceTrace, course: Course = buildCourse(), rules: LeadRules = DEFAULT_LEAD_RULES): RaceStory {
  const n = trace.x.length;
  const lead = leadTimelineOf(trace, rules);
  const finishT = Array.from({ length: n }, () => Infinity);
  const place = Array.from({ length: n }, () => 0);
  trace.finishes.forEach((f, i) => {
    finishT[f.racer] = f.t;
    place[f.racer] = i + 1;
  });
  const order = trace.finishes.map((f) => f.racer);
  const winT = trace.finishes[0]?.t ?? (trace.samples - 1) / trace.sampleHz;
  const tl = timelineFor(winT);
  return {
    trace,
    course,
    lead,
    n,
    finishT,
    place,
    order,
    winner: order[0] ?? -1,
    margin: trace.finishes.length > 1 ? trace.finishes[1].t - trace.finishes[0].t : Infinity,
    releaseFrame: RELEASE_FRAME,
    ...tl,
    cameraY: cameraPath(trace, lead, course, tl.totalFrames, winT),
  };
}

/** Ordinal for places: 1st, 2nd, 3rd, 4th... */
export function ordinal(k: number): string {
  const s = ["th", "st", "nd", "rd"];
  const v = k % 100;
  return k + (s[(v - 20) % 10] ?? s[v] ?? s[0]);
}
