/**
 * Cue detection for the ring escape, version 3. Every time comes from the supplied recording:
 *
 * - end of the music: a trailing stretch that is mostly noise-like (applause, hiss: spectral flatness over
 *   0.1) is cut off first;
 * - end of the last chord: the last moment the level (0.5 s average) is at or above -50 dBFS before that; a
 *   recording that is cut while still loud ends at the end of the file (noted);
 * - resolution: the attack (onset) of the final chord. An attack counts when it is tonal for 0.4 s after it,
 *   is at most 20 dB under the peak of the final section, is strong (a level jump of 6 dB with some spectral
 *   change, 3 dB with more, or half the strength of the strongest attack of the last 10 s), and leaves at
 *   least 0.5 s to ring. The resolution is the last such attack. Tested on 13 real recordings (see tests);
 * - climax: the loudest 3 s before the resolution;
 * - quiet passages: 1.5 s or more at least 15 dB under the loud level of the track (none in loud pieces);
 * - build: the last rise into the resolution: the loudest 3 s in the `buildLookback` seconds before it (the
 *   build peak) and the quietest point in the 15 s before that (the build start). When the level hardly
 *   rises (loud fast pieces) the rise in note density is used, and failing that the last 10 s;
 * - fastest passage: the 4 s with the most attacks in the 40 s before the resolution (a cadenza, a run);
 * - excerpt: ends at the end of the last chord and starts on a clear attack after a breath (the level dips
 *   just before it), or on the strongest attack when the music never breathes; 40 to 47 s by default;
 * - beats (dynamic-programming beat tracker) and strong onsets of the excerpt: the timing targets;
 * - lively passages: loud and fast at once (level and attack rate both above the excerpt's median);
 * - key: the root of the final chord (triad templates with overtones) on a fine pitch-class analysis, with
 *   Krumhansl-Kessler key profiles over the excerpt as a fallback; used for the pitch of the bounce sounds.
 */
import {
  chromaOf,
  DB_FLOOR,
  extractFeatures,
  meanDb,
  onsetDensity,
  smoothDb,
  trackBeats,
  type Features,
} from "./features.ts";

export type CueOptions = {
  /** the last chord ends where its decay falls under this level (dBFS) */
  endThresholdDb: number;
  /** excerpt length limits and target (s) */
  minSeconds: number;
  maxSeconds: number;
  targetSeconds: number;
  /** how far before the resolution the build peak is looked for (s) */
  buildLookback: number;
};

export const DEFAULT_CUE_OPTIONS: CueOptions = { endThresholdDb: -50, minSeconds: 40, maxSeconds: 47, targetSeconds: 45, buildLookback: 20 };

export type Span = { start: number; end: number };
export type KeyEstimate = { tonic: number; mode: "major" | "minor"; name: string; confidence: number; how: "final-chord" | "profile" };

export type CueSheet = {
  duration: number;
  loudLevelDb: number;
  endThresholdDb: number;
  quietPassages: (Span & { levelDb: number })[];
  fastest: Span & { onsetsPerSec: number };
  build: { start: number; peak: number; riseDb: number; how: "loudness" | "density" | "fallback" };
  climax: { t: number; levelDb: number };
  resolution: { t: number; riseDb: number; levelDb: number; strength: number; how: "attack" | "fallback" };
  lastChordEnd: { t: number; how: "decay" | "file-end" };
  /** where noise (applause, hiss) after the music starts, if the recording has any */
  noiseAfter: number | null;
  excerpt: { start: number; end: number; seconds: number; dipDb: number; how: "breath" | "strongest-attack" | "fallback" };
  /** in track seconds */
  beats: number[];
  bpm: number;
  strongOnsets: number[];
  lively: Span[];
  key: KeyEstimate;
  notes: string[];
};

const PITCH_NAMES = ["C", "D♭", "D", "E♭", "E", "F", "F♯", "G", "A♭", "A", "B♭", "B"];
const MAJOR_PROFILE = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const MINOR_PROFILE = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];

