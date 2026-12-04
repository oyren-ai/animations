/**
 * Who is ahead, when the lead changes, who won, and whether a recorded race makes a good video.
 * Pure functions over the recorded trace: no physics here, so the rules are easy to test.
 *
 * "Ahead" means lowest on the course (largest y): the balls fall towards the finish line at the bottom.
 * Bouncing balls swap places for an instant all the time, so a lead change only counts when the challenger
 * is clearly lower (by `margin` px) for a short while (`dwell` s). The change is dated to the moment the
 * challenger first got that clear lead, so the camera and the music switch exactly when it happens on screen.
 * The ball that crosses the line first always ends as the leader: if it was not the leader yet, that is a
 * lead change at the line.
 */
import type { FinishEvent, RaceTrace } from "./trace.ts";

export interface LeadRules {
  /** px the challenger must be ahead by. */
  readonly margin: number;
  /** seconds it must stay that far ahead. */
  readonly dwell: number;
}

export const DEFAULT_LEAD_RULES: LeadRules = { margin: 60, dwell: 0.35 };

export interface LeadChange {
  readonly t: number;
  readonly from: number;
  readonly to: number;
}

export interface LeadSegment {
  readonly t0: number;
  readonly t1: number;
  readonly racer: number;
}

export interface LeadTimeline {
  /** The first clear leader after the gate opens (not a lead change). */
  readonly first: { readonly t: number; readonly racer: number } | null;
  readonly changes: readonly LeadChange[];
  /** Back-to-back leader segments from `first.t` to the winner's finish. */
  readonly segments: readonly LeadSegment[];
  /** Race time at which the winner crossed the line (end of the timeline). */
  readonly end: number;
}

/**
 * Lead timeline from per-sample progress (y, px) of every racer. `progress[r][k]` is racer r at sample k,
 * `hz` samples per second, `winner` the first finisher (null if nobody finished).
 */
export function computeLeadTimeline(
  progress: readonly ArrayLike<number>[],
  hz: number,
  winner: FinishEvent | null,
  rules: LeadRules = DEFAULT_LEAD_RULES,
): LeadTimeline {
  const n = progress.length;
  const samples = Math.min(...progress.map((p) => p.length));
  const endSample = winner ? Math.min(samples - 1, Math.floor(winner.t * hz)) : samples - 1;
  const dwellSamples = Math.max(1, Math.round(rules.dwell * hz));
  let leader = -1;
  let first: { t: number; racer: number } | null = null;
  const changes: LeadChange[] = [];
  // the racer currently building a clear lead, and since when
  let cand = -1;
  let candSince = -1;

  for (let k = 0; k <= endSample; k++) {
    // best and runner-up at this sample
    let best = -1;
    for (let r = 0; r < n; r++) if (best < 0 || progress[r][k] > progress[best][k]) best = r;
    let second = -Infinity;
    for (let r = 0; r < n; r++) if (r !== best) second = Math.max(second, progress[r][k]);
    const reference = leader < 0 ? second : progress[leader][k];
    const clear = best !== leader && progress[best][k] - reference >= rules.margin;
    if (!clear) {
      cand = -1;
      continue;
    }
    if (best !== cand) {
      cand = best;
      candSince = k;
    }
    if (k - candSince + 1 >= dwellSamples) {
      const t = candSince / hz;
      if (leader < 0) first = { t, racer: cand };
      else changes.push({ t, from: leader, to: cand });
      leader = cand;
      cand = -1;
    }
  }

  const end = winner ? winner.t : endSample / hz;
  if (winner) {
    if (leader < 0) {
      first = { t: end, racer: winner.racer };
      leader = winner.racer;
    } else if (leader !== winner.racer) {
      changes.push({ t: end, from: leader, to: winner.racer });
      leader = winner.racer;
    }
  }

  const segments: LeadSegment[] = [];
  if (first) {
    let t0 = first.t;
    let who = first.racer;
    for (const c of changes) {
      segments.push({ t0, t1: c.t, racer: who });
      t0 = c.t;
      who = c.to;
    }
    segments.push({ t0, t1: end, racer: who });
  }
  return { first, changes, segments, end };
}

export function leadTimelineOf(trace: RaceTrace, rules: LeadRules = DEFAULT_LEAD_RULES): LeadTimeline {
  return computeLeadTimeline(trace.y, trace.sampleHz, trace.finishes[0] ?? null, rules);
}

