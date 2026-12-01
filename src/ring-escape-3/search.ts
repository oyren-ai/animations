/**
 * Seed search for the ring escape, version 3: one continuous take whose LONGEST unbroken run of escapes
 * comes last and lands its final escape on the attack of the track's final chord (within one frame); after
 * it nothing escapes while the last chord rings (either no ring is left, or the ball stays inside the next
 * one). Among the takes that pass, the score prefers escapes that land on beats and strong onsets, runs in
 * the loud and fast passages, long final runs, near misses and rebounds.
 *
 * The music sets the field (when the two gap wedges overlap and for how long: the level); the search looks
 * for a ball whose real run does the rest. Nothing is scripted and no event is moved: a seed passes or not.
 */
import type { Look } from "./looks.ts";
import { runsOf, simulateField, V2_FIELD, type Escape, type FieldParams, type Run, type RingTrace } from "./sim.ts";

export type Span = { start: number; end: number };

/** Times inside the scene (s from the first frame), from the cue sheet. */
export type TakeCues = {
  /** the scene runs [0, sceneSec]: from the excerpt start to the end of the last chord */
  sceneSec: number;
  buildStart: number;
  buildPeak: number;
  /** the attack of the final chord: the final escape lands here */
  resolution: number;
  /** beats and strong onsets, sorted (scene s) */
  targets?: number[];
  /** loud and fast passages (scene s) */
  lively?: Span[];
};

export type SearchRules = {
  /** escapes closer together than this belong to one unbroken run (s) */
  runGap: number;
  /** the final escape lands within this many frames of the resolution */
  hitFrames: number;
  /** an escape or bounce within this many frames of a beat or strong onset is on the beat */
  beatFrames: number;
  /** the final run starts no earlier than this before the build starts (s) */
  startSlack: number;
  /** the final run has at least this many escapes and lasts at least this long (s) */
  minFinalRun: number;
  minFinalSeconds: number;
  /** the first escape comes this early (s): action from the start */
  firstEscapeBy: number;
  /** at least this many escapes before the final run, in at least `minEarlyRuns` separate runs */
  minEarlyEscapes: number;
  minEarlyRuns: number;
  /** screen box (px from the field centre) the ball stays inside, so no camera move is needed */
  ballBox: { x: number; yTop: number; yBottom: number };
};

/**
 * The time the ball needs to cross the innermost ring and come back (s): a burst that ends is followed by
 * the next one no sooner than this, so escapes this far apart still belong to one run.
 */
export function roundTripSeconds(p: Pick<FieldParams, "r0" | "ballR" | "ballSpeed">): number {
  return (4 * (p.r0 - p.ballR)) / p.ballSpeed;
}

export const DEFAULT_RULES: SearchRules = {
  runGap: 1.4,
  hitFrames: 1,
  beatFrames: 2,
  startSlack: 1.0,
  minFinalRun: 40,
  minFinalSeconds: 1.5,
  firstEscapeBy: 4,
  minEarlyEscapes: 6,
  minEarlyRuns: 4,
  ballBox: { x: 470, yTop: -660, yBottom: 640 },
};

/** The field of version 3: version 2's rings with a faster ball (more rebounds); timing from fieldForCues. */
export const V3_FIELD: FieldParams = { ...V2_FIELD, ballSpeed: 800 };

/** The field for a look: its ring count, and its turning speed applied to the gaps' mean turn and curl. */
export function fieldForLook(base: FieldParams, look: Pick<Look, "rings" | "spin">): FieldParams {
  return { ...base, nRings: look.rings, omega0: base.omega0 * look.spin, curl: base.curl * look.spin };
}

export type FieldTiming = {
  /** the channel starts to open this long before the build starts (s) */
  openBefore: number;
  /** but never more than this long before the resolution (s): a long build must not open it mid-clip */
  maxLead: number;
  /** and is shut again this long after the resolution (s); its widest moment is halfway */
  closeAfter: number;
};

/**
 * Measured on the nocturne (30,000 seeds a setting): a channel that opens a second before the build and is
 * widest a few seconds before the resolution gives the most takes whose final burst breaks the last ring on
 * the final chord. A wider or earlier channel empties the field too early; a narrower one rarely empties it.
 */
export const DEFAULT_TIMING: FieldTiming = { openBefore: 1.0, maxLead: 14.5, closeAfter: 7.0 };