function pearson(a: readonly number[], b: readonly number[]): number {
  const n = a.length;
  const ma = a.reduce((s, v) => s + v, 0) / n;
  const mb = b.reduce((s, v) => s + v, 0) / n;
  let num = 0;
  let da = 0;
  let db = 0;
  for (let i = 0; i < n; i++) {
    num += (a[i] - ma) * (b[i] - mb);
    da += (a[i] - ma) ** 2;
    db += (b[i] - mb) ** 2;
  }
  return da > 0 && db > 0 ? num / Math.sqrt(da * db) : 0;
}

/** Key from pitch-class energy (C = 0): the best of the 24 rotated Krumhansl-Kessler profiles. */
export function keyFromProfile(chroma: ArrayLike<number>): KeyEstimate {
  const c = Array.from(chroma, (v) => Math.max(0, v));
  let best = { tonic: 0, mode: "major" as "major" | "minor", r: -2 };
  let second = -2;
  for (let tonic = 0; tonic < 12; tonic++) {
    for (const mode of ["major", "minor"] as const) {
      const prof = mode === "major" ? MAJOR_PROFILE : MINOR_PROFILE;
      const r = pearson(
        c,
        c.map((_, i) => prof[(i - tonic + 12) % 12]),
      );
      if (r > best.r) {
        second = best.r;
        best = { tonic, mode, r };
      } else if (r > second) second = r;
    }
  }
  return { tonic: best.tonic, mode: best.mode, name: `${PITCH_NAMES[best.tonic]} ${best.mode}`, confidence: Math.max(0, best.r - second), how: "profile" };
}

/** Triad template with the first overtones of each chord tone (octave, fifth, major third above). */
function triadTemplate(root: number, minor: boolean): number[] {
  const t = new Array(12).fill(0);
  for (const [iv, w] of [
    [0, 1],
    [minor ? 3 : 4, 0.8],
    [7, 0.8],
  ] as const) {
    const pc = (root + iv) % 12;
    t[pc] += w;
    t[(pc + 7) % 12] += 0.33 * w; // 3rd harmonic
    t[(pc + 4) % 12] += 0.2 * w; // 5th harmonic
  }
  return t;
}

/** The chord a stretch of pitch-class energy sounds like: the best of 24 triad templates. */
export function chordOf(chroma: ArrayLike<number>): { root: number; minor: boolean; r: number; margin: number } {
  const c = Array.from(chroma, (v) => Math.max(0, v));
  let best = { root: 0, minor: false, r: -2 };
  let second = -2;
  for (let root = 0; root < 12; root++) {
    for (const minor of [false, true]) {
      const r = pearson(c, triadTemplate(root, minor));
      if (r > best.r) {
        second = best.r;
        best = { root, minor, r };
      } else if (r > second) second = r;
    }
  }
  return { ...best, margin: best.r - second };
}

const hopAt = (f: Features, t: number) => Math.max(0, Math.min(f.rmsDb.length - 1, Math.floor(t / f.hopSec)));

function percentile(values: number[], q: number): number {
  if (!values.length) return DB_FLOOR;
  const s = values.slice().sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.max(0, Math.floor(q * (s.length - 1))))];
}

/** Level jump of an attack: the loudest hop in the 0.3 s after it against the energy mean of the 0.3 s before. */
export function attackRise(f: Features, t: number): { riseDb: number; levelDb: number } {
  // after digital silence the jump is counted from -70 dBFS, not from the -120 dB floor
  const before = Math.max(-70, meanDb(f.rmsDb, hopAt(f, t - 0.35), hopAt(f, t - 0.05) + 1));
  let after = DB_FLOOR;
  for (let h = hopAt(f, t); h <= hopAt(f, t + 0.3); h++) after = Math.max(after, f.rmsDb[h]);
  return { riseDb: after - before, levelDb: after };
}

function meanFlatness(f: Features, from: number, to: number): number {
  let s = 0;
  let n = 0;
  for (let h = hopAt(f, from); h <= hopAt(f, to); h++) {
    s += f.flatness[h];
    n++;
  }
  return n ? s / n : 1;
}

/** Spectral flatness above which a hop sounds like noise (applause, hiss) rather than notes. */
export const NOISE_FLATNESS = 0.1;

