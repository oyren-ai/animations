/**
 * The scoreboard of the ring battle and the rules the seed search applies.
 *
 * Scoreboard: a ball's score is the number of rings it broke (escapes credited to it), counted straight from the
 * escape log. The leader is the ball with strictly more escapes than each other ball; a tie at the top has no
 * leader. A lead change is the leader becoming a DIFFERENT ball (a tie in between does not count, and neither does
 * the first lead of the race or a leader who ties and pulls ahead again).
 *
 * The search keeps a take only when it is a real race: the final escape breaks the last ring on the attack of the
 * music's final chord (within one frame, version 3's ending rule), the lead changes at least twice and again in
 * the last third, and the win is narrow. Among the takes that pass it prefers the closest finish, a lead change
 * as late as possible, all three in the race, and escapes on the beats. The score never looks at WHICH ball wins.
 */
import { escapeMoments, nearestGap, type TakeCues } from "../ring-escape-3/search.ts";
import type { BattleEscape, BattleParams, BattleTrace } from "./sim.ts";

/** Escapes per ball at time t (escapes up to and including t). */
export function scoresAt(escapes: readonly Pick<BattleEscape, "t" | "ball">[], balls: number, t: number): number[] {
  const s = new Array<number>(balls).fill(0);
  for (const e of escapes) {
    if (e.t > t) break;
    s[e.ball]++;
  }
  return s;
}

/** The ball with strictly the most escapes, or -1 when two or more share the top (or nobody has escaped). */
export function leaderOf(scores: readonly number[]): number {
  let best = -1;
  let bestV = -1;
  let tie = false;
  for (let i = 0; i < scores.length; i++) {
    if (scores[i] > bestV) {
      bestV = scores[i];
      best = i;
      tie = false;
    } else if (scores[i] === bestV) tie = true;
  }
  return tie || bestV <= 0 ? -1 : best;
}

/** Leader minus the runner-up (0 when tied at the top). */
export function marginOf(scores: readonly number[]): number {
  const s = [...scores].sort((a, b) => b - a);
  return s.length > 1 ? s[0] - s[1] : s[0] ?? 0;
}

export type LeadChange = {
  /** the escape that put the new leader ahead */
  t: number;
  ring: number;
  from: number;
  to: number;
  /** scores just after it */
  scores: number[];
};

/** Every lead change (see the module comment), in time order. */
export function leadChangesOf(escapes: readonly BattleEscape[], balls: number): LeadChange[] {
  const s = new Array<number>(balls).fill(0);
  const out: LeadChange[] = [];
  let last = -1;
  for (const e of escapes) {
    s[e.ball]++;
    const l = leaderOf(s);
    if (l < 0) continue;
    if (last >= 0 && l !== last) out.push({ t: e.t, ring: e.ring, from: last, to: l, scores: [...s] });
    last = l;
  }
  return out;
}

/** The first time a ball takes the lead from a 0-0-0 start (or after the first tie), for the "first blood" caption. */
export function firstLeadOf(escapes: readonly BattleEscape[], balls: number): { t: number; ball: number } | null {
  const s = new Array<number>(balls).fill(0);
  for (const e of escapes) {
    s[e.ball]++;
    const l = leaderOf(s);
    if (l >= 0) return { t: e.t, ball: l };
  }
  return null;
}

export type Burst = { ball: number; start: number; end: number; count: number; firstRing: number };

/**
 * Runs of escapes by ONE ball with no escape by another ball in between and no pause longer than `gapSec`:
 * "Codex: 412 in a row".
 */