/**
 * Times the field to the music: the two gap wedges overlap (a channel through many rings) from shortly
 * before the build starts, widest a few seconds before the resolution. Before that the ball can only leave
 * one ring at a time, through the gap it finds.
 */
export function fieldForCues(base: FieldParams, cues: TakeCues, timing: FieldTiming = DEFAULT_TIMING): FieldParams {
  const open = Math.max(0, cues.buildStart - timing.openBefore, cues.resolution - timing.maxLead);
  const close = cues.resolution + timing.closeAfter;
  const halfWindow = Math.max(2, (close - open) / 2);
  return { ...base, alignT: (open + close) / 2, delta: base.gap / (2 * halfWindow) };
}

export type TakeScore = {
  ok: boolean;
  why: string[];
  score: number;
  final: Run;
  /** largest gap between two escapes inside the final run (s) */
  finalMaxGap: number;
  /** final escape minus resolution (s) */
  hitError: number;
  earlyEscapes: number;
  earlyRuns: number;
  bounces: number;
  /** wall hits on the innermost ring within one ball diameter of its gap, and hits on a gap end */
  nearMisses: number;
  firstEscape: number;
  ringsLeft: number;
  /** the final run broke the last ring: nothing is left to escape while the last chord rings */
  emptied: boolean;
  /** escape moments (the first escape of each burst) on a beat or strong onset, and their count */
  beatHits: number;
  moments: number;
  /** bounces on a beat or strong onset */
  bounceBeatHits: number;
  /** escape moments inside a loud, fast passage */
  livelyMoments: number;
};

/** Escapes closer than this are one burst (version 2's run). */
export const BURST_GAP = 0.3;

export const NEAR_MISS_CAPTION_PX = 12;

export function isNearMiss(b: { missPx: number }): boolean {
  return b.missPx <= NEAR_MISS_CAPTION_PX;
}

/** The first escape of every burst: the moments a viewer sees a ring go and hears the music swell. */
export function escapeMoments(escapes: readonly Escape[]): number[] {
  const out: number[] = [];
  for (let i = 0; i < escapes.length; i++) if (i === 0 || escapes[i].t - escapes[i - 1].t > BURST_GAP) out.push(escapes[i].t);
  return out;
}

/** Distance (s) from t to the nearest of the sorted times, Infinity when there are none. */
export function nearestGap(sorted: readonly number[], t: number): number {
  let lo = 0;
  let hi = sorted.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (sorted[mid] < t) lo = mid + 1;
    else hi = mid;
  }
  let best = Infinity;
  if (lo < sorted.length) best = Math.abs(sorted[lo] - t);
  if (lo > 0) best = Math.min(best, Math.abs(t - sorted[lo - 1]));
  return best;
}