/**
 * Where a trailing stretch of noise (applause, crowd, hiss) starts, or null. Walking back from the last
 * audible moment of the file, the stretch goes on while noise-like hops (flatness above NOISE_FLATNESS) come
 * no more than 0.75 s apart; it counts when it lasts 1.5 s or more and at least 40 % of its audible hops are
 * noise-like. A chord that rings out tonally to the end has no noise-like hops there, so it is never cut.
 */
export function trailingNoiseStart(f: Features, s05: Float32Array, thresholdDb: number): number | null {
  const n = f.rmsDb.length;
  let last = n - 1;
  while (last > 0 && s05[last] < thresholdDb) last--;
  if (last <= 0) return null;
  const gap = Math.round(0.75 / f.hopSec);
  let first = -1;
  let anchor = last;
  for (let h = last; h >= 0 && anchor - h <= gap; h--) {
    if (s05[h] >= thresholdDb && f.flatness[h] > NOISE_FLATNESS) {
      first = h;
      anchor = h;
    }
  }
  if (first < 0 || (last - first) * f.hopSec < 1.5) return null;
  let audible = 0;
  let noisy = 0;
  for (let h = first; h <= last; h++) {
    if (s05[h] < thresholdDb) continue;
    audible++;
    if (f.flatness[h] > NOISE_FLATNESS) noisy++;
  }
  return audible > 0 && noisy >= 0.4 * audible ? first * f.hopSec : null;
}

export type ResolutionPick = { t: number; riseDb: number; levelDb: number; strength: number };

/**
 * The attack of the final chord, before the end of the music `end` (see the module comment for the rule).
 * Returns null when no attack qualifies.
 */
export function finalChordAttack(f: Features, end: number): ResolutionPick | null {
  const from = end - 10;
  const to = end - 0.5;
  const pool = f.onsets.filter((o) => o.t >= from && o.t <= to && meanFlatness(f, o.t, o.t + 0.4) <= 0.06);
  if (!pool.length) return null;
  const sRef = Math.max(...pool.map((o) => o.strength));
  let peak = DB_FLOOR;
  for (let h = hopAt(f, end - 6); h <= hopAt(f, end); h++) peak = Math.max(peak, f.rmsDb[h]);
  let pick: ResolutionPick | null = null;
  for (const o of pool) {
    const a = attackRise(f, o.t);
    if (a.levelDb < peak - 20) continue;
    const strong =
      (a.riseDb >= 6 && o.strength >= 0.03 * sRef) || (a.riseDb >= 3 && o.strength >= 0.1 * sRef) || o.strength >= 0.5 * sRef;
    if (strong) pick = { t: o.t, riseDb: a.riseDb, levelDb: a.levelDb, strength: o.strength };
  }
  return pick;
}