/** The official leader at race time t (-1 before the first clear leader). */
export function leaderAt(lead: LeadTimeline, t: number): number {
  if (!lead.first || t < lead.first.t) return -1;
  let who = lead.first.racer;
  for (const c of lead.changes) {
    if (c.t <= t) who = c.to;
    else break;
  }
  return who;
}

/** Finishing order (racer indices). Every racer must have finished; ties are impossible by construction. */
export function finishingOrder(trace: RaceTrace): number[] {
  return trace.finishes.map((f) => f.racer);
}

export interface RaceRules {
  readonly minLeadChanges: number;
  /** The last lead change must come after this fraction of the race. */
  readonly lastChangeAfter: number;
  /** Winner's margin over second place, seconds. */
  readonly minMargin: number;
  readonly maxMargin: number;
  /** Race length (gate to winner), seconds. */
  readonly minRace: number;
  readonly maxRace: number;
  /** Everyone must be in within this many seconds of the winner. */
  readonly maxSpread: number;
  /** Lead changes closer together than this make the music stutter. */
  readonly minChangeGap: number;
  /** No single lead may last longer than this (the music should keep changing). */
  readonly maxLeadSegment: number;
  /** At least this many different balls lead at some point (so several themes are heard). */
  readonly minLeaders: number;
}

export const DEFAULT_RACE_RULES: RaceRules = {
  minLeadChanges: 3,
  lastChangeAfter: 2 / 3,
  minMargin: 0.07,
  maxMargin: 0.5,
  minRace: 35,
  maxRace: 44,
  maxSpread: 15,
  minChangeGap: 1.0,
  maxLeadSegment: 15,
  minLeaders: 4,
};

export interface RaceStats {
  readonly ok: boolean;
  readonly why: readonly string[];
  readonly winner: number;
  readonly order: readonly number[];
  readonly raceSeconds: number;
  readonly margin: number;
  readonly spread: number;
  readonly lead: LeadTimeline;
}

export function judgeRace(trace: RaceTrace, rules: RaceRules = DEFAULT_RACE_RULES, leadRules: LeadRules = DEFAULT_LEAD_RULES): RaceStats {
  const why: string[] = [];
  const n = trace.x.length;
  const lead = leadTimelineOf(trace, leadRules);
  const f = trace.finishes;
  if (trace.dnf.length > 0 || f.length < n) why.push(`${n - f.length} ball(s) never finished`);
  const winner = f[0]?.racer ?? -1;
  const raceSeconds = f[0]?.t ?? Infinity;
  const margin = f.length > 1 ? f[1].t - f[0].t : Infinity;
  const spread = f.length === n ? f[n - 1].t - f[0].t : Infinity;
  if (lead.changes.length < rules.minLeadChanges) why.push(`${lead.changes.length} lead changes (< ${rules.minLeadChanges})`);
  const last = lead.changes[lead.changes.length - 1];
  if (last && last.t < rules.lastChangeAfter * raceSeconds) why.push(`last lead change at ${last.t.toFixed(2)} s, before ${(rules.lastChangeAfter * 100).toFixed(0)} % of the race`);
  if (!(margin >= rules.minMargin && margin <= rules.maxMargin)) why.push(`margin ${margin.toFixed(3)} s outside ${rules.minMargin}-${rules.maxMargin} s`);
  if (!(raceSeconds >= rules.minRace && raceSeconds <= rules.maxRace)) why.push(`race ${raceSeconds.toFixed(1)} s outside ${rules.minRace}-${rules.maxRace} s`);
  if (!(spread <= rules.maxSpread)) why.push(`spread ${spread.toFixed(1)} s > ${rules.maxSpread} s`);
  const times = [lead.first?.t ?? 0, ...lead.changes.map((c) => c.t)];
  for (let i = 1; i < times.length; i++) {
    if (times[i] - times[i - 1] < rules.minChangeGap) {
      why.push(`lead changes ${times[i - 1].toFixed(2)} and ${times[i].toFixed(2)} s are closer than ${rules.minChangeGap} s`);
      break;
    }
  }
  const longest = lead.segments.reduce((m, s) => Math.max(m, s.t1 - s.t0), 0);
  if (longest > rules.maxLeadSegment) why.push(`one lead lasts ${longest.toFixed(1)} s (> ${rules.maxLeadSegment} s)`);
  const leaders = new Set(lead.segments.map((s) => s.racer)).size;
  if (leaders < rules.minLeaders) why.push(`only ${leaders} different leaders (< ${rules.minLeaders})`);
  return { ok: why.length === 0, why, winner, order: finishingOrder(trace), raceSeconds, margin, spread, lead };
}