export function scoreTake(tr: RingTrace, cues: TakeCues, rules: SearchRules = DEFAULT_RULES, fps = tr.params.fps): TakeScore {
  const why: string[] = [];
  const escapes = tr.escapes.filter((e) => e.t <= cues.sceneSec);
  const runs = runsOf(escapes, rules.runGap);
  const empty: Run = { start: 0, end: 0, count: 0, firstRing: 0 };
  const final = runs.length ? runs[runs.length - 1] : empty;
  const hitError = final.end - cues.resolution;
  let finalMaxGap = 0;
  for (let i = escapes.length - final.count + 1; i < escapes.length; i++) finalMaxGap = Math.max(finalMaxGap, escapes[i].t - escapes[i - 1].t);
  const others = runs.slice(0, -1);
  const earlyEscapes = escapes.length - final.count;
  const bounces = tr.bounces.filter((b) => b.t <= cues.sceneSec);
  const nearMisses = bounces.filter(isNearMiss).length;
  const firstEscape = escapes.length ? escapes[0].t : Infinity;

  if (!runs.length) why.push("no escapes");
  if (Math.abs(hitError) > rules.hitFrames / fps + 1e-9) why.push(`final escape ${hitError >= 0 ? "+" : ""}${hitError.toFixed(3)} s from the resolution`);
  if (final.count < rules.minFinalRun) why.push(`final run ${final.count} < ${rules.minFinalRun}`);
  if (final.end - final.start < rules.minFinalSeconds) why.push(`final run lasts ${(final.end - final.start).toFixed(2)} s < ${rules.minFinalSeconds} s`);
  if (final.start < cues.buildStart - rules.startSlack) {
    why.push(`final run starts at ${final.start.toFixed(2)} s, before the build (${cues.buildStart.toFixed(2)} s)`);
  }
  for (const r of others) {
    if (r.count >= final.count || r.end - r.start >= final.end - final.start) {
      why.push(`an earlier run (${r.count} rings at ${r.start.toFixed(2)} s) is as long as the final one`);
      break;
    }
  }
  if (firstEscape > rules.firstEscapeBy) why.push(`first escape at ${firstEscape.toFixed(2)} s`);
  if (earlyEscapes < rules.minEarlyEscapes || others.length < rules.minEarlyRuns) why.push(`only ${earlyEscapes} escapes in ${others.length} runs before the final run`);
  const emptied = escapes.length >= tr.params.nRings;
  // the ball stays in view; once the final burst has broken the last ring it is free and may fly off
  let lastFrame = Math.min(tr.bx.length - 1, Math.round(cues.sceneSec * fps));
  if (emptied) {
    let i = escapes.length - 1;
    while (i > 0 && escapes[i].t - escapes[i - 1].t <= BURST_GAP) i--;
    lastFrame = Math.min(lastFrame, Math.floor(escapes[i].t * fps));
  }
  for (let f = 0; f <= lastFrame && tr.bx.length > 1; f++) {
    if (Math.abs(tr.bx[f]) > rules.ballBox.x || tr.by[f] < rules.ballBox.yTop || tr.by[f] > rules.ballBox.yBottom) {
      why.push(`ball leaves the frame box at frame ${f}`);
      break;
    }
  }

  // timing against the music
  const targets = cues.targets ?? [];
  const tol = rules.beatFrames / fps + 1e-9;
  const moments = escapeMoments(escapes);
  const beatHits = moments.filter((t) => nearestGap(targets, t) <= tol).length;
  const bounceBeatHits = bounces.filter((b) => nearestGap(targets, b.t) <= tol).length;
  const lively = cues.lively ?? [];
  const livelyMoments = moments.filter((t) => lively.some((s) => t >= s.start && t <= s.end)).length;

  const dur = final.end - final.start;
  const span = Math.max(0.5, cues.resolution - Math.max(0, cues.buildStart - rules.startSlack));
  const score =
    1.0 * Math.min(1, dur / span) + // the final run carries the phrase into the resolution
    0.4 * Math.min(1, final.count / 900) +
    0.8 * (moments.length ? beatHits / moments.length : 0) + // escapes on beats and strong onsets
    0.2 * (bounces.length ? bounceBeatHits / bounces.length : 0) +
    0.3 * (moments.length && lively.length ? livelyMoments / moments.length : 0) + // escapes in loud, fast passages
    0.3 * Math.min(1, nearMisses / 8) +
    0.2 * Math.min(1, earlyEscapes / 40) +
    0.2 * Math.min(1, bounces.length / (2 * cues.sceneSec));
  return {
    ok: why.length === 0,
    why,
    score,
    final,
    finalMaxGap,
    hitError,
    earlyEscapes,
    earlyRuns: others.length,
    bounces: bounces.length,
    nearMisses,
    firstEscape,
    ringsLeft: tr.params.nRings - escapes.length,
    emptied,
    beatHits,
    moments: moments.length,
    bounceBeatHits,
    livelyMoments,
  };
}

/**
 * The early exits used by the search (each one only drops a seed that would fail scoreTake anyway): no
 * escape by `firstEscapeBy`, an escape after the resolution's window, or the last ring gone before it.
 */
export function stopRule(cues: TakeCues, rules: SearchRules, field: FieldParams): (frame: number, escapes: readonly Escape[]) => boolean {
  const late = cues.resolution + rules.hitFrames / field.fps + 1e-9;
  const early = cues.resolution - rules.hitFrames / field.fps - 1e-9;
  return (frame, escapes) => {
    const t = frame / field.fps;
    if (escapes.length === 0) return t > rules.firstEscapeBy;
    const last = escapes[escapes.length - 1].t;
    if (last > late) return true;
    return escapes.length >= field.nRings && last < early;
  };
}

/** Simulates one seed for the cues and scores it (all frames kept). */
export function tryTake(field: FieldParams, seed: number, cues: TakeCues, rules: SearchRules = DEFAULT_RULES): { trace: RingTrace; s: TakeScore } {
  const frames = Math.ceil(cues.sceneSec * field.fps);
  const trace = simulateField(field, seed, frames);
  return { trace, s: scoreTake(trace, cues, rules) };
}