export function detectCues(mono: Float32Array, sampleRate: number, opts: Partial<CueOptions> = {}): { cues: CueSheet; features: Features } {
  const o = { ...DEFAULT_CUE_OPTIONS, ...opts };
  if (o.minSeconds > o.maxSeconds) throw new Error("minSeconds > maxSeconds");
  const f = extractFeatures(mono, sampleRate);
  const notes: string[] = [];
  const n = f.rmsDb.length;
  const s05 = smoothDb(f, 0.5);
  const s1 = smoothDb(f, 1);
  const s3 = smoothDb(f, 3);
  const dens = onsetDensity(f, 2);
  const audible: number[] = [];
  for (let h = 0; h < n; h++) if (s1[h] > -70) audible.push(s1[h]);
  if (!audible.length) throw new Error("the track is silent (nothing above -70 dBFS)");
  const loud = percentile(audible, 0.9);
  const tOf = (h: number) => h * f.hopSec;

  // end of the music and of its last chord
  const noiseAfter = trailingNoiseStart(f, s05, o.endThresholdDb);
  if (noiseAfter !== null) notes.push(`noise-like sound (applause?) from ${formatTime(noiseAfter)} to the end of the file is left out`);
  // stop half a smoothing window before the noise, so the noise does not leak into the chord's decay
  const musicEndHop = noiseAfter === null ? n - 1 : Math.max(0, hopAt(f, noiseAfter - 0.25) - 1);
  let lastHop = -1;
  for (let h = musicEndHop; h >= 0; h--) {
    if (s05[h] >= o.endThresholdDb) {
      lastHop = h;
      break;
    }
  }
  if (lastHop < 0) throw new Error(`the track never reaches ${o.endThresholdDb} dBFS`);
  let end = Math.min(f.duration, tOf(lastHop + 1), noiseAfter ?? Infinity);
  let endHow: "decay" | "file-end" = "decay";
  if (noiseAfter === null && end >= f.duration - 0.3) {
    end = f.duration;
    endHow = "file-end";
    notes.push(`the recording is still above ${o.endThresholdDb} dBFS at its last moment: it is cut, not decayed; the clip ends with the file`);
  } else if (noiseAfter !== null && s05[Math.max(0, hopAt(f, noiseAfter) - 1)] >= o.endThresholdDb) {
    notes.push(`the last chord had not decayed to ${o.endThresholdDb} dBFS when the noise starts: the clip ends where the noise starts`);
  }

  // resolution: the attack of the final chord
  const pick = finalChordAttack(f, end);
  let resolution: CueSheet["resolution"];
  if (pick) {
    resolution = { ...pick, how: "attack" };
  } else {
    const pool = f.onsets.filter((x) => x.t >= end - 10 && x.t <= end - 0.3);
    const best = pool.reduce<{ t: number; strength: number } | null>((a, b) => (!a || b.strength > a.strength ? b : a), null);
    const t = best ? best.t : Math.max(0, end - 2);
    const a = attackRise(f, t);
    resolution = { t, riseDb: a.riseDb, levelDb: a.levelDb, strength: best?.strength ?? 0, how: "fallback" };
    notes.push("no clear final attack: the resolution is the strongest attack of the last 10 s");
  }
  const R = resolution.t;
  if (end - R > 15) notes.push(`the last chord rings for ${(end - R).toFixed(1)} s (a long fade?)`);

  // climax
  let cH = 0;
  for (let h = 0; h <= hopAt(f, R); h++) if (s3[h] > s3[cH]) cH = h;
  const climax = { t: tOf(cH), levelDb: s3[cH] };

  // quiet passages (before the resolution)
  const quietPassages: CueSheet["quietPassages"] = [];
  {
    const thr = loud - 15;
    let h = 0;
    const lim = hopAt(f, R);
    while (h < lim) {
      if (s1[h] > thr) {
        h++;
        continue;
      }
      let g = h;
      while (g < lim && s1[g] <= thr) g++;
      if ((g - h) * f.hopSec >= 1.5) quietPassages.push({ start: tOf(h), end: tOf(g), levelDb: meanDb(f.rmsDb, h, g) });
      h = g;
    }
  }

  // build: the last rise into the resolution
  let build: CueSheet["build"];
  {
    const winFrom = hopAt(f, Math.max(0, R - o.buildLookback));
    const winTo = hopAt(f, Math.max(0, R - 0.5));
    let pH = winFrom;
    for (let h = winFrom; h <= winTo; h++) if (s3[h] > s3[pH]) pH = h;
    let bH = pH;
    for (let h = hopAt(f, tOf(pH) - 15); h <= pH; h++) if (s3[h] < s3[bH]) bH = h;
    const rise = s3[pH] - s3[bH];
    if (rise >= 3 && tOf(pH) - tOf(bH) >= 1) {
      build = { start: tOf(bH), peak: tOf(pH), riseDb: rise, how: "loudness" };
    } else {
      let dP = winFrom;
      for (let h = winFrom; h <= winTo; h++) if (dens[h] > dens[dP]) dP = h;
      let dB = dP;
      for (let h = hopAt(f, tOf(dP) - 15); h <= dP; h++) if (dens[h] < dens[dB]) dB = h;
      if (dens[dP] >= 1.3 * Math.max(0.5, dens[dB]) && tOf(dP) - tOf(dB) >= 1) {
        build = { start: tOf(dB), peak: tOf(dP), riseDb: s3[dP] - s3[dB], how: "density" };
      } else {
        build = { start: Math.max(0, R - 10), peak: Math.max(0, R - 2), riseDb: s3[hopAt(f, R - 2)] - s3[hopAt(f, R - 10)], how: "fallback" };
        notes.push("no clear rise before the resolution: the build is taken as the last 10 s before it");
      }
    }
  }

  // fastest passage (informational: the cadenza of the nocturne, a final run)
  let fastest: CueSheet["fastest"];
  {
    const w = 4;
    let best = { start: Math.max(0, R - 40), rate: -1 };
    for (let t = Math.max(0, R - 40); t + w <= R; t += 0.25) {
      const c = f.onsets.filter((x) => x.t >= t && x.t < t + w).length / w;
      if (c > best.rate) best = { start: t, rate: c };
    }
    fastest = { start: best.start, end: best.start + w, onsetsPerSec: Math.max(0, best.rate) };
  }

  // excerpt: ends at the end of the last chord, starts on an attack after a breath
  const latestStart = end - o.minSeconds;
  const earliestStart = Math.max(0, end - o.maxSeconds);
  let excerpt: CueSheet["excerpt"];
  if (latestStart < 0 || earliestStart > Math.min(latestStart, build.start - 6)) {
    excerpt = { start: 0, end, seconds: end, dipDb: 0, how: "fallback" };
    notes.push(`the track is too short for a ${o.minSeconds}-${o.maxSeconds} s excerpt that ends on its last chord: it starts at 0`);
  } else {
    const hiStart = Math.min(latestStart, build.start - 6);
    const cands = f.onsets.filter((x) => x.t >= earliestStart + 0.6 && x.t <= hiStart);
    const sMax = Math.max(1e-9, ...cands.map((x) => x.strength));
    let best: { t: number; score: number; dip: number } | null = null;
    for (const c of cands) {
      const after = meanDb(f.rmsDb, hopAt(f, c.t), hopAt(f, c.t + 0.4) + 1);
      const before = meanDb(f.rmsDb, hopAt(f, c.t - 0.6), hopAt(f, c.t - 0.05) + 1);
      const dip = after - before;
      const len = end - c.t;
      const score = c.strength / sMax + 0.08 * Math.max(-6, Math.min(12, dip)) - 0.04 * Math.abs(len - o.targetSeconds);
      if (!best || score > best.score) best = { t: c.t, score, dip };
    }
    if (best) {
      const start = Math.max(0, best.t - 0.03);
      excerpt = { start, end, seconds: end - start, dipDb: best.dip, how: best.dip >= 3 ? "breath" : "strongest-attack" };
      if (best.dip < 3) notes.push(`the music never breathes in the allowed window: the excerpt starts on its strongest attack (level dip ${best.dip.toFixed(1)} dB)`);
    } else {
      const start = Math.max(0, end - o.targetSeconds);
      excerpt = { start, end, seconds: end - start, dipDb: 0, how: "fallback" };
      notes.push("no attack in the allowed window for the excerpt start");
    }
  }

  // timing targets: beats and strong onsets of the excerpt; lively (loud and fast) passages
  const { beats, bpm } = trackBeats(f, excerpt.start, excerpt.end);
  const exOnsets = f.onsets.filter((x) => x.t >= excerpt.start && x.t <= excerpt.end);
  const medStrength = percentile(
    exOnsets.map((x) => x.strength),
    0.5,
  );
  const strongOnsets = exOnsets.filter((x) => x.strength >= medStrength).map((x) => x.t);
  const lively: Span[] = [];
  {
    const a = hopAt(f, excerpt.start);
    const b = hopAt(f, excerpt.end);
    const lv: number[] = [];
    const dv: number[] = [];
    for (let h = a; h <= b; h++) {
      lv.push(s1[h]);
      dv.push(dens[h]);
    }
    const lMed = percentile(lv, 0.5);
    const dMed = percentile(dv, 0.5);
    let h = a;
    while (h <= b) {
      if (!(s1[h] >= lMed && dens[h] >= dMed)) {
        h++;
        continue;
      }
      let g = h;
      while (g <= b && s1[g] >= lMed && dens[g] >= dMed) g++;
      if ((g - h) * f.hopSec >= 0.5) lively.push({ start: tOf(h), end: tOf(g) });
      h = g;
    }
  }

  // key: the final chord's root, or the key profile of the excerpt
  const finalChroma = chromaOf(mono, sampleRate, R, Math.min(end, R + 1.5));
  const chord = chordOf(finalChroma);
  const profile = keyFromProfile(chromaOf(mono, sampleRate, excerpt.start, excerpt.end));
  const key: KeyEstimate =
    chord.r >= 0.5
      ? { tonic: chord.root, mode: chord.minor ? "minor" : "major", name: `${PITCH_NAMES[chord.root]} ${chord.minor ? "minor" : "major"}`, confidence: chord.margin, how: "final-chord" }
      : profile;
  if (key.how === "profile") notes.push(`the final chord is not a clear triad: the key comes from the whole excerpt (${profile.name})`);

  return {
    cues: {
      duration: f.duration,
      loudLevelDb: loud,
      endThresholdDb: o.endThresholdDb,
      quietPassages,
      fastest,
      build,
      climax,
      resolution,
      lastChordEnd: { t: end, how: endHow },
      noiseAfter,
      excerpt,
      beats,
      bpm,
      strongOnsets,
      lively,
      key,
      notes,
    },
    features: f,
  };
}