export function burstsOf(escapes: readonly BattleEscape[], gapSec: number): Burst[] {
  const out: Burst[] = [];
  for (const e of escapes) {
    const last = out[out.length - 1];
    if (last && last.ball === e.ball && e.t - last.end <= gapSec) {
      last.end = e.t;
      last.count++;
    } else out.push({ ball: e.ball, start: e.t, end: e.t, count: 1, firstRing: e.ring });
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------
// the race rules for the seed search

export type BattleRules = {
  /** the final escape lands within this many frames of the final chord */
  hitFrames: number;
  /** the final escape breaks the LAST ring: the race ends because nothing is left */
  mustEmpty: boolean;
  /** the first escape comes this early (s) */
  firstEscapeBy: number;
  /** at least this many escapes before the last third (action before the big runs) */
  minEarlyEscapes: number;
  /** lead changes in the whole race, and in the last third */
  minLeadChanges: number;
  minLateLeadChanges: number;
  /** the winner's margin, in rings, at most */
  maxMargin: number;
  /** each ball escapes at least this many rings */
  minEach: number;
  /** an escape or bounce within this many frames of a beat or strong onset is on the beat */
  beatFrames: number;
};

export const DEFAULT_BATTLE_RULES: BattleRules = {
  hitFrames: 1,
  mustEmpty: true,
  firstEscapeBy: 4,
  minEarlyEscapes: 6,
  minLeadChanges: 2,
  minLateLeadChanges: 1,
  maxMargin: 60,
  minEach: 10,
  beatFrames: 2,
};

/** The last third of the race in scene time: from two thirds of the way to the final chord. */
export const lastThirdStart = (cues: Pick<TakeCues, "resolution">): number => (2 * cues.resolution) / 3;

export type BattleScore = {
  ok: boolean;
  why: string[];
  score: number;
  /** final escapes per ball, the winner (-1 = tie) and the margin */
  final: number[];
  winner: number;
  margin: number;
  /** the moment of the last escape in the scene and its error against the final chord (s) */
  lastEscape: number;
  hitError: number;
  emptied: boolean;
  leadChanges: LeadChange[];
  lateLeadChanges: number;
  /** the last lead change (s), -1 if none */
  lastLeadChange: number;
  firstEscape: number;
  earlyEscapes: number;
  /** escape moments (first escape of each burst) on a beat or strong onset, and their count */
  beatHits: number;
  moments: number;
  /** the biggest one-ball burst */
  biggest: Burst | null;
  /** how many different balls held the lead at some point */
  leaders: number;
};

export function scoreBattle(tr: BattleTrace, cues: TakeCues, rules: BattleRules = DEFAULT_BATTLE_RULES, fps = tr.params.fps): BattleScore {
  const why: string[] = [];
  const nb = tr.params.balls;
  const escapes = tr.escapes.filter((e) => e.t <= cues.sceneSec);
  const final = scoresAt(escapes, nb, Infinity);
  const winner = leaderOf(final);
  const margin = marginOf(final);
  const lastEscape = escapes.length ? escapes[escapes.length - 1].t : Infinity;
  const hitError = lastEscape - cues.resolution;
  const emptied = escapes.length >= tr.params.nRings;
  const lcs = leadChangesOf(escapes, nb);
  const third = lastThirdStart(cues);
  const late = lcs.filter((l) => l.t >= third).length;
  const firstEscape = escapes.length ? escapes[0].t : Infinity;
  const earlyEscapes = escapes.filter((e) => e.t < third).length;

  if (!escapes.length) why.push("no escapes");
  if (!(Math.abs(hitError) <= rules.hitFrames / fps + 1e-9)) why.push(`final escape ${hitError >= 0 ? "+" : ""}${hitError.toFixed(3)} s from the final chord`);
  if (rules.mustEmpty && !emptied) why.push(`${tr.params.nRings - escapes.length} rings left`);
  if (firstEscape > rules.firstEscapeBy) why.push(`first escape at ${firstEscape.toFixed(2)} s`);
  if (earlyEscapes < rules.minEarlyEscapes) why.push(`only ${earlyEscapes} escapes before the last third`);
  if (lcs.length < rules.minLeadChanges) why.push(`${lcs.length} lead changes`);
  if (late < rules.minLateLeadChanges) why.push(`${late} lead changes in the last third`);
  if (winner < 0) why.push("a tie");
  else if (margin > rules.maxMargin) why.push(`won by ${margin} rings`);
  if (Math.min(...final) < rules.minEach) why.push(`a ball escaped only ${Math.min(...final)} rings`);

  const targets = cues.targets ?? [];
  const tol = rules.beatFrames / fps + 1e-9;
  const moments = escapeMoments(escapes);
  const beatHits = moments.filter((t) => nearestGap(targets, t) <= tol).length;
  const bursts = burstsOf(escapes, 0.3);
  const biggest = bursts.reduce<Burst | null>((a, b) => (!a || b.count > a.count ? b : a), null);
  const lastLeadChange = lcs.length ? lcs[lcs.length - 1].t : -1;
  const span = Math.max(1, cues.resolution - third);
  const total = Math.max(1, escapes.length);
  const sorted = [...final].sort((a, b) => b - a);
  const first = firstLeadOf(escapes, nb);
  const leaders = new Set([...(first ? [first.ball] : []), ...lcs.map((l) => l.to)]).size;

  const score =
    1.2 * (1 - Math.min(1, margin / Math.max(1, rules.maxMargin))) + // the closest finish
    0.4 * (margin <= 3 ? 1 : margin <= 10 ? 0.5 : 0) + // a photo finish
    0.8 * (lastLeadChange >= third ? Math.min(1, (lastLeadChange - third) / span) : 0) + // decided late
    0.4 * Math.min(1, late / 3) +
    0.2 * Math.min(1, lcs.length / 5) +
    0.8 * Math.min(1, (nb * (sorted[sorted.length - 1] ?? 0)) / total) + // all of them in the race to the end
    0.3 * Math.max(0, (leaders - 1) / Math.max(1, nb - 1)) + // each of them led at some point
    0.3 * (moments.length ? beatHits / moments.length : 0) + // escapes on beats and strong onsets
    0.15 * (firstEscape >= 0.6 ? 1 : 0) + // the hook and the three balls are seen before the first escape
    0.1 * Math.min(1, earlyEscapes / 20);
  return {
    ok: why.length === 0,
    why,
    score,
    final,
    winner,
    margin,
    lastEscape,
    hitError,
    emptied,
    leadChanges: lcs,
    lateLeadChanges: late,
    lastLeadChange,
    firstEscape,
    earlyEscapes,
    beatHits,
    moments: moments.length,
    biggest,
    leaders,
  };
}

/**
 * The early exits used by the search (each one only drops a seed that would fail scoreBattle anyway): no escape by
 * `firstEscapeBy`, an escape after the final chord's window, or (when the field must empty) the last ring gone
 * before it.
 */
export function battleStopRule(
  cues: TakeCues,
  rules: BattleRules,
  p: Pick<BattleParams, "fps" | "nRings" | "balls">,
): (frame: number, escapes: readonly BattleEscape[]) => boolean {
  const lateT = cues.resolution + rules.hitFrames / p.fps + 1e-9;
  const earlyT = cues.resolution - rules.hitFrames / p.fps - 1e-9;
  // escapes per ball, kept up to date from the log (the closure belongs to one simulation)
  const counts = new Array<number>(p.balls).fill(0);
  let seen = 0;
  return (frame, escapes) => {
    const t = frame / p.fps;
    if (escapes.length === 0) return t > rules.firstEscapeBy;
    const last = escapes[escapes.length - 1].t;
    if (last > lateT) return true;
    if (rules.mustEmpty && t > lateT && escapes.length < p.nRings) return true;
    if (escapes.length >= p.nRings && last < earlyT) return true;
    for (; seen < escapes.length; seen++) counts[escapes[seen].ball]++;
    // the rings left can no longer bring the race within the margin, or lift the last ball to its minimum
    const left = p.nRings - escapes.length;
    const sorted = [...counts].sort((a, b) => b - a);
    if (sorted[0] - (sorted[1] ?? 0) - left > rules.maxMargin) return true;
    return (sorted[sorted.length - 1] ?? 0) + left < rules.minEach;
  };
}