export function formatTime(t: number): string {
  const m = Math.floor(t / 60);
  const s = t - 60 * m;
  return `${m}:${s.toFixed(2).padStart(5, "0")}`;
}

/** The cue sheet as plain text: track time and clip time of every edit point. */
export function cueSheetText(c: CueSheet, header: string[] = []): string {
  const S = c.excerpt.start;
  const both = (t: number) => `${formatTime(t)} in the track, ${(t - S).toFixed(3)} s in the clip`;
  const lines = [
    ...header,
    `Track length ${formatTime(c.duration)}; loud level (90th percentile, 1 s) ${c.loudLevelDb.toFixed(1)} dBFS; key ${c.key.name} (from the ${c.key.how === "final-chord" ? "final chord" : "key profile"})`,
    "",
    "Edit points:",
    `- Excerpt start: ${formatTime(c.excerpt.start)} (an attack after a ${c.excerpt.dipDb.toFixed(1)} dB dip: ${c.excerpt.how}); excerpt ${c.excerpt.seconds.toFixed(2)} s`,
    `- Build start: ${both(c.build.start)}`,
    `- Build peak: ${both(c.build.peak)} (rise ${c.build.riseDb.toFixed(1)} dB, by ${c.build.how})`,
    `- Climax (loudest 3 s): ${formatTime(c.climax.t)} in the track, ${c.climax.levelDb.toFixed(1)} dBFS${c.climax.t >= S ? `, ${(c.climax.t - S).toFixed(2)} s in the clip` : ", before the excerpt"}`,
    `- Fastest passage: ${formatTime(c.fastest.start)} to ${formatTime(c.fastest.end)} (${c.fastest.onsetsPerSec.toFixed(1)} attacks per second)`,
    `- Resolution, the attack of the final chord: ${both(c.resolution.t)} (level jump ${c.resolution.riseDb.toFixed(1)} dB to ${c.resolution.levelDb.toFixed(1)} dBFS)`,
    `- End of the last chord (under ${c.endThresholdDb} dBFS): ${both(c.lastChordEnd.t)} (${c.lastChordEnd.how}); the last chord rings ${(c.lastChordEnd.t - c.resolution.t).toFixed(2)} s`,
    `- Quiet passages (15 dB or more under the loud level, 1.5 s or longer): ${
      c.quietPassages.length ? c.quietPassages.map((q) => `${formatTime(q.start)}-${formatTime(q.end)}`).join(", ") : "none"
    }`,
    `- Lively passages in the clip (loud and fast): ${c.lively.length ? c.lively.map((q) => `${Math.max(0, q.start - S).toFixed(1)}-${(q.end - S).toFixed(1)} s`).join(", ") : "none"}`,
    `- Beats: ${c.beats.length} at about ${c.bpm.toFixed(0)} per minute; strong onsets: ${c.strongOnsets.length}`,
  ];
  if (c.noiseAfter !== null) lines.push(`- Noise after the music from ${formatTime(c.noiseAfter)} (left out)`);
  if (c.notes.length) lines.push("", "Notes:", ...c.notes.map((x) => `- ${x}`));
  return lines.join("\n") + "\n";
}
